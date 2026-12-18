'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { AgentView, ProposalView, StrategyExplanation } from '@orbit/core/view-types';
import { apiPost, errorMessage, syncAndRefresh } from '@/lib/api';
import { links } from '@/lib/format';
import { useOrbit } from '@/lib/config';
import { RankBadge } from './status';
import { ProposalStatusChip } from './status';
import { Addr, Button, Chip, cx, ExtLink, Meter } from './ui';
import { Ago } from './time';

const WEIGHTS: { key: keyof AgentView['components']; label: string; w: number; def: string }[] = [
  { key: 'compliance', label: 'Compliance', w: 0.35, def: '1 − Guardian rejections / proposals (Laplace-smoothed; owner rejections count half)' },
  { key: 'executionSuccess', label: 'Execution success', w: 0.25, def: 'completed & verified / executed' },
  { key: 'signalAlignment', label: 'Signal alignment', w: 0.2, def: 'share of non-HOLD proposals whose cited market resolved as assumed' },
  { key: 'costEfficiency', label: 'Cost efficiency', w: 0.1, def: '1 − min(1, fees / (amount × 0.001))' },
  { key: 'failureHandling', label: 'Failure handling', w: 0.1, def: '1 − stuck or unhandled / failures (1 if none)' },
];

export function AgentMonogram({ name, style }: { name: string; style: AgentView['style'] }) {
  return (
    <div
      aria-hidden
      className={cx(
        'grid size-11 shrink-0 place-items-center rounded-xl border font-display text-lg font-semibold',
        style === 'careful' ? 'border-ok/40 bg-ok-dim/40 text-ok' : 'border-warn/40 bg-warn-dim/40 text-warn',
      )}
    >
      {name.slice(0, 1)}
    </div>
  );
}

export function ReputationBreakdown({ a }: { a: AgentView }) {
  const [show, setShow] = useState(false);
  const weighted = WEIGHTS.map((c) => ({ ...c, v: a.components[c.key], pts: 1000 * c.w * a.components[c.key] }));
  const sum = weighted.reduce((s, c) => s + c.pts, 0);
  return (
    <div>
      <ul className="space-y-1.5">
        {weighted.map((c) => (
          <li key={c.key} className="grid grid-cols-[7.5rem_1fr_2.5rem] items-center gap-2 text-[11px]">
            <span className="text-fg-muted">{c.label}</span>
            <Meter value={c.v * 100} label={`${c.label} ${(c.v * 100).toFixed(0)} percent`} tone={c.v >= 0.8 ? 'ok' : c.v >= 0.5 ? 'neutral' : 'warn'} />
            <span className="num text-right text-fg">{(c.v * 100).toFixed(0)}%</span>
          </li>
        ))}
      </ul>
      <button className="mt-2 text-[11px] text-silver underline decoration-edge underline-offset-2 hover:text-fg" aria-expanded={show} onClick={() => setShow((s) => !s)}>
        {show ? 'Hide calculation' : 'Show calculation'}
      </button>
      {show && (
        <div className="mt-2 rounded-md border border-line bg-ink-900 p-3 text-[11px]">
          <p className="num text-fg-muted">rep = 1000 × (0.35·C + 0.25·E + 0.20·S + 0.10·F + 0.10·H) − penalties</p>
          <table className="mt-2 w-full">
            <caption className="sr-only">Reputation calculation</caption>
            <thead>
              <tr className="text-left text-fg-faint">
                <th className="font-normal">Component</th>
                <th className="font-normal">Value</th>
                <th className="font-normal">Weight</th>
                <th className="text-right font-normal">Points</th>
              </tr>
            </thead>
            <tbody className="num">
              {weighted.map((c) => (
                <tr key={c.key} title={c.def}>
                  <td className="font-sans text-fg-muted">{c.label}</td>
                  <td>{c.v.toFixed(3)}</td>
                  <td>× {c.w.toFixed(2)}</td>
                  <td className="text-right">{c.pts.toFixed(1)}</td>
                </tr>
              ))}
              <tr className="border-t border-line">
                <td className="font-sans text-fg-muted" colSpan={3}>
                  Penalties (hard-cap rejections −25, proposing while paused −50)
                </td>
                <td className="text-right text-danger">−{a.penalties.toFixed(0)}</td>
              </tr>
              <tr>
                <td className="font-sans font-medium text-fg" colSpan={3}>
                  Computed
                </td>
                <td className="text-right font-medium text-fg">{Math.max(0, sum - a.penalties).toFixed(0)}</td>
              </tr>
              <tr>
                <td className="font-sans text-fg-faint" colSpan={3}>
                  Reported by API
                </td>
                <td className="text-right text-gold">{a.reputation.toFixed(0)}</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-fg-faint">Components are ratios, so volume alone cannot inflate reputation. Computed off-chain from on-chain events.</p>
        </div>
      )}
    </div>
  );
}

