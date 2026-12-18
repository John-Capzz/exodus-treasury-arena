'use client';

import Link from 'next/link';
import type { OverviewView, ProposalView, TransferView } from '@orbit/core/view-types';
import { useOrbit } from '@/lib/config';
import { useApi, useNow } from '@/lib/use-api';
import { fmtEth, fmtNum, fmtUsdc, relTime, shortAddr } from '@/lib/format';
import { AgentMonogram } from '@/components/agents';
import { SignalsList } from '@/components/feed';
import { flowProposals } from '@/components/orbit-hero';
import { OrbitFlow } from '@/components/orbital-map';
import { KindChip, ProposalRow } from '@/components/proposals';
import { MarketStatusChip, ProposalStatusChip, TransferStateChip } from '@/components/status';
import { TransferRow } from '@/components/transfers';
import { TreasuryStats } from '@/components/treasury-summary';
import { Ago, Countdown } from '@/components/time';
import { ButtonLink, Callout, Card, Chip, cx, Dot, EmptyState, ErrorState, ExtLink, PageHeader, SectionLink, Skeleton, type Tone } from '@/components/ui';

export function CommandView() {
  const { treasuryId, treasury, configLoading, configError } = useOrbit();
  const ov = useApi<OverviewView>(treasuryId ? `/api/overview?treasury=${treasuryId}` : null, { interval: 8000 });
  const o = ov.data;
  const owner = o?.treasury?.owner ?? treasury?.owner;
  const pending = o?.pending ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Command Centre"
        title={o?.treasury?.name ?? treasury?.name ?? 'Treasury command'}
        actions={
          <>
            <ButtonLink href="/agents" variant="ghost" size="sm">
              Run agent cycle
            </ButtonLink>
            {pending.length > 0 ? (
              <ButtonLink href="#approvals" variant="gold" size="sm">
                Review {pending.length} approval{pending.length > 1 ? 's' : ''}
              </ButtonLink>
            ) : (
              <ButtonLink href="/proposals" variant="secondary" size="sm">
                All proposals
              </ButtonLink>
            )}
          </>
        }
      >
        Live treasury state, the Guardian’s decisions and every transfer in flight — read from Stellar testnet and Base Sepolia, refreshed every few seconds.
      </PageHeader>

      {!treasuryId && !configLoading && (
        <EmptyState title="No treasury selected" action={<ButtonLink href="/treasury" variant="gold">Create or add a treasury</ButtonLink>}>
          {configError ? 'The network configuration could not be loaded.' : 'Create a treasury or add an existing contract id on the Treasury page.'}
        </EmptyState>
      )}
      {ov.error && !o && <ErrorState error={ov.error} onRetry={ov.refresh} what="the overview" />}
      {(ov.loading || (configLoading && !o)) && <DashboardSkeleton />}

      {o && (
        <div className="space-y-6">
          {ov.error && <p className="text-xs text-warn">Refresh failed, showing last data: {ov.error}</p>}

          {o.alerts.length > 0 && (
            <section aria-label="Risk alerts" className="space-y-2">
              {o.alerts.map((a, i) => (
                <Callout key={i} tone={a.level === 'danger' ? 'danger' : a.level === 'warn' ? 'warn' : 'neutral'} role={a.level === 'danger' ? 'alert' : 'status'}>
                  {a.text}
                </Callout>
              ))}
            </section>
          )}

          <div className="grid items-start gap-6 xl:grid-cols-[1.55fr_1fr]">
            {o.treasury ? <TreasuryStats t={o.treasury} /> : <EmptyState title="Treasury state unavailable">The API returned no treasury for this id.</EmptyState>}
            <PendingPanel pending={pending} owner={owner} />
          </div>

          <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
            <Card title="Treasury flow" eyebrow="Live pipeline" actions={<SectionLink href="/crosschain">Cross-chain</SectionLink>} tour="orbit">
              <OrbitFlow
                proposals={flowProposals(o)}
                transfers={o.transfers}
                pendingCount={o.pending.length}
                centerSub={o.treasury ? `${fmtUsdc(o.treasury.balance)} USDC` : undefined}
              />
            </Card>
            <SystemHealth o={o} />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <AgentActivity o={o} />
            <MissionsMarkets o={o} />
            <Card title="Cross-chain transfers" eyebrow="Circle CCTP" actions={<SectionLink href="/crosschain">Details</SectionLink>}>
              {o.transfers.length === 0 ? (
                <EmptyState compact title="No CCTP transfers yet">
                  Executed CCTP proposals appear here with every lifecycle state.
                </EmptyState>
              ) : (
                <ul className="-my-2.5 divide-y divide-line">
                  {[...o.transfers]
                    .sort((a, b) => b.updatedAt - a.updatedAt)
                    .slice(0, 5)
                    .map((t) => (
                      <TransferRow key={t.id} t={t} />
                    ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
            <RecentTransactions proposals={o.recentProposals} transfers={o.transfers} />
            <Card title="Signals" eyebrow="Signal engine" actions={<SectionLink href="/arena">Arena</SectionLink>}>
              {o.signals.length === 0 ? <EmptyState compact title="No signals yet" /> : <SignalsList signals={o.signals.slice(0, 6)} />}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading the command centre">
      <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
        <Skeleton className="h-96" />
        <Skeleton className="h-96" />
      </div>
      <span className="sr-only">Loading live data from testnet…</span>
    </div>
  );
}

function PendingPanel({ pending, owner }: { pending: ProposalView[]; owner: string | undefined }) {
  return (
    <section id="approvals" className={cx('card flex scroll-mt-24 flex-col p-5 sm:p-6', pending.length > 0 && 'border-warn/30')} data-tour="approvals" aria-labelledby="approvals-h">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow mb-1">Human in the loop</p>
          <h2 id="approvals-h" className="text-[1.0625rem] font-semibold text-fg">
            Pending approvals
          </h2>
        </div>
        <span className={cx('num grid h-9 min-w-9 place-items-center rounded-full border px-2 text-base', pending.length ? 'border-warn/40 bg-warn-dim text-warn' : 'border-line text-fg-faint')}>
          {pending.length}
        </span>
      </div>
      {pending.length === 0 ? (
        <EmptyState compact title="Nothing awaiting your approval">
          Proposals above the approval threshold wait here for the owner. Smaller compliant ones auto-approve; violations are rejected on-chain.
        </EmptyState>
      ) : (
        <>
          <p className="mb-1 text-sm text-fg-muted">These passed every Guardian rule but exceed the approval threshold. Approve or reject with the owner wallet.</p>
          <ul className="-mb-2 divide-y divide-line">
            {pending.slice(0, 3).map((p) => (
              <ProposalRow key={p.id} p={p} owner={owner} dense />
            ))}
          </ul>
          {pending.length > 3 && (
            <div className="mt-3">
              <SectionLink href="/proposals">{pending.length - 3} more awaiting</SectionLink>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function HealthRow({ tone, label, value, detail, live }: { tone: Tone; label: string; value: React.ReactNode; detail?: React.ReactNode; live?: boolean }) {
  return (
    <li className="flex items-start justify-between gap-3 py-3">
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-1.5">
          <Dot tone={tone} live={live} />
        </span>
        <div className="min-w-0">
          <p className="text-sm text-fg">{label}</p>
          {detail && <p className="mt-0.5 truncate text-xs text-fg-faint">{detail}</p>}
        </div>
      </div>
      <div className="shrink-0 text-right text-sm">{value}</div>
    </li>
  );
}

function SystemHealth({ o }: { o: OverviewView }) {
  const now = useNow(5000);
  const n = o.network;
  const sys = o.system;
  const indexAge = sys?.lastIndexAt && now ? now - sys.lastIndexAt : null;
  const workerAge = sys?.workerSeenAt && now ? now - sys.workerSeenAt : null;
  return (
    <Card title="System health" eyebrow="Infrastructure" tour="health">
      <ul className="-my-3 divide-y divide-line">
        <HealthRow
          tone={n.rpcOk ? 'ok' : 'danger'}
          label="Stellar RPC"
          detail={n.latestLedger > 0 ? `Latest ledger ${fmtNum(n.latestLedger)}` : undefined}
          value={n.rpcOk ? <span className="text-ok">Healthy</span> : <span className="text-danger">Unreachable</span>}
        />
        <HealthRow
          tone={n.baseSepoliaOk ? 'ok' : 'danger'}
          label="Base Sepolia RPC"
          detail="CCTP destination · domain 6"
          value={n.baseSepoliaOk ? <span className="text-ok">Reachable</span> : <span className="text-danger">Unreachable</span>}
        />
        <HealthRow
          tone={o.relayer?.canMint ? 'ok' : 'warn'}
          label="Relayer gas"
          detail={o.relayer?.address ? <span className="num">{shortAddr(o.relayer.address)}</span> : 'not configured'}
          value={
            o.relayer?.address ? (
              <span className={o.relayer.canMint ? 'text-fg' : 'text-warn'}>
                <span className="num">{fmtEth(o.relayer.ethBalanceWei)}</span> ETH
                <span className="block text-xs text-fg-faint">{o.relayer.canMint ? 'can mint' : 'needs faucet ETH'}</span>
              </span>
            ) : (
              <span className="text-fg-faint">—</span>
            )
          }
        />
        <HealthRow
          tone={!sys ? 'muted' : indexAge === null ? 'warn' : indexAge > 180 ? 'warn' : 'ok'}
          label="Indexer freshness"
          detail={sys ? 'Read model synced from Stellar events' : 'Not reported by this API version'}
          value={
            !sys ? (
              <span className="text-fg-faint">—</span>
            ) : sys.lastIndexAt ? (
              <span className={indexAge !== null && indexAge > 180 ? 'text-warn' : 'text-fg'}>{relTime(sys.lastIndexAt, now)}</span>
            ) : (
              <span className="text-warn">never</span>
            )
          }
        />
        <HealthRow
          tone={!sys ? 'muted' : sys.agentLoop === 'active' ? 'ok' : 'neutral'}
          live={sys?.agentLoop === 'active'}
          label="Agent loop"
          detail={
            !sys
              ? 'Not reported by this API version'
              : sys.workerSeenAt
                ? `Worker seen ${relTime(sys.workerSeenAt, now)}${workerAge !== null && workerAge > 300 ? ' (stale)' : ''}`
                : 'Worker not seen yet'
          }
          value={
            !sys ? (
              <span className="text-fg-faint">—</span>
            ) : sys.agentLoop === 'active' ? (
              <span className="text-ok">
                Active<span className="block text-xs text-fg-faint">every {sys.agentMinutes} min</span>
              </span>
            ) : (
              <span className="text-silver">
                Paused<span className="block text-xs text-fg-faint">manual cycles only</span>
              </span>
            )
          }
        />
      </ul>
    </Card>
  );
}

function AgentActivity({ o }: { o: OverviewView }) {
  return (
    <Card title="Agent activity" eyebrow="Last decisions" actions={<SectionLink href="/agents">Agents</SectionLink>}>
      {o.agents.length === 0 ? (
        <EmptyState compact title="No agents registered" />
      ) : (
        <ul className="-my-3 divide-y divide-line">
          {o.agents.map((a) => (
            <li key={a.id} className="flex items-start gap-3 py-3">
              <AgentMonogram name={a.name} style={a.style} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-fg">{a.name}</span>
                  <span className="text-xs text-fg-faint">{a.style}</span>
                  <span className="num ml-auto text-sm text-gold" title="Reputation 0–1000">
                    {a.reputation.toFixed(0)}
                  </span>
                </p>
                {a.lastDecision ? (
                  <>
                    <p className="mt-1 line-clamp-2 text-sm text-fg-muted">
                      <Chip tone={a.lastDecision.strategy === 'HOLD' ? 'neutral' : 'gold'} className="mr-1.5">
                        {a.lastDecision.strategy}
                      </Chip>
                      {a.lastDecision.summary}
                    </p>
                    <p className="mt-1 text-xs text-fg-faint">
                      <Ago at={a.lastDecision.at} />
                      {a.lastDecision.proposalId !== undefined && (
                        <>
                          {' · '}
                          <Link className="link" href={`/proposals/${a.lastDecision.proposalId}`}>
                            proposal #{a.lastDecision.proposalId}
                          </Link>
                        </>
                      )}
                    </p>
                  </>
                ) : (
                  <p className="mt-1 text-sm text-fg-faint">No decision recorded yet.</p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function MissionsMarkets({ o }: { o: OverviewView }) {
  const missions = o.missions.filter((m) => m.status === 'Active');
  const open = o.markets.filter((m) => m.status === 'Open');
  const awaiting = o.markets.filter((m) => m.status === 'Closed').length;
  return (
    <Card title="Missions & markets" eyebrow="Arena" actions={<SectionLink href="/arena">Arena</SectionLink>}>
      <dl className="mb-4 grid grid-cols-3 gap-2 text-center">
        {(
          [
            ['Active missions', missions.length],
            ['Open markets', open.length],
            ['Awaiting oracles', awaiting],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="inset px-2 py-2.5">
            <dd className="num text-xl text-fg">{v}</dd>
            <dt className="mt-0.5 text-xs text-fg-faint">{k}</dt>
          </div>
        ))}
      </dl>
      {missions.length === 0 && open.length === 0 ? (
        <EmptyState compact title="No active missions or open markets" />
      ) : (
        <ul className="-my-2.5 divide-y divide-line">
          {missions.slice(0, 2).map((m) => (
            <li key={`m${m.id}`} className="py-2.5">
              <p className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate font-medium text-fg">{m.title}</span>
                <span className="shrink-0 text-xs text-gold">{m.rewardXp} XP</span>
              </p>
              <p className="mt-0.5 text-xs text-fg-faint">
                Mission #{m.id} · {m.marketIds.length} markets · ends in <Countdown to={m.end} past="ending" />
              </p>
            </li>
          ))}
          {open.slice(0, 3).map((m) => (
            <li key={`k${m.id}`} className="py-2.5">
              <Link href={`/arena/${m.id}`} className="group block">
                <p className="line-clamp-1 text-sm text-fg transition-colors group-hover:text-champagne">{m.question}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-fg-faint">
                  <MarketStatusChip status={m.status} />
                  <span>
                    {m.stats.participants} forecasters · consensus {m.stats.participants ? m.stats.consensus : '—'}
                  </span>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function RecentTransactions({ proposals, transfers }: { proposals: ProposalView[]; transfers: TransferView[] }) {
  const byProposal = new Map(transfers.map((t) => [`${t.treasuryId}-${t.proposalId}`, t]));
  const rows = [...proposals].sort((a, b) => b.createdAt - a.createdAt || b.id - a.id).slice(0, 8);
  return (
    <Card title="Recent treasury transactions" eyebrow="Proposals, verdicts & evidence" actions={<SectionLink href="/activity">Audit log</SectionLink>}>
      {rows.length === 0 ? (
        <EmptyState compact title="No proposals yet" action={<ButtonLink href="/agents" variant="ghost" size="sm">Run a strategy cycle</ButtonLink>}>
          Agents create proposals from Arena signals.
        </EmptyState>
      ) : (
        <div className="relative -mx-5 overflow-x-auto sm:-mx-6">
          <table className="w-full min-w-[40rem] text-sm">
            <caption className="sr-only">Recent treasury proposals with their Guardian verdict and transactions</caption>
            <thead>
              <tr className="border-b border-line text-left text-xs text-fg-faint">
                <th className="py-2 pr-3 pl-5 font-medium sm:pl-6">Proposal</th>
                <th className="py-2 pr-3 font-medium">Amount</th>
                <th className="py-2 pr-3 font-medium">Verdict</th>
                <th className="py-2 pr-3 font-medium">Transfer</th>
                <th className="py-2 pr-5 text-right font-medium sm:pr-6">Evidence</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const t = p.transfer ?? byProposal.get(`${p.treasuryId}-${p.id}`);
                return (
                  <tr key={`${p.treasuryId}-${p.id}`} className="border-b border-line/70 transition-colors last:border-0 hover:bg-ink-800/60">
                    <td className="py-3 pr-3 pl-5 sm:pl-6">
                      <Link href={`/proposals/${p.id}`} className="font-medium text-fg hover:text-champagne">
                        #{p.id}
                      </Link>
                      <span className="ml-2 text-xs text-fg-faint">
                        {p.agentName} · <Ago at={p.createdAt} />
                      </span>
                      <div className="mt-1">
                        <KindChip p={p} />
                      </div>
                    </td>
                    <td className="num py-3 pr-3 text-fg">{fmtUsdc(p.amount)}</td>
                    <td className="py-3 pr-3">
                      <ProposalStatusChip status={p.status} reject={p.reject} />
                      {p.status === 'Rejected' && p.reject !== 'Owner' && <p className="mt-1 text-xs text-danger">{p.reject}</p>}
                    </td>
                    <td className="py-3 pr-3">{t ? <TransferStateChip t={t} /> : <span className="text-xs text-fg-faint">—</span>}</td>
                    <td className="py-3 pr-5 text-right sm:pr-6">
                      {p.txs.length === 0 ? (
                        <span className="text-xs text-fg-faint">not indexed</span>
                      ) : (
                        <span className="inline-flex flex-col items-end gap-0.5">
                          {p.txs.slice(0, 2).map((x) => (
                            <ExtLink key={x.hash} href={x.url} className="num text-xs">
                              {x.label ?? (x.chain === 'stellar' ? 'Stellar' : 'Base')} ↗
                            </ExtLink>
                          ))}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
