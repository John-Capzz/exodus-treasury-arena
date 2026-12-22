'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiGet, errorMessage } from './api';

type State<T> = { path: string | null; data?: T; error?: string; updatedAt?: number };

/**
 * Fetch JSON from the EXODUS API with optional polling. Polling pauses while the
 * tab is hidden; Activity-hidden routes stop polling because effects are cleaned up.
 * Refetches on the global `exodus:refresh` event (fired after signed transactions).
 */
export function useApi<T>(path: string | null, opts: { interval?: number } = {}) {
  const interval = opts.interval ?? 0;
  const [state, setState] = useState<State<T>>({ path: null });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const onRefresh = () => setNonce((n) => n + 1);
    window.addEventListener('exodus:refresh', onRefresh);
    return () => window.removeEventListener('exodus:refresh', onRefresh);
  }, []);

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ctrl = new AbortController();
    const load = async () => {
      if (typeof document !== 'undefined' && document.hidden && interval) {
        timer = setTimeout(load, interval);
        return;
      }
      try {
        const data = await apiGet<T>(path, ctrl.signal);
        if (!cancelled) setState({ path, data, updatedAt: Date.now() });
      } catch (e) {
        if (cancelled || ctrl.signal.aborted) return;
        setState((prev) => ({
          path,
          data: prev.path === path ? prev.data : undefined,
          updatedAt: prev.path === path ? prev.updatedAt : undefined,
          error: errorMessage(e),
        }));
      }
      if (!cancelled && interval) timer = setTimeout(load, interval);
    };
    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      ctrl.abort();
    };
  }, [path, interval, nonce]);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);
  const current = state.path === path ? state : { path, data: undefined, error: undefined, updatedAt: undefined };
  return {
    data: current.data,
    error: current.error,
    loading: !!path && current.data === undefined && current.error === undefined,
    updatedAt: current.updatedAt,
    refresh,
  };
}

/** Current unix time in seconds, updated every `everyMs`. Null until mounted (no Date in render). */
export function useNow(everyMs = 1000): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, everyMs);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [everyMs]);
  return now;
}
