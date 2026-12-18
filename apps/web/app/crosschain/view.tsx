'use client';

import { useState } from 'react';
import type { TransferView } from '@orbit/core/view-types';
import { useOrbit } from '@/lib/config';
import { useApi } from '@/lib/use-api';
import { OrbitFlow } from '@/components/orbital-map';
import { TransferCard } from '@/components/transfers';
import { Card, DataState, EmptyState, PageHeader, Tabs } from '@/components/ui';

type Scope = 'treasury' | 'all';

const STEPS: { k: string; d: React.ReactNode; tone?: string }[] = [
  { k: 'Created → Approved', d: 'The Guardian accepted the proposal (and the owner, above the threshold).' },
  {
    k: 'Burning → Burned',
    d: (
      <>
        The treasury contract calls CCTP <code className="num text-fg">deposit_for_burn</code> on Stellar (domain 27).
      </>
    ),
  },
  { k: 'Attestation pending → Attested', d: 'Circle’s Iris service signs the burn message.' },
  {
    k: 'Minting → Completed',
    d: (
      <>
        The relayer submits <code className="num text-fg">receiveMessage</code> on Base Sepolia (domain 6); the Auditor verifies the receipt and the USDC transfer log.
      </>
    ),
  },
  { k: 'Awaiting gas · Failed', d: 'Awaiting gas: the relayer lacks Base Sepolia ETH (attestations do not expire). Failed transfers are never retried by re-burning.', tone: 'text-warn' },
];

export function CrosschainView() {
  const { treasuryId } = useOrbit();
  const [scope, setScope] = useState<Scope>('treasury');
  const path = scope === 'all' ? '/api/transfers' : treasuryId ? `/api/transfers?treasury=${treasuryId}` : null;
  const q = useApi<TransferView[]>(path, { interval: 6000 });
  const list = [...(q.data ?? [])].sort((a, b) => b.updatedAt - a.updatedAt);
  const completed = list.filter((t) => t.state === 'Completed' && t.verified).length;
  const inFlight = list.filter((t) => t.state !== 'Failed' && !(t.state === 'Completed' && t.verified)).length;
  const failed = list.filter((t) => t.state === 'Failed').length;

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Cross-chain" title="Circle CCTP: Stellar → Base Sepolia">
        CCTP burns native USDC on Stellar and mints it on Base Sepolia after Circle attests the burn. It is a burn-and-mint rail, not a messaging bridge. Every state is shown explicitly;
        “Completed” requires independent verification of the destination mint.
      </PageHeader>

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <Card title="Transfer orbit" eyebrow="Live transfers" tour="cctp-flow">
          <OrbitFlow key={scope} transfers={list} loading={!q.data && !q.error} error={!q.data ? q.error : undefined} />
          {q.data && (
            <dl className="mt-5 grid grid-cols-3 gap-2 text-center">
              {(
                [
                  ['verified complete', completed, 'text-ok'],
                  ['in flight', inFlight, 'text-remote'],
                  ['failed', failed, 'text-danger'],
                ] as const
              ).map(([k, v, c]) => (
                <div key={k} className="inset px-2 py-3">
                  <dd className={`num text-2xl ${c}`}>{v}</dd>
                  <dt className="mt-0.5 text-xs text-fg-faint">{k}</dt>
                </div>
              ))}
            </dl>
          )}
        </Card>
        <Card title="How a transfer moves" eyebrow="Lifecycle">
          <ol className="relative space-y-4 border-l border-line pl-5">
            {STEPS.map((s, i) => (
              <li key={s.k} className="relative">
                <span aria-hidden className="absolute top-1.5 -left-[25px] size-2.5 rounded-full border border-remote bg-ink-850" />
                <p className={`text-sm font-medium ${s.tone ?? 'text-fg'}`}>
                  <span className="num mr-2 text-fg-faint">{String(i + 1).padStart(2, '0')}</span>
                  {s.k}
                </p>
                <p className="mt-0.5 text-sm text-fg-muted">{s.d}</p>
              </li>
            ))}
          </ol>
          <p className="mt-5 text-xs text-fg-faint">CCTP burns whole 6-decimal units; any 7th-decimal dust stays in the treasury. Only CCTP is integrated — LayerZero and Axelar are planned, not built.</p>
        </Card>
      </div>

      <section aria-labelledby="tr-h" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="tr-h" className="text-xl font-semibold">
            Transfers
          </h2>
          <Tabs
            label="Transfer scope"
            value={scope}
            onChange={setScope}
            tabs={[
              { id: 'treasury', label: 'Selected treasury' },
              { id: 'all', label: 'All (incl. Phase-1 probe)' },
            ]}
          />
        </div>
        {!path ? (
          <EmptyState title="No treasury selected" />
        ) : (
          <DataState
            data={q.data}
            error={q.error}
            loading={q.loading}
            onRetry={q.refresh}
            what="transfers"
            rows={3}
            empty={(d) => (d.length === 0 ? <EmptyState title="No CCTP transfers yet">Approved CCTP proposals appear here once the Executor submits the burn.</EmptyState> : null)}
          >
            {() => (
              <div className="space-y-4" role="tabpanel">
                {list.map((t) => (
                  <TransferCard key={t.id} t={t} />
                ))}
              </div>
            )}
          </DataState>
        )}
      </section>
    </div>
  );
}
