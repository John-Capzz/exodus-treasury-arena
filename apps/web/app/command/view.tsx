'use client';

import Link from 'next/link';
import type { MarketView, OverviewView, ProposalView, TransferView } from '@exodus-arena/core/view-types';
import { useHosted, useExodus } from '@/lib/config';
import { useApi, useNow } from '@/lib/use-api';
import { fmtEth, fmtNum, fmtUsdc, pct, relTime, shortAddr, toBigInt } from '@/lib/format';
import { AgentAvatar, Icon, StagePlanet, type IconName } from '@/components/glyphs';
import { SignalsList } from '@/components/feed';
import { flowProposals } from '@/components/exodus-hero';
import { ExodusFlow } from '@/components/flow-map';
import { ProposalStatusChip, TransferStateChip } from '@/components/status';
import { Ago, Countdown } from '@/components/time';
import { ButtonLink, Callout, Chip, cx, Dot, EmptyState, ErrorState, ExtLink, Skeleton, type Tone } from '@/components/ui';

export function CommandView() {
  const { treasuryId, treasury, configLoading, configError } = useExodus();
  const ov = useApi<OverviewView>(treasuryId ? `/api/overview?treasury=${treasuryId}` : null, { interval: 8000 });
  const o = ov.data;
  const pending = o?.pending ?? [];
  const name = o?.treasury?.name ?? treasury?.name ?? 'Treasury overview';
  const hosted = useHosted();

  return (
    <div>
      <header className="mb-8 flex animate-enter flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-cobalt-soft px-3 py-1 text-xs font-semibold text-cobalt">
            <Dot tone="ok" live /> Live overview
          </p>
          <h1 className="text-[2rem] leading-[1.05] font-medium tracking-[-0.015em] sm:text-[2.75rem]">{name}</h1>
          <p className="mt-2 text-base text-fg-muted">Everything moving through your treasury, read live from Stellar testnet and Base Sepolia.</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <ButtonLink href="/agents" variant="secondary">
            <Icon name="strategy" size={18} className="text-lavender" />
            {hosted ? 'Meet the agents' : 'Run agent cycle'}
          </ButtonLink>
          {pending.length > 0 ? (
            <ButtonLink href="#approvals" variant="gold">
              Review {pending.length} approval{pending.length > 1 ? 's' : ''}
            </ButtonLink>
          ) : (
            <ButtonLink href="/proposals" variant="secondary">
              All proposals
            </ButtonLink>
          )}
        </div>
      </header>

      {!treasuryId && !configLoading && (
        <EmptyState title="No treasury selected" action={<ButtonLink href="/treasury" variant="gold">Create or add a treasury</ButtonLink>}>
          {configError ? 'The network configuration could not be loaded.' : 'Create a treasury or add an existing contract id on the Treasury page.'}
        </EmptyState>
      )}
      {ov.error && !o && <ErrorState error={ov.error} onRetry={ov.refresh} what="the overview" />}
      {(ov.loading || (configLoading && !o)) && <DashboardSkeleton />}

      {o && (
        <div className="space-y-10">
          {ov.error && <p className="text-xs text-warn">Refresh failed, showing last data: {ov.error}</p>}

          {o.alerts.length > 0 && (
            <section aria-label="Risk alerts" className="space-y-2">
              {o.alerts.map((a, i) => (
                <Callout key={i} tone={a.level === 'danger' ? 'danger' : a.level === 'warn' ? 'warn' : 'neutral'} role={a.level === 'danger' ? 'alert' : 'status'}>
                  {a.text}
                </Callout>
              ))}
            </section>
          )}

          {/* Hero: money on the left, the live loop on the right. */}
          <div className="grid items-stretch gap-5 lg:grid-cols-[0.85fr_1.15fr]">
            {o.treasury ? <BalancePanel o={o} /> : <EmptyState title="Treasury state unavailable">The API returned no treasury for this id.</EmptyState>}
            <section className="starfield relative flex flex-col justify-center rounded-xl bg-sunken/60 p-4 ring-1 ring-line sm:p-6" data-tour="exodus" aria-labelledby="loop-h">
              <div className="mb-1 flex items-center justify-between gap-3">
                <h2 id="loop-h" className="text-[1.125rem] font-medium">
                  The loop, live
                </h2>
                <Link href="/crosschain" className="text-[0.8125rem] font-semibold text-cobalt hover:underline">
                  Cross-chain →
                </Link>
              </div>
              <ExodusFlow
                proposals={flowProposals(o)}
                transfers={o.transfers}
                pendingCount={o.pending.length}
                centerSub={o.treasury ? `$${fmtUsdc(o.treasury.balance, 0, 0)}` : undefined}
              />
            </section>
          </div>

          <NeedsYou pending={pending} o={o} />

          <div className="grid gap-5 lg:grid-cols-3">
            <ArenaPulse o={o} />
            <AgentPulse o={o} />
            <CrossChainPulse transfers={o.transfers} />
          </div>

          <div className="grid items-start gap-5 xl:grid-cols-[1.45fr_1fr]">
            <RecentMoves proposals={o.recentProposals} transfers={o.transfers} />
            <section className="card p-5 sm:p-7" aria-labelledby="signals-h">
              <PulseHead icon="radar" tint="bg-sky-soft text-sky-ink" title="What the Scout sees" id="signals-h" href="/agents" link="Agents" />
              {o.signals.length === 0 ? <EmptyState compact title="No signals yet">The Scout records oracle and crowd signals every few minutes.</EmptyState> : <SignalsList signals={o.signals.slice(0, 5)} />}
            </section>
          </div>

          <SystemStrip o={o} />
        </div>
      )}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading the overview">
      <div className="grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
        <Skeleton className="h-[26rem] rounded-xl" />
        <Skeleton className="h-[26rem] rounded-xl" />
      </div>
      <Skeleton className="h-48 rounded-xl" />
      <span className="sr-only">Loading live data from testnet…</span>
    </div>
  );
}

