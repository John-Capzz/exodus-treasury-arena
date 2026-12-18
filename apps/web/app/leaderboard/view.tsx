'use client';

import type { AgentView, ForecasterView } from '@orbit/core/view-types';
import { useApi } from '@/lib/use-api';
import { useWallet } from '@/lib/wallet';
import { fmtDate, fmtNum, links, shortAddr } from '@/lib/format';
import { RankBadge } from '@/components/status';
import { AgentMonogram } from '@/components/agents';
import { Card, Chip, cx, DataState, EmptyState, ExtLink, PageHeader, TxLink } from '@/components/ui';

type Board = { forecasters: ForecasterView[]; agents: AgentView[] };

export function LeaderboardView() {
  const q = useApi<Board>('/api/leaderboard', { interval: 20000 });
  const { address } = useWallet();
  const me = q.data?.forecasters.find((f) => f.address === address);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Leaderboard" title="Rewarding accuracy and compliance">
        XP comes from correct forecasts (more for being right against the crowd), never from volume. Agent reputation comes from compliance and verified executions.
      </PageHeader>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Forecasters" eyebrow="Accuracy shown after 5 resolved forecasts">
          <DataState
            data={q.data?.forecasters}
            error={q.error}
            loading={q.loading}
            onRetry={q.refresh}
            what="forecasters"
            rows={5}
            empty={(d) => (d.length === 0 ? <EmptyState title="No forecasters yet">Register in the Arena to appear here.</EmptyState> : null)}
          >
            {(d) => (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] text-fg-faint">
                      <th className="py-1.5 font-normal">#</th>
                      <th className="py-1.5 font-normal">Forecaster</th>
                      <th className="py-1.5 font-normal">Rank</th>
                      <th className="py-1.5 text-right font-normal">XP</th>
                      <th className="py-1.5 text-right font-normal">Accuracy</th>
                      <th className="py-1.5 text-right font-normal">Streak</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.map((f, i) => (
                      <tr key={f.address} className={cx('border-t border-line', f.address === address && 'bg-gold-dim/20')}>
                        <td className="num py-2 text-fg-faint">{i + 1}</td>
                        <td className="py-2">
                          <ExtLink href={links.stellarAccount(f.address)} className="num text-xs">
                            {shortAddr(f.address)}
                          </ExtLink>
                          {f.address === address && <span className="ml-1 text-[10px] text-gold">you</span>}
                        </td>
                        <td className="py-2">
                          <RankBadge rank={f.rank} />
                        </td>
                        <td className="num py-2 text-right text-gold">{fmtNum(f.xp)}</td>
                        <td className="num py-2 text-right">
                          {f.accuracy === null ? <span className="text-fg-faint" title={`${f.resolved}/5 resolved`}>—</span> : `${(f.accuracy * 100).toFixed(0)}%`}
                          <span className="block text-[10px] text-fg-faint">
                            {f.correct}/{f.resolved}
                          </span>
                        </td>
                        <td className="num py-2 text-right">{f.streak}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </DataState>
        </Card>

        <Card title="Agents" eyebrow="Reputation 0–1000">
          <DataState
            data={q.data?.agents}
            error={q.error}
            loading={q.loading}
            onRetry={q.refresh}
            what="agents"
            rows={3}
            empty={(d) => (d.length === 0 ? <EmptyState title="No agents ranked yet" /> : null)}
          >
            {(d) => (
              <ol className="space-y-3">
                {[...d]
                  .sort((a, b) => b.reputation - a.reputation)
                  .map((a, i) => (
                    <li key={a.id} className="flex items-center gap-3 rounded-lg border border-line bg-ink-900 p-3">
                      <span className="num w-5 text-fg-faint">{i + 1}</span>
                      <AgentMonogram name={a.name} style={a.style} />
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{a.name}</span>
                          <RankBadge rank={a.rank} />
                          {a.provisional && <Chip tone="muted">provisional</Chip>}
                        </p>
                        <p className="mt-0.5 text-xs text-fg-muted">
                          Compliance <span className="num">{(a.components.compliance * 100).toFixed(0)}%</span> · execution{' '}
                          <span className="num">{(a.components.executionSuccess * 100).toFixed(0)}%</span> · {a.stats.completedTransfers} verified transfers
                        </p>
                      </div>
                      <span className="num text-xl text-gold">{a.reputation.toFixed(0)}</span>
                    </li>
                  ))}
              </ol>
            )}
          </DataState>
        </Card>
      </div>

      <Card title="Achievements" eyebrow={address ? 'Yours' : 'Connect a wallet to see yours'}>
        {!address ? (
          <EmptyState title="Connect a wallet to see your achievements" />
        ) : !q.data ? (
          <p className="text-sm text-fg-faint">Loading…</p>
        ) : !me || me.achievements.length === 0 ? (
          <EmptyState title="No achievements yet">Achievements are earned from real, indexed events — forecast, claim, and keep a streak.</EmptyState>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {me.achievements.map((a) => (
              <li key={a.id} className="rounded-lg border border-gold/30 bg-gold-dim/20 p-3">
                <p className="font-display font-semibold text-gold">{a.name}</p>
                <p className="mt-0.5 text-xs text-fg-muted">{a.description}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-fg-faint">
                  {fmtDate(a.earnedAt)}
                  {a.evidence && <TxLink tx={a.evidence} />}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
