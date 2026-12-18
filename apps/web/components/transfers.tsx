import Link from 'next/link';
import type { TransferState, TransferView } from '@orbit/core/view-types';
import { fmtDate, fmtUsdc, fmtUsdcExact, links, shortAddr, toBigInt } from '@/lib/format';
import { TRANSFER_LABEL, TRANSFER_STEPS, TransferStateChip } from './status';
import { Addr, Chip, cx, ExtLink, TxLink } from './ui';
import { Ago } from './time';

/** 6-decimal CCTP amount (string) → display. */
function fmtUsdc6(v: string): string {
  return /^\d+$/.test(v) ? fmtUsdcExact((BigInt(v) * BigInt(10)).toString()) : v;
}

const STEP_HELP: Partial<Record<TransferState, string>> = {
  Created: 'Proposal created and checked by the Guardian.',
  Approved: 'Approved (automatically under the threshold, or by the owner).',
  Burning: 'Treasury contract is calling CCTP deposit_for_burn on Stellar.',
  Burned: 'USDC burned on Stellar. Waiting to request the Circle attestation.',
  AttestationPending: 'Waiting for Circle’s attestation service (Iris) to sign the burn message.',
  Attested: 'Circle attestation received. Ready to mint on Base Sepolia.',
  Minting: 'Relayer submitted receiveMessage on Base Sepolia.',
  Completed: 'Mint confirmed and independently verified by the Auditor.',
};

function stepIndex(t: TransferView): number {
  if (t.state === 'Failed' || t.state === 'AwaitingGas') {
    // Last good state from history determines where it stopped.
    const good = [...t.history].reverse().find((h) => TRANSFER_STEPS.includes(h.state));
    return good ? TRANSFER_STEPS.indexOf(good.state) : 0;
  }
  if (t.state === 'Completed' && !t.verified) return TRANSFER_STEPS.indexOf('Minting');
  return TRANSFER_STEPS.indexOf(t.state);
}

/** Explicit CCTP lifecycle stepper. Never collapses states; Completed requires verification. */
export function TransferStepper({ t }: { t: TransferView }) {
  const idx = stepIndex(t);
  const halted = t.state === 'Failed' || t.state === 'AwaitingGas';
  const historyAt = (s: TransferState) => t.history.find((h) => h.state === s)?.at;
  return (
    <div>
      <ol className="grid grid-cols-4 gap-y-3 sm:grid-cols-8" aria-label="Transfer lifecycle">
        {TRANSFER_STEPS.map((s, i) => {
          const done = i < idx || (i === idx && s === 'Completed' && t.verified);
          const current = i === idx && !done;
          const at = historyAt(s);
          return (
            <li key={s} className="relative flex flex-col items-start pr-2" aria-current={current ? 'step' : undefined} title={STEP_HELP[s]}>
              <div className="flex w-full items-center">
                <span
                  className={cx(
                    'grid size-5 shrink-0 place-items-center rounded-full border text-xs',
                    done && 'border-ok bg-ok-dim text-ok',
                    current && !halted && 'border-remote bg-remote-dim text-remote',
                    current && halted && 'border-danger bg-danger-dim text-danger',
                    !done && !current && 'border-edge text-fg-faint',
                  )}
                  aria-hidden
                >
                  {done ? '✓' : current && halted ? '!' : i + 1}
                </span>
                {i < TRANSFER_STEPS.length - 1 && <span aria-hidden className={cx('mx-1 h-px flex-1', i < idx ? 'bg-ok/60' : 'bg-edge')} />}
              </div>
              <span className={cx('mt-1 text-xs leading-tight', done ? 'text-silver' : current ? 'text-fg' : 'text-fg-faint')}>
                {TRANSFER_LABEL[s]}
                <span className="sr-only">{done ? ' (done)' : current ? ' (current)' : ' (not reached)'}</span>
              </span>
              {at ? <span className="num text-xs text-fg-faint">{fmtDate(at).replace(' UTC', '')}</span> : null}
            </li>
          );
        })}
      </ol>
      {t.state === 'Failed' && (
        <p className="mt-3 rounded-md border border-danger/30 bg-danger-dim/30 px-3 py-2 text-xs text-fg-muted" role="status">
          <span className="font-medium text-danger">Failed.</span> {t.error ?? 'The transfer did not complete.'} ORBIT never re-burns automatically; if nothing was burned the proposal can be
          re-proposed.
        </p>
      )}
      {t.state === 'AwaitingGas' && (
        <p className="mt-3 rounded-md border border-warn/30 bg-warn-dim/30 px-3 py-2 text-xs text-fg-muted" role="status">
          <span className="font-medium text-warn">Awaiting gas.</span> The burn is attested but the relayer’s Base Sepolia account has too little ETH to submit the
          mint. The attestation does not expire; minting resumes once the relayer is funded from a free faucet.
        </p>
      )}
      {t.state === 'Completed' && !t.verified && (
        <p className="mt-3 text-xs text-warn" role="status">
          Mint reported but not yet independently verified — not shown as Completed until the Auditor confirms the Base receipt.
        </p>
      )}
    </div>
  );
}

