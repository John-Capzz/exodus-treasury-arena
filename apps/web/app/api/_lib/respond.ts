import { timingSafeEqual } from 'node:crypto';
import { connection } from 'next/server';
import { HttpError } from '@exodus-arena/core/api';
import { hostedRefresh, isHosted } from '@exodus-arena/core/hosted';
import { toJson } from '@exodus-arena/core/json';

/** JSON response that is safe for bigint/Buffer values. */
export function json(body: unknown, status = 200): Response {
  return new Response(toJson(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

/** Wrap a route handler: forces dynamic rendering and turns errors into JSON {error}. */
export async function handle(fn: () => Promise<unknown>): Promise<Response> {
  await connection();
  try {
    // Worker-less public deployment: keyless, throttled catch-up (index, attestations, mint checks).
    await hostedRefresh();
    return json(await fn());
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, ...e.extra }, e.status);
    const msg = e instanceof Error ? e.message.split('\n')[0]! : String(e);
    console.error('[api]', e);
    // Contract errors and RPC failures are surfaced honestly but without stack traces.
    return json({ error: msg.slice(0, 400) }, /contract error|simulation|not Approved|not found/i.test(msg) ? 400 : 502);
  }
}

export const intParam = (v: string | null | undefined, name: string): number => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new HttpError(400, `${name} must be a non-negative integer`);
  return n;
};

export async function body<T>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { throw new HttpError(400, 'invalid JSON body'); }
}

// ------------------------------------------------------------------ access control

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/**
 * Guard for endpoints that sign with a server-held TESTNET key (arena admin, agent keys).
 *  - If EXODUS_ADMIN_TOKEN is set, the request must send the same value in `x-exodus-admin-token`.
 *  - Otherwise only local requests are accepted (the demo script binds Next to 127.0.0.1, and we
 *    also refuse proxied requests). Contracts still enforce every policy on-chain regardless.
 */
export function requirePrivileged(req: Request): void {
  // The public hosted demo holds no server keys at all: refuse before looking at any header.
  if (isHosted()) throw new HttpError(403, 'this action uses a server-held testnet key and is disabled on the public hosted demo; run EXODUS locally (npm run demo) to use it');
  const token = (process.env.EXODUS_ADMIN_TOKEN ?? process.env.ORBIT_ADMIN_TOKEN);
  if (token) {
    const got = req.headers.get('x-exodus-admin-token') ?? '';
    const a = Buffer.from(got), b = Buffer.from(token);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(403, 'admin token required for this action');
    return;
  }
  const host = new URL(req.url).hostname;
  // DNS-rebinding / cross-site defence: the browser-sent Host and Origin must also be loopback names.
  const hostHeader = (req.headers.get('host') ?? '').replace(/:\d+$/, '').toLowerCase();
  const origin = req.headers.get('origin');
  let originHost: string | null = null;
  try { originHost = origin && origin !== 'null' ? new URL(origin).hostname : origin; } catch { originHost = 'invalid'; }
  if (!LOCAL_HOSTS.has(hostHeader) || (originHost !== null && !LOCAL_HOSTS.has(originHost))) {
    throw new HttpError(403, 'privileged actions only accept requests addressed to localhost from a localhost page');
  }
  // Next's own server sets x-forwarded-for to the socket address; every hop must be loopback.
  const hops = (req.headers.get('x-forwarded-for') ?? '').split(',').map((h) => h.trim()).filter(Boolean);
  const loopback = (ip: string) => ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
  if (!LOCAL_HOSTS.has(host) || !hops.every(loopback)) {
    throw new HttpError(403, 'this action uses a server-held testnet key and is only available on a local EXODUS instance (or with EXODUS_ADMIN_TOKEN)');
  }
}

const hits = new Map<string, number>();
/** Simple in-process rate limit: at most one call per `secs` for `key`. */
export function rateLimit(key: string, secs: number): void {
  const now = Date.now();
  const last = hits.get(key) ?? 0;
  if (now - last < secs * 1000) throw new HttpError(429, `too many requests; try again in ${Math.ceil((secs * 1000 - (now - last)) / 1000)}s`);
  hits.set(key, now);
}
