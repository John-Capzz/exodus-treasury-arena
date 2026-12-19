'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { OverviewView } from '@orbit/core/view-types';
import { useOrbit } from '@/lib/config';
import { useWallet } from '@/lib/wallet';
import { useTxLog } from '@/lib/tx';
import { useApi } from '@/lib/use-api';
import { dismissToast, useToasts } from '@/lib/toast';
import { links, shortAddr } from '@/lib/format';
import { PHASE_TEXT } from './tx-status';
import { TourProvider, useTour } from './tour';
import { Icon, OrbitMark, type IconName } from './glyphs';
import { Button, Chip, CopyButton, cx, Dot, ExtLink, Spinner } from './ui';

export { OrbitMark };

type NavItem = { href: string; label: string; icon: IconName; hint: string };

/** Primary destinations: the ORBIT loop in reading order. */
export const NAV: NavItem[] = [
  { href: '/command', label: 'Overview', icon: 'home', hint: 'Your treasury at a glance' },
  { href: '/arena', label: 'Arena', icon: 'forecast', hint: 'Missions and markets' },
  { href: '/agents', label: 'Agents', icon: 'strategy', hint: 'Who proposes what, and why' },
  { href: '/proposals', label: 'Approvals', icon: 'approve', hint: 'Decide on agent proposals' },
  { href: '/treasury', label: 'Treasury', icon: 'vault', hint: 'Balance, policy and limits' },
  { href: '/crosschain', label: 'Cross-chain', icon: 'bridge', hint: 'USDC via Circle CCTP' },
];

/** Secondary destinations, in the "More" menu. */
export const MORE: NavItem[] = [
  { href: '/leaderboard', label: 'Leaderboard', icon: 'trophy', hint: 'Forecasters and agents ranked' },
  { href: '/activity', label: 'Activity', icon: 'list', hint: 'Every event, with evidence' },
  { href: '/settings', label: 'Settings', icon: 'gear', hint: 'Wallet, network and tour' },
];

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + '/');

/** Pending approvals for the nav badge (shared overview poll; the server memoizes it). */
function usePendingCount(): number {
  const { treasuryId } = useOrbit();
  const ov = useApi<OverviewView>(treasuryId ? `/api/overview?treasury=${treasuryId}` : null, { interval: 15000 });
  return ov.data?.pending.length ?? 0;
}

function CountBadge({ n, inverted }: { n: number; inverted?: boolean }) {
  if (!n) return null;
  return (
    <span
      className={cx('num grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[0.6875rem] font-bold', inverted ? 'bg-[#f0a020] text-navy' : 'bg-[#f0a020] text-navy')}
      aria-label={`${n} awaiting approval`}
    >
      {n}
    </span>
  );
}

function DesktopLinks({ pathname, pending }: { pathname: string; pending: number }) {
  return (
    <>
      {NAV.map((n) => {
        const active = isActive(pathname, n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? 'page' : undefined}
            className={cx(
              'relative inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[0.875rem] font-semibold whitespace-nowrap transition-[background-color,color] duration-200',
              active ? 'bg-navy text-white' : 'text-fg-muted hover:bg-ink-750 hover:text-navy',
            )}
          >
            {n.label}
            {n.href === '/proposals' && <CountBadge n={pending} inverted={active} />}
          </Link>
        );
      })}
    </>
  );
}

function DesktopNav() {
  const pending = usePendingCount();
  return (
    <nav aria-label="Main" className="hidden items-center gap-0.5 rounded-full bg-paper p-1 shadow-[0_1px_2px_rgb(19_26_58/0.05)] ring-1 ring-line xl:flex">
      <Suspense fallback={<DesktopLinks pathname="" pending={pending} />}>
        <DesktopLinksActive pending={pending} />
      </Suspense>
      <MoreMenu />
    </nav>
  );
}

function DesktopLinksActive({ pending }: { pending: number }) {
  const pathname = usePathname();
  return <DesktopLinks pathname={pathname} pending={pending} />;
}

function useDismiss(open: boolean, setOpen: (v: boolean) => void, ref: React.RefObject<HTMLElement | null>) {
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
  }, [open, setOpen, ref]);
}

function MoreMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useDismiss(open, setOpen, ref);
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className={cx(
          'inline-flex h-9 items-center gap-1 rounded-full px-3.5 text-[0.875rem] font-semibold transition-colors',
          open ? 'bg-ink-750 text-navy' : 'text-fg-muted hover:bg-ink-750 hover:text-navy',
        )}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        More
        <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden className={cx('transition-transform duration-200', open && 'rotate-180')}>
          <path d="M3 4.5l3 3 3-3" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div id={id} className="card absolute right-0 z-50 mt-2 w-72 animate-pop p-2 shadow-[var(--shadow-pop)]">
          {MORE.map((m) => (
            <Link key={m.href} href={m.href} onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-ivory">
              <span className="grid size-9 place-items-center rounded-xl bg-ink-750 text-navy">
                <Icon name={m.icon} size={18} />
              </span>
              <span>
                <span className="block text-sm font-semibold text-navy">{m.label}</span>
                <span className="block text-xs text-fg-faint">{m.hint}</span>
              </span>
            </Link>
          ))}
          <div className="mt-1 border-t border-line px-3 pt-3 pb-2">
            <TreasurySelector />
          </div>
        </div>
      )}
    </div>
  );
}

function MobileLinks({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  return <MobileLinksInner pathname={pathname} onNavigate={onNavigate} />;
}

function MobileLinksInner({ pathname, onNavigate }: { pathname: string; onNavigate: () => void }) {
  const pending = usePendingCount();
  return (
    <>
      {[...NAV, ...MORE].map((n) => {
        const active = isActive(pathname, n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            onNavigate={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={cx(
              'flex items-center gap-2.5 rounded-2xl px-3 py-3 text-sm font-semibold transition-colors',
              active ? 'bg-navy text-white' : 'bg-paper text-navy ring-1 ring-line hover:bg-ivory',
            )}
          >
            <Icon name={n.icon} size={18} className={active ? 'text-white' : 'text-cobalt'} />
            <span className="flex-1">{n.label}</span>
            {n.href === '/proposals' && <CountBadge n={pending} />}
          </Link>
        );
      })}
    </>
  );
}

function Logo() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2 rounded-xl" aria-label="ORBIT home">
      <OrbitMark size={32} />
      <span className="font-display text-[1.25rem] font-extrabold tracking-[-0.02em] text-navy">orbit</span>
    </Link>
  );
}

