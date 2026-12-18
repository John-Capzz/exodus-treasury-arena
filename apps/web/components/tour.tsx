'use client';

import { usePathname, useRouter } from 'next/navigation';
import { createContext, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button, cx } from './ui';

/**
 * Guided onboarding tour. Custom, dependency-free.
 * - Shown automatically once (first visit), then remembered in localStorage.
 * - Restartable from the help button in the header and from Settings.
 * - Spotlights real elements marked with data-tour="…", navigating between pages when needed.
 * - Non-blocking: the page stays usable; Esc closes, ←/→ move between steps.
 */

export const TOUR_KEY = 'orbit.tour.v1';

type Step = { id: string; title: string; body: ReactNode; route?: string; target?: string };

export const TOUR_STEPS: Step[] = [
  {
    id: 'welcome',
    title: 'Welcome to ORBIT',
    body: (
      <>
        <p>The Treasury Strategy Arena: people forecast, agents strategise, an on-chain Guardian enforces your policy, and USDC moves cross-chain only when every check passes.</p>
        <p className="mt-2 text-fg-faint">Everything runs on Stellar testnet and Base Sepolia. Six short steps.</p>
      </>
    ),
  },
  {
    id: 'treasury',
    title: 'Your treasury',
    route: '/command',
    target: 'treasury',
    body: (
      <p>
        A Soroban contract holds the USDC and its owner’s policy: per-transaction cap, daily limit, approval threshold, allowed chains and recipients. “Available today” is the daily limit minus
        what has already moved.
      </p>
    ),
  },
  {
    id: 'arena',
    title: 'The Arena',
    route: '/arena',
    target: 'arena-markets',
    body: (
      <p>
        Forecast objective YES/NO markets with virtual, non-redeemable points. Markets resolve on-chain only when two oracles (Reflector and RedStone) agree. The crowd’s consensus becomes a
        signal.
      </p>
    ),
  },
  {
    id: 'agents',
    title: 'AI agents',
    route: '/agents',
    target: 'agents-pipeline',
    body: (
      <ul className="space-y-1">
        <li>
          <strong className="text-fg">Scout</strong> reads consensus and oracle prices.
        </li>
        <li>
          <strong className="text-fg">Strategist</strong> picks an action and publishes its reasoning (hashed on-chain).
        </li>
        <li>
          <strong className="text-fg">Guardian</strong> is the contract: it enforces the policy.
        </li>
        <li>
          <strong className="text-fg">Executor</strong> runs approved proposals.
        </li>
        <li>
          <strong className="text-fg">Auditor</strong> verifies the destination mint.
        </li>
      </ul>
    ),
  },
  {
    id: 'approval',
    title: 'Strategy approval',
    route: '/command',
    target: 'approvals',
    body: (
      <p>
        Proposals above your approval threshold wait here. Approving or rejecting is a transaction signed by the owner’s wallet; the agent can never bypass it. Guardian rejections are recorded
        on-chain with the failing rule.
      </p>
    ),
  },
  {
    id: 'cctp',
    title: 'Cross-chain execution',
    route: '/crosschain',
    target: 'cctp-flow',
    body: (
      <p>
        Approved transfers burn USDC on Stellar via Circle CCTP, Circle attests the burn, and the relayer mints on Base Sepolia. A transfer is shown as Completed only after the Base mint is
        independently verified. Restart this tour any time with the <span className="num text-fg">?</span> button.
      </p>
    ),
  },
];

type Ctx = { start: () => void; active: boolean };
const TourCtx = createContext<Ctx>({ start: () => undefined, active: false });
export const useTour = () => useContext(TourCtx);

function markDone() {
  try {
    localStorage.setItem(TOUR_KEY, 'done');
  } catch {}
}

