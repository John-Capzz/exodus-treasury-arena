'use client';

import Link from 'next/link';
import { use } from 'react';
import type { AuditEvent, MarketView, OracleReading } from '@orbit/core/view-types';
import { useApi } from '@/lib/use-api';
import { useWallet } from '@/lib/wallet';
import { fmtDate, fmtNum, fmtUsd, links, shortAddr } from '@/lib/format';
import { ClaimButton, MarketBars, PlayerPanel, PredictForm, SignalStrip } from '@/components/markets';
import { AuditTimeline } from '@/components/feed';
import { MARKET_STATUS_TEXT, MarketStatusChip } from '@/components/status';
import { Card, Chip, DataState, EmptyState, ErrorState, ExtLink, KV, PageHeader, SkeletonRows, TxLink } from '@/components/ui';
import { Ago, Countdown } from '@/components/time';

export function MarketDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { address } = useWallet();
  const valid = /^\d+$/.test(id);
  const q = useApi<{ market: MarketView; trail: AuditEvent[] }>(valid ? `/api/markets/${id}${address ? `?player=${address}` : ''}` : null, { interval: 8000 });

  if (!valid) return <EmptyState title="Invalid market id" />;
  if (q.error && !q.data) return <ErrorState error={q.error} onRetry={q.refresh} what={`market #${id}`} />;
  if (!q.data) return <SkeletonRows rows={6} />;
  const { market: m, trail } = q.data;

  return (
    <div className="space-y-6">
      <p className="text-xs">
        <Link href="/arena" className="text-fg-muted hover:text-fg">
          ← Arena
        </Link>
      </p>
      <PageHeader eyebrow={`Market #${m.id}${m.missionId ? ` · Mission #${m.missionId}` : ''}`} title={m.question}>
        <span className="flex flex-wrap items-center gap-2">
          <MarketStatusChip status={m.status} />
          <Chip tone="neutral">{m.asset}</Chip>
          <span>
            Strike <span className="num text-fg">{fmtUsd(m.strikeUsd)}</span> · YES if {m.comparator === 'Above' ? 'above' : 'below'} at resolve time
          </span>
          {m.outcome !== null && (
            <Chip tone={m.outcome ? 'ok' : 'danger'}>Outcome: {m.outcome ? 'YES' : 'NO'}</Chip>
          )}
        </span>
      </PageHeader>
      {q.error && <p className="text-xs text-warn">Refresh failed, showing last data: {q.error}</p>}

      {MARKET_STATUS_TEXT[m.status] && (
        <p role="status" className={`rounded-lg border px-4 py-3 text-sm ${m.status === 'Disputed' ? 'border-danger/40 bg-danger-dim/30' : 'border-warn/30 bg-warn-dim/20'} text-fg-muted`}>
          <span className="font-semibold text-fg">{m.status === 'Closed' ? 'Awaiting resolution. ' : `${m.status}. `}</span>
          {MARKET_STATUS_TEXT[m.status]}
          {m.oracle.lastCheck && m.oracle.lastCheck !== 'NotAttempted' && <span className="ml-1 text-fg-faint">Last on-chain check: {m.oracle.lastCheck}.</span>}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Card title="Timeline">
            <ol className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  ['Opens', m.open],
                  ['Closes', m.close],
                  ['Resolves', m.resolveAt],
                ] as const
              ).map(([k, t]) => (
                <li key={k} className="rounded-lg border border-line bg-ink-900 p-3">
                  <p className="eyebrow">{k}</p>
                  <p className="mt-1 text-sm text-fg">{fmtDate(t)}</p>
                  <p className="text-xs text-fg-muted">
                    <Countdown to={t} prefix="in" past="passed" />
                  </p>
                </li>
              ))}
            </ol>
          </Card>

          <Card title="Crowd signal" eyebrow={`${m.stats.participants} participants · ${fmtNum(m.stats.yesPoints + m.stats.noPoints)} points committed`}>
            <MarketBars m={m} />
            <div className="mt-4">
              <SignalStrip m={m} />
            </div>
          </Card>

          <Card title="Resolution method" eyebrow="On-chain, dual oracle">
            <p className="text-sm text-fg-muted">
              At resolve time anyone may call <code className="num text-fg">resolve</code>. The arena contract reads <strong className="text-fg">Reflector Pulse</strong> (SEP-40) and{' '}
              <strong className="text-fg">RedStone</strong> on Stellar testnet. It resolves only if {m.oracle.requireTwoSources ? 'both sources' : 'the sources'} are fresh and agree;
              otherwise the market becomes Unresolved (stale or missing data) or Disputed (sources disagree).
            </p>
            <dl className="mt-3">
              <KV k="Agreement tolerance" v={<span className="num">{(m.oracle.toleranceBps / 100).toFixed(2)}% ({m.oracle.toleranceBps} bps)</span>} />
              <KV k="Max price age (freshness)" v={<span className="num">{m.oracle.maxStalenessSecs}s</span>} />
              <KV k="Max skew between sources" v={<span className="num">{m.oracle.maxSkewSecs}s</span>} />
              <KV k="Two sources required" v={m.oracle.requireTwoSources ? 'Yes' : 'No'} />
              <KV k="Last check" v={m.oracle.lastCheck || '—'} />
            </dl>
            {m.oracle.snapshot ? (
              <div className="mt-4 rounded-lg border border-line bg-ink-900 p-3">
                <p className="eyebrow mb-2">Resolution snapshot (on-chain)</p>
                <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div>
                    <p className="text-[11px] text-fg-faint">Reflector</p>
                    <p className="num">{fmtUsd(m.oracle.snapshot.reflectorPrice)}</p>
                    <p className="text-[10px] text-fg-faint">{fmtDate(m.oracle.snapshot.reflectorTs)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-fg-faint">RedStone</p>
                    <p className="num">{fmtUsd(m.oracle.snapshot.redstonePrice)}</p>
                    <p className="text-[10px] text-fg-faint">{fmtDate(m.oracle.snapshot.redstoneTs)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-fg-faint">Deviation</p>
                    <p className={`num ${m.oracle.snapshot.deviationBps > m.oracle.toleranceBps ? 'text-danger' : 'text-ok'}`}>{(m.oracle.snapshot.deviationBps / 100).toFixed(3)}%</p>
                    <p className="text-[10px] text-fg-faint">limit {(m.oracle.toleranceBps / 100).toFixed(2)}%</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-fg-faint">Sources used</p>
                    <p className="num">{m.oracle.snapshot.sources}</p>
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs text-fg-faint">No resolution snapshot yet.</p>
            )}
          </Card>

          <Card title="Live oracle readings" eyebrow="Context only — resolution uses the on-chain snapshot">
            {m.live.length === 0 ? <EmptyState title="No live readings available" /> : <OracleTable readings={m.live} strike={m.strikeUsd} />}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Your forecast">
            <div className="space-y-4">
              <PlayerPanel />
              {m.status === 'Open' ? (
                <PredictForm m={m} />
              ) : m.myPrediction ? (
                <div className="space-y-2 text-sm">
                  <p className="text-gold">
                    You forecast {m.myPrediction.yes ? 'YES' : 'NO'} with {fmtNum(m.myPrediction.points)} points{m.myPrediction.claimed ? ' (claimed)' : ''}.
                  </p>
                  <ClaimButton m={m} />
                  {!m.myPrediction.claimed && (m.status === 'Closed' || m.status === 'Unresolved' || m.status === 'Disputed') && (
                    <p className="text-xs text-fg-faint">Claiming opens once the market is Resolved or Void.</p>
                  )}
                </div>
              ) : (
                <p className="text-sm text-fg-faint">{address ? 'You did not forecast on this market.' : 'Predictions are closed.'}</p>
              )}
            </div>
          </Card>

          <Card title="Evidence">
            {m.txs.length === 0 ? (
              <EmptyState title="No transactions indexed yet" />
            ) : (
              <ul className="space-y-1">
                {m.txs.map((t) => (
                  <li key={t.hash}>
                    <TxLink tx={t} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Activity">
            <DataState data={trail} loading={false} empty={(t) => (t.length === 0 ? <EmptyState title="No activity yet" /> : null)}>
              {(t) => <AuditTimeline events={t} />}
            </DataState>
          </Card>
        </div>
      </div>
    </div>
  );
}

function OracleTable({ readings, strike }: { readings: OracleReading[]; strike: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[11px] text-fg-faint">
            <th className="py-1 font-normal">Source</th>
            <th className="py-1 font-normal">Price</th>
            <th className="py-1 font-normal">vs strike</th>
            <th className="py-1 font-normal">Age</th>
            <th className="py-1 font-normal">Fresh</th>
          </tr>
        </thead>
        <tbody>
          {readings.map((r) => (
            <tr key={r.source + r.contract} className="border-t border-line">
              <td className="py-2">
                <ExtLink href={links.stellarContract(r.contract)}>{r.source}</ExtLink>
                <span className="block text-[10px] text-fg-faint">{shortAddr(r.contract)}</span>
              </td>
              <td className="num py-2">{fmtUsd(r.price)}</td>
              <td className={`num py-2 ${r.price >= strike ? 'text-ok' : 'text-danger'}`}>{r.price >= strike ? 'above' : 'below'}</td>
              <td className="py-2 text-xs text-fg-muted">
                <Ago at={r.timestamp} />
              </td>
              <td className="py-2">{r.fresh ? <Chip tone="ok">fresh</Chip> : <Chip tone="warn">stale</Chip>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
