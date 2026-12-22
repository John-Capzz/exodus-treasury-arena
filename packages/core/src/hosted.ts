/**
 * Hosted (public, keyless) mode — e.g. the Vercel deployment.
 *
 * A hosted instance holds NO private keys and runs NO background worker. Every write is signed
 * by the visitor's own wallet in the browser; server-key actions (agent cycles, market creation,
 * the agent Executor, market resolution, Base mints) belong to the operator's local instance and
 * are refused here. To stay current without a worker, read requests trigger a throttled, keyless
 * refresh: index new contract events, discover CCTP burns, poll Circle's public attestation API
 * and verify mints on Base Sepolia — all read-only.
 *
 * Enabled with EXODUS_MODE=hosted, and by default on Vercel (VERCEL=1) unless EXODUS_MODE=local.
 */
import { kv, now } from './db.ts';
import { indexOnce } from './indexer.ts';
import { relayOnce } from './relayer.ts';
import { clearMemo } from './views.ts';

export function isHosted(): boolean {
  const mode = (process.env.EXODUS_MODE ?? process.env.ORBIT_MODE);
  if (mode === 'hosted') return true;
  if (mode === 'local') return false;
  return !!process.env.VERCEL;
}

const REFRESH_SECS = 30;
let inflight: Promise<void> | null = null;

/** Keyless catch-up for a worker-less instance. At most one run per REFRESH_SECS per process; never throws. */
export function hostedRefresh(): Promise<void> {
  if (!isHosted()) return Promise.resolve();
  if (inflight) return inflight;
  const last = Number(kv.get('hosted_refresh_at') ?? 0);
  if (now() - last < REFRESH_SECS) return Promise.resolve();
  kv.set('hosted_refresh_at', String(now()));
  inflight = (async () => {
    try {
      const n = await indexOnce();
      await relayOnce({ submit: false });
      if (n) clearMemo();
    } catch (e) {
      console.error('[hosted] refresh failed:', e instanceof Error ? e.message.split('\n')[0] : e);
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}
