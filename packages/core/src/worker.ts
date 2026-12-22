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
import { clearMemo, proposals, rawMarket, treasuryIds } from './views.ts';
import { decideResolution, type ResolutionInput } from './resolver.ts';
import { redstoneLast } from './oracle.ts';
import { keepArena } from './keeper.ts';

const RESOLVE_CHECK = ['NotAttempted', 'Ok', 'MissingPrimary', 'StalePrimary', 'MissingSecondary', 'StaleSecondary', 'Disagree', 'OutcomeSplit'];
const MARKET_STATUS = ['Open', 'Resolved', 'Disputed', 'Unresolved', 'Void'];
const log = (tag: string, ...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), `[${tag}]`, ...a);
const errMsg = (e: unknown) => (e instanceof Error ? e.message.split('\n')[0] : String(e));

/**
 * Resolution loop (policy in resolver.ts): resolve markets that are due, retry Unresolved/Disputed
 * ones while a valid oracle window can still exist, and void (refund points) markets that can
 * provably never resolve. The arena contract re-checks every oracle reading itself.
 */
export async function resolveDue(): Promise<void> {
  const d = deployment();
  const a = arenaClient(d.arena);
  const [, nm] = await read<[bigint, bigint]>(a, 'counts'); // v1 only; Arena v2 rounds are handled by keeper.ts
  const t = now();
  const redstone = new Map<string, number | null>();
  for (let id = 1; id <= Number(nm); id++) {
    const m = await rawMarket(id);
    if (!m) continue;
    const status = MARKET_STATUS[Number(m.status)] as ResolutionInput['status'];
    if (status === 'Resolved' || status === 'Void' || t < Number(m.spec.resolve_at)) continue;
    const asset = m.spec.asset;
    if (m.spec.require_two_sources && !redstone.has(asset)) redstone.set(asset, (await redstoneLast(asset).catch(() => null))?.ts ?? null);
    const key = `resolve_try_${id}`;
    const decision = decideResolution({
      status, resolveAt: Number(m.spec.resolve_at), requireTwoSources: m.spec.require_two_sources,
      maxSkewSecs: Number(m.spec.max_skew_secs), lastAttemptAt: Number(kv.get(key) ?? 0),
    }, t, redstone.get(asset) ?? null);
    if (decision.action !== 'resolve' && decision.action !== 'void') continue;
    kv.set(key, String(t));
    const admin = arenaClient(d.arena, stellarKeypair('orbit-deployer'));
    try {
      if (decision.action === 'resolve') {
        // `resolve` returns the ResolveCheck (repr u32); the market's new status is read back from chain state.
        const { hash, result } = await write<number>(admin, 'resolve', { market: BigInt(id) });
        const after = await rawMarket(id);
        log('resolve', `market #${id} (${decision.reason}) → check ${RESOLVE_CHECK[Number(result)] ?? result}, status ${MARKET_STATUS[Number(after?.status)] ?? after?.status}`, hash);
      } else {
        const { hash } = await write(admin, 'void_', { market: BigInt(id) }); // the SDK client renames the reserved word 'void'
        kv.set(`void_reason_${id}`, decision.reason);
        log('resolve', `market #${id} voided (points refundable): ${decision.reason}`, hash);
      }
    } catch (e) { log('resolve', `market #${id} ${decision.action} failed:`, errMsg(e)); }
  }
}

/** Executor: execute Approved proposals of EXODUS-managed agents. */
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
  const agentMinutes = opts.agentMinutes ?? Number((process.env.EXODUS_AGENT_MINUTES ?? process.env.ORBIT_AGENT_MINUTES) ?? 20);
  log('worker', `starting; agents every ${agentMinutes || 'off'} min`);
  kv.set('agent_minutes', String(agentMinutes));
  every(5_000, 'indexer', async () => {
    kv.set('worker_seen_at', String(now()));
    const n = await indexOnce();
    if (n) { clearMemo(); log('indexer', `${n} new events`); }
  });
  every(15_000, 'relayer', async () => { await relayOnce(); });
  every(30_000, 'resolver', resolveDue);
  // Arena v2: open the next round of each template and settle due rounds (permissionless calls,
  // throwaway keeper account). Locally the arena admin may also void unresolvable rounds early.
  every(30_000, 'keeper', async () => {
    let admin;
    try { admin = stellarKeypair('orbit-deployer'); } catch { admin = undefined; }
    const r = await keepArena({ admin, log: (m) => log('keeper', m) });
    if (r.errors.length) log('keeper', 'errors:', r.errors.join(' | '));
  });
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
