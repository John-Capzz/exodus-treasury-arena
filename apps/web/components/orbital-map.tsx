'use client';

import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ProposalView, TransferView } from '@orbit/core/view-types';
import { cx } from './ui';

/*
 * ORBIT flow diagram.
 *
 * Route: Stellar Treasury (core) → Arena → Agents → Guardian → Owner approval → Circle CCTP ⇢ Base Sepolia.
 * Everything that moves is derived from REAL data (overview: recent proposals, pending, transfers):
 *   - a proposal awaiting approval travels to the approval node and holds there (amber);
 *   - an approved, not yet executed proposal holds at CCTP (gold);
 *   - a Guardian rejection stops at the Guardian with a red mark (one pulse when it first appears);
 *   - an executed CCTP burn travels the bridge and loops there while in flight (steel);
 *   - a pulse reaches Base Sepolia only when the transfer is Completed AND independently verified (green);
 *   - with nothing pending or in flight the diagram is idle (no moving pulses).
 * One requestAnimationFrame loop writes SVG attributes directly (no React re-render per frame),
 * pauses while the tab is hidden, and is replaced by static markers under prefers-reduced-motion.
 */

const W = 760;
const H = 440;
const C = { x: 360, y: 228 };
const RX = 272;
const RY = 150;
const DEG = Math.PI / 180;

type NodeId = 'arena' | 'agents' | 'guardian' | 'approval' | 'cctp' | 'base';
const ANGLES = { arena: 160, agents: 215, guardian: 270, approval: 325, cctp: 380 } as const;
const onOrbit = (deg: number) => ({ x: C.x + RX * Math.cos(deg * DEG), y: C.y + RY * Math.sin(deg * DEG) });

const P = {
  arena: onOrbit(ANGLES.arena),
  agents: onOrbit(ANGLES.agents),
  guardian: onOrbit(ANGLES.guardian),
  approval: onOrbit(ANGLES.approval),
  cctp: onOrbit(ANGLES.cctp),
  base: { x: 690, y: 398 },
};
const BRIDGE_CTRL = { x: 748, y: 290 };

// Route in "segment units": 0 core→arena, 1 arena→agents, 2 agents→guardian, 3 guardian→approval, 4 approval→cctp, 5 cctp→base.
const STOP_U = { guardian: 3, approval: 4, cctp: 5, base: 6, bridgeFail: 5.5 } as const;
const ARC_FROM = [ANGLES.arena, ANGLES.agents, ANGLES.guardian, ANGLES.approval];
const ARC_TO = [ANGLES.agents, ANGLES.guardian, ANGLES.approval, ANGLES.cctp];

function routePoint(u: number): { x: number; y: number } {
  const s = Math.max(0, Math.min(5.9999, u));
  const seg = Math.floor(s);
  const t = s - seg;
  if (seg === 0) return { x: C.x + (P.arena.x - C.x) * t, y: C.y + (P.arena.y - C.y) * t };
  if (seg <= 4) return onOrbit(ARC_FROM[seg - 1]! + (ARC_TO[seg - 1]! - ARC_FROM[seg - 1]!) * t);
  const a = P.cctp;
  const b = P.base;
  const m = 1 - t;
  return { x: m * m * a.x + 2 * m * t * BRIDGE_CTRL.x + t * t * b.x, y: m * m * a.y + 2 * m * t * BRIDGE_CTRL.y + t * t * b.y };
}

const COLORS = { warn: '#dcab50', danger: '#e2716a', ok: '#62bd8e', base: '#86a5d6', gold: '#cfae6a', muted: '#7c8594' } as const;
type ToneKey = keyof typeof COLORS;

type Token = { key: string; mode: 'hold' | 'bridge' | 'once'; stopU: number; tone: ToneKey; offset: number; bornAt: number };

export type FlowSummary = {
  pending: number;
  approved: number;
  guardianRejects: number;
  ownerRejects: number;
  inFlight: number;
  verified: number;
  failed: number;
  latest?: ProposalView;
};

