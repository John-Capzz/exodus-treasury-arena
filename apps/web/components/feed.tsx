import Link from 'next/link';
import type { AuditEvent, SignalView, MissionView } from '@orbit/core/view-types';
import { fmtDate } from '@/lib/format';
import { Chip, EvidenceBadge, TxLink } from './ui';
import { Ago, Countdown } from './time';

const TYPE_TONE: Partial<Record<AuditEvent['type'], 'ok' | 'warn' | 'danger' | 'gold' | 'base'>> = {
  proposal_rejected: 'danger',
  proposal_owner_rejected: 'danger',
  proposal_approved: 'ok',
  proposal_executed: 'ok',
  cctp_minted: 'ok',
  cctp_failed: 'danger',
  cctp_burn: 'base',
  cctp_attested: 'base',
  paused: 'danger',
  unpaused: 'ok',
  policy_set: 'gold',
  scored: 'gold',
  proposal_expired: 'warn',
};

export function AuditTimeline({ events, compact }: { events: AuditEvent[]; compact?: boolean }) {
  return (
    <ol className="relative space-y-0 border-l border-line pl-5">
      {events.map((e) => {
        const tone = TYPE_TONE[e.type];
        const dot = tone === 'ok' ? 'bg-ok' : tone === 'danger' ? 'bg-danger' : tone === 'warn' ? 'bg-warn' : tone === 'gold' ? 'bg-gold' : tone === 'base' ? 'bg-remote' : 'bg-silver-dim';
        return (
          <li key={e.id} className="relative pb-4 last:pb-0">
            <span aria-hidden className={`absolute -left-[24.5px] top-1.5 size-2 rounded-full ring-4 ring-ink-850 ${dot}`} />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="text-sm font-medium text-fg">{e.title}</p>
              <EvidenceBadge evidence={e.evidence} />
            </div>
            {!compact && e.detail && <p className="mt-0.5 text-xs text-fg-muted">{e.detail}</p>}
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-fg-faint">
              <span title={fmtDate(e.at)}>
                <Ago at={e.at} />
              </span>
              <span className="num">{e.type}</span>
              {e.proposalId !== undefined && (
                <Link className="underline decoration-edge" href={`/proposals/${e.proposalId}`}>
                  proposal #{e.proposalId}
                </Link>
              )}
              {e.marketId !== undefined && (
                <Link className="underline decoration-edge" href={`/arena/${e.marketId}`}>
                  market #{e.marketId}
                </Link>
              )}
              {e.missionId !== undefined && <span>mission #{e.missionId}</span>}
              {e.tx && <TxLink tx={e.tx} />}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

export function SignalsList({ signals }: { signals: SignalView[] }) {
  return (
    <ul className="divide-y divide-line">
      {signals.map((s) => (
        <li key={s.id} className="flex items-start justify-between gap-3 py-2">
          <div className="min-w-0">
            <p className="text-sm text-fg">
              <span className="text-fg-faint">{s.asset} · </span>
              <span className="num">{s.value}</span>
            </p>
            <p className="text-xs text-fg-faint">
              {s.kind} · {s.source} · {s.reliability}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <Chip tone={s.freshness === 'fresh' ? 'ok' : s.freshness === 'stale' ? 'warn' : 'danger'}>{s.freshness}</Chip>
            <EvidenceBadge evidence={s.evidence} />
          </div>
        </li>
      ))}
    </ul>
  );
}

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
      <span aria-hidden className={`absolute inset-y-4 left-0 w-0.5 rounded-r ${m.status === 'Active' ? 'bg-gold' : m.status === 'Upcoming' ? 'bg-silver-dim' : 'bg-edge'}`} />
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="eyebrow">
            Mission #{m.id} · {KIND_LABEL[m.kind] ?? m.kind}
          </p>
          <h3 className="mt-1 font-display text-[15px] font-semibold text-fg">{m.title}</h3>
        </div>
        <Chip tone={m.status === 'Active' ? 'gold' : m.status === 'Upcoming' ? 'neutral' : 'muted'}>{m.status}</Chip>
      </div>
      <p className="mt-2 text-xs text-fg-muted">
        {m.marketIds.length} market{m.marketIds.length === 1 ? '' : 's'} · {m.proposalIds.length} linked proposal{m.proposalIds.length === 1 ? '' : 's'} ·{' '}
        <span className="text-gold">{m.rewardXp} XP</span>
      </p>
      <p className="mt-1 text-xs text-fg-faint">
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
        <p className="mt-2 flex flex-wrap gap-1.5 text-xs">
          {m.marketIds.slice(0, 6).map((id) => (
            <Link key={id} href={`/arena/${id}`} className="rounded border border-line px-1.5 py-0.5 text-fg-muted hover:border-silver-dim hover:text-fg">
              market #{id}
            </Link>
          ))}
        </p>
      )}
    </article>
  );
}
