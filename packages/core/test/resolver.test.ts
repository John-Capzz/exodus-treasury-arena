// Market resolution policy: when to resolve, retry or void. Never invents prices.
import { describe, expect, it } from 'vitest';
import { decideResolution, PRIMARY_HISTORY_SECS } from '../src/resolver.ts';

const T = 1_000_000;
const m = { status: 'Open' as const, resolveAt: T, requireTwoSources: true, maxSkewSecs: 7200, lastAttemptAt: 0 };

describe('decideResolution', () => {
  it('waits before resolve_at', () => {
    expect(decideResolution(m, T - 1, T).action).toBe('wait');
  });
  it('resolves when due', () => {
    expect(decideResolution(m, T + 30, T).action).toBe('resolve');
  });
  it('still attempts an overdue Open market once (contract decides with real data)', () => {
    const d = decideResolution(m, T + 8 * 3600, T + 8 * 3600);
    expect(d.action).toBe('resolve');
    expect(d.reason).toMatch(/overdue/);
  });
  it('ignores resolved and void markets', () => {
    expect(decideResolution({ ...m, status: 'Resolved' }, T + 10, T).action).toBe('none');
    expect(decideResolution({ ...m, status: 'Void' }, T + 10, T).action).toBe('none');
  });
  it('retries Unresolved/Disputed with back-off while a valid window can still exist', () => {
    expect(decideResolution({ ...m, status: 'Unresolved', lastAttemptAt: T + 100 }, T + 200, T + 100).action).toBe('wait');
    expect(decideResolution({ ...m, status: 'Unresolved', lastAttemptAt: T + 100 }, T + 500, T + 100).action).toBe('resolve');
    expect(decideResolution({ ...m, status: 'Disputed', lastAttemptAt: 0 }, T + 500, T - 100).action).toBe('resolve');
  });
  it('voids when RedStone latest has moved past the skew window (it only moves forward)', () => {
    const d = decideResolution({ ...m, status: 'Unresolved' }, T + 9 * 3600, T + 7201);
    expect(d.action).toBe('void');
    expect(d.reason).toMatch(/RedStone/);
  });
  it('does not void a single-source market for RedStone reasons', () => {
    expect(decideResolution({ ...m, status: 'Unresolved', requireTwoSources: false }, T + 9 * 3600, T + 99_999).action).toBe('resolve');
  });
  it('voids when Reflector history for resolve_at has expired', () => {
    const d = decideResolution({ ...m, status: 'Unresolved', requireTwoSources: false }, T + PRIMARY_HISTORY_SECS + 1, null);
    expect(d.action).toBe('void');
    expect(d.reason).toMatch(/Reflector history/);
  });
  it('unknown RedStone timestamp never triggers a void by itself', () => {
    expect(decideResolution({ ...m, status: 'Unresolved' }, T + 600, null).action).toBe('resolve');
  });
});
