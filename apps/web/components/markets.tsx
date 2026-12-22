'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import type { ForecasterView, MarketView, MissionView } from '@exodus-arena/core/view-types';
import { actionErrorMessage, ApiError, apiPost, syncAndRefresh } from '@/lib/api';
import { toast } from '@/lib/toast';
import { arena } from '@/lib/contracts';
import { fmtDate, fmtNum, fmtUsd, links } from '@/lib/format';
import { useTxRunner } from '@/lib/tx';
import { useApi, useNow } from '@/lib/use-api';
import { useWallet } from '@/lib/wallet';
import { MarketPhaseChip } from './status';
import { TxStatusLine } from './proposals';
import { Button, Callout, cx, ExtLink, FormField } from './ui';
import { Icon, Planet } from './glyphs';
import { Countdown } from './time';

/*
 * Arena building blocks. YES is always mint, NO is always coral, so a market reads at a glance.
 * Every figure here comes from the MarketView the API returns; nothing is decorative.
 */

/** USD price with enough precision for sub-dollar assets (XLM ~ $0.12 needs 4 decimals). */
export function fmtPrice(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  if (Math.abs(n) >= 10) return fmtUsd(n);
  return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 4, minimumFractionDigits: 2 });
}

/** v2 rounds compare against the opening reference read on-chain; v1 markets used a fixed strike. */
export const refLabel = (m: MarketView) => (m.arena === 'v2' ? 'opening reference' : 'strike');
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Oracle coverage, stated plainly. */
export function sourceLabel(m: MarketView): string {
  return m.oracle.requireTwoSources ? 'Reflector + RedStone' : 'Reflector only (single source)';
}

const pct = (n: number) => `${Math.round(Math.max(0, Math.min(100, n)))}%`;

// ---------------------------------------------------------------- identity

const ASSET_COLORS: Record<string, [string, string]> = {
  ETH: ['#a597b3', '#6e5d7e'],
  BTC: ['#dcc086', '#b58325'],
  XLM: ['#4f7a68', '#1f4d3d'],
};

/** The market's asset as a small planet carrying its ticker. */
export function AssetCoin({ asset, size = 40 }: { asset: string; size?: number }) {
  return (
    <Planet colors={ASSET_COLORS[asset] ?? ['#96b0c0', '#4a6f86']} size={size}>
      <span className="font-display font-medium tracking-tight" style={{ fontSize: Math.round(size * (asset.length > 3 ? 0.24 : 0.3)) }}>
        {asset}
      </span>
    </Planet>
  );
}

/** Clear, always-visible note that Arena points are not money. */
export function VirtualPointsNote({ className }: { className?: string }) {
  return (
    <p className={cx('flex items-start gap-2 rounded-xl bg-cobalt-soft px-3 py-2.5 text-xs leading-relaxed text-cobalt-deep', className)}>
      <Icon name="lock" size={15} className="mt-px" />
      <span>
        <strong className="font-semibold">Virtual points, no real money.</strong> Points are non-redeemable. Correct forecasts earn XP; EXODUS is not a betting product.
      </span>
    </p>
  );
}

// ---------------------------------------------------------------- YES / NO split

