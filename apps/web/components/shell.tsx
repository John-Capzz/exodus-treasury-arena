'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense, useId, useLayoutEffect, useState, type ReactNode } from 'react';
import { useOrbit } from '@/lib/config';
import { useWallet } from '@/lib/wallet';
import { useTxLog } from '@/lib/tx';
import { links, shortAddr } from '@/lib/format';
import { Button, cx, ExtLink } from './ui';

export const NAV = [
  { href: '/command', label: 'Command' },
  { href: '/arena', label: 'Arena' },
  { href: '/agents', label: 'Agents' },
  { href: '/proposals', label: 'Proposals' },
  { href: '/treasury', label: 'Treasury' },
  { href: '/crosschain', label: 'Cross-chain' },
  { href: '/leaderboard', label: 'Leaderboard' },
  { href: '/activity', label: 'Activity' },
  { href: '/settings', label: 'Settings' },
];

function linkCls(active: boolean) {
  return cx(
    'rounded-md px-2.5 py-1.5 text-sm transition-colors',
    active ? 'bg-ink-750 text-fg' : 'text-fg-muted hover:bg-ink-800 hover:text-fg',
  );
}

function NavLinksActive({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <>
      {NAV.map((n) => {
        const active = pathname === n.href || pathname.startsWith(n.href + '/');
        return (
          <Link key={n.href} href={n.href} className={linkCls(active)} aria-current={active ? 'page' : undefined} onNavigate={onNavigate}>
            {n.label}
          </Link>
        );
      })}
    </>
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Suspense
      fallback={NAV.map((n) => (
        <Link key={n.href} href={n.href} className={linkCls(false)}>
          {n.label}
        </Link>
      ))}
    >
      <NavLinksActive onNavigate={onNavigate} />
    </Suspense>
  );
}

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2" aria-label="ORBIT home">
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden>
        <circle cx="16" cy="16" r="4.5" fill="#e7e9ee" />
        <ellipse cx="16" cy="16" rx="13" ry="6.5" fill="none" stroke="#8f98a7" strokeWidth="1.3" transform="rotate(-25 16 16)" />
        <circle cx="27.2" cy="10.6" r="2" fill="#cfae6a" />
      </svg>
      <span className="font-display text-[15px] font-semibold tracking-[0.22em] text-fg">ORBIT</span>
    </Link>
  );
}

export function TreasurySelector({ compact }: { compact?: boolean }) {
  const { treasuries, treasuryId, selectTreasury } = useOrbit();
  const id = useId();
  if (treasuries.length === 0) return null;
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className={compact ? 'sr-only' : 'eyebrow'}>
        Treasury
      </label>
      <select id={id} className="field max-w-[13rem] py-1 text-xs" value={treasuryId ?? ''} onChange={(e) => selectTreasury(e.target.value)}>
        {treasuries.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name} · {shortAddr(t.id, 4)}
          </option>
        ))}
      </select>
    </div>
  );
}

export function WalletButton() {
  const w = useWallet();
  if (w.address) {
    return (
      <Link href="/settings" className="inline-flex items-center gap-2 rounded-lg border border-edge bg-ink-800 px-2.5 py-1.5 text-xs hover:border-silver-dim" title={w.address}>
        <span aria-hidden className={cx('size-1.5 rounded-full', w.wrongNetwork ? 'bg-danger' : 'bg-ok')} />
        <span className="num">{shortAddr(w.address, 4)}</span>
        <span className="sr-only">Connected wallet. Open settings.</span>
      </Link>
    );
  }
  return (
    <Button size="sm" variant="gold" onClick={() => void w.connect()} disabled={w.connecting}>
      {w.connecting ? 'Connecting…' : 'Connect wallet'}
    </Button>
  );
}

function NetworkBadge() {
  return (
    <span className="hidden items-center gap-1.5 rounded-md border border-line px-2 py-1 text-[11px] font-medium text-silver sm:inline-flex">
      <span aria-hidden className="size-1.5 rounded-full bg-silver" />
      Stellar Testnet
    </span>
  );
}

