'use client';

import type { AgentView } from '@orbit/core/view-types';
import { useApi } from '@/lib/use-api';
import { useOrbit } from '@/lib/config';
import { AgentCard, CycleRunner } from '@/components/agents';
import { DataState, EmptyState, PageHeader } from '@/components/ui';

const ROLES = [
  { n: 'Scout', where: 'off-chain', d: 'Reads arena consensus, confidence, disagreement and live Reflector + RedStone prices; builds a signal with freshness and reliability.' },
  { n: 'Strategist', where: 'off-chain', d: 'Chooses HOLD, REBALANCE_OUT or LOCAL_PAY from the signal and its persona, and writes an explanation whose sha256 goes on-chain.' },
  { n: 'Guardian', where: 'on-chain', d: 'The treasury contract. Checks pause, asset, caps, daily limit, chain, recipient, fee and balance. Violations are recorded as Rejected.' },
  { n: 'Executor', where: 'on-chain call', d: 'Executes approved proposals. The contract re-checks the current policy, marks Executed, then transfers or burns via CCTP.' },
  { n: 'Auditor', where: 'off-chain verify', d: 'Tracks the Circle attestation and independently verifies the Base Sepolia mint before anything is called Completed.' },
];

export function AgentsView() {
  const agents = useApi<AgentView[]>('/api/agents', { interval: 15000 });
  const { treasury } = useOrbit();
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Agent Centre" title="One pipeline, five roles">
        Agents are deterministic programs, not LLMs. They can only propose: the on-chain Guardian decides, and the human owner approves anything above the threshold.
      </PageHeader>

      <section aria-labelledby="pipeline-h" data-tour="agents-pipeline">
        <h2 id="pipeline-h" className="sr-only">
          Pipeline
        </h2>
        <ol className="grid gap-3 md:grid-cols-5">
          {ROLES.map((r, i) => (
            <li key={r.n} className={`card relative p-5 ${r.where === 'on-chain' ? 'border-ok/25' : ''}`}>
              <div className="flex items-center justify-between">
                <span className="num text-xs text-champagne">0{i + 1}</span>
                <span className={`text-xs font-medium tracking-wider uppercase ${r.where === 'on-chain' ? 'text-ok' : 'text-fg-faint'}`}>{r.where}</span>
              </div>
              <p className="mt-2 font-display text-lg font-semibold">{r.n}</p>
              <p className="mt-1.5 text-sm text-fg-muted">{r.d}</p>
              {i < ROLES.length - 1 && (
                <span aria-hidden className="absolute top-1/2 -right-3 z-10 hidden -translate-y-1/2 text-fg-faint md:block">
                  ›
                </span>
              )}
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="agents-h">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <h2 id="agents-h" className="text-lg font-semibold">
            Agent identities
          </h2>
          {treasury && <p className="text-xs text-fg-faint">Cycles propose to: {treasury.name}</p>}
        </div>
        <DataState
          data={agents.data}
          error={agents.error}
          loading={agents.loading}
          onRetry={agents.refresh}
          what="agents"
          rows={4}
          empty={(d) => (d.length === 0 ? <EmptyState title="No agents registered" /> : null)}
        >
          {(d) => (
            <div className="grid gap-4 lg:grid-cols-2">
              {d.map((a) => (
                <AgentCard key={a.id} a={a}>
                  <CycleRunner agent={a} />
                </AgentCard>
              ))}
            </div>
          )}
        </DataState>
      </section>
    </div>
  );
}
