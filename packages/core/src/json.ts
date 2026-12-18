/** JSON that survives bigint/Buffer (chain-native values). */
export function toJson(v: unknown): string {
  return JSON.stringify(v, (_k, x) => {
    if (typeof x === 'bigint') return x.toString();
    if (x && typeof x === 'object' && (x as { type?: string }).type === 'Buffer' && Array.isArray((x as { data?: unknown }).data)) {
      return '0x' + Buffer.from((x as { data: number[] }).data).toString('hex');
    }
    if (x instanceof Uint8Array) return '0x' + Buffer.from(x).toString('hex');
    return x;
  });
}
