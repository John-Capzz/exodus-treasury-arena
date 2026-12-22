'use client';

import { useState } from 'react';
import type { PolicyView, TreasuryView } from '@exodus-arena/core/view-types';
import { treasury as tc } from '@/lib/contracts';
import { domainName, fmtDuration, fmtUsdc, links, pct, toBigInt, ZERO } from '@/lib/format';
import { useTxRunner } from '@/lib/tx';
import { Icon } from './glyphs';
import { OwnerGate, useIsOwner } from './proposals';
import { TxStatusLine } from './tx-status';
import { Button, ConfirmModal, cx, ExtLink } from './ui';

export function PauseControl({ t }: { t: TreasuryView }) {
  const isOwner = useIsOwner(t.owner);
  const tx = useTxRunner();
  const [ask, setAsk] = useState(false);
  return (
    <div className="flex flex-col items-start gap-2">
      {t.paused ? (
        <Button size="sm" variant="ok" disabled={!isOwner || tx.busy || !!tx.blocker} onClick={() => void tx.run('Unpause treasury', (ctx, p) => tc.unpause(ctx, t.id, p))}>
          Unpause treasury
        </Button>
      ) : (
        <Button size="sm" variant="danger" disabled={!isOwner || tx.busy || !!tx.blocker} onClick={() => setAsk(true)}>
          <Icon name="lock" size={15} />
          Emergency pause
        </Button>
      )}
      <OwnerGate isOwner={isOwner} blocker={tx.blocker} action="pause or unpause" />
      <TxStatusLine tx={tx} />
      <ConfirmModal
        open={ask}
        onClose={() => setAsk(false)}
        onConfirm={() => void tx.run('Emergency pause', (ctx, p) => tc.pause(ctx, t.id, p))}
        title="Pause the treasury?"
        confirmLabel="Sign pause"
        variant="danger"
      >
        <p>Pausing is enforced by the contract: every new proposal and every execution is rejected until you unpause. Withdrawals to the owner keep working.</p>
      </ConfirmModal>
    </div>
  );
}

export function availableToday(t: TreasuryView): bigint {
  const a = toBigInt(t.policy.dailyLimit) - toBigInt(t.spentToday);
  return a > ZERO ? a : ZERO;
}

/** a / b as a 0..100 float, safe for bigint stroop values. */
function ratio(a: bigint, b: bigint): number {
  if (b <= ZERO) return 0;
  return Math.max(0, Math.min(100, Number((a * BigInt(10000)) / b) / 100));
}

/** Ring meter for the daily limit: how much of today's allowance is used. */
export function DailyRing({ used, size = 132 }: { used: number; size?: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, used));
  const color = p >= 90 ? '#a23b2c' : p >= 60 ? '#b58325' : '#3f7a58';
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="meter" aria-label="Daily limit used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p)}>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={r} fill="none" stroke="#ece7da" strokeWidth="11" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={`${(p / 100) * c} ${c}`}
          className="transition-[stroke-dasharray] duration-700 ease-[var(--ease-out-expo)]"
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <p className="figure text-[1.625rem] text-navy">{p.toFixed(0)}%</p>
          <p className="text-[0.6875rem] font-semibold text-fg-faint">used today</p>
        </div>
      </div>
    </div>
  );
}

/**
 * The approval ladder: where a given amount lands under the policy.
 * 0 → threshold auto-approves, threshold → cap needs the owner, above the cap the Guardian rejects.
 * With `amount`, a pin marks where that proposal sits.
 */
