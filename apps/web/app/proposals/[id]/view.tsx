'use client';

import Link from 'next/link';
import { use, type ReactNode } from 'react';
import type { AuditEvent, ProposalView, StrategyExplanation, TreasuryView } from '@exodus-arena/core/view-types';
import { useExodus } from '@/lib/config';
import { useApi } from '@/lib/use-api';
import { fmtDate, fmtUsdc, links, pct, toBigInt } from '@/lib/format';
import { AuditTimeline } from '@/components/feed';
import { DustNote, KindChip, ProposalActions } from '@/components/proposals';
import { ProposalStatusChip, REJECT_TEXT, TransferStateChip } from '@/components/status';
import { TransferCard } from '@/components/transfers';
import { ReasonHashVerifier } from '@/components/reason-verify';
import { useLocalExplanation, type ProposalWithSource } from '@/lib/local-explanations';
import { LimitsScale } from '@/components/treasury-summary';
import { AgentAvatar, Icon, Planet, RolePlanet, StagePlanet, type IconName } from '@/components/glyphs';
import { Countdown } from '@/components/time';
import { Addr, ButtonLink, Card, Chip, cx, EmptyState, ErrorState, ExtLink, KV, Meter, PageHeader, Skeleton, SkeletonRows, TxLink } from '@/components/ui';

const STRATEGY_LABEL: Record<StrategyExplanation['strategy'], string> = {
  HOLD: 'Hold',
  REBALANCE_OUT: 'Rebalance out',
  LOCAL_PAY: 'Local payment',
};

function effectTone(effect: string): string {
  const e = effect.toLowerCase();
  if (/risk-off|against|blocks|negative|reduce/.test(e)) return 'bg-danger-dim text-danger';
  if (/risk-on|support|positive|increase/.test(e)) return 'bg-coral-soft text-coral-ink';
  if (/confirm|agree|ok/.test(e)) return 'bg-mint-soft text-ok';
  return 'bg-ink-750 text-silver';
}