/** The big YES/NO split by share of committed points. */
export function YesNoSplit({ m, size = 'md' }: { m: MarketView; size?: 'md' | 'lg' }) {
  const s = m.stats;
  const none = s.participants === 0;
  const y = Math.max(0, Math.min(100, s.pointsYesPct));
  const n = 100 - y;
  const big = size === 'lg';
  const label = none
    ? 'Points split: no forecasts yet'
    : `Points split: YES ${y.toFixed(1)} percent (${fmtNum(s.yesPoints)} points), NO ${n.toFixed(1)} percent (${fmtNum(s.noPoints)} points)`;
  return (
    <div role="img" aria-label={label}>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className={cx('text-xs font-semibold', none ? 'text-fg-faint' : 'text-ok')}>YES</p>
          <p className={cx('figure', big ? 'text-[2.75rem] sm:text-[3.5rem]' : 'text-[2rem]', none ? 'text-fg-faint/60' : 'text-ok')}>{none ? '—' : pct(y)}</p>
        </div>
        <p className="pb-1 text-center text-xs text-fg-faint">{none ? 'No forecasts yet' : 'share of points'}</p>
        <div className="text-right">
          <p className={cx('text-xs font-semibold', none ? 'text-fg-faint' : 'text-coral-ink')}>NO</p>
          <p className={cx('figure', big ? 'text-[2.75rem] sm:text-[3.5rem]' : 'text-[2rem]', none ? 'text-fg-faint/60' : 'text-coral-ink')}>{none ? '—' : pct(n)}</p>
        </div>
      </div>
      <div className={cx('mt-2.5 flex w-full gap-1', big ? 'h-4' : 'h-3')}>
        {none ? (
          <div className="h-full w-full rounded-full border-2 border-dashed border-edge" />
        ) : (
          <>
            {y > 0 && <div className="h-full rounded-full bg-mint transition-[width] duration-700 ease-[var(--ease-out-expo)]" style={{ width: `${y}%` }} />}
            {n > 0 && <div className="h-full rounded-full bg-coral transition-[width] duration-700 ease-[var(--ease-out-expo)]" style={{ width: `${n}%` }} />}
          </>
        )}
      </div>
      {!none && (
        <p className="num mt-1.5 flex justify-between text-xs text-fg-faint">
          <span>{fmtNum(s.yesPoints)} pts</span>
          <span>{fmtNum(s.noPoints)} pts</span>
        </p>
      )}
    </div>
  );
}

