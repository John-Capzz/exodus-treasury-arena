'use client';

import { useSyncExternalStore } from 'react';

/** Tiny app-wide toast store (no provider needed). Transaction progress uses lib/tx.tsx instead. */
export type ToastTone = 'ok' | 'warn' | 'danger' | 'neutral';
export type Toast = { id: number; tone: ToastTone; title: string; body?: string; href?: { url: string; label: string; external?: boolean } };

let toasts: Toast[] = [];
let seq = 1;
const subs = new Set<() => void>();
const emit = () => subs.forEach((s) => s());
const EMPTY: Toast[] = [];

export function toast(t: Omit<Toast, 'id'>, ttlMs = 6000): number {
  const id = seq++;
  toasts = [{ ...t, id }, ...toasts].slice(0, 4);
  emit();
  if (ttlMs > 0) setTimeout(() => dismissToast(id), ttlMs);
  return id;
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => toasts,
    () => EMPTY,
  );
}
