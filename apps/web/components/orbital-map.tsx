import { useId } from 'react';
import type { TransferView } from '@orbit/core/view-types';
import { fmtUsdc } from '@/lib/format';

const CX = 200;
const CY = 170;

/** Base Sepolia sits on the integrated orbit; planned adapters sit on an outer, dashed orbit. */
const BASE = { x: CX + 128, y: CY - 62 };
const PLANNED = [
  { name: 'LayerZero', x: CX - 170, y: CY + 40 },
  { name: 'Axelar', x: CX - 70, y: CY - 148 },
];

function arcPath(i: number) {
  // Slightly different curvature per transfer so multiple arcs stay readable.
  const bend = 70 + (i % 4) * 16;
  const mx = (CX + BASE.x) / 2 - bend * 0.35;
  const my = (CY + BASE.y) / 2 - bend;
  return `M ${CX} ${CY} Q ${mx} ${my} ${BASE.x} ${BASE.y}`;
}

function arcColor(t: TransferView) {
  if (t.state === 'Failed') return '#df6b60';
  if (t.state === 'Completed' && t.verified) return '#5fb98a';
  if (t.state === 'AwaitingGas') return '#d8a648';
  return '#7f9fd0';
}

function inFlight(t: TransferView) {
  return !(t.state === 'Completed' || t.state === 'Failed');
}

/**
 * Orbital network map. Topology is static (what ORBIT is wired to); arcs are drawn
 * only for real transfers passed in. Moving dots mark transfers still in flight.
 */
export function OrbitalMap({ transfers = [], title = 'Network map', compact }: { transfers?: TransferView[]; title?: string; compact?: boolean }) {
  const uid = 'om' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const shown = transfers.slice(0, 8);
  const live = shown.filter(inFlight).length;
  const desc =
    shown.length === 0
      ? 'Stellar testnet at the centre, Base Sepolia on the CCTP orbit. LayerZero and Axelar are planned and not integrated. No transfers to show.'
      : `Stellar testnet at the centre with ${shown.length} CCTP transfer arcs to Base Sepolia, ${live} still in flight.`;
  return (
    <figure className="relative">
      <svg viewBox="0 0 400 340" role="img" aria-labelledby={`${uid}t ${uid}d`} className={compact ? 'h-auto w-full max-h-72' : 'h-auto w-full'}>
        <title id={`${uid}t`}>{title}</title>
        <desc id={`${uid}d`}>{desc}</desc>
        <defs>
          <radialGradient id={`${uid}core`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f4f5f7" />
            <stop offset="100%" stopColor="#aab2bf" />
          </radialGradient>
        </defs>

        {/* outer planned orbit */}
        <circle cx={CX} cy={CY} r={172} fill="none" stroke="#232c3b" strokeDasharray="2 6" />
        {/* CCTP orbit */}
        <circle cx={CX} cy={CY} r={142} fill="none" stroke="#2c374a" />
        <circle cx={CX} cy={CY} r={84} fill="none" stroke="#1f2838" />

        {/* transfer arcs */}
        {shown.map((t, i) => {
          const d = arcPath(i);
          const color = arcColor(t);
          const moving = inFlight(t);
          return (
            <g key={t.id}>
              <path d={d} fill="none" stroke={color} strokeOpacity={moving ? 0.9 : 0.55} strokeWidth={1.4} strokeDasharray={moving ? '4 6' : undefined} className={moving ? 'animate-orbit' : undefined} />
              {moving && (
                <circle r="3" fill={color}>
                  <animateMotion dur="3.2s" repeatCount="indefinite" path={d} />
                </circle>
              )}
              <title>{`${fmtUsdc(t.burned || t.amount)} USDC · ${t.state}${t.verified ? ' · verified' : ''}`}</title>
            </g>
          );
        })}

        {/* planned, not integrated */}
        {PLANNED.map((p) => (
          <g key={p.name} opacity={0.5}>
            <circle cx={p.x} cy={p.y} r={9} fill="#0f131b" stroke="#6d7686" strokeDasharray="2 3" />
            <text x={p.x} y={p.y + 24} textAnchor="middle" fontSize="10" fill="#6d7686">
              {p.name}
            </text>
            <text x={p.x} y={p.y + 36} textAnchor="middle" fontSize="8.5" fill="#6d7686">
              planned · not integrated
            </text>
          </g>
        ))}

        {/* Base Sepolia */}
        <g>
          <circle cx={BASE.x} cy={BASE.y} r={13} fill="#1c2840" stroke="#7f9fd0" strokeWidth={1.4} />
          <text x={BASE.x} y={BASE.y + 4} textAnchor="middle" fontSize="9" fontWeight={600} fill="#c9d6ec">
            B
          </text>
          <text x={BASE.x} y={BASE.y + 30} textAnchor="middle" fontSize="11" fill="#c4cad4">
            Base Sepolia
          </text>
          <text x={BASE.x} y={BASE.y + 43} textAnchor="middle" fontSize="8.5" fill="#8f98a7">
            CCTP domain 6
          </text>
        </g>

        {/* Stellar core */}
        <circle cx={CX} cy={CY} r={26} fill={`url(#${uid}core)`} />
        <text x={CX} y={CY + 4} textAnchor="middle" fontSize="10" fontWeight={700} fill="#0b0e14" letterSpacing="1">
          XLM
        </text>
        <text x={CX} y={CY + 46} textAnchor="middle" fontSize="12" fontWeight={600} fill="#e7e9ee">
          Stellar Testnet
        </text>
        <text x={CX} y={CY + 60} textAnchor="middle" fontSize="8.5" fill="#8f98a7">
          treasury · Guardian · arena · domain 27
        </text>
      </svg>
      {!compact && (
        <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-fg-faint">
          <span>
            <span className="mr-1 inline-block h-0.5 w-4 bg-remote align-middle" />
            in flight
          </span>
          <span>
            <span className="mr-1 inline-block h-0.5 w-4 bg-ok align-middle" />
            completed · verified
          </span>
          <span>
            <span className="mr-1 inline-block h-0.5 w-4 bg-danger align-middle" />
            failed
          </span>
          <span>dashed nodes: planned, not integrated</span>
        </figcaption>
      )}
    </figure>
  );
}
