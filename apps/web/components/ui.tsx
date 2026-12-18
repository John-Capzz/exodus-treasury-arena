import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Evidence, TxRef } from '@orbit/core/view-types';
import { shortAddr, links } from '@/lib/format';

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(' ');
}

// ---------------------------------------------------------------- layout

export function PageHeader({ eyebrow, title, children, actions }: { eyebrow?: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
        <h1 className="text-2xl font-semibold text-fg sm:text-3xl">{title}</h1>
        {children && <div className="mt-2 max-w-3xl text-sm text-fg-muted">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Card({ title, eyebrow, actions, children, className, id }: { title?: ReactNode; eyebrow?: string; actions?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section className={cx('card p-4 sm:p-5', className)} aria-labelledby={id}>
      {(title || actions || eyebrow) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            {eyebrow && <p className="eyebrow mb-0.5">{eyebrow}</p>}
            {title && (
              <h2 id={id} className="text-base font-semibold text-fg">
                {title}
              </h2>
            )}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'ok' | 'warn' | 'danger' | 'gold' }) {
  const toneCls = tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-warn' : tone === 'danger' ? 'text-danger' : tone === 'gold' ? 'text-gold' : 'text-fg';
  return (
    <div className="min-w-0">
      <p className="eyebrow">{label}</p>
      <p className={cx('num mt-1 truncate text-xl font-medium sm:text-2xl', toneCls)}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-fg-faint">{sub}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- chips & badges

export type Tone = 'ok' | 'warn' | 'danger' | 'gold' | 'neutral' | 'base' | 'muted';

const toneMap: Record<Tone, string> = {
  ok: 'bg-ok-dim/70 text-ok border-ok/30',
  warn: 'bg-warn-dim/70 text-warn border-warn/30',
  danger: 'bg-danger-dim/70 text-danger border-danger/30',
  gold: 'bg-gold-dim/70 text-gold border-gold/30',
  neutral: 'bg-ink-700/60 text-silver border-edge',
  base: 'bg-remote-dim/80 text-remote border-remote/30',
  muted: 'bg-transparent text-fg-faint border-line',
};

export function Chip({ tone = 'neutral', children, title, className }: { tone?: Tone; children: ReactNode; title?: string; className?: string }) {
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-4', toneMap[tone], className)}>
      {children}
    </span>
  );
}

export function Dot({ tone }: { tone: Tone }) {
  const c = tone === 'ok' ? 'bg-ok' : tone === 'warn' ? 'bg-warn' : tone === 'danger' ? 'bg-danger' : tone === 'gold' ? 'bg-gold' : tone === 'base' ? 'bg-remote' : 'bg-silver-dim';
  return <span aria-hidden className={cx('inline-block size-1.5 rounded-full', c)} />;
}

export function EvidenceBadge({ evidence }: { evidence: Evidence }) {
  if (evidence === 'onchain')
    return (
      <Chip tone="ok" title="Read from a Stellar or Base transaction or contract state">
        On-chain ✓
      </Chip>
    );
  if (evidence === 'offchain')
    return (
      <Chip tone="neutral" title="Computed by ORBIT from on-chain data">
        Off-chain computed
      </Chip>
    );
  return (
    <Chip tone="warn" title="Not real. Simulated for illustration." className="tracking-wider">
      SIMULATED
    </Chip>
  );
}

// ---------------------------------------------------------------- states

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx('animate-pulse rounded-md bg-ink-750', className)} />;
}

export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line px-4 py-6 text-center">
      <p className="text-sm font-medium text-silver">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-xs text-fg-faint">{children}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, what }: { error: string; onRetry?: () => void; what?: string }) {
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-lg border border-danger/30 bg-danger-dim/30 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-medium text-danger">{what ? `Could not load ${what}` : 'Could not load data'}</p>
        <p className="text-xs text-fg-muted">{error}</p>
      </div>
      {onRetry && (
        <Button size="sm" variant="ghost" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

/** Standard data boundary: loading skeleton → error → empty → content. */
export function DataState<T>({
  data,
  error,
  loading,
  onRetry,
  what,
  rows,
  empty,
  children,
}: {
  data: T | undefined;
  error?: string;
  loading: boolean;
  onRetry?: () => void;
  what?: string;
  rows?: number;
  empty?: (d: T) => ReactNode | null;
  children: (d: T) => ReactNode;
}) {
  if (data === undefined) {
    if (error) return <ErrorState error={error} onRetry={onRetry} what={what} />;
    if (loading) return <SkeletonRows rows={rows} />;
    return null;
  }
  const e = empty?.(data);
  return (
    <>
      {error && (
        <p className="mb-2 text-xs text-warn" role="status">
          Showing last known data — refresh failed: {error}
        </p>
      )}
      {e ?? children(data)}
    </>
  );
}

// ---------------------------------------------------------------- buttons & links

type BtnProps = {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'ghost' | 'danger' | 'ok' | 'gold';
  size?: 'sm' | 'md';
  type?: 'button' | 'submit';
  title?: string;
  className?: string;
  'aria-describedby'?: string;
};

export function buttonClass(variant: BtnProps['variant'] = 'primary', size: BtnProps['size'] = 'md') {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2';
  const sz = size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-sm';
  const v =
    variant === 'primary'
      ? 'bg-silver text-ink-900 hover:bg-fg'
      : variant === 'gold'
        ? 'bg-gold text-ink-900 hover:bg-[#dcbf82]'
        : variant === 'ok'
          ? 'bg-ok/90 text-ink-900 hover:bg-ok'
          : variant === 'danger'
            ? 'border border-danger/50 bg-danger-dim/50 text-danger hover:bg-danger-dim'
            : 'border border-edge bg-ink-800 text-fg hover:border-silver-dim hover:bg-ink-750';
  return cx(base, sz, v);
}

export function Button({ children, onClick, disabled, variant, size, type = 'button', title, className, ...rest }: BtnProps) {
  return (
    <button type={type} onClick={onClick} disabled={disabled} title={title} className={cx(buttonClass(variant, size), className)} aria-describedby={rest['aria-describedby']}>
      {children}
    </button>
  );
}

export function ButtonLink({ href, children, variant, size }: { href: string; children: ReactNode; variant?: BtnProps['variant']; size?: BtnProps['size'] }) {
  return (
    <Link href={href} className={buttonClass(variant, size)}>
      {children}
    </Link>
  );
}

export function ExtLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className={cx('text-silver underline decoration-edge underline-offset-2 hover:text-fg hover:decoration-silver', className)}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export function TxLink({ tx, short = true }: { tx: TxRef; short?: boolean }) {
  return (
    <ExtLink href={tx.url} className="num text-xs">
      {tx.label ? `${tx.label} ` : ''}
      {short ? shortAddr(tx.hash, 6) : tx.hash}
      <span aria-hidden> ↗</span>
    </ExtLink>
  );
}

export function StellarTxLink({ hash, label }: { hash: string; label?: string }) {
  return <TxLink tx={{ chain: 'stellar', hash, url: links.stellarTx(hash), label }} />;
}

export function Addr({ value, href, n = 4 }: { value: string | null | undefined; href?: string; n?: number }) {
  if (!value) return <span className="text-fg-faint">—</span>;
  const inner = (
    <span className="num text-xs" title={value}>
      {shortAddr(value, n)}
    </span>
  );
  if (href) return <ExtLink href={href}>{inner}</ExtLink>;
  return inner;
}

// ---------------------------------------------------------------- bars

export function Meter({ value, max = 100, tone = 'neutral', label }: { value: number; max?: number; tone?: Tone; label: string }) {
  const p = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const c = tone === 'ok' ? 'bg-ok' : tone === 'warn' ? 'bg-warn' : tone === 'danger' ? 'bg-danger' : tone === 'gold' ? 'bg-gold' : 'bg-silver';
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} className="h-1.5 w-full overflow-hidden rounded-full bg-ink-700">
      <div className={cx('h-full rounded-full', c)} style={{ width: `${p}%` }} />
    </div>
  );
}

export function KV({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line/70 py-1.5 text-sm last:border-0">
      <dt className="text-fg-muted">{k}</dt>
      <dd className="min-w-0 truncate text-right text-fg">{v}</dd>
    </div>
  );
}
