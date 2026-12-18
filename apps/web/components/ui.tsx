import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { Evidence, TxRef } from '@orbit/core/view-types';
import { shortAddr, links } from '@/lib/format';

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(' ');
}

// ---------------------------------------------------------------- layout

export function PageHeader({ eyebrow, title, children, actions }: { eyebrow?: string; title: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-8 flex animate-enter flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="text-[1.75rem] leading-tight font-semibold text-fg sm:text-[2.125rem]">{title}</h1>
        {children && <div className="mt-3 max-w-3xl text-[0.9375rem] leading-relaxed text-fg-muted">{children}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Card({
  title,
  eyebrow,
  actions,
  children,
  className,
  id,
  tour,
  padded = true,
}: {
  title?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
  tour?: string;
  padded?: boolean;
}) {
  const hid = id;
  return (
    <section className={cx('card', padded && 'p-5 sm:p-6', className)} aria-labelledby={title && hid ? hid : undefined} data-tour={tour}>
      {(title || actions || eyebrow) && (
        <div className={cx('mb-5 flex items-start justify-between gap-3', !padded && 'px-5 pt-5 sm:px-6 sm:pt-6')}>
          <div className="min-w-0">
            {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
            {title && (
              <h2 id={hid} className="text-[1.0625rem] font-semibold text-fg">
                {title}
              </h2>
            )}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone, size = 'md' }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: 'ok' | 'warn' | 'danger' | 'gold'; size?: 'md' | 'lg' }) {
  const toneCls = tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-warn' : tone === 'danger' ? 'text-danger' : tone === 'gold' ? 'text-gold' : 'text-fg';
  return (
    <div className="min-w-0">
      <p className="eyebrow">{label}</p>
      <p className={cx('num mt-1.5 truncate font-medium', size === 'lg' ? 'text-[2.25rem] leading-none sm:text-[2.75rem]' : 'text-xl sm:text-2xl', toneCls)}>{value}</p>
      {sub && <div className="mt-1.5 text-xs text-fg-faint">{sub}</div>}
    </div>
  );
}

/** "View all →" style link used in card headers. */
export function SectionLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-silver transition-colors hover:text-fg">
      {children}
      <span aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5">
        →
      </span>
    </Link>
  );
}

// ---------------------------------------------------------------- chips & badges

export type Tone = 'ok' | 'warn' | 'danger' | 'gold' | 'neutral' | 'base' | 'muted';

const toneMap: Record<Tone, string> = {
  ok: 'bg-ok-dim text-ok border-ok/25',
  warn: 'bg-warn-dim text-warn border-warn/25',
  danger: 'bg-danger-dim text-danger border-danger/25',
  gold: 'bg-gold-dim text-gold border-gold/25',
  neutral: 'bg-ink-750 text-silver border-edge',
  base: 'bg-remote-dim text-remote border-remote/25',
  muted: 'bg-transparent text-fg-faint border-line',
};

export function Chip({ tone = 'neutral', children, title, className }: { tone?: Tone; children: ReactNode; title?: string; className?: string }) {
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs leading-[1.15rem] font-medium whitespace-nowrap', toneMap[tone], className)}>
      {children}
    </span>
  );
}

const dotColor: Record<Tone, string> = {
  ok: 'bg-ok',
  warn: 'bg-warn',
  danger: 'bg-danger',
  gold: 'bg-gold',
  base: 'bg-remote',
  neutral: 'bg-silver-dim',
  muted: 'bg-fg-faint',
};

/** Status dot; `live` adds a soft breathing halo (disabled under reduced motion). */
export function Dot({ tone, live }: { tone: Tone; live?: boolean }) {
  return (
    <span aria-hidden className="relative inline-flex size-2 shrink-0">
      {live && <span className={cx('absolute inset-0 animate-breathe rounded-full opacity-60', dotColor[tone])} />}
      <span className={cx('relative inline-block size-2 rounded-full', dotColor[tone])} />
    </span>
  );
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

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden className={cx('inline-block size-3.5 animate-spin-slow rounded-full border-2 border-current border-r-transparent', className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx('skeleton', className)} />;
}

export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2.5" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-11 w-full" />
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  );
}

function EmptyGlyph() {
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden className="mx-auto mb-3 text-edge">
      <circle cx="20" cy="20" r="4" fill="currentColor" />
      <ellipse cx="20" cy="20" rx="16" ry="7.5" fill="none" stroke="currentColor" strokeWidth="1.3" transform="rotate(-22 20 20)" strokeDasharray="2 3" />
    </svg>
  );
}

