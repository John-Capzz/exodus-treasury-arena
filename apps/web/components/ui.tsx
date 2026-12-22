import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { Evidence, TxRef } from '@exodus-arena/core/view-types';
import { shortAddr, links } from '@/lib/format';

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(' ');
}

/** The five accent families of the EXODUS palette (see DESIGN.md). */
export type Accent = 'cobalt' | 'coral' | 'mint' | 'lavender' | 'sky' | 'amber';
export const ACCENT: Record<Accent, { soft: string; dot: string; ink: string; solid: string; hex: string }> = {
  cobalt: { soft: 'bg-cobalt-soft text-cobalt', dot: 'bg-cobalt', ink: 'text-cobalt', solid: 'bg-cobalt text-[#f4f1e8]', hex: '#1f4d3d' },
  coral: { soft: 'bg-coral-soft text-coral-ink', dot: 'bg-coral', ink: 'text-coral-ink', solid: 'bg-coral text-[#f4f1e8]', hex: '#a7742f' },
  mint: { soft: 'bg-mint-soft text-ok', dot: 'bg-mint', ink: 'text-ok', solid: 'bg-mint text-[#f4f1e8]', hex: '#3f7a58' },
  lavender: { soft: 'bg-lavender-soft text-lavender-ink', dot: 'bg-lavender', ink: 'text-lavender-ink', solid: 'bg-lavender text-[#f4f1e8]', hex: '#6e5d7e' },
  sky: { soft: 'bg-sky-soft text-sky-ink', dot: 'bg-sky', ink: 'text-sky-ink', solid: 'bg-sky text-[#f4f1e8]', hex: '#4a6f86' },
  amber: { soft: 'bg-warn-dim text-warn', dot: 'bg-[#b58325]', ink: 'text-warn', solid: 'bg-[#b58325] text-navy', hex: '#b58325' },
};

// ---------------------------------------------------------------- layout

/**
 * Page title block. `eyebrow` renders as a small coloured kicker pill;
 * `accent` picks the kicker colour from the section's planet.
 */
export function PageHeader({
  eyebrow,
  title,
  children,
  actions,
  accent = 'cobalt',
}: {
  eyebrow?: string;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  accent?: Accent;
}) {
  return (
    <header className="mb-8 flex animate-enter flex-col gap-5 sm:mb-10 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && (
          <p className={cx('smallcaps mb-4 flex items-center gap-3', ACCENT[accent].ink)}>
            <span aria-hidden className="h-px w-8 bg-current opacity-60" />
            {eyebrow}
          </p>
        )}
        <h1 className="text-[2.25rem] leading-[1.02] font-medium tracking-[-0.015em] text-navy sm:text-[3.25rem]">{title}</h1>
        {children && <div className="mt-3 max-w-2xl text-base leading-relaxed text-fg-muted sm:text-[1.0625rem]">{children}</div>}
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
    <section className={cx('card', padded && 'p-5 sm:p-7', className)} aria-labelledby={title && hid ? hid : undefined} data-tour={tour}>
      {(title || actions || eyebrow) && (
        <div className={cx('mb-5 flex items-start justify-between gap-3', !padded && 'px-5 pt-5 sm:px-6 sm:pt-6')}>
          <div className="min-w-0">
            {eyebrow && <p className="smallcaps mb-1.5 text-fg-faint">{eyebrow}</p>}
            {title && (
              <h2 id={hid} className="text-[1.375rem] leading-tight font-medium tracking-[-0.01em] text-navy">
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
      <p className="smallcaps text-fg-muted">{label}</p>
      <p className={cx('figure mt-2 truncate', size === 'lg' ? 'text-[2.5rem] sm:text-[3.25rem]' : 'text-[1.625rem] sm:text-[1.875rem]', toneCls)}>{value}</p>
      {sub && <div className="mt-1.5 text-xs text-fg-faint">{sub}</div>}
    </div>
  );
}

/** "View all →" style link used in card headers. */
export function SectionLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-1 rounded px-1.5 py-1 text-[0.8125rem] font-medium text-cobalt underline-offset-4 transition-colors hover:underline">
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
  neutral: 'bg-ink-750 text-silver border-transparent',
  base: 'bg-remote-dim text-remote border-remote/25',
  muted: 'bg-transparent text-fg-faint border-edge',
};

export function Chip({ tone = 'neutral', children, title, className }: { tone?: Tone; children: ReactNode; title?: string; className?: string }) {
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs leading-[1.15rem] font-medium tracking-[0.01em] whitespace-nowrap', toneMap[tone], className)}>
      {children}
    </span>
  );
}

