'use client';

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button, cx } from './ui';

export function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1400);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(
          () => setDone(true),
          () => undefined,
        );
      }}
      className="rounded-md px-1.5 py-0.5 text-xs text-fg-faint transition-colors hover:bg-ink-750 hover:text-fg"
      aria-label={`${label}: ${value}`}
    >
      {done ? 'Copied' : label}
    </button>
  );
}

// ---------------------------------------------------------------- tabs

/** Accessible tab list (roving focus with arrow keys). Content is rendered by the caller. */
export function Tabs<T extends string>({ tabs, value, onChange, label, className }: { tabs: { id: T; label: ReactNode; count?: number }[]; value: T; onChange: (v: T) => void; label: string; className?: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + tabs.length) % tabs.length;
    onChange(tabs[n]!.id);
    refs.current[n]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className={cx('inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-line bg-ink-850 p-1', className)}>
      {tabs.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
          role="tab"
          type="button"
          aria-selected={value === t.id}
          tabIndex={value === t.id ? 0 : -1}
          onKeyDown={(e) => onKey(e, i)}
          onClick={() => onChange(t.id)}
          className={cx(
            'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[0.8125rem] font-medium transition-colors',
            value === t.id ? 'bg-ink-700 text-fg shadow-[inset_0_1px_0_rgb(255_255_255/0.04)]' : 'text-fg-muted hover:text-fg',
          )}
        >
          {t.label}
          {t.count !== undefined && <span className={cx('num text-xs', value === t.id ? 'text-silver' : 'text-fg-faint')}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- modal

/** Native <dialog> modal: focus trap, Esc to close and inert background come from the platform. */
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  tone,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  tone?: 'danger' | 'gold';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const hid = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const onCancel = useCallback(
    (e: React.SyntheticEvent) => {
      e.preventDefault();
      onClose();
    },
    [onClose],
  );
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={hid}
      onCancel={onCancel}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <h2 id={hid} className={cx('text-lg font-semibold', tone === 'danger' ? 'text-danger' : tone === 'gold' ? 'text-champagne' : 'text-fg')}>
              {title}
            </h2>
            <button type="button" onClick={onClose} className="-mr-1 grid size-8 place-items-center rounded-lg text-fg-faint transition-colors hover:bg-ink-750 hover:text-fg" aria-label="Close dialog">
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
                <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <div className="overflow-y-auto px-5 py-4 text-sm text-fg-muted">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3.5">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

/** Confirmation modal for consequential actions. */
export function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title,
  children,
  confirmLabel,
  variant = 'gold',
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: ReactNode;
  children: ReactNode;
  confirmLabel: string;
  variant?: 'gold' | 'danger' | 'ok';
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      tone={variant === 'danger' ? 'danger' : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={variant}
            onClick={() => {
              onClose();
              onConfirm();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}
