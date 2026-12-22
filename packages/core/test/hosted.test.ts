// Hosted (keyless) mode: evidence snapshot round-trip, mode detection, lapsed-expiry display.
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';

process.env.EXODUS_DB = join(mkdtempSync(join(tmpdir(), 'exodus-hosted-')), 'test.sqlite');
const { getDb } = await import('../src/db.ts');
const { exportSnapshot, importSnapshotIfEmpty } = await import('../src/snapshot.ts');
const { isHosted } = await import('../src/hosted.ts');
const { proposalFromRaw } = await import('../src/views.ts');

const src = getDb();
src.prepare(`INSERT INTO chain_events VALUES ('e1','CT','executed','["executed","2"]','{"kind":1}',100,1,'tx1')`).run();
src.prepare(`INSERT INTO explanations VALUES ('ab','{"agent":"Vega"}',1)`).run();
src.prepare(`INSERT INTO kv VALUES ('void_reason_2','no oracle window')`).run();
src.prepare(`INSERT INTO kv VALUES ('cursor:CT','0001-1')`).run();
src.prepare(`INSERT INTO kv VALUES ('worker_seen_at','5')`).run();

describe('evidence snapshot', () => {
  it('exports public rows only and drops cursors / worker state', () => {
    const snap = exportSnapshot(src);
    expect(snap.tables.chain_events).toHaveLength(1);
    expect(snap.tables.explanations).toHaveLength(1);
    expect(snap.kv).toEqual({ void_reason_2: 'no oracle window' });
    expect(snap.maxLedger).toBe(100);
  });

  it('loads into an empty database once, and never into one that already has events', () => {
    const root = mkdtempSync(join(tmpdir(), 'exodus-root-'));
    mkdirSync(join(root, 'config'));
    writeFileSync(join(root, 'config/evidence-snapshot.json'), JSON.stringify(exportSnapshot(src)));
    process.env.EXODUS_ROOT = root;
    try {
      const fresh = new DatabaseSync(':memory:');
      fresh.exec(`CREATE TABLE kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
        CREATE TABLE chain_events (id TEXT PRIMARY KEY, contract TEXT, name TEXT, topics TEXT, data TEXT, ledger INTEGER, closed_at INTEGER, tx_hash TEXT);
        CREATE TABLE explanations (reason_hash TEXT PRIMARY KEY, json TEXT, created_at INTEGER);
        CREATE TABLE transfers (id TEXT PRIMARY KEY); CREATE TABLE signals (id TEXT PRIMARY KEY); CREATE TABLE decisions (id INTEGER PRIMARY KEY);`);
      expect(importSnapshotIfEmpty(fresh)).toBe(2);
      const kv = Object.fromEntries((fresh.prepare('SELECT k, v FROM kv').all() as { k: string; v: string }[]).map((r) => [r.k, r.v]));
      expect(kv.void_reason_2).toBe('no oracle window');
      expect(kv.index_start_ledger).toBe('100');
      expect(kv['cursor:CT']).toBeUndefined();
      expect(importSnapshotIfEmpty(fresh)).toBe(0);
    } finally {
      delete process.env.EXODUS_ROOT;
    }
  });
});

describe('hosted mode detection', () => {
  const saved = { mode: process.env.EXODUS_MODE, vercel: process.env.VERCEL };
  afterEach(() => {
    if (saved.mode === undefined) delete process.env.EXODUS_MODE; else process.env.EXODUS_MODE = saved.mode;
    if (saved.vercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = saved.vercel;
  });
  it('is off locally, on with EXODUS_MODE=hosted, on by default on Vercel unless EXODUS_MODE=local', () => {
    delete process.env.EXODUS_MODE; delete process.env.VERCEL;
    expect(isHosted()).toBe(false);
    process.env.EXODUS_MODE = 'hosted';
    expect(isHosted()).toBe(true);
    delete process.env.EXODUS_MODE; process.env.VERCEL = '1';
    expect(isHosted()).toBe(true);
    process.env.EXODUS_MODE = 'local';
    expect(isHosted()).toBe(false);
  });
});

describe('lapsed proposals', () => {
  const raw = (status: number, expiresAt: number) => ({
    id: 4n, agent: 'GAGENT', policy_version: 1, created_at: 1n, expires_at: BigInt(expiresAt), approved_at: 0n, executed_at: 0n, status, reject: 0, needs_owner: true,
    input: { source_domain: 27, dest_domain: 6, asset: 'C', amount: 60_000_000n, recipient: { tag: 'Remote', values: [6, new Uint8Array(32)] }, max_fee: 0n, mission_id: 1n, signal_ref: 1n, reason_hash: new Uint8Array(32) },
  });
  it('shows a past-deadline AwaitingApproval proposal as Expired and keeps the on-chain status', () => {
    const v = proposalFromRaw('CT', raw(1, 1000), []);
    expect(v.status).toBe('Expired');
    expect(v.onChainStatus).toBe('AwaitingApproval');
    expect(v.lapsed).toBe(true);
  });
  it('leaves live and terminal proposals untouched', () => {
    const future = Math.floor(Date.now() / 1000) + 3600;
    expect(proposalFromRaw('CT', raw(1, future), []).status).toBe('AwaitingApproval');
    expect(proposalFromRaw('CT', raw(3, 1000), []).status).toBe('Executed');
  });
});