function Banners() {
  const w = useWallet();
  const { configError, retryConfig } = useOrbit();
  return (
    <div aria-live="polite">
      {configError && (
        <div role="alert" className="border-b border-danger/30 bg-danger-dim/40 px-4 py-2 text-xs text-fg sm:px-6">
          <span className="font-medium text-danger">API unavailable.</span> Network configuration could not be loaded ({configError}). Pages show live data only when the ORBIT API is running.{' '}
          <button className="underline" onClick={retryConfig}>
            Retry
          </button>
        </div>
      )}
      {w.error && (
        <div role="alert" className="border-b border-danger/30 bg-danger-dim/40 px-4 py-2 text-xs sm:px-6">
          <span className="font-medium text-danger">Wallet:</span> {w.error}
        </div>
      )}
      {w.wrongNetwork && (
        <div role="alert" className="border-b border-danger/30 bg-danger-dim/50 px-4 py-2 text-xs sm:px-6">
          <span className="font-medium text-danger">Wrong network.</span> Your wallet is not on Stellar Testnet ({w.walletPassphrase}). Switch the wallet to Testnet; signing is blocked until you do.
        </div>
      )}
      {w.address && w.accountStatus === 'unfunded' && (
        <div className="border-b border-warn/30 bg-warn-dim/40 px-4 py-2 text-xs sm:px-6">
          <span className="font-medium text-warn">Account not funded on testnet.</span> Open{' '}
          <ExtLink href={links.friendbot(w.address)}>Friendbot for {shortAddr(w.address)}</ExtLink> to get test XLM, then{' '}
          <button className="underline" onClick={w.recheckAccount}>
            check again
          </button>
          .
        </div>
      )}
    </div>
  );
}

function TxToasts() {
  const { records, dismiss } = useTxLog();
  const visible = records.slice(0, 3);
  return (
    <div className="pointer-events-none fixed right-3 bottom-3 z-50 flex w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-2" aria-live="polite" role="status">
      {visible.map((r) => (
        <div key={r.id} className="pointer-events-auto card border-edge bg-ink-800 p-3 text-xs shadow-lg shadow-black/40">
          <div className="flex items-start justify-between gap-2">
            <p className="font-medium text-fg">{r.label}</p>
            <button onClick={() => dismiss(r.id)} className="text-fg-faint hover:text-fg" aria-label="Dismiss">
              ×
            </button>
          </div>
          <p className={cx('mt-1', r.phase === 'error' ? 'text-danger' : r.phase === 'confirmed' ? 'text-ok' : 'text-warn')}>
            {r.phase === 'simulating' && 'Simulating against the contract…'}
            {r.phase === 'signing' && 'Waiting for your wallet signature…'}
            {r.phase === 'submitted' && 'Submitted — awaiting ledger confirmation…'}
            {r.phase === 'confirmed' && 'Confirmed on Stellar testnet.'}
            {r.phase === 'error' && r.error}
          </p>
          {r.hash && (
            <p className="mt-1">
              <ExtLink href={links.stellarTx(r.hash)} className="num">
                {shortAddr(r.hash, 8)} ↗
              </ExtLink>
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => () => setOpen(false), []);
  return (
    <div className="flex min-h-full flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-ink-800 focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b border-line bg-ink-900/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[90rem] items-center gap-4 px-4 sm:px-6">
          <Logo />
          <nav aria-label="Main" className="hidden flex-1 items-center gap-0.5 xl:flex">
            <NavLinks />
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <NetworkBadge />
            <div className="hidden md:block">
              <TreasurySelector compact />
            </div>
            <WalletButton />
            <button
              className="rounded-md border border-edge p-1.5 text-fg-muted xl:hidden"
              aria-expanded={open}
              aria-controls="mobile-nav"
              aria-label={open ? 'Close menu' : 'Open menu'}
              onClick={() => setOpen((o) => !o)}
            >
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                <path d={open ? 'M4 4l10 10M14 4L4 14' : 'M3 5h12M3 9h12M3 13h12'} stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
          </div>
        </div>
        {open && (
          <nav id="mobile-nav" aria-label="Main mobile" className="border-t border-line px-4 py-3 xl:hidden">
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
              <NavLinks onNavigate={() => setOpen(false)} />
            </div>
            <div className="mt-3 md:hidden">
              <TreasurySelector />
            </div>
          </nav>
        )}
      </header>
      <Banners />
      <main id="main" className="mx-auto w-full max-w-[90rem] flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
      <footer className="border-t border-line px-4 py-5 text-xs text-fg-faint sm:px-6">
        <div className="mx-auto flex max-w-[90rem] flex-col gap-1 sm:flex-row sm:justify-between">
          <p>ORBIT · Stellar testnet only · Arena points are virtual and non-redeemable.</p>
          <p>People predict · Agents strategise · Humans govern · Contracts enforce · Blockchains execute</p>
        </div>
      </footer>
      <TxToasts />
    </div>
  );
}
