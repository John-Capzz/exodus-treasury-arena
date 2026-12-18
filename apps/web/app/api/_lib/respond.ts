import { connection } from 'next/server';
import { HttpError } from '@orbit/core/api';
import { toJson } from '@orbit/core/json';

/** JSON response that is safe for bigint/Buffer values. */
export function json(body: unknown, status = 200): Response {
  return new Response(toJson(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

/** Wrap a route handler: forces dynamic rendering and turns errors into JSON {error}. */
export async function handle(fn: () => Promise<unknown>): Promise<Response> {
  await connection();
  try {
    return json(await fn());
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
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