export function TreasurySelector({ compact }: { compact?: boolean }) {
  const { treasuries, treasuryId, selectTreasury } = useOrbit();
  const id = useId();
  if (treasuries.length === 0) return null;
  return (
    <div className={compact ? 'flex items-center gap-2' : 'flex flex-col gap-1.5'}>
      <label htmlFor={id} className={compact ? 'sr-only' : 'text-xs font-semibold text-fg-faint'}>
        Treasury
      </label>
      <select id={id} className="field h-10 min-h-0 py-1 text-[0.8125rem]" value={treasuryId ?? ''} onChange={(e) => selectTreasury(e.target.value)}>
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
  useDismiss(open, setOpen, ref);

  if (!w.address) {
    return (
      <Button size="sm" variant="gold" className="h-10 px-4" onClick={() => void w.connect()} loading={w.connecting} data-testid="wallet-connect">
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
        className="inline-flex h-10 items-center gap-2 rounded-full bg-paper px-3.5 text-[0.8125rem] font-semibold ring-1 ring-line transition-shadow hover:shadow-[var(--shadow-soft)]"
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="true"
        onClick={() => setOpen((o) => !o)}
        title={w.address}
        data-testid="wallet-menu"
      >
        <Dot tone={tone} />
        <span className="mono">{shortAddr(w.address, 4)}</span>
        {isOwner && <Chip tone="gold">Owner</Chip>}
        <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden className={cx('text-fg-faint transition-transform', open && 'rotate-180')}>
          <path d="M3 4.5l3 3 3-3" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </svg>
        <span className="sr-only">Wallet menu</span>
      </button>
      {open && (
        <div id={menuId} className="card absolute right-0 z-50 mt-2 w-[min(21rem,calc(100vw-1.5rem))] animate-pop p-5 shadow-[var(--shadow-pop)]">
          <p className="text-xs font-semibold text-fg-faint">Stellar account</p>
          <p className="mt-1 flex items-center justify-between gap-2">
            <ExtLink href={links.stellarAccount(w.address)} className="mono text-sm">
              {shortAddr(w.address, 6)} ↗
            </ExtLink>
            <CopyButton value={w.address} />
          </p>
          <dl className="mt-4 space-y-2.5 border-t border-line pt-4 text-sm">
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
          <div className="mt-5 flex gap-2">
            <Link href="/settings" className="flex-1" onClick={() => setOpen(false)}>
              <span className="inline-flex h-9 w-full items-center justify-center rounded-full bg-paper text-[0.8125rem] font-semibold text-navy ring-1 ring-edge transition-colors hover:bg-ivory">Settings</span>
            </Link>
            <Button
              size="sm"
              variant="danger"
              className="h-9 flex-1"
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
    <span
      className="hidden h-10 items-center gap-2 rounded-full bg-mint-soft px-3.5 text-xs font-semibold text-ok 2xl:inline-flex"
      title="ORBIT runs on Stellar testnet and Base Sepolia only. No real funds."
    >
      <Dot tone="ok" live />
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
      className="grid size-10 place-items-center rounded-full bg-paper text-[0.9375rem] font-bold text-navy ring-1 ring-line transition-[box-shadow,color] hover:text-cobalt hover:shadow-[var(--shadow-soft)]"
      aria-label="Start the guided tour"
      title="Guided tour"
      data-testid="tour-help"
    >
      ?
    </button>
  );
}

function Banner({ tone, children, role, testId }: { tone: 'danger' | 'warn' | 'info'; children: ReactNode; role?: 'alert'; testId?: string }) {
  return (
    <div role={role} data-testid={testId} className={cx('px-4 py-2.5 text-sm sm:px-6', tone === 'danger' ? 'bg-danger-dim text-fg' : tone === 'warn' ? 'bg-warn-dim text-fg' : 'bg-cobalt-soft text-fg')}>
      <div className="mx-auto max-w-[84rem]">{children}</div>
    </div>
  );
}

function Banners() {
  const w = useWallet();
  const { config, configError, retryConfig } = useOrbit();
  return (
    <div aria-live="polite">
      {config?.mode === 'hosted' && (
        <Banner tone="info" testId="hosted-banner">
          <span className="font-semibold text-navy">Public demo on Stellar Testnet.</span> Everything you do here is signed by your own wallet. This site holds no keys, so agent cycles,
          market creation and Base mints run on the operator’s local instance. <Link className="link" href="/treasury#own-h">Deploy your own treasury</Link> to try every owner action.
        </Banner>
      )}
      {configError && (
        <Banner tone="danger" role="alert">
          <span className="font-semibold text-danger">API unavailable.</span> Network configuration could not be loaded ({configError}).{' '}
          <button className="link" onClick={retryConfig}>
            Retry
          </button>
        </Banner>
      )}
      {w.error && (
        <Banner tone="danger" role="alert">
          <span className="font-semibold text-danger">Wallet:</span> {w.error}
        </Banner>
      )}
      {w.wrongNetwork && (
        <Banner tone="danger" role="alert">
          <span className="font-semibold text-danger">Wrong network.</span> Your wallet is not on Stellar Testnet. Switch the wallet to Testnet; signing is blocked until you do.
        </Banner>
      )}
      {w.address && w.accountStatus === 'unfunded' && (
        <Banner tone="warn">
          <span className="font-semibold text-warn">Account not funded on testnet.</span> Open <ExtLink href={links.friendbot(w.address)}>Friendbot for {shortAddr(w.address)}</ExtLink> to get free test XLM,
          then{' '}
          <button className="link" onClick={w.recheckAccount}>
            check again
          </button>
          .
        </Banner>
      )}
    </div>
  );
}

const toastCard = 'card pointer-events-auto animate-pop p-4 text-sm shadow-[var(--shadow-pop)]';

function Toaster() {
  const { records, dismiss } = useTxLog();
  const toasts = useToasts();
  const visible = records.slice(0, 3);
  return (
    <div className="pointer-events-none fixed right-3 bottom-3 z-50 flex w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-2" aria-live="polite" role="status">
      {toasts.map((t) => (
        <div key={`t${t.id}`} className={cx(toastCard, 'border-l-4', t.tone === 'danger' ? 'border-l-danger' : t.tone === 'ok' ? 'border-l-mint' : t.tone === 'warn' ? 'border-l-[#f0a020]' : 'border-l-cobalt')}>
          <div className="flex items-start justify-between gap-3">
            <p className={cx('flex items-center gap-2 font-semibold', t.tone === 'danger' ? 'text-danger' : t.tone === 'ok' ? 'text-ok' : t.tone === 'warn' ? 'text-warn' : 'text-navy')}>{t.title}</p>
            <button onClick={() => dismissToast(t.id)} className="-mt-1 -mr-1 grid size-7 place-items-center rounded-full text-fg-faint hover:bg-ink-750 hover:text-fg" aria-label="Dismiss notification">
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
          <div
            key={r.id}
            className={cx(toastCard, 'border-l-4', r.phase === 'error' ? 'border-l-danger' : r.phase === 'confirmed' ? 'border-l-mint' : r.phase === 'rejected' ? 'border-l-edge' : 'border-l-[#f0a020]')}
            data-testid="tx-toast"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="font-semibold text-navy">{r.label}</p>
              <button onClick={() => dismiss(r.id)} className="-mt-1 -mr-1 grid size-7 place-items-center rounded-full text-fg-faint hover:bg-ink-750 hover:text-fg" aria-label="Dismiss">
                ×
              </button>
            </div>
            <p className={cx('mt-1 flex items-center gap-2 text-[0.8125rem]', r.phase === 'error' ? 'text-danger' : r.phase === 'rejected' ? 'text-fg-muted' : r.phase === 'confirmed' ? 'text-ok' : 'text-warn')}>
              {pending && <Spinner className="size-3" />}
              {r.phase === 'error' ? r.error : r.phase === 'rejected' ? PHASE_TEXT.rejected : PHASE_TEXT[r.phase]}
            </p>
            {r.hash && (
              <p className="mt-1">
                <ExtLink href={links.stellarTx(r.hash)} className="mono text-xs">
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

function Footer() {
  return (
    <footer className="mt-16 border-t border-line py-10 text-sm">
      <div className="mx-auto flex max-w-[84rem] flex-col gap-6 px-4 sm:flex-row sm:items-start sm:justify-between sm:px-6">
        <div className="max-w-sm">
          <div className="flex items-center gap-2">
            <OrbitMark size={24} />
            <span className="font-display text-base font-extrabold text-navy">orbit</span>
          </div>
          <p className="mt-2 text-fg-muted">The treasury strategy arena. People predict, agents strategise, humans govern, contracts enforce.</p>
        </div>
        <ul className="space-y-1.5 text-fg-faint">
          <li className="flex items-center gap-2">
            <Dot tone="ok" /> Stellar testnet &amp; Base Sepolia only. No real funds.
          </li>
          <li className="flex items-center gap-2">
            <Dot tone="gold" /> Arena points are virtual and cannot be redeemed.
          </li>
          <li className="flex items-center gap-2">
            <Dot tone="base" /> Agents are deterministic programs; their reasoning is hashed on-chain.
          </li>
        </ul>
      </div>
    </footer>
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
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-paper focus:px-4 focus:py-2 focus:shadow-[var(--shadow-pop)]">
          Skip to content
        </a>
        <header className="sticky top-0 z-40 border-b border-line/70 bg-ivory/85 backdrop-blur-xl backdrop-saturate-150">
          <div className="mx-auto flex h-[4.5rem] max-w-[84rem] items-center gap-4 px-4 sm:px-6">
            <Logo />
            <div className="flex flex-1 justify-center">
              <DesktopNav />
            </div>
            <div className="flex items-center gap-2">
              <NetworkBadge />
              <HelpButton />
              <WalletButton />
              <button
                className="grid size-10 place-items-center rounded-full bg-paper text-navy ring-1 ring-line transition-colors xl:hidden"
                aria-expanded={open}
                aria-controls="mobile-nav"
                aria-label={open ? 'Close menu' : 'Open menu'}
                onClick={() => setOpen((o) => !o)}
                data-testid="mobile-menu"
              >
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                  <path d={open ? 'M4 4l10 10M14 4L4 14' : 'M3 5h12M3 9h12M3 13h12'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          </div>
          {open && (
            <nav id="mobile-nav" aria-label="Main mobile" className="max-h-[calc(100dvh-4.5rem)] animate-enter overflow-y-auto border-t border-line px-4 pt-4 pb-5 xl:hidden">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <Suspense fallback={null}>
                  <MobileLinks onNavigate={() => setOpen(false)} />
                </Suspense>
              </div>
              <div className="mt-4 border-t border-line pt-4">
                <TreasurySelector />
              </div>
            </nav>
          )}
        </header>
        <Banners />
        <main id="main" className="mx-auto w-full max-w-[84rem] flex-1 px-4 py-8 sm:px-6 sm:py-12">
          {children}
        </main>
        <Footer />
        <Toaster />
      </div>
    </TourProvider>
  );
}
