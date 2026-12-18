'use client';

import { useState } from 'react';
import type { TreasuryView } from '@orbit/core/view-types';
import { treasury as tc } from '@/lib/contracts';
import { domainName, fmtDuration, fmtUsdc, links, pct, toBigInt, ZERO } from '@/lib/format';
import { useTxRunner } from '@/lib/tx';
import { OwnerGate, useIsOwner } from './proposals';
import { TxStatusLine } from './tx-status';
import { Button, Chip, ConfirmModal, cx, ExtLink, Meter } from './ui';

export function PauseControl({ t }: { t: TreasuryView }) {
  const isOwner = useIsOwner(t.owner);
  const tx = useTxRunner();
  const [ask, setAsk] = useState(false);
  return (
    <div className="flex flex-col items-start gap-1.5">
      {t.paused ? (
        <Button size="sm" variant="ok" disabled={!isOwner || tx.busy || !!tx.blocker} onClick={() => void tx.run('Unpause treasury', (ctx, p) => tc.unpause(ctx, t.id, p))}>
          Unpause treasury
        </Button>
      ) : (
        <Button size="sm" variant="danger" disabled={!isOwner || tx.busy || !!tx.blocker} onClick={() => setAsk(true)}>
          Emergency pause
        </Button>
      )}
      <OwnerGate isOwner={isOwner} blocker={tx.blocker} action="pause or unpause" />
      <TxStatusLine tx={tx} />
      <ConfirmModal
        open={ask}
        onClose={() => setAsk(false)}
        onConfirm={() => void tx.run('Emergency pause', (ctx, p) => tc.pause(ctx, t.id, p))}
        title="Pause the treasury?"
        confirmLabel="Sign pause"
        variant="danger"
      >
        <p>Pausing is enforced by the contract: every new proposal and every execution is rejected until you unpause. Withdrawals to the owner keep working.</p>
      </ConfirmModal>
    </div>
  );
}

export function availableToday(t: TreasuryView): bigint {
  const a = toBigInt(t.policy.dailyLimit) - toBigInt(t.spentToday);
  return a > ZERO ? a : ZERO;
}

/** Balance, daily headroom and the active on-chain policy. */
export function TreasuryStats({ t, showPause = true }: { t: TreasuryView; showPause?: boolean }) {
  const spent = toBigInt(t.spentToday);
  const limit = toBigInt(t.policy.dailyLimit);
  const used = pct(spent, limit);
  const avail = availableToday(t);
  const meterTone = used >= 90 ? 'danger' : used >= 60 ? 'warn' : 'ok';
  return (
    <section className="card overflow-hidden" data-tour="treasury" aria-labelledby="treasury-h">
      <div className="grid gap-6 p-5 sm:p-6 md:grid-cols-[1.1fr_1fr]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="treasury-h" className="eyebrow">
              Treasury balance
            </h2>
            {t.paused ? <Chip tone="danger">Paused</Chip> : <Chip tone="ok">Guardian active</Chip>}
          </div>
          <p className="num mt-2 text-[2.5rem] leading-none font-medium text-fg sm:text-[3rem]">
            {fmtUsdc(t.balance)}
            <span className="ml-2 align-baseline font-sans text-base font-medium text-fg-faint">USDC</span>
          </p>
          <p className="mt-2 text-sm text-fg-faint">
            <ExtLink href={t.explorerUrl || links.stellarContract(t.id)}>{t.name} on Stellar Expert ↗</ExtLink>
          </p>
        </div>
        <div className="flex flex-col justify-end">
          <p className="eyebrow">Available today</p>
          <p className={cx('num mt-2 text-[1.75rem] leading-none font-medium', avail === ZERO ? 'text-danger' : 'text-fg')}>
            {fmtUsdc(avail)}
            <span className="ml-1.5 font-sans text-sm text-fg-faint">USDC</span>
          </p>
          <div className="mt-3">
            <Meter value={used} label="Daily limit used" tone={meterTone} thick />
          </div>
          <p className="mt-2 text-xs text-fg-faint">
            Daily limit {fmtUsdc(t.policy.dailyLimit)} − spent {fmtUsdc(t.spentToday)} ({used.toFixed(0)}%) · resets at 00:00 UTC
          </p>
        </div>
      </div>
      <div className="border-t border-line bg-ink-900/40 px-5 py-4 sm:px-6">
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-fg-faint">Max per transaction</dt>
              <dd className="num mt-0.5 text-fg">{fmtUsdc(t.policy.maxPerTx)}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg-faint">Owner approval above</dt>
              <dd className="num mt-0.5 text-fg">{fmtUsdc(t.policy.approvalThreshold)}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg-faint">Allowed chains</dt>
              <dd className="mt-0.5 truncate text-fg">{t.policy.allowedDomains.map(domainName).join(', ') || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg-faint">Policy</dt>
              <dd className="mt-0.5 text-fg">
                <span className="num">v{t.policy.version}</span>
                <span className="text-fg-faint"> · {t.policy.minIntervalSecs > 0 ? `${fmtDuration(t.policy.minIntervalSecs)} min interval` : 'no interval'}</span>
              </dd>
            </div>
          </dl>
          {showPause && (
            <div className="border-t border-line/70 pt-4">
              <PauseControl t={t} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
