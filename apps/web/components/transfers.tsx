import Link from 'next/link';
import type { ReactNode } from 'react';
import type { TransferState, TransferView } from '@exodus-arena/core/view-types';
import { fmtDate, fmtUsdc, fmtUsdcExact, links, shortAddr, toBigInt } from '@/lib/format';
import { Icon, Planet, StagePlanet } from './glyphs';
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
  AwaitingGas: 'The relayer’s Base Sepolia account had too little ETH to submit the mint.',
  Minting: 'Relayer submitted receiveMessage on Base Sepolia.',
  Completed: 'Mint confirmed and independently verified by the Auditor.',
  Failed: 'The transfer did not complete.',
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
      <ol className="grid grid-cols-2 gap-x-2 gap-y-4 sm:grid-cols-4 lg:grid-cols-8" aria-label="Transfer lifecycle">
        {TRANSFER_STEPS.map((s, i) => {
          const done = i < idx || (i === idx && s === 'Completed' && t.verified);
          const current = i === idx && !done;
          const at = historyAt(s);
          const haltCls = t.state === 'Failed' ? 'danger' : 'warn';
          return (
            <li key={s} className="min-w-0" aria-current={current ? 'step' : undefined} title={STEP_HELP[s]}>
              <span
                aria-hidden
                className={cx(
                  'block h-1.5 rounded-full',
                  done ? 'bg-mint' : current ? (halted ? (haltCls === 'danger' ? 'bg-danger' : 'bg-[#b58325]') : 'bg-sky') : 'bg-ink-700',
                )}
              />
              <div className="mt-2 flex items-start gap-1.5">
                <span
                  aria-hidden
                  className={cx(
                    'mt-px grid size-[18px] shrink-0 place-items-center rounded-full text-[0.625rem] font-semibold',
                    done && 'bg-mint text-[#f4f1e8]',
                    current && !halted && 'bg-sky-soft text-sky-ink ring-2 ring-sky',
                    current && halted && (haltCls === 'danger' ? 'bg-danger text-[#f4f1e8]' : 'bg-[#b58325] text-navy'),
                    !done && !current && 'bg-ink-750 text-fg-faint',
                  )}
                >
                  {done ? <Icon name="check" size={11} strokeWidth={3} /> : current && halted ? '!' : i + 1}
                </span>
                <span className="min-w-0">
                  <span className={cx('block text-xs leading-tight font-semibold', done ? 'text-navy' : current ? (halted ? 'text-navy' : 'text-sky-ink') : 'text-fg-faint')}>
                    {TRANSFER_LABEL[s]}
                    <span className="sr-only">{done ? ' (done)' : current ? (halted ? ` (stopped here: ${TRANSFER_LABEL[t.state]})` : ' (current)') : ' (not reached)'}</span>
                  </span>
                  {current && halted && (
                    <span aria-hidden className={cx('block text-[0.6875rem] leading-tight font-semibold', haltCls === 'danger' ? 'text-danger' : 'text-warn')}>
                      then {TRANSFER_LABEL[t.state].toLowerCase()}
                    </span>
                  )}
                  {at ? <span className="num block text-[0.6875rem] leading-tight text-fg-faint">{fmtDate(at).replace(' UTC', '')}</span> : null}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      {t.state === 'Failed' && (
        <p className="mt-4 rounded-lg border border-danger/25 bg-danger-dim/60 px-4 py-3 text-sm text-fg-muted" role="status">
          <span className="font-semibold text-danger">Failed.</span> {t.error ?? 'The transfer did not complete.'} EXODUS never re-burns automatically; if nothing was burned the proposal
          can be re-proposed.
        </p>
      )}
      {t.state === 'AwaitingGas' && (
        <p className="mt-4 rounded-lg border border-warn/25 bg-warn-dim/60 px-4 py-3 text-sm text-fg-muted" role="status">
          <span className="font-semibold text-warn">Awaiting gas.</span> The burn is attested but the relayer’s Base Sepolia account has too little ETH to submit the mint. The
          attestation does not expire; minting resumes once the relayer is funded from a free faucet.
        </p>
      )}
      {t.state !== 'AwaitingGas' && t.history.some((h) => h.state === 'AwaitingGas') && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-fg-faint">
          <Icon name="clock" size={14} className="text-warn" />
          Paused at “Awaiting gas” until the relayer was funded, then resumed. See the full history below.
        </p>
      )}
      {t.state === 'Completed' && !t.verified && (
        <p className="mt-4 rounded-lg border border-warn/25 bg-warn-dim/60 px-4 py-3 text-sm text-warn" role="status">
          Mint reported but not yet independently verified — not shown as Completed until the Auditor confirms the Base receipt.
        </p>
      )}
    </div>
  );
}

function Evidence({ k, children, wide }: { k: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={cx('min-w-0', wide && 'col-span-2 sm:col-span-1')}>
      <dt className="text-xs font-medium text-fg-faint">{k}</dt>
      <dd className="mt-0.5 min-w-0 text-sm text-navy">{children}</dd>
    </div>
  );
}

export function TransferCard({ t }: { t: TransferView }) {
  const dust = toBigInt(t.amount) - toBigInt(t.burned);
  const shown = t.burned && t.burned !== '0' ? t.burned : t.amount;
  const done = t.state === 'Completed' && t.verified;
  return (
    <article className="card overflow-hidden">
      <header className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex shrink-0 items-center" aria-hidden>
            <Planet colors={['#4f7a68', '#1f4d3d']} icon="vault" size={40} />
            <span className={cx('-mx-1 h-0.5 w-6', done ? 'bg-mint' : 'bg-[repeating-linear-gradient(90deg,#c5baa5_0_4px,transparent_4px_8px)]')} />
            <StagePlanet id="base" size={40} />
          </div>
          <div className="min-w-0">
            <p className="flex flex-wrap items-baseline gap-x-1.5">
              <span className="figure text-[1.75rem] text-navy">{fmtUsdc(shown, 7)}</span>
              <span className="text-sm font-semibold text-fg-faint">USDC</span>
            </p>
            <p className="text-sm text-fg-muted">
              {t.sourceChain}
              <span aria-hidden className="mx-1.5 text-fg-faint">→</span>
              <span className="sr-only"> to </span>
              <span className="font-semibold text-sky-ink">{t.destChain}</span>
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
        </div>
        <div className="flex flex-wrap gap-1.5 sm:justify-end">
          <TransferStateChip t={t} />
          {t.verified && <Chip tone="ok">Verified ✓</Chip>}
        </div>
      </header>

      <div className="px-5 pb-5 sm:px-6 sm:pb-6">
        <TransferStepper t={t} />
      </div>

      <dl className="grid grid-cols-2 gap-x-5 gap-y-4 border-t border-line bg-ivory/60 px-5 py-5 sm:grid-cols-3 sm:px-6 lg:grid-cols-5">
        <Evidence k="Requested">
          <span className="num">{fmtUsdcExact(t.amount)} USDC</span>
        </Evidence>
        <Evidence k="Burned">
          <span className="num">{t.burned && t.burned !== '0' ? `${fmtUsdcExact(t.burned)} USDC` : '—'}</span>
          {dust > BigInt(0) && t.burned !== '0' && <span className="block text-xs text-fg-faint">{fmtUsdcExact(dust)} dust stays (CCTP burns 6-decimal units)</span>}
        </Evidence>
        <Evidence k="CCTP fee charged">
          <span className="num">{t.feeExecuted !== undefined ? `${fmtUsdc6(t.feeExecuted)} USDC` : '—'}</span>
        </Evidence>
        <Evidence k="Recipient">
          <Addr value={t.recipient} href={t.recipient.startsWith('0x') ? links.baseAddress(t.recipient) : links.stellarAddress(t.recipient)} n={6} />
        </Evidence>
        <Evidence k="Domains">
          <span className="num">27 → {t.destDomain}</span>
        </Evidence>
        <Evidence k="Source tx (Stellar)">{t.sourceTx ? <TxLink tx={t.sourceTx} /> : <span className="text-fg-faint">—</span>}</Evidence>
        <Evidence k="Destination tx (Base)">
          {t.destTx ? (
            <ExtLink href={links.baseTx(t.destTx.hash)} className="mono text-xs">
              {shortAddr(t.destTx.hash, 6)} ↗
            </ExtLink>
          ) : (
            <span className="text-fg-faint">not yet minted</span>
          )}
        </Evidence>
        <Evidence k="CCTP nonce">
          <span className="mono block truncate text-xs" title={t.nonce}>
            {t.nonce ? shortAddr(t.nonce, 8) : '—'}
          </span>
        </Evidence>
        <Evidence k="Attestation">{t.attestationStatus ?? '—'}</Evidence>
        <Evidence k="Verified on Base">{t.verified ? <span className="font-semibold text-ok">Yes ✓</span> : <span className="text-fg-faint">Not yet</span>}</Evidence>
      </dl>

      {t.history.length > 0 && (
        <details className="group border-t border-line">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 text-sm font-semibold text-fg-muted transition-colors hover:bg-ivory hover:text-navy sm:px-6 [&::-webkit-details-marker]:hidden">
            Full state history ({t.history.length})
            <span aria-hidden className="transition-transform duration-200 group-open:rotate-180">
              ▾
            </span>
          </summary>
          <ol className="space-y-2 px-5 pb-5 sm:px-6">
            {t.history.map((h, i) => (
              <li key={`${h.state}-${h.at}-${i}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm">
                <span
                  className={cx(
                    'font-semibold',
                    h.state === 'Failed' ? 'text-danger' : h.state === 'AwaitingGas' ? 'text-warn' : h.state === 'Completed' ? 'text-ok' : 'text-navy',
                  )}
                >
                  {TRANSFER_LABEL[h.state]}
                </span>
                <span className="num text-xs text-fg-faint">{fmtDate(h.at)}</span>
                {h.note && <span className="w-full text-xs text-fg-muted sm:w-auto">{h.note}</span>}
              </li>
            ))}
          </ol>
        </details>
      )}
    </article>
  );
}

/** Compact row for overview lists. */
export function TransferRow({ t }: { t: TransferView }) {
  const idx = stepIndex(t);
  const halted = t.state === 'Failed' || t.state === 'AwaitingGas';
  const doneAll = t.state === 'Completed' && t.verified;
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-navy">
            <span className="num">{fmtUsdc(t.burned && t.burned !== '0' ? t.burned : t.amount, 7)}</span> USDC → <span className="text-sky-ink">{t.destChain}</span>
          </p>
          <p className="text-xs text-fg-faint">
            {t.proposalId > 0 ? `#${t.proposalId}` : 'probe'} · step {Math.min(idx + 1, 8)}/8 · <Ago at={t.updatedAt} />
          </p>
        </div>
        <TransferStateChip t={t} />
      </div>
      <div className="mt-2 flex gap-0.5" aria-hidden>
        {TRANSFER_STEPS.map((s, i) => (
          <span
            key={s}
            className={cx(
              'h-1 flex-1 rounded-full',
              i < idx || doneAll ? 'bg-mint' : i === idx ? (halted ? (t.state === 'Failed' ? 'bg-danger' : 'bg-[#b58325]') : 'bg-sky') : 'bg-ink-700',
            )}
          />
        ))}
      </div>
    </li>
  );
}
