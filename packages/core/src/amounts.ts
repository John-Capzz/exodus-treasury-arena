/** All amounts are integer stroops (7 decimals) as bigint. Never floats. */
export const STROOPS_PER_USDC = 10_000_000n;

/** CCTP burns only whole 6-decimal units: dust in the 7th decimal stays with the sender. */
export function cctpBurnable(stroops: bigint): { burned: bigint; dust: bigint; canonical: bigint } {
  if (stroops < 0n) throw new Error('negative amount');
  const dust = stroops % 10n;
  const burned = stroops - dust;
  return { burned, dust, canonical: burned / 10n };
}

/** 6-decimal canonical amount (as minted on EVM) -> Stellar stroops. */
export function canonicalToStroops(canonical: bigint): bigint {
  return canonical * 10n;
}

export function parseUsdc(s: string): bigint {
  const m = /^(\d+)(?:\.(\d{0,7}))?$/.exec(s.trim());
  if (!m) throw new Error(`invalid USDC amount: ${s}`);
  return BigInt(m[1]!) * STROOPS_PER_USDC + BigInt((m[2] ?? '').padEnd(7, '0'));
}

export function formatUsdc(stroops: bigint, maxDecimals = 7): string {
  const neg = stroops < 0n;
  const v = neg ? -stroops : stroops;
  const whole = v / STROOPS_PER_USDC;
  let frac = (v % STROOPS_PER_USDC).toString().padStart(7, '0').slice(0, maxDecimals).replace(/0+$/, '');
  return `${neg ? '-' : ''}${whole}${frac ? '.' + frac : ''}`;
}