// ---------------------------------------------------------------- balance

function Ring({ value, size = 112, stroke = 12 }: { value: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(255 255 255 / 0.18)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="#b3cfbb"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${(c * v) / 100} ${c}`}
        className="transition-[stroke-dasharray] duration-700 ease-[var(--ease-out-expo)]"
      />
    </svg>
  );
}

function BalancePanel({ o }: { o: OverviewView }) {
  const t = o.treasury!;
  const spent = toBigInt(t.spentToday);
  const limit = toBigInt(t.policy.dailyLimit);
  const used = pct(spent, limit);
  const available = limit > spent ? limit - spent : BigInt(0);
  return (
    <section className="panel-cobalt relative flex flex-col overflow-hidden p-6 sm:p-8" data-tour="treasury" aria-labelledby="treasury-h">
      <svg aria-hidden viewBox="0 0 200 200" className="pointer-events-none absolute -right-20 -bottom-24 size-72 opacity-15">
        <ellipse cx="100" cy="100" rx="95" ry="34" fill="none" stroke="#fff" strokeWidth="1.5" transform="rotate(-20 100 100)" />
        <circle cx="100" cy="100" r="30" fill="#fff" fillOpacity="0.5" />
      </svg>
      <div className="relative flex items-center justify-between gap-3">
        <h2 id="treasury-h" className="text-[0.9375rem] font-medium text-[#f4f1e8]/85">
          Treasury balance
        </h2>
        {t.paused ? (
          <span className="rounded-full bg-[#efe3cf] px-3 py-1 text-xs font-semibold text-danger">Paused</span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-[#f4f1e8]">
            <Icon name="shield" size={14} /> Guardian active
          </span>
        )}
      </div>
      <p className="relative mt-4">
        <span className="figure text-[3.5rem] text-[#f4f1e8] sm:text-[4.5rem]">{fmtUsdc(t.balance)}</span>
        <span className="ml-2 text-lg font-semibold text-[#f4f1e8]/70">USDC</span>
      </p>
      <p className="relative mt-1 text-sm text-[#f4f1e8]/70">
        Held by the treasury contract on Stellar testnet ·{' '}
        <a href={t.explorerUrl} target="_blank" rel="noreferrer noopener" className="font-semibold text-[#f4f1e8] underline decoration-white/40 underline-offset-2 hover:decoration-white">
          view on Stellar Expert ↗<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>

      <div className="relative mt-8 flex items-center gap-5 rounded-xl bg-white/10 p-4">
        <div className="relative grid shrink-0 place-items-center">
          <Ring value={used} />
          <span className="absolute text-center">
            <span className="figure block text-[1.375rem] text-[#f4f1e8]">{used}%</span>
            <span className="block text-[0.6875rem] text-[#f4f1e8]/70">used today</span>
          </span>
        </div>
        <div className="min-w-0">
          <p className="text-sm text-[#f4f1e8]/75">Still available today</p>
          <p className="figure mt-1 text-[2rem] text-[#f4f1e8]">{fmtUsdc(available)}</p>
          <p className="mt-1 text-xs text-[#f4f1e8]/65">
            {fmtUsdc(spent)} of the {fmtUsdc(limit)} daily limit spent · resets 00:00 UTC
          </p>
        </div>
      </div>

      <dl className="relative mt-4 grid grid-cols-3 gap-2 text-[#f4f1e8]">
        {(
          [
            ['Max per move', fmtUsdc(t.policy.maxPerTx)],
            ['You approve above', fmtUsdc(t.policy.approvalThreshold)],
            ['Policy', `v${t.policy.version}`],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded-lg bg-white/10 px-3 py-2.5">
            <dt className="text-[0.6875rem] leading-tight text-[#f4f1e8]/70">{k}</dt>
            <dd className="figure mt-1 text-lg">{v}</dd>
          </div>
        ))}
      </dl>
      <Link href="/treasury" className="relative mt-5 inline-flex items-center gap-1 self-start text-sm font-semibold text-[#f4f1e8] hover:underline">
        Policy, limits and owner controls <Icon name="arrow" size={16} />
      </Link>
    </section>
  );
}

// ---------------------------------------------------------------- needs you

function NeedsYou({ pending, o }: { pending: ProposalView[]; o: OverviewView }) {
  const threshold = o.treasury?.policy.approvalThreshold;
  return (
    <section id="approvals" className="scroll-mt-24" data-tour="approvals" aria-labelledby="approvals-h">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <StagePlanet id="approval" size={40} />
          <div>
            <h2 id="approvals-h" className="text-[1.5rem] leading-tight font-medium tracking-[-0.02em]">
              {pending.length === 0 ? 'Nothing needs you right now' : `${pending.length} move${pending.length > 1 ? 's' : ''} waiting for your decision`}
            </h2>
            <p className="text-sm text-fg-muted">
              {pending.length === 0
                ? 'Moves above your approval threshold will wait here. Smaller compliant ones auto-approve; rule breakers are rejected on-chain.'
                : 'They passed every Guardian rule but are above your approval threshold. Open one to see the full reasoning before you sign.'}
            </p>
          </div>
        </div>
        {pending.length > 0 && (
          <Link href="/proposals" className="text-[0.8125rem] font-semibold text-cobalt hover:underline">
            All approvals →
          </Link>
        )}
      </div>
      {pending.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {pending.slice(0, 3).map((p) => {
            const agent = o.agents.find((a) => a.name === p.agentName);
            return (
              <li key={p.id}>
                <Link href={`/proposals/${p.id}`} className="card card-interactive group flex h-full flex-col border-[#e6d3a6] p-5">
                  <div className="flex items-center gap-3">
                    <AgentAvatar name={p.agentName} style={agent?.style ?? 'careful'} size={36} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-navy">
                        {p.agentName} proposes · #{p.id}
                      </p>
                      <p className="text-xs text-fg-faint">
                        <Ago at={p.createdAt} />
                      </p>
                    </div>
                    <Chip tone="warn">Awaiting you</Chip>
                  </div>
                  <p className="mt-4 flex items-baseline gap-2">
                    <span className="figure text-[2.25rem] text-navy">{fmtUsdc(p.amount)}</span>
                    <span className="text-sm font-semibold text-fg-muted">USDC</span>
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-fg-muted">
                    <Icon name="arrow" size={16} className="text-cobalt" />
                    {p.kind === 'CctpBurn' ? (
                      <>
                        to <span className="mono text-navy">{shortAddr(p.recipient)}</span> on <strong className="text-navy">{p.destChain}</strong> via CCTP
                      </>
                    ) : (
                      <>
                        to <span className="mono text-navy">{shortAddr(p.recipient)}</span> on Stellar
                      </>
                    )}
                  </p>
                  {p.explanation?.summary && <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-fg-muted">“{p.explanation.summary}”</p>}
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3 text-xs">
                    <span className="text-fg-faint">{threshold ? `Above your ${fmtUsdc(threshold)} USDC threshold` : 'Above the approval threshold'}</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-cobalt">
                      Review <Icon name="arrow" size={14} className="transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- pulses

function PulseHead({ icon, tint, title, id, href, link }: { icon: IconName; tint: string; title: string; id: string; href: string; link: string }) {
  return (
    <div className="mb-5 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className={cx('grid size-10 place-items-center rounded-lg', tint)}>
          <Icon name={icon} size={20} />
        </span>
        <h2 id={id} className="text-[1.125rem] font-medium tracking-[-0.01em]">
          {title}
        </h2>
      </div>
      <Link href={href} className="rounded-full px-2.5 py-1 text-[0.8125rem] font-semibold text-cobalt transition-colors hover:bg-cobalt-soft">
        {link} →
      </Link>
    </div>
  );
}

function SplitBar({ m }: { m: MarketView }) {
  const yes = m.stats.participants ? m.stats.pointsYesPct : 50;
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded-full bg-ink-750" role="img" aria-label={`${fmtNum(m.stats.pointsYesPct, 0)}% of points on YES`}>
        {m.stats.participants > 0 && (
          <>
            <span className="h-full bg-mint transition-[width] duration-700" style={{ width: `${yes}%` }} />
            <span className="h-full bg-coral transition-[width] duration-700" style={{ width: `${100 - yes}%` }} />
          </>
        )}
      </div>
      <p className="mt-1.5 flex justify-between text-xs font-semibold">
        <span className="text-ok">YES {m.stats.participants ? `${fmtNum(m.stats.pointsYesPct, 0)}%` : '–'}</span>
        <span className="text-coral-ink">NO {m.stats.participants ? `${fmtNum(100 - m.stats.pointsYesPct, 0)}%` : '–'}</span>
      </p>
    </div>
  );
}

function ArenaPulse({ o }: { o: OverviewView }) {
  const missions = o.missions.filter((m) => m.status === 'Active');
  const open = o.markets.filter((m) => m.status === 'Open');
  const awaiting = o.markets.filter((m) => m.status === 'Closed').length;
  const top = open[0];
  return (
    <section className="card flex flex-col p-5 sm:p-6" aria-labelledby="arena-h">
      <PulseHead icon="forecast" tint="bg-coral-soft text-coral-ink" title="Arena" id="arena-h" href="/arena" link="Play" />
      <dl className="grid grid-cols-3 gap-2 text-center">
        {(
          [
            ['missions', missions.length],
            ['open markets', open.length],
            ['awaiting oracles', awaiting],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="inset px-2 py-3">
            <dd className="figure text-[1.625rem] text-navy">{v}</dd>
            <dt className="mt-1 text-[0.6875rem] leading-tight text-fg-faint">{k}</dt>
          </div>
        ))}
      </dl>
      {top ? (
        <Link href={`/arena/${top.id}`} className="group mt-5 block rounded-lg p-1 transition-colors hover:bg-ivory">
          <p className="text-xs font-semibold text-fg-faint">
            Market #{top.id} · closes in <Countdown to={top.close} past="closing" />
          </p>
          <p className="mt-1 line-clamp-2 font-semibold text-navy group-hover:text-cobalt">{top.question}</p>
          <div className="mt-3">
            <SplitBar m={top} />
          </div>
          <p className="mt-2 text-xs text-fg-faint">
            {top.stats.participants} forecaster{top.stats.participants === 1 ? '' : 's'} · virtual points
          </p>
        </Link>
      ) : (
        <div className="mt-5">
          <EmptyState compact title="No open markets right now">
            {missions.length ? `${missions.length} mission${missions.length > 1 ? 's are' : ' is'} still running.` : 'New missions and markets appear in the Arena.'}
          </EmptyState>
        </div>
      )}
    </section>
  );
}

function AgentPulse({ o }: { o: OverviewView }) {
  return (
    <section className="card flex flex-col p-5 sm:p-6" aria-labelledby="agents-h">
      <PulseHead icon="strategy" tint="bg-lavender-soft text-lavender-ink" title="Agents" id="agents-h" href="/agents" link="Meet them" />
      {o.agents.length === 0 ? (
        <EmptyState compact title="No agents registered" />
      ) : (
        <ul className="space-y-4">
          {o.agents.map((a) => (
            <li key={a.id} className="flex items-start gap-3">
              <AgentAvatar name={a.name} style={a.style} size={40} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-navy">{a.name}</span>
                  <span className="text-xs text-fg-faint">{a.style}</span>
                  <span className="ml-auto text-xs font-semibold text-lavender-ink" title="Reputation 0–1000">
                    {a.reputation.toFixed(0)} rep
                  </span>
                </p>
                {a.lastDecision ? (
                  <>
                    <p className="mt-1 line-clamp-2 text-sm text-fg-muted">
                      <Chip tone={a.lastDecision.strategy === 'HOLD' ? 'neutral' : 'gold'} className="mr-1.5">
                        {a.lastDecision.strategy === 'HOLD' ? 'Hold' : a.lastDecision.strategy === 'REBALANCE_OUT' ? 'Move out' : a.lastDecision.strategy}
                      </Chip>
                      {a.lastDecision.summary}
                    </p>
                    <p className="mt-1 text-xs text-fg-faint">
                      <Ago at={a.lastDecision.at} />
                      {a.lastDecision.proposalId !== undefined && (
                        <>
                          {' · '}
                          <Link className="link" href={`/proposals/${a.lastDecision.proposalId}`}>
                            proposal #{a.lastDecision.proposalId}
                          </Link>
                        </>
                      )}
                    </p>
                  </>
                ) : (
                  <p className="mt-1 text-sm text-fg-faint">No decision recorded yet.</p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const STEPS = ['Burned', 'Attested', 'Minted', 'Verified'] as const;
function stepOf(t: TransferView): number {
  switch (t.state) {
    case 'Created':
    case 'Approved':
    case 'Burning':
      return 0;
    case 'Burned':
    case 'AttestationPending':
      return 1;
    case 'Attested':
    case 'AwaitingGas':
      return 2;
    case 'Minting':
      return 3;
    case 'Completed':
      return t.verified ? 4 : 3;
    default:
      return 0;
  }
}

function MiniStepper({ t }: { t: TransferView }) {
  const n = stepOf(t);
  const failed = t.state === 'Failed';
  return (
    <ol className="mt-3 flex items-center gap-1" aria-label={`Lifecycle: ${t.state}${t.verified ? ', verified' : ''}`}>
      {STEPS.map((s, i) => (
        <li key={s} className="flex flex-1 flex-col gap-1">
          <span className={cx('h-1.5 rounded-full', failed ? 'bg-danger/60' : i < n ? 'bg-mint' : i === n ? 'animate-pulse bg-sky' : 'bg-ink-750')} />
          <span className={cx('text-[0.6875rem]', i < n ? 'font-semibold text-ok' : 'text-fg-faint')}>{s}</span>
        </li>
      ))}
    </ol>
  );
}

function CrossChainPulse({ transfers }: { transfers: TransferView[] }) {
  const list = [...transfers].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3);
  return (
    <section className="card flex flex-col p-5 sm:p-6" aria-labelledby="cc-h">
      <PulseHead icon="bridge" tint="bg-sky-soft text-sky-ink" title="Cross-chain" id="cc-h" href="/crosschain" link="Details" />
      <div className="mb-4 flex items-center gap-2 text-xs font-semibold text-fg-muted">
        <StagePlanet id="cctp" size={26} />
        Stellar
        <span className="h-px flex-1 bg-[repeating-linear-gradient(90deg,#c5baa5_0_4px,transparent_4px_8px)]" />
        Circle CCTP
        <span className="h-px flex-1 bg-[repeating-linear-gradient(90deg,#c5baa5_0_4px,transparent_4px_8px)]" />
        Base
        <StagePlanet id="base" size={26} />
      </div>
      {list.length === 0 ? (
        <EmptyState compact title="No CCTP transfers yet">Executed cross-chain proposals appear here with every step.</EmptyState>
      ) : (
        <ul className="space-y-4">
          {list.map((t) => (
            <li key={t.id}>
              <Link href="/crosschain" className="group block rounded-lg p-1 transition-colors hover:bg-ivory">
                <p className="flex items-center justify-between gap-2">
                  <span>
                    <span className="figure text-xl text-navy">{fmtUsdc(t.burned || t.amount)}</span> <span className="text-xs font-semibold text-fg-faint">USDC → {t.destChain}</span>
                  </span>
                  <TransferStateChip t={t} />
                </p>
                <p className="mt-0.5 text-xs text-fg-faint">
                  Proposal #{t.proposalId} · updated <Ago at={t.updatedAt} />
                </p>
                <MiniStepper t={t} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- recent moves

function RecentMoves({ proposals, transfers }: { proposals: ProposalView[]; transfers: TransferView[] }) {
  const byProposal = new Map(transfers.map((t) => [`${t.treasuryId}-${t.proposalId}`, t]));
  const rows = [...proposals].sort((a, b) => b.createdAt - a.createdAt || b.id - a.id).slice(0, 7);
  return (
    <section className="card p-5 sm:p-7" aria-labelledby="moves-h">
      <PulseHead icon="list" tint="bg-cobalt-soft text-cobalt" title="Recent treasury moves" id="moves-h" href="/activity" link="Full activity" />
      {rows.length === 0 ? (
        <EmptyState compact title="No proposals yet" action={<ButtonLink href="/agents" variant="secondary" size="sm">Run a strategy cycle</ButtonLink>}>
          Agents create proposals from Arena signals.
        </EmptyState>
      ) : (
        <ul className="-my-1 divide-y divide-line">
          {rows.map((p) => {
            const t = p.transfer ?? byProposal.get(`${p.treasuryId}-${p.id}`);
            const stopped = p.status === 'Rejected' && p.reject !== 'Owner';
            return (
              <li key={`${p.treasuryId}-${p.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
                <span
                  className={cx(
                    'grid size-10 shrink-0 place-items-center rounded-lg',
                    stopped ? 'bg-danger-dim text-danger' : p.status === 'Executed' ? 'bg-mint-soft text-ok' : p.status === 'AwaitingApproval' ? 'bg-warn-dim text-warn' : 'bg-ink-750 text-navy',
                  )}
                  aria-hidden
                >
                  <Icon name={stopped ? 'shield' : p.status === 'Executed' ? 'check' : p.status === 'AwaitingApproval' ? 'approve' : 'clock'} size={18} />
                </span>
                <div className="min-w-[calc(100%-3.5rem)] flex-1 sm:min-w-[16rem]">
                  <Link href={`/proposals/${p.id}`} className="font-semibold text-navy hover:text-cobalt">
                    #{p.id} · {p.agentName} proposed <span className="figure">{fmtUsdc(p.amount)}</span> USDC{p.kind === 'CctpBurn' ? ` to ${p.destChain}` : ''}
                  </Link>
                  <p className="text-xs text-fg-faint">
                    <Ago at={p.createdAt} />
                    {stopped && <span className="text-danger"> · stopped by the Guardian: {p.rejectText || p.reject}</span>}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-14 sm:pl-0">
                  <ProposalStatusChip status={p.status} reject={p.reject} />
                  {t && <TransferStateChip t={t} />}
                  {p.txs[0] && (
                    <ExtLink href={p.txs[0].url} className="text-xs">
                      tx ↗
                    </ExtLink>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- system strip

function SystemStrip({ o }: { o: OverviewView }) {
  const now = useNow(5000);
  const n = o.network;
  const sys = o.system;
  const hosted = sys?.mode === 'hosted';
  const indexAge = sys?.lastIndexAt && now ? now - sys.lastIndexAt : null;
  const items: { tone: Tone; label: string; value: React.ReactNode; live?: boolean }[] = [
    { tone: n.rpcOk ? 'ok' : 'danger', label: 'Stellar RPC', value: n.rpcOk ? (n.latestLedger > 0 ? `ledger ${fmtNum(n.latestLedger)}` : 'healthy') : 'unreachable' },
    { tone: n.baseSepoliaOk ? 'ok' : 'danger', label: 'Base Sepolia', value: n.baseSepoliaOk ? 'reachable' : 'unreachable' },
    hosted
      ? { tone: 'neutral', label: 'Mode', value: 'public demo · keyless, wallet-signed' }
      : {
          tone: o.relayer?.canMint ? 'ok' : 'warn',
          label: 'Relayer gas',
          value: o.relayer?.address ? `${fmtEth(o.relayer.ethBalanceWei)} ETH${o.relayer.canMint ? '' : ' · needs faucet ETH'}` : 'not configured',
        },
    {
      tone: !sys ? 'muted' : indexAge === null || indexAge > 180 ? 'warn' : 'ok',
      label: 'Indexer',
      value: !sys ? 'not reported' : sys.lastIndexAt ? `synced ${relTime(sys.lastIndexAt, now)}` : 'never synced',
    },
    {
      tone: !sys ? 'muted' : sys.agentLoop === 'active' ? 'ok' : 'neutral',
      live: sys?.agentLoop === 'active',
      label: 'Agent loop',
      value: !sys ? 'not reported' : hosted ? 'runs on the operator’s local instance' : sys.agentLoop === 'active' ? `active · every ${sys.agentMinutes} min` : 'paused · manual cycles only',
    },
  ];
  return (
    <section aria-labelledby="health-h" data-tour="health">
      <h2 id="health-h" className="mb-3 text-sm font-medium text-fg-faint">
        System health
      </h2>
      <ul className="flex flex-wrap gap-2">
        {items.map((it) => (
          <li key={it.label} className="inline-flex items-center gap-2 rounded-full bg-paper px-3.5 py-2 text-[0.8125rem] ring-1 ring-line">
            <Dot tone={it.tone} live={it.live} />
            <span className="font-semibold text-navy">{it.label}</span>
            <span className="text-fg-muted">{it.value}</span>
          </li>
        ))}
        {!hosted && o.relayer?.address && (
          <li className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[0.8125rem] text-fg-faint">
            Relayer <span className="mono">{shortAddr(o.relayer.address)}</span>
          </li>
        )}
      </ul>
    </section>
  );
}

