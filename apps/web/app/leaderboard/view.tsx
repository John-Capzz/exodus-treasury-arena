'use client';

import type { AgentView, ForecasterView } from '@orbit/core/view-types';
import { useApi } from '@/lib/use-api';
import { useWallet } from '@/lib/wallet';
import { fmtDate, fmtNum, links, shortAddr } from '@/lib/format';
import { RankBadge } from '@/components/status';
import { AgentMonogram } from '@/components/agents';
import { Icon, Planet } from '@/components/glyphs';
import { Card, Chip, cx, DataState, EmptyState, ErrorState, ExtLink, Meter, PageHeader, SkeletonRows, TxLink } from '@/components/ui';

type Board = { forecasters: ForecasterView[]; agents: AgentView[] };

const PLACE: { colors: [string, string]; pedestal: string; height: string; ink: string }[] = [
  { colors: ['#ffa07f', '#ff6b3d'], pedestal: 'bg-coral-soft', height: 'h-28 sm:h-36', ink: 'text-coral-ink' },
  { colors: ['#b3a9ff', '#7c6cf2'], pedestal: 'bg-lavender-soft', height: 'h-20 sm:h-24', ink: 'text-lavender-ink' },
  { colors: ['#8fd0ff', '#38a3ee'], pedestal: 'bg-sky-soft', height: 'h-14 sm:h-16', ink: 'text-sky-ink' },
];

