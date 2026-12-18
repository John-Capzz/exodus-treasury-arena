import { describe, expect, it } from 'vitest';
import { strikeToFixed14 } from '../src/admin.ts';

describe('strikeToFixed14', () => {
  it('keeps sub-dollar strikes as written in the question (market #5 regression)', () => {
    expect(strikeToFixed14(0.1181)).toBe(11_810_000_000_000n); // 0.1181 * 1e14
    expect(Number(strikeToFixed14(0.1181)) / 1e14).toBeCloseTo(0.1181, 10);
  });
  it('encodes whole-dollar strikes exactly', () => {
    expect(strikeToFixed14(1420)).toBe(1420n * 10n ** 14n);
    expect(strikeToFixed14(44500)).toBe(44500n * 10n ** 14n);
  });
  it('has no float noise for cents', () => {
    expect(strikeToFixed14(3504.37)).toBe(350_437n * 10n ** 12n);
  });
  it('rejects non-positive or non-finite strikes', () => {
    expect(() => strikeToFixed14(0)).toThrow();
    expect(() => strikeToFixed14(-1)).toThrow();
    expect(() => strikeToFixed14(Number.NaN)).toThrow();
  });
});
