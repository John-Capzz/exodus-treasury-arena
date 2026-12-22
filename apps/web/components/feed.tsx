import Link from 'next/link';
import type { AuditEvent, SignalView, MissionView } from '@exodus-arena/core/view-types';
import { fmtDate } from '@/lib/format';
import { Chip, cx, Dot, EvidenceBadge, TxLink } from './ui';
import { Icon, type IconName } from './glyphs';
import { Ago, Countdown } from './time';

// ---------------------------------------------------------------- event identity

/**
 * One visual identity per audit event type, using the stage colours from DESIGN.md:
 * Arena coral, agents lavender, Guardian mint (red when it stops something), approvals amber,
 * execution / CCTP cobalt and sky, verified mint.
 */
type EventStyle = { icon: IconName; tint: string; label: string };

const T = {
  coral: 'bg-coral-soft text-coral-ink',
  lavender: 'bg-lavender-soft text-lavender-ink',
  mint: 'bg-mint-soft text-ok',
  red: 'bg-danger-dim text-danger',
  amber: 'bg-warn-dim text-warn',
  cobalt: 'bg-cobalt-soft text-cobalt',
  sky: 'bg-sky-soft text-sky-ink',
  neutral: 'bg-ink-750 text-silver',
};

export const EVENT_STYLE: Record<AuditEvent['type'], EventStyle> = {
  market_created: { icon: 'forecast', tint: T.coral, label: 'Market opened' },
  predicted: { icon: 'forecast', tint: T.coral, label: 'Forecast' },
  market_resolved: { icon: 'flag', tint: T.coral, label: 'Market resolved' },
  scored: { icon: 'trophy', tint: T.coral, label: 'Scored' },
  signal: { icon: 'radar', tint: T.sky, label: 'Signal' },
  agent_decision: { icon: 'strategy', tint: T.lavender, label: 'Agent decision' },
  proposal_created: { icon: 'shield', tint: T.mint, label: 'Passed the Guardian' },
  proposal_rejected: { icon: 'shield', tint: T.red, label: 'Stopped by the Guardian' },
  proposal_approved: { icon: 'approve', tint: T.amber, label: 'Owner approved' },
  proposal_owner_rejected: { icon: 'cross', tint: T.red, label: 'Owner rejected' },
  proposal_executed: { icon: 'rocket', tint: T.cobalt, label: 'Executed' },
  proposal_expired: { icon: 'clock', tint: T.amber, label: 'Expired' },
  proposal_cancelled: { icon: 'cross', tint: T.neutral, label: 'Cancelled' },
  cctp_burn: { icon: 'bridge', tint: T.cobalt, label: 'CCTP burn' },
  cctp_attested: { icon: 'bridge', tint: T.sky, label: 'Circle attestation' },
  cctp_minted: { icon: 'check', tint: T.mint, label: 'Verified on Base' },
  cctp_failed: { icon: 'cross', tint: T.red, label: 'Transfer failed' },
  policy_set: { icon: 'gear', tint: T.neutral, label: 'Policy' },
  recipient_set: { icon: 'gear', tint: T.neutral, label: 'Recipient' },
  agent_set: { icon: 'gear', tint: T.neutral, label: 'Agent access' },
  paused: { icon: 'lock', tint: T.red, label: 'Paused' },
  unpaused: { icon: 'lock', tint: T.mint, label: 'Unpaused' },
  withdrawn: { icon: 'vault', tint: T.cobalt, label: 'Withdrawn' },
};

const FALLBACK: EventStyle = { icon: 'pulse', tint: T.neutral, label: 'Event' };
export const eventStyle = (type: AuditEvent['type']): EventStyle => EVENT_STYLE[type] ?? FALLBACK;

/** Rounded, tinted icon tile for one event type. */
export function EventIcon({ type, size = 'md' }: { type: AuditEvent['type']; size?: 'sm' | 'md' }) {
  const s = eventStyle(type);
  return (
    <span aria-hidden className={cx('grid shrink-0 place-items-center', size === 'sm' ? 'size-8 rounded-xl' : 'size-10 rounded-lg', s.tint)}>
      <Icon name={s.icon} size={size === 'sm' ? 16 : 19} strokeWidth={2} />
    </span>
  );
}

