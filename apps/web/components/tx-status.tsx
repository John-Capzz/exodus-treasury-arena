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
  return (
    <div role="status" aria-live="polite" className="w-full max-w-md space-y-1.5 text-xs" data-testid="tx-status">
      {!failed && (
        <ol className="flex items-center gap-1" aria-label="Transaction progress">
          {STEPS.map((s, i) => {
            const done = i < idx || tx.phase === 'confirmed';
            const cur = i === idx && tx.phase !== 'confirmed';
            return (
              <li key={s.phase} className="flex flex-1 items-center gap-1" aria-current={cur ? 'step' : undefined}>
                <span className={cx('h-1 flex-1 rounded-full transition-colors duration-300', done ? 'bg-ok' : cur ? 'bg-warn' : 'bg-ink-700')} />
                <span className="sr-only">
                  {s.label}
                  {done ? ' (done)' : cur ? ' (in progress)' : ''}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <p className={cx('flex flex-wrap items-center gap-x-1.5 gap-y-0.5', tx.phase === 'error' ? 'text-danger' : tx.phase === 'rejected' ? 'text-fg-muted' : tx.phase === 'confirmed' ? 'text-ok' : 'text-warn')}>
        {!failed && tx.phase !== 'confirmed' && <Spinner className="size-3" />}
        <span>{tx.phase === 'error' ? tx.error ?? PHASE_TEXT.error : tx.phase === 'rejected' ? PHASE_TEXT.rejected : PHASE_TEXT[tx.phase]}</span>
        {tx.hash && (
          <ExtLink href={links.stellarTx(tx.hash)} className="num">
            {shortAddr(tx.hash, 6)} ↗
          </ExtLink>
        )}
      </p>
    </div>
  );
}
