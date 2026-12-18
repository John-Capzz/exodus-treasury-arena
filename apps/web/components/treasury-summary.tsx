'use client';

import type { TreasuryView } from '@orbit/core/view-types';
import { treasury as tc } from '@/lib/contracts';
import { domainName, fmtUsdc, links, pct, toBigInt } from '@/lib/format';
import { useTxRunner } from '@/lib/tx';
import { useIsOwner, TxStatusLine } from './proposals';
import { Button, Chip, ExtLink, Meter, Stat } from './ui';

export function PauseControl({ t }: { t: TreasuryView }) {
  const isOwner = useIsOwner(t.owner);
  const tx = useTxRunner();
  return (
    <div className="flex flex-col items-start gap-1">
      {t.paused ? (
        <Button size="sm" variant="ok" disabled={!isOwner || tx.busy || !!tx.blocker} onClick={() => void tx.run('Unpause treasury', (ctx, p) => tc.unpause(ctx, t.id, p))}>
          Unpause
        </Button>
      ) : (
        <Button size="sm" variant="danger" disabled={!isOwner || tx.busy || !!tx.blocker} onClick={() => void tx.run('Emergency pause', (ctx, p) => tc.pause(ctx, t.id, p))}>
          Emergency pause
        </Button>
      )}
      {!isOwner && <p className="text-[10px] text-fg-faint">Owner only</p>}
      {isOwner && tx.blocker && <p className="text-[10px] text-warn">{tx.blocker}</p>}
      <TxStatusLine tx={tx} />
    </div>
  );
}

export function TreasuryStats({ t }: { t: TreasuryView }) {
  const spent = toBigInt(t.spentToday);
  const limit = toBigInt(t.policy.dailyLimit);
  const used = pct(spent, limit);
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <div className="card p-4">
        <Stat label="Treasury balance" value={`${fmtUsdc(t.balance)} USDC`} sub={<ExtLink href={t.explorerUrl || links.stellarContract(t.id)}>{t.name} ↗</ExtLink>} />
      </div>
      <div className="card p-4">
        <Stat label="Spent today" value={`${fmtUsdc(t.spentToday)} / ${fmtUsdc(t.policy.dailyLimit)}`} sub={`${used.toFixed(0)}% of daily limit (UTC day)`} tone={used >= 90 ? 'danger' : used >= 60 ? 'warn' : undefined} />
        <div className="mt-2">
          <Meter value={used} label="Daily limit used" tone={used >= 90 ? 'danger' : used >= 60 ? 'warn' : 'ok'} />
        </div>
      </div>
      <div className="card p-4">
        <p className="eyebrow">Policy v{t.policy.version}</p>
        <dl className="mt-1 space-y-0.5 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-fg-faint">Max per tx</dt>
            <dd className="num">{fmtUsdc(t.policy.maxPerTx)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-fg-faint">Owner approval above</dt>
            <dd className="num">{fmtUsdc(t.policy.approvalThreshold)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-fg-faint">Chains</dt>
            <dd className="truncate">{t.policy.allowedDomains.map(domainName).join(', ') || '—'}</dd>
          </div>
        </dl>
      </div>
      <div className="card flex flex-col justify-between gap-2 p-4">
        <div>
          <p className="eyebrow">Guardian state</p>
          <p className="mt-1">{t.paused ? <Chip tone="danger">PAUSED — propose & execute blocked</Chip> : <Chip tone="ok">Active</Chip>}</p>
        </div>
        <PauseControl t={t} />
      </div>
    </div>
  );
}
