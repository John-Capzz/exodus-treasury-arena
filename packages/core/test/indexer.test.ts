// Indexer: more than 5 contracts (RPC filter limit), idempotent re-runs, per-group cursors.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeToScVal } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';

process.env.EXODUS_DB = join(mkdtempSync(join(tmpdir(), 'exodus-indexer-')), 'test.sqlite');
const { indexOnce, chunk, CONTRACTS_PER_FILTER } = await import('../src/indexer.ts');
const { getDb, kv } = await import('../src/db.ts');

const LATEST = 50_000;
const cursorAt = (ledger: number) => `${(BigInt(ledger) << 32n).toString()}-0000000000`;
const contracts = Array.from({ length: 12 }, (_, i) => `C${String(i).padStart(55, 'X')}`);

function fakeServer() {
  const calls: { ids: string[]; cursor?: string }[] = [];
  const server = {
    getLatestLedger: async () => ({ sequence: LATEST }),
    getEvents: async (req: { cursor?: string; filters: { contractIds: string[] }[] }) => {
      const ids = req.filters[0]!.contractIds;
      if (ids.length > CONTRACTS_PER_FILTER) throw new Error('RPC: too many contract ids in filter');
      calls.push({ ids, cursor: req.cursor });
      const events = req.cursor ? [] : ids.map((id, i) => ({
        id: `${id}-evt`, contractId: { toString: () => id }, topic: [nativeToScVal('treasury_created', { type: 'symbol' }), nativeToScVal(i, { type: 'u32' })],
        value: nativeToScVal({ amount: 5 }), ledger: LATEST - 10, ledgerClosedAt: '2026-12-18T00:00:00Z', txHash: `tx-${id.slice(-4)}`,
      }));
      return { events, cursor: cursorAt(LATEST), latestLedger: LATEST };
    },
  };
  return { server: server as unknown as Parameters<typeof indexOnce>[0] extends infer O ? O extends { server?: infer S } ? S : never : never, calls };
}

describe('indexer', () => {
  it('chunks contracts into RPC-sized groups', () => {
    expect(chunk(contracts, 5).map((g) => g.length)).toEqual([5, 5, 2]);
  });

  it('indexes every contract when more than 5 are watched', async () => {
    const { server, calls } = fakeServer();
    const n = await indexOnce({ server, contracts });
    expect(n).toBe(12);
    expect(new Set(calls.flatMap((c) => c.ids))).toEqual(new Set(contracts));
    const stored = getDb().prepare('SELECT DISTINCT contract FROM chain_events').all() as { contract: string }[];
    expect(stored.map((r) => r.contract).sort()).toEqual([...contracts].sort());
    expect(kv.get('index_contracts')).toBe('12');
  });

  it('is idempotent: re-running stores nothing twice and resumes from saved cursors', async () => {
    const { server, calls } = fakeServer();
    const n = await indexOnce({ server, contracts });
    expect(n).toBe(0);
    expect(calls.every((c) => c.cursor === cursorAt(LATEST))).toBe(true);
    const count = getDb().prepare('SELECT COUNT(*) AS c FROM chain_events').get() as { c: number };
    expect(count.c).toBe(12);
  });

  it('reports (does not silently swallow) a failing group, while still indexing the others', async () => {
    const { server } = fakeServer();
    const extra = [...contracts, ...Array.from({ length: 3 }, (_, i) => `D${String(i).padStart(55, 'Y')}`)];
    const failing = { ...server, getEvents: async (req: { cursor?: string; filters: { contractIds: string[] }[] }) => {
      if (req.filters[0]!.contractIds.some((id) => id.startsWith('D'))) throw new Error('boom');
      return server.getEvents(req as never);
    } } as typeof server;
    await expect(indexOnce({ server: failing, contracts: extra })).rejects.toThrow(/1 group\(s\) failed/);
    expect(kv.get('index_errors')).toMatch(/boom/);
  });
});