const dotColor: Record<Tone, string> = {
  ok: 'bg-mint',
  warn: 'bg-[#b58325]',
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
      <Chip tone="neutral" title="Computed by EXODUS from on-chain data">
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
    <svg width="72" height="56" viewBox="0 0 72 56" aria-hidden className="mx-auto mb-3">
      <ellipse cx="36" cy="30" rx="30" ry="11" fill="none" stroke="#cfc6b1" strokeWidth="1.5" strokeDasharray="3 5" transform="rotate(-12 36 30)" />
      <circle cx="36" cy="28" r="12" fill="#e2e9e1" />
      <circle cx="32" cy="24" r="4" fill="#ffffff" opacity="0.8" />
      <circle cx="62" cy="22" r="4.5" fill="#a7742f" />
      <circle cx="10" cy="37" r="3" fill="#6e5d7e" opacity="0.7" />
    </svg>
  );
}

export function EmptyState({ title, children, action, compact }: { title: string; children?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={cx('rounded-lg bg-sunken/70 text-center', compact ? 'px-4 py-5' : 'px-6 py-10')}>
      {!compact && <EmptyGlyph />}
      <p className="font-display text-[1.25rem] font-medium text-navy">{title}</p>
      {children && <div className="mx-auto mt-1.5 max-w-md text-sm text-fg-faint">{children}</div>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, what }: { error: string; onRetry?: () => void; what?: string }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-lg border border-danger/20 bg-danger-dim px-5 py-4 text-sm sm:flex-row sm:items-center sm:justify-between">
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
    neutral: 'border-line bg-ink-800',
    muted: 'border-line bg-transparent',
  };
  const titleCls: Record<Tone, string> = { ok: 'text-ok', warn: 'text-warn', danger: 'text-danger', gold: 'text-gold', base: 'text-remote', neutral: 'text-fg', muted: 'text-fg-muted' };
  return (
    <div role={role} className={cx('rounded-lg border px-4 py-3.5 text-sm text-fg-muted', cls[tone], className)}>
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
    'relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-[6px] font-medium tracking-[0.01em] transition-[background-color,border-color,color] duration-200 ease-[var(--ease-out-expo)] active:translate-y-px disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-2';
  const sz = size === 'sm' ? 'h-8 px-3.5 text-[0.8125rem]' : size === 'lg' ? 'h-12 px-7 text-[0.9375rem]' : 'h-10 px-5 text-sm';
  const v: Record<ButtonVariant, string> = {
    // gold = the brand's primary call to action (cobalt).
    gold: 'bg-cobalt text-[#f4f1e8] hover:bg-cobalt-deep',
    primary: 'bg-navy text-[#f4f1e8] hover:bg-[#24453a]',
    secondary: 'border border-edge bg-paper text-navy hover:border-cobalt/40 hover:bg-ivory',
    ok: 'bg-ok text-[#f4f1e8] hover:bg-[#24563a]',
    danger: 'border border-danger/25 bg-danger-dim text-danger hover:border-danger/50 hover:bg-[#efe3cf]',
    ghost: 'border border-edge bg-transparent text-navy hover:border-cobalt/40 hover:bg-paper',
    subtle: 'bg-transparent text-fg-muted hover:bg-ink-750 hover:text-navy',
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
    <ExtLink href={tx.url} className="mono text-xs">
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
    <span className="mono text-[0.8125rem]" title={value}>
      {shortAddr(value, n)}
    </span>
  );
  if (href) return <ExtLink href={href}>{inner}</ExtLink>;
  return inner;
}

// ---------------------------------------------------------------- bars

export function Meter({ value, max = 100, tone = 'neutral', label, thick }: { value: number; max?: number; tone?: Tone; label: string; thick?: boolean }) {
  const p = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const c = tone === 'ok' ? 'bg-mint' : tone === 'warn' ? 'bg-[#b58325]' : tone === 'danger' ? 'bg-danger' : tone === 'gold' ? 'bg-coral' : tone === 'base' ? 'bg-sky' : 'bg-cobalt';
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} className={cx('w-full overflow-hidden rounded-full bg-ink-750', thick ? 'h-2.5' : 'h-1.5')}>
      <div className={cx('h-full rounded-full transition-[width] duration-700 ease-[var(--ease-out-expo)]', c)} style={{ width: `${p}%` }} />
    </div>
  );
}

export function KV({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 text-sm last:border-0">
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
