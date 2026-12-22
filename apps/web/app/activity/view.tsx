'use client';

import { useState } from 'react';
import type { AuditEvent, Evidence } from '@exodus-arena/core/view-types';
import { useExodus } from '@/lib/config';
import { useApi } from '@/lib/use-api';
import { fmtDate } from '@/lib/format';
import { DataState, EmptyState, EvidenceBadge, PageHeader, Tabs } from '@/components/ui';
import { EventIcon, EventLinks, eventStyle } from '@/components/feed';
import { Ago } from '@/components/time';

const GROUPS: { id: string; label: string; types: AuditEvent['type'][] }[] = [
  { id: 'all', label: 'All events', types: [] },
  {
    id: 'proposals',
    label: 'Proposals & Guardian',
    types: ['proposal_created', 'proposal_rejected', 'proposal_approved', 'proposal_owner_rejected', 'proposal_executed', 'proposal_expired', 'proposal_cancelled'],
  },
  { id: 'owner', label: 'Owner & policy', types: ['policy_set', 'paused', 'unpaused', 'recipient_set', 'agent_set', 'withdrawn'] },
  { id: 'cctp', label: 'CCTP', types: ['cctp_burn', 'cctp_attested', 'cctp_minted', 'cctp_failed'] },
  { id: 'arena', label: 'Arena', types: ['market_created', 'predicted', 'market_resolved', 'scored'] },
  { id: 'agents', label: 'Agents & signals', types: ['agent_decision', 'signal'] },
];

const EVIDENCE: { id: 'all' | Evidence; label: string }[] = [
  { id: 'all', label: 'All levels' },
  { id: 'onchain', label: 'On-chain' },
  { id: 'offchain', label: 'Off-chain computed' },
  { id: 'simulated', label: 'Simulated' },
];

const inGroup = (id: string, e: AuditEvent) => id === 'all' || (GROUPS.find((x) => x.id === id)?.types.includes(e.type) ?? false);

