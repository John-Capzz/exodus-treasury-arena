'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import type { ForecasterView, MarketView, MissionView } from '@orbit/core/view-types';
import { actionErrorMessage, ApiError, apiPost, syncAndRefresh } from '@/lib/api';
import { toast } from '@/lib/toast';
import { arena } from '@/lib/contracts';
import { fmtNum, fmtUsd, links } from '@/lib/format';
import { useTxRunner } from '@/lib/tx';
import { useApi } from '@/lib/use-api';
import { useWallet } from '@/lib/wallet';
import { MarketStatusChip } from './status';
import { TxStatusLine } from './proposals';
import { Button, Callout, Chip, cx, ExtLink, FormField } from './ui';
import { Countdown } from './time';

/** Two separate bars: share of committed points vs share of participants. */
export function MarketBars({ m }: { m: MarketView }) {
  const s = m.stats;
  const none = s.participants === 0;
  return (
    <div className="space-y-2.5">
      <Bar label="% of points" yes={s.pointsYesPct} none={none} detail={`${fmtNum(s.yesPoints)} YES · ${fmtNum(s.noPoints)} NO points`} />
      <Bar label="% of participants" yes={s.participantsYesPct} none={none} detail={`${s.yesCount} YES · ${s.noCount} NO forecasters`} thin />
    </div>
  );
}

function Bar({ label, yes, none, detail, thin }: { label: string; yes: number; none: boolean; detail: string; thin?: boolean }) {
  const y = Math.max(0, Math.min(100, yes));
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-fg-muted">{label}</span>
        <span className="num text-fg-faint">{none ? 'no forecasts yet' : `YES ${y.toFixed(1)}% · NO ${(100 - y).toFixed(1)}%`}</span>
      </div>
      <div
        className={cx('flex w-full overflow-hidden rounded-sm bg-ink-700', thin ? 'h-1.5' : 'h-2.5')}
        role="img"
        aria-label={none ? `${label}: no forecasts yet` : `${label}: YES ${y.toFixed(1)} percent, NO ${(100 - y).toFixed(1)} percent. ${detail}`}
      >
        {!none && (
          <>
            <div className="h-full bg-ok/80" style={{ width: `${y}%` }} />
            <div className="h-full bg-danger/70" style={{ width: `${100 - y}%` }} />
          </>
        )}
      </div>
      <p className="mt-0.5 text-xs text-fg-faint">{detail}</p>
    </div>
  );
}

export function SignalStrip({ m }: { m: MarketView }) {
  const s = m.stats;
  return (
    <dl className="grid grid-cols-3 gap-2 text-xs">
      <div>
        <dt className="text-fg-faint">Consensus</dt>
        <dd className={cx('font-semibold', s.consensus === 'YES' ? 'text-ok' : s.consensus === 'NO' ? 'text-danger' : 'text-silver')}>{s.participants ? s.consensus : '—'}</dd>
      </div>
      <div>
        <dt className="text-fg-faint" title="How strongly committed points agree. Not a probability.">
          Confidence
        </dt>
        <dd className="num text-fg">{s.participants ? `${s.confidence.toFixed(0)}/100` : '—'}</dd>
      </div>
      <div>
        <dt className="text-fg-faint">Disagreement</dt>
        <dd className="num text-fg">{s.participants ? `${s.disagreement.toFixed(0)}/100` : '—'}</dd>
      </div>
      <p className="col-span-3 -mt-1 text-xs text-fg-faint">Confidence = agreement strength among committed points, not a probability.</p>
    </dl>
  );
}