export function LimitsScale({ policy, amount, className }: { policy: Pick<PolicyView, 'maxPerTx' | 'approvalThreshold'>; amount?: string; className?: string }) {
  const cap = toBigInt(policy.maxPerTx);
  const thr = toBigInt(policy.approvalThreshold);
  const amt = amount !== undefined ? toBigInt(amount) : null;
  // Scale end: 25% past the cap, or past the amount if it is larger.
  const base = cap > ZERO ? cap : BigInt(1);
  let end = (base * BigInt(5)) / BigInt(4);
  if (amt !== null && amt > end) end = (amt * BigInt(11)) / BigInt(10);
  const thrP = ratio(thr, end);
  const capP = ratio(cap, end);
  const amtP = amt !== null ? ratio(amt, end) : null;
  const zone = amt === null ? null : amt > cap ? 'reject' : amt > thr ? 'owner' : 'auto';
  return (
    <div className={className}>
      <div className={cx('relative', amtP !== null ? 'pt-9' : 'pt-1')}>
        {amtP !== null && (
          <div className="absolute top-0 -translate-x-1/2" style={{ left: `${Math.min(97, Math.max(3, amtP))}%` }}>
            <span
              className={cx(
                'block rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold whitespace-nowrap text-[#f4f1e8] shadow-[var(--shadow-soft)]',
                zone === 'reject' ? 'bg-danger' : zone === 'owner' ? 'bg-[#8c6216]' : 'bg-ok',
              )}
            >
              <span className="num">{fmtUsdc(amt!)}</span>
            </span>
            <span aria-hidden className="mx-auto block h-3 w-0.5 bg-navy/60" />
          </div>
        )}
        <div className="flex h-3.5 overflow-hidden rounded-full" aria-hidden>
          <span className="h-full bg-mint" style={{ width: `${thrP}%` }} />
          <span className="h-full bg-[#b58325]" style={{ width: `${Math.max(0, capP - thrP)}%` }} />
          <span className="h-full flex-1 bg-danger/70 [background-image:repeating-linear-gradient(135deg,transparent_0_5px,rgb(255_255_255/0.35)_5px_9px)]" />
        </div>
        <div className="relative mt-1.5 h-5 text-[0.6875rem] font-semibold text-fg-faint" aria-hidden>
          <span className="absolute left-0">0</span>
          {thr > ZERO && thrP < capP - 8 && (
            <span className="num absolute -translate-x-1/2" style={{ left: `${thrP}%` }}>
              {fmtUsdc(thr)}
            </span>
          )}
          <span className="num absolute -translate-x-1/2" style={{ left: `${capP}%` }}>
            {fmtUsdc(cap)}
          </span>
        </div>
      </div>
      <ul className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
        <li className={cx('flex items-start gap-2 rounded-xl px-2.5 py-2', zone === 'auto' ? 'bg-mint-soft ring-1 ring-ok/30' : 'bg-ivory')}>
          <span aria-hidden className="mt-1 size-2 shrink-0 rounded-full bg-mint" />
          <span>
            <span className="block font-semibold text-navy">Auto-approved</span>
            <span className="text-fg-faint">
              up to <span className="num">{fmtUsdc(thr)}</span> USDC
            </span>
          </span>
        </li>
        <li className={cx('flex items-start gap-2 rounded-xl px-2.5 py-2', zone === 'owner' ? 'bg-warn-dim ring-1 ring-warn/30' : 'bg-ivory')}>
          <span aria-hidden className="mt-1 size-2 shrink-0 rounded-full bg-[#b58325]" />
          <span>
            <span className="block font-semibold text-navy">Needs the owner</span>
            <span className="text-fg-faint">
              above <span className="num">{fmtUsdc(thr)}</span>, up to <span className="num">{fmtUsdc(cap)}</span>
            </span>
          </span>
        </li>
        <li className={cx('flex items-start gap-2 rounded-xl px-2.5 py-2', zone === 'reject' ? 'bg-danger-dim ring-1 ring-danger/30' : 'bg-ivory')}>
          <span aria-hidden className="mt-1 size-2 shrink-0 rounded-full bg-danger" />
          <span>
            <span className="block font-semibold text-navy">Rejected on-chain</span>
            <span className="text-fg-faint">
              above the <span className="num">{fmtUsdc(cap)}</span> cap
            </span>
          </span>
        </li>
      </ul>
      <p className="sr-only">
        Proposals up to {fmtUsdc(thr)} USDC are auto-approved; above that, up to the {fmtUsdc(cap)} USDC per-transaction cap, they need the owner; above the cap the Guardian rejects them.
        {amt !== null && ` This proposal is ${fmtUsdc(amt)} USDC.`}
      </p>
    </div>
  );
}

