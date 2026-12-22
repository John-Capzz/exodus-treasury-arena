// Reputation and forecaster XP: evidence-based components, penalties, achievements.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

process.env.EXODUS_DB = join(mkdtempSync(join(tmpdir(), 'exodus-scoring-')), 'test.sqlite');
const { reputation, forecasters } = await import('../src/scoring.ts');
const { getDb } = await import('../src/db.ts');
const { deployment } = await import('../src/deployment.ts');
type P = Parameters<typeof reputation>[0][number];

const d = deployment();
const vega = d.agents.find((a) => a.style === 'careful')!;
const rigel = d.agents.find((a) => a.style === 'aggressive')!;
let nextId = 1;
function prop(agent: string, over: Partial<P> = {}): P {
  return {
    id: nextId++, treasuryId: 'CT', agent, agentName: 'x', kind: 'LocalTransfer', amount: '30000000', destDomain: 27, destChain: 'Stellar', recipient: 'G',
    missionId: 1, marketId: 1, reasonHash: '00', status: 'Executed', reject: 'None', rejectText: '', needsOwner: false, policyVersion: 1,
    createdAt: nextId, expiresAt: 0, executedAt: nextId, explanationVerified: true, txs: [{ chain: 'stellar', hash: 'h', url: 'u', label: 'Executed' }], ...over,
  };
}
const transfer = (state: 'Completed' | 'Failed' | 'AwaitingGas', fee = '0') => ({
  id: 't', proposalId: 0, treasuryId: 'CT', sourceChain: 'Stellar Testnet' as const, destChain: 'Base Sepolia', destDomain: 6, asset: 'USDC' as const,
  amount: '60000000', burned: '60000000', recipient: '0x', state, verified: state === 'Completed', updatedAt: 1, history: [], feeExecuted: fee,
  destTx: state === 'Completed' ? { chain: 'base-sepolia' as const, hash: '0xm', url: 'u' } : undefined,
});

describe('agent reputation', () => {
  it('cost efficiency comes from real fees, Laplace-smoothed (not a constant)', () => {
    const [v] = reputation([prop(vega.address, { kind: 'CctpBurn', destDomain: 6, transfer: transfer('Completed', '0') })], new Map()).filter((a) => a.name === vega.name);
    expect(v!.components.costEfficiency).toBe(0.667); // (1 + 1) / (1 + 2)
    const [fee] = reputation([prop(vega.address, { kind: 'CctpBurn', destDomain: 6, transfer: transfer('Completed', '6000') })], new Map()).filter((a) => a.name === vega.name);
    expect(fee!.components.costEfficiency).toBe(0.333); // fee = 0.1% of 6 USDC → efficiency 0
    const [none] = reputation([], new Map()).filter((a) => a.name === vega.name);
    expect(none!.components.costEfficiency).toBe(0.5); // no evidence → neutral prior
  });

  it('unfinished CCTP transfers do not count as successes', () => {
    const [v] = reputation([prop(vega.address, { kind: 'CctpBurn', destDomain: 6, transfer: transfer('AwaitingGas') })], new Map()).filter((a) => a.name === vega.name);
    expect(v!.stats.completedTransfers).toBe(0);
    expect(v!.achievements!.some((a) => a.id === 'cctp')).toBe(false);
  });

  it('verified CCTP completion earns the cross-chain achievement with destination evidence', () => {
    const [v] = reputation([prop(vega.address, { kind: 'CctpBurn', destDomain: 6, transfer: transfer('Completed') })], new Map()).filter((a) => a.name === vega.name);
    const ach = v!.achievements!.find((a) => a.id === 'cctp');
    expect(ach?.evidence).toMatchObject({ chain: 'base-sepolia', hash: '0xm' });
  });

  it('Guardian hard-cap rejections cost compliance and a 25-point penalty each; provisional below 5 proposals', () => {
    const ps = [1, 2, 3].map(() => prop(rigel.address, { status: 'Rejected', reject: 'CapPerTx' }));
    const r = reputation(ps, new Map()).find((a) => a.name === rigel.name)!;
    expect(r.penalties).toBe(75);
    expect(r.stats.rejectedByGuardian).toBe(3);
    expect(r.components.compliance).toBe(0.2); // (0 + 1) / (3 + 2)
    expect(r.provisional).toBe(true);
    const clean = reputation([1, 2, 3].map(() => prop(vega.address)), new Map()).find((a) => a.name === vega.name)!;
    expect(clean.reputation).toBeGreaterThan(r.reputation);
  });

  it('signal alignment uses the oracle-resolved outcome of the cited market', () => {
    const expl = { agent: 'Vega', persona: 'careful', strategy: 'REBALANCE_OUT' as const, summary: 's', factors: [], risks: [], signals: [], assumes: { marketId: 9, outcome: true }, missionId: 1, marketId: 9, createdAt: 1 };
    const right = reputation([prop(vega.address, { explanation: expl })], new Map([[9, true]])).find((a) => a.name === vega.name)!;
    const wrong = reputation([prop(vega.address, { explanation: expl })], new Map([[9, false]])).find((a) => a.name === vega.name)!;
    expect(right.components.signalAlignment).toBe(0.667);
    expect(wrong.components.signalAlignment).toBe(0.333);
  });
});

