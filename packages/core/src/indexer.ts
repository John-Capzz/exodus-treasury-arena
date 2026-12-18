/**
 * Indexes ORBIT contract events from Soroban RPC getEvents into SQLite.
 * Public RPC retains roughly 7 days of events, so the worker indexes continuously
 * and everything seen is persisted.
 */
import { rpc, scValToNative } from '@stellar/stellar-sdk';
import { STELLAR } from './config.ts';
import { getDb, kv } from './db.ts';
import { deployment } from './deployment.ts';
import { toJson } from './json.ts';

export function watchedContracts(): string[] {
  const d = deployment();
  const extra = (kv.get('extra_treasuries') ?? '').split(',').filter(Boolean);
  return [d.arena, ...d.treasuries.map((t) => t.id), ...extra];
}

export async function indexOnce(): Promise<number> {
  const server = new rpc.Server(STELLAR.rpcUrl);
  const contracts = watchedContracts();
  const latest = (await server.getLatestLedger()).sequence;
  const cursorKey = `cursor:${contracts.join(',')}`;
  const cursor = kv.get(cursorKey);
  const startLedger = Number(kv.get('index_start_ledger') ?? 0) || latest - 17_000 * 6; // ~6 days back on first run (RPC retention ~7 days)
  let total = 0;
  let next: string | undefined = cursor;
  // getEvents scans a bounded ledger window per request (~10k ledgers) and returns a
  // cursor even for empty pages; keep paging until the cursor reaches the tip.
  for (let page = 0; page < 40; page++) {
    let res: rpc.Api.GetEventsResponse;
    try {
      res = await server.getEvents({
        ...(next ? { cursor: next } : { startLedger: Math.max(startLedger, 1) }),
        filters: [{ type: 'contract', contractIds: contracts.slice(0, 5) }],
        limit: 200,
      } as rpc.Server.GetEventsRequest);
    } catch (e) {
      // startLedger older than retention: retry from the oldest retained ledger
      const m = /ledger range: (\d+)/.exec(String(e));
      if (!next && m) { kv.set('index_start_ledger', m[1]!); continue; }
      throw e;
    }
    const ins = getDb().prepare(`INSERT OR IGNORE INTO chain_events (id, contract, name, topics, data, ledger, closed_at, tx_hash) VALUES (?,?,?,?,?,?,?,?)`);
    for (const ev of res.events) {
      const topics = ev.topic.map((t) => scValToNative(t));
      const name = typeof topics[0] === 'string' ? topics[0] : String(topics[0]);
      const r = ins.run(ev.id, ev.contractId?.toString() ?? '', name, toJson(topics), toJson(scValToNative(ev.value)), ev.ledger,
        Math.floor(new Date(ev.ledgerClosedAt).getTime() / 1000), ev.txHash);
      total += Number(r.changes);
    }
    next = res.cursor;
    if (next) kv.set(cursorKey, next);
    const cursorLedger = next ? Number(BigInt(next.split('-')[0]!) >> 32n) : latest;
    if (res.events.length < 200 && cursorLedger >= latest - 1) break;
  }
  kv.set('last_index_at', String(Math.floor(Date.now() / 1000)));
  kv.set('latest_ledger', String(latest));
  return total;
}

export type StoredEvent = { id: string; contract: string; name: string; topics: unknown[]; data: Record<string, unknown> & Record<string, string>; ledger: number; closed_at: number; tx_hash: string };

export function events(filter: { contract?: string; names?: string[] } = {}): StoredEvent[] {
  const rows = getDb().prepare(`SELECT * FROM chain_events ${filter.contract ? 'WHERE contract = ?' : ''} ORDER BY ledger ASC, id ASC`)
    .all(...(filter.contract ? [filter.contract] : [])) as { id: string; contract: string; name: string; topics: string; data: string; ledger: number; closed_at: number; tx_hash: string }[];
  return rows
    .filter((r) => !filter.names || filter.names.includes(r.name))
    .map((r) => ({ ...r, topics: JSON.parse(r.topics), data: JSON.parse(r.data) }));
}
