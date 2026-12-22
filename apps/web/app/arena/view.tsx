'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { ForecasterView, AgentView, MarketView, MissionView } from '@exodus-arena/core/view-types';
import { useHosted } from '@/lib/config';
import { useApi, useNow } from '@/lib/use-api';
import { useWallet } from '@/lib/wallet';
import { fmtDate, fmtNum, shortAddr } from '@/lib/format';
import { AssetCoin, CreateMarketForm, fmtPrice, MarketCard, MarketWhen, OpenRoundButton, PlayerPanel, refLabel, VirtualPointsNote } from '@/components/markets';
import { MarketPhaseChip, RankBadge } from '@/components/status';
import { Icon, Planet, type IconName } from '@/components/glyphs';
import { Card, Chip, cx, DataState, EmptyState, PageHeader, SectionLink, Tabs } from '@/components/ui';
import { Countdown } from '@/components/time';

type Tab = 'active' | 'upcoming' | 'awaiting' | 'completed';

/** Tabs follow the visitor-facing phase computed by the API (see MarketPhase). */
function bucket(m: MarketView, now: number | null): Tab {
  // `now` re-derives Live → Closed between polls so a card never stays "Live" after its close time.
  if (m.phase === 'Live' && now !== null && now >= m.close) return 'awaiting';
  if (m.phase === 'Live') return 'active';
  if (m.phase === 'Opening soon') return 'upcoming';
  if (m.phase === 'Closed' || m.phase === 'Awaiting resolution' || m.phase === 'Disputed') return 'awaiting';
  return 'completed';
}

const KIND: Record<MissionView['kind'], { label: string; icon: IconName; colors: [string, string] }> = {
  MarketForecast: { label: 'Market forecast', icon: 'forecast', colors: ['#c9a36a', '#a7742f'] },
  TreasuryStrategy: { label: 'Treasury strategy', icon: 'strategy', colors: ['#a597b3', '#6e5d7e'] },
  CrossChainExecution: { label: 'Cross-chain execution', icon: 'bridge', colors: ['#4f7a68', '#1f4d3d'] },
  AgentReliability: { label: 'Agent reliability', icon: 'shield', colors: ['#8fb79c', '#3f7a58'] },
  RiskManagement: { label: 'Risk management', icon: 'radar', colors: ['#96b0c0', '#4a6f86'] },
};

const MISSION_ORDER: MissionView['status'][] = ['Active', 'Published', 'Created', 'Upcoming', 'Completed', 'Expired', 'Cancelled'];

