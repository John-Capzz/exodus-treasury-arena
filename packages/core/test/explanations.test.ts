// Published reasoning for wallet-signed proposals: stored only when it hashes to the on-chain reason_hash.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

process.env.EXODUS_DB = join(mkdtempSync(join(tmpdir(), 'exodus-expl-')), 'test.sqlite');

const chain = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../src/chain.ts', () => ({ read: chain.read, write: vi.fn(), treasuryClient: () => ({}), arenaClient: () => ({}), latestLedger: async () => 1 }));

const { storeVerifiedExplanation } = await import('../src/agents.ts');
const { canonicalJson, explanationFor } = await import('../src/views.ts');

const expl = { agent: 'Manual · GABC…WXYZ', persona: 'manual', strategy: 'LOCAL_PAY', summary: 'Pay the reserve', factors: [], risks: [], signals: [], assumes: null, missionId: 0, marketId: 0, createdAt: 1 };
const hash = createHash('sha256').update(canonicalJson(expl)).digest();

describe('storeVerifiedExplanation', () => {
  it('stores reasoning whose canonical sha256 matches the on-chain reason_hash', async () => {
    chain.read.mockResolvedValue({ input: { reason_hash: new Uint8Array(hash) } });
    const r = await storeVerifiedExplanation('CT', 1, expl);
    expect(r.reasonHash).toBe(hash.toString('hex'));
    expect(explanationFor(r.reasonHash)?.summary).toBe('Pay the reserve');
  });

  it('refuses text the proposer did not commit to', async () => {
    chain.read.mockResolvedValue({ input: { reason_hash: new Uint8Array(hash) } });
    await expect(storeVerifiedExplanation('CT', 1, { ...expl, summary: 'something else' })).rejects.toThrow(/does not match/);
  });

  it('refuses malformed or oversized payloads before touching the chain', async () => {
    chain.read.mockReset();
    await expect(storeVerifiedExplanation('CT', 1, { summary: 'x' })).rejects.toThrow(/wrong shape/);
    await expect(storeVerifiedExplanation('CT', 1, { ...expl, summary: 'x'.repeat(5000) })).rejects.toThrow(/too large/);
    expect(chain.read).not.toHaveBeenCalled();
  });
});
