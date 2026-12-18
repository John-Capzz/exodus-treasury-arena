'use client';

import type { TransferView } from '@orbit/core/view-types';
import { useOrbit } from '@/lib/config';
import { useApi } from '@/lib/use-api';
import { OrbitalMap } from '@/components/orbital-map';
import { TransferCard } from '@/components/transfers';
import { Card, DataState, EmptyState, PageHeader } from '@/components/ui';

export function CrosschainView() {
  const { treasuryId } = useOrbit();
  const q = useApi<TransferView[]>(treasuryId ? `/api/transfers?treasury=${treasuryId}` : null, { interval: 6000 });
  const list = [...(q.data ?? [])].sort((a, b) => b.updatedAt - a.updatedAt);
  const completed = list.filter((t) => t.state === 'Completed' && t.verified).length;
  const inFlight = list.filter((t) => t.state !== 'Completed' && t.state !== 'Failed').length;
  const failed = list.filter((t) => t.state === 'Failed').length;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Cross-chain" title="Circle CCTP: Stellar → Base Sepolia">
        CCTP burns native USDC on Stellar and mints it on Base Sepolia after Circle attests the burn. It is a burn-and-mint rail, not a messaging bridge. Each state below is shown
        explicitly; “Completed” requires independent verification of the destination mint.
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.6fr]">
        <Card title="Orbital map" eyebrow="Live transfers">
          <OrbitalMap transfers={list} />
          {q.data && (
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
              <div>
                <dd className="num text-lg text-ok">{completed}</dd>
                <dt className="text-fg-faint">verified complete</dt>
              </div>
              <div>
                <dd className="num text-lg text-remote">{inFlight}</dd>
                <dt className="text-fg-faint">in flight</dt>
              </div>
              <div>
                <dd className="num text-lg text-danger">{failed}</dd>
                <dt className="text-fg-faint">failed</dt>
              </div>
            </dl>
          )}
        </Card>
        <Card title="How a transfer moves" eyebrow="Lifecycle">
          <ol className="space-y-1.5 text-sm text-fg-muted">
            <li>
              <strong className="text-fg">Created → Approved:</strong> the Guardian accepted the proposal (and the owner, above the threshold).
            </li>
            <li>
              <strong className="text-fg">Burning → Burned:</strong> the treasury contract calls CCTP <code className="num">deposit_for_burn</code> on Stellar (domain 27).
            </li>
            <li>
              <strong className="text-fg">Attestation pending → Attested:</strong> Circle’s Iris service signs the burn message.
            </li>
            <li>
              <strong className="text-fg">Minting → Completed:</strong> the relayer submits <code className="num">receiveMessage</code> on Base Sepolia (domain 6); the Auditor verifies the
              receipt and USDC transfer log.
            </li>
            <li>
              <strong className="text-warn">Awaiting gas</strong> means the relayer lacks Base Sepolia ETH; <strong className="text-danger">Failed</strong> is never retried by re-burning.
            </li>
          </ol>
          <p className="mt-3 text-[11px] text-fg-faint">CCTP burns whole 6-decimal units; any 7th-decimal dust stays in the treasury.</p>
        </Card>
      </div>

      <section aria-labelledby="tr-h" className="space-y-4">
        <h2 id="tr-h" className="text-lg font-semibold">
          Transfers
        </h2>
        {!treasuryId ? (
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
              <div className="space-y-4">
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
