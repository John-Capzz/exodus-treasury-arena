/** Minimal, defensive client for the EXODUS API (route handlers under /api). */

export class ApiError extends Error {
  status: number;
  body: unknown;
  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
  /** 403: the server refused a privileged action (not local / missing admin token). */
  get forbidden(): boolean {
    return this.status === 403;
  }
  /** 409 from the agent cycle: an equivalent pending proposal already exists. */
  get duplicateOf(): number | null {
    const b = this.body;
    if (b && typeof b === 'object' && 'duplicateOf' in b) {
      const d = (b as { duplicateOf: unknown }).duplicateOf;
      return typeof d === 'number' ? d : null;
    }
    return null;
  }
}

/** Human explanation for a failed privileged POST, including 403/409 handling. */
export function actionErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 403)
      return `Restricted: ${e.message || 'this action is only available to the EXODUS operator'}. Privileged actions run only from the operator's machine (or with the admin token); everything stays viewable read-only.`;
    if (e.status === 429) return `Rate limited: ${e.message || 'too many requests'}. Wait a moment before trying again — nothing was submitted twice.`;
    if (e.status === 409) {
      const d = e.duplicateOf;
      return d !== null ? `${e.message || 'Duplicate'} An equivalent proposal (#${d}) is already pending, so nothing new was submitted.` : e.message;
    }
  }
  return errorMessage(e);
}

async function parse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let body: unknown = undefined;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }
  }
  if (!res.ok) {
    const msg =
      body && typeof body === 'object' && 'error' in body && typeof (body as { error: unknown }).error === 'string'
        ? (body as { error: string }).error
        : res.status === 404
          ? 'This API endpoint is not available yet (404).'
          : `Request failed with status ${res.status}.`;
    throw new ApiError(msg, res.status, body);
  }
  if (body === undefined) throw new ApiError('The API returned an unreadable response.', res.status);
  return body as T;
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { cache: 'no-store', signal, headers: { accept: 'application/json' } });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ApiError('The EXODUS API is unreachable.', 0);
  }
  return parse<T>(res);
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('The EXODUS API is unreachable.', 0);
  }
  return parse<T>(res);
}

/** Ask every mounted data hook to refetch now (e.g. after a signed transaction). */
export function broadcastRefresh() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('exodus:refresh'));
}

/** Tell the indexer to pick up a new transaction, then refresh the UI. Never throws. */
export async function syncAndRefresh(): Promise<void> {
  try {
    await apiPost('/api/sync');
  } catch {
    // Indexer sync is best effort; the poller will catch up.
  }
  broadcastRefresh();
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === 'object' && 'message' in e && typeof (e as { message: unknown }).message === 'string') {
    return (e as { message: string }).message;
  }
  if (typeof e === 'string') return e;
  return 'Unknown error';
}
