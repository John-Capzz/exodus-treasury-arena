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
import { basePublic, findMintTxByNonce, isNonceUsed, receiveOnBase, relayerAccount, verifyBaseMint } from './cctp/evm.ts';
import { fetchIrisMessages } from './cctp/iris.ts';
import { parseCctpMessage } from './cctp/message.ts';
import { getDb, kv, now } from './db.ts';
import { read, treasuryClient } from './chain.ts';
import { events } from './indexer.ts';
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

/** Attested message does not match what the treasury burned: never mint it. Terminal. */
class InvalidMessage extends Error {}

/** Checks an attested CCTP message against the recorded burn (domain, recipient, amount). */
export function validateAttested(r: Pick<TransferRow, 'dest_domain' | 'recipient' | 'burned'>, messageHex: string) {
  const p = parseCctpMessage(messageHex);
  if (p.sourceDomain !== 27) throw new InvalidMessage(`attested message source domain ${p.sourceDomain}, expected 27 (Stellar)`);
  if (p.destinationDomain !== r.dest_domain) throw new InvalidMessage(`attested message targets domain ${p.destinationDomain}, expected ${r.dest_domain}`);
  if (`0x${p.mintRecipient.slice(-40)}`.toLowerCase() !== r.recipient.toLowerCase()) throw new InvalidMessage('attested mintRecipient does not match the approved recipient');
  // Stellar USDC has 7 decimals, CCTP messages 6: burned stroops / 10 must equal the message amount exactly.
  if (p.amount * 10n !== BigInt(r.burned)) throw new InvalidMessage(`attested amount ${p.amount} (6 dec) does not match burned ${r.burned} stroops`);
  return p;
}

const DROPPED_AFTER_SECS = 30 * 60;