function transferFor(p: ProposalView, transfers: TransferView[]): TransferView | undefined {
  return p.transfer ?? transfers.find((t) => t.proposalId === p.id && t.treasuryId === p.treasuryId);
}

const isLive = (t: TransferView) => t.state !== 'Failed' && !(t.state === 'Completed' && t.verified);

/** Where a proposal's pulse rests, from its real status. */
function restingStop(p: ProposalView, transfers: TransferView[]): { stopU: number; tone: ToneKey } {
  if (p.status === 'Rejected') return { stopU: p.reject === 'Owner' ? STOP_U.approval : STOP_U.guardian, tone: 'danger' };
  if (p.status === 'AwaitingApproval') return { stopU: STOP_U.approval, tone: 'warn' };
  if (p.status === 'Approved') return { stopU: p.kind === 'CctpBurn' ? STOP_U.cctp : STOP_U.approval, tone: 'gold' };
  if (p.status === 'Executed') {
    if (p.kind !== 'CctpBurn') return { stopU: STOP_U.approval, tone: 'ok' };
    const t = transferFor(p, transfers);
    if (!t) return { stopU: STOP_U.cctp, tone: 'base' };
    if (t.state === 'Completed' && t.verified) return { stopU: STOP_U.base, tone: 'ok' };
    if (t.state === 'Failed') return { stopU: STOP_U.bridgeFail, tone: 'danger' };
    return { stopU: 5.6, tone: t.state === 'AwaitingGas' ? 'warn' : 'base' };
  }
  return { stopU: STOP_U.approval, tone: 'muted' };
}

export function summarize(proposals: ProposalView[], transfers: TransferView[], pendingCount?: number): FlowSummary {
  return {
    pending: pendingCount ?? proposals.filter((p) => p.status === 'AwaitingApproval').length,
    approved: proposals.filter((p) => p.status === 'Approved').length,
    guardianRejects: proposals.filter((p) => p.status === 'Rejected' && p.reject !== 'Owner').length,
    ownerRejects: proposals.filter((p) => p.status === 'Rejected' && p.reject === 'Owner').length,
    inFlight: transfers.filter(isLive).length,
    verified: transfers.filter((t) => t.state === 'Completed' && t.verified).length,
    failed: transfers.filter((t) => t.state === 'Failed').length,
    latest: [...proposals].sort((a, b) => b.createdAt - a.createdAt || b.id - a.id)[0],
  };
}

