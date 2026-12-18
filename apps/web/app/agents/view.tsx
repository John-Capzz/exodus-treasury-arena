'use client';

import { useMemo, useState, type ReactNode } from 'react';
import type { AgentView, AuditEvent, SignalView } from '@orbit/core/view-types';
import { useApi } from '@/lib/use-api';
import { useOrbit } from '@/lib/config';
import { fmtDate } from '@/lib/format';
import { AgentCard, CycleRunner } from '@/components/agents';
import { AuditTimeline } from '@/components/feed';
import { ROLES, RolePlanet, type RoleId } from '@/components/glyphs';
import { ACCENT, cx, DataState, EmptyState, PageHeader, Skeleton, Tabs } from '@/components/ui';
import { Ago } from '@/components/time';

/** Events that belong to an agent's story: what it did, and what then happened to its proposals. */
const FOLLOW_UPS: AuditEvent['type'][] = ['proposal_approved', 'proposal_owner_rejected', 'proposal_executed', 'proposal_expired', 'proposal_cancelled', 'cctp_burn', 'cctp_attested', 'cctp_minted', 'cctp_failed'];
const OWN: AuditEvent['type'][] = ['agent_decision', 'proposal_created', 'proposal_rejected'];

function crewLog(events: AuditEvent[], agents: AgentView[]): Map<string, AuditEvent[]> {
  const byAddr = new Map(agents.map((a) => [a.address, a.id]));
  const owner = new Map<number, string>(); // proposalId → agent id
  for (const e of events) {
    const id = e.actor ? byAddr.get(e.actor) : undefined;
    if (id && e.proposalId !== undefined && (e.type === 'proposal_created' || e.type === 'proposal_rejected')) owner.set(e.proposalId, id);
  }
  const out = new Map<string, AuditEvent[]>(agents.map((a) => [a.id, []]));
  for (const e of events) {
    let id: string | undefined;
    if (OWN.includes(e.type) && e.actor) id = byAddr.get(e.actor);
    else if (FOLLOW_UPS.includes(e.type) && e.proposalId !== undefined) id = owner.get(e.proposalId);
    if (id) out.get(id)?.push(e);
  }
  for (const list of out.values()) list.sort((a, b) => b.at - a.at);
  return out;
}

type Status = { text: ReactNode; sub?: ReactNode } | 'loading' | null;

/** One status line per role, derived only from API data. `null` = no data, so we show the job alone. */
function roleStatus(id: RoleId, agents: AgentView[] | undefined, agentsLoading: boolean, signals: SignalView[] | undefined, signalsLoading: boolean): Status {
  if (id === 'scout') {
    if (!signals) return signalsLoading ? 'loading' : null;
    if (signals.length === 0) return { text: 'No signals yet' };
    const newest = Math.max(...signals.map((s) => s.timestamp));
    const fresh = signals.filter((s) => s.freshness === 'fresh').length;
    return {
      text: (
        <>
          <span className="num">{signals.length}</span> signals, <span className="num">{fresh}</span> fresh
        </>
      ),
      sub: (
        <span title={fmtDate(newest)}>
          Newest <Ago at={newest} />
        </span>
      ),
    };
  }
  if (!agents) return agentsLoading ? 'loading' : null;
  if (agents.length === 0) return null;
  const sum = (k: keyof AgentView['stats']) => agents.reduce((s, a) => s + a.stats[k], 0);
  if (id === 'strategist') {
    const latest = agents
      .filter((a) => a.lastDecision)
      .sort((a, b) => b.lastDecision!.at - a.lastDecision!.at)[0];
    if (!latest?.lastDecision) return { text: 'No decision yet' };
    return {
      text: (
        <>
          {latest.name} chose <span className="font-bold">{latest.lastDecision.strategy}</span>
        </>
      ),
      sub: <Ago at={latest.lastDecision.at} />,
    };
  }
  if (id === 'guardian') {
    const stopped = sum('rejectedByGuardian');
    const passed = sum('proposals') - stopped;
    return {
      text: (
        <>
          <span className="num">{passed}</span> passed · <span className="num">{stopped}</span> stopped
        </>
      ),
      sub: `of ${sum('proposals')} proposals`,
    };
  }
  if (id === 'executor') {
    const n = sum('executed');
    return { text: <>{n === 1 ? '1 proposal' : <><span className="num">{n}</span> proposals</>} executed</>, sub: 'after policy re-check' };
  }
  const n = sum('completedTransfers');
  return { text: <>{n === 1 ? '1 transfer' : <><span className="num">{n}</span> transfers</>} verified</>, sub: 'mint confirmed on Base' };
}