export function ArenaView() {
  const { address } = useWallet();
  const markets = useApi<MarketView[]>(`/api/markets${address ? `?player=${address}` : ''}`, { interval: 8000 });
  const missions = useApi<MissionView[]>('/api/missions', { interval: 20000 });
  const board = useApi<{ forecasters: ForecasterView[]; agents: AgentView[] }>('/api/leaderboard', { interval: 30000 });
  const now = useNow(5000);
  const [tab, setTab] = useState<Tab>('active');
  const missionById = new Map((missions.data ?? []).map((m) => [m.id, m]));
  const live = (missions.data ?? []).filter((m) => m.arena === 'v2');
  const history = (missions.data ?? []).filter((m) => m.arena === 'v1');
  const featured = live.find((m) => m.featured && m.status === 'Active') ?? live.find((m) => m.status === 'Active' && m.objectiveKind === 'markets');
  const mine = (markets.data ?? []).filter((m) => m.myPrediction);

  const counts: Record<Tab, number> = { active: 0, upcoming: 0, awaiting: 0, completed: 0 };
  (markets.data ?? []).forEach((m) => counts[bucket(m, now)]++);
  const TABS: { id: Tab; label: string }[] = [
    { id: 'active', label: 'Active' },
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'awaiting', label: 'Awaiting resolution' },
    { id: 'completed', label: 'Completed' },
  ];

  return (
    <div className="space-y-14 sm:space-y-16">
      <div>
        <PageHeader eyebrow="Arena · step 1, Forecast" accent="coral" title="Forecast the move">
          Recurring YES/NO rounds on crypto prices. Each round fixes its opening reference from an on-chain oracle reading and settles from the price recorded at close time.
          Your forecasts become the crowd signal that agents use to propose treasury moves.
        </PageHeader>
        <div className="card animate-enter p-4 [animation-delay:80ms] sm:p-5">
          <PlayerPanel />
        </div>
      </div>

      {/* Hero: missions */}
      <section aria-labelledby="missions-h">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="smallcaps mb-3 text-coral-ink">Missions</p>
            <h2 id="missions-h" className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em] sm:text-[2.25rem]">
              Pick a mission, make your call
            </h2>
          </div>
          <p className="max-w-sm text-sm text-fg-faint">Each mission groups markets around one treasury question. Accurate forecasts earn XP.</p>
        </div>
        <DataState
          data={missions.data}
          error={missions.error}
          loading={missions.loading}
          onRetry={missions.refresh}
          what="missions"
          empty={(d) => (d.length === 0 ? <EmptyState title="No missions yet">Missions group markets and treasury actions into objectives.</EmptyState> : null)}
        >
          {() => (
            <div className="space-y-6">
              {featured && <FeaturedMission m={featured} markets={markets.data ?? []} now={now} />}
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {[...live]
                  .filter((m) => m.id !== featured?.id)
                  .sort((a, b) => MISSION_ORDER.indexOf(a.status) - MISSION_ORDER.indexOf(b.status))
                  .map((m, i) => (
                    <MissionTile key={m.id} m={m} now={now} index={i} />
                  ))}
              </div>
              {history.length > 0 && (
                <details className="group rounded-xl border border-line bg-paper p-5 sm:p-6" data-testid="mission-history">
                  <summary className="cursor-pointer list-none text-sm font-semibold text-fg-muted [&::-webkit-details-marker]:hidden">
                    Earlier missions on the original arena (v1, historical evidence) · {history.length}
                    <span aria-hidden className="ml-2 inline-block transition-transform group-open:rotate-90">›</span>
                  </summary>
                  <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                    {history.map((m, i) => (
                      <MissionTile key={m.id} m={m} now={now} index={i} />
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}
        </DataState>
      </section>

      <section aria-labelledby="markets-h" data-tour="arena-markets">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="smallcaps mb-3 text-coral-ink">Markets</p>
            <h2 id="markets-h" className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em] sm:text-[2.25rem]">
              Where the crowd stands
            </h2>
          </div>
          <Tabs label="Market status" value={tab} onChange={setTab} tabs={TABS.map((t) => ({ ...t, count: counts[t.id] }))} />
        </div>
        <DataState data={markets.data} error={markets.error} loading={markets.loading} onRetry={markets.refresh} what="markets" rows={4}>
          {(d) => {
            const list = d.filter((m) => bucket(m, now) === tab);
            if (list.length === 0)
              return (
                <EmptyState title={`No ${TABS.find((t) => t.id === tab)!.label.toLowerCase()} markets`}>
                  {tab === 'active'
                    ? 'A new round of each mission opens automatically as soon as the previous one closes (or open it yourself from the mission card).'
                    : 'Check another tab.'}
                </EmptyState>
              );
            return (
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3" role="tabpanel">
                {list.map((m) => (
                  <MarketCard key={m.id} m={m} mission={missionById.get(m.missionId)} />
                ))}
              </div>
            );
          }}
        </DataState>
        <VirtualPointsNote className="mt-5 sm:w-fit" />
      </section>

      {address && (
        <Card title="Your forecasts" eyebrow="Signed by your wallet · virtual points" id="my-forecasts-h">
          {mine.length === 0 ? (
            <EmptyState compact title="No forecasts yet">Pick a live round above and sign YES or NO.</EmptyState>
          ) : (
            <ul className="divide-y divide-line" data-testid="my-forecasts">
              {mine.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="flex min-w-0 items-center gap-3">
                    <AssetCoin asset={m.asset} size={30} />
                    <span className="min-w-0">
                      <Link href={`/arena/${m.id}`} className="block truncate font-semibold text-navy hover:text-cobalt">
                        #{m.id} {m.template?.label ?? m.question}
                      </Link>
                      <span className="text-xs text-fg-faint">
                        {m.myPrediction!.yes ? 'YES' : 'NO'} · {fmtNum(m.myPrediction!.points)} pts · {refLabel(m)} {fmtPrice(m.strikeUsd)}
                        {m.myPrediction!.claimed ? ' · claimed' : ''}
                      </span>
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <MarketPhaseChip phase={m.phase} />
                    {m.outcome !== null && m.phase === 'Resolved' && (
                      <Chip tone={m.outcome === m.myPrediction!.yes ? 'ok' : 'danger'}>{m.outcome === m.myPrediction!.yes ? 'Correct' : 'Incorrect'}</Chip>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.45fr_1fr]">
        <Card title="Resolution history" eyebrow="Settled on-chain from Reflector and RedStone prices" id="history-h">
          <DataState data={markets.data} error={markets.error} loading={markets.loading} onRetry={markets.refresh} what="resolution history" rows={3}>
            {(d) => {
              const done = d.filter((m) => bucket(m, now) === 'completed').sort((a, b) => b.resolveAt - a.resolveAt);
              if (done.length === 0) return <EmptyState compact title="Nothing resolved yet">Markets appear here once the oracles settle them.</EmptyState>;
              return (
                <ul className="divide-y divide-line">
                  {done.map((m) => (
                    <ResolvedRow key={m.id} m={m} />
                  ))}
                </ul>
              );
            }}
          </DataState>
        </Card>

        <Card title="Top forecasters" eyebrow="Ranked by XP from accuracy" actions={<SectionLink href="/leaderboard">Leaderboard</SectionLink>}>
          <DataState
            data={board.data?.forecasters}
            error={board.error}
            loading={board.loading}
            onRetry={board.refresh}
            what="the leaderboard"
            empty={(f) => (f.length === 0 ? <EmptyState compact title="No forecasters ranked yet" /> : null)}
          >
            {(f) => (
              <ol className="space-y-2">
                {f.slice(0, 5).map((p, i) => (
                  <li key={p.address} className={cx('flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm', i === 0 ? 'bg-coral-soft' : 'bg-sunken/60')}>
                    <span className="flex min-w-0 items-center gap-3">
                      <span className={cx('figure grid size-7 shrink-0 place-items-center rounded-full text-sm', i === 0 ? 'bg-coral text-[#f4f1e8]' : 'bg-paper text-fg-muted')}>{i + 1}</span>
                      <span className="min-w-0">
                        <span className="mono block truncate text-navy">{shortAddr(p.address)}</span>
                        {p.address === address && <span className="text-xs font-semibold text-coral-ink">you</span>}
                      </span>
                      <span className="hidden sm:inline-flex">
                        <RankBadge rank={p.rank} />
                      </span>
                    </span>
                    <span className="shrink-0 font-semibold text-coral-ink">
                      <span className="num">{fmtNum(p.xp)}</span> XP
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </DataState>
        </Card>
      </div>

      <OperatorTools missions={history.filter((m) => m.status !== 'Completed')} />
    </div>
  );
}

// ---------------------------------------------------------------- missions

function MissionTile({ m, now, index }: { m: MissionView; now: number | null; index: number }) {
  const k = KIND[m.kind] ?? { label: m.kind, icon: 'flag' as IconName, colors: ['#c9a36a', '#a7742f'] as [string, string] };
  const active = m.status === 'Active';
  const done = m.status === 'Completed' || m.status === 'Expired' || m.status === 'Cancelled';
  const waiting = m.status === 'Upcoming' || m.status === 'Published' || m.status === 'Created';
  const total = Math.max(1, m.end - m.start);
  const elapsed = now === null ? null : Math.max(0, Math.min(1, (now - m.start) / total));
  const progress = done ? 1 : now !== null && now < m.start ? 0 : elapsed;
  return (
    <article
      className={cx(
        'relative flex animate-enter flex-col overflow-hidden rounded-xl border p-6',
        active ? 'border-coral/30 bg-coral-soft shadow-[0_24px_48px_-28px_rgb(167_116_47/0.7)]' : 'border-line bg-paper shadow-[var(--shadow-soft)]',
      )}
      style={{ animationDelay: `${index * 70}ms` }}
    >
      {/* orbit motif */}
      <svg aria-hidden viewBox="0 0 200 120" className="pointer-events-none absolute -top-6 -right-10 h-36 w-60">
        <ellipse cx="120" cy="60" rx="92" ry="30" fill="none" stroke={k.colors[1]} strokeOpacity={active ? 0.35 : 0.18} strokeWidth="1.5" strokeDasharray="3 6" transform="rotate(-14 120 60)" />
        <ellipse cx="120" cy="60" rx="60" ry="19" fill="none" stroke={k.colors[1]} strokeOpacity={active ? 0.25 : 0.12} strokeWidth="1.5" transform="rotate(-14 120 60)" />
      </svg>
      <div className="relative flex items-start justify-between gap-3">
        <Planet colors={done ? ['#d8d2c4', '#a8a08f'] : k.colors} icon={k.icon} size={56} ring={active} />
        <span className="flex flex-col items-end gap-1">
          <Chip tone={active ? 'gold' : waiting ? 'neutral' : 'muted'} className={active ? 'border-coral/30 bg-paper' : undefined}>
            {active && <span aria-hidden className="size-1.5 animate-breathe rounded-full bg-coral" />}
            {m.status === 'Published' && now !== null && now >= m.start ? 'Opening soon' : m.status}
          </Chip>
          {m.difficulty && <span className="text-xs font-semibold text-fg-faint">{m.difficulty}</span>}
        </span>
      </div>
      <p className={cx('relative mt-5 text-xs font-semibold', active ? 'text-coral-ink' : 'text-fg-faint')}>
        Mission #{m.id} · {m.category ?? k.label}
      </p>
      <h3 className={cx('relative mt-1 text-[1.375rem] leading-tight font-semibold tracking-[-0.025em]', done && 'text-fg-muted')}>{m.title}</h3>
      {m.description && <p className="relative mt-2 text-sm leading-relaxed text-fg-muted">{m.description}</p>}
      {m.objectiveKind === 'treasury' && m.objective && (
        <p className="relative mt-3 rounded-xl bg-paper/80 px-3 py-2 text-xs leading-relaxed text-fg-muted ring-1 ring-line">
          <span className="font-semibold text-navy">Objective: </span>
          {m.objective}{' '}
          <Link href="/treasury#agent-activation-h" className="link">
            Start on your treasury →
          </Link>
        </p>
      )}

      <div className="relative mt-5">
        <div className="flex items-center justify-between text-xs text-fg-muted">
          <span className="inline-flex items-center gap-1.5">
            <Icon name="clock" size={14} />
            {now !== null && now < m.start ? (
              <>
                starts <Countdown to={m.start} prefix="in" past="now" />
              </>
            ) : active ? (
              <>
                ends <Countdown to={m.end} prefix="in" past="now" />
              </>
            ) : (
              <>ended {fmtDate(m.end)}</>
            )}
          </span>
          {progress !== null && <span className="num">{Math.round(progress * 100)}%</span>}
        </div>
        <div
          className={cx('mt-1.5 h-2 overflow-hidden rounded-full', active ? 'bg-paper' : 'bg-ink-750')}
          role="meter"
          aria-label={`Mission time elapsed`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress === null ? undefined : Math.round(progress * 100)}
        >
          <div className={cx('h-full rounded-full transition-[width] duration-700', active ? 'bg-coral' : done ? 'bg-silver-dim' : 'bg-cobalt')} style={{ width: `${(progress ?? 0) * 100}%` }} />
        </div>
      </div>

      <dl className="relative mt-5 grid grid-cols-3 gap-2">
        <div>
          <dt className="text-xs text-fg-faint">Reward</dt>
          <dd className={cx('figure mt-1 text-[1.5rem]', done ? 'text-fg-muted' : 'text-coral-ink')}>
            {fmtNum(m.rewardXp)}
            <span className="ml-0.5 text-sm">XP</span>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-fg-faint">{m.arena === 'v2' && m.objectiveKind === 'markets' ? 'Rounds' : 'Markets'}</dt>
          <dd className="figure mt-1 text-[1.5rem] text-navy">{m.marketIds.length}</dd>
        </div>
        <div>
          <dt className="text-xs text-fg-faint">Proposals</dt>
          <dd className="figure mt-1 text-[1.5rem] text-navy">{m.proposalIds.length}</dd>
        </div>
      </dl>

      {m.templates && m.templates.length > 0 && (
        <ul className="relative mt-5 space-y-2" aria-label="Recurring rounds">
          {m.templates.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-paper/80 px-3 py-2 text-sm ring-1 ring-line">
              <span className="min-w-0">
                <span className="font-semibold text-navy">{t.label}</span>
                <span className="block text-xs text-fg-faint">
                  {t.length} · {fmtDuration(t.durationSecs)} · {t.requireTwoSources ? 'Reflector + RedStone' : 'Reflector only'}
                </span>
              </span>
              {t.liveMarketId !== null ? (
                <Link href={`/arena/${t.liveMarketId}`} className="rounded-full bg-coral px-3 py-1 text-xs font-semibold text-[#f4f1e8] hover:bg-coral-ink">
                  Live #{t.liveMarketId} →
                </Link>
              ) : t.active && !done && now !== null && now >= m.start ? (
                <OpenRoundButton templateId={t.id} label={t.label} />
              ) : (
                <span className="text-xs text-fg-faint">paused</span>
              )}
            </li>
          ))}
        </ul>
      )}

      {m.marketIds.length > 0 && m.arena === 'v1' && (
        <div className="relative mt-auto flex flex-wrap gap-1.5 pt-5">
          {m.marketIds.slice(0, 6).map((id) => (
            <Link
              key={id}
              href={`/arena/${id}`}
              className={cx(
                'inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-colors',
                active ? 'bg-paper text-coral-ink hover:bg-coral hover:text-[#f4f1e8]' : 'bg-sunken text-fg-muted hover:bg-cobalt-soft hover:text-cobalt',
              )}
            >
              Market #{id}
              <span aria-hidden>→</span>
            </Link>
          ))}
        </div>
      )}
    </article>
  );
}

function fmtDuration(secs: number): string {
  if (secs >= 86_400 && secs % 86_400 === 0) return `${secs / 86_400} day${secs === 86_400 ? '' : 's'}`;
  if (secs >= 3600 && secs % 3600 === 0) return `${secs / 3600} h`;
  return `${Math.round(secs / 60)} min`;
}

/** The headline mission with its live rounds, so a first-time visitor can act in one click. */
function FeaturedMission({ m, markets, now }: { m: MissionView; markets: MarketView[]; now: number | null }) {
  const rounds = (m.templates ?? []).map((t) => ({ t, market: markets.find((x) => x.id === t.liveMarketId) }));
  return (
    <article className="card relative overflow-hidden p-6 sm:p-8" data-testid="featured-mission">
      <svg aria-hidden viewBox="0 0 400 200" className="pointer-events-none absolute -top-10 -right-24 h-56 w-[28rem]">
        <ellipse cx="220" cy="100" rx="180" ry="56" fill="none" stroke="#a7742f" strokeOpacity="0.16" strokeWidth="1.5" strokeDasharray="3 7" transform="rotate(-12 220 100)" />
      </svg>
      <div className="relative flex flex-wrap items-center gap-2">
        <Chip tone="gold" className="border-coral/30 bg-paper">
          <span aria-hidden className="size-1.5 animate-breathe rounded-full bg-coral" />
          Featured mission
        </Chip>
        <span className="text-xs font-semibold text-fg-faint">
          #{m.id} · {m.category} · {m.difficulty} · {fmtNum(m.rewardXp)} XP
        </span>
      </div>
      <h3 className="relative mt-3 text-[1.75rem] leading-tight font-medium tracking-[-0.015em] text-navy sm:text-[2.25rem]">{m.title}</h3>
      {m.description && <p className="relative mt-2 max-w-2xl text-fg-muted">{m.description}</p>}
      <div className="relative mt-6 grid gap-4 md:grid-cols-2">
        {rounds.map(({ t, market }) => (
          <div key={t.id} className="rounded-lg bg-sunken/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-navy">{t.label}</span>
              {market ? <MarketPhaseChip phase={now !== null && market.phase === 'Live' && now >= market.close ? 'Closed' : market.phase} /> : <Chip tone="neutral">Opening soon</Chip>}
            </div>
            {market ? (
              <>
                <p className="mt-2 text-sm text-fg-muted">
                  YES if {market.asset} ends above <span className="num font-semibold text-navy">{fmtPrice(market.strikeUsd)}</span> (opening reference)
                </p>
                <p className="mt-1 text-xs text-fg-faint">
                  <MarketWhen m={market} /> · {market.stats.participants} forecaster{market.stats.participants === 1 ? '' : 's'}
                </p>
                <Link href={`/arena/${market.id}`} className="mt-3 inline-flex items-center gap-1 rounded-full bg-coral px-4 py-1.5 text-sm font-semibold text-[#f4f1e8] hover:bg-coral-ink">
                  Predict on #{market.id} →
                </Link>
              </>
            ) : (
              <div className="mt-3">
                <p className="mb-2 text-xs text-fg-faint">The next round opens automatically within a minute of the last one closing, or open it now.</p>
                <OpenRoundButton templateId={t.id} label={t.label} />
              </div>
            )}
          </div>
        ))}
      </div>
      {m.resolutionRules && (
        <details className="relative mt-5 text-sm text-fg-muted">
          <summary className="cursor-pointer font-semibold text-navy">Published resolution rules</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {m.resolutionRules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          {m.oracleSources && <p className="mt-2 text-xs text-fg-faint">Oracle sources: {m.oracleSources.join(' · ')}</p>}
        </details>
      )}
    </article>
  );
}

// ---------------------------------------------------------------- resolution history

function ResolvedRow({ m }: { m: MarketView }) {
  const s = m.oracle.snapshot;
  const over = s ? s.deviationBps > m.oracle.toleranceBps : false;
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-start gap-3">
        <AssetCoin asset={m.asset} size={34} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <Link href={`/arena/${m.id}`} className="min-w-0 font-semibold text-navy transition-colors hover:text-cobalt">
              {m.question}
            </Link>
            <span className="shrink-0 text-[0.8125rem] text-fg-muted">
              <MarketWhen m={m} />
            </span>
          </div>
          <p className="mt-0.5 text-xs text-fg-faint">
            #{m.id} · {refLabel(m)} {fmtPrice(m.strikeUsd)} · {m.phase}
          </p>
          {s ? (
            <dl className="mt-2.5 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div className="rounded-lg bg-sunken px-2.5 py-1.5">
                <dt className="text-fg-faint">Reflector</dt>
                <dd className="num font-semibold text-navy">{s.reflectorPrice > 0 ? fmtPrice(s.reflectorPrice) : '—'}</dd>
              </div>
              <div className="rounded-lg bg-sunken px-2.5 py-1.5">
                <dt className="text-fg-faint">RedStone</dt>
                <dd className="num font-semibold text-navy">{s.redstonePrice > 0 ? fmtPrice(s.redstonePrice) : '—'}</dd>
              </div>
              <div className="rounded-lg bg-sunken px-2.5 py-1.5">
                <dt className="text-fg-faint">Deviation</dt>
                <dd className={cx('num font-semibold', over ? 'text-danger' : 'text-ok')}>{fmtNum(s.deviationBps)} bps</dd>
              </div>
              <div className="rounded-lg bg-sunken px-2.5 py-1.5">
                <dt className="text-fg-faint">Sources</dt>
                <dd className="num font-semibold text-navy">{s.sources}</dd>
              </div>
            </dl>
          ) : (
            <p className="mt-1.5 text-xs text-fg-faint">No on-chain resolution snapshot.</p>
          )}
        </div>
      </div>
    </li>
  );
}

// ---------------------------------------------------------------- operator tools

/** Calm, collapsible home for the operator-only create-market form. Open by default so the form is reachable. */
function OperatorTools({ missions }: { missions: MissionView[] }) {
  const hosted = useHosted();
  return (
    <details open={!hosted} className="group card overflow-hidden" data-testid="operator-tools">
      <summary className="flex cursor-pointer list-none items-center gap-4 p-5 transition-colors hover:bg-ivory sm:p-6 [&::-webkit-details-marker]:hidden">
        <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-ink-750 text-fg-muted">
          <Icon name="gear" size={22} />
        </span>
        <span className="min-w-0 flex-1">
          <span id="ops-h" className="block font-display text-[1.25rem] font-medium tracking-[-0.02em] text-navy">
            Operator tools
          </span>
          <span className="block text-sm text-fg-faint">
            {hosted
              ? 'Local operator instance only. Recurring rounds above need no operator: anyone can open and resolve them.'
              : 'Create a one-off market on the original arena (v1) with the admin key. Recurring v2 rounds need no operator.'}
          </span>
        </span>
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-fg-muted transition-transform duration-300 group-open:rotate-180">
          <svg width="14" height="14" viewBox="0 0 12 12">
            <path d="M3 4.5l3 3 3-3" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
          </svg>
        </span>
      </summary>
      <div className="border-t border-line p-5 sm:p-7">
        {hosted ? (
          <p className="max-w-2xl text-sm leading-relaxed text-fg-muted">
            New markets are created by the arena admin on the operator’s local EXODUS instance (<code className="mono">npm run demo</code>), then appear here once indexed. Anyone can still
            forecast, and resolution is permissionless on-chain: the arena contract checks Reflector (and RedStone) itself.
          </p>
        ) : (
          <CreateMarketForm missions={missions} />
        )}
      </div>
    </details>
  );
}
