/**
 * Background worker: the only long-running process besides Next.js. All loops are
 * idempotent and safe to restart; chain state stays authoritative.
 */
import { arenaClient, read, write } from './chain.ts';
import { deployment } from './deployment.ts';
import { kv, now } from './db.ts';
import { indexOnce } from './indexer.ts';
import { stellarKeypair } from './keys.ts';
import { relayOnce } from './relayer.ts';
import { executeProposal, runCycle, scout } from './agents.ts';
import { proposals, rawMarket, treasuryIds } from './views.ts';

const RESOLVE_CHECK = ['NotAttempted', 'Ok', 'MissingPrimary', 'StalePrimary', 'MissingSecondary', 'StaleSecondary', 'Disagree', 'OutcomeSplit'];
const MARKET_STATUS = ['Open', 'Resolved', 'Disputed', 'Unresolved', 'Void'];
const log = (tag: string, ...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), `[${tag}]`, ...a);
const errMsg = (e: unknown) => (e instanceof Error ? e.message.split('\n')[0] : String(e));

/** Resolve any market past resolve_at (Open/Closed) or retry Unresolved ones every 5 minutes. Anyone may call resolve. */
export async function resolveDue(): Promise<void> {
  const d = deployment();
  const a = arenaClient(d.arena);
  const [, nm] = await read<[bigint, bigint]>(a, 'counts');
  const t = now();
  for (let id = 1; id <= Number(nm); id++) {
    const m = await rawMarket(id);
    if (!m || t < Number(m.spec.resolve_at)) continue;
    const status = Number(m.status);
    if (status === 1 || status === 4) continue; // Resolved, Void
    const key = `resolve_try_${id}`;
    if (status !== 0 && t - Number(kv.get(key) ?? 0) < 300) continue;
    kv.set(key, String(t));
    try {
      // `resolve` returns the ResolveCheck (repr u32); the market's new status is read back from chain state.
      const { hash, result } = await write<number>(arenaClient(d.arena, stellarKeypair('orbit-deployer')), 'resolve', { market: BigInt(id) });
      const after = await rawMarket(id);
      log('resolve', `market #${id} → check ${RESOLVE_CHECK[Number(result)] ?? result}, status ${MARKET_STATUS[Number(after?.status)] ?? after?.status}`, hash);
    } catch (e) { log('resolve', `market #${id} failed:`, errMsg(e)); }
  }
}

/** Executor: execute Approved proposals of ORBIT-managed agents. */
export async function executeApproved(): Promise<void> {
  for (const t of treasuryIds()) {
    const ps = await proposals(t).catch(() => []);
    for (const p of ps.filter((x) => x.status === 'Approved')) {
      if (!deployment().agents.some((a) => a.address === p.agent)) continue;
      try {
        const r = await executeProposal(t, p.id);
        log('executor', `proposal #${p.id} → status ${r.status} ${r.reject !== 'None' ? `(${r.reject})` : ''}`, r.hash);
      } catch (e) { log('executor', `proposal #${p.id} failed:`, errMsg(e)); }
    }
  }
}

function every(ms: number, name: string, fn: () => Promise<unknown>) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await fn(); } catch (e) { log(name, 'error:', errMsg(e)); } finally { running = false; }
  };
  void tick();
  return setInterval(tick, ms);
}

export function startWorker(opts: { agentMinutes?: number } = {}) {
  const agentMinutes = opts.agentMinutes ?? Number(process.env.ORBIT_AGENT_MINUTES ?? 20);
  log('worker', `starting; agents every ${agentMinutes || 'off'} min`);
  every(5_000, 'indexer', async () => { const n = await indexOnce(); if (n) log('indexer', `${n} new events`); });
  every(15_000, 'relayer', async () => { await relayOnce(); });
  every(30_000, 'resolver', resolveDue);
  every(20_000, 'executor', executeApproved);
  every(5 * 60_000, 'scout', async () => { await scout('ETH'); await scout('BTC'); });
  if (agentMinutes > 0) {
    // Alternate the agents so each runs every 2×agentMinutes, keeping testnet traffic low.
    let i = 0;
    every(agentMinutes * 60_000, 'agents', async () => {
      const agents = deployment().agents;
      const a = agents[i++ % agents.length]!;
      const r = await runCycle(a.id);
      log('agents', `${r.agent}: ${r.decision.strategy} ${r.proposal ? `→ proposal #${r.proposal.id} (status ${r.proposal.status}, ${r.proposal.reject})` : ''}`);
    });
  }
}
