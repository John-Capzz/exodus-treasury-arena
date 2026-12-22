'use client';

import Link from 'next/link';
import { AgentAvatar, Icon, type IconName } from './glyphs';
import { useState, type ReactNode } from 'react';
import type { AgentView, ProposalView, StrategyExplanation } from '@exodus-arena/core/view-types';
import { actionErrorMessage, ApiError, apiPost, syncAndRefresh } from '@/lib/api';
import { toast } from '@/lib/toast';
import { fmtDate, links } from '@/lib/format';
import { useHosted, useExodus } from '@/lib/config';
import { RankBadge } from './status';
import { ProposalStatusChip } from './status';
import { Addr, Button, Callout, Chip, cx, ExtLink, Meter, Spinner, TxLink } from './ui';
import { Ago } from './time';

const WEIGHTS: { key: keyof AgentView['components']; label: string; w: number; def: string }[] = [
  { key: 'compliance', label: 'Compliance', w: 0.35, def: '1 − Guardian rejections / proposals (Laplace-smoothed; owner rejections count half)' },
  { key: 'executionSuccess', label: 'Execution success', w: 0.25, def: 'completed & verified / executed' },
  { key: 'signalAlignment', label: 'Signal alignment', w: 0.2, def: 'share of non-HOLD proposals whose cited market resolved as assumed' },
  { key: 'costEfficiency', label: 'Cost efficiency', w: 0.1, def: '1 − min(1, fees / (amount × 0.001))' },
  { key: 'failureHandling', label: 'Failure handling', w: 0.1, def: '1 − stuck or unhandled / failures (1 if none)' },
];

export function AgentMonogram({ name, style }: { name: string; style: AgentView['style'] }) {
  return <AgentAvatar name={name} style={style} size={44} />;
}

/** Status colour for a 0–1000 reputation: colour carries status (DESIGN.md). */
function repTone(rep: number): { hex: string; text: string; word: string } {
  if (rep >= 700) return { hex: '#3f7a58', text: 'text-ok', word: 'Trusted' };
  if (rep >= 400) return { hex: '#b58325', text: 'text-warn', word: 'Mixed record' };
  return { hex: '#a23b2c', text: 'text-danger', word: 'Low trust' };
}

/** Reputation gauge: a ring filled to reputation / 1000, the figure in the middle. */
export function ReputationRing({ value, size = 104, provisional }: { value: number; size?: number; provisional?: boolean }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, value / 1000));
  const t = repTone(value);
  return (
    <div className="flex flex-col items-center">
      <div
        role="meter"
        aria-label={`Reputation ${value.toFixed(0)} out of 1000${provisional ? ', provisional' : ''}`}
        aria-valuemin={0}
        aria-valuemax={1000}
        aria-valuenow={Math.round(value)}
        className="relative grid place-items-center"
        style={{ width: size, height: size }}
      >
        <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx="50" cy="50" r={r} fill="none" stroke="#ece7da" strokeWidth="9" />
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={t.hex}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={`${c * p} ${c}`}
            className="transition-[stroke-dasharray] duration-700 ease-[var(--ease-out-expo)]"
          />
        </svg>
        <div className="relative text-center leading-none">
          <p className="figure text-[1.75rem] text-navy">{value.toFixed(0)}</p>
          <p className="mt-1 text-[0.6875rem] font-medium text-fg-faint">of 1000</p>
        </div>
      </div>
      <p className={cx('mt-1.5 text-xs font-semibold', t.text)}>{t.word}</p>
    </div>
  );
}