export function EmptyState({ title, children, action, compact }: { title: string; children?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={cx('rounded-xl border border-dashed border-line text-center', compact ? 'px-4 py-5' : 'px-5 py-8')}>
      {!compact && <EmptyGlyph />}
      <p className="text-sm font-medium text-silver">{title}</p>
      {children && <div className="mx-auto mt-1.5 max-w-md text-sm text-fg-faint">{children}</div>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, what }: { error: string; onRetry?: () => void; what?: string }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-xl border border-danger/30 bg-danger-dim/60 px-4 py-3.5 text-sm sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-medium text-danger">{what ? `Could not load ${what}` : 'Could not load data'}</p>
        <p className="mt-0.5 text-sm text-fg-muted">{error}</p>
      </div>
      {onRetry && (
        <Button size="sm" variant="ghost" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

/** Inline notice. Use for owner gating, warnings and honest-status notes. */
export function Callout({ tone = 'neutral', title, children, className, role }: { tone?: Tone; title?: ReactNode; children?: ReactNode; className?: string; role?: 'status' | 'alert' }) {
  const cls: Record<Tone, string> = {
    ok: 'border-ok/25 bg-ok-dim/70',
    warn: 'border-warn/25 bg-warn-dim/70',
    danger: 'border-danger/30 bg-danger-dim/70',
    gold: 'border-gold/25 bg-gold-dim/70',
    base: 'border-remote/25 bg-remote-dim/70',
    neutral: 'border-line bg-ink-800/80',
    muted: 'border-line bg-transparent',
  };
  const titleCls: Record<Tone, string> = { ok: 'text-ok', warn: 'text-warn', danger: 'text-danger', gold: 'text-gold', base: 'text-remote', neutral: 'text-fg', muted: 'text-fg-muted' };
  return (
    <div role={role} className={cx('rounded-xl border px-4 py-3 text-sm text-fg-muted', cls[tone], className)}>
      {title && <p className={cx('font-medium', titleCls[tone])}>{title}</p>}
      {children && <div className={title ? 'mt-0.5' : undefined}>{children}</div>}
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
        <p className="mb-3 text-xs text-warn" role="status">
          Showing last known data — refresh failed: {error}
        </p>
      )}
      {e ?? children(data)}
    </>
  );
}

// ---------------------------------------------------------------- buttons & links

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'ok' | 'gold' | 'subtle';
export type ButtonSize = 'sm' | 'md' | 'lg';

export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md') {
  const base =
    'relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-control)] font-medium transition-[background-color,border-color,color,transform,box-shadow] duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-2';
  const sz = size === 'sm' ? 'h-8 px-3 text-[0.8125rem]' : size === 'lg' ? 'h-12 px-6 text-[0.9375rem]' : 'h-10 px-4 text-sm';
  const v: Record<ButtonVariant, string> = {
    gold: 'bg-champagne text-ink-900 shadow-[inset_0_1px_0_rgb(255_255_255/0.35)] hover:bg-[#ecdcb8]',
    primary: 'bg-silver text-ink-900 shadow-[inset_0_1px_0_rgb(255_255_255/0.4)] hover:bg-fg',
    secondary: 'border border-edge bg-ink-750 text-fg hover:border-silver-dim hover:bg-ink-700',
    ok: 'bg-ok text-ink-900 hover:bg-[#78cb9f]',
    danger: 'border border-danger/40 bg-danger-dim text-danger hover:border-danger/70 hover:bg-[#3d1d1e]',
    ghost: 'border border-edge bg-transparent text-fg hover:border-silver-dim hover:bg-ink-800',
    subtle: 'bg-transparent text-fg-muted hover:bg-ink-800 hover:text-fg',
  };
  return cx(base, sz, v[variant]);
}

type BtnProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  className?: string;
};

export function Button({ children, variant, size, type = 'button', className, loading, disabled, ...rest }: BtnProps) {
  return (
    <button type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={cx(buttonClass(variant, size), className)} {...rest}>
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function ButtonLink({ href, children, variant, size, className }: { href: string; children: ReactNode; variant?: ButtonVariant; size?: ButtonSize; className?: string }) {
  return (
    <Link href={href} className={cx(buttonClass(variant, size), className)}>
      {children}
    </Link>
  );
}

export function ExtLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className={cx('link', className)}>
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
    <span className="num text-[0.8125rem]" title={value}>
      {shortAddr(value, n)}
    </span>
  );
  if (href) return <ExtLink href={href}>{inner}</ExtLink>;
  return inner;
}

// ---------------------------------------------------------------- bars

export function Meter({ value, max = 100, tone = 'neutral', label, thick }: { value: number; max?: number; tone?: Tone; label: string; thick?: boolean }) {
  const p = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const c = tone === 'ok' ? 'bg-ok' : tone === 'warn' ? 'bg-warn' : tone === 'danger' ? 'bg-danger' : tone === 'gold' ? 'bg-gold' : 'bg-silver';
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} className={cx('w-full overflow-hidden rounded-full bg-ink-700', thick ? 'h-2' : 'h-1.5')}>
      <div className={cx('h-full rounded-full transition-[width] duration-700 ease-[var(--ease-out-expo)]', c)} style={{ width: `${p}%` }} />
    </div>
  );
}

export function KV({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line/70 py-2 text-sm last:border-0">
      <dt className="shrink-0 text-fg-muted">{k}</dt>
      <dd className="min-w-0 truncate text-right text-fg">{v}</dd>
    </div>
  );
}

// ---------------------------------------------------------------- form field

export function FormField({ id, label, hint, error, children }: { id: string; label: ReactNode; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-err`} role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="mt-1 text-xs text-fg-faint">
            {hint}
          </p>
        )
      )}
    </div>
  );
}


export { CopyButton, Tabs, Modal, ConfirmModal } from './ui-interactive';