/** Advance one transfer by at most one Iris poll / one Base transaction. Never submits twice for one nonce. */
export async function advance(r: TransferRow, opts: { submit?: boolean } = {}): Promise<void> {
  const submit = opts.submit ?? true;
  try {
    if (r.state === 'Burned' || r.state === 'AttestationPending') {
      const msgs = await fetchIrisMessages(27, r.id);
      const m = msgs?.[0];
      if (!m) { update(r, { attestation_status: 'not indexed yet' }, 'AttestationPending'); return; }
      if (m.status !== 'complete' || !m.attestation || m.attestation === 'PENDING') {
        update(r, { attestation_status: `${m.status}${m.delayReason ? ` (${m.delayReason})` : ''}`, nonce: m.eventNonce ?? r.nonce }, 'AttestationPending');
        return;
      }
      validateAttested(r, m.message);
      update(r, { nonce: m.eventNonce, message: m.message, attestation: m.attestation, attestation_status: 'complete', error: null }, 'Attested', `Circle attestation complete, nonce ${m.eventNonce.slice(0, 10)}…`);
    }
    if (r.state === 'Attested' || r.state === 'AwaitingGas') {
      if (await isNonceUsed(r.nonce as Hex)) {
        // Already received on Base (by us before a crash, or by a third party). Never resubmit: locate that tx.
        const existing = await findMintTxByNonce(r.nonce as Hex);
        update(r, { dest_tx: existing, error: existing ? null : 'nonce already used on Base Sepolia; mint tx not found in the scanned range' }, 'Minting',
          existing ? `Nonce already consumed on Base by ${existing.slice(0, 10)}…` : 'Nonce already consumed on Base');
        if (!existing) return;
      } else {
        // Keyless instances (hosted demo) track attestation and verify mints but never submit one.
        if (!submit) { if (r.error) update(r, { error: null }); return; }
        const st = await relayerStatus();
        if (!st.canMint) { update(r, { error: `relayer ${st.address} needs Base Sepolia ETH for gas` }, 'AwaitingGas'); return; }
        // Persist the hash immediately after submission so a restart verifies instead of resubmitting.
        const hash = await receiveOnBase(r.message as Hex, r.attestation as Hex);
        update(r, { dest_tx: hash, error: null }, 'Minting', `receiveMessage ${hash.slice(0, 10)}…`);
      }
    }
    if (r.state === 'Minting' && !r.dest_tx) {
      // Nonce consumed elsewhere and not yet located: keep looking, never resubmit.
      const existing = await findMintTxByNonce(r.nonce as Hex);
      if (!existing) return;
      update(r, { dest_tx: existing, error: null }, 'Minting', `Located mint tx ${existing.slice(0, 10)}…`);
    }
    if (r.state === 'Minting' && r.dest_tx) {
      const receipt = await basePublic().getTransactionReceipt({ hash: r.dest_tx as Hex }).catch(() => null);
      if (!receipt) {
        const last = (JSON.parse(r.history) as { state: string; at: number }[]).filter((h) => h.state === 'Minting').at(-1)?.at ?? r.updated_at;
        if (now() - last > DROPPED_AFTER_SECS) update(r, { error: `no receipt for ${r.dest_tx} after ${DROPPED_AFTER_SECS / 60} min; needs manual review (the relayer will not resubmit automatically)` });
        return; // not mined yet
      }
      const parsed = validateAttested(r, r.message!);
      const v = await verifyBaseMint(r.dest_tx as Hex, `0x${parsed.mintRecipient.slice(-40)}` as Hex, parsed.amount);
      if (v.ok) { update(r, { verified: 1, error: null }, 'Completed', `Verified USDC mint in Base block ${v.blockNumber}`); return; }
      if (receipt.status === 'reverted' && (await isNonceUsed(r.nonce as Hex))) {
        // Our tx lost a race to another relayer: find the winning tx and verify that instead.
        const winner = await findMintTxByNonce(r.nonce as Hex);
        if (winner && winner !== r.dest_tx) { update(r, { dest_tx: winner, error: null }, 'Minting', `Our tx reverted; nonce consumed by ${winner.slice(0, 10)}…`); return; }
      }
      update(r, { error: `Base tx ${receipt.status}; expected USDC mint not found in logs` }, 'Failed');
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message.split('\n')[0]! : String(e);
    if (e instanceof InvalidMessage) { update(r, { error: msg }, 'Failed', 'Attested message failed validation; not minted'); return; }
    // Transient errors (Iris 429/5xx, RPC hiccups) keep the state; we record the error and retry next tick.
    update(r, { error: msg.slice(0, 300) });
    if (/429/.test(msg)) kv.set('relayer_backoff_until', String(now() + 300));
  }
}

export async function relayOnce(opts: { submit?: boolean } = {}): Promise<number> {
  if (Number(kv.get('relayer_backoff_until') ?? 0) > now()) return 0;
  await discoverBurns().catch((e) => console.error('[relayer] burn discovery failed:', e instanceof Error ? e.message.split('\n')[0] : e));
  const rows = getDb().prepare(`SELECT * FROM transfers WHERE state NOT IN ('Completed', 'Failed') ORDER BY updated_at`).all() as TransferRow[];
  for (const r of rows) await advance(r, opts);
  return rows.length;
}

/**
 * Track CCTP burns executed outside this instance's Executor — e.g. a treasury owner who
 * executed an approved proposal from their own wallet. Source of truth: the treasury's
 * `executed` event (kind CctpBurn) plus the proposal's approved recipient read from chain.
 */
export async function discoverBurns(): Promise<number> {
  const known = new Set((getDb().prepare('SELECT treasury, proposal_id FROM transfers').all() as { treasury: string; proposal_id: number }[]).map((r) => `${r.treasury}:${r.proposal_id}`));
  let n = 0;
  for (const e of events({ names: ['executed'] })) {
    if (Number(e.data.kind) !== 1) continue; // ExecKind::CctpBurn
    const id = Number(e.topics[1]);
    if (!Number.isInteger(id) || known.has(`${e.contract}:${id}`)) continue;
    const p = await read<{ input: { recipient: { tag: string; values: unknown[] } } } | undefined>(treasuryClient(e.contract), 'proposal', { id: BigInt(id) });
    if (!p || p.input.recipient.tag !== 'Remote') continue;
    const recipient = '0x' + Buffer.from(p.input.recipient.values[1] as Uint8Array).toString('hex').slice(24);
    trackBurn({ id: e.tx_hash, treasury: e.contract, proposalId: id, destDomain: Number(e.data.dest_domain), amount: BigInt(String(e.data.amount)), recipient, note: `Executed on-chain (Stellar tx ${e.tx_hash.slice(0, 10)}…); discovered from the treasury event` });
    known.add(`${e.contract}:${id}`);
    n++;
  }
  return n;
}

/** Track a burn made outside the treasury (e.g. the Phase 1 probe) so its completion is visible too. */
export function trackBurn(t: { id: string; treasury: string; proposalId: number; destDomain: number; amount: bigint; recipient: string; note: string }) {
  const at = now();
  getDb().prepare(`INSERT OR IGNORE INTO transfers (id, treasury, proposal_id, dest_domain, amount, burned, recipient, state, updated_at, history)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'Burned', ?, ?)`).run(t.id, t.treasury, t.proposalId, t.destDomain, t.amount.toString(), (t.amount - (t.amount % 10n)).toString(), t.recipient, at,
    JSON.stringify([{ state: 'Burned', at, note: t.note }]));
}
