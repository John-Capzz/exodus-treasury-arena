/*
 * ORBIT illustration and identity library. Use these everywhere instead of ad-hoc icons.
 *
 * - Icon: a 24px line-icon set (1.75 stroke, round caps). Inherits currentColor.
 * - STAGES: the six stops of the ORBIT loop. Each has its own planet colour and icon, used in
 *   the signature orbit, the landing journey, the tour and the page headers.
 * - ROLES: the five agent roles (Scout, Strategist, Guardian, Executor, Auditor).
 * - Planet / RoleBadge / AgentAvatar: illustrated identities built from those definitions.
 */
import type { ReactNode } from 'react';
import { cx, type Accent } from './ui';

export type IconName =
  | 'forecast'
  | 'strategy'
  | 'shield'
  | 'approve'
  | 'bridge'
  | 'target'
  | 'vault'
  | 'radar'
  | 'rocket'
  | 'audit'
  | 'trophy'
  | 'pulse'
  | 'spark'
  | 'clock'
  | 'arrow'
  | 'check'
  | 'cross'
  | 'lock'
  | 'flag'
  | 'gear'
  | 'list'
  | 'home';

const PATHS: Record<IconName, ReactNode> = {
  // Crystal ball: a forecast.
  forecast: (
    <>
      <circle cx="12" cy="10.5" r="6.5" />
      <path d="M9.2 8.6a3.2 3.2 0 0 1 2.6-1.6" />
      <path d="M7 19.5h10M8.5 17l-1 2.5M15.5 17l1 2.5" />
    </>
  ),
  // Compass: a strategy.
  strategy: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M14.8 9.2l-1.6 4-4 1.6 1.6-4z" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3.2l7 2.6v5.4c0 4.3-2.9 7.9-7 9.6-4.1-1.7-7-5.3-7-9.6V5.8z" />
      <path d="M9 12l2.2 2.2L15.2 10" />
    </>
  ),
  // Key: the owner's authority.
  approve: (
    <>
      <circle cx="8.5" cy="12" r="4" />
      <path d="M12.5 12H20.5M17.5 12v3M20.5 12v2" />
    </>
  ),
  bridge: (
    <>
      <path d="M3 16c3-6 15-6 18 0" />
      <path d="M3 16h18M7 16v-3M12 16v-4.5M17 16v-3" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="0.9" fill="currentColor" />
    </>
  ),
  vault: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="3" />
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 8.8v1M12 14.2v1M8.8 12h1M14.2 12h1M6.5 19v1.5M17.5 19v1.5" />
    </>
  ),
  radar: (
    <>
      <path d="M12 12l5.5-5.5" />
      <path d="M20.5 12A8.5 8.5 0 1 1 12 3.5" />
      <path d="M16.5 12A4.5 4.5 0 1 1 12 7.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </>
  ),
  rocket: (
    <>
      <path d="M13.5 15.5l-5-5c1.5-4 5-7 10.5-7 0 5.5-3 9-7 10.5z" />
      <path d="M8.5 10.5L5 11l-1.5 2.5 3.5.5M13.5 15.5L13 19l-2.5 1.5-.5-3.5" />
      <circle cx="15" cy="9" r="1.4" />
    </>
  ),
  audit: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5 5M8 10.6l1.8 1.8 3-3.2" />
    </>
  ),
  trophy: (
    <>
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v3.5M8.5 20h7M9.5 20l.8-3.5h3.4l.8 3.5" />
    </>
  ),
  pulse: <path d="M3 12h4l2.5-6 4 12 2.5-6h5" />,
  spark: <path d="M12 3.5l1.9 5.6 5.6 1.9-5.6 1.9-1.9 5.6-1.9-5.6L4.5 11l5.6-1.9z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  cross: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  flag: <path d="M5.5 20.5V4M5.5 4.5h11l-2 4 2 4h-11" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4L6 18M18 18l-1.6-1.6M7.6 7.6L6 6" />
    </>
  ),
  list: <path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" />,
  home: (
    <>
      <path d="M4 11l8-6.5 8 6.5" />
      <path d="M6 9.5V19h12V9.5" />
    </>
  ),
};

