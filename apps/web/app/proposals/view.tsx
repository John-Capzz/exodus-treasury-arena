'use client';

import { useState } from 'react';
import type { ProposalStatus, ProposalView } from '@exodus-arena/core/view-types';
import { useExodus } from '@/lib/config';
import { useApi } from '@/lib/use-api';
import { ApprovalCard, ProposalRow } from '@/components/proposals';
import { PROPOSAL_LABEL } from '@/components/status';
import { Icon, StagePlanet } from '@/components/glyphs';
import { ButtonLink, Card, DataState, EmptyState, ErrorState, PageHeader, Skeleton, Tabs } from '@/components/ui';

type Filter = 'all' | ProposalStatus;
const FILTERS: Filter[] = ['all', 'AwaitingApproval', 'Approved', 'Executed', 'Rejected', 'Expired', 'Cancelled'];

/** Statuses that still need a human or the Executor. */
const isOpen = (p: ProposalView) => p.status === 'AwaitingApproval' || p.status === 'Approved';

function QueueSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Loading">
      {[0, 1].map((i) => (
        <div key={i} className="card space-y-4 p-6">
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-10 w-40" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  );
}

export function ProposalsView() {
  const { treasuryId, treasury } = useExodus();
  const q = useApi<ProposalView[]>(treasuryId ? `/api/proposals?treasury=${treasuryId}` : null, { interval: 8000 });
  const [filter, setFilter] = useState<Filter>('all');
  const owner = treasury?.owner;
  const count = (f: Filter) => (q.data ?? []).filter((p) => f === 'all' || p.status === f).length;
  const queue = [...(q.data ?? [])].filter(isOpen).sort((a, b) => (a.status === b.status ? b.id - a.id : a.status === 'AwaitingApproval' ? -1 : 1));
  const waiting = queue.filter((p) => p.status === 'AwaitingApproval').length;

  return (
    <div className="space-y-14">
      <PageHeader eyebrow="Approvals" accent="amber" title="Your approval queue">
        Agents propose, the on-chain Guardian checks every rule, and anything above your approval threshold waits here for your signature. Rejections are recorded on-chain with the
        failing rule.
      </PageHeader>

      {/* Queue */}
      <section aria-labelledby="queue-h" className="-mt-4 animate-enter">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <StagePlanet id="approval" size={40} />
            <div>
              <h2 id="queue-h" className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em]">
                Waiting for you
              </h2>
              <p className="text-sm text-fg-faint">
                {q.data ? (
                  <>
                    <span className="num font-semibold text-navy">{waiting}</span> awaiting approval
                    {queue.length > waiting && (
                      <>
                        {' '}
                        · <span className="num font-semibold text-navy">{queue.length - waiting}</span> approved, ready to execute
                      </>
                    )}
                  </>
                ) : (
                  'Proposals that need the owner or the Executor'
                )}
              </p>
            </div>
          </div>
        </div>

        {!treasuryId ? (
          <EmptyState title="No treasury selected">Pick a treasury from the selector, or add one on the Treasury page.</EmptyState>
        ) : q.data === undefined ? (
          q.error ? (
            <ErrorState error={q.error} onRetry={q.refresh} what="proposals" />
          ) : (
            <QueueSkeleton />
          )
        ) : queue.length === 0 ? (
          <div className="card flex flex-col items-center gap-4 px-6 py-12 text-center sm:flex-row sm:text-left">
            <span className="grid size-16 shrink-0 place-items-center rounded-full bg-mint-soft text-ok">
              <Icon name="check" size={30} strokeWidth={2.25} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-[1.375rem] font-medium text-navy">All clear. Nothing needs your signature.</p>
              <p className="mt-1 text-sm text-fg-muted">
                Compliant proposals under your threshold auto-approve, and violations are rejected on-chain. New proposals above the threshold will appear here.
              </p>
            </div>
            <ButtonLink href="/agents" variant="secondary">
              See the agents
            </ButtonLink>
          </div>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {queue.map((p, i) => (
              <li key={p.id} className="animate-enter" style={{ animationDelay: `${i * 60}ms` }}>
                <ApprovalCard p={p} owner={owner} />
              </li>
            ))}
            {queue.length < 3 && (
              <li className={queue.length === 1 ? 'hidden md:block' : 'hidden xl:block'}>
                <div className="flex h-full flex-col rounded-[1.25rem] border border-dashed border-edge p-6">
                  <p className="font-display text-[1.125rem] font-medium text-navy">Why these are waiting</p>
                  <p className="mt-1 text-sm text-fg-muted">The Guardian sorts every proposal by your policy before anything moves:</p>
                  <ul className="mt-4 space-y-3 text-sm">
                    {(
                      [
                        ['bg-mint', 'Under your approval threshold', 'auto-approved, then executed.'],
                        ['bg-[#b58325]', 'Above the threshold, within the cap', 'waits here for the owner.'],
                        ['bg-danger', 'Over a cap or off-policy', 'rejected on-chain with the rule.'],
                      ] as const
                    ).map(([dot, k, v]) => (
                      <li key={k} className="flex gap-2.5">
                        <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${dot}`} />
                        <span>
                          <span className="font-semibold text-navy">{k}:</span> <span className="text-fg-muted">{v}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-auto pt-5">
                    <ButtonLink href="/treasury" variant="ghost" size="sm">
                      See your limits
                    </ButtonLink>
                  </div>
                </div>
              </li>
            )}
          </ul>
        )}
      </section>

      {/* History */}
      <section aria-labelledby="hist-h" className="space-y-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 id="hist-h" className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em]">
              Every proposal
            </h2>
            <p className="mt-1 text-sm text-fg-faint">Reasons, Guardian verdicts and on-chain evidence.</p>
          </div>
          <Tabs
            label="Filter by status"
            value={filter}
            onChange={setFilter}
            tabs={FILTERS.map((f) => ({ id: f, label: f === 'all' ? 'All' : PROPOSAL_LABEL[f], count: count(f) }))}
          />
        </div>
        <Card padded={false} className="px-5 py-1 sm:px-7">
          {!treasuryId ? (
            <div className="py-5">
              <EmptyState title="No treasury selected" />
            </div>
          ) : (
            <DataState data={q.data} error={q.error} loading={q.loading} onRetry={q.refresh} what="proposals" rows={5}>
              {(d) => {
                const list = [...d].filter((p) => filter === 'all' || p.status === filter).sort((a, b) => b.id - a.id);
                if (list.length === 0)
                  return (
                    <div className="py-5">
                      <EmptyState
                        title={filter === 'all' ? 'No proposals yet' : `No ${PROPOSAL_LABEL[filter as ProposalStatus].toLowerCase()} proposals`}
                        action={
                          filter === 'all' ? (
                            <ButtonLink href="/agents" variant="ghost" size="sm">
                              Open the Agent Centre
                            </ButtonLink>
                          ) : undefined
                        }
                      >
                        {filter === 'all' ? 'Run a strategy cycle to create the first proposal.' : 'Try another filter.'}
                      </EmptyState>
                    </div>
                  );
                return (
                  <ul className="divide-y divide-line" role="tabpanel">
                    {list.map((p) => (
                      <ProposalRow key={p.id} p={p} owner={owner} showActions={false} />
                    ))}
                  </ul>
                );
              }}
            </DataState>
          )}
        </Card>
      </section>
    </div>
  );
}