export function TourProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; i: number }>({ open: false, i: 0 });

  // First visit only.
  useEffect(() => {
    let seen: string | null = 'done';
    try {
      seen = localStorage.getItem(TOUR_KEY);
    } catch {}
    if (seen) return;
    const t = setTimeout(() => setState({ open: true, i: 0 }), 700);
    return () => clearTimeout(t);
  }, []);

  const start = useCallback(() => setState({ open: true, i: 0 }), []);
  const close = useCallback(() => {
    markDone();
    setState((s) => ({ ...s, open: false }));
  }, []);
  const go = useCallback((i: number) => setState({ open: true, i: Math.max(0, Math.min(TOUR_STEPS.length - 1, i)) }), []);

  return (
    <TourCtx.Provider value={{ start, active: state.open }}>
      {children}
      {state.open && (
        <Suspense fallback={null}>
          <TourOverlay i={state.i} go={go} close={close} />
        </Suspense>
      )}
    </TourCtx.Provider>
  );
}

type Rect = { top: number; left: number; width: number; height: number };

function prefersReduced() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function TourOverlay({ i, go, close }: { i: number; go: (i: number) => void; close: () => void }) {
  const step = TOUR_STEPS[i]!;
  const pathname = usePathname();
  const router = useRouter();
  const [rect, setRect] = useState<Rect | null>(null);
  const [searching, setSearching] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(240);
  const [vw, setVw] = useState(1280);
  const [vh, setVh] = useState(800);
  const returnFocus = useRef<Element | null>(null);

  // Remember and restore focus.
  useEffect(() => {
    returnFocus.current = document.activeElement;
    return () => {
      const el = returnFocus.current;
      if (el instanceof HTMLElement) el.focus({ preventScroll: true });
    };
  }, []);

  // Navigate to the step's page.
  useEffect(() => {
    if (step.route && pathname !== step.route) router.push(step.route);
  }, [step.route, pathname, router]);

  // Find, scroll to and track the target element.
  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    let el: Element | null = null;
    let poll: ReturnType<typeof setInterval> | undefined;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const measure = () => {
      if (!el || cancelled) return;
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    const onMove = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    const onViewport = () => {
      setVw(window.innerWidth);
      setVh(window.innerHeight);
      onMove();
    };
    const begin = () => {
      onViewport();
      setRect(null);
      if (!step.target || (step.route && pathname !== step.route)) {
        setSearching(!!step.target);
        return;
      }
      setSearching(true);
      const started = performance.now();
      poll = setInterval(() => {
        const found = document.querySelector(`[data-tour="${step.target}"]`);
        if (found) {
          clearInterval(poll);
          el = found;
          setSearching(false);
          const r = found.getBoundingClientRect();
          // Put the target just below the sticky header when the card fits underneath it; otherwise centre it.
          const header = 80;
          const fitsStacked = window.innerWidth < 640 || r.height + 320 < window.innerHeight - header;
          const top = window.scrollY + r.top - (fitsStacked ? header + 8 : Math.max(header, (window.innerHeight - r.height) / 2));
          window.scrollTo({ top: Math.max(0, top), behavior: prefersReduced() ? 'auto' : 'smooth' });
          measure();
          settle = setTimeout(measure, 450);
        } else if (performance.now() - started > 15000) {
          clearInterval(poll);
          setSearching(false);
        }
      }, 120);
    };
    const kick = setTimeout(begin, 0);
    window.addEventListener('scroll', onMove, { passive: true, capture: true });
    window.addEventListener('resize', onViewport);
    return () => {
      cancelled = true;
      clearTimeout(kick);
      if (poll) clearInterval(poll);
      if (settle) clearTimeout(settle);
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onMove, { capture: true });
      window.removeEventListener('resize', onViewport);
    };
  }, [step.target, step.route, pathname]);

  // Focus the card on each step for screen readers and keyboard users.
  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
  }, [i]);

  useLayoutEffect(() => {
    if (cardRef.current) setCardH(cardRef.current.offsetHeight);
  }, [i, rect, searching]);

  // Keyboard: Esc closes, arrows navigate (ignored while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') {
        if (i === TOUR_STEPS.length - 1) close();
        else go(i + 1);
      }
      else if (e.key === 'ArrowLeft' && i > 0) go(i - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [i, go, close]);

  const last = i === TOUR_STEPS.length - 1;
  const mobile = vw < 640;
  const pad = 8;
  const W = Math.min(380, vw - 24);

  let cardStyle: React.CSSProperties;
  if (mobile) {
    cardStyle = { left: 12, right: 12, bottom: 12 };
  } else if (rect) {
    const below = rect.top + rect.height + pad + 14;
    const above = rect.top - pad - 14 - cardH;
    const gap = pad + 14;
    if (below + cardH < vh - 12) {
      cardStyle = { top: below, left: Math.max(12, Math.min(vw - W - 12, rect.left + Math.min(rect.width, 600) / 2 - W / 2)), width: W };
    } else if (above > 72) {
      cardStyle = { top: above, left: Math.max(12, Math.min(vw - W - 12, rect.left + Math.min(rect.width, 600) / 2 - W / 2)), width: W };
    } else if (vw - (rect.left + rect.width) > W + gap + 12) {
      cardStyle = { top: Math.max(80, Math.min(vh - cardH - 12, rect.top)), left: rect.left + rect.width + gap, width: W };
    } else if (rect.left > W + gap + 12) {
      cardStyle = { top: Math.max(80, Math.min(vh - cardH - 12, rect.top)), left: rect.left - gap - W, width: W };
    } else {
      cardStyle = { top: Math.max(12, vh - cardH - 16), left: Math.max(12, vw - W - 24), width: W };
    }
  } else {
    cardStyle = { top: Math.max(12, vh / 2 - cardH / 2), left: vw / 2 - W / 2, width: W };
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-[60]" data-testid="tour">
      {/* Spotlight: dims the page around the target without blocking it. */}
      {rect ? (
        <div
          aria-hidden
          className="fixed rounded-2xl ring-1 ring-champagne/50 transition-all duration-500 ease-[var(--ease-out-expo)]"
          style={{
            top: rect.top - pad,
            left: rect.left - pad,
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
            boxShadow: '0 0 0 9999px rgb(3 5 8 / 0.62)',
          }}
        />
      ) : (
        <div aria-hidden className="fixed inset-0 animate-fade bg-[rgb(3_5_8/0.55)]" />
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        key={step.id}
        className="card pointer-events-auto fixed animate-enter border-edge bg-ink-800 p-5 shadow-[0_24px_60px_rgb(0_0_0/0.55)] outline-none"
        style={cardStyle}
        data-testid="tour-card"
        data-step={step.id}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="eyebrow text-champagne/80">
            Step {i + 1} of {TOUR_STEPS.length}
          </p>
          <button type="button" onClick={close} className="-mt-1 -mr-1 grid size-8 place-items-center rounded-lg text-fg-faint transition-colors hover:bg-ink-700 hover:text-fg" aria-label="Close tour">
            <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden>
              <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <h2 id="tour-title" className="mt-1 text-xl font-semibold text-fg">
          {step.title}
        </h2>
        <div id="tour-body" className="mt-2 text-sm leading-relaxed text-fg-muted">
          {step.body}
        </div>
        {searching && <p className="mt-2 text-xs text-fg-faint">Loading this section…</p>}

        <div className="mt-4 flex items-center gap-1.5" aria-hidden>
          {TOUR_STEPS.map((s, k) => (
            <span key={s.id} className={cx('h-1 rounded-full transition-all duration-300', k === i ? 'w-6 bg-champagne' : k < i ? 'w-2 bg-champagne/50' : 'w-2 bg-ink-700')} />
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          <Button variant="subtle" size="sm" onClick={close} data-testid="tour-skip">
            {last ? 'Close' : 'Skip tour'}
          </Button>
          <div className="flex gap-2">
            {i > 0 && (
              <Button variant="ghost" size="sm" onClick={() => go(i - 1)} data-testid="tour-back">
                Back
              </Button>
            )}
            <Button variant="gold" size="sm" onClick={() => (last ? close() : go(i + 1))} data-testid="tour-next">
              {last ? 'Finish' : i === 0 ? 'Start tour' : 'Next'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
