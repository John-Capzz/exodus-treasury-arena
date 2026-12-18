'use client';

import { useNow } from '@/lib/use-api';
import { fmtDate, fmtDuration, relTime } from '@/lib/format';

/** Live countdown to (or time since) a unix timestamp. Renders an absolute time until mounted. */
export function Countdown({ to, past = 'passed', prefix }: { to: number; past?: string; prefix?: string }) {
  const now = useNow(1000);
  if (now === null) return <time dateTime={new Date(to * 1000).toISOString()}>{fmtDate(to)}</time>;
  const d = to - now;
  return (
    <time dateTime={new Date(to * 1000).toISOString()} title={fmtDate(to)} className="num">
      {d > 0 ? `${prefix ? prefix + ' ' : ''}${fmtDuration(d)}` : past}
    </time>
  );
}

export function Ago({ at }: { at: number }) {
  const now = useNow(15000);
  if (!at) return <span>—</span>;
  return (
    <time dateTime={new Date(at * 1000).toISOString()} title={fmtDate(at)}>
      {relTime(at, now)}
    </time>
  );
}
