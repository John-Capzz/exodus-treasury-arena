/**
 * Arena keeper: keeps Arena v2 populated and settled using ONLY permissionless contract calls.
 *
 *  - open_round(template): the contract reads the opening reference from Reflector itself and allows
 *    one live round per template, so a keeper (or several racing ones, or a visitor's wallet) can
 *    never choose a threshold or create duplicates.
 *  - resolve(market): the contract reads the oracles itself and refuses stale or disagreeing data.
 *  - void(market) after the 24 h grace: refunds stakes of a round that can never resolve.
 *
 * The signer is a throwaway TESTNET account generated in memory and funded by Friendbot. It has no
 * authority anywhere (it is not an admin, owner or agent) and only pays network fees, so the public
 * hosted app needs no developer key. Its secret is never stored, logged or returned.
 */
import { Keypair, rpc } from '@stellar/stellar-sdk';
import { arenaV2Client, read, write } from './chain.ts';
import { STELLAR } from './config.ts';
import { kv, now } from './db.ts';
import { deployment } from './deployment.ts';
import { redstoneLast } from './oracle.ts';
import { decideResolution, type ResolutionInput } from './resolver.ts';
import { clearMemo, rawMarket, V2_FIRST_MARKET } from './views.ts';

const STATUS = ['Open', 'Resolved', 'Disputed', 'Unresolved', 'Void'] as const;
const CHECK = ['NotAttempted', 'Ok', 'MissingPrimary', 'StalePrimary', 'MissingSecondary', 'StaleSecondary', 'Disagree', 'OutcomeSplit'];
export const VOID_GRACE_SECS = 86_400;

export type KeeperReport = { opened: { template: number; market: number; hash: string }[]; resolved: { market: number; check: string; hash: string }[]; voided: { market: number; hash: string; reason: string }[]; errors: string[] };

const errMsg = (e: unknown) => (e instanceof Error ? e.message.split('\n')[0]! : String(e)).slice(0, 200);

let keeper: Keypair | null = null;
let funded = false;

/** Public address of this process's keeper account (for evidence; never the secret). */
export function keeperAddress(): string | null {
  return keeper?.publicKey() ?? null;
}

