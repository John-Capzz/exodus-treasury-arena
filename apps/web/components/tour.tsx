'use client';

import { usePathname, useRouter } from 'next/navigation';
import { createContext, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ACCENT, Button, cx, type Accent } from './ui';
import { StagePlanet, type StageId } from './glyphs';

/**
 * Guided onboarding tour. Custom, dependency-free.
 * - Shown automatically once (first visit), then remembered in localStorage.
 * - Restartable from the help button in the header and from Settings.
 * - Spotlights real elements marked with data-tour="…", navigating between pages when needed.
 * - Non-blocking: the page stays usable; Esc closes, ←/→ move between steps.
 */

export const TOUR_KEY = 'exodus.tour.v1';

type Step = { id: string; title: string; body: ReactNode; route?: string; target?: string; art: StageId[]; accent: Accent };

/** Six short stops, in the order of the EXODUS loop. Plain language; the page itself carries the detail. */
export const TOUR_STEPS: Step[] = [
  {
    id: 'welcome',
    title: 'Welcome to EXODUS',
    art: ['arena', 'agents', 'guardian', 'approval', 'cctp', 'base'],
    accent: 'cobalt',
    body: (
      <>
        <p>EXODUS is a treasury that thinks ahead but never acts alone. People forecast, agents suggest moves, and you stay in charge of the money.</p>
        <p className="mt-2 text-fg-faint">Six quick stops. Everything runs on testnet, so nothing here is real money.</p>
      </>
    ),
  },
  {
    id: 'arena',
    title: 'Discover the Arena',
    route: '/arena',
    target: 'arena-markets',
    art: ['arena'],
    accent: 'coral',
    body: <p>Forecast simple YES/NO questions like “Will ETH close above $1,420?” with free virtual points. Two independent oracles settle every answer, and the crowd’s view becomes a signal.</p>,
  },
  {
    id: 'agents',
    title: 'Meet the agents',
    route: '/agents',
    target: 'agents-pipeline',
    art: ['agents'],
    accent: 'lavender',
    body: <p>A small crew works the loop. The Scout reads the signals, a Strategist suggests one move and explains why, the Guardian checks your rules, the Executor carries it out and the Auditor double-checks the result.</p>,
  },
  {
    id: 'treasury',
    title: 'Understand your treasury',
    route: '/command',
    target: 'treasury',
    art: ['cctp'],
    accent: 'cobalt',
    body: <p>Your USDC sits in a smart contract with your rules built in: the most a single move can spend, a daily limit, and the size above which you must approve. Agents can’t change these.</p>,
  },
  {
    id: 'approval',
    title: 'Review and approve',
    route: '/command',
    target: 'approvals',
    art: ['approval'],
    accent: 'amber',
    body: <p>Bigger moves wait here for you. Each one shows what the agent wants to do, why, where the money goes and which rule applies. Approving or rejecting is your own signed decision.</p>,
  },
  {
    id: 'cctp',
    title: 'Watch it cross chains',
    route: '/crosschain',
    target: 'cctp-flow',
    art: ['cctp', 'base'],
    accent: 'sky',
    body: (
      <p>
        Approved USDC is burned on Stellar and minted on Base through Circle CCTP. It only says “Completed” once EXODUS has checked the mint itself. Replay this tour any time with the{' '}
        <span className="font-semibold text-navy">?</span> button.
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
    let resettle: ReturnType<typeof setTimeout> | undefined;
    let ro: ResizeObserver | undefined;
    // Scroll so the target sits just below the sticky header when the card fits underneath it; otherwise centre it.
    const scrollToTarget = (found: Element) => {
      const r = found.getBoundingClientRect();
      const header = 80;
      const fitsStacked = window.innerWidth < 640 || r.height + 320 < window.innerHeight - header;
      const top = window.scrollY + r.top - (fitsStacked ? header + 8 : Math.max(header, (window.innerHeight - r.height) / 2));
      window.scrollTo({ top: Math.max(0, top), behavior: prefersReduced() ? 'auto' : 'smooth' });
    };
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
          scrollToTarget(found);
          measure();
          settle = setTimeout(measure, 450);
          // Content above the target may still be loading (live data) and push it out of view: re-measure on
          // layout changes, and scroll once more if the target is no longer on screen after the page settles.
          ro = new ResizeObserver(onMove);
          ro.observe(document.body);
          resettle = setTimeout(() => {
            if (cancelled) return;
            const r = found.getBoundingClientRect();
            if (r.top > window.innerHeight * 0.6 || r.bottom < 80) scrollToTarget(found);
          }, 1400);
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
      if (resettle) clearTimeout(resettle);
      ro?.disconnect();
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
  const W = Math.min(400, vw - 24);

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
  // Never let the card leave the viewport, even while its target is scrolled away or still moving.
  if (typeof cardStyle.top === 'number') cardStyle.top = Math.max(12, Math.min(vh - cardH - 12, cardStyle.top));

  return (
    <div className="pointer-events-none fixed inset-0 z-[60]" data-testid="tour">
      {/* Spotlight: dims the page around the target without blocking it. */}
      {rect ? (
        <div
          aria-hidden
          className="fixed rounded-xl ring-1 ring-cobalt/60 transition-all duration-500 ease-[var(--ease-out-expo)]"
          style={{
            top: rect.top - pad,
            left: rect.left - pad,
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
            boxShadow: '0 0 0 4px rgb(31 77 61 / 0.25), 0 0 0 9999px rgb(23 50 42 / 0.42)',
          }}
        />
      ) : (
        <div aria-hidden className="fixed inset-0 animate-fade bg-[rgb(23_50_42/0.38)] backdrop-blur-[2px]" />
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        key={step.id}
        className="pointer-events-auto fixed animate-pop overflow-hidden rounded-xl bg-paper shadow-[var(--shadow-pop)] ring-1 ring-line outline-none"
        style={cardStyle}
        data-testid="tour-card"
        data-step={step.id}
      >
        <div className={cx('relative flex h-28 items-center justify-center overflow-hidden', ACCENT[step.accent].soft)}>
          <svg aria-hidden viewBox="0 0 380 112" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
            <ellipse cx="190" cy="66" rx="170" ry="34" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.5" strokeDasharray="2 7" strokeLinecap="round" />
            <ellipse cx="190" cy="66" rx="110" ry="20" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="1.5" />
          </svg>
          <div className="relative flex items-center gap-3">
            {step.art.map((id, k) => (
              <span key={id} className="animate-pop" style={{ animationDelay: `${k * 60}ms`, transform: step.art.length > 1 && k % 2 ? 'translateY(10px)' : undefined }}>
                <StagePlanet id={id} size={step.art.length > 2 ? 38 : 58} ring={step.art.length === 1} />
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={close}
            className="absolute top-3 right-3 grid size-9 place-items-center rounded-full bg-paper/80 text-navy transition-colors hover:bg-paper"
            aria-label="Close tour"
          >
            <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden>
              <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="p-6 pt-5">
        <p className="text-xs font-semibold text-fg-faint">
          Step {i + 1} of {TOUR_STEPS.length}
        </p>
        <h2 id="tour-title" className="mt-1 text-[1.5rem] leading-tight font-medium tracking-[-0.02em] text-navy">
          {step.title}
        </h2>
        <div id="tour-body" className="mt-2 text-[0.9375rem] leading-relaxed text-fg-muted">
          {step.body}
        </div>
        {searching && <p className="mt-2 text-xs text-fg-faint">Loading this section…</p>}

        <div className="mt-5 flex items-center gap-1.5" aria-hidden>
          {TOUR_STEPS.map((st, k) => (
            <span
              key={st.id}
              className={cx('h-2 rounded-full transition-all duration-300', k === i ? 'w-7' : 'w-2', k > i && 'bg-ink-700')}
              style={k <= i ? { background: ACCENT[st.accent].hex, opacity: k < i ? 0.45 : 1 } : undefined}
            />
          ))}
        </div>

        <div className="mt-5 flex items-center justify-between gap-2">
          <Button variant="subtle" size="sm" onClick={close} data-testid="tour-skip">
            {last ? 'Close' : 'Skip'}
          </Button>
          <div className="flex gap-2">
            {i > 0 && (
              <Button variant="secondary" size="sm" onClick={() => go(i - 1)} data-testid="tour-back">
                Back
              </Button>
            )}
            <Button variant="gold" size="sm" onClick={() => (last ? close() : go(i + 1))} data-testid="tour-next">
              {last ? 'Finish' : i === 0 ? 'Show me around' : 'Next'}
            </Button>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}
