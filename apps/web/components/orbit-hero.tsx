'use client';

import type { OverviewView, ProposalView } from '@orbit/core/view-types';
import { useOrbit } from '@/lib/config';
import { fmtUsdc } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { OrbitFlow } from './orbital-map';

/** Unique proposals from pending + recent (pending can include ones not in the recent list). */
export function flowProposals(o: OverviewView | undefined): ProposalView[] {
  if (!o) return [];
  const m = new Map<string, ProposalView>();
  for (const p of [...o.pending, ...o.recentProposals]) m.set(`${p.treasuryId}-${p.id}`, p);
  return [...m.values()];
}

/** Landing illustration driven by the live overview of the selected treasury. */
export function OrbitHero() {
  const { treasuryId, configError } = useOrbit();
  const ov = useApi<OverviewView>(treasuryId ? `/api/overview?treasury=${treasuryId}` : null, { interval: 10000 });
  const o = ov.data;
  return (
    <div className="card p-4 sm:p-6" data-tour="hero-orbit">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="eyebrow">Live on testnet</p>
      </div>
      <OrbitFlow
        proposals={flowProposals(o)}
        transfers={o?.transfers ?? []}
        pendingCount={o?.pending.length}
        loading={!o && !ov.error && !configError}
        error={!o ? (ov.error ?? configError) : undefined}
        centerSub={o?.treasury ? `${fmtUsdc(o.treasury.balance)} USDC` : undefined}
        showLegend={false}
      />
    </div>
  );
}
