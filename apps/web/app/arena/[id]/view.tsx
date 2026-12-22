'use client';

import Link from 'next/link';
import { use } from 'react';
import type { AuditEvent, MarketView, OracleReading } from '@exodus-arena/core/view-types';
import { useApi, useNow } from '@/lib/use-api';
import { useWallet } from '@/lib/wallet';
import { fmtDate, fmtNum, links, shortAddr } from '@/lib/format';
import { AssetCoin, ClaimButton, fmtPrice, MarketBars, OpeningRef, PlayerPanel, PredictForm, refLabel, ResolveButton, SignalStrip, sourceLabel, StrikeGauge, VirtualPointsNote } from '@/components/markets';
import { AuditTimeline } from '@/components/feed';
import { MarketPhaseChip, PHASE_TEXT } from '@/components/status';
import { Icon } from '@/components/glyphs';
import { Card, Chip, cx, DataState, EmptyState, ErrorState, ExtLink, KV, SkeletonRows, TxLink } from '@/components/ui';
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
  const s = m.oracle.snapshot;

  return (
    <div className="space-y-10">
      <Link href="/arena" className="inline-flex items-center gap-1.5 rounded-full px-1 text-sm font-semibold text-fg-muted transition-colors hover:text-cobalt">
        <span aria-hidden>←</span> Arena
      </Link>

      {/* Hero: the question and where the crowd stands */}
      <section className="grid animate-enter gap-6 lg:grid-cols-[1.55fr_1fr] lg:items-start">
        <div className="card relative overflow-hidden p-6 sm:p-9">
          <svg aria-hidden viewBox="0 0 400 200" className="pointer-events-none absolute -top-10 -right-24 h-56 w-[28rem]">
            <ellipse cx="220" cy="100" rx="180" ry="56" fill="none" stroke="#a7742f" strokeOpacity="0.16" strokeWidth="1.5" strokeDasharray="3 7" transform="rotate(-12 220 100)" />
            <ellipse cx="220" cy="100" rx="118" ry="36" fill="none" stroke="#a7742f" strokeOpacity="0.12" strokeWidth="1.5" transform="rotate(-12 220 100)" />
          </svg>
          <div className="relative flex flex-wrap items-center gap-2">
            <p className="inline-flex items-center gap-2 rounded-full bg-coral-soft px-3 py-1 text-xs font-semibold text-coral-ink">
              <span aria-hidden className="size-2 rounded-full bg-coral" />
              Market #{m.id}
              {m.missionId ? ` · Mission #${m.missionId}` : ''}
            </p>
            <MarketPhaseChip phase={m.phase} />
            {m.template && <Chip tone="neutral">{m.template.label}</Chip>}
            <Chip tone={m.oracle.requireTwoSources ? 'ok' : 'neutral'}>{sourceLabel(m)}</Chip>
            {m.arena === 'v1' && <Chip tone="muted">Arena v1 (historical)</Chip>}
            {m.outcome !== null && <Chip tone={m.outcome ? 'ok' : 'danger'}>Outcome: {m.outcome ? 'YES' : 'NO'}</Chip>}
          </div>
          <div className="relative mt-6 flex items-start gap-4">
            <AssetCoin asset={m.asset} size={56} />
            <div className="min-w-0">
              <h1 className="text-[1.875rem] leading-[1.05] font-medium tracking-[-0.035em] text-navy sm:text-[2.75rem]">{m.question}</h1>
              <p className="mt-3 text-base text-fg-muted">
                YES if {m.asset} is {m.comparator === 'Above' ? 'above' : 'below'} <span className="num font-semibold text-navy">{fmtPrice(m.strikeUsd)}</span>
                {m.arena === 'v2' ? ' (the opening reference)' : ''} at {fmtDate(m.resolveAt)}.
              </p>
              <OpeningRef m={m} className="mt-2" />
            </div>
          </div>
          <div className="relative mt-8">
            <MarketBars m={m} />
          </div>
          <div className="relative mt-8">
            <StrikeGauge m={m} />
          </div>
          <div className="relative mt-8 border-t border-line pt-6">
            <MarketTimeline m={m} />
          </div>
        </div>

        <Card title={m.phase === 'Live' ? 'Make your forecast' : 'Your forecast'} className="lg:sticky lg:top-24">
          <div className="space-y-5">
            <div className="inset p-3.5">
              <PlayerPanel stacked />
            </div>
            {m.phase === 'Live' ? (
              <PredictForm m={m} />
            ) : m.myPrediction ? (
              <div className="space-y-3 text-sm">
                <p className="rounded-lg bg-coral-soft px-4 py-3 font-semibold text-coral-ink">
                  You forecast {m.myPrediction.yes ? 'YES' : 'NO'} with {fmtNum(m.myPrediction.points)} points{m.myPrediction.claimed ? ' (claimed)' : ''}.
                </p>
                <ClaimButton m={m} />
                {!m.myPrediction.claimed && (m.phase === 'Closed' || m.phase === 'Awaiting resolution' || m.phase === 'Disputed') && (
                  <p className="text-xs text-fg-faint">Claiming opens once the market is Resolved or Void.</p>
                )}
                <VirtualPointsNote />
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-fg-faint">{address ? 'You did not forecast on this market.' : 'Predictions are closed.'}</p>
                <VirtualPointsNote />
              </div>
            )}
          </div>
        </Card>
      </section>

      {q.error && <p className="text-xs text-warn">Refresh failed, showing last data: {q.error}</p>}

      {PHASE_TEXT[m.phase] && (
        <div
          role="status"
          className={cx('flex gap-3 rounded-lg border px-5 py-4 text-sm text-fg-muted', m.phase === 'Disputed' ? 'border-danger/25 bg-danger-dim/70' : 'border-warn/25 bg-warn-dim/70')}
        >
          <Icon name={m.phase === 'Disputed' ? 'cross' : 'clock'} size={18} className={cx('mt-0.5', m.phase === 'Disputed' ? 'text-danger' : 'text-warn')} />
          <div className="space-y-3">
            <p>
              <span className="font-semibold text-navy">{m.phase}. </span>
              {PHASE_TEXT[m.phase]}
              {m.oracle.lastCheck && m.oracle.lastCheck !== 'NotAttempted' && <span className="ml-1 text-fg-faint">Last on-chain check: {m.oracle.lastCheck}.</span>}
            </p>
            <ResolveButton m={m} />
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-6">
          <Card title="Oracle evidence" eyebrow={m.oracle.requireTwoSources ? 'On-chain, dual oracle' : 'On-chain, single source (labelled)'} id="oracle-h">
            {m.opening && (
              <div className="mb-4 rounded-lg bg-cobalt-soft/60 p-4 ring-1 ring-cobalt/15 sm:p-5" data-testid="opening-reference">
                <p className="text-sm font-semibold text-cobalt-deep">Opening reference (read on-chain when the round opened)</p>
                <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <Fig label="Reflector" value={fmtPrice(m.opening.reflectorPrice)} sub={fmtDate(m.opening.reflectorTs)} />
                  <Fig label="RedStone (info only)" value={m.opening.redstonePrice ? fmtPrice(m.opening.redstonePrice) : '—'} sub={m.opening.redstoneTs ? fmtDate(m.opening.redstoneTs) : 'no feed for this asset'} />
                  <Fig label="Opened by" value={shortAddr(m.opening.openedBy)} sub="any account may open a round; it cannot choose the price" />
                </div>
                {m.opening.tx && (
                  <p className="mt-3 text-xs">
                    <TxLink tx={m.opening.tx} />
                  </p>
                )}
              </div>
            )}
            {s ? (
              <div className="rounded-lg bg-mint-soft/60 p-4 ring-1 ring-mint/20 sm:p-5">
                <p className="flex items-center gap-2 text-sm font-semibold text-ok">
                  <Icon name="check" size={16} strokeWidth={2.2} />
                  Resolution snapshot (on-chain)
                </p>
                <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <Fig label="Reflector" value={s.reflectorPrice > 0 ? fmtPrice(s.reflectorPrice) : '—'} sub={s.reflectorTs ? fmtDate(s.reflectorTs) : 'no reading'} />
                  <Fig label="RedStone" value={s.redstonePrice > 0 ? fmtPrice(s.redstonePrice) : '—'} sub={s.redstoneTs ? fmtDate(s.redstoneTs) : 'no reading'} />
                  <Fig
                    label="Deviation"
                    value={`${(s.deviationBps / 100).toFixed(3)}%`}
                    sub={`${fmtNum(s.deviationBps)} bps · limit ${(m.oracle.toleranceBps / 100).toFixed(2)}%`}
                    tone={s.deviationBps > m.oracle.toleranceBps ? 'text-danger' : 'text-ok'}
                  />
                  <Fig label="Sources used" value={String(s.sources)} sub={m.oracle.requireTwoSources ? 'two required' : 'one or two'} />
                </div>
              </div>
            ) : (
              <p className="rounded-lg bg-sunken px-4 py-3 text-sm text-fg-faint">No resolution snapshot yet. It is written on-chain when the market resolves.</p>
            )}

            <p className="mt-5 text-sm leading-relaxed text-fg-muted">
              At the observation time anyone may call <code className="mono text-navy">resolve</code>. The arena contract reads <strong className="text-navy">Reflector Pulse</strong> (SEP-40)
              price recorded for that time (never a later price)
              {m.oracle.requireTwoSources ? (
                <>
                  {' '}
                  and <strong className="text-navy">RedStone</strong>; it resolves only if both are fresh and agree
                </>
              ) : (
                <>; this round is single-source (no RedStone check)</>
              )}
              . Otherwise the market becomes Unresolved (stale or missing data) or Disputed (sources disagree), and can be voided with refunds.
            </p>
            <dl className="mt-3">
              <KV k="Agreement tolerance" v={<span className="num">{(m.oracle.toleranceBps / 100).toFixed(2)}% ({m.oracle.toleranceBps} bps)</span>} />
              <KV k="Max price age (freshness)" v={<span className="num">{m.oracle.maxStalenessSecs}s</span>} />
              <KV k="Max skew between sources" v={<span className="num">{m.oracle.maxSkewSecs}s</span>} />
              <KV k="Two sources required" v={m.oracle.requireTwoSources ? 'Yes' : 'No'} />
              <KV k="Last check" v={m.oracle.lastCheck || '—'} />
            </dl>
          </Card>

          <Card title="Live oracle readings" eyebrow="Context only. Resolution uses the on-chain snapshot">
            {m.live.length === 0 ? <EmptyState compact title="No live readings available" /> : <OracleTable readings={m.live} strike={m.strikeUsd} word={refLabel(m)} />}
          </Card>

          <Card title="Crowd signal" eyebrow={`${m.stats.participants} participants · ${fmtNum(m.stats.yesPoints + m.stats.noPoints)} points committed`}>
            <SignalStrip m={m} />
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Evidence" eyebrow="Stellar testnet transactions">
            {m.txs.length === 0 ? (
              <EmptyState compact title="No transactions indexed yet" />
            ) : (
              <ul className="space-y-2">
                {m.txs.map((t) => (
                  <li key={t.hash} className="flex items-center gap-2.5 rounded-xl bg-sunken/70 px-3 py-2">
                    <Icon name="check" size={15} className="text-ok" />
                    <TxLink tx={t} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Trail">
            <DataState data={trail} loading={false} empty={(t) => (t.length === 0 ? <EmptyState compact title="No activity yet" /> : null)}>
              {(t) => <AuditTimeline events={t} />}
            </DataState>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Fig({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-fg-muted">{label}</p>
      <p className={cx('figure mt-1 truncate text-[1.375rem]', tone ?? 'text-navy')}>{value}</p>
      <p className="mt-1 text-xs text-fg-faint">{sub}</p>
    </div>
  );
}

/** Opens → Closes → Resolves, with a live countdown and a progress line. */
function MarketTimeline({ m }: { m: MarketView }) {
  const now = useNow(5000);
  const steps = [
    ['Opens', m.open],
    ['Closes', m.close],
    ['Resolves', m.resolveAt],
  ] as const;
  const reached = (t: number) => now !== null && now >= t;
  const progress = now === null ? 0 : now <= m.open ? 0 : now >= m.resolveAt ? 1 : (now - m.open) / Math.max(1, m.resolveAt - m.open);
  return (
    <div>
      <div className="relative mx-[calc(100%/6)] mb-4 h-1.5 rounded-full bg-ink-750">
        <div className="h-full rounded-full bg-coral transition-[width] duration-700" style={{ width: `${progress * 100}%` }} />
        {steps.map(([k, t], i) => (
          <span
            key={k}
            aria-hidden
            className={cx('absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white', reached(t) ? 'bg-coral' : 'bg-edge')}
            style={{ left: `${i * 50}%` }}
          />
        ))}
      </div>
      <ol className="grid grid-cols-3 gap-2 text-center">
        {steps.map(([k, t]) => (
          <li key={k} className="min-w-0">
            <p className="text-xs font-semibold text-fg-faint">{k}</p>
            <p className="mt-0.5 text-[0.8125rem] leading-snug font-semibold text-navy sm:text-sm">{fmtDate(t)}</p>
            <p className={cx('text-xs', reached(t) ? 'text-fg-faint' : 'font-semibold text-coral-ink')}>
              <Countdown to={t} prefix="in" past="passed" />
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}

function OracleTable({ readings, strike, word }: { readings: OracleReading[]; strike: number; word: string }) {
  return (
    <ul className="space-y-2.5">
      {readings.map((r) => {
        const above = r.price >= strike;
        return (
          <li key={r.source + r.contract} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg bg-sunken/70 px-4 py-3">
            <div className="min-w-0">
              <ExtLink href={links.stellarContract(r.contract)} className="font-semibold">
                {r.source}
              </ExtLink>
              <span className="mono block text-xs text-fg-faint">{shortAddr(r.contract)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="figure text-[1.25rem] text-navy">{fmtPrice(r.price)}</span>
              <span className={cx('rounded-full px-2 py-0.5 text-xs font-semibold', above ? 'bg-mint-soft text-ok' : 'bg-coral-soft text-coral-ink')}>{above ? 'above' : 'below'} {word}</span>
              <span className="text-xs text-fg-muted">
                <Ago at={r.timestamp} />
              </span>
              {r.fresh ? <Chip tone="ok">fresh</Chip> : <Chip tone="warn">stale</Chip>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
