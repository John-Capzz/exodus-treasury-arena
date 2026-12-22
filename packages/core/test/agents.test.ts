// Deterministic agent logic: Strategist personas, explanation hashing, proposal deduplication.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

process.env.EXODUS_DB = join(mkdtempSync(join(tmpdir(), 'exodus-agents-')), 'test.sqlite');
const { findDuplicate, strategise } = await import('../src/agents.ts');
const { canonicalJson, sha256Hex } = await import('../src/views.ts');
type Report = Parameters<typeof strategise>[1];
type Market = NonNullable<Report['market']>;

const U = 10_000_000n;
const policy = { max_per_tx: 10n * U, daily_limit: 25n * U, approval_threshold: 5n * U, allowed_domains: [27, 6], max_fee: 0n };
const vega = { id: 'careful', name: 'Vega', address: 'GVEGA', identity: 'x', style: 'careful' as const };
const rigel = { id: 'aggressive', name: 'Rigel', address: 'GRIGEL', identity: 'y', style: 'aggressive' as const };

function market(over: Partial<Market> = {}, stats: Partial<Market['stats']> = {}): Market {
  return {
    id: 7, arena: 'v1', arenaId: 'CARENA', phase: 'Live', rewardPoints: 10, missionId: 2, question: 'ETH above?', asset: 'ETH', strikeUsd: 1400, comparator: 'Above', open: 0, close: 10, resolveAt: 20,
    status: 'Open', outcome: null,
    stats: { yesPoints: 900, noPoints: 100, yesCount: 4, noCount: 1, participants: 5, pointsYesPct: 90, participantsYesPct: 80, consensus: 'YES', confidence: 80, disagreement: 20, ...stats },
    oracle: { requireTwoSources: true, toleranceBps: 100, maxStalenessSecs: 600, maxSkewSecs: 7200, lastCheck: 'NotAttempted', snapshot: null },
    live: [], txs: [], ...over,
  };
}
function report(over: Partial<Report> = {}): Report {
  return {
    at: 1_000, asset: 'ETH', reflector: { price: 1500, ts: 990, fresh: true }, redstone: { price: 1501, ts: 980, fresh: true },
    deviationBps: 7, momentumPct: 0.8, market: market(), signals: [], ...over,
  };
}

describe('Strategist', () => {
  it('careful persona: strong agreeing signal → risk-on within known caps, above approval threshold', () => {
    const d = strategise(vega, report(), policy, 0n, 2);
    expect(d.strategy).toBe('REBALANCE_OUT');
    expect(d.amount).toBe(6n * U); // 60% of min(per-tx cap 10, remaining 25)
    expect(d.amount <= policy.max_per_tx).toBe(true);
    expect(d.explanation.risks.join(' ')).toMatch(/approval threshold/);
    expect(d.explanation.assumes).toEqual({ marketId: 7, outcome: true });
  });

  it('careful persona holds on stale or disagreeing oracles', () => {
    expect(strategise(vega, report({ redstone: { price: 1501, ts: 0, fresh: false } }), policy, 0n, 2).strategy).toBe('HOLD');
    expect(strategise(vega, report({ deviationBps: 120 }), policy, 0n, 2).strategy).toBe('HOLD');
  });

  it('careful persona respects the remaining daily budget', () => {
    const d = strategise(vega, report(), policy, 22n * U, 2);
    expect(d.amount).toBe(1n * U); // 60% of remaining 3 USDC, whole USDC
    expect(strategise(vega, report(), policy, 25n * U, 2).strategy).toBe('HOLD');
  });

  it('weak signal → HOLD for both personas below their thresholds', () => {
    const weak = report({ momentumPct: 0, market: market({}, { consensus: 'SPLIT', confidence: 0, pointsYesPct: 50 }) });
    expect(strategise(vega, weak, policy, 0n, 2).strategy).toBe('HOLD');
    expect(strategise(rigel, weak, policy, 0n, 2).strategy).toBe('HOLD');
  });

  it('bearish crowd on an Above market → risk-off LOCAL_PAY', () => {
    const d = strategise(vega, report({ momentumPct: -0.8, market: market({}, { consensus: 'NO', pointsYesPct: 10, confidence: 80 }) }), policy, 0n, 2);
    expect(d.strategy).toBe('LOCAL_PAY');
    expect(d.explanation.assumes).toEqual({ marketId: 7, outcome: false });
  });

  it('aggressive persona sizes from signal strength, ignores caps, and says so', () => {
    const d = strategise(rigel, report(), policy, 0n, 2);
    expect(d.strategy).toBe('REBALANCE_OUT');
    expect(d.amount > policy.max_per_tx).toBe(true);
    expect(d.explanation.risks.join(' ')).toMatch(/per-transaction cap; the Guardian will reject/);
  });

  it('explanations are deterministic and hash to a stable reason_hash', () => {
    const a = strategise(vega, report(), policy, 0n, 2).explanation;
    const b = strategise(vega, report(), policy, 0n, 2).explanation;
    expect(canonicalJson(a)).toBe(canonicalJson(b));
    expect(sha256Hex(canonicalJson(a))).toMatch(/^[0-9a-f]{64}$/);
    // key order does not change the hash
    const reordered = Object.fromEntries(Object.entries(a).reverse());
    expect(sha256Hex(canonicalJson(reordered))).toBe(sha256Hex(canonicalJson(a)));
    expect(a.summary.length).toBeGreaterThan(20);
    expect(a.factors.length).toBeGreaterThanOrEqual(3);
  });
});

describe('findDuplicate', () => {
  const base = { id: 4, agent: 'GVEGA', status: 'AwaitingApproval' as const, destDomain: 6, recipient: '0xabc', amount: '60000000', missionId: 2, marketId: 7 };
  const cand = { agent: 'GVEGA', destDomain: 6, recipient: '0xABC', amount: '60000000', missionId: 2, marketId: 7 };

  it('detects an equivalent pending or approved proposal', () => {
    expect(findDuplicate([base], cand)).toBe(4);
    expect(findDuplicate([{ ...base, status: 'Approved' }], cand)).toBe(4);
  });
  it('terminal proposals never block a new one', () => {
    for (const status of ['Executed', 'Rejected', 'Cancelled', 'Expired'] as const) expect(findDuplicate([{ ...base, status }], cand)).toBeNull();
  });
  it('materially different proposals are allowed', () => {
    expect(findDuplicate([base], { ...cand, amount: '30000000' })).toBeNull();
    expect(findDuplicate([base], { ...cand, marketId: 8 })).toBeNull();
    expect(findDuplicate([base], { ...cand, missionId: 3 })).toBeNull();
    expect(findDuplicate([base], { ...cand, destDomain: 27, recipient: 'GOWNER' })).toBeNull();
    expect(findDuplicate([base], { ...cand, agent: 'GRIGEL' })).toBeNull();
  });
});
