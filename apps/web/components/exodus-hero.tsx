'use client';

import type { OverviewView, ProposalView } from '@exodus-arena/core/view-types';
import { useExodus } from '@/lib/config';
import { fmtUsdc } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { ExodusFlow } from './flow-map';
import { useTour } from './tour';
import { Button, cx, Dot, Skeleton } from './ui';
import { Icon } from './glyphs';

/** Unique proposals from pending + recent (pending can include ones not in the recent list). */
export function flowProposals(o: OverviewView | undefined): ProposalView[] {
  if (!o) return [];
  const m = new Map<string, ProposalView>();
  for (const p of [...o.pending, ...o.recentProposals]) m.set(`${p.treasuryId}-${p.id}`, p);
  return [...m.values()];
}

function useOverview(interval = 10000) {
  const { treasuryId, configError } = useExodus();
  const ov = useApi<OverviewView>(treasuryId ? `/api/overview?treasury=${treasuryId}` : null, { interval });
  return { ...ov, configError };
}

/** Landing illustration: the signature flow map, driven by the live overview of the selected treasury. */
export function ExodusHero() {
  const ov = useOverview();
  const o = ov.data;
  return (
    <div className="starfield relative overflow-hidden rounded-xl bg-sunken/60 p-3 ring-1 ring-line sm:p-6" data-tour="hero-exodus">
      <p className="absolute top-4 left-4 z-10 inline-flex items-center gap-2 rounded-full bg-paper px-3 py-1 text-xs font-semibold text-navy shadow-[var(--shadow-soft)] sm:top-6 sm:left-6">
        <Dot tone="ok" live /> Live on Stellar testnet
      </p>
      <div className="pt-8 sm:pt-4">
        <ExodusFlow
          proposals={flowProposals(o)}
          transfers={o?.transfers ?? []}
          pendingCount={o?.pending.length}
          loading={!o && !ov.error && !ov.configError}
          error={!o ? (ov.error ?? ov.configError) : undefined}
          centerSub={o?.treasury ? `$${fmtUsdc(o.treasury.balance, 0, 0)}` : undefined}
          showLegend={false}
        />
      </div>
    </div>
  );
}

/** Four real numbers from the live overview. Nothing here is decorative. */
export function LiveStats() {
  const ov = useOverview(15000);
  const o = ov.data;
  const verified = o?.transfers.filter((t) => t.state === 'Completed' && t.verified).length;
  const open = o?.markets.filter((m) => m.status === 'Open').length;
  const items: { label: string; value: string | number | undefined; sub: string; icon: Parameters<typeof Icon>[0]['name']; tint: string }[] = [
    { label: 'In the treasury', value: o?.treasury ? `${fmtUsdc(o.treasury.balance)}` : undefined, sub: 'USDC on Stellar testnet', icon: 'vault', tint: 'bg-cobalt-soft text-cobalt' },
    { label: 'Open markets', value: open, sub: `${o?.missions.filter((m) => m.status === 'Active').length ?? '–'} active missions`, icon: 'forecast', tint: 'bg-coral-soft text-coral-ink' },
    { label: 'Awaiting approval', value: o?.pending.length, sub: 'proposals that need the owner', icon: 'approve', tint: 'bg-warn-dim text-warn' },
    { label: 'Verified on Base', value: verified, sub: 'CCTP transfers, independently checked', icon: 'target', tint: 'bg-mint-soft text-ok' },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((it) => (
        <div key={it.label} className="card p-5">
          <span className={cx('grid size-10 place-items-center rounded-lg', it.tint)}>
            <Icon name={it.icon} size={20} />
          </span>
          <p className="mt-4 text-sm font-medium text-fg-muted">{it.label}</p>
          {it.value === undefined ? <Skeleton className="mt-2 h-9 w-20" /> : <p className="figure mt-1.5 text-[2.25rem] text-navy">{it.value}</p>}
          <p className="mt-1 text-xs text-fg-faint">{it.sub}</p>
        </div>
      ))}
      {ov.error && !o && <p className="col-span-full text-sm text-danger">Live numbers unavailable: {ov.error}</p>}
    </div>
  );
}

export function StartTourButton({ className, size = 'lg' }: { className?: string; size?: 'md' | 'lg' }) {
  const { start } = useTour();
  return (
    <Button variant="secondary" size={size} onClick={start} className={className}>
      <Icon name="spark" size={18} className="text-coral" />
      Take the 1-minute tour
    </Button>
  );
}