export function AgentCard({ a, children }: { a: AgentView; children?: React.ReactNode }) {
  return (
    <article className="card flex flex-col p-5">
      <header className="flex items-start gap-3">
        <AgentMonogram name={a.name} style={a.style} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold text-fg">{a.name}</h3>
            <RankBadge rank={a.rank} />
            {!a.active && <Chip tone="danger">Inactive</Chip>}
          </div>
          <p className="mt-0.5 text-xs text-fg-muted">{a.role}</p>
          <p className="mt-1 text-[11px] text-fg-faint">
            {a.style === 'careful' ? 'Careful' : 'Aggressive'} style · <Addr value={a.address} href={links.stellarAccount(a.address)} />
          </p>
        </div>
        <div className="text-right">
          <p className="eyebrow">Reputation</p>
          <p className="num text-2xl text-gold">{a.reputation.toFixed(0)}</p>
          {a.provisional && (
            <p className="text-[10px] text-fg-faint" title="Fewer than 5 proposals">
              provisional
            </p>
          )}
        </div>
      </header>
      <div className="mt-4">
        <ReputationBreakdown a={a} />
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center text-[11px]">
        {(
          [
            ['Proposals', a.stats.proposals],
            ['Guardian rejects', a.stats.rejectedByGuardian],
            ['Owner rejects', a.stats.rejectedByOwner],
            ['Executed', a.stats.executed],
            ['Verified transfers', a.stats.completedTransfers],
            ['Failures', a.stats.failures],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <dd className="num text-base text-fg">{v}</dd>
            <dt className="text-fg-faint">{k}</dt>
          </div>
        ))}
      </dl>
      <div className="mt-3 border-t border-line pt-3 text-xs">
        <p className="eyebrow mb-1">Last decision</p>
        {a.lastDecision ? (
          <p className="text-fg-muted">
            <Chip tone={a.lastDecision.strategy === 'HOLD' ? 'neutral' : 'gold'}>{a.lastDecision.strategy}</Chip> {a.lastDecision.summary}{' '}
            <span className="text-fg-faint">
              (<Ago at={a.lastDecision.at} />)
            </span>
            {a.lastDecision.proposalId !== undefined && (
              <>
                {' '}
                ·{' '}
                <Link className="underline" href={`/proposals/${a.lastDecision.proposalId}`}>
                  proposal #{a.lastDecision.proposalId}
                </Link>
              </>
            )}
          </p>
        ) : (
          <p className="text-fg-faint">No decision recorded yet.</p>
        )}
      </div>
      {children}
    </article>
  );
}