/** Small numbered heading used inside the decision room's sections. */
function Step({ n, title, children, id }: { n: number; title: string; children?: ReactNode; id: string }) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <span aria-hidden className="figure grid size-8 shrink-0 place-items-center rounded-full bg-navy text-[0.9375rem] text-[#f4f1e8]">
        {n}
      </span>
      <div className="min-w-0">
        <h2 id={id} className="text-[1.375rem] leading-tight font-medium tracking-[-0.02em]">
          {title}
        </h2>
        {children && <p className="mt-0.5 text-sm text-fg-faint">{children}</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 1. what

function WhatCard({ p, t }: { p: ProposalView; t?: TreasuryView }) {
  const remote = p.kind === 'CctpBurn';
  const label = t?.recipients.find((r) => r.address.toLowerCase() === p.recipient.toLowerCase())?.label;
  return (
    <section className="card p-5 sm:p-7" aria-labelledby="what-h">
      <Step n={1} id="what-h" title="What the agent proposes" />
      <div className="inset relative overflow-hidden px-4 py-6 sm:px-8">
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 sm:gap-6">
          <div className="flex flex-col items-center text-center">
            <Planet colors={['#4f7a68', '#1f4d3d']} icon="vault" size={56} ring />
            <p className="mt-3 text-sm font-semibold text-navy">Stellar treasury</p>
            <p className="text-xs text-fg-faint">{t?.name ?? 'source'}</p>
          </div>
          <div className="relative flex min-w-0 flex-col items-center">
            <p className="figure text-center text-[1.75rem] text-navy sm:text-[2.5rem]">
              {fmtUsdc(p.amount, 7)}
              <span className="ml-1.5 font-sans text-sm font-semibold tracking-normal text-fg-faint">USDC</span>
            </p>
            <svg aria-hidden viewBox="0 0 200 24" preserveAspectRatio="none" className="mt-2 h-5 w-full">
              <path d="M4 18 C 60 2, 140 2, 192 18" fill="none" stroke="#1f4d3d" strokeOpacity="0.45" strokeWidth="2" strokeDasharray="4 6" className="animate-exodus" />
              <path d="M186 12 L194 19 L184 21" fill="none" stroke="#1f4d3d" strokeOpacity="0.6" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <p className="mt-1 text-center text-xs font-semibold text-fg-muted">{remote ? 'via Circle CCTP' : 'local transfer'}</p>
          </div>
          <div className="flex flex-col items-center text-center">
            {remote ? <StagePlanet id="base" size={56} ring /> : <Planet colors={['#b9ccc1', '#3a6553']} icon="target" size={56} ring />}
            <p className="mt-3 text-sm font-semibold text-navy">{p.destChain}</p>
            <p className="text-xs text-fg-faint">domain {p.destDomain}</p>
          </div>
        </div>
      </div>
      <dl className="mt-5 grid gap-x-8 sm:grid-cols-2">
        <KV
          k="Recipient"
          v={
            <span className="inline-flex flex-col items-end">
              <Addr value={p.recipient} n={6} href={p.recipient.startsWith('0x') ? links.baseAddress(p.recipient) : links.stellarAddress(p.recipient)} />
              {label && <span className="text-xs text-fg-faint">{label}</span>}
            </span>
          }
        />
        <KV k="Route" v={<KindChip p={p} />} />
        <KV k="Agent" v={<Addr value={p.agent} href={links.stellarAccount(p.agent)} />} />
        <KV k="Proposed" v={fmtDate(p.createdAt)} />
        <KV k="Mission" v={p.missionId > 0 ? `#${p.missionId}` : '—'} />
        <KV
          k="Market (signal ref)"
          v={
            p.marketId > 0 ? (
              <Link className="link" href={`/arena/${p.marketId}`}>
                #{p.marketId}
              </Link>
            ) : (
              '—'
            )
          }
        />
      </dl>
      <div className="mt-3">
        <DustNote p={p} />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- 2. why

function WhyCard({ p }: { p: ProposalWithSource }) {
  const d = p.explanation;
  return (
    <section className="card p-5 sm:p-7" aria-labelledby="why-h">
      <Step n={2} id="why-h" title="Why">
        The agent’s published reasoning. Its hash is stored on-chain, so you can check nothing was rewritten.
      </Step>
      {d ? (
        <>
          <div className="flex gap-4">
            <span className="shrink-0 px-3 pt-1">
              <AgentAvatar name={d.agent || p.agentName} style={d.persona === 'aggressive' ? 'aggressive' : 'careful'} size={44} />
            </span>
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <strong className="text-navy">{p.agentName}</strong>
                <span className="text-fg-faint">{d.persona} strategist</span>
                <Chip tone={d.strategy === 'HOLD' ? 'neutral' : 'gold'}>{STRATEGY_LABEL[d.strategy] ?? d.strategy}</Chip>
              </p>
              <blockquote className="mt-2 font-display text-[1.25rem] leading-snug font-medium tracking-[-0.01em] text-navy">“{d.summary}”</blockquote>
            </div>
          </div>

          {d.factors.length > 0 && (
            <div className="mt-6">
              <h3 className="mb-2 text-sm font-medium text-fg-muted">What it weighed</h3>
              <ul className="divide-y divide-line rounded-lg border border-line">
                {d.factors.map((f) => (
                  <li key={f.name} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <span className="text-sm font-medium text-navy">{f.name}</span>
                    <span className="flex items-center gap-2 sm:shrink-0">
                      <span className="num text-sm text-fg-muted">{f.value}</span>
                      <span className={cx('rounded-full px-2 py-0.5 text-xs font-semibold', effectTone(f.effect))}>{f.effect}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {d.risks.length > 0 && (
            <div className="mt-5">
              <h3 className="mb-2 text-sm font-medium text-fg-muted">Risks it flagged</h3>
              <ul className="space-y-2">
                {d.risks.map((r) => (
                  <li key={r} className="flex gap-2.5 rounded-xl bg-warn-dim/60 px-3.5 py-2.5 text-sm text-fg-muted">
                    <Icon name="flag" size={16} className="mt-0.5 text-warn" />
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {d.signals.length > 0 && (
            <div className="mt-5">
              <h3 className="mb-2 text-sm font-medium text-fg-muted">Signals used</h3>
              <ul className="flex flex-wrap gap-1.5">
                {d.signals.map((s) => (
                  <li key={s} className="mono max-w-full truncate rounded-full bg-ink-800 px-2.5 py-1 text-[0.6875rem] text-fg-muted" title={s}>
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <EmptyState compact title="Explanation not available off-chain">
          Only the on-chain reason hash is known for this proposal.
        </EmptyState>
      )}

      <div
        className={cx(
          'mt-6 flex flex-col gap-3 rounded-lg border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between',
          p.explanationVerified ? 'border-ok/25 bg-ok-dim/50' : p.explanation ? 'border-danger/25 bg-danger-dim/50' : 'border-line bg-ivory',
        )}
      >
        <div className="min-w-0">
          <p className="mb-1">
            {p.explanationVerified ? (
              <Chip tone="ok" title={p.explanationSource === 'browser' ? 'This browser kept the explanation it signed and re-hashed it against the on-chain reason_hash' : undefined}>
                {p.explanationSource === 'browser' ? 'Reason hash verified in this browser ✓' : 'Reason hash verified on-chain ✓'}
              </Chip>
            ) : p.explanation ? (
              <Chip tone="danger">Reason hash does NOT match on-chain value</Chip>
            ) : (
              <Chip tone="muted">Explanation not available off-chain</Chip>
            )}
          </p>
          <p className="mono text-xs break-all text-fg-faint">reason_hash {p.reasonHash}</p>
        </div>
        <div className="shrink-0">
          <ReasonHashVerifier p={p} />
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- 3. policy

function PolicyCard({ p, t, tError }: { p: ProposalView; t?: TreasuryView; tError?: string }) {
  const passed = p.reject === 'None';
  const open = p.status === 'AwaitingApproval' || p.status === 'Approved';
  const limit = t ? toBigInt(t.policy.dailyLimit) : BigInt(0);
  const after = t ? toBigInt(t.spentToday) + toBigInt(p.amount) : BigInt(0);
  const afterPct = t ? pct(after, limit) : 0;
  return (
    <section className="card p-5 sm:p-7" aria-labelledby="policy-h">
      <Step n={3} id="policy-h" title="Which policy applies">
        The Guardian lives in the treasury contract and checked this proposal against policy v{p.policyVersion}.
      </Step>

      <div className={cx('flex gap-3 rounded-lg border px-4 py-3.5', passed ? 'border-ok/25 bg-ok-dim/60' : 'border-danger/25 bg-danger-dim/60')}>
        <RolePlanet id="guardian" size={36} />
        <div className="min-w-0">
          <p className={cx('font-semibold', passed ? 'text-ok' : 'text-danger')}>
            {passed ? 'All policy rules passed' : p.reject === 'Owner' ? 'Rejected by the owner' : `Rejected: ${p.reject}`}
          </p>
          <p className="mt-0.5 text-sm text-fg-muted">{p.rejectText || REJECT_TEXT[p.reject]}</p>
          {passed && (
            <p className="mt-1 text-sm font-medium text-navy">
              {p.needsOwner ? 'The amount is above the approval threshold, so the human owner must approve.' : 'The amount is within the auto-approval threshold.'}
            </p>
          )}
        </div>
      </div>

      {t ? (
        <>
          <h3 className="mt-6 mb-1 text-sm font-medium text-fg-muted">Where this amount lands</h3>
          <LimitsScale policy={t.policy} amount={p.amount} />
          {open && (
            <div className="mt-6 rounded-lg border border-line px-4 py-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="font-semibold text-navy">Daily limit if executed today</span>
                <span className="num text-fg-muted">
                  {fmtUsdc(t.spentToday)} spent + {fmtUsdc(p.amount)} = <strong className={afterPct > 100 ? 'text-danger' : 'text-navy'}>{fmtUsdc(after)}</strong> of{' '}
                  {fmtUsdc(t.policy.dailyLimit)}
                </span>
              </div>
              <div className="mt-2.5">
                <Meter value={Math.min(afterPct, 100)} label="Daily limit used if executed" tone={afterPct > 100 ? 'danger' : afterPct >= 80 ? 'warn' : 'ok'} thick />
              </div>
              <p className="mt-2 text-xs text-fg-faint">From today’s live spend. The contract re-checks the daily limit at execution time.</p>
            </div>
          )}
          <dl className="mt-5 grid gap-x-8 sm:grid-cols-2">
            <KV k="Cap per transaction" v={<span className="num">{fmtUsdc(t.policy.maxPerTx)} USDC</span>} />
            <KV k="Daily limit" v={<span className="num">{fmtUsdc(t.policy.dailyLimit)} USDC</span>} />
            <KV k="Approval threshold" v={<span className="num">{fmtUsdc(t.policy.approvalThreshold)} USDC</span>} />
            <KV k="Needs the owner" v={p.needsOwner ? <Chip tone="warn">Yes</Chip> : <Chip tone="ok">No</Chip>} />
            <KV
              k="Policy version"
              v={
                <span className="num">
                  checked v{p.policyVersion}
                  {t.policy.version !== p.policyVersion && <span className="text-warn"> · now v{t.policy.version}</span>}
                </span>
              }
            />
            <KV k="Expires" v={fmtDate(p.expiresAt)} />
            {p.executedAt > 0 && <KV k="Executed" v={fmtDate(p.executedAt)} />}
          </dl>
        </>
      ) : tError ? (
        <p className="mt-4 text-sm text-warn" role="status">
          Could not load the current policy ({tError}). The Guardian verdict above comes from the on-chain proposal.
        </p>
      ) : (
        <div className="mt-6 space-y-3" role="status" aria-label="Loading policy">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- 4. what happens next

type NextStep = { icon: IconName; title: string; body: ReactNode; tint: string };

function nextSteps(p: ProposalView): NextStep[] {
  const steps: NextStep[] = [];
  if (p.needsOwner) steps.push({ icon: 'approve', title: 'You sign the approval', body: 'Your owner wallet signs an on-chain approval. Nothing moves yet.', tint: 'bg-warn-dim text-warn' });
  steps.push({ icon: 'rocket', title: 'It is executed', body: 'You (the owner, signing with your wallet) or the local Executor submit execute() to the treasury contract. It is never retried automatically.', tint: 'bg-cobalt-soft text-cobalt' });
  steps.push({ icon: 'shield', title: 'The contract re-checks your policy', body: 'Pause flag, balance, cap, daily limit, recipient and interval are checked again before any USDC moves.', tint: 'bg-mint-soft text-ok' });
  if (p.kind === 'CctpBurn') {
    steps.push({ icon: 'bridge', title: 'USDC is burned on Stellar', body: 'The treasury contract calls Circle CCTP deposit_for_burn (domain 27).', tint: 'bg-cobalt-soft text-cobalt' });
    steps.push({ icon: 'spark', title: 'Circle attests the burn', body: 'Circle’s attestation service signs the burn message.', tint: 'bg-lavender-soft text-lavender-ink' });
    steps.push({ icon: 'target', title: `USDC is minted on ${p.destChain}`, body: 'A relayer submits receiveMessage on the destination chain (the operator’s local relayer; the public demo never submits mints).', tint: 'bg-sky-soft text-sky-ink' });
    steps.push({
      icon: 'audit',
      title: 'Independent verification',
      body: 'The Auditor checks the mint receipt and the USDC transfer log. Only then is it shown as Completed.',
      tint: 'bg-mint-soft text-ok',
    });
  } else {
    steps.push({ icon: 'check', title: 'USDC is transferred on Stellar', body: 'The contract transfers USDC to the allowlisted Stellar recipient.', tint: 'bg-mint-soft text-ok' });
  }
  return steps;
}

function NextCard({ p }: { p: ProposalView }) {
  const steps = nextSteps(p);
  const title = p.status === 'AwaitingApproval' ? 'What happens if you approve' : p.status === 'Approved' ? 'What happens when it executes' : 'How execution works';
  return (
    <section className="card p-5 sm:p-7" aria-labelledby="next-h">
      <Step n={4} id="next-h" title={title} />
      <ol className="relative space-y-1">
        {steps.map((s, i) => (
          <li key={s.title} className="relative flex gap-4 pb-4 last:pb-0">
            {i < steps.length - 1 && <span aria-hidden className="absolute top-10 bottom-0 left-[19px] w-0.5 rounded-full bg-line" />}
            <span aria-hidden className={cx('relative grid size-10 shrink-0 place-items-center rounded-full', s.tint)}>
              <Icon name={s.icon} size={19} />
            </span>
            <div className="min-w-0 pt-1.5">
              <p className="font-semibold text-navy">{s.title}</p>
              <p className="mt-0.5 text-sm text-fg-muted">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ---------------------------------------------------------------- decision panel

function DecisionPanel({ p, owner }: { p: ProposalView; owner: string | null | undefined }) {
  const passed = p.reject === 'None';
  const checks: { ok: boolean | null; text: ReactNode }[] = [
    { ok: passed, text: passed ? `Guardian passed every rule (policy v${p.policyVersion})` : `Guardian: ${p.rejectText || REJECT_TEXT[p.reject]}` },
    { ok: p.explanationVerified ? true : p.explanation ? false : null, text: p.explanationVerified ? 'Reasoning matches its on-chain hash' : p.explanation ? 'Reasoning does not match its hash' : 'Reasoning not published off-chain' },
    { ok: null, text: p.needsOwner ? 'Above your approval threshold' : 'Within the auto-approval threshold' },
  ];
  return (
    <aside className="card overflow-hidden" aria-labelledby="decide-h">
      <div className="border-b border-line bg-ivory/70 px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p id="decide-h" className="text-sm font-semibold text-fg-muted">
            {p.status === 'AwaitingApproval' ? 'Your decision' : 'Decision'}
          </p>
          <ProposalStatusChip status={p.status} reject={p.reject} />
        </div>
        <p className="figure mt-3 text-[2.25rem] text-navy">
          {fmtUsdc(p.amount, 7)}
          <span className="ml-1.5 font-sans text-sm font-semibold tracking-normal text-fg-faint">USDC</span>
        </p>
        <p className="mt-1 text-sm text-fg-muted">
          to <Addr value={p.recipient} n={5} /> on <strong className="text-navy">{p.destChain}</strong>
        </p>
      </div>

      <div className="space-y-5 px-5 py-5 sm:px-6">
        <ul className="space-y-2.5 text-sm">
          {checks.map((c, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <span
                aria-hidden
                className={cx(
                  'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full',
                  c.ok === true ? 'bg-mint-soft text-ok' : c.ok === false ? 'bg-danger-dim text-danger' : 'bg-warn-dim text-warn',
                )}
              >
                <Icon name={c.ok === true ? 'check' : c.ok === false ? 'cross' : 'approve'} size={12} strokeWidth={2.5} />
              </span>
              <span className="text-fg-muted">{c.text}</span>
            </li>
          ))}
        </ul>

        {p.status === 'AwaitingApproval' && p.expiresAt > 0 && (
          <p className="flex items-center gap-1.5 text-xs font-medium text-fg-faint">
            <Icon name="clock" size={14} />
            <Countdown to={p.expiresAt} prefix="Expires in" past="Expired" />
          </p>
        )}

        <ProposalActions p={p} owner={owner} compact layout="panel" />

        {p.status === 'AwaitingApproval' && (
          <p className="text-xs leading-relaxed text-fg-faint">
            Approving signs an on-chain owner approval. Nothing moves until it is executed (by you from your wallet, or by the local Executor), and the contract re-checks your policy at that moment. Rejecting asks for a
            confirmation first.
          </p>
        )}
        {p.status === 'Executed' && (
          <div className="space-y-2 text-sm">
            <p className="flex items-center gap-2 font-semibold text-navy">
              <Icon name="rocket" size={16} className="text-sky-ink" /> Executed {p.executedAt > 0 ? fmtDate(p.executedAt) : ''}
            </p>
            {p.transfer ? (
              <p className="flex flex-wrap items-center gap-2 text-fg-muted">
                Transfer: <TransferStateChip t={p.transfer} />
              </p>
            ) : (
              p.kind === 'CctpBurn' && <p className="text-xs text-fg-faint">The CCTP transfer has not been indexed yet.</p>
            )}
          </div>
        )}
        {p.status === 'Rejected' && (
          <p className="text-sm text-fg-muted">
            {p.reject === 'Owner' ? 'The owner rejected this proposal on-chain.' : 'The Guardian refused this proposal on-chain. No funds can move for it.'}
          </p>
        )}
        {(p.status === 'Expired' || p.status === 'Cancelled') && (
          <p className="text-sm text-fg-muted">
            {p.status === 'Expired' ? 'This proposal expired before it was approved or executed. No funds can move for it.' : 'This proposal was cancelled.'}
            {p.lapsed && (
              <span className="mt-1 block text-xs text-fg-faint" data-testid="lapsed-note">
                Historical: the on-chain record still reads “{p.onChainStatus}” because nothing has touched it since its deadline. The contract marks it Expired on any later approve or execute, so it is shown as Expired here.
              </span>
            )}
          </p>
        )}
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------- page

export function ProposalDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { treasuryId, treasury } = useExodus();
  const valid = /^\d+$/.test(id);
  const q = useApi<{ proposal: ProposalView; trail: AuditEvent[] }>(valid && treasuryId ? `/api/proposals/${id}?treasury=${treasuryId}` : null, { interval: 6000 });
  const tq = useApi<TreasuryView>(valid && treasuryId ? `/api/treasury/${treasuryId}` : null, { interval: 15000 });
  const withLocal = useLocalExplanation(q.data?.proposal, treasuryId);

  if (!valid)
    return (
      <EmptyState
        title="Invalid proposal id"
        action={
          <ButtonLink href="/proposals" variant="ghost" size="sm">
            All proposals
          </ButtonLink>
        }
      />
    );
  if (!treasuryId) return <EmptyState title="No treasury selected" />;
  if (q.error && !q.data) return <ErrorState error={q.error} onRetry={q.refresh} what={`proposal #${id}`} />;
  if (!q.data)
    return (
      <div className="space-y-6" role="status" aria-label="Loading">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-14 w-2/3" />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <SkeletonRows rows={6} />
          <Skeleton className="h-80 w-full" />
        </div>
      </div>
    );
  const { trail } = q.data;
  const p = withLocal ?? q.data.proposal;
  const t = tq.data;

  return (
    <div className="space-y-2">
      <p>
        <Link href="/proposals" className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 -ml-2 text-sm font-semibold text-fg-muted transition-colors hover:bg-ink-750 hover:text-navy">
          <span aria-hidden>←</span> Approvals
        </Link>
      </p>
      <PageHeader eyebrow={`Proposal #${p.id} · ${treasury?.name ?? ''}`} accent="amber" title={`${fmtUsdc(p.amount, 7)} USDC → ${p.destChain}`}>
        <span className="flex flex-wrap items-center gap-2">
          <ProposalStatusChip status={p.status} reject={p.reject} />
          <KindChip p={p} />
          <span>
            Proposed by <strong className="text-navy">{p.agentName}</strong> · {fmtDate(p.createdAt)}
          </span>
        </span>
      </PageHeader>
      {q.error && <p className="-mt-4 mb-4 text-xs text-warn">Refresh failed, showing last data: {q.error}</p>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
        {/* Read before deciding */}
        <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-1">
          <WhatCard p={p} t={t} />
          <WhyCard p={p} />
          <PolicyCard p={p} t={t} tError={tq.error} />
          <NextCard p={p} />
        </div>

        {/* Decide (sticky on desktop) */}
        <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="lg:sticky lg:top-24">
            <DecisionPanel p={p} owner={treasury?.owner} />
          </div>
        </div>

        {/* Evidence */}
        <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-2">
          {p.transfer && (
            <section aria-label="Cross-chain transfer">
              <h2 className="mb-3 text-[1.375rem] font-medium tracking-[-0.02em]">The transfer</h2>
              <TransferCard t={p.transfer} />
            </section>
          )}

          <div className="grid items-start gap-6 xl:grid-cols-2">
            <Card title="Transactions" eyebrow="On-chain evidence">
              {p.txs.length === 0 ? (
                <EmptyState compact title="No transactions indexed yet" />
              ) : (
                <ul className="divide-y divide-line">
                  {p.txs.map((tx) => (
                    <li key={tx.hash} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="flex items-center gap-2 text-fg-muted">
                        <span aria-hidden className={cx('size-2 rounded-full', tx.chain === 'stellar' ? 'bg-cobalt' : 'bg-sky')} />
                        {tx.chain === 'stellar' ? 'Stellar' : 'Base Sepolia'}
                      </span>
                      <TxLink tx={tx} />
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-fg-faint">
                Agent <ExtLink href={links.stellarAccount(p.agent)}>account ↗</ExtLink>
              </p>
            </Card>

            <Card title="Decision trail">{trail.length === 0 ? <EmptyState compact title="No events yet" /> : <AuditTimeline events={trail} />}</Card>
          </div>
        </div>
      </div>
    </div>
  );
}