function useReducedMotion(): boolean {
  const [r, setR] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setR(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return r;
}

const TRAVEL = 0.8; // segment units per second
const HOLD = 1.8; // seconds

/** Progress (segment units) and opacity of a token at time `t` seconds. */
function tokenAt(tok: Token, t: number): { u: number; o: number } | null {
  if (tok.mode === 'bridge') {
    const cycle = 2.6;
    const f = ((((t + tok.offset) % cycle) + cycle) % cycle) / cycle;
    return { u: 5 + f * 0.82, o: f > 0.85 ? (1 - f) / 0.15 : f < 0.1 ? f / 0.1 : 1 };
  }
  const travel = tok.stopU / TRAVEL;
  if (tok.mode === 'hold') {
    const cycle = travel + HOLD;
    const k = (((t + tok.offset) % cycle) + cycle) % cycle;
    if (k < travel) return { u: k * TRAVEL, o: Math.min(1, k / 0.3) };
    const h = k - travel;
    return { u: tok.stopU, o: h > HOLD - 0.4 ? (HOLD - h) / 0.4 : 1 };
  }
  const age = t - tok.bornAt;
  if (age < 0) return null;
  if (age < travel) return { u: age * TRAVEL, o: 1 };
  const fade = age - travel;
  if (fade > 1.2) return null;
  return { u: tok.stopU, o: 1 - fade / 1.2 };
}

type NodeDef = { id: NodeId; label: string; short: string; href: string; x: number; y: number; glyph: string };
const NODES: NodeDef[] = [
  { id: 'arena', label: 'Arena · signals', short: 'Arena', href: '/arena', x: P.arena.x, y: P.arena.y, glyph: 'A' },
  { id: 'agents', label: 'Agents · strategy', short: 'Agents', href: '/agents', x: P.agents.x, y: P.agents.y, glyph: 'S' },
  { id: 'guardian', label: 'Guardian', short: 'Guardian', href: '/proposals', x: P.guardian.x, y: P.guardian.y, glyph: 'G' },
  { id: 'approval', label: 'Owner approval', short: 'Approval', href: '/proposals', x: P.approval.x, y: P.approval.y, glyph: 'O' },
  { id: 'cctp', label: 'Circle CCTP', short: 'CCTP', href: '/crosschain', x: P.cctp.x, y: P.cctp.y, glyph: 'C' },
  { id: 'base', label: 'Base Sepolia', short: 'Base', href: '/crosschain', x: P.base.x, y: P.base.y, glyph: 'B' },
];

type Badge = { n: number; tone: ToneKey; text: string };

export function OrbitFlow({
  proposals = [],
  transfers = [],
  pendingCount,
  loading,
  error,
  centerSub,
  className,
  showLegend = true,
}: {
  error?: string;
  proposals?: ProposalView[];
  transfers?: TransferView[];
  pendingCount?: number;
  loading?: boolean;
  centerSub?: string;
  className?: string;
  showLegend?: boolean;
}) {
  const uid = 'of' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const reduced = useReducedMotion();
  const sum = useMemo(() => summarize(proposals, transfers, pendingCount), [proposals, transfers, pendingCount]);

  // Looping tokens: proposals awaiting a decision/execution and transfers in flight.
  const loops = useMemo<Token[]>(() => {
    const out: Token[] = [];
    proposals
      .filter((p) => p.status === 'AwaitingApproval' || p.status === 'Approved')
      .slice(0, 4)
      .forEach((p, i) => {
        const r = restingStop(p, transfers);
        out.push({ key: `p${p.treasuryId}-${p.id}`, mode: 'hold', stopU: r.stopU, tone: r.tone, offset: i * 1.4, bornAt: 0 });
      });
    transfers
      .filter(isLive)
      .slice(0, 4)
      .forEach((t, i) => out.push({ key: `t${t.id}`, mode: 'bridge', stopU: 5.82, tone: t.state === 'AwaitingGas' ? 'warn' : 'base', offset: i * 0.9, bornAt: 0 }));
    return out;
  }, [proposals, transfers]);

  // One-shot pulses for proposals / verified transfers that appear while the page is open.
  const [shots, setShots] = useState<Token[]>([]);
  const seen = useRef<{ ready: boolean; props: Set<string>; done: Set<string> }>({ ready: false, props: new Set(), done: new Set() });
  useEffect(() => {
    // Only start detecting "new" items once real data has arrived.
    if (loading || error) return;
    const s = seen.current;
    const now = performance.now() / 1000;
    const fresh: Token[] = [];
    for (const p of proposals) {
      const k = `${p.treasuryId}-${p.id}`;
      if (s.props.has(k)) continue;
      s.props.add(k);
      if (s.ready && p.status !== 'AwaitingApproval' && p.status !== 'Approved') {
        const r = restingStop(p, transfers);
        fresh.push({ key: `n${k}`, mode: 'once', stopU: r.stopU, tone: r.tone, offset: 0, bornAt: now + fresh.length * 0.6 });
      }
    }
    for (const t of transfers) {
      if (t.state === 'Completed' && t.verified && !s.done.has(t.id)) {
        s.done.add(t.id);
        if (s.ready) fresh.push({ key: `d${t.id}`, mode: 'once', stopU: STOP_U.base, tone: 'ok', offset: 0, bornAt: now + fresh.length * 0.6 });
      }
    }
    s.ready = true;
    if (fresh.length === 0) return;
    const keys = new Set(fresh.map((f) => f.key));
    const add = setTimeout(() => setShots((x) => [...x, ...fresh]), 0);
    const rm = setTimeout(() => setShots((x) => x.filter((f) => !keys.has(f.key))), 12000);
    return () => {
      clearTimeout(add);
      clearTimeout(rm);
    };
  }, [proposals, transfers, loading, error]);

  const tokens = useMemo(() => [...loops, ...shots], [loops, shots]);
  const refs = useRef(new Map<string, SVGGElement>());

  useEffect(() => {
    if (reduced || tokens.length === 0) return;
    let raf = 0;
    let running = true;
    const frame = (ms: number) => {
      const t = ms / 1000;
      for (const tok of tokens) {
        const g = refs.current.get(tok.key);
        if (!g) continue;
        const st = tokenAt(tok, t);
        if (!st) {
          g.setAttribute('opacity', '0');
          continue;
        }
        g.setAttribute('opacity', Math.max(0, Math.min(1, st.o)).toFixed(3));
        const cs = g.children;
        for (let i = 0; i < cs.length; i++) {
          const p = routePoint(Math.max(0, st.u - i * 0.05));
          cs[i]!.setAttribute('cx', p.x.toFixed(1));
          cs[i]!.setAttribute('cy', p.y.toFixed(1));
        }
      }
      if (running) raf = requestAnimationFrame(frame);
    };
    const onVis = () => {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(raf);
      } else if (!running) {
        running = true;
        raf = requestAnimationFrame(frame);
      }
    };
    raf = requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      running = false;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [tokens, reduced]);

  const idle = !loading && !error && loops.length === 0 && shots.length === 0;
  const badges: Partial<Record<NodeId, Badge[]>> = {
    guardian: sum.guardianRejects ? [{ n: sum.guardianRejects, tone: 'danger', text: 'stopped' }] : [],
    approval: [...(sum.pending ? [{ n: sum.pending, tone: 'warn' as const, text: 'awaiting' }] : []), ...(sum.ownerRejects ? [{ n: sum.ownerRejects, tone: 'danger' as const, text: 'rejected' }] : [])],
    cctp: [
      ...(sum.approved ? [{ n: sum.approved, tone: 'gold' as const, text: 'ready' }] : []),
      ...(sum.inFlight ? [{ n: sum.inFlight, tone: 'base' as const, text: 'in flight' }] : []),
      ...(sum.failed ? [{ n: sum.failed, tone: 'danger' as const, text: 'failed' }] : []),
    ],
    base: sum.verified ? [{ n: sum.verified, tone: 'ok', text: 'verified' }] : [],
  };
  const holding: Partial<Record<NodeId, ToneKey>> = { ...(sum.pending ? { approval: 'warn' as const } : {}), ...(sum.approved ? { cctp: 'gold' as const } : {}) };

  const latest = sum.latest;
  const status = error
    ? `Live data unavailable (${error}). Showing the pipeline only.`
    : loading
    ? 'Loading live treasury activity…'
    : idle
      ? `Idle — nothing awaiting approval or in flight.${latest ? ` Last proposal #${latest.id}: ${latest.status === 'Rejected' ? (latest.reject === 'Owner' ? 'rejected by the owner' : `stopped by the Guardian (${latest.reject})`) : latest.status}.` : ''}`
      : [
          sum.pending && `${sum.pending} awaiting owner approval`,
          sum.approved && `${sum.approved} approved, awaiting execution`,
          sum.inFlight && `${sum.inFlight} CCTP transfer${sum.inFlight > 1 ? 's' : ''} in flight`,
          shots.length > 0 && 'new activity',
        ]
          .filter(Boolean)
          .join(' · ');

  const desc = `Pipeline from the Stellar treasury through the Arena, agents, the on-chain Guardian, owner approval and Circle CCTP to Base Sepolia. ${status} Recent: ${sum.guardianRejects} stopped by the Guardian, ${sum.verified} transfers verified on Base Sepolia, ${sum.failed} failed.`;

  return (
    <figure className={cx('relative', className)} data-testid="orbit-flow" data-idle={idle ? 'true' : 'false'}>
      <div className="relative mx-auto aspect-[760/440] w-full max-w-[56rem]">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={`${uid}t ${uid}d`} className="absolute inset-0 h-full w-full overflow-visible">
          <title id={`${uid}t`}>ORBIT treasury flow</title>
          <desc id={`${uid}d`}>{desc}</desc>
          <defs>
            <radialGradient id={`${uid}core`} cx="50%" cy="38%" r="62%">
              <stop offset="0%" stopColor="#f4f5f7" />
              <stop offset="100%" stopColor="#9aa3b1" />
            </radialGradient>
          </defs>

          <ellipse cx={C.x} cy={C.y} rx={RX + 34} ry={RY + 30} fill="none" stroke="#1a2130" strokeDasharray="1 7" />
          <ellipse cx={C.x} cy={C.y} rx={RX} ry={RY} fill="none" stroke="#2f3a4d" strokeWidth={1.4} />
          {!reduced && (
            <ellipse
              cx={C.x}
              cy={C.y}
              rx={RX}
              ry={RY}
              fill="none"
              stroke="#cbd1db"
              strokeOpacity={idle ? 0.12 : 0.22}
              strokeWidth={1.4}
              strokeDasharray="2 22"
              style={{ animation: `orbit-dash ${idle ? 9 : 3.2}s linear infinite` }}
            />
          )}
          <ellipse cx={C.x} cy={C.y} rx={RX * 0.46} ry={RY * 0.46} fill="none" stroke="#1a2130" />
          <line x1={C.x} y1={C.y} x2={P.arena.x} y2={P.arena.y} stroke="#2f3a4d" strokeWidth={1.2} strokeDasharray="3 5" />
          <path d={`M ${P.cctp.x} ${P.cctp.y} Q ${BRIDGE_CTRL.x} ${BRIDGE_CTRL.y} ${P.base.x} ${P.base.y}`} fill="none" stroke="#33466a" strokeWidth={1.6} strokeDasharray="5 5" />

          {sum.guardianRejects > 0 && (
            <g transform={`translate(${P.guardian.x + 34} ${P.guardian.y - 4})`}>
              <circle r="9" fill="#33191a" stroke="#e2716a" strokeWidth="1.2" />
              <path d="M-3.5 -3.5 L3.5 3.5 M3.5 -3.5 L-3.5 3.5" stroke="#e2716a" strokeWidth="1.6" strokeLinecap="round" />
            </g>
          )}
          {sum.verified > 0 && (
            <g transform={`translate(${P.base.x + 32} ${P.base.y - 4})`}>
              <circle r="9" fill="#13291f" stroke="#62bd8e" strokeWidth="1.2" />
              <path d="M-4 0 L-1 3 L4 -3" stroke="#62bd8e" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          )}

          <circle cx={C.x} cy={C.y} r={36} fill="#0d1119" stroke="#2a3445" />
          <circle cx={C.x} cy={C.y} r={22} fill={`url(#${uid}core)`} />

          {tokens.map((tok) => {
            if (reduced && tok.mode === 'once') return null;
            const color = COLORS[tok.tone];
            const p = reduced ? routePoint(tok.mode === 'bridge' ? 5.5 : tok.stopU) : C;
            return (
              <g
                key={tok.key}
                ref={(el) => {
                  if (el) refs.current.set(tok.key, el);
                  else refs.current.delete(tok.key);
                }}
                opacity={reduced ? 1 : 0}
                data-token={tok.mode}
              >
                <circle r={6} fill={color} cx={p.x} cy={p.y} />
                <circle r={4.2} fill={color} fillOpacity={0.45} cx={p.x} cy={p.y} />
                <circle r={2.8} fill={color} fillOpacity={0.22} cx={p.x} cy={p.y} />
              </g>
            );
          })}
        </svg>

        <Link
          href="/treasury"
          className="absolute w-40 rounded-lg pt-9 text-center sm:pt-12"
          style={{ top: `${(C.y / H) * 100}%`, left: `${(C.x / W) * 100}%`, transform: 'translate(-50%, 0)' }}
          aria-label="Stellar treasury: open the treasury page"
        >
          <span className="block text-xs font-semibold text-fg sm:text-sm">Stellar Treasury</span>
          {centerSub && <span className="num hidden text-xs text-fg-faint sm:block">{centerSub}</span>}
        </Link>

        {NODES.map((n) => {
          const hold = holding[n.id];
          const below = n.y > C.y;
          return (
            <Link
              key={n.id}
              href={n.href}
              className="group absolute flex flex-col items-center rounded-xl outline-offset-4"
              style={{ left: `${(n.x / W) * 100}%`, top: `${(n.y / H) * 100}%`, transform: 'translate(-50%, -50%)' }}
              data-node={n.id}
            >
              {!below && <NodeLabel n={n} badges={badges[n.id] ?? []} />}
              <span
                aria-hidden
                className={cx(
                  'relative grid size-8 place-items-center rounded-full border font-display text-xs font-semibold transition-[border-color,transform] duration-200 group-hover:scale-105 group-hover:border-champagne/70 sm:size-11 sm:text-sm',
                  n.id === 'base' ? 'border-remote/50 bg-remote-dim text-remote' : n.id === 'guardian' ? 'border-ok/40 bg-ok-dim text-ok' : 'border-edge bg-ink-800 text-silver',
                )}
              >
                {hold && <span className="absolute -inset-1.5 animate-breathe rounded-full border" style={{ borderColor: COLORS[hold] }} />}
                {n.glyph}
              </span>
              {below && <NodeLabel n={n} badges={badges[n.id] ?? []} below />}
            </Link>
          );
        })}
      </div>

      <figcaption className="mt-4 space-y-3">
        <p className="flex items-start gap-2 text-sm text-fg-muted" role="status" aria-live="polite" data-testid="orbit-status">
          <span aria-hidden className={cx('mt-1.5 inline-block size-2 shrink-0 rounded-full', loading ? 'bg-fg-faint' : idle ? 'bg-silver-dim' : 'animate-breathe bg-warn')} />
          {status}
        </p>
        {showLegend && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-fg-faint">
            {(
              [
                ['warn', 'awaiting approval'],
                ['gold', 'approved'],
                ['base', 'CCTP in flight'],
                ['ok', 'verified on Base'],
                ['danger', 'rejected / failed'],
              ] as const
            ).map(([k, l]) => (
              <li key={k} className="flex items-center gap-1.5">
                <span aria-hidden className="inline-block size-2 rounded-full" style={{ background: COLORS[k] }} />
                {l}
              </li>
            ))}
          </ul>
        )}
      </figcaption>
    </figure>
  );
}

function NodeLabel({ n, badges, below }: { n: NodeDef; badges: Badge[]; below?: boolean }) {
  return (
    <span className={cx('flex flex-col items-center whitespace-nowrap', below ? 'mt-1.5' : 'mb-1.5')}>
      <span className="text-xs font-medium text-fg transition-colors group-hover:text-champagne sm:text-[0.8125rem]">
        <span className="sm:hidden">{n.short}</span>
        <span className="hidden sm:inline">{n.label}</span>
      </span>
      {badges.length > 0 && (
        <span className="mt-0.5 hidden gap-1 sm:flex">
          {badges.map((b) => (
            <span key={b.text} className="num rounded-full border px-1.5 text-xs leading-[1.1rem]" style={{ color: COLORS[b.tone], borderColor: `${COLORS[b.tone]}55` }}>
              {b.n} {b.text}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}

/** Backwards-compatible wrapper (transfers only). */
export function OrbitalMap({ transfers = [] }: { transfers?: TransferView[] }) {
  return <OrbitFlow transfers={transfers} />;
}
