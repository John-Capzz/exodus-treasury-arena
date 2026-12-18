/**
 * CCTP relayer: drives every recorded Stellar burn to a verified Base Sepolia mint.
 *
 *   Burned → AttestationPending → Attested → (AwaitingGas) → Minting → Completed
 *                                                         ↘ Failed (with the exact error)
 *
 * Safety:
 *  - never burns: it only completes burns the treasury contract already made;
 *  - idempotent on the CCTP nonce: checks MessageTransmitterV2.usedNonces before submitting;
 *  - persists the Base tx hash *before* waiting for it, so a restart resumes verification, never resubmits;
 *  - COMPLETED only after verifyBaseMint finds the USDC Transfer to the expected recipient and amount.
 */
import type { Hex } from 'viem';
import { basePublic, isNonceUsed, receiveOnBase, relayerAccount, verifyBaseMint } from './cctp/evm.ts';
import { fetchIrisMessages } from './cctp/iris.ts';
import { parseCctpMessage } from './cctp/message.ts';
import { getDb, kv, now } from './db.ts';
import type { TransferRow } from './views.ts';
import type { TransferState } from './view-types.ts';

const MIN_GAS_WEI = 20_000_000_000_000n; // 0.00002 ETH: comfortably above one receiveMessage on Base Sepolia

function update(r: TransferRow, patch: Partial<TransferRow>, state?: TransferState, note?: string) {
  const history = JSON.parse(r.history) as { state: TransferState; at: number; note?: string }[];
  const at = now();
  if (state && (history.at(-1)?.state !== state || note)) history.push({ state, at, ...(note ? { note } : {}) });
  const next = { ...r, ...patch, state: state ?? r.state, updated_at: at, history: JSON.stringify(history) };
  getDb().prepare(`UPDATE transfers SET state=?, nonce=?, message=?, attestation=?, attestation_status=?, dest_tx=?, verified=?, error=?, updated_at=?, history=? WHERE id=?`)
    .run(next.state, next.nonce, next.message, next.attestation, next.attestation_status, next.dest_tx, next.verified, next.error, next.updated_at, next.history, r.id);
  Object.assign(r, next);
}

export async function relayerStatus() {
  let address: `0x${string}` | '' = '';
  try { address = relayerAccount().address; } catch { return { address: '', ethBalanceWei: '0', canMint: false }; }
  const bal = await basePublic().getBalance({ address: address as `0x${string}` }).catch(() => 0n);
  return { address, ethBalanceWei: bal.toString(), canMint: bal >= MIN_GAS_WEI };
}

/** Advance one transfer by at most one Iris poll / one Base transaction. */
export async function advance(r: TransferRow): Promise<void> {
  try {
    if (r.state === 'Burned' || r.state === 'AttestationPending') {
      const msgs = await fetchIrisMessages(27, r.id);
      const m = msgs?.[0];
      if (!m) { update(r, { attestation_status: 'not indexed yet' }, 'AttestationPending'); return; }
      if (m.status !== 'complete' || !m.attestation || m.attestation === 'PENDING') {
        update(r, { attestation_status: `${m.status}${m.delayReason ? ` (${m.delayReason})` : ''}`, nonce: m.eventNonce ?? r.nonce }, 'AttestationPending');
        return;
      }
      const parsed = parseCctpMessage(m.message);
      if (parsed.destinationDomain !== r.dest_domain) throw new Error(`attested message targets domain ${parsed.destinationDomain}, expected ${r.dest_domain}`);
      if (`0x${parsed.mintRecipient.slice(-40)}`.toLowerCase() !== r.recipient.toLowerCase()) throw new Error('attested mintRecipient does not match the approved recipient');
      update(r, { nonce: m.eventNonce, message: m.message, attestation: m.attestation, attestation_status: 'complete', error: null }, 'Attested', `Circle attestation complete, nonce ${m.eventNonce.slice(0, 10)}…`);
    }
    if (r.state === 'Attested' || r.state === 'AwaitingGas') {
      if (await isNonceUsed(r.nonce as Hex)) {
        // Someone (possibly us, before a crash) already received it. Find that tx if we can; never resubmit.
        update(r, { error: 'nonce already used on Base Sepolia; mint tx not recorded by this relayer' }, 'Minting', 'Nonce already consumed on Base');
        return;
      }
      const st = await relayerStatus();
      if (!st.canMint) { update(r, { error: `relayer ${st.address} needs Base Sepolia ETH for gas` }, 'AwaitingGas'); return; }
      const hash = await receiveOnBase(r.message as Hex, r.attestation as Hex);
      update(r, { dest_tx: hash, error: null }, 'Minting', `receiveMessage ${hash.slice(0, 10)}…`);
    }
    if (r.state === 'Minting' && r.dest_tx) {
      const receipt = await basePublic().getTransactionReceipt({ hash: r.dest_tx as Hex }).catch(() => null);
      if (!receipt) return; // not mined yet
      const parsed = parseCctpMessage(r.message!);
      const v = await verifyBaseMint(r.dest_tx as Hex, `0x${parsed.mintRecipient.slice(-40)}` as Hex, parsed.amount);
      if (v.ok) update(r, { verified: 1, error: null }, 'Completed', `Verified USDC mint in Base block ${v.blockNumber}`);
      else update(r, { error: `Base tx ${receipt.status}; expected USDC mint not found in logs` }, 'Failed');
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message.split('\n')[0]! : String(e);
    // Transient errors (Iris 429/5xx, RPC hiccups) keep the state; we record the error and retry next tick.
    update(r, { error: msg.slice(0, 300) });
    if (/429/.test(msg)) kv.set('relayer_backoff_until', String(now() + 300));
  }
}

export async function relayOnce(): Promise<number> {
  if (Number(kv.get('relayer_backoff_until') ?? 0) > now()) return 0;
  const rows = getDb().prepare(`SELECT * FROM transfers WHERE state NOT IN ('Completed', 'Failed') ORDER BY updated_at`).all() as TransferRow[];
  for (const r of rows) await advance(r);
  return rows.length;
}

/** Track a burn made outside the treasury (e.g. the Phase 1 probe) so its completion is visible too. */
export function trackBurn(t: { id: string; treasury: string; proposalId: number; destDomain: number; amount: bigint; recipient: string; note: string }) {
  const at = now();
  getDb().prepare(`INSERT OR IGNORE INTO transfers (id, treasury, proposal_id, dest_domain, amount, burned, recipient, state, updated_at, history)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'Burned', ?, ?)`).run(t.id, t.treasury, t.proposalId, t.destDomain, t.amount.toString(), (t.amount - (t.amount % 10n)).toString(), t.recipient, at,
    JSON.stringify([{ state: 'Burned', at, note: t.note }]));
}