export function TransferCard({ t }: { t: TransferView }) {
  const dust = toBigInt(t.amount) - toBigInt(t.burned);
  return (
    <article className="card p-5 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-fg">
            <span className="num">{fmtUsdc(t.burned && t.burned !== '0' ? t.burned : t.amount, 7)}</span> USDC
            <span className="mx-2 text-fg-faint">·</span>
            <span className="text-silver">{t.sourceChain}</span>
            <span aria-hidden className="mx-1.5 text-fg-faint">→</span>
            <span className="sr-only"> to </span>
            <span className="text-remote">{t.destChain}</span>
          </p>
          <p className="mt-0.5 text-xs text-fg-faint">
            {t.proposalId > 0 ? (
              <Link href={`/proposals/${t.proposalId}`} className="link">
                Proposal #{t.proposalId}
              </Link>
            ) : (
              <span title="Direct CCTP transfer made before the treasury flow existed">Phase-1 probe (no proposal)</span>
            )}{' '}
            · updated <Ago at={t.updatedAt} />
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <TransferStateChip t={t} />
          {t.verified && <Chip tone="ok">Verified ✓</Chip>}
        </div>
      </header>
      <div className="mt-4">
        <TransferStepper t={t} />
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-x-5 gap-y-3 border-t border-line pt-4 text-sm sm:grid-cols-3 lg:grid-cols-5">
        <div>
          <dt className="text-fg-faint">Requested</dt>
          <dd className="num text-fg">{fmtUsdcExact(t.amount)} USDC</dd>
        </div>
        <div>
          <dt className="text-fg-faint">Burned</dt>
          <dd className="num text-fg">{t.burned && t.burned !== '0' ? `${fmtUsdcExact(t.burned)} USDC` : '—'}</dd>
          {dust > BigInt(0) && t.burned !== '0' && <dd className="text-xs text-fg-faint">{fmtUsdcExact(dust)} dust stays (CCTP burns 6-decimal units)</dd>}
        </div>
        <div>
          <dt className="text-fg-faint">Recipient</dt>
          <dd>
            <Addr value={t.recipient} href={t.recipient.startsWith('0x') ? links.baseAddress(t.recipient) : links.stellarAddress(t.recipient)} n={6} />
          </dd>
        </div>
        <div>
          <dt className="text-fg-faint">CCTP nonce</dt>
          <dd className="num truncate text-fg" title={t.nonce}>
            {t.nonce ? shortAddr(t.nonce, 8) : '—'}
          </dd>
        </div>
        <div>
          <dt className="text-fg-faint">Source tx (Stellar)</dt>
          <dd>{t.sourceTx ? <TxLink tx={t.sourceTx} /> : <span className="text-fg-faint">—</span>}</dd>
        </div>
        <div>
          <dt className="text-fg-faint">Destination tx (Base)</dt>
          <dd>
            {t.destTx ? (
              <ExtLink href={links.baseTx(t.destTx.hash)} className="num text-xs">
                {shortAddr(t.destTx.hash, 6)} ↗
              </ExtLink>
            ) : (
              <span className="text-fg-faint">not yet minted</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-fg-faint">CCTP fee charged</dt>
          <dd className="num text-fg">{t.feeExecuted !== undefined ? `${fmtUsdc6(t.feeExecuted)} USDC` : '—'}</dd>
        </div>
        <div>
          <dt className="text-fg-faint">Attestation</dt>
          <dd className="text-fg">{t.attestationStatus ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-fg-faint">Domains</dt>
          <dd className="num text-fg">27 → {t.destDomain}</dd>
        </div>
      </dl>
    </article>
  );
}

/** Compact row for overview lists. */
export function TransferRow({ t }: { t: TransferView }) {
  const idx = stepIndex(t);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2.5">
      <div className="min-w-0">
        <p className="text-sm text-fg">
          <span className="num">{fmtUsdc(t.burned && t.burned !== '0' ? t.burned : t.amount, 7)}</span> USDC → <span className="text-remote">{t.destChain}</span>
        </p>
        <p className="text-xs text-fg-faint">
          {t.proposalId > 0 ? `#${t.proposalId}` : 'probe'} · step {Math.min(idx + 1, 8)}/8 · <Ago at={t.updatedAt} />
        </p>
      </div>
      <TransferStateChip t={t} />
    </li>
  );
}