export function DecisionView({ d }: { d: StrategyExplanation }) {
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={d.strategy === 'HOLD' ? 'neutral' : 'gold'}>{d.strategy}</Chip>
        <span className="text-xs text-fg-faint">
          {d.persona} · mission #{d.missionId} · market{' '}
          {d.marketId > 0 ? (
            <Link className="underline" href={`/arena/${d.marketId}`}>
              #{d.marketId}
            </Link>
          ) : (
            '—'
          )}
        </span>
      </div>
      <p className="text-fg">{d.summary}</p>
      {d.factors.length > 0 && (
        <table className="w-full text-xs">
          <caption className="eyebrow mb-1 text-left">Factors</caption>
          <thead className="sr-only">
            <tr>
              <th>Factor</th>
              <th>Value</th>
              <th>Effect</th>
            </tr>
          </thead>
          <tbody>
            {d.factors.map((f) => (
              <tr key={f.name} className="border-b border-line/60 last:border-0">
                <td className="py-1 pr-2 text-fg-muted">{f.name}</td>
                <td className="num py-1 pr-2 text-fg">{f.value}</td>
                <td className="py-1 text-fg-faint">{f.effect}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {d.risks.length > 0 && (
        <div>
          <p className="eyebrow mb-1">Risks considered</p>
          <ul className="list-disc space-y-0.5 pl-5 text-xs text-fg-muted">
            {d.risks.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
      {d.signals.length > 0 && (
        <p className="text-xs text-fg-faint">
          Signals used: <span className="num">{d.signals.join(', ')}</span>
        </p>
      )}
    </div>
  );
}

type CycleResult = { decision: StrategyExplanation; proposal: ProposalView | null; preCheck: string };

/** Runs Scout → Strategist → Guardian pre-check → on-chain propose for one agent. */
export function CycleRunner({ agent }: { agent: AgentView }) {
  const { treasuryId } = useOrbit();
  const [state, setState] = useState<{ busy: boolean; error?: string; res?: CycleResult }>({ busy: false });
  const run = async () => {
    if (!treasuryId) return setState({ busy: false, error: 'Select a treasury first.' });
    setState({ busy: true });
    try {
      const res = await apiPost<CycleResult>(`/api/agents/${encodeURIComponent(agent.id)}/cycle`, { treasury: treasuryId });
      setState({ busy: false, res });
      await syncAndRefresh();
    } catch (e) {
      setState({ busy: false, error: errorMessage(e) });
    }
  };
  return (
    <div className="mt-4 border-t border-line pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-fg-faint">Runs on the server with this agent’s key. The contract decides; the agent can only propose.</p>
        <Button variant="gold" size="sm" onClick={() => void run()} disabled={state.busy || !agent.active}>
          {state.busy ? 'Running cycle…' : 'Run strategy cycle'}
        </Button>
      </div>
      {state.busy && (
        <ol className="mt-3 grid grid-cols-4 gap-2 text-[11px] text-fg-faint" aria-live="polite">
          {['Scout', 'Strategist', 'Guardian pre-check', 'Propose'].map((s) => (
            <li key={s} className="animate-pulse rounded border border-line px-2 py-1 text-center">
              {s}
            </li>
          ))}
        </ol>
      )}
      {state.error && (
        <p role="alert" className="mt-3 text-xs text-danger">
          Cycle failed: {state.error}
        </p>
      )}
      {state.res && (
        <div className="mt-3 space-y-3 rounded-lg border border-line bg-ink-900 p-3" role="status">
          <DecisionView d={state.res.decision} />
          <div className="border-t border-line pt-2 text-xs">
            <p>
              <span className="text-fg-faint">Guardian pre-check (advisory dry-run): </span>
              <span className={state.res.preCheck === 'None' || /pass/i.test(state.res.preCheck) ? 'text-ok' : 'text-warn'}>{state.res.preCheck}</span>
            </p>
            {state.res.proposal ? (
              <p className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-fg-faint">On-chain verdict:</span>
                <ProposalStatusChip status={state.res.proposal.status} reject={state.res.proposal.reject} />
                <Link className="underline" href={`/proposals/${state.res.proposal.id}`}>
                  Open proposal #{state.res.proposal.id}
                </Link>
                {state.res.proposal.txs[0] && <ExtLink href={state.res.proposal.txs[0].url}>tx ↗</ExtLink>}
              </p>
            ) : (
              <p className="mt-1 text-fg-faint">No proposal submitted (the strategy was HOLD).</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