const dayKey = (unix: number) => {
  const d = new Date(unix * 1000);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

function dayLabel(unix: number): string {
  const d = new Date(unix * 1000);
  const today = new Date();
  const yest = new Date(today);
  yest.setDate(today.getDate() - 1);
  if (dayKey(unix) === dayKey(today.getTime() / 1000)) return 'Today';
  if (dayKey(unix) === dayKey(yest.getTime() / 1000)) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

const clock = (unix: number) => new Date(unix * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

function groupByDay(list: AuditEvent[]): { key: string; at: number; events: AuditEvent[] }[] {
  const out: { key: string; at: number; events: AuditEvent[] }[] = [];
  for (const e of list) {
    const k = dayKey(e.at);
    const last = out[out.length - 1];
    if (last && last.key === k) last.events.push(e);
    else out.push({ key: k, at: e.at, events: [e] });
  }
  return out;
}

/** Collapse runs of consecutive events with the same type and title (e.g. repeated oracle checks). */
function collapseRuns(list: AuditEvent[]): { e: AuditEvent; more: AuditEvent[] }[] {
  const out: { e: AuditEvent; more: AuditEvent[] }[] = [];
  for (const e of list) {
    const last = out[out.length - 1];
    if (last && last.e.type === e.type && last.e.title === e.title) last.more.push(e);
    else out.push({ e, more: [] });
  }
  return out;
}

function EventRow({ e, more, last }: { e: AuditEvent; more: AuditEvent[]; last: boolean }) {
  const s = eventStyle(e.type);
  const [open, setOpen] = useState(false);
  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      {!last && <span aria-hidden className="absolute top-11 bottom-1 left-5 w-px -translate-x-1/2 bg-line" />}
      <EventIcon type={e.type} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <p className="min-w-0 pt-0.5 font-semibold text-navy">{e.title}</p>
          <span className="w-full text-xs whitespace-nowrap text-fg-faint sm:w-auto sm:pt-1" title={fmtDate(e.at)}>
            <span className="num font-medium text-fg-muted">{clock(e.at)}</span> · <Ago at={e.at} />
          </span>
        </div>
        {e.detail && <p className="mt-0.5 text-sm leading-relaxed break-words text-fg-muted">{e.detail}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-fg-faint">
          <span className="font-semibold text-fg-muted">{s.label}</span>
          <EvidenceBadge evidence={e.evidence} />
          <EventLinks e={e} />
        </div>
        {more.length > 0 && (
          <div className="mt-2.5">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 rounded-full bg-ink-750 px-3 py-1 text-xs font-semibold text-fg-muted transition-colors hover:bg-ink-700 hover:text-navy"
            >
              {open ? 'Hide' : 'Show'} {more.length} earlier identical event{more.length === 1 ? '' : 's'}
              <span aria-hidden className={open ? 'rotate-180 transition-transform' : 'transition-transform'}>
                ▾
              </span>
            </button>
            {open && (
              <ul className="inset mt-2 animate-enter divide-y divide-edge/60 px-3.5 py-1">
                {more.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-xs text-fg-faint">
                    <span className="num font-medium text-fg-muted" title={fmtDate(m.at)}>
                      {clock(m.at)}
                    </span>
                    {m.detail && m.detail !== e.detail && <span className="text-fg-muted">{m.detail}</span>}
                    <EvidenceBadge evidence={m.evidence} />
                    <EventLinks e={m} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

export function ActivityView() {
  const { treasuryId } = useExodus();
  const q = useApi<AuditEvent[]>(treasuryId ? `/api/audit?treasury=${treasuryId}&limit=100` : '/api/audit?limit=100', { interval: 10000 });
  const [group, setGroup] = useState('all');
  const [evidence, setEvidence] = useState<'all' | Evidence>('all');

  const byEvidence = (e: AuditEvent) => evidence === 'all' || e.evidence === evidence;
  const counts = q.data ? Object.fromEntries(GROUPS.map((g) => [g.id, q.data!.filter((e) => inGroup(g.id, e) && byEvidence(e)).length])) : undefined;

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Activity" accent="coral" title="Everything that happened">
        Every event carries its evidence level: <strong className="font-semibold text-ok">on-chain</strong> (a transaction you can open),{' '}
        <strong className="font-semibold text-silver">off-chain computed</strong> (derived by EXODUS from on-chain data) or <strong className="font-semibold text-warn">SIMULATED</strong>.
      </PageHeader>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs label="Event type" value={group} onChange={setGroup} tabs={GROUPS.map((g) => ({ id: g.id, label: g.label, count: counts?.[g.id] }))} />
        <Tabs label="Evidence" value={evidence} onChange={setEvidence} tabs={EVIDENCE} />
      </div>

      <DataState data={q.data} error={q.error} loading={q.loading} onRetry={q.refresh} what="the audit log" rows={8}>
        {(d) => {
          const list = d.filter((e) => inGroup(group, e) && byEvidence(e)).sort((a, b) => b.at - a.at);
          if (list.length === 0)
            return (
              <EmptyState title="No matching events">
                Nothing in this view yet. Try another type or evidence level.
              </EmptyState>
            );
          return (
            <div className="space-y-10">
              {groupByDay(list).map((day) => (
                <section key={day.key} aria-label={`${dayLabel(day.at)}, ${day.events.length} events`} className="animate-enter">
                  <div className="mb-3 flex items-baseline gap-3">
                    <h2 className="text-[1.25rem] font-medium tracking-[-0.02em]">{dayLabel(day.at)}</h2>
                    <span className="text-sm text-fg-faint">
                      {day.events.length} event{day.events.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <ol className="card p-5 sm:p-7">
                    {collapseRuns(day.events).map((r, i, all) => (
                      <EventRow key={r.e.id} e={r.e} more={r.more} last={i === all.length - 1} />
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          );
        }}
      </DataState>
    </div>
  );
}
