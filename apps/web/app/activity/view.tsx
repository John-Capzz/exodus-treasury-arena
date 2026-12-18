'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import type { AuditEvent, Evidence } from '@orbit/core/view-types';
import { useOrbit } from '@/lib/config';
import { useApi } from '@/lib/use-api';
import { fmtDate } from '@/lib/format';
import { Card, DataState, EmptyState, EvidenceBadge, PageHeader, TxLink } from '@/components/ui';
import { Ago } from '@/components/time';

const GROUPS: { id: string; label: string; types: AuditEvent['type'][] }[] = [
  { id: 'all', label: 'All events', types: [] },
  {
    id: 'proposals',
    label: 'Proposals & Guardian',
    types: ['proposal_created', 'proposal_rejected', 'proposal_approved', 'proposal_owner_rejected', 'proposal_executed', 'proposal_expired', 'proposal_cancelled'],
  },
  { id: 'owner', label: 'Owner & policy', types: ['policy_set', 'paused', 'unpaused', 'recipient_set', 'agent_set', 'withdrawn'] },
  { id: 'cctp', label: 'CCTP', types: ['cctp_burn', 'cctp_attested', 'cctp_minted', 'cctp_failed'] },
  { id: 'arena', label: 'Arena', types: ['market_created', 'predicted', 'market_resolved', 'scored'] },
  { id: 'agents', label: 'Agents & signals', types: ['agent_decision', 'signal'] },
];

export function ActivityView() {
  const { treasuryId } = useOrbit();
  const q = useApi<AuditEvent[]>(treasuryId ? `/api/audit?treasury=${treasuryId}&limit=100` : '/api/audit?limit=100', { interval: 10000 });
  const [group, setGroup] = useState('all');
  const [evidence, setEvidence] = useState<'all' | Evidence>('all');
  const u = useId();
  const g = GROUPS.find((x) => x.id === group)!;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Activity" title="Audit log">
        Every event with its evidence level: <strong className="text-ok">on-chain</strong> (a transaction you can open), <strong className="text-silver">off-chain computed</strong> (derived
        by ORBIT from on-chain data) or <strong className="text-warn">SIMULATED</strong>.
      </PageHeader>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={u + 'g'} className="label">
            Type
          </label>
          <select id={u + 'g'} className="field" value={group} onChange={(e) => setGroup(e.target.value)}>
            {GROUPS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={u + 'e'} className="label">
            Evidence
          </label>
          <select id={u + 'e'} className="field" value={evidence} onChange={(e) => setEvidence(e.target.value as 'all' | Evidence)}>
            <option value="all">All levels</option>
            <option value="onchain">On-chain</option>
            <option value="offchain">Off-chain computed</option>
            <option value="simulated">Simulated</option>
          </select>
        </div>
      </div>
      <Card>
        <DataState data={q.data} error={q.error} loading={q.loading} onRetry={q.refresh} what="the audit log" rows={8}>
          {(d) => {
            const list = d.filter((e) => (group === 'all' || g.types.includes(e.type)) && (evidence === 'all' || e.evidence === evidence)).sort((a, b) => b.at - a.at);
            if (list.length === 0) return <EmptyState title="No matching events" />;
            return (
              <div className="relative overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">Audit events</caption>
                  <thead>
                    <tr className="text-left text-xs text-fg-faint">
                      <th className="py-1.5 pr-3 font-normal">When</th>
                      <th className="py-1.5 pr-3 font-normal">Event</th>
                      <th className="py-1.5 pr-3 font-normal">Evidence</th>
                      <th className="py-1.5 font-normal">Transaction</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((e) => (
                      <tr key={e.id} className="border-t border-line align-top">
                        <td className="whitespace-nowrap py-2.5 pr-3 text-xs text-fg-muted" title={fmtDate(e.at)}>
                          <Ago at={e.at} />
                        </td>
                        <td className="py-2.5 pr-3">
                          <p className="text-fg">{e.title}</p>
                          {e.detail && <p className="text-xs text-fg-muted">{e.detail}</p>}
                          <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-fg-faint">
                            <span className="num">{e.type}</span>
                            {e.proposalId !== undefined && (
                              <Link className="underline" href={`/proposals/${e.proposalId}`}>
                                proposal #{e.proposalId}
                              </Link>
                            )}
                            {e.marketId !== undefined && (
                              <Link className="underline" href={`/arena/${e.marketId}`}>
                                market #{e.marketId}
                              </Link>
                            )}
                            {e.missionId !== undefined && <span>mission #{e.missionId}</span>}
                          </p>
                        </td>
                        <td className="py-2.5 pr-3">
                          <EvidenceBadge evidence={e.evidence} />
                        </td>
                        <td className="py-2.5">{e.tx ? <TxLink tx={e.tx} /> : <span className="text-xs text-fg-faint">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }}
        </DataState>
      </Card>
    </div>
  );
}