function CrewPipeline({ agents, agentsLoading, signals, signalsLoading }: { agents?: AgentView[]; agentsLoading: boolean; signals?: SignalView[]; signalsLoading: boolean }) {
  return (
    <section aria-labelledby="pipeline-h" data-tour="agents-pipeline" className="starfield relative overflow-hidden rounded-[2rem] bg-paper p-5 shadow-[var(--shadow-soft)] ring-1 ring-line sm:p-8">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-3 sm:mb-9">
        <div>
          <p className="mb-2 text-sm font-semibold text-lavender-ink">The crew</p>
          <h2 id="pipeline-h" className="text-[1.75rem] leading-tight font-bold tracking-[-0.03em] sm:text-[2.25rem]">
            Five roles, one relay
          </h2>
        </div>
        <p className="max-w-sm text-sm text-fg-muted">Each role hands its work to the next. Only the Guardian, inside the treasury contract, can say yes.</p>
      </div>

      <ol className="relative grid gap-0 lg:grid-cols-5 lg:gap-4">
        {/* Desktop orbit path behind the planets */}
        <svg aria-hidden className="pointer-events-none absolute top-0 left-[10%] hidden h-16 w-[80%] lg:block" viewBox="0 0 800 64" preserveAspectRatio="none">
          <path d="M0 32 C 100 4, 300 4, 400 32 S 700 60, 800 32" fill="none" stroke="#ddd4c3" strokeWidth="2" strokeDasharray="4 8" vectorEffect="non-scaling-stroke" />
        </svg>
        {ROLES.map((r, i) => {
          const st = roleStatus(r.id, agents, agentsLoading, signals, signalsLoading);
          const onchain = r.id === 'guardian';
          return (
            <li key={r.id} className="relative flex animate-enter gap-4 pb-7 last:pb-0 lg:flex-col lg:items-center lg:pb-0 lg:text-center" style={{ animationDelay: `${i * 70}ms` }}>
              {i < ROLES.length - 1 && <span aria-hidden className="absolute top-16 bottom-1 left-8 w-0 -translate-x-1/2 border-l-2 border-dashed border-edge lg:hidden" />}
              <div className="relative grid size-16 shrink-0 place-items-center rounded-full bg-paper">
                <RolePlanet id={r.id} size={52} ring />
              </div>
              <div className="flex min-w-0 flex-1 flex-col lg:items-center">
                <p className="text-xs font-semibold text-fg-faint">Step {i + 1}</p>
                <h3 className="mt-0.5 text-[1.25rem] font-bold tracking-[-0.02em]">{r.name}</h3>
                <p className={cx('mt-1 text-xs font-semibold', onchain ? 'text-ok' : 'text-fg-faint')}>{r.where}</p>
                <p className="mt-2 text-sm leading-relaxed text-fg-muted">{r.job}</p>
                {st && (
                  <div className={cx('mt-3 inline-flex max-w-full items-start gap-2 rounded-2xl px-3 py-2 text-left text-[0.8125rem] lg:mt-auto lg:w-full', ACCENT[r.accent].soft)} role="status">
                    {st === 'loading' ? (
                      <Skeleton className="h-8 w-32" />
                    ) : (
                      <>
                        <span aria-hidden className={cx('mt-1.5 size-2 shrink-0 rounded-full', ACCENT[r.accent].dot)} />
                        <span className="min-w-0">
                          <span className="block font-semibold">{st.text}</span>
                          {st.sub && <span className="block text-xs font-normal opacity-80">{st.sub}</span>}
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function AgentsView() {
  const agents = useApi<AgentView[]>('/api/agents', { interval: 15000 });
  const signals = useApi<SignalView[]>('/api/signals', { interval: 30000 });
  const { treasury, treasuryId } = useOrbit();
  const audit = useApi<AuditEvent[]>(treasuryId ? `/api/audit?treasury=${treasuryId}&limit=300` : '/api/audit?limit=300', { interval: 15000 });
  const [who, setWho] = useState<string>('all');

  const log = useMemo(() => (audit.data && agents.data ? crewLog(audit.data, agents.data) : undefined), [audit.data, agents.data]);

  const inspect = (id: string) => {
    setWho(id);
    document.getElementById('crew-log')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-12 sm:space-y-16">
      <PageHeader eyebrow="Agents" accent="lavender" title="Meet the crew">
        Five roles pass each idea along, from a market signal to verified money. Agents are deterministic programs, not LLMs. They can only propose: the on-chain Guardian decides, and you
        approve anything above your threshold.
      </PageHeader>

      <CrewPipeline agents={agents.data} agentsLoading={agents.loading} signals={signals.data} signalsLoading={signals.loading} />

      <section aria-labelledby="agents-h">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-2xl">
            <p className="mb-2 text-sm font-semibold text-lavender-ink">The strategists</p>
            <h2 id="agents-h" className="text-[1.75rem] leading-tight font-bold tracking-[-0.03em] sm:text-[2.25rem]">
              Same role, different temperaments
            </h2>
            <p className="mt-2 text-fg-muted">Each strategist reads the same signals and proposes to the same Guardian. Their reputation shows whose judgement holds up.</p>
          </div>
          {treasury && (
            <p className="inline-flex items-center gap-2 rounded-full bg-paper px-3 py-1.5 text-xs font-semibold text-fg-muted ring-1 ring-line">
              <span aria-hidden className="size-2 rounded-full bg-cobalt" />
              Cycles propose to {treasury.name}
            </p>
          )}
        </div>
        <DataState
          data={agents.data}
          error={agents.error}
          loading={agents.loading}
          onRetry={agents.refresh}
          what="agents"
          rows={4}
          empty={(d) => (d.length === 0 ? <EmptyState title="No agents registered">No strategist has been enabled on this treasury yet.</EmptyState> : null)}
        >
          {(d) => (
            <div className="grid items-start gap-6 lg:grid-cols-2">
              {d.map((a) => {
                const n = log?.get(a.id)?.length;
                return (
                  <AgentCard
                    key={a.id}
                    a={a}
                    aside={
                      <button
                        type="button"
                        onClick={() => inspect(a.id)}
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-cobalt transition-colors hover:bg-cobalt-soft"
                      >
                        Latest actions{n !== undefined ? ` (${n})` : ''}
                        <span aria-hidden>↓</span>
                      </button>
                    }
                  >
                    <CycleRunner agent={a} />
                  </AgentCard>
                );
              })}
            </div>
          )}
        </DataState>
      </section>

      <section aria-labelledby="crew-log-h" id="crew-log" className="scroll-mt-24">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="crew-log-h" className="text-[1.75rem] leading-tight font-bold tracking-[-0.03em]">
              Crew log
            </h2>
            <p className="mt-1 text-sm text-fg-muted">What each strategist decided, and what then happened to its proposals.</p>
          </div>
          {agents.data && agents.data.length > 0 && (
            <Tabs
              label="Show actions for"
              value={who}
              onChange={setWho}
              tabs={[{ id: 'all', label: 'Everyone' }, ...agents.data.map((a) => ({ id: a.id, label: a.name, count: log?.get(a.id)?.length }))]}
            />
          )}
        </div>
        <div className="card p-5 sm:p-7">
          <DataState data={log} error={audit.error ?? agents.error} loading={audit.loading || agents.loading} onRetry={audit.refresh} what="agent activity" rows={5}>
            {(m) => {
              const list = (who === 'all' ? [...m.values()].flat().sort((a, b) => b.at - a.at) : (m.get(who) ?? [])).slice(0, 12);
              if (list.length === 0) return <EmptyState compact title="No recorded actions yet">Run a strategy cycle to see the first decision here.</EmptyState>;
              return <AuditTimeline events={list} />;
            }}
          </DataState>
        </div>
      </section>
    </div>
  );
}
