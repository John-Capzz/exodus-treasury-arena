'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { ForecasterView, AgentView, MarketView, MissionView } from '@orbit/core/view-types';
import { useApi, useNow } from '@/lib/use-api';
import { useWallet } from '@/lib/wallet';
import { fmtNum, shortAddr } from '@/lib/format';
import { CreateMarketForm, MarketCard, PlayerPanel } from '@/components/markets';
import { MissionCard } from '@/components/feed';
import { RankBadge } from '@/components/status';
import { Card, cx, DataState, EmptyState, PageHeader } from '@/components/ui';

type Tab = 'active' | 'upcoming' | 'awaiting' | 'completed';

function bucket(m: MarketView, now: number | null): Tab {
  if (m.status === 'Open') return now !== null && m.open > now ? 'upcoming' : 'active';
  if (m.status === 'Closed') return 'awaiting';
  return 'completed';
}

export function ArenaView() {
  const { address } = useWallet();
  const markets = useApi<MarketView[]>(`/api/markets${address ? `?player=${address}` : ''}`, { interval: 8000 });
  const missions = useApi<MissionView[]>('/api/missions', { interval: 20000 });
  const board = useApi<{ forecasters: ForecasterView[]; agents: AgentView[] }>('/api/leaderboard', { interval: 30000 });
  const now = useNow(5000);
  const [tab, setTab] = useState<Tab>('active');
  const missionById = new Map((missions.data ?? []).map((m) => [m.id, m]));

  const counts: Record<Tab, number> = { active: 0, upcoming: 0, awaiting: 0, completed: 0 };
  (markets.data ?? []).forEach((m) => counts[bucket(m, now)]++);
  const TABS: { id: Tab; label: string }[] = [
    { id: 'active', label: 'Active' },
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'awaiting', label: 'Awaiting resolution' },
    { id: 'completed', label: 'Completed' },
  ];

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Arena" title="Forecast the move">
        Objective YES/NO questions resolved on-chain by two independent oracles. Points are virtual and non-redeemable: your forecasts become the consensus signal that
        agents use to propose treasury actions.
      </PageHeader>

      <Card>
        <PlayerPanel />
      </Card>

      <section aria-labelledby="missions-h">
        <h2 id="missions-h" className="mb-3 text-lg font-semibold">
          Missions
        </h2>
        <DataState
          data={missions.data}
          error={missions.error}
          loading={missions.loading}
          onRetry={missions.refresh}
          what="missions"
          empty={(d) => (d.length === 0 ? <EmptyState title="No missions yet">Missions group markets and treasury actions into objectives.</EmptyState> : null)}
        >
          {(d) => (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {[...d]
                .sort((a, b) => ['Active', 'Upcoming', 'Completed'].indexOf(a.status) - ['Active', 'Upcoming', 'Completed'].indexOf(b.status))
                .map((m) => (
                  <MissionCard key={m.id} m={m} />
                ))}
            </div>
          )}
        </DataState>
      </section>

      <section aria-labelledby="markets-h">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h2 id="markets-h" className="text-lg font-semibold">
            Markets
          </h2>
          <div role="tablist" aria-label="Market status" className="flex flex-wrap gap-1 rounded-lg border border-line bg-ink-850 p-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cx('rounded-md px-2.5 py-1 text-xs', tab === t.id ? 'bg-ink-700 text-fg' : 'text-fg-muted hover:text-fg')}
              >
                {t.label} <span className="num text-fg-faint">{counts[t.id]}</span>
              </button>
            ))}
          </div>
        </div>
        <DataState data={markets.data} error={markets.error} loading={markets.loading} onRetry={markets.refresh} what="markets" rows={4}>
          {(d) => {
            const list = d.filter((m) => bucket(m, now) === tab);
            if (list.length === 0) return <EmptyState title={`No ${TABS.find((t) => t.id === tab)!.label.toLowerCase()} markets`}>Create one below, or check another tab.</EmptyState>;
            return (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" role="tabpanel">
                {list.map((m) => (
                  <MarketCard key={m.id} m={m} mission={missionById.get(m.missionId)} />
                ))}
              </div>
            );
          }}
        </DataState>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card title="Create a market" eyebrow="Objective template">
          <CreateMarketForm missions={(missions.data ?? []).filter((m) => m.status !== 'Completed')} />
        </Card>
        <Card title="Top forecasters" eyebrow="Leaderboard" actions={<Link href="/leaderboard" className="text-xs text-silver underline">Full leaderboard</Link>}>
          <DataState
            data={board.data?.forecasters}
            error={board.error}
            loading={board.loading}
            onRetry={board.refresh}
            what="the leaderboard"
            empty={(f) => (f.length === 0 ? <EmptyState title="No forecasters ranked yet" /> : null)}
          >
            {(f) => (
              <ol className="divide-y divide-line">
                {f.slice(0, 5).map((p, i) => (
                  <li key={p.address} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span className="flex items-center gap-2">
                      <span className="num w-5 text-fg-faint">{i + 1}</span>
                      <span className="num text-fg">{shortAddr(p.address)}</span>
                      <RankBadge rank={p.rank} />
                    </span>
                    <span className="num text-gold">{fmtNum(p.xp)} XP</span>
                  </li>
                ))}
              </ol>
            )}
          </DataState>
        </Card>
      </div>
    </div>
  );
}