/** Points split (big) plus the head-count split (thin). Kept for the market detail page. */
export function MarketBars({ m }: { m: MarketView }) {
  const s = m.stats;
  const none = s.participants === 0;
  const y = Math.max(0, Math.min(100, s.participantsYesPct));
  return (
    <div className="space-y-5">
      <YesNoSplit m={m} />
      <div>
        <div className="mb-1.5 flex justify-between text-xs">
          <span className="font-medium text-fg-muted">Share of forecasters</span>
          <span className="num text-fg-faint">{none ? 'no forecasts yet' : `${s.yesCount} YES · ${s.noCount} NO`}</span>
        </div>
        <div
          className="flex h-1.5 w-full gap-0.5"
          role="img"
          aria-label={none ? 'Share of forecasters: no forecasts yet' : `Share of forecasters: YES ${y.toFixed(1)} percent, NO ${(100 - y).toFixed(1)} percent`}
        >
          {none ? (
            <div className="h-full w-full rounded-full bg-ink-750" />
          ) : (
            <>
              {y > 0 && <div className="h-full rounded-full bg-mint/70" style={{ width: `${y}%` }} />}
              {y < 100 && <div className="h-full rounded-full bg-coral/70" style={{ width: `${100 - y}%` }} />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function SignalStrip({ m }: { m: MarketView }) {
  const s = m.stats;
  const cell = 'rounded-xl bg-sunken px-3 py-2.5';
  return (
    <div>
      <dl className="grid grid-cols-3 gap-2">
        <div className={cell}>
          <dt className="text-xs text-fg-faint">Consensus</dt>
          <dd className={cx('figure mt-1 text-[1.25rem]', s.consensus === 'YES' ? 'text-ok' : s.consensus === 'NO' ? 'text-coral-ink' : 'text-silver')}>{s.participants ? s.consensus : '—'}</dd>
        </div>
        <div className={cell}>
          <dt className="text-xs text-fg-faint" title="How strongly committed points agree. Not a probability.">
            Confidence
          </dt>
          <dd className="figure mt-1 text-[1.25rem] text-navy">
            {s.participants ? s.confidence.toFixed(0) : '—'}
            {s.participants > 0 && <span className="text-xs font-medium text-fg-faint">/100</span>}
          </dd>
        </div>
        <div className={cell}>
          <dt className="text-xs text-fg-faint">Disagreement</dt>
          <dd className="figure mt-1 text-[1.25rem] text-navy">
            {s.participants ? s.disagreement.toFixed(0) : '—'}
            {s.participants > 0 && <span className="text-xs font-medium text-fg-faint">/100</span>}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-fg-faint">Confidence = agreement strength among committed points, not a probability.</p>
    </div>
  );
}

// ---------------------------------------------------------------- strike vs price gauge

type GaugePoint = { source: string; price: number; fresh: boolean };

const settled = (m: MarketView) => m.status === 'Resolved' || m.status === 'Void' || m.status === 'Disputed' || m.status === 'Unresolved';

/** Prices the gauge shows: the on-chain snapshot once a market has one, otherwise the live oracle readings. */
function gaugeData(m: MarketView): { points: GaugePoint[]; snapshot: boolean } {
  const snap = m.oracle.snapshot;
  if (snap && settled(m)) {
    const points: GaugePoint[] = [];
    if (snap.reflectorPrice > 0) points.push({ source: 'Reflector', price: snap.reflectorPrice, fresh: true });
    if (snap.redstonePrice > 0) points.push({ source: 'RedStone', price: snap.redstonePrice, fresh: true });
    if (points.length) return { points, snapshot: true };
  }
  return { points: m.live.filter((r) => r.price > 0).map((r) => ({ source: r.source, price: r.price, fresh: r.fresh })), snapshot: false };
}

/**
 * Where the oracle price sits relative to the strike. The shaded half is the YES side.
 * Uses real Reflector / RedStone readings only; renders nothing without them.
 */
export function StrikeGauge({ m, compact }: { m: MarketView; compact?: boolean }) {
  const { points, snapshot } = gaugeData(m);
  if (points.length === 0 || !(m.strikeUsd > 0)) {
    return <p className="text-xs text-fg-faint">No oracle price available yet to compare with the {fmtPrice(m.strikeUsd)} {refLabel(m)}.</p>;
  }
  const strike = m.strikeUsd;
  const maxDelta = Math.max(...points.map((p) => Math.abs(p.price - strike)), strike * 0.005);
  const span = maxDelta * 1.6;
  const pos = (p: number) => Math.max(4, Math.min(96, 50 + ((p - strike) / span) * 50));
  const ref = points[0]!;
  const delta = ((ref.price - strike) / strike) * 100;
  const above = ref.price >= strike;
  const yesSide = m.comparator === 'Above' ? above : !above;
  const yesRight = m.comparator === 'Above';
  const describe = points.map((p) => `${p.source} ${fmtPrice(p.price)}`).join(', ');
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
        <span className="font-medium text-fg-muted">{snapshot ? `Price at resolution vs ${refLabel(m)}` : `Current price vs ${refLabel(m)}`}</span>
        <span className={cx('num font-semibold', yesSide ? 'text-ok' : 'text-coral-ink')}>
          {delta >= 0 ? '+' : '−'}
          {Math.abs(delta).toFixed(2)}% · {yesSide ? 'YES side' : 'NO side'}
        </span>
      </div>
      <div
        className={cx('relative mt-2 rounded-full', compact ? 'h-7' : 'h-9')}
        role="img"
        aria-label={`${cap(refLabel(m))} ${fmtPrice(strike)}. ${describe}. ${snapshot ? 'At resolution' : 'Currently'} ${Math.abs(delta).toFixed(2)} percent ${above ? 'above' : 'below'} the ${refLabel(m)}, on the ${yesSide ? 'YES' : 'NO'} side.`}
      >
        <div className="absolute inset-0 flex overflow-hidden rounded-full">
          <div className={cx('h-full w-1/2', yesRight ? 'bg-coral-soft' : 'bg-mint-soft')} />
          <div className={cx('h-full w-1/2', yesRight ? 'bg-mint-soft' : 'bg-coral-soft')} />
        </div>
        <span className={cx('absolute top-1/2 -translate-y-1/2 text-[0.6875rem] font-semibold', yesRight ? 'left-3 text-coral-ink/70' : 'left-3 text-ok/70')}>{yesRight ? 'NO' : 'YES'}</span>
        <span className={cx('absolute top-1/2 right-3 -translate-y-1/2 text-[0.6875rem] font-semibold', yesRight ? 'text-ok/70' : 'text-coral-ink/70')}>{yesRight ? 'YES' : 'NO'}</span>
        {/* strike line */}
        <span aria-hidden className="absolute inset-y-[-4px] left-1/2 w-[3px] -translate-x-1/2 rounded-full bg-navy" />
        {points.map((p, i) => (
          <span
            key={p.source}
            aria-hidden
            title={`${p.source} ${fmtPrice(p.price)}`}
            className={cx(
              'absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-[0_2px_6px_rgb(23_50_42/0.3)] transition-[left] duration-700 ease-[var(--ease-out-expo)]',
              compact ? 'size-4' : 'size-5',
              i === 0 ? 'bg-cobalt' : 'bg-sky',
              !p.fresh && 'opacity-50',
            )}
            style={{ left: `${pos(p.price)}%` }}
          />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-fg-muted">
        <span className="flex flex-wrap gap-x-3 gap-y-1">
          {points.map((p, i) => (
            <span key={p.source} className="inline-flex items-center gap-1.5">
              <span aria-hidden className={cx('size-2 rounded-full', i === 0 ? 'bg-cobalt' : 'bg-sky')} />
              {p.source} <span className="num font-semibold text-navy">{fmtPrice(p.price)}</span>
              {!p.fresh && <span className="text-warn">stale</span>}
            </span>
          ))}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-[3px] rounded-full bg-navy" />
          {cap(refLabel(m))} <span className="num font-semibold text-navy">{fmtPrice(strike)}</span>
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- market card

/** One line telling you where the market is in its life. */
export function MarketWhen({ m }: { m: MarketView }) {
  if (m.phase === 'Opening soon')
    return (
      <span className="inline-flex items-center gap-1.5">
        <Icon name="clock" size={15} className="text-fg-faint" />
        opens <Countdown to={m.open} prefix="in" past="now" />
      </span>
    );
  if (m.phase === 'Live')
    return (
      <span className="inline-flex items-center gap-1.5">
        <Icon name="clock" size={15} className="text-coral-ink" />
        closes <Countdown to={m.close} prefix="in" past="now" />
      </span>
    );
  if (m.phase === 'Closed' || m.phase === 'Awaiting resolution')
    return (
      <span className="inline-flex items-center gap-1.5">
        <Icon name="clock" size={15} className="text-warn" />
        resolves <Countdown to={m.resolveAt} prefix="in" past="now (anyone can resolve)" />
      </span>
    );
  if (m.outcome !== null)
    return (
      <span className="inline-flex items-center gap-1.5">
        <Icon name="flag" size={15} className="text-fg-faint" />
        outcome{' '}
        <span className={cx('rounded-full px-2 py-px text-xs font-semibold', m.outcome ? 'bg-mint-soft text-ok' : 'bg-coral-soft text-coral-ink')}>{m.outcome ? 'YES' : 'NO'}</span>
      </span>
    );
  return <span>{m.phase}</span>;
}

/** Opening reference recorded on-chain when a v2 round opened. */
export function OpeningRef({ m, className }: { m: MarketView; className?: string }) {
  if (!m.opening) return null;
  const o = m.opening;
  return (
    <p className={cx('text-xs text-fg-faint', className)}>
      Opening reference <span className="num font-semibold text-navy">{fmtPrice(o.reflectorPrice)}</span> · Reflector observation {fmtDate(o.reflectorTs)}
      {o.tx && (
        <>
          {' '}
          · <ExtLink href={o.tx.url}>tx ↗</ExtLink>
        </>
      )}
    </p>
  );
}

export function MarketCard({ m, mission }: { m: MarketView; mission?: MissionView }) {
  return (
    <article className="card card-interactive group relative flex flex-col p-5 sm:p-6">
      <header className="flex items-start gap-3">
        <AssetCoin asset={m.asset} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <MarketPhaseChip phase={m.phase} />
            {m.template && <span className="rounded-full bg-sunken px-2 py-0.5 text-xs font-semibold text-fg-muted">{m.template.label}</span>}
            {m.arena === 'v1' && <span className="rounded-full bg-sunken px-2 py-0.5 text-xs font-semibold text-fg-faint">Arena v1</span>}
            <span className="num text-xs text-fg-faint">#{m.id}</span>
          </div>
          {mission && <p className="mt-1 truncate text-xs font-semibold text-coral-ink">{mission.title}</p>}
        </div>
      </header>
      <h3 className="mt-4 text-[1.1875rem] leading-snug font-medium tracking-[-0.02em]">
        <Link href={`/arena/${m.id}`} className="transition-colors after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] hover:text-cobalt">
          {m.question}
        </Link>
      </h3>
      <p className="mt-1 text-sm text-fg-muted">
        YES if {m.comparator === 'Above' ? 'above' : 'below'} <span className="num font-semibold text-navy">{fmtPrice(m.strikeUsd)}</span>
        {m.arena === 'v2' ? ' (opening reference)' : ''}
      </p>
      <p className="mt-1 text-xs text-fg-faint">
        Settles from {sourceLabel(m)} at {fmtDate(m.resolveAt)}
      </p>
      <div className="mt-5">
        <YesNoSplit m={m} />
      </div>
      <div className="mt-5 mb-5">
        <StrikeGauge m={m} compact />
      </div>
      <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-[0.8125rem] text-fg-muted">
        <span className="num">
          {m.stats.participants} forecaster{m.stats.participants === 1 ? '' : 's'} · {fmtNum(m.stats.yesPoints + m.stats.noPoints)} pts
        </span>
        <MarketWhen m={m} />
      </footer>
      {m.myPrediction && (
        <p className="mt-3 rounded-xl bg-coral-soft px-3 py-2 text-xs font-semibold text-coral-ink">
          Your forecast: {m.myPrediction.yes ? 'YES' : 'NO'} · {fmtNum(m.myPrediction.points)} pts{m.myPrediction.claimed ? ' · claimed' : ''}
        </p>
      )}
    </article>
  );
}

// ---------------------------------------------------------------- player panel

export function usePlayer() {
  const { address } = useWallet();
  const me = useApi<ForecasterView | null>(address ? `/api/me?address=${address}` : null, { interval: 15000 });
  return { address, me };
}

/** Wallet + registration status for players. */
export function PlayerPanel({ stacked }: { stacked?: boolean } = {}) {
  const { address, me } = usePlayer();
  const wallet = useWallet();
  const tx = useTxRunner();
  if (!address) {
    return (
      <div className={cx('flex flex-col gap-3', !stacked && 'sm:flex-row sm:items-center sm:justify-between')}>
        <div className="flex items-center gap-3">
          <Planet colors={['#c9a36a', '#a7742f']} icon="forecast" size={40} />
          <p className="text-sm text-fg-muted">Connect a Stellar testnet wallet to register and forecast. Browsing needs no wallet.</p>
        </div>
        <Button variant="gold" size="sm" onClick={() => void wallet.connect()} disabled={wallet.connecting} className={cx('self-start', !stacked && 'sm:self-auto')}>
          Connect wallet
        </Button>
      </div>
    );
  }
  const registered = me.data !== undefined && me.data !== null && me.data.registered !== false;
  const legacy = me.data && me.data.registered === false; // has history in the original arena, not yet in v2
  return (
    <div className={cx('flex flex-col gap-3', !stacked && 'sm:flex-row sm:items-center sm:justify-between')}>
      <div className="flex min-w-0 items-center gap-3 text-sm">
        <Planet colors={['#c9a36a', '#a7742f']} icon="forecast" size={40} />
        <div className="min-w-0">
          {wallet.accountStatus === 'unfunded' ? (
            <p className="text-warn">
              Your account is not funded on testnet. <ExtLink href={links.friendbot(address)}>Fund with Friendbot ↗</ExtLink> then{' '}
              <button className="underline" onClick={wallet.recheckAccount}>
                re-check
              </button>
              .
            </p>
          ) : me.loading ? (
            <p className="text-fg-faint">Loading your forecaster profile…</p>
          ) : me.error ? (
            <p className="text-fg-faint">Profile unavailable ({me.error}). You can still register on-chain.</p>
          ) : registered ? (
            <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-fg-muted">
              <span>
                <span className="figure text-[1.375rem] text-coral-ink">{fmtNum(me.data!.points)}</span> virtual points
              </span>
              <span>
                <span className="figure text-[1.375rem] text-navy">{fmtNum(me.data!.xp)}</span> XP
              </span>
              <span className="font-semibold text-navy">{me.data!.rank}</span>
            </p>
          ) : legacy ? (
            <p className="text-fg-muted">
              Your history ({fmtNum(me.data!.xp)} XP) carries over. Register once in the new recurring Arena to receive 1,000 virtual, non-redeemable points.
            </p>
          ) : (
            <p className="text-fg-muted">Register once to receive 1,000 virtual, non-redeemable points.</p>
          )}
          <TxStatusLine tx={tx} />
        </div>
      </div>
      {!registered && (
        <Button
          size="sm"
          variant="gold"
          disabled={tx.busy || !!tx.blocker}
          title={tx.blocker ?? undefined}
          onClick={() => void tx.run('Register for the Arena', (ctx, p) => arena.register(ctx, p))}
          className={cx('self-start', !stacked && 'sm:self-auto')}
        >
          Register (1,000 pts)
        </Button>
      )}
    </div>
  );
}

/** YES/NO + points, signed `predict`. */
export function PredictForm({ m }: { m: MarketView }) {
  const { address, me } = usePlayer();
  const tx = useTxRunner();
  const id = useId();
  const [side, setSide] = useState<boolean | null>(null);
  const [points, setPoints] = useState('100');
  const [err, setErr] = useState<string | null>(null);

  if (m.phase !== 'Live') return null;
  if (m.myPrediction) {
    return (
      <div className="space-y-3">
        <p className="rounded-lg bg-coral-soft px-4 py-3 text-sm font-semibold text-coral-ink">
          You forecast {m.myPrediction.yes ? 'YES' : 'NO'} with {fmtNum(m.myPrediction.points)} points.
        </p>
        {/* Keep the confirmation and explorer link visible after the market view refreshes. */}
        <TxStatusLine tx={tx} />
        <VirtualPointsNote />
      </div>
    );
  }
  const available = me.data?.points;
  const submit = () => {
    setErr(null);
    if (side === null) return setErr('Choose YES or NO.');
    if (!/^\d+$/.test(points.trim()) || BigInt(points.trim()) <= BigInt(0)) return setErr('Points must be a whole number above zero.');
    if (available !== undefined && Number(points) > available) return setErr(`You have ${fmtNum(available)} points available.`);
    void tx.run(`Forecast ${side ? 'YES' : 'NO'} on market #${m.id}`, (ctx, p) => arena.predict(ctx, m.id, side, BigInt(points.trim()), p));
  };
  const word = m.comparator === 'Above' ? 'above' : 'below';
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <fieldset>
        <legend className="label">Your forecast</legend>
        <div className="grid grid-cols-2 gap-3">
          {[true, false].map((v) => {
            const on = side === v;
            return (
              <button
                key={String(v)}
                type="button"
                aria-pressed={on}
                onClick={() => setSide(v)}
                className={cx(
                  'flex min-h-[5.5rem] flex-col items-center justify-center gap-0.5 rounded-lg border-2 px-3 py-3 transition-[background-color,border-color,color,transform,box-shadow] duration-200 ease-[var(--ease-out-expo)] active:scale-[0.97]',
                  v
                    ? on
                      ? 'border-mint bg-mint text-[#f4f1e8] shadow-[0_10px_24px_-12px_rgb(63_122_88/0.9)]'
                      : 'border-mint/30 bg-mint-soft text-ok hover:-translate-y-px hover:border-mint'
                    : on
                      ? 'border-coral bg-coral text-[#f4f1e8] shadow-[0_10px_24px_-12px_rgb(167_116_47/0.9)]'
                      : 'border-coral/30 bg-coral-soft text-coral-ink hover:-translate-y-px hover:border-coral',
                )}
              >
                <span className="font-display text-[1.75rem] leading-none font-medium tracking-[-0.015em]">{v ? 'YES' : 'NO'}</span>
                <span className={cx('text-xs font-medium', on ? 'text-[#f4f1e8]/90' : 'opacity-80')}>{v ? `ends ${word} ${refLabel(m)}` : `not ${word} ${refLabel(m)}`}</span>
              </button>
            );
          })}
        </div>
      </fieldset>
      <div>
        <label htmlFor={id} className="label">
          Points to commit {available !== undefined && <span className="font-normal text-fg-faint">(available: {fmtNum(available)})</span>}
        </label>
        <input id={id} className="field num text-base font-semibold" inputMode="numeric" value={points} onChange={(e) => setPoints(e.target.value)} aria-invalid={err ? true : undefined} />
      </div>
      {err && (
        <p role="alert" className="text-xs text-danger">
          {err}
        </p>
      )}
      {!address ? (
        <p className="text-xs text-fg-faint">Connect a wallet to forecast.</p>
      ) : (
        tx.blocker && <p className="text-xs text-warn">{tx.blocker}</p>
      )}
      <Button type="submit" variant="gold" size="lg" disabled={!address || tx.busy || !!tx.blocker} className="w-full">
        {tx.busy ? 'Submitting…' : 'Sign forecast'}
      </Button>
      <TxStatusLine tx={tx} />
      <VirtualPointsNote />
    </form>
  );
}

export function ClaimButton({ m }: { m: MarketView }) {
  const tx = useTxRunner();
  const isSettled = m.status === 'Resolved' || m.status === 'Void';
  if (!m.myPrediction || m.myPrediction.claimed || !isSettled) return null;
  return (
    <div className="space-y-1">
      <Button variant="gold" disabled={tx.busy || !!tx.blocker} onClick={() => void tx.run(`Claim market #${m.id}`, (ctx, p) => arena.claim(ctx, m.id, p))}>
        {m.status === 'Void' ? 'Claim refund' : 'Claim result'}
      </Button>
      <TxStatusLine tx={tx} />
    </div>
  );
}

/**
 * Permissionless settlement: any wallet can ask the contract to resolve a round after its observation
 * time. The caller only pays the network fee; the contract reads the oracles itself.
 */
export function ResolveButton({ m }: { m: MarketView }) {
  const tx = useTxRunner();
  const now = useNow(5000);
  const due = (m.phase === 'Awaiting resolution' || m.phase === 'Disputed') && now !== null && now >= m.resolveAt;
  if (!due) return null;
  return (
    <div className="space-y-1">
      <Button variant="secondary" size="sm" disabled={tx.busy || !!tx.blocker} title={tx.blocker ?? undefined} onClick={() => void tx.run(`Resolve market #${m.id}`, (ctx, p) => arena.resolve(ctx, m.id, p))}>
        Resolve now (permissionless)
      </Button>
      <p className="text-xs text-fg-faint">Anyone may trigger settlement; the contract reads the oracle price for {fmtDate(m.resolveAt)} itself. A local operator worker may also resolve it, but browsing never submits a transaction.</p>
      <TxStatusLine tx={tx} />
    </div>
  );
}

/** Permissionless: open the next round of a template whose previous round has closed. */
export function OpenRoundButton({ templateId, label }: { templateId: number; label: string }) {
  const tx = useTxRunner();
  const open = () => {
    if (!window.confirm(`Open the next ${label} round? The contract will capture a fresh Reflector price as its opening reference. You will be asked to sign the Testnet transaction in your wallet.`)) return;
    void tx.run(`Open next ${label} round`, (ctx, p) => arena.openRound(ctx, templateId, p));
  };
  return (
    <span className="inline-flex flex-col gap-1">
      <Button variant="secondary" size="sm" disabled={tx.busy || !!tx.blocker} title={tx.blocker ?? 'Opens the next round; the contract reads the opening reference from Reflector itself.'} onClick={open}>
        Open next round
      </Button>
      <TxStatusLine tx={tx} />
    </span>
  );
}

// ---------------------------------------------------------------- create market

type MarketErrors = Partial<Record<'strike' | 'close' | 'resolve', string>>;

export function validateMarket(strike: string, closeIn: string, resolveIn: string): MarketErrors {
  const e: MarketErrors = {};
  const strikeUsd = Number(strike);
  const c = Number(closeIn);
  const r = Number(resolveIn);
  if (!strike.trim()) e.strike = 'Enter a strike price in USD.';
  else if (!(strikeUsd > 0) || !Number.isFinite(strikeUsd)) e.strike = 'Strike must be a number above zero.';
  if (!/^\d+$/.test(closeIn.trim()) || c < 1) e.close = 'Whole minutes, at least 1.';
  if (!/^\d+$/.test(resolveIn.trim())) e.resolve = 'Whole minutes.';
  else if (!e.close && r <= c) e.resolve = 'Must be after the close time.';
  return e;
}

export function CreateMarketForm({ missions }: { missions: MissionView[] }) {
  const [asset, setAsset] = useState<'ETH' | 'BTC'>('ETH');
  const [comparator, setComparator] = useState<'Above' | 'Below'>('Above');
  const [strike, setStrike] = useState('');
  const [closeIn, setCloseIn] = useState('30');
  const [resolveIn, setResolveIn] = useState('35');
  const [missionId, setMissionId] = useState('');
  const [errors, setErrors] = useState<MarketErrors>({});
  const [state, setState] = useState<{ busy: boolean; error?: string; forbidden?: boolean; ok?: { marketId: number; tx?: string } }>({ busy: false });
  const uid = useId();

  const submit = async () => {
    if (state.busy) return;
    const errs = validateMarket(strike, closeIn, resolveIn);
    setErrors(errs);
    if (Object.keys(errs).length) return setState({ busy: false });
    setState({ busy: true });
    try {
      const res = await apiPost<{ marketId: number; tx: string }>('/api/markets', {
        asset,
        comparator,
        strikeUsd: Number(strike),
        closeInMinutes: Number(closeIn),
        resolveInMinutes: Number(resolveIn),
        ...(missionId ? { missionId: Number(missionId) } : {}),
      });
      setState({ busy: false, ok: { marketId: res.marketId, tx: typeof res.tx === 'string' ? res.tx : undefined } });
      toast({ tone: 'ok', title: `Market #${res.marketId} created`, body: 'Confirmed on Stellar testnet.', href: { url: `/arena/${res.marketId}`, label: 'Open market' } });
      await syncAndRefresh();
    } catch (e) {
      setState({ busy: false, error: actionErrorMessage(e), forbidden: e instanceof ApiError && e.status === 403 });
    }
  };

  const field = (k: keyof MarketErrors) => ({ 'aria-invalid': errors[k] ? true : undefined, 'aria-describedby': errors[k] ? `${uid}${k}-err` : undefined });

  return (
    <form
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      data-testid="create-market-form"
    >
      <FormField id={`${uid}a`} label="Asset">
        <select id={`${uid}a`} className="field" value={asset} onChange={(e) => setAsset(e.target.value as 'ETH' | 'BTC')}>
          <option value="ETH">ETH</option>
          <option value="BTC">BTC</option>
        </select>
      </FormField>
      <FormField id={`${uid}c`} label="YES if price is">
        <select id={`${uid}c`} className="field" value={comparator} onChange={(e) => setComparator(e.target.value as 'Above' | 'Below')}>
          <option value="Above">Above strike</option>
          <option value="Below">Below strike</option>
        </select>
      </FormField>
      <FormField id={`${uid}strike`} label="Strike (USD)" error={errors.strike}>
        <input id={`${uid}strike`} name="strike" className="field num" inputMode="decimal" placeholder="e.g. 3500" value={strike} onChange={(e) => setStrike(e.target.value)} {...field('strike')} />
      </FormField>
      <FormField id={`${uid}m`} label="Mission (optional)">
        <select id={`${uid}m`} className="field" value={missionId} onChange={(e) => setMissionId(e.target.value)}>
          <option value="">No mission</option>
          {missions.map((mi) => (
            <option key={mi.id} value={mi.id}>
              #{mi.id} {mi.title}
            </option>
          ))}
        </select>
      </FormField>
      <FormField id={`${uid}close`} label="Closes in (minutes)" error={errors.close}>
        <input id={`${uid}close`} name="close" className="field num" inputMode="numeric" value={closeIn} onChange={(e) => setCloseIn(e.target.value)} {...field('close')} />
      </FormField>
      <FormField id={`${uid}resolve`} label="Resolves in (minutes)" error={errors.resolve}>
        <input id={`${uid}resolve`} name="resolve" className="field num" inputMode="numeric" value={resolveIn} onChange={(e) => setResolveIn(e.target.value)} {...field('resolve')} />
      </FormField>
      <div className="space-y-3 sm:col-span-2 lg:col-span-3">
        <div className="inset px-4 py-3 text-sm">
          <p className="text-xs font-semibold text-fg-faint">Preview</p>
          <p className="mt-0.5 font-display text-[1.0625rem] font-medium text-navy">
            “Will {asset} be {comparator.toLowerCase()} ${strike.trim() || 'X'} at resolve time?”
          </p>
          <p className="mt-1 text-xs text-fg-faint">
            Resolved on-chain only when Reflector Pulse and RedStone agree. The server creates it with the arena admin key (operator only) and validates the inputs again.
          </p>
        </div>
        <Button type="submit" variant="secondary" loading={state.busy}>
          {state.busy ? 'Creating on testnet…' : 'Create market'}
        </Button>
        {state.error && (
          <Callout tone={state.forbidden ? 'warn' : 'danger'} role="alert" title={state.forbidden ? 'Restricted action' : 'Could not create the market'}>
            {state.error}
          </Callout>
        )}
        {state.ok && (
          <p role="status" className="text-sm text-ok">
            Market #{state.ok.marketId} created.{' '}
            <Link className="link" href={`/arena/${state.ok.marketId}`}>
              Open it
            </Link>
            {state.ok.tx && (
              <>
                {' '}
                · <ExtLink href={links.stellarTx(state.ok.tx)}>tx ↗</ExtLink>
              </>
            )}
          </p>
        )}
      </div>
    </form>
  );
}
