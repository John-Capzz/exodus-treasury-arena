'use client';

import Link from 'next/link';
import type { OverviewView } from '@orbit/core/view-types';
import { useOrbit } from '@/lib/config';
import { useApi } from '@/lib/use-api';
import { fmtNum, shortAddr } from '@/lib/format';
import { AgentMonogram } from '@/components/agents';
import { MissionCard, SignalsList } from '@/components/feed';
import { OrbitalMap } from '@/components/orbital-map';
import { ProposalRow } from '@/components/proposals';
import { RankBadge } from '@/components/status';
import { TransferRow } from '@/components/transfers';
import { TreasuryStats } from '@/components/treasury-summary';
import { ButtonLink, Card, Chip, DataState, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui';

export function CommandView() {
  const { treasuryId, treasury, configLoading } = useOrbit();
  const ov = useApi<OverviewView>(treasuryId ? `/api/overview?treasury=${treasuryId}` : null, { interval: 8000 });
  const o = ov.data;
  const owner = o?.treasury?.owner ?? treasury?.owner;

  return (
    <div>
      <PageHeader eyebrow="Command Centre" title={o?.treasury?.name ?? treasury?.name ?? 'Treasury command'} actions={<ButtonLink href="/proposals" variant="ghost" size="sm">All proposals</ButtonLink>}>
        Live treasury state, the Guardian’s decisions and every transfer in flight. Refreshes every few seconds.
      </PageHeader>

      {!treasuryId && !configLoading && <EmptyState title="No treasury selected">Load the network configuration (API) or create a treasury on the Treasury page.</EmptyState>}
      {ov.error && !o && <ErrorState error={ov.error} onRetry={ov.refresh} what="the overview" />}
      {ov.loading && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      )}

      {o && (
        <div className="space-y-6">
          {ov.error && <p className="text-xs text-warn">Refresh failed, showing last data: {ov.error}</p>}
          <NetworkStrip o={o} />
          {o.treasury ? <TreasuryStats t={o.treasury} /> : <EmptyState title="Treasury state unavailable">The API returned no treasury for this id.</EmptyState>}

          {o.alerts.length > 0 && (
            <section aria-label="Risk alerts" className="space-y-2">
              {o.alerts.map((a, i) => (
                <p
                  key={i}
                  role={a.level === 'danger' ? 'alert' : 'status'}
                  className={`rounded-lg border px-3 py-2 text-sm ${a.level === 'danger' ? 'border-danger/40 bg-danger-dim/40 text-danger' : a.level === 'warn' ? 'border-warn/40 bg-warn-dim/30 text-warn' : 'border-line bg-ink-850 text-fg-muted'}`}
                >
                  <span className="mr-2 text-[10px] font-semibold uppercase tracking-wider">{a.level}</span>
                  {a.text}
                </p>
              ))}
            </section>
          )}

          <div className="grid gap-6 xl:grid-cols-[1.35fr_1fr]">
            <div className="space-y-6">
              <Card title="Pending approvals" eyebrow="Human in the loop" actions={<Chip tone={o.pending.length ? 'warn' : 'muted'}>{o.pending.length}</Chip>}>
                {o.pending.length === 0 ? (
                  <EmptyState title="Nothing awaiting approval">Proposals above the approval threshold appear here for the owner to approve or reject.</EmptyState>
                ) : (
                  <ul className="divide-y divide-line">
                    {o.pending.map((p) => (
                      <ProposalRow key={p.id} p={p} owner={owner} />
                    ))}
                  </ul>
                )}
              </Card>

              <Card title="Recent proposals" eyebrow="Guardian decisions" actions={<Link href="/proposals" className="text-xs text-silver underline">View all</Link>}>
                {o.recentProposals.length === 0 ? (
                  <EmptyState title="No proposals yet">Run a strategy cycle on the Agents page to create the first proposal.</EmptyState>
                ) : (
                  <ul className="divide-y divide-line">
                    {o.recentProposals.slice(0, 6).map((p) => (
                      <ProposalRow key={p.id} p={p} owner={owner} />
                    ))}
                  </ul>
                )}
              </Card>

              <Card title="Agents" eyebrow="Pipeline status" actions={<Link href="/agents" className="text-xs text-silver underline">Agent Centre</Link>}>
                {o.agents.length === 0 ? (
                  <EmptyState title="No agents registered" />
                ) : (
                  <ul className="grid gap-3 sm:grid-cols-2">
                    {o.agents.map((a) => (
                      <li key={a.id} className="flex items-start gap-3 rounded-lg border border-line bg-ink-900 p-3">
                        <AgentMonogram name={a.name} style={a.style} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-fg">{a.name}</p>
                            <RankBadge rank={a.rank} />
                          </div>
                          <p className="text-xs text-fg-muted">
                            Rep <span className="num text-gold">{a.reputation.toFixed(0)}</span> · compliance{' '}
                            <span className="num">{(a.components.compliance * 100).toFixed(0)}%</span> · {a.active ? 'active' : 'inactive'}
                          </p>
                          <p className="mt-1 line-clamp-2 text-[11px] text-fg-faint">{a.lastDecision ? `${a.lastDecision.strategy}: ${a.lastDecision.summary}` : 'No decision yet.'}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <div className="space-y-6">
              <Card title="Orbital map" eyebrow="Chains & transfers">
                <OrbitalMap transfers={o.transfers} />
              </Card>

              <Card title="Transfers" eyebrow="CCTP lifecycle" actions={<Link href="/crosschain" className="text-xs text-silver underline">Details</Link>}>
                {o.transfers.length === 0 ? (
                  <EmptyState title="No cross-chain transfers yet">Approved CCTP proposals appear here once executed.</EmptyState>
                ) : (
                  <ul className="divide-y divide-line">
                    {o.transfers.slice(0, 5).map((t) => (
                      <TransferRow key={t.id} t={t} />
                    ))}
                  </ul>
                )}
              </Card>

              <Card title="Active missions" eyebrow="Arena" actions={<Link href="/arena" className="text-xs text-silver underline">Arena</Link>}>
                {o.missions.filter((m) => m.status === 'Active').length === 0 ? (
                  <EmptyState title="No active missions" />
                ) : (
                  <div className="space-y-3">
                    {o.missions
                      .filter((m) => m.status === 'Active')
                      .slice(0, 3)
                      .map((m) => (
                        <MissionCard key={m.id} m={m} />
                      ))}
                  </div>
                )}
              </Card>

              <Card title="Signals" eyebrow="Signal engine">
                <DataState data={o.signals} loading={false} empty={(s) => (s.length === 0 ? <EmptyState title="No signals yet" /> : null)}>
                  {(s) => <SignalsList signals={s.slice(0, 8)} />}
                </DataState>
              </Card>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function NetworkStrip({ o }: { o: OverviewView }) {
  const n = o.network;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-fg-muted" role="status" aria-label="Network health">
      <span className="flex items-center gap-1.5">
        <span aria-hidden className={`size-1.5 rounded-full ${n.rpcOk ? 'bg-ok' : 'bg-danger'}`} />
        Stellar RPC {n.rpcOk ? 'healthy' : 'unreachable'}
        {n.latestLedger > 0 && <span className="num text-fg-faint">· ledger {fmtNum(n.latestLedger)}</span>}
      </span>
      <span className="flex items-center gap-1.5">
        <span aria-hidden className={`size-1.5 rounded-full ${n.baseSepoliaOk ? 'bg-ok' : 'bg-danger'}`} />
        Base Sepolia {n.baseSepoliaOk ? 'reachable' : 'unreachable'}
      </span>
      {o.relayer?.address && (
        <span className="flex items-center gap-1.5">
          <span aria-hidden className={`size-1.5 rounded-full ${o.relayer.canMint ? 'bg-ok' : 'bg-warn'}`} />
          Relayer <span className="num">{shortAddr(o.relayer.address)}</span> {o.relayer.canMint ? 'has gas to mint' : 'needs Base Sepolia ETH to mint'}
        </span>
      )}
    </div>
  );
}
