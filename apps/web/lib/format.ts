/** Display helpers. USDC amounts are integer stroops (7 decimals) handled with bigint/string math only. */

export const STROOPS_PER_USDC = BigInt(10_000_000);
export const ZERO = BigInt(0);

function group(intStr: string): string {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function toBigInt(v: string | number | bigint | null | undefined): bigint {
  if (v === null || v === undefined || v === '') return ZERO;
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number') return BigInt(Math.trunc(v));
  try {
    return BigInt(v);
  } catch {
    return ZERO;
  }
}

/** Format stroops as USDC with up to `maxDecimals` (trailing zeros trimmed to `minDecimals`). */
export function fmtUsdc(stroops: string | bigint | number | null | undefined, maxDecimals = 2, minDecimals = 2): string {
  const s = toBigInt(stroops);
  const neg = s < ZERO;
  const v = neg ? -s : s;
  const whole = v / STROOPS_PER_USDC;
  let frac = (v % STROOPS_PER_USDC).toString().padStart(7, '0').slice(0, maxDecimals);
  while (frac.length > minDecimals && frac.endsWith('0')) frac = frac.slice(0, -1);
  return `${neg ? '-' : ''}${group(whole.toString())}${frac ? '.' + frac : ''}`;
}

/** Exact representation (all 7 decimals, trimmed) — used where dust matters. */
export function fmtUsdcExact(stroops: string | bigint | null | undefined): string {
  return fmtUsdc(stroops, 7, 0);
}

/** Parse a decimal USDC string to stroops with string math. Throws a readable error. */
export function parseUsdc(input: string): bigint {
  const s = input.trim().replace(/,/g, '');
  const m = /^(\d+)(?:\.(\d*))?$/.exec(s);
  if (!m) throw new Error(`"${input}" is not a valid USDC amount.`);
  const frac = m[2] ?? '';
  if (frac.length > 7) throw new Error('USDC on Stellar has at most 7 decimal places.');
  return BigInt(m[1]!) * STROOPS_PER_USDC + BigInt(frac.padEnd(7, '0') || '0');
}

export function stroopsToInput(stroops: string | bigint): string {
  return fmtUsdc(stroops, 7, 0).replace(/,/g, '');
}

export function pct(a: bigint, b: bigint): number {
  if (b <= ZERO) return 0;
  const r = Number((a * BigInt(10000)) / b) / 100;
  return Math.max(0, Math.min(100, r));
}

export function shortAddr(a: string | null | undefined, n = 4): string {
  if (!a) return '—';
  if (a.length <= n * 2 + 3) return a;
  return `${a.slice(0, n + (a.startsWith('0x') ? 2 : 0))}…${a.slice(-n)}`;
}

export function fmtNum(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function fmtUsd(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
}

export function fmtDate(unix: number | null | undefined): string {
  if (!unix) return '—';
  const d = new Date(unix * 1000);
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
    hour12: false,
  }) + ' UTC';
}

export function fmtDuration(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${ss.toString().padStart(2, '0')}s`;
  return `${ss}s`;
}

export function relTime(unix: number | null | undefined, now: number | null): string {
  if (!unix) return '—';
  if (now === null) return fmtDate(unix);
  const diff = now - unix;
  if (diff < 0) return `in ${fmtDuration(-diff)}`;
  if (diff < 45) return 'just now';
  return `${fmtDuration(diff)} ago`;
}

export const links = {
  stellarTx: (h: string) => `https://stellar.expert/explorer/testnet/tx/${h}`,
  stellarContract: (id: string) => `https://stellar.expert/explorer/testnet/contract/${id}`,
  stellarAccount: (id: string) => `https://stellar.expert/explorer/testnet/account/${id}`,
  stellarAddress: (a: string) =>
    a.startsWith('C')
      ? `https://stellar.expert/explorer/testnet/contract/${a}`
      : `https://stellar.expert/explorer/testnet/account/${a}`,
  baseTx: (h: string) => `https://sepolia.basescan.org/tx/${h}`,
  baseAddress: (a: string) => `https://sepolia.basescan.org/address/${a}`,
  friendbot: (a: string) => `https://friendbot.stellar.org?addr=${encodeURIComponent(a)}`,
};

export const DOMAIN_NAMES: Record<number, string> = { 27: 'Stellar Testnet', 6: 'Base Sepolia' };
export function domainName(d: number): string {
  return DOMAIN_NAMES[d] ?? `Domain ${d}`;
}

/** Format a wei amount (decimal string) as ETH with bigint math. */
export function fmtEth(wei: string | null | undefined, decimals = 4): string {
  const v = toBigInt(wei);
  const unit = BigInt('1000000000000000000');
  const whole = v / unit;
  const frac = (v % unit).toString().padStart(18, '0').slice(0, decimals);
  return `${group(whole.toString())}.${frac}`;
}