export function ReputationBreakdown({ a }: { a: AgentView }) {
  const [show, setShow] = useState(false);
  const weighted = WEIGHTS.map((c) => ({ ...c, v: a.components[c.key], pts: 1000 * c.w * a.components[c.key] }));
  const sum = weighted.reduce((s, c) => s + c.pts, 0);
  return (
    <div>
      <ul className="space-y-2.5">
        {weighted.map((c) => (
          <li key={c.key} className="grid grid-cols-[minmax(0,8.75rem)_1fr_2.75rem] items-center gap-3 text-sm" title={`${c.def} (weight ${c.w.toFixed(2)})`}>
            <span className="truncate text-fg-muted">{c.label}</span>
            <Meter value={c.v * 100} label={`${c.label} ${(c.v * 100).toFixed(0)} percent`} tone={c.v >= 0.8 ? 'ok' : c.v >= 0.5 ? 'neutral' : 'warn'} />
            <span className="num text-right font-semibold text-navy">{(c.v * 100).toFixed(0)}%</span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="mt-3 inline-flex items-center gap-1 rounded-full px-2 py-1 -ml-2 text-xs font-semibold text-cobalt transition-colors hover:bg-cobalt-soft"
        aria-expanded={show}
        onClick={() => setShow((s) => !s)}
      >
        {show ? 'Hide calculation' : 'Show calculation'}
        <span aria-hidden className={cx('transition-transform duration-200', show && 'rotate-180')}>
          ▾
        </span>
      </button>
      {show && (
        <div className="inset mt-2 animate-enter p-4 text-xs">
          <p className="num text-fg-muted">rep = 1000 × (0.35·C + 0.25·E + 0.20·S + 0.10·F + 0.10·H) − penalties</p>
          <div className="overflow-x-auto">
            <table className="mt-2 w-full">
              <caption className="sr-only">Reputation calculation</caption>
              <thead>
                <tr className="text-left text-fg-faint">
                  <th className="pb-1 font-medium">Component</th>
                  <th className="pb-1 font-medium">Value</th>
                  <th className="pb-1 font-medium">Weight</th>
                  <th className="pb-1 text-right font-medium">Points</th>
                </tr>
              </thead>
              <tbody className="num">
                {weighted.map((c) => (
                  <tr key={c.key} title={c.def}>
                    <td className="py-0.5 pr-2 font-sans text-fg-muted">{c.label}</td>
                    <td className="pr-2">{c.v.toFixed(3)}</td>
                    <td className="pr-2">× {c.w.toFixed(2)}</td>
                    <td className="text-right">{c.pts.toFixed(1)}</td>
                  </tr>
                ))}
                <tr className="border-t border-edge">
                  <td className="pt-1 font-sans text-fg-muted" colSpan={3}>
                    Penalties (hard-cap rejections −25, proposing while paused −50)
                  </td>
                  <td className="pt-1 text-right text-danger">−{a.penalties.toFixed(0)}</td>
                </tr>
                <tr>
                  <td className="font-sans font-semibold text-navy" colSpan={3}>
                    Computed
                  </td>
                  <td className="text-right font-semibold text-navy">{Math.max(0, sum - a.penalties).toFixed(0)}</td>
                </tr>
                <tr>
                  <td className="font-sans text-fg-faint" colSpan={3}>
                    Reported by API
                  </td>
                  <td className="text-right font-semibold text-cobalt">{a.reputation.toFixed(0)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-fg-faint">Components are ratios, so volume alone cannot inflate reputation. Computed off-chain from on-chain events.</p>
        </div>
      )}
    </div>
  );
}

const STRATEGY_TONE = (s: string) => (s === 'HOLD' ? 'neutral' : 'gold') as 'neutral' | 'gold';

/**
 * Profile of one strategist instance (Vega, Rigel…). `aside` renders next to the last-decision
 * heading (e.g. a "latest actions" button); `children` renders at the bottom (the cycle runner).
 */
export function AgentCard({ a, children, aside }: { a: AgentView; children?: ReactNode; aside?: ReactNode }) {
  const careful = a.style === 'careful';
  const s = a.stats;
  const stats: { k: string; v: number; tone?: string }[] = [
    { k: 'Proposals', v: s.proposals },
    { k: 'Stopped by Guardian', v: s.rejectedByGuardian, tone: s.rejectedByGuardian > 0 ? 'text-danger' : undefined },
    { k: 'Owner rejects', v: s.rejectedByOwner, tone: s.rejectedByOwner > 0 ? 'text-danger' : undefined },
    { k: 'Executed', v: s.executed },
    { k: 'Verified transfers', v: s.completedTransfers, tone: s.completedTransfers > 0 ? 'text-ok' : undefined },
    { k: 'Failures', v: s.failures, tone: s.failures > 0 ? 'text-danger' : undefined },
  ];
  return (
    <article className="card flex animate-enter flex-col overflow-hidden" aria-labelledby={`agent-${a.id}-h`}>
      {/* Identity band */}
      <header className={cx('relative flex items-start gap-4 px-5 pt-6 pb-5 sm:px-7', careful ? 'bg-lavender-soft/60' : 'bg-coral-soft/60')}>
        <AgentAvatar name={a.name} style={a.style} size={60} />
        <div className="min-w-0 flex-1 pl-1">
          <h3 id={`agent-${a.id}-h`} className="text-[1.5rem] leading-tight font-medium tracking-[-0.02em] text-navy">
            {a.name}
          </h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className={cx('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold', careful ? 'bg-lavender text-[#f4f1e8]' : 'bg-coral text-[#f4f1e8]')}>
              {careful ? 'Careful' : 'Aggressive'}
            </span>
            <RankBadge rank={a.rank} />
            {a.provisional && (
              <Chip tone="muted" title="Fewer than 5 proposals: the score is still settling">
                Provisional
              </Chip>
            )}
            {!a.active && <Chip tone="danger">Inactive</Chip>}
          </div>
          <p className="mt-2.5 text-sm leading-relaxed text-fg-muted">{a.role}</p>
          <p className="mt-1.5 text-xs text-fg-faint">
            Signs as <Addr value={a.address} href={links.stellarAccount(a.address)} />
          </p>
        </div>
        <div className="hidden shrink-0 sm:block">
          <ReputationRing value={a.reputation} provisional={a.provisional} />
        </div>
      </header>

      <div className="flex flex-1 flex-col gap-6 px-5 py-6 sm:px-7">
        <div className="flex items-center gap-4 sm:hidden">
          <ReputationRing value={a.reputation} size={88} provisional={a.provisional} />
          <p className="text-sm text-fg-muted">Reputation out of 1000, built from evidence, never from volume.</p>
        </div>

        {/* Last decision */}
        <section aria-label={`${a.name}'s last decision`}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-navy">Last decision</p>
            {aside}
          </div>
          {a.lastDecision ? (
            <div className="inset p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-fg-faint">
                <Chip tone={STRATEGY_TONE(a.lastDecision.strategy)}>{a.lastDecision.strategy}</Chip>
                <span title={fmtDate(a.lastDecision.at)}>
                  <Ago at={a.lastDecision.at} />
                </span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-navy">{a.lastDecision.summary}</p>
              {a.lastDecision.proposalId !== undefined && (
                <Link href={`/proposals/${a.lastDecision.proposalId}`} className="group mt-2 inline-flex items-center gap-1 text-sm font-semibold text-cobalt">
                  Open proposal #{a.lastDecision.proposalId}
                  <Icon name="arrow" size={15} className="transition-transform duration-200 group-hover:translate-x-0.5" />
                </Link>
              )}
            </div>
          ) : (
            <p className="inset p-4 text-sm text-fg-faint">No decision recorded yet.</p>
          )}
        </section>

        {/* Reputation */}
        <section aria-label={`How ${a.name}'s reputation is built`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-navy">How the score is built</p>
            {a.penalties > 0 ? (
              <Chip tone="danger" title="Hard-cap rejections −25 each, proposing while paused −50 each">
                Penalties −{a.penalties.toFixed(0)}
              </Chip>
            ) : (
              <Chip tone="ok">No penalties</Chip>
            )}
          </div>
          <ReputationBreakdown a={a} />
        </section>

        {/* Track record */}
        <section aria-label={`${a.name}'s track record`}>
          <p className="mb-3 text-sm font-semibold text-navy">Track record</p>
          <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg bg-line ring-1 ring-line">
            {stats.map((x) => (
              <div key={x.k} className="flex flex-col-reverse bg-paper px-3 py-3 text-center">
                <dt className="mt-1 text-[0.6875rem] leading-tight text-fg-faint sm:text-xs">{x.k}</dt>
                <dd className={cx('figure text-[1.5rem]', x.tone ?? 'text-navy')}>{x.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Achievements */}
        {a.achievements !== undefined && (
          <section aria-label={`${a.name}'s achievements`}>
            <p className="mb-3 text-sm font-semibold text-navy">Achievements</p>
            {a.achievements.length === 0 ? (
              <p className="text-sm text-fg-faint">None earned yet. Achievements unlock from on-chain evidence only.</p>
            ) : (
              <ul className="space-y-2">
                {a.achievements.map((ach) => (
                  <li key={ach.id} className="flex items-start gap-3 rounded-lg bg-coral-soft/60 px-3.5 py-3">
                    <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-xl bg-coral text-[#f4f1e8]">
                      <Icon name="trophy" size={16} strokeWidth={2} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-navy">{ach.name}</p>
                      <p className="text-xs text-fg-muted">{ach.description}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-faint">
                        <span title={fmtDate(ach.earnedAt)}>
                          Earned <Ago at={ach.earnedAt} />
                        </span>
                        {ach.evidence && <TxLink tx={ach.evidence} />}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {children && <div className="mt-auto">{children}</div>}
      </div>
    </article>
  );
}

export function DecisionView({ d }: { d: StrategyExplanation }) {
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={STRATEGY_TONE(d.strategy)}>{d.strategy}</Chip>
        <span className="text-xs text-fg-faint">
          {d.persona} · mission #{d.missionId} · market{' '}
          {d.marketId > 0 ? (
            <Link className="link" href={`/arena/${d.marketId}`}>
              #{d.marketId}
            </Link>
          ) : (
            '—'
          )}
        </span>
      </div>
      <p className="leading-relaxed text-navy">{d.summary}</p>
      {d.factors.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <caption className="mb-1.5 text-left text-xs font-semibold text-fg-muted">Factors</caption>
            <thead className="sr-only">
              <tr>
                <th>Factor</th>
                <th>Value</th>
                <th>Effect</th>
              </tr>
            </thead>
            <tbody>
              {d.factors.map((f) => (
                <tr key={f.name} className="border-b border-line last:border-0">
                  <td className="py-1.5 pr-2 text-fg-muted">{f.name}</td>
                  <td className="num py-1.5 pr-2 text-navy">{f.value}</td>
                  <td className="py-1.5 text-fg-faint">{f.effect}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {d.risks.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-semibold text-fg-muted">Risks considered</p>
          <ul className="list-disc space-y-0.5 pl-5 text-xs text-fg-muted">
            {d.risks.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
      {d.signals.length > 0 && <p className="text-xs break-words text-fg-faint">Signals used: {d.signals.join(', ')}</p>}
    </div>
  );
}

type CycleResult = {
  decision: StrategyExplanation;
  proposal: ProposalView | null;
  preCheck: string;
  reasonHash?: string;
  tx?: unknown;
  duplicateOf?: number | null;
};

type CycleState =
  | { phase: 'idle' }
  | { phase: 'running' }
  | { phase: 'done'; res: CycleResult }
  | { phase: 'duplicate'; duplicateOf: number | null; message: string; decision?: StrategyExplanation }
  | { phase: 'error'; message: string; forbidden: boolean };

const CYCLE_STEPS: { label: string; icon: IconName; tint: string }[] = [
  { label: 'Scout', icon: 'radar', tint: 'text-sky-ink' },
  { label: 'Strategist', icon: 'strategy', tint: 'text-lavender-ink' },
  { label: 'Guardian pre-check', icon: 'shield', tint: 'text-ok' },
  { label: 'Propose on-chain', icon: 'flag', tint: 'text-cobalt' },
];

function bodyDecision(e: unknown): StrategyExplanation | undefined {
  if (e instanceof ApiError && e.body && typeof e.body === 'object' && 'decision' in e.body) {
    const d = (e.body as { decision: unknown }).decision;
    if (d && typeof d === 'object' && 'strategy' in d) return d as StrategyExplanation;
  }
  return undefined;
}

/** Runs Scout → Strategist → Guardian pre-check → on-chain propose for one agent. Never auto-retried. */
export function CycleRunner({ agent }: { agent: AgentView }) {
  const { treasuryId } = useExodus();
  const hosted = useHosted();
  const [state, setState] = useState<CycleState>({ phase: 'idle' });
  const run = async () => {
    if (state.phase === 'running') return;
    if (!treasuryId) return setState({ phase: 'error', message: 'Select a treasury first.', forbidden: false });
    setState({ phase: 'running' });
    try {
      const res = await apiPost<CycleResult>(`/api/agents/${encodeURIComponent(agent.id)}/cycle`, { treasury: treasuryId });
      setState({ phase: 'done', res });
      if (res.proposal) {
        toast({
          tone: res.proposal.status === 'Rejected' ? 'danger' : res.proposal.status === 'AwaitingApproval' ? 'warn' : 'ok',
          title: `${agent.name} proposed #${res.proposal.id}`,
          body: res.proposal.status === 'Rejected' ? `Stopped by the Guardian: ${res.proposal.rejectText || res.proposal.reject}` : `On-chain status: ${res.proposal.status}.`,
          href: { url: `/proposals/${res.proposal.id}`, label: 'Open proposal' },
        });
      } else {
        toast({ tone: 'neutral', title: `${agent.name} decided ${res.decision.strategy}`, body: 'No proposal was submitted.' });
      }
      await syncAndRefresh();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setState({ phase: 'duplicate', duplicateOf: e.duplicateOf, message: e.message, decision: bodyDecision(e) });
        return;
      }
      setState({ phase: 'error', message: actionErrorMessage(e), forbidden: e instanceof ApiError && e.status === 403 });
    }
  };
  const busy = state.phase === 'running';
  if (hosted)
    return (
      <div className="border-t border-line pt-5" data-testid={`cycle-${agent.id}-hosted`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-sm text-xs leading-relaxed text-fg-faint">
            Agent cycles sign with the agent’s server-held testnet key, so they run only on the operator’s local EXODUS instance (<code className="mono">npm run demo</code>). This public demo holds no keys.
          </p>
          <Button variant="secondary" size="md" disabled title="Local operator instance only">
            <Icon name="lock" size={16} />
            Local operator only
          </Button>
        </div>
      </div>
    );
  return (
    <div className="border-t border-line pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xs text-xs leading-relaxed text-fg-faint">Runs on the server with this agent’s key. The contract decides; the agent can only propose.</p>
        <Button variant="gold" size="md" onClick={() => void run()} loading={busy} disabled={!agent.active} data-testid={`cycle-${agent.id}`}>
          {!busy && <Icon name="spark" size={16} />}
          {busy ? 'Running cycle…' : 'Run strategy cycle'}
        </Button>
      </div>
      {!agent.active && <p className="mt-2 text-xs text-warn">This agent is deactivated on the treasury, so it cannot propose.</p>}
      {busy && (
        <ol className="mt-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4" aria-live="polite" aria-label="Cycle in progress">
          {CYCLE_STEPS.map((s, i) => (
            <li key={s.label} className="inset flex animate-enter items-center gap-2 px-3 py-2.5 font-medium text-fg-muted" style={{ animationDelay: `${i * 120}ms` }}>
              <Icon name={s.icon} size={15} strokeWidth={2} className={s.tint} />
              <span className="min-w-0 flex-1 truncate">{s.label}</span>
              <Spinner className="size-3 text-cobalt" />
            </li>
          ))}
        </ol>
      )}
      {state.phase === 'error' && (
        <Callout tone={state.forbidden ? 'warn' : 'danger'} role="alert" className="mt-4" title={state.forbidden ? 'Restricted action' : 'Cycle failed'}>
          {state.message}
        </Callout>
      )}
      {state.phase === 'duplicate' && (
        <Callout tone="warn" role="status" className="mt-4" title="Equivalent proposal already pending">
          <p>
            {state.message}{' '}
            {state.duplicateOf !== null && (
              <Link className="link" href={`/proposals/${state.duplicateOf}`}>
                Open proposal #{state.duplicateOf}
              </Link>
            )}
          </p>
          <p className="mt-1 text-xs text-fg-faint">Nothing new was submitted. Approve or reject the pending one first.</p>
        </Callout>
      )}
      {state.phase === 'done' && (
        <div className="inset mt-4 animate-enter space-y-3 p-4" role="status">
          <DecisionView d={state.res.decision} />
          <div className="border-t border-edge pt-3 text-sm">
            <p>
              <span className="text-fg-faint">Guardian pre-check (advisory dry-run): </span>
              <span className={cx('font-semibold', state.res.preCheck === 'None' || /pass/i.test(state.res.preCheck) ? 'text-ok' : 'text-warn')}>{state.res.preCheck}</span>
            </p>
            {state.res.proposal ? (
              <p className="mt-1.5 flex flex-wrap items-center gap-2">
                <span className="text-fg-faint">On-chain verdict:</span>
                <ProposalStatusChip status={state.res.proposal.status} reject={state.res.proposal.reject} />
                <Link className="link" href={`/proposals/${state.res.proposal.id}`}>
                  Open proposal #{state.res.proposal.id}
                </Link>
                {state.res.proposal.txs[0] && <ExtLink href={state.res.proposal.txs[0].url}>tx ↗</ExtLink>}
              </p>
            ) : (
              <p className="mt-1.5 text-fg-faint">No proposal submitted (the strategy was {state.res.decision.strategy}).</p>
            )}
            {state.res.reasonHash && <p className="mono mt-1.5 text-xs break-all text-fg-faint">reason_hash {state.res.reasonHash}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
