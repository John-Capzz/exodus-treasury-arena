/**
 * Public evidence snapshot: a committed copy of the read model's PUBLIC rows (indexed chain
 * events, agent explanations, CCTP transfer progress, recent oracle signals, agent decisions).
 *
 * Why: public Soroban RPC keeps only ~7 days of events, and agent explanations (whose sha256 is
 * the on-chain reason_hash) exist only off-chain. A fresh clone or a hosted deployment starts
 * from this snapshot so the evidence stays verifiable, then indexes new events from the chain.
 *
 * Contains no secrets: every row is either public chain data, public Circle Iris data, or
 * EXODUS's own published agent reasoning. Export: `npx tsx scripts/export-evidence.ts`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { repoRoot } from './paths.ts';

export const SNAPSHOT_FILE = 'config/evidence-snapshot.json';
const TABLES = ['chain_events', 'explanations', 'transfers', 'signals', 'decisions'] as const;
/** kv keys that are public evidence (why a market was voided). Cursors and worker state are excluded. */
const PUBLIC_KV = /^void_reason_\d+$/;
const SIGNALS_KEPT = 300;

export type Snapshot = {
  exportedAt: string;
  maxLedger: number;
  tables: Record<(typeof TABLES)[number], Record<string, unknown>[]>;
  kv: Record<string, string>;
};

export function exportSnapshot(db: DatabaseSync): Snapshot {
  const all = (sql: string) => db.prepare(sql).all() as Record<string, unknown>[];
  const tables = {
    chain_events: all('SELECT * FROM chain_events ORDER BY ledger, id'),
    explanations: all('SELECT * FROM explanations ORDER BY created_at'),
    transfers: all('SELECT * FROM transfers ORDER BY updated_at'),
    signals: all(`SELECT * FROM (SELECT * FROM signals ORDER BY created_at DESC LIMIT ${SIGNALS_KEPT}) ORDER BY created_at`),
    decisions: all('SELECT * FROM decisions ORDER BY id'),
  };
  const kv = Object.fromEntries((all('SELECT k, v FROM kv') as { k: string; v: string }[]).filter((r) => PUBLIC_KV.test(r.k)).map((r) => [r.k, r.v]));
  const maxLedger = Math.max(0, ...tables.chain_events.map((e) => Number(e.ledger)));
  return { exportedAt: new Date().toISOString(), maxLedger, tables, kv };
}

/**
 * Load the snapshot into an EMPTY read model (no indexed events yet). Idempotent (INSERT OR IGNORE)
 * and never overwrites rows the instance already has. Indexing resumes from the snapshot's last
 * ledger; if that is older than RPC retention the indexer falls back to the oldest retained ledger.
 */
export function importSnapshotIfEmpty(db: DatabaseSync): number {
  const has = (db.prepare('SELECT COUNT(*) AS c FROM chain_events').get() as { c: number }).c;
  if (has > 0) return 0;
  const file = resolve(repoRoot(), SNAPSHOT_FILE);
  if (!existsSync(file)) return 0;
  const snap = JSON.parse(readFileSync(file, 'utf8')) as Snapshot;
  let n = 0;
  db.exec('BEGIN');
  try {
    for (const t of TABLES) {
      for (const row of snap.tables[t] ?? []) {
        const cols = Object.keys(row).filter((c) => /^[a-z_]+$/.test(c));
        const r = db.prepare(`INSERT OR IGNORE INTO ${t} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`)
          .run(...cols.map((c) => row[c] as string | number | null));
        n += Number(r.changes);
      }
    }
    const setKv = db.prepare('INSERT OR IGNORE INTO kv (k, v) VALUES (?, ?)');
    for (const [k, v] of Object.entries(snap.kv ?? {})) if (PUBLIC_KV.test(k)) setKv.run(k, v);
    if (snap.maxLedger > 0) setKv.run('index_start_ledger', String(snap.maxLedger));
    setKv.run('snapshot_loaded', snap.exportedAt);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return n;
}
