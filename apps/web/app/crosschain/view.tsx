'use client';

import { useState, type ReactNode } from 'react';
import type { TransferState, TransferView } from '@exodus-arena/core/view-types';
import { useExodus } from '@/lib/config';
import { useApi } from '@/lib/use-api';
import { TransferCard } from '@/components/transfers';
import { Icon, StagePlanet } from '@/components/glyphs';
import { cx, DataState, Dot, EmptyState, PageHeader, Skeleton, Tabs } from '@/components/ui';

type Scope = 'treasury' | 'all';

const AT_STELLAR: TransferState[] = ['Created', 'Approved', 'Burning', 'Burned'];
const AT_CIRCLE: TransferState[] = ['AttestationPending', 'Attested', 'AwaitingGas'];

const STEPS: { k: string; d: ReactNode; tone?: string }[] = [
  { k: 'Created → Approved', d: 'The Guardian accepted the proposal (and the owner, above the threshold).' },
  {
    k: 'Burning → Burned',
    d: (
      <>
        The treasury contract calls CCTP <code className="mono text-navy">deposit_for_burn</code> on Stellar (domain 27).
      </>
    ),
  },
  { k: 'Attestation pending → Attested', d: 'Circle’s Iris service signs the burn message.' },
  {
    k: 'Minting → Completed',
    d: (
      <>
        The relayer submits <code className="mono text-navy">receiveMessage</code> on Base Sepolia (domain 6); the Auditor verifies the receipt and the USDC transfer log.
      </>
    ),
  },
  { k: 'Awaiting gas · Failed', d: 'Awaiting gas: the relayer lacks Base Sepolia ETH (attestations do not expire). Failed transfers are never retried by re-burning.', tone: 'text-warn' },
];

function HereNow({ n, loading }: { n: number; loading: boolean }) {
  if (loading) return <Skeleton className="mx-auto mt-3 h-6 w-20 rounded-full" />;
  return (
    <p className={cx('mx-auto mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold', n > 0 ? 'bg-sky-soft text-sky-ink' : 'bg-ink-750 text-fg-faint')}>
      {n > 0 && <Dot tone="base" live />}
      <span className="num">{n}</span> here now
    </p>
  );
}

function Node({ planet, name, sub, line, children }: { planet: ReactNode; name: string; sub: string; line: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-2 text-center">
      {planet}
      <p className="mt-4 font-display text-[1.125rem] font-medium text-navy">{name}</p>
      <p className="text-xs font-semibold text-fg-faint">{sub}</p>
      <p className="mt-1.5 max-w-[15rem] text-sm text-fg-muted">{line}</p>
      {children}
    </div>
  );
}

function Link2({ label, code }: { label: string; code: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-2 md:py-0 md:pt-6" aria-hidden>
      <svg viewBox="0 0 160 30" preserveAspectRatio="none" className="hidden h-7 w-full md:block">
        <path d="M4 22 C 50 2, 110 2, 156 22" fill="none" stroke="#1f4d3d" strokeOpacity="0.4" strokeWidth="2" strokeDasharray="4 6" className="animate-exodus" />
        <circle cx="156" cy="22" r="3.5" fill="#1f4d3d" fillOpacity="0.6" />
      </svg>
      <span className="h-8 w-0.5 bg-[repeating-linear-gradient(180deg,#9aa6f0_0_4px,transparent_4px_9px)] md:hidden" />
      <p className="mt-1 text-xs font-semibold text-fg-muted">{label}</p>
      <p className="mono text-[0.6875rem] text-fg-faint">{code}</p>
    </div>
  );
}

