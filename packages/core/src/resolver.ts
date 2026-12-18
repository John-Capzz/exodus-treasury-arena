/**
 * Market resolution policy (worker side). The arena contract is authoritative: it reads the
 * oracles itself and refuses stale or disagreeing data. This module only decides WHEN to ask it
 * to resolve, and when a market can provably never resolve and should be voided (points refunded).
 *
 * Facts that shape the policy (verified on testnet, see docs/submission-evidence.md):
 *  - Reflector exposes ~24 h of price history at 5-minute resolution, so the primary price at
 *    resolve_at is available for about a day.
 *  - RedStone exposes only its LATEST price. The contract requires |redstone_ts − resolve_at| ≤ max_skew.
 *    RedStone timestamps only move forward, so once the latest is past resolve_at + max_skew,
 *    a two-source market can never resolve again.
 * No historical prices are ever invented or substituted.
 */

export type ResolutionInput = {
  status: 'Open' | 'Closed' | 'Resolved' | 'Disputed' | 'Unresolved' | 'Void';
  resolveAt: number;
  requireTwoSources: boolean;
  maxSkewSecs: number;
  lastAttemptAt: number; // 0 if never attempted by this worker
};

export type ResolutionAction =
  | { action: 'wait'; reason: string }
  | { action: 'resolve'; reason: string }
  | { action: 'void'; reason: string }
  | { action: 'none'; reason: string };

/** Reflector history kept by the contract ≈ 24 h; leave a safety margin before declaring it gone. */
export const PRIMARY_HISTORY_SECS = 23 * 3600;
export const RETRY_SECS = 300;

export function decideResolution(m: ResolutionInput, now: number, redstoneLatestTs: number | null): ResolutionAction {
  if (m.status === 'Resolved' || m.status === 'Void') return { action: 'none', reason: `already ${m.status}` };
  if (now < m.resolveAt) return { action: 'wait', reason: 'before resolve time' };
  const age = now - m.resolveAt;
  const secondaryGone = m.requireTwoSources && redstoneLatestTs !== null && redstoneLatestTs > m.resolveAt + m.maxSkewSecs;
  const retryable = m.status === 'Unresolved' || m.status === 'Disputed';
  if (retryable) {
    if (secondaryGone) return { action: 'void', reason: `RedStone's latest price (${redstoneLatestTs}) is already past resolve_at + max_skew; the second source can never match this market` };
    if (age > PRIMARY_HISTORY_SECS) return { action: 'void', reason: 'Reflector history for resolve_at has expired (≈24 h); the primary source can no longer be read' };
    if (now - m.lastAttemptAt < RETRY_SECS) return { action: 'wait', reason: 'retry back-off' };
    return { action: 'resolve', reason: `retry after ${m.status}` };
  }
  // Open / Closed past resolve_at: always attempt first; the contract decides with real data.
  // If the attempt fails it becomes Unresolved/Disputed and the rules above apply.
  return { action: 'resolve', reason: age > m.maxSkewSecs ? 'overdue: attempting late resolution (contract will refuse if data is out of window)' : 'due' };
}