/** Balance, daily headroom and the active on-chain policy. */
export function TreasuryStats({ t, showPause = true }: { t: TreasuryView; showPause?: boolean }) {
  const spent = toBigInt(t.spentToday);
  const limit = toBigInt(t.policy.dailyLimit);
  const used = pct(spent, limit);
  const avail = availableToday(t);
  return (
    <section className="card overflow-hidden" data-tour="treasury" aria-labelledby="treasury-h">
      <div className="grid md:grid-cols-[1.05fr_1fr]">
        {/* Balance: the cobalt planet */}
        <div className="panel-cobalt relative overflow-hidden rounded-none p-6 shadow-none sm:p-7">
          <svg aria-hidden viewBox="0 0 200 200" className="pointer-events-none absolute -right-14 -bottom-16 size-56 opacity-90">
            <ellipse cx="100" cy="100" rx="96" ry="34" fill="none" stroke="#fff" strokeOpacity="0.22" strokeWidth="1.5" transform="rotate(-20 100 100)" />
            <circle cx="100" cy="100" r="44" fill="#fff" fillOpacity="0.1" />
            <circle cx="100" cy="100" r="30" fill="#fff" fillOpacity="0.12" />
            <circle cx="186" cy="70" r="7" fill="#a7742f" />
          </svg>
          <div className="relative">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="treasury-h" className="text-sm font-medium text-[#f4f1e8]/80">
                Treasury balance
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-[#f4f1e8]">
                <span aria-hidden className={cx('size-2 rounded-full', t.paused ? 'bg-[#b9875a]' : 'bg-[#b3cfbb]')} />
                {t.paused ? 'Paused' : 'Guardian active'}
              </span>
            </div>
            <p className="figure mt-4 text-[2.75rem] text-[#f4f1e8] sm:text-[3.25rem]">
              {fmtUsdc(t.balance)}
              <span className="ml-2 font-sans text-base font-semibold tracking-normal text-[#f4f1e8]/70">USDC</span>
            </p>
            <p className="mt-2 text-sm text-[#f4f1e8]/75">Testnet USDC held by the treasury contract on Stellar.</p>
            <a
              href={t.explorerUrl || links.stellarContract(t.id)}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-[0.8125rem] font-semibold text-[#f4f1e8] transition-colors hover:bg-white/25"
            >
              {t.name} on Stellar Expert <span aria-hidden>↗</span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </div>
        </div>

        {/* Today's allowance */}
        <div className="flex items-center gap-5 p-6 sm:p-7">
          <DailyRing used={used} />
          <div className="min-w-0">
            <p className="text-sm font-medium text-fg-muted">Available today</p>
            <p className={cx('figure mt-1.5 text-[2rem]', avail === ZERO ? 'text-danger' : 'text-navy')}>
              {fmtUsdc(avail)}
              <span className="ml-1.5 font-sans text-sm font-semibold tracking-normal text-fg-faint">USDC</span>
            </p>
            <p className="mt-2 text-xs leading-relaxed text-fg-faint">
              <span className="num">{fmtUsdc(t.spentToday)}</span> spent of a <span className="num">{fmtUsdc(t.policy.dailyLimit)}</span> daily limit · resets 00:00 UTC
            </p>
          </div>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-4">
        {[
          { k: 'Max per transaction', v: <span className="num">{fmtUsdc(t.policy.maxPerTx)}</span>, icon: 'shield' as const },
          { k: 'Owner approval above', v: <span className="num">{fmtUsdc(t.policy.approvalThreshold)}</span>, icon: 'approve' as const },
          { k: 'Allowed chains', v: t.policy.allowedDomains.map(domainName).join(', ') || '—', icon: 'bridge' as const },
          {
            k: 'Policy',
            v: (
              <>
                <span className="num">v{t.policy.version}</span>
                <span className="font-normal text-fg-faint"> · {t.policy.minIntervalSecs > 0 ? `${fmtDuration(t.policy.minIntervalSecs)} interval` : 'no interval'}</span>
              </>
            ),
            icon: 'gear' as const,
          },
        ].map((it) => (
          <div key={it.k} className="min-w-0 bg-paper px-5 py-4 sm:px-6">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-fg-faint">
              <Icon name={it.icon} size={14} />
              {it.k}
            </dt>
            <dd className="mt-1 text-[0.9375rem] font-semibold break-words text-navy">{it.v}</dd>
          </div>
        ))}
      </dl>

      {showPause && (
        <div className="flex flex-col gap-3 border-t border-line bg-ivory/60 px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-6">
          <p className="max-w-md text-xs text-fg-faint">
            {t.paused
              ? 'The contract is rejecting every new proposal and execution until the owner unpauses. Withdrawals to the owner still work.'
              : 'Emergency stop: the contract rejects every proposal and execution while paused.'}{' '}
            <ExtLink href={links.stellarContract(t.id)}>Contract ↗</ExtLink>
          </p>
          <PauseControl t={t} />
        </div>
      )}
    </section>
  );
}
