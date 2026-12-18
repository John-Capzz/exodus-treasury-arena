'use client';

import { useState } from 'react';
import type { ProposalStatus, ProposalView } from '@orbit/core/view-types';
import { useOrbit } from '@/lib/config';
import { useApi } from '@/lib/use-api';
import { ProposalRow } from '@/components/proposals';
import { PROPOSAL_LABEL } from '@/components/status';
import { Card, cx, DataState, EmptyState, PageHeader } from '@/components/ui';

type Filter = 'all' | ProposalStatus;
const FILTERS: Filter[] = ['all', 'AwaitingApproval', 'Approved', 'Executed', 'Rejected', 'Expired', 'Cancelled'];

export function ProposalsView() {
  const { treasuryId, treasury } = useOrbit();
  const q = useApi<ProposalView[]>(treasuryId ? `/api/proposals?treasury=${treasuryId}` : null, { interval: 8000 });
  const [filter, setFilter] = useState<Filter>('all');
  const owner = treasury?.owner;
  const count = (f: Filter) => (q.data ?? []).filter((p) => f === 'all' || p.status === f).length;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Proposals" title="Every action, with its reason and verdict">
        Agents propose; the on-chain Guardian checks each proposal against the owner’s policy. Rejections are recorded on-chain with the failing rule.
      </PageHeader>
      <div role="tablist" aria-label="Filter by status" className="flex flex-wrap gap-1">
        {FILTERS.map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={cx('rounded-md border px-2.5 py-1 text-xs', filter === f ? 'border-silver-dim bg-ink-750 text-fg' : 'border-line text-fg-muted hover:text-fg')}
          >
            {f === 'all' ? 'All' : PROPOSAL_LABEL[f]} <span className="num text-fg-faint">{count(f)}</span>
          </button>
        ))}
      </div>
      <Card>
        {!treasuryId ? (
          <EmptyState title="No treasury selected" />
        ) : (
          <DataState data={q.data} error={q.error} loading={q.loading} onRetry={q.refresh} what="proposals" rows={5}>
            {(d) => {
              const list = [...d].filter((p) => filter === 'all' || p.status === filter).sort((a, b) => b.id - a.id);
              if (list.length === 0)
                return <EmptyState title={filter === 'all' ? 'No proposals yet' : `No ${PROPOSAL_LABEL[filter as ProposalStatus].toLowerCase()} proposals`}>Run a strategy cycle from the Agent Centre.</EmptyState>;
              return (
                <ul className="divide-y divide-line" role="tabpanel">
                  {list.map((p) => (
                    <ProposalRow key={p.id} p={p} owner={owner} />
                  ))}
                </ul>
              );
            }}
          </DataState>
        )}
      </Card>
    </div>
  );
}