export function Icon({ name, size = 20, className, strokeWidth = 1.75 }: { name: IconName; size?: number; className?: string; strokeWidth?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={cx('shrink-0', className)}
    >
      {PATHS[name]}
    </svg>
  );
}

// ---------------------------------------------------------------- the ORBIT loop

export type StageId = 'arena' | 'agents' | 'guardian' | 'approval' | 'cctp' | 'base';

export type StageDef = {
  id: StageId;
  n: number;
  verb: string; // one-word action
  name: string; // the place
  line: string; // one plain sentence
  icon: IconName;
  accent: Accent;
  /** Planet gradient: light → dark. */
  planet: [string, string];
  href: string;
};

export const STAGES: StageDef[] = [
  { id: 'arena', n: 1, verb: 'Forecast', name: 'Arena', line: 'People forecast oracle-resolved YES/NO markets with virtual points.', icon: 'forecast', accent: 'coral', planet: ['#ffa07f', '#ff6b3d'], href: '/arena' },
  { id: 'agents', n: 2, verb: 'Strategise', name: 'Agents', line: 'Strategy agents turn the crowd and two oracles into a treasury move.', icon: 'strategy', accent: 'lavender', planet: ['#b3a9ff', '#7c6cf2'], href: '/agents' },
  { id: 'guardian', n: 3, verb: 'Guard', name: 'Guardian', line: 'The on-chain Guardian checks every move against your policy.', icon: 'shield', accent: 'mint', planet: ['#6fdca4', '#22b46e'], href: '/proposals' },
  { id: 'approval', n: 4, verb: 'Approve', name: 'You', line: 'Anything above your threshold waits for your signature.', icon: 'approve', accent: 'amber', planet: ['#ffd27a', '#f0a020'], href: '/proposals' },
  { id: 'cctp', n: 5, verb: 'Execute', name: 'Circle CCTP', line: 'The treasury contract burns USDC on Stellar through Circle CCTP.', icon: 'bridge', accent: 'cobalt', planet: ['#7d8ffa', '#2b45e0'], href: '/crosschain' },
  { id: 'base', n: 6, verb: 'Verify', name: 'Base Sepolia', line: 'USDC is minted on Base, then independently verified.', icon: 'target', accent: 'sky', planet: ['#8fd0ff', '#38a3ee'], href: '/crosschain' },
];

export const stage = (id: StageId) => STAGES.find((s) => s.id === id)!;

// ---------------------------------------------------------------- agent roles

export type RoleId = 'scout' | 'strategist' | 'guardian' | 'executor' | 'auditor';

export type RoleDef = { id: RoleId; name: string; job: string; icon: IconName; accent: Accent; planet: [string, string]; where: string };

export const ROLES: RoleDef[] = [
  { id: 'scout', name: 'Scout', job: 'Reads Reflector, RedStone and the Arena crowd, and turns them into signals.', icon: 'radar', accent: 'sky', planet: ['#8fd0ff', '#38a3ee'], where: 'off-chain, every 5 min' },
  { id: 'strategist', name: 'Strategist', job: 'Turns signals into one treasury move and publishes its reasoning with a hash.', icon: 'strategy', accent: 'lavender', planet: ['#b3a9ff', '#7c6cf2'], where: 'off-chain · Vega & Rigel' },
  { id: 'guardian', name: 'Guardian', job: 'Checks every proposal against the owner’s policy. Lives in the contract; cannot be bypassed.', icon: 'shield', accent: 'mint', planet: ['#6fdca4', '#22b46e'], where: 'on-chain · orbit_treasury' },
  { id: 'executor', name: 'Executor', job: 'Executes approved proposals. The contract re-checks the policy before any USDC moves.', icon: 'rocket', accent: 'cobalt', planet: ['#7d8ffa', '#2b45e0'], where: 'worker → contract' },
  { id: 'auditor', name: 'Auditor', job: 'Verifies the Base Sepolia mint independently and updates reputation from evidence.', icon: 'audit', accent: 'coral', planet: ['#ffa07f', '#ff6b3d'], where: 'off-chain, from chain data' },
];

