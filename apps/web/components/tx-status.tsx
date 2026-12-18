'use client';

import type { TxPhase } from '@/lib/tx';
import { links, shortAddr } from '@/lib/format';
import { cx, ExtLink, Spinner } from './ui';

const STEPS: { phase: Exclude<TxPhase, 'idle' | 'error' | 'rejected'>; label: string }[] = [
  { phase: 'simulating', label: 'Preparing' },
  { phase: 'signing', label: 'Awaiting signature' },
  { phase: 'submitted', label: 'Processing' },
  { phase: 'confirmed', label: 'Confirmed' },
];

export const PHASE_TEXT: Record<TxPhase, string> = {
  idle: '',
  simulating: 'Preparing — simulating against the contract…',
  signing: 'Awaiting your signature in the wallet…',
  submitted: 'Submitted — processing on the Stellar ledger…',
  confirmed: 'Confirmed on Stellar testnet.',
  rejected: 'Signature declined. Nothing was submitted.',
  error: 'Failed.',
};

type TxLike = { phase: TxPhase; hash?: string; error?: string };

/**
 * Inline lifecycle for a wallet-signed transaction:
 * Preparing → Awaiting signature → Processing → Confirmed (or Declined / Failed).
 * "Confirmed" is shown only after the ledger confirms; never on submit.
 */
export function TxStatusLine({ tx }: { tx: TxLike }) {
  if (tx.phase === 'idle') return null;
  const failed = tx.phase === 'error' || tx.phase === 'rejected';
  const idx = STEPS.findIndex((s) => s.phase === tx.phase);
  const box =
    tx.phase === 'error'
      ? 'border-danger/25 bg-danger-dim/70'
      : tx.phase === 'rejected'
        ? 'border-line bg-ink-800'
        : tx.phase === 'confirmed'
          ? 'border-ok/25 bg-ok-dim/70'
          : 'border-cobalt/15 bg-cobalt-soft/60';
  return (
    <div role="status" aria-live="polite" className={cx('w-full max-w-md animate-fade space-y-2 rounded-2xl border px-3.5 py-2.5 text-xs', box)} data-testid="tx-status">
      {!failed && (
        <ol className="flex items-center gap-1.5" aria-label="Transaction progress">
          {STEPS.map((s, i) => {
            const done = i < idx || tx.phase === 'confirmed';
            const cur = i === idx && tx.phase !== 'confirmed';
            return (
              <li key={s.phase} className="flex flex-1 flex-col gap-1" aria-current={cur ? 'step' : undefined}>
                <span className={cx('h-1.5 rounded-full transition-colors duration-300', done ? 'bg-mint' : cur ? 'animate-pulse bg-cobalt' : 'bg-ink-700')} />
                <span className={cx('hidden text-[0.6875rem] leading-none font-semibold sm:block', done ? 'text-ok' : cur ? 'text-cobalt' : 'text-fg-faint')}>{s.label}</span>
                <span className="sr-only">
                  {s.label}
                  {done ? ' (done)' : cur ? ' (in progress)' : ''}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <p
        className={cx(
          'flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-medium',
          tx.phase === 'error' ? 'text-danger' : tx.phase === 'rejected' ? 'text-fg-muted' : tx.phase === 'confirmed' ? 'text-ok' : 'text-cobalt-deep',
        )}
      >
        {!failed && tx.phase !== 'confirmed' && <Spinner className="size-3" />}
        <span>{tx.phase === 'error' ? (tx.error ?? PHASE_TEXT.error) : tx.phase === 'rejected' ? PHASE_TEXT.rejected : PHASE_TEXT[tx.phase]}</span>
        {tx.hash && (
          <ExtLink href={links.stellarTx(tx.hash)} className="mono">
            {shortAddr(tx.hash, 6)} ↗
          </ExtLink>
        )}
      </p>
    </div>
  );
}
