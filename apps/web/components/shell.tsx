'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useOrbit } from '@/lib/config';
import { useWallet } from '@/lib/wallet';
import { useTxLog } from '@/lib/tx';
import { dismissToast, useToasts } from '@/lib/toast';
import { links, shortAddr } from '@/lib/format';
import { PHASE_TEXT } from './tx-status';
import { TourProvider, useTour } from './tour';
import { Button, Chip, CopyButton, cx, Dot, ExtLink, Spinner } from './ui';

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

function linkCls(active: boolean, mobile?: boolean) {
  return cx(
    'relative whitespace-nowrap rounded-lg text-sm font-medium transition-colors duration-150',
    mobile ? 'px-3 py-2.5' : 'px-2.5 py-1.5',
    active ? 'bg-ink-750 text-fg' : 'text-fg-muted hover:bg-ink-800/80 hover:text-fg',
  );
}

function NavLinksActive({ onNavigate, mobile }: { onNavigate?: () => void; mobile?: boolean }) {
  const pathname = usePathname();
  return (
    <>
      {NAV.map((n) => {
        const active = pathname === n.href || pathname.startsWith(n.href + '/');
        return (
          <Link key={n.href} href={n.href} className={linkCls(active, mobile)} aria-current={active ? 'page' : undefined} onNavigate={onNavigate}>
            {n.label}
          </Link>
        );
      })}
    </>
  );
}

function NavLinks({ onNavigate, mobile }: { onNavigate?: () => void; mobile?: boolean }) {
  return (
    <Suspense
      fallback={NAV.map((n) => (
        <Link key={n.href} href={n.href} className={linkCls(false, mobile)}>
          {n.label}
        </Link>
      ))}
    >
      <NavLinksActive onNavigate={onNavigate} mobile={mobile} />
    </Suspense>
  );
}

export function OrbitMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="4.5" fill="#eceef2" />
      <ellipse cx="16" cy="16" rx="13" ry="6.5" fill="none" stroke="#8f98a7" strokeWidth="1.3" transform="rotate(-25 16 16)" />
      <circle cx="27.2" cy="10.6" r="2" fill="#e2cfa6" />
    </svg>
  );
}

function Logo() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-lg" aria-label="ORBIT home">
      <OrbitMark />
      <span className="font-display text-[15px] font-semibold tracking-[0.24em] text-fg">ORBIT</span>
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
      <select id={id} className="field h-9 min-h-0 max-w-[12rem] py-1 text-[0.8125rem]" value={treasuryId ?? ''} onChange={(e) => selectTreasury(e.target.value)}>
        {treasuries.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name} · {shortAddr(t.id, 4)}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Wallet connect button; when connected, a menu with account, network, funding and owner status. */