export const role = (id: RoleId) => ROLES.find((r) => r.id === id)!;

// ---------------------------------------------------------------- illustrated identities

/** A small glossy planet with an icon. `ring` draws a tilted orbit ring around it. */
export function Planet({
  colors,
  icon,
  size = 44,
  ring,
  className,
  children,
}: {
  colors: [string, string];
  icon?: IconName;
  size?: number;
  ring?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <span aria-hidden className={cx('relative inline-grid shrink-0 place-items-center', className)} style={{ width: size, height: size }}>
      {ring && (
        <svg className="absolute -inset-[30%] h-[160%] w-[160%] overflow-visible" viewBox="0 0 100 100">
          <ellipse cx="50" cy="50" rx="46" ry="17" fill="none" stroke={colors[1]} strokeOpacity="0.45" strokeWidth="2" transform="rotate(-18 50 50)" />
        </svg>
      )}
      <span
        className="absolute inset-0 rounded-full"
        style={{ background: `radial-gradient(circle at 32% 28%, ${colors[0]} 0%, ${colors[1]} 70%)`, boxShadow: `0 8px 18px -8px ${colors[1]}` }}
      />
      <span className="absolute top-[16%] left-[22%] h-[22%] w-[30%] rounded-full bg-white/45 blur-[1px]" />
      <span className="relative text-white">{icon ? <Icon name={icon} size={Math.round(size * 0.48)} strokeWidth={2} /> : children}</span>
    </span>
  );
}

export function StagePlanet({ id, size = 44, ring }: { id: StageId; size?: number; ring?: boolean }) {
  const s = stage(id);
  return <Planet colors={s.planet} icon={s.icon} size={size} ring={ring} />;
}

export function RolePlanet({ id, size = 44, ring }: { id: RoleId; size?: number; ring?: boolean }) {
  const r = role(id);
  return <Planet colors={r.planet} icon={r.icon} size={size} ring={ring} />;
}

/** Strategist instance avatar (Vega, Rigel…): a planet with the agent's initial; style sets its colour. */
export function AgentAvatar({ name, style, size = 44 }: { name: string; style: 'careful' | 'aggressive'; size?: number }) {
  const colors: [string, string] = style === 'careful' ? ['#b3a9ff', '#7c6cf2'] : ['#ffa07f', '#ff6b3d'];
  return (
    <Planet colors={colors} size={size} ring>
      <span className="font-display font-bold" style={{ fontSize: Math.round(size * 0.42) }}>
        {name.slice(0, 1)}
      </span>
    </Planet>
  );
}

/** The ORBIT logo mark: cobalt planet, a ring, a coral moon. */
export function OrbitMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <defs>
        <radialGradient id="orbit-mark-g" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#6f84ff" />
          <stop offset="100%" stopColor="#1c2fa8" />
        </radialGradient>
      </defs>
      <ellipse cx="16" cy="16" rx="14.5" ry="6" fill="none" stroke="#131a3a" strokeOpacity="0.85" strokeWidth="1.6" transform="rotate(-24 16 16)" />
      <circle cx="16" cy="16" r="7" fill="url(#orbit-mark-g)" />
      <path d="M3.6 21.2 A14.5 6 -24 0 0 28.4 10.8" fill="none" stroke="#131a3a" strokeOpacity="0.85" strokeWidth="1.6" transform="rotate(0 16 16)" />
      <circle cx="27.6" cy="9.4" r="2.6" fill="#ff6b3d" />
    </svg>
  );
}