describe('forecaster XP', () => {
  const db = getDb();
  const ins = db.prepare('INSERT INTO chain_events (id, contract, name, topics, data, ledger, closed_at, tx_hash) VALUES (?,?,?,?,?,?,?,?)');
  const P1 = 'GPLAYERONE', P2 = 'GPLAYERTWO', SYBIL = 'GSYBIL';
  ins.run('r1', d.arena, 'registered', JSON.stringify(['registered', P1]), JSON.stringify({ points: '1000' }), 1, 1, 'txr1');
  ins.run('r2', d.arena, 'registered', JSON.stringify(['registered', P2]), JSON.stringify({ points: '1000' }), 1, 1, 'txr2');
  ins.run('r3', d.arena, 'registered', JSON.stringify(['registered', SYBIL]), JSON.stringify({ points: '1000' }), 1, 1, 'txr3');
  const info = new Map<number, { open: number; close: number; yesPoints: number; noPoints: number; outcome: boolean | null; missionId: number; status: string }>();
  for (let m = 1; m <= 6; m++) {
    info.set(m, { open: 0, close: 1000, yesPoints: 300, noPoints: 100, outcome: true, missionId: 1, status: 'Resolved' });
    ins.run(`p1-${m}`, d.arena, 'predicted', JSON.stringify(['predicted', m, P1]), JSON.stringify({ yes: true, points: '50' }), 2, 100 + m, `tx-p1-${m}`);
    ins.run(`p2-${m}`, d.arena, 'predicted', JSON.stringify(['predicted', m, P2]), JSON.stringify({ yes: m % 2 === 0, points: '50' }), 2, 100 + m, `tx-p2-${m}`);
  }
  const fs = forecasters(info, new Map([[1, [1, 2, 3, 4, 5, 6]]]), new Set(), new Map());

  it('XP only from oracle-resolved correct forecasts; registration alone earns nothing', () => {
    const sybil = fs.find((f) => f.address === SYBIL)!;
    expect(sybil.xp).toBe(0);
    expect(fs.at(-1)!.address).toBe(SYBIL); // no resolved forecasts → sorts last
    const p1 = fs.find((f) => f.address === P1)!;
    // 6 correct × (10 + round(20 × (1 − 0.75))) = 6 × 15 = 90, + 2 streak bonuses (30), + mission completion 25
    expect(p1.xp).toBe(90 + 30 + 25);
    expect(p1.accuracy).toBe(100);
    expect(p1.provisional).toBe(false);
  });

  it('achievements carry the real forecast transaction and time, never "now"', () => {
    const p1 = fs.find((f) => f.address === P1)!;
    const consistent = p1.achievements.find((a) => a.id === 'consistent')!;
    expect(consistent.earnedAt).toBe(105); // 5th resolved forecast
    expect(consistent.evidence?.hash).toBe('tx-p1-5');
    expect(p1.achievements.find((a) => a.id === 'perfect')?.evidence?.hash).toBe('tx-p1-6');
    const p2 = fs.find((f) => f.address === P2)!;
    expect(p2.achievements.some((a) => a.id === 'perfect')).toBe(false);
    expect(p2.achievements.some((a) => a.id === 'consistent')).toBe(false); // 50% accuracy
  });
});