export function LeaderboardView() {
  const q = useApi<Board>('/api/leaderboard', { interval: 20000 });
  const { address } = useWallet();
  const me = q.data?.forecasters.find((f) => f.address === address);
  const anyProvisional = (q.data?.forecasters ?? []).some((f) => f.provisional) || (q.data?.agents ?? []).some((a) => a.provisional);

  return (
    <div className="space-y-12">
      <PageHeader eyebrow="Leaderboard" accent="coral" title="Rewarding accuracy and compliance">
        XP comes from correct forecasts (more for being right against the crowd), never from volume. Agent reputation comes from compliance and verified executions.
      </PageHeader>

      {/* Hero: podium */}
      <section aria-labelledby="podium-h" className="card relative overflow-hidden px-4 pt-7 sm:px-8 sm:pt-9">
        <svg aria-hidden viewBox="0 0 800 220" className="pointer-events-none absolute bottom-0 left-1/2 h-[13.75rem] w-[50rem] max-w-none -translate-x-1/2">
          <ellipse cx="400" cy="200" rx="380" ry="120" fill="none" stroke="#ff6b3d" strokeOpacity="0.16" strokeWidth="1.5" strokeDasharray="3 8" />
          <ellipse cx="400" cy="200" rx="260" ry="80" fill="none" stroke="#7c6cf2" strokeOpacity="0.12" strokeWidth="1.5" />
        </svg>
        <div className="relative flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-coral-ink">Top forecasters</p>
            <h2 id="podium-h" className="mt-1 text-[1.5rem] font-bold tracking-[-0.03em] sm:text-[1.875rem]">
              The podium
            </h2>
          </div>
          {anyProvisional && (
            <p className="flex max-w-xs items-start gap-1.5 text-xs text-fg-faint">
              <Icon name="clock" size={14} className="mt-px" />
              Ranks marked provisional have fewer than 5 resolved forecasts and can still change.
            </p>
          )}
        </div>
        <div className="relative mt-6">
          {q.data === undefined ? (
            q.error ? (
              <div className="pb-7">
                <ErrorState error={q.error} onRetry={q.refresh} what="the podium" />
              </div>
            ) : (
              <div className="pb-7">
                <SkeletonRows rows={2} />
              </div>
            )
          ) : q.data.forecasters.length === 0 ? (
            <div className="pb-7">
              <EmptyState title="The podium is empty">Register in the Arena and make a forecast to claim the first spot.</EmptyState>
            </div>
          ) : (
            <Podium top={q.data.forecasters.slice(0, 3)} me={address} />
          )}
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.25fr_1fr]">
        <Card title="Forecasters" eyebrow="Accuracy shown after 5 resolved forecasts">
          <DataState
            data={q.data?.forecasters}
            error={q.error}
            loading={q.loading}
            onRetry={q.refresh}
            what="forecasters"
            rows={5}
            empty={(d) => (d.length === 0 ? <EmptyState compact title="No forecasters yet">Register in the Arena to appear here.</EmptyState> : null)}
          >
            {(d) => (
              <div className="relative -mx-2 overflow-x-auto px-2">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-fg-faint">
                      <th className="pb-2 font-medium">#</th>
                      <th className="pb-2 font-medium">Forecaster</th>
                      <th className="hidden pb-2 font-medium sm:table-cell">Rank</th>
                      <th className="pb-2 pl-3 text-right font-medium">XP</th>
                      <th className="pb-2 pl-3 text-right font-medium">Accuracy</th>
                      <th className="pb-2 pl-3 text-right font-medium">Streak</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.map((f, i) => (
                      <tr key={f.address} className={cx('border-t border-line transition-colors hover:bg-ivory', f.address === address && 'bg-coral-soft/50')}>
                        <td className="py-3 pr-2">
                          <span className={cx('figure grid size-7 place-items-center rounded-full text-sm', i < 3 ? cx(PLACE[i]!.pedestal, PLACE[i]!.ink) : 'text-fg-faint')}>{i + 1}</span>
                        </td>
                        <td className="py-3">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <ExtLink href={links.stellarAccount(f.address)} className="mono text-xs">
                              {shortAddr(f.address)}
                            </ExtLink>
                            {f.address === address && <span className="text-xs font-semibold text-coral-ink">you</span>}
                            {f.provisional && (
                              <Chip tone="muted" title="Fewer than 5 resolved forecasts">
                                provisional
                              </Chip>
                            )}
                          </span>
                        </td>
                        <td className="hidden py-3 sm:table-cell">
                          <RankBadge rank={f.rank} />
                        </td>
                        <td className="num py-3 text-right font-semibold text-coral-ink">{fmtNum(f.xp)}</td>
                        <td className="num py-3 text-right">
                          {f.accuracy === null ? (
                            <span className="text-fg-faint" title={`${f.resolved}/5 resolved`}>
                              —
                            </span>
                          ) : (
                            <span className="font-semibold text-navy">{(f.accuracy * 100).toFixed(0)}%</span>
                          )}
                          <span className="block text-xs text-fg-faint">
                            {f.correct}/{f.resolved}
                          </span>
                        </td>
                        <td className="num py-3 text-right">{f.streak}</td>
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
            empty={(d) => (d.length === 0 ? <EmptyState compact title="No agents ranked yet" /> : null)}
          >
            {(d) => (
              <ol className="space-y-3">
                {[...d]
                  .sort((a, b) => b.reputation - a.reputation)
                  .map((a, i) => (
                    <li key={a.id} className="rounded-2xl bg-sunken/70 p-4">
                      <div className="flex items-center gap-3">
                        <span className="num w-4 shrink-0 text-sm text-fg-faint">{i + 1}</span>
                        <span className="shrink-0 px-2">
                          <AgentMonogram name={a.name} style={a.style} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-display text-[1.125rem] font-bold text-navy">{a.name}</p>
                          <p className="mt-1 flex flex-wrap items-center gap-1.5">
                            <RankBadge rank={a.rank} />
                            {a.provisional && (
                              <Chip tone="muted" title="Too little evidence yet for a settled reputation">
                                provisional
                              </Chip>
                            )}
                          </p>
                        </div>
                        <span className="figure shrink-0 text-[1.75rem] text-lavender-ink">{a.reputation.toFixed(0)}</span>
                      </div>
                      <p className="mt-3 text-xs text-fg-muted">
                        Compliance <span className="num">{(a.components.compliance * 100).toFixed(0)}%</span> · execution{' '}
                        <span className="num">{(a.components.executionSuccess * 100).toFixed(0)}%</span> · {a.stats.completedTransfers} verified transfers
                      </p>
                      <div className="mt-2">
                        <Meter value={a.reputation} max={1000} label={`${a.name} reputation ${a.reputation.toFixed(0)} of 1000`} tone={a.reputation >= 700 ? 'ok' : 'neutral'} />
                      </div>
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
          q.error ? <ErrorState error={q.error} onRetry={q.refresh} what="achievements" /> : <SkeletonRows rows={2} />
        ) : !me || me.achievements.length === 0 ? (
          <EmptyState title="No achievements yet">Achievements are earned from real, indexed events — forecast, claim, and keep a streak.</EmptyState>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {me.achievements.map((a) => (
              <li key={a.id} className="flex gap-3 rounded-2xl bg-coral-soft p-4">
                <Planet colors={['#ffa07f', '#ff6b3d']} icon="trophy" size={40} />
                <div className="min-w-0">
                  <p className="font-display font-bold text-coral-ink">{a.name}</p>
                  <p className="mt-0.5 text-xs text-fg-muted">{a.description}</p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-fg-faint">
                    {fmtDate(a.earnedAt)}
                    {a.evidence ? <TxLink tx={a.evidence} /> : <span>no tx evidence</span>}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

/** First place in the middle, second left, third right. Renders only the places the data has. */
function Podium({ top, me }: { top: ForecasterView[]; me: string | null | undefined }) {
  const order = top.length === 3 ? [1, 0, 2] : top.length === 2 ? [1, 0] : [0];
  return (
    <ol className="mx-auto flex max-w-3xl items-end justify-center gap-2 sm:gap-5" aria-label="Top forecasters podium">
      {order.map((idx) => {
        const f = top[idx]!;
        const p = PLACE[idx]!;
        return (
          <li key={f.address} className="flex w-1/3 max-w-[13rem] min-w-0 animate-enter flex-col items-center text-center" style={{ animationDelay: `${(2 - idx) * 90}ms`}}>
            <span className="sr-only">Place {idx + 1}: </span>
            <Planet colors={p.colors} size={idx === 0 ? 64 : 52} ring={idx === 0}>
              <span className="font-display font-extrabold" style={{ fontSize: idx === 0 ? 26 : 21 }}>
                {idx + 1}
              </span>
            </Planet>
            <ExtLink href={links.stellarAccount(f.address)} className="mono mt-4 max-w-full truncate text-xs">
              {shortAddr(f.address)}
            </ExtLink>
            {f.address === me && <span className="text-xs font-semibold text-coral-ink">you</span>}
            <p className={cx('figure mt-1.5 text-[1.5rem] sm:text-[2rem]', p.ink)}>
              {fmtNum(f.xp)}
              <span className="ml-1 text-sm">XP</span>
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-1">
              <span className="hidden sm:inline-flex">
                <RankBadge rank={f.rank} />
              </span>
              {f.provisional && (
                <Chip tone="muted" title="Fewer than 5 resolved forecasts">
                  provisional
                </Chip>
              )}
            </div>
            <div className={cx('mt-3 grid w-full place-items-center rounded-t-2xl', p.pedestal, p.height)}>
              <span className={cx('figure text-[2rem] opacity-60 sm:text-[2.75rem]', p.ink)} aria-hidden>
                {idx + 1}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