/** The links an event carries: proposal, market, mission, transaction. */
export function EventLinks({ e }: { e: AuditEvent }) {
  return (
    <>
      {e.proposalId !== undefined && (
        <Link className="font-medium text-cobalt hover:underline" href={`/proposals/${e.proposalId}`}>
          Proposal #{e.proposalId}
        </Link>
      )}
      {e.marketId !== undefined && e.marketId > 0 && (
        <Link className="font-medium text-coral-ink hover:underline" href={`/arena/${e.marketId}`}>
          Market #{e.marketId}
        </Link>
      )}
      {e.missionId !== undefined && e.missionId > 0 && <span>Mission #{e.missionId}</span>}
      {e.tx && <TxLink tx={e.tx} />}
    </>
  );
}

export function AuditTimeline({ events, compact }: { events: AuditEvent[]; compact?: boolean }) {
  return (
    <ol className="relative">
      {events.map((e, i) => (
        <li key={e.id} className="relative flex gap-3.5 pb-5 last:pb-0">
          {i < events.length - 1 && <span aria-hidden className="absolute top-9 bottom-0 left-4 w-px -translate-x-1/2 bg-line" />}
          <EventIcon type={e.type} size="sm" />
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="text-sm font-semibold text-navy">{e.title}</p>
              <EvidenceBadge evidence={e.evidence} />
            </div>
            {!compact && e.detail && <p className="mt-0.5 text-sm break-words text-fg-muted">{e.detail}</p>}
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-faint">
              <span title={fmtDate(e.at)}>
                <Ago at={e.at} />
              </span>
              <span>{eventStyle(e.type).label}</span>
              <EventLinks e={e} />
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

// ---------------------------------------------------------------- signals

const SIGNAL_KIND: Record<SignalView['kind'], { icon: IconName; tint: string; label: string }> = {
  oracle: { icon: 'radar', tint: T.sky, label: 'Oracle price' },
  consensus: { icon: 'forecast', tint: T.coral, label: 'Arena crowd' },
  movement: { icon: 'pulse', tint: T.cobalt, label: 'Price movement' },
  agreement: { icon: 'check', tint: T.mint, label: 'Oracle agreement' },
};

const FRESH: Record<SignalView['freshness'], { tone: 'ok' | 'warn' | 'danger'; label: string }> = {
  fresh: { tone: 'ok', label: 'Fresh' },
  stale: { tone: 'warn', label: 'Stale' },
  missing: { tone: 'danger', label: 'Missing' },
};

export function SignalsList({ signals }: { signals: SignalView[] }) {
  return (
    <ul className="divide-y divide-line">
      {signals.map((s) => {
        const k = SIGNAL_KIND[s.kind] ?? { icon: 'pulse' as IconName, tint: T.neutral, label: s.kind };
        const f = FRESH[s.freshness] ?? FRESH.missing;
        return (
          <li key={s.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
            <span aria-hidden className={cx('grid size-9 shrink-0 place-items-center rounded-xl', k.tint)}>
              <Icon name={k.icon} size={17} strokeWidth={2} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-navy">
                <span className="font-semibold">{s.asset}</span>
                <span className="text-fg-faint"> · </span>
                <span className="num break-words">{s.value}</span>
              </p>
              <p className="mt-0.5 text-xs break-words text-fg-faint">
                {k.label} · {s.source} · {s.reliability}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-fg-muted" title={fmtDate(s.timestamp)}>
                <Dot tone={f.tone} />
                {f.label}
                <span className="font-normal text-fg-faint">
                  · <Ago at={s.timestamp} />
                </span>
              </span>
              <EvidenceBadge evidence={s.evidence} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------- missions

const KIND_LABEL: Record<MissionView['kind'], string> = {
  MarketForecast: 'Market forecast',
  TreasuryStrategy: 'Treasury strategy',
  CrossChainExecution: 'Cross-chain execution',
  AgentReliability: 'Agent reliability',
  RiskManagement: 'Risk management',
};

export function MissionCard({ m }: { m: MissionView }) {
  return (
    <article className="card card-interactive relative overflow-hidden p-5">
      <span aria-hidden className={`absolute inset-y-5 left-0 w-1 rounded-r-full ${m.status === 'Active' ? 'bg-coral' : m.status === 'Upcoming' ? 'bg-silver-dim' : 'bg-edge'}`} />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-coral-ink">
            Mission #{m.id} · {KIND_LABEL[m.kind] ?? m.kind}
          </p>
          <h3 className="mt-1 font-display text-[1.0625rem] font-medium tracking-[-0.01em] text-navy">{m.title}</h3>
        </div>
        <Chip tone={m.status === 'Active' ? 'gold' : m.status === 'Upcoming' ? 'neutral' : 'muted'}>{m.status}</Chip>
      </div>
      <p className="mt-2 text-sm text-fg-muted">
        {m.marketIds.length} market{m.marketIds.length === 1 ? '' : 's'} · {m.proposalIds.length} linked proposal{m.proposalIds.length === 1 ? '' : 's'} ·{' '}
        <span className="font-semibold text-coral-ink">{m.rewardXp} XP</span>
      </p>
      <p className="mt-1 flex items-center gap-1.5 text-xs text-fg-faint">
        <Icon name="clock" size={14} />
        {m.status === 'Upcoming' ? (
          <>
            starts in <Countdown to={m.start} past="now" />
          </>
        ) : m.status === 'Active' ? (
          <>
            ends in <Countdown to={m.end} past="ending" />
          </>
        ) : (
          <>ended {fmtDate(m.end)}</>
        )}
      </p>
      {m.marketIds.length > 0 && (
        <p className="mt-3 flex flex-wrap gap-1.5 text-xs">
          {m.marketIds.slice(0, 6).map((id) => (
            <Link
              key={id}
              href={`/arena/${id}`}
              className="rounded-full bg-coral-soft px-2.5 py-1 font-semibold text-coral-ink transition-colors hover:bg-coral hover:text-[#f4f1e8]"
            >
              Market #{id}
            </Link>
          ))}
        </p>
      )}
    </article>
  );
}
