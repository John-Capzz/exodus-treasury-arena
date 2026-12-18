import { CCTP } from '../config.ts';

export type IrisMessage = {
  message: string;
  eventNonce: string;
  attestation: string;
  cctpVersion: number;
  status: 'complete' | 'pending_confirmations' | string;
  delayReason?: string | null;
  decodedMessage?: unknown;
};

/** One poll of Iris. Returns null if not indexed yet (404). Keyless public sandbox API. */
export async function fetchIrisMessages(sourceDomain: number, txHash: string): Promise<IrisMessage[] | null> {
  const url = `${CCTP.irisBaseUrl}/v2/messages/${sourceDomain}?transactionHash=${txHash}`;
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (res.status === 404) return null;
  if (res.status === 429) throw new Error('Iris rate limited (429): back off for 5 minutes');
  if (!res.ok) throw new Error(`Iris HTTP ${res.status}: ${await res.text()}`);
  const body = (await res.json()) as { messages?: IrisMessage[] };
  return body.messages ?? [];
}

export async function fetchBurnFees(src: number, dst: number): Promise<{ finalityThreshold: number; minimumFee: number }[]> {
  const res = await fetch(`${CCTP.irisBaseUrl}/v2/burn/USDC/fees/${src}/${dst}`);
  if (!res.ok) throw new Error(`Iris fees HTTP ${res.status}`);
  return (await res.json()) as { finalityThreshold: number; minimumFee: number }[];
}

/** Poll until the first message is `complete`, or timeout. Interval >= 5s (Iris limit is 40 req/s). */
export async function waitForAttestation(
  sourceDomain: number,
  txHash: string,
  opts: { intervalMs?: number; timeoutMs?: number; onPoll?: (s: string) => void } = {},
): Promise<IrisMessage> {
  const interval = Math.max(opts.intervalMs ?? 5000, 5000);
  const deadline = Date.now() + (opts.timeoutMs ?? 30 * 60_000);
  while (Date.now() < deadline) {
    const msgs = await fetchIrisMessages(sourceDomain, txHash);
    const m = msgs?.[0];
    opts.onPoll?.(m ? `${m.status}${m.delayReason ? ` (${m.delayReason})` : ''}` : 'not indexed yet');
    if (m && m.status === 'complete' && m.attestation && m.attestation !== 'PENDING') return m;
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error(`attestation not complete after ${opts.timeoutMs ?? 1_800_000}ms`);
}
