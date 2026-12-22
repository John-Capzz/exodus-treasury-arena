/**
 * Local read model + off-chain evidence store (SQLite, built into Node >= 22.13).
 * Chain state remains authoritative; this DB holds indexed events, CCTP relay
 * progress, agent explanations and signal snapshots. Location: data/exodus.sqlite
 * (gitignored), override with EXODUS_DB.
 */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { repoRoot } from './paths.ts';
import { importSnapshotIfEmpty } from './snapshot.ts';

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (db) return db;
  // Serverless (Vercel): only /tmp is writable; each instance starts from the committed evidence snapshot.
  const file = (process.env.EXODUS_DB ?? process.env.ORBIT_DB) ?? (process.env.VERCEL ? '/tmp/exodus.sqlite' : resolve(repoRoot(), 'data/exodus.sqlite'));
  mkdirSync(dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS chain_events (
      id TEXT PRIMARY KEY,              -- rpc event id (unique)
      contract TEXT NOT NULL,
      name TEXT NOT NULL,               -- first topic (event name)
      topics TEXT NOT NULL,             -- JSON (native)
      data TEXT NOT NULL,               -- JSON (native)
      ledger INTEGER NOT NULL,
      closed_at INTEGER NOT NULL,       -- unix secs
      tx_hash TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ev_contract ON chain_events(contract, ledger);
    CREATE TABLE IF NOT EXISTS explanations (
      reason_hash TEXT PRIMARY KEY,     -- hex sha256 of json
      json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS transfers (
      id TEXT PRIMARY KEY,              -- stellar burn tx hash
      treasury TEXT NOT NULL,
      proposal_id INTEGER NOT NULL,
      dest_domain INTEGER NOT NULL,
      amount TEXT NOT NULL,
      burned TEXT NOT NULL,
      recipient TEXT NOT NULL,
      state TEXT NOT NULL,
      nonce TEXT,
      message TEXT,
      attestation TEXT,
      attestation_status TEXT,
      dest_tx TEXT,
      verified INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      updated_at INTEGER NOT NULL,
      history TEXT NOT NULL DEFAULT '[]',
      UNIQUE (treasury, proposal_id)
    );
    CREATE TABLE IF NOT EXISTS signals (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      asset TEXT NOT NULL,
      value TEXT NOT NULL,
      source TEXT NOT NULL,
      ts INTEGER NOT NULL,
      freshness TEXT NOT NULL,
      reliability TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS decisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agent TEXT NOT NULL,
      treasury TEXT NOT NULL,
      at INTEGER NOT NULL,
      strategy TEXT NOT NULL,
      summary TEXT NOT NULL,
      reason_hash TEXT,
      proposal_id INTEGER,
      precheck TEXT
    );
  `);
  // A fresh instance (clean clone, hosted deployment) starts from the committed public evidence.
  if ((process.env.EXODUS_SNAPSHOT ?? process.env.ORBIT_SNAPSHOT) !== '0' && !process.env.VITEST) {
    try { importSnapshotIfEmpty(db); } catch (e) { console.error('[db] evidence snapshot not loaded:', e instanceof Error ? e.message : e); }
  }
  return db;
}

export const kv = {
  get(k: string): string | undefined {
    const r = getDb().prepare('SELECT v FROM kv WHERE k = ?').get(k) as { v: string } | undefined;
    return r?.v;
  },
  set(k: string, v: string) {
    getDb().prepare('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, v);
  },
};

export const now = () => Math.floor(Date.now() / 1000);