export function CrosschainView() {
  const { treasuryId } = useExodus();
  const [scope, setScope] = useState<Scope>('treasury');
  const path = scope === 'all' ? '/api/transfers' : treasuryId ? `/api/transfers?treasury=${treasuryId}` : null;
  const q = useApi<TransferView[]>(path, { interval: 6000 });
  const list = [...(q.data ?? [])].sort((a, b) => b.updatedAt - a.updatedAt);
  const completed = list.filter((t) => t.state === 'Completed' && t.verified).length;
  const inFlight = list.filter((t) => t.state !== 'Failed' && !(t.state === 'Completed' && t.verified)).length;
  const failed = list.filter((t) => t.state === 'Failed').length;
  const atStellar = list.filter((t) => AT_STELLAR.includes(t.state)).length;
  const atCircle = list.filter((t) => AT_CIRCLE.includes(t.state)).length;
  const atBase = list.filter((t) => t.state === 'Minting' || (t.state === 'Completed' && !t.verified)).length;
  const loading = !q.data && !q.error && !!path;

  return (
    <div className="space-y-14">
      <div>
        <PageHeader eyebrow="Cross-chain" accent="sky" title="Stellar to Base, verified">
          Circle CCTP burns native USDC on Stellar and mints it on Base Sepolia once Circle attests the burn. It is a burn-and-mint rail, not a messaging bridge. Every state is shown, and
          “Completed” means the mint was independently verified.
        </PageHeader>

        {/* The route */}
        <section className="card starfield animate-enter overflow-hidden p-5 sm:p-8" data-tour="cctp-flow" aria-labelledby="route-h">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="route-h" className="text-[1.5rem] font-medium tracking-[-0.02em]">
                The route every transfer takes
              </h2>
              <p className="text-sm text-fg-faint">Live counts from the indexer for the {scope === 'all' ? 'whole deployment' : 'selected treasury'}.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 items-start md:grid-cols-[1fr_0.8fr_1fr_0.8fr_1fr]">
            <Node planet={<StagePlanet id="cctp" size={76} ring />} name="Stellar" sub="Treasury contract · domain 27" line="The contract re-checks your policy, then burns USDC through CCTP.">
              <HereNow n={atStellar} loading={loading} />
            </Node>
            <Link2 label="burn" code="deposit_for_burn" />
            <Node
              planet={
                <span aria-hidden className="relative grid size-[76px] place-items-center rounded-full bg-paper text-navy shadow-[var(--shadow-lift)] ring-2 ring-line">
                  <Icon name="shield" size={34} />
                </span>
              }
              name="Circle CCTP"
              sub="Attestation service (Iris)"
              line="Circle signs the burn message. Attestations do not expire."
            >
              <HereNow n={atCircle} loading={loading} />
            </Node>
            <Link2 label="mint" code="receiveMessage" />
            <Node planet={<StagePlanet id="base" size={76} ring />} name="Base Sepolia" sub="USDC · domain 6" line="The relayer mints USDC; the Auditor verifies the receipt and the transfer log.">
              <HereNow n={atBase} loading={loading} />
            </Node>
          </div>

          <dl className="mt-9 grid grid-cols-3 gap-3">
            {(
              [
                ['Verified complete', completed, 'text-ok', 'bg-mint-soft/70'],
                ['In flight', inFlight, 'text-sky-ink', 'bg-sky-soft/70'],
                ['Failed', failed, 'text-danger', 'bg-danger-dim/60'],
              ] as const
            ).map(([k, v, c, bg]) => (
              <div key={k} className={cx('rounded-lg px-3 py-4 text-center sm:px-5', bg)}>
                <dd className={cx('figure text-[2rem]', c)}>{q.data ? v : '–'}</dd>
                <dt className="mt-1 text-xs font-semibold text-fg-muted">{k}</dt>
              </div>
            ))}
          </dl>

          <div className="mt-6 rounded-lg bg-paper/90 p-4 ring-1 ring-line sm:p-5">
            <h3 className="mb-3 text-sm font-medium text-fg-muted">How a transfer moves</h3>
            <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {STEPS.map((s, i) => (
                <li key={s.k} className="flex gap-2.5">
                  <span aria-hidden className={cx('figure grid size-6 shrink-0 place-items-center rounded-full text-xs', s.tone ? 'bg-warn-dim text-warn' : 'bg-cobalt-soft text-cobalt')}>
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className={cx('text-sm font-semibold', s.tone ?? 'text-navy')}>{s.k}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-fg-muted">{s.d}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-4 text-xs text-fg-faint">
              CCTP burns whole 6-decimal units; any 7th-decimal dust stays in the treasury. Only CCTP is integrated — LayerZero and Axelar are planned, not built.
            </p>
          </div>
        </section>
      </div>

      <section aria-labelledby="tr-h" className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="tr-h" className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em]">
              Transfers
            </h2>
            <p className="mt-1 text-sm text-fg-faint">Newest first, each with its full lifecycle and explorer evidence.</p>
          </div>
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
            empty={(d) => (d.length === 0 ? <EmptyState title="No CCTP transfers yet">Approved CCTP proposals appear here once they are executed and the burn is indexed.</EmptyState> : null)}
          >
            {() => (
              <div className="space-y-5" role="tabpanel">
                {list.map((t, i) => (
                  <div key={t.id} className="animate-enter" style={{ animationDelay: `${Math.min(i, 5) * 60}ms` }}>
                    <TransferCard t={t} />
                  </div>
                ))}
              </div>
            )}
          </DataState>
        )}
      </section>
    </div>
  );
}