export function WalletButton() {
  const w = useWallet();
  const { treasury } = useOrbit();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!w.address) {
    return (
      <Button size="sm" variant="gold" onClick={() => void w.connect()} loading={w.connecting} data-testid="wallet-connect">
        {w.connecting ? 'Connecting…' : 'Connect wallet'}
      </Button>
    );
  }
  const isOwner = !!treasury?.owner && treasury.owner === w.address;
  const tone = w.wrongNetwork ? 'danger' : w.accountStatus === 'unfunded' ? 'warn' : 'ok';
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className="inline-flex h-8 items-center gap-2 rounded-[var(--radius-control)] border border-edge bg-ink-800 px-3 text-[0.8125rem] transition-colors hover:border-silver-dim"
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="true"
        onClick={() => setOpen((o) => !o)}
        title={w.address}
        data-testid="wallet-menu"
      >
        <Dot tone={tone} />
        <span className="num">{shortAddr(w.address, 4)}</span>
        <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden className={cx('text-fg-faint transition-transform', open && 'rotate-180')}>
          <path d="M3 4.5l3 3 3-3" stroke="currentColor" strokeWidth="1.4" fill="none" />
        </svg>
        <span className="sr-only">Wallet menu</span>
      </button>
      {open && (
        <div id={menuId} className="card absolute right-0 z-50 mt-2 w-[min(20rem,calc(100vw-1.5rem))] animate-enter border-edge bg-ink-800 p-4 shadow-[0_24px_60px_rgb(0_0_0/0.5)]">
          <p className="eyebrow">Stellar account</p>
          <p className="mt-1 flex items-center justify-between gap-2">
            <ExtLink href={links.stellarAccount(w.address)} className="num text-sm">
              {shortAddr(w.address, 6)} ↗
            </ExtLink>
            <CopyButton value={w.address} />
          </p>
          <dl className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-fg-muted">Network</dt>
              <dd>{w.wrongNetwork ? <Chip tone="danger">Wrong network</Chip> : w.walletPassphrase ? <Chip tone="ok">Testnet</Chip> : <Chip tone="muted">not reported</Chip>}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-fg-muted">Account</dt>
              <dd>
                {w.accountStatus === 'funded' ? (
                  <Chip tone="ok">Funded</Chip>
                ) : w.accountStatus === 'unfunded' ? (
                  <ExtLink href={links.friendbot(w.address)} className="text-xs">
                    Fund with Friendbot ↗
                  </ExtLink>
                ) : w.accountStatus === 'checking' ? (
                  <span className="text-xs text-fg-faint">checking…</span>
                ) : (
                  <span className="text-xs text-fg-faint">unknown</span>
                )}
              </dd>
            </div>
            {treasury && (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-fg-muted">Treasury role</dt>
                <dd>{isOwner ? <Chip tone="gold">Owner</Chip> : <Chip tone="muted">Viewer</Chip>}</dd>
              </div>
            )}
          </dl>
          {w.wrongNetwork && <p className="mt-2 text-xs text-danger">Switch your wallet to Stellar Testnet. Signing is blocked until you do.</p>}
          <div className="mt-4 flex gap-2">
            <Link href="/settings" className="flex-1" onClick={() => setOpen(false)}>
              <span className="inline-flex h-8 w-full items-center justify-center rounded-[var(--radius-control)] border border-edge text-[0.8125rem] text-fg transition-colors hover:bg-ink-750">Settings</span>
            </Link>
            <Button
              size="sm"
              variant="danger"
              className="flex-1"
              onClick={() => {
                setOpen(false);
                void w.disconnect();
              }}
            >
              Disconnect
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function NetworkBadge() {
  return (
    <span className="hidden h-8 items-center gap-2 rounded-full border border-line px-3 text-xs font-medium text-silver 2xl:inline-flex" title="ORBIT runs on Stellar testnet and Base Sepolia only">
      <Dot tone="ok" />
      Testnet
    </span>
  );
}

function HelpButton() {
  const { start } = useTour();
  return (
    <button
      type="button"
      onClick={start}
      className="grid size-8 place-items-center rounded-full border border-edge text-sm font-semibold text-fg-muted transition-colors hover:border-silver-dim hover:text-fg"
      aria-label="Start the guided tour"
      title="Guided tour"
      data-testid="tour-help"
    >
      ?
    </button>
  );
}

function Banners() {
  const w = useWallet();
  const { configError, retryConfig } = useOrbit();
  const cls = 'border-b px-4 py-2.5 text-sm sm:px-6';
  return (
    <div aria-live="polite">
      {configError && (
        <div role="alert" className={cx(cls, 'border-danger/30 bg-danger-dim')}>
          <div className="mx-auto max-w-[90rem]">
            <span className="font-medium text-danger">API unavailable.</span> Network configuration could not be loaded ({configError}).{' '}
            <button className="link" onClick={retryConfig}>
              Retry
            </button>
          </div>
        </div>
      )}
      {w.error && (
        <div role="alert" className={cx(cls, 'border-danger/30 bg-danger-dim')}>
          <div className="mx-auto max-w-[90rem]">
            <span className="font-medium text-danger">Wallet:</span> {w.error}
          </div>
        </div>
      )}
      {w.wrongNetwork && (
        <div role="alert" className={cx(cls, 'border-danger/30 bg-danger-dim')}>
          <div className="mx-auto max-w-[90rem]">
            <span className="font-medium text-danger">Wrong network.</span> Your wallet is not on Stellar Testnet. Switch the wallet to Testnet; signing is blocked until you do.
          </div>
        </div>
      )}
      {w.address && w.accountStatus === 'unfunded' && (
        <div className={cx(cls, 'border-warn/25 bg-warn-dim')}>
          <div className="mx-auto max-w-[90rem]">
            <span className="font-medium text-warn">Account not funded on testnet.</span> Open <ExtLink href={links.friendbot(w.address)}>Friendbot for {shortAddr(w.address)}</ExtLink> to get free
            test XLM, then{' '}
            <button className="link" onClick={w.recheckAccount}>
              check again
            </button>
            .
          </div>
        </div>
      )}
    </div>
  );
}

function Toaster() {
  const { records, dismiss } = useTxLog();
  const toasts = useToasts();
  const visible = records.slice(0, 3);
  return (
    <div className="pointer-events-none fixed right-3 bottom-3 z-50 flex w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-2" aria-live="polite" role="status">
      {toasts.map((t) => (
        <div key={`t${t.id}`} className="card pointer-events-auto animate-enter border-edge bg-ink-800 p-4 text-sm shadow-[0_18px_40px_rgb(0_0_0/0.5)]">
          <div className="flex items-start justify-between gap-3">
            <p className={cx('flex items-center gap-2 font-medium', t.tone === 'danger' ? 'text-danger' : t.tone === 'ok' ? 'text-ok' : t.tone === 'warn' ? 'text-warn' : 'text-fg')}>{t.title}</p>
            <button onClick={() => dismissToast(t.id)} className="-mt-1 -mr-1 grid size-7 place-items-center rounded-md text-fg-faint hover:bg-ink-700 hover:text-fg" aria-label="Dismiss notification">
              ×
            </button>
          </div>
          {t.body && <p className="mt-1 text-[0.8125rem] text-fg-muted">{t.body}</p>}
          {t.href &&
            (t.href.external ? (
              <ExtLink href={t.href.url} className="mt-1.5 inline-block text-[0.8125rem]">
                {t.href.label} ↗
              </ExtLink>
            ) : (
              <Link href={t.href.url} className="link mt-1.5 inline-block text-[0.8125rem]">
                {t.href.label} →
              </Link>
            ))}
        </div>
      ))}
      {visible.map((r) => {
        const pending = r.phase === 'simulating' || r.phase === 'signing' || r.phase === 'submitted';
        return (
          <div key={r.id} className="card pointer-events-auto animate-enter border-edge bg-ink-800 p-4 text-sm shadow-[0_18px_40px_rgb(0_0_0/0.5)]" data-testid="tx-toast">
            <div className="flex items-start justify-between gap-3">
              <p className="font-medium text-fg">{r.label}</p>
              <button onClick={() => dismiss(r.id)} className="-mt-1 -mr-1 grid size-7 place-items-center rounded-md text-fg-faint hover:bg-ink-700 hover:text-fg" aria-label="Dismiss">
                ×
              </button>
            </div>
            <p className={cx('mt-1 flex items-center gap-2 text-[0.8125rem]', r.phase === 'error' ? 'text-danger' : r.phase === 'rejected' ? 'text-fg-muted' : r.phase === 'confirmed' ? 'text-ok' : 'text-warn')}>
              {pending && <Spinner className="size-3" />}
              {r.phase === 'error' ? r.error : r.phase === 'rejected' ? PHASE_TEXT.rejected : PHASE_TEXT[r.phase]}
            </p>
            {r.hash && (
              <p className="mt-1">
                <ExtLink href={links.stellarTx(r.hash)} className="num text-xs">
                  {shortAddr(r.hash, 8)} ↗
                </ExtLink>
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <TourProvider>
      <div className="flex min-h-full flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-ink-800 focus:px-3 focus:py-2">
          Skip to content
        </a>
        <header className="sticky top-0 z-40 border-b border-line/80 bg-ink-900/80 backdrop-blur-xl backdrop-saturate-150">
          <div className="mx-auto flex h-16 max-w-[90rem] items-center gap-5 px-4 sm:px-6">
            <Logo />
            <nav aria-label="Main" className="hidden flex-1 items-center gap-0.5 xl:flex">
              <NavLinks />
            </nav>
            <div className="ml-auto flex items-center gap-2">
              <NetworkBadge />
              <div className="hidden md:block">
                <TreasurySelector compact />
              </div>
              <HelpButton />
              <WalletButton />
              <button
                className="grid size-9 place-items-center rounded-lg border border-edge text-fg-muted transition-colors hover:text-fg xl:hidden"
                aria-expanded={open}
                aria-controls="mobile-nav"
                aria-label={open ? 'Close menu' : 'Open menu'}
                onClick={() => setOpen((o) => !o)}
                data-testid="mobile-menu"
              >
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                  <path d={open ? 'M4 4l10 10M14 4L4 14' : 'M3 5h12M3 9h12M3 13h12'} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          </div>
          {open && (
            <nav id="mobile-nav" aria-label="Main mobile" className="animate-enter border-t border-line px-4 pt-3 pb-4 xl:hidden">
              <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                <NavLinks mobile onNavigate={() => setOpen(false)} />
              </div>
              <div className="mt-3 border-t border-line pt-3 md:hidden">
                <TreasurySelector />
              </div>
            </nav>
          )}
        </header>
        <Banners />
        <main id="main" className="mx-auto w-full max-w-[90rem] flex-1 px-4 py-8 sm:px-6 sm:py-10">
          {children}
        </main>
        <footer className="border-t border-line px-4 py-6 text-xs text-fg-faint sm:px-6">
          <div className="mx-auto flex max-w-[90rem] flex-col gap-1.5 sm:flex-row sm:justify-between">
            <p>ORBIT · Stellar testnet & Base Sepolia only · Arena points are virtual and non-redeemable.</p>
            <p>People predict · Agents strategise · Humans govern · Contracts enforce · Blockchains execute</p>
          </div>
        </footer>
        <Toaster />
      </div>
    </TourProvider>
  );
}