export function MarketCard({ m, mission }: { m: MarketView; mission?: MissionView }) {
  return (
    <article className="card card-interactive flex flex-col p-5">
      <header className="mb-3 flex items-start justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <MarketStatusChip status={m.status} />
          <Chip tone="neutral">{m.asset}</Chip>
          {mission && <Chip tone="gold">{mission.title}</Chip>}
        </div>
        <span className="num shrink-0 text-xs text-fg-faint">#{m.id}</span>
      </header>
      <h3 className="text-[15px] font-semibold leading-snug text-fg">
        <Link href={`/arena/${m.id}`} className="transition-colors hover:text-champagne">
          {m.question}
        </Link>
      </h3>
      <p className="mt-1 text-xs text-fg-muted">
        Strike {fmtUsd(m.strikeUsd)} · {m.comparator === 'Above' ? 'YES if above' : 'YES if below'}
      </p>
      <div className="mt-4">
        <MarketBars m={m} />
      </div>
      <div className="mt-4">
        <SignalStrip m={m} />
      </div>
      <footer className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-fg-muted">
        <span>
          {m.stats.participants} participant{m.stats.participants === 1 ? '' : 's'} · {fmtNum(m.stats.yesPoints + m.stats.noPoints)} pts
        </span>
        <span>
          {m.status === 'Open' ? (
            <>
              closes in <Countdown to={m.close} past="closing" />
            </>
          ) : m.status === 'Closed' ? (
            <>
              resolves <Countdown to={m.resolveAt} prefix="in" past="now (pending oracles)" />
            </>
          ) : m.outcome !== null ? (
            <>
              outcome <span className={m.outcome ? 'text-ok' : 'text-danger'}>{m.outcome ? 'YES' : 'NO'}</span>
            </>
          ) : (
            m.status
          )}
        </span>
      </footer>
      {m.myPrediction && (
        <p className="mt-2 text-xs text-gold">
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
export function PlayerPanel() {
  const { address, me } = usePlayer();
  const wallet = useWallet();
  const tx = useTxRunner();
  if (!address) {
    return (
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-fg-muted">Connect a Stellar testnet wallet to register and forecast. Browsing needs no wallet.</p>
        <Button variant="gold" size="sm" onClick={() => void wallet.connect()} disabled={wallet.connecting}>
          Connect wallet
        </Button>
      </div>
    );
  }
  const registered = me.data !== undefined && me.data !== null;
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="text-sm">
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
          <p className="text-fg-muted">
            <span className="num text-gold">{fmtNum(me.data!.points)}</span> virtual points available · <span className="num">{fmtNum(me.data!.xp)}</span> XP · {me.data!.rank}
          </p>
        ) : (
          <p className="text-fg-muted">Register once to receive 1,000 virtual, non-redeemable points.</p>
        )}
        <TxStatusLine tx={tx} />
      </div>
      {!registered && (
        <Button
          size="sm"
          variant="gold"
          disabled={tx.busy || !!tx.blocker}
          title={tx.blocker ?? undefined}
          onClick={() => void tx.run('Register for the Arena', (ctx, p) => arena.register(ctx, p))}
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

  if (m.status !== 'Open') return null;
  if (m.myPrediction) {
    return (
      <p className="text-sm text-gold">
        You forecast {m.myPrediction.yes ? 'YES' : 'NO'} with {fmtNum(m.myPrediction.points)} points.
      </p>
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
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <fieldset>
        <legend className="label">Your forecast</legend>
        <div className="grid grid-cols-2 gap-2">
          {[true, false].map((v) => (
            <button
              key={String(v)}
              type="button"
              aria-pressed={side === v}
              onClick={() => setSide(v)}
              className={cx(
                'rounded-lg border px-3 py-2 text-sm font-semibold transition-colors',
                side === v ? (v ? 'border-ok bg-ok-dim text-ok' : 'border-danger bg-danger-dim text-danger') : 'border-edge bg-ink-900 text-fg-muted hover:text-fg',
              )}
            >
              {v ? 'YES' : 'NO'}
            </button>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor={id} className="label">
          Points to commit {available !== undefined && <span className="text-fg-faint">(available: {fmtNum(available)})</span>}
        </label>
        <input id={id} className="field num" inputMode="numeric" value={points} onChange={(e) => setPoints(e.target.value)} aria-invalid={err ? true : undefined} />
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
      <Button type="submit" variant="gold" disabled={!address || tx.busy || !!tx.blocker} className="w-full">
        {tx.busy ? 'Submitting…' : 'Sign forecast'}
      </Button>
      <TxStatusLine tx={tx} />
      <p className="text-xs text-fg-faint">Points are virtual and non-redeemable. Correct forecasts earn XP and points; ORBIT is not a betting product.</p>
    </form>
  );
}

export function ClaimButton({ m }: { m: MarketView }) {
  const tx = useTxRunner();
  const settled = m.status === 'Resolved' || m.status === 'Void';
  if (!m.myPrediction || m.myPrediction.claimed || !settled) return null;
  return (
    <div className="space-y-1">
      <Button variant="gold" disabled={tx.busy || !!tx.blocker} onClick={() => void tx.run(`Claim market #${m.id}`, (ctx, p) => arena.claim(ctx, m.id, p))}>
        {m.status === 'Void' ? 'Claim refund' : 'Claim result'}
      </Button>
      <TxStatusLine tx={tx} />
    </div>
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
      className="grid gap-4 sm:grid-cols-2"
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
      <div className="space-y-3 sm:col-span-2">
        <p className="text-xs text-fg-faint">
          Preview: <span className="text-fg-muted">“Will {asset} be {comparator.toLowerCase()} ${strike.trim() || 'X'} at resolve time?”</span> Resolved on-chain only when Reflector Pulse and RedStone agree.
          The server creates it with the arena admin key (operator only) and validates the inputs again.
        </p>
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