async function keeperAccount(): Promise<Keypair> {
  if (!keeper) keeper = Keypair.random();
  if (funded) return keeper;
  const server = new rpc.Server(STELLAR.rpcUrl);
  const exists = await server.getAccount(keeper.publicKey()).then(() => true, () => false);
  if (!exists) {
    const r = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(keeper.publicKey())}`);
    if (!r.ok) throw new Error(`Friendbot funding failed (${r.status})`);
  }
  funded = true;
  return keeper;
}

export type KeeperOptions = {
  /** Local operator only: the arena admin may void Disputed/Unresolved rounds before the grace ends. */
  admin?: Keypair;
  signer?: Keypair;
  log?: (msg: string) => void;
};

/** One keeper pass. Idempotent and safe to run from several processes at once. Never throws. */
export async function keepArena(opts: KeeperOptions = {}): Promise<KeeperReport> {
  const rep: KeeperReport = { opened: [], resolved: [], voided: [], errors: [] };
  const d = deployment().arenaV2;
  if (!d) return rep;
  const log = opts.log ?? (() => {});
  let signer: Keypair;
  try {
    signer = opts.signer ?? (await keeperAccount());
  } catch (e) {
    rep.errors.push(errMsg(e));
    return rep;
  }
  const c = arenaV2Client(d.id, signer);
  const t = now();

  // 1. Open the next round of every active template whose previous round has closed.
  for (const tpl of d.templates) {
    try {
      const info = await read<{ active: boolean } | undefined>(c, 'template', { id: tpl.id });
      if (!info?.active) continue;
      const live = await read<bigint | undefined>(c, 'live_round', { template_id: tpl.id });
      if (live !== undefined && live !== null) {
        const m = await rawMarket(Number(live));
        if (m && Number(m.spec.close) > t) continue; // still live: nothing to do
      }
      const { hash, result } = await write<bigint>(c, 'open_round', { caller: signer.publicKey(), template_id: tpl.id });
      rep.opened.push({ template: tpl.id, market: Number(result), hash });
      log(`opened round #${result} of ${tpl.label}  ${hash}`);
    } catch (e) {
      const m = errMsg(e);
      // RoundLive (#15) = another keeper or a visitor opened it first; MissionClosed (#16) = window over.
      if (!/#15\b|"code":15|RoundLive|#16\b|"code":16/.test(m)) rep.errors.push(`open ${tpl.label}: ${m}`);
    }
  }

  // 2. Resolve due rounds; void after the grace (or earlier with the admin key, locally).
  const [, count] = await read<[bigint, bigint, number]>(c, 'counts').catch(() => [0n, 0n, 0] as [bigint, bigint, number]);
  const last = V2_FIRST_MARKET + Number(count) - 1;
  let scanFrom = Math.max(V2_FIRST_MARKET, Number(kv.get('keeper_scan_from') ?? V2_FIRST_MARKET));
  let allFinalSoFar = true;
  const redstone = new Map<string, number | null>();
  for (let id = scanFrom; id <= last; id++) {
    try {
      const m = await rawMarket(id);
      if (!m) continue;
      const status = STATUS[Number(m.status)] as ResolutionInput['status'];
      if (status === 'Resolved' || status === 'Void') {
        if (allFinalSoFar) scanFrom = id + 1;
        continue;
      }
      allFinalSoFar = false;
      const resolveAt = Number(m.spec.resolve_at);
      if (t < resolveAt) continue;
      const asset = m.spec.asset;
      if (m.spec.require_two_sources && !redstone.has(asset)) redstone.set(asset, (await redstoneLast(asset).catch(() => null))?.ts ?? null);
      const key = `resolve_try_${id}`;
      const decision = decideResolution({ status, resolveAt, requireTwoSources: m.spec.require_two_sources, maxSkewSecs: Number(m.spec.max_skew_secs), lastAttemptAt: Number(kv.get(key) ?? 0) }, t, redstone.get(asset) ?? null);
      const graceOver = t > resolveAt + VOID_GRACE_SECS;
      if (decision.action === 'resolve' && !graceOver) {
        kv.set(key, String(t));
        const { hash, result } = await write<number>(c, 'resolve', { market: BigInt(id) });
        rep.resolved.push({ market: id, check: CHECK[Number(result)] ?? String(result), hash });
        log(`resolve #${id} → ${CHECK[Number(result)]}  ${hash}`);
      } else if (graceOver || (decision.action === 'void' && opts.admin)) {
        kv.set(key, String(t));
        const voider = graceOver ? c : arenaV2Client(d.id, opts.admin);
        const reason = graceOver ? 'not settled 24 h after its observation time (permissionless void; stakes refundable)' : decision.reason;
        const { hash } = await write(voider, 'void_', { market: BigInt(id) }); // the SDK renames the reserved word 'void'
        kv.set(`void_reason_${id}`, reason);
        rep.voided.push({ market: id, hash, reason });
        log(`void #${id}: ${reason}  ${hash}`);
      }
    } catch (e) {
      rep.errors.push(`market #${id}: ${errMsg(e)}`);
    }
  }
  kv.set('keeper_scan_from', String(scanFrom));
  kv.set('keeper_run_at', String(t));
  if (rep.opened.length || rep.resolved.length || rep.voided.length) clearMemo();
  return rep;
}

const KEEPER_SECS = 45;
let inflight: Promise<KeeperReport | null> | null = null;

/** Throttled keeper pass for request-driven (worker-less) instances. */
export function keeperTick(): Promise<KeeperReport | null> {
  if (inflight) return inflight;
  if (now() - Number(kv.get('keeper_tick_at') ?? 0) < KEEPER_SECS) return Promise.resolve(null);
  kv.set('keeper_tick_at', String(now()));
  inflight = keepArena({ log: (m) => console.log('[keeper]', m) })
    .catch((e) => { console.error('[keeper]', errMsg(e)); return null; })
    .finally(() => { inflight = null; });
  return inflight;
}
