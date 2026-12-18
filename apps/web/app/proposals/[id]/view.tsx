'use client';

import Link from 'next/link';
import { use } from 'react';
import type { AuditEvent, ProposalView } from '@orbit/core/view-types';
import { useOrbit } from '@/lib/config';
import { useApi } from '@/lib/use-api';
import { fmtDate, fmtUsdcExact, links } from '@/lib/format';
import { DecisionView } from '@/components/agents';
import { AuditTimeline } from '@/components/feed';
import { DustNote, KindChip, ProposalActions } from '@/components/proposals';
import { ProposalStatusChip, REJECT_TEXT } from '@/components/status';
import { TransferCard } from '@/components/transfers';
import { ReasonHashVerifier } from '@/components/reason-verify';
import { Addr, ButtonLink, Card, Chip, EmptyState, ErrorState, KV, PageHeader, SkeletonRows, TxLink } from '@/components/ui';

export function ProposalDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { treasuryId, treasury } = useOrbit();
  const valid = /^\d+$/.test(id);
  const q = useApi<{ proposal: ProposalView; trail: AuditEvent[] }>(valid && treasuryId ? `/api/proposals/${id}?treasury=${treasuryId}` : null, { interval: 6000 });

  if (!valid) return <EmptyState title="Invalid proposal id" action={<ButtonLink href="/proposals" variant="ghost" size="sm">All proposals</ButtonLink>} />;
  if (!treasuryId) return <EmptyState title="No treasury selected" />;
  if (q.error && !q.data) return <ErrorState error={q.error} onRetry={q.refresh} what={`proposal #${id}`} />;
  if (!q.data) return <SkeletonRows rows={6} />;
  const { proposal: p, trail } = q.data;
  const passed = p.reject === 'None';

  return (
    <div className="space-y-6">
      <p className="text-xs">
        <Link href="/proposals" className="text-sm text-fg-muted transition-colors hover:text-fg">
          ← Proposals
        </Link>
      </p>
      <PageHeader
        eyebrow={`Proposal #${p.id} · ${treasury?.name ?? ''}`}
        title={`${fmtUsdcExact(p.amount)} USDC → ${p.destChain}`}
        actions={<ProposalActions p={p} owner={treasury?.owner} />}
      >
        <span className="flex flex-wrap items-center gap-2">
          <ProposalStatusChip status={p.status} reject={p.reject} />
          <KindChip p={p} />
          <span>
            Proposed by <strong className="text-fg">{p.agentName}</strong> · {fmtDate(p.createdAt)}
          </span>
        </span>
      </PageHeader>
      {q.error && <p className="text-xs text-warn">Refresh failed, showing last data: {q.error}</p>}

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-6">
          <Card title="Guardian verdict" eyebrow="On-chain policy check">
            <div className={`rounded-lg border px-4 py-3 ${passed ? 'border-ok/30 bg-ok-dim/30' : 'border-danger/30 bg-danger-dim/30'}`}>
              <p className={`text-sm font-semibold ${passed ? 'text-ok' : 'text-danger'}`}>
                {passed ? 'All policy rules passed' : p.reject === 'Owner' ? 'Rejected by the owner' : `Rejected: ${p.reject}`}
              </p>
              <p className="mt-1 text-sm text-fg-muted">{p.rejectText || REJECT_TEXT[p.reject]}</p>
              {passed && (
                <p className="mt-1 text-xs text-fg-faint">
                  {p.needsOwner ? 'Amount is above the approval threshold, so the human owner must approve.' : 'Amount is within the auto-approval threshold.'}
                </p>
              )}
            </div>
            <dl className="mt-3">
              <KV k="Policy version checked" v={<span className="num">v{p.policyVersion}</span>} />
              <KV k="Needs owner approval" v={p.needsOwner ? 'Yes' : 'No'} />
              <KV k="Expires" v={fmtDate(p.expiresAt)} />
              {p.executedAt > 0 && <KV k="Executed" v={fmtDate(p.executedAt)} />}
            </dl>
            <p className="mt-2 text-xs text-fg-faint">At execution the contract re-runs every rule against the current policy, pause flag, balance and limits.</p>
          </Card>

          <Card title="Agent explanation" eyebrow="Why this action" actions={<ReasonHashVerifier p={p} />}>
            <p className="mb-3">
              {p.explanationVerified ? (
                <Chip tone="ok">Reason hash verified on-chain ✓</Chip>
              ) : p.explanation ? (
                <Chip tone="danger">Reason hash does NOT match on-chain value</Chip>
              ) : (
                <Chip tone="muted">Explanation not available off-chain</Chip>
              )}
            </p>
            {p.explanation ? <DecisionView d={p.explanation} /> : <p className="text-sm text-fg-faint">Only the on-chain reason hash is known for this proposal.</p>}
            <p className="num mt-3 break-all text-xs text-fg-faint">reason_hash {p.reasonHash}</p>
          </Card>

          {p.transfer && (
            <section aria-label="Cross-chain transfer">
              <TransferCard t={p.transfer} />
            </section>
          )}
        </div>

        <div className="space-y-6">
          <Card title="Proposed action">
            <dl>
              <KV k="Amount" v={<span className="num">{fmtUsdcExact(p.amount)} USDC</span>} />
              <KV k="Destination" v={`${p.destChain} (domain ${p.destDomain})`} />
              <KV
                k="Recipient"
                v={<Addr value={p.recipient} n={6} href={p.recipient.startsWith('0x') ? links.baseAddress(p.recipient) : links.stellarAddress(p.recipient)} />}
              />
              <KV k="Agent" v={<Addr value={p.agent} href={links.stellarAccount(p.agent)} />} />
              <KV k="Mission" v={p.missionId > 0 ? `#${p.missionId}` : '—'} />
              <KV
                k="Market (signal ref)"
                v={
                  p.marketId > 0 ? (
                    <Link className="underline" href={`/arena/${p.marketId}`}>
                      #{p.marketId}
                    </Link>
                  ) : (
                    '—'
                  )
                }
              />
            </dl>
            <div className="mt-2">
              <DustNote p={p} />
            </div>
          </Card>

          <Card title="Transactions">
            {p.txs.length === 0 ? (
              <EmptyState title="No transactions indexed yet" />
            ) : (
              <ul className="space-y-1.5">
                {p.txs.map((t) => (
                  <li key={t.hash} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-fg-muted">{t.chain === 'stellar' ? 'Stellar' : 'Base Sepolia'}</span>
                    <TxLink tx={t} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Decision trail">
            {trail.length === 0 ? <EmptyState title="No events yet" /> : <AuditTimeline events={trail} />}
          </Card>
        </div>
      </div>
    </div>
  );
}
