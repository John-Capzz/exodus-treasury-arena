/**
 * Server-side API facade used by the Next.js route handlers. Server-only (SQLite, keys).
 * All responses are JSON-safe (bigints → strings via toJson at the route layer).
 */
import { StrKey } from '@stellar/stellar-sdk';
import { BASE_SEPOLIA, CCTP, DOMAINS, ORACLES, STELLAR, USDC } from './config.ts';
import { arenaClient, arenaV2Client, latestLedger, read, treasuryClient } from './chain.ts';
import { kv } from './db.ts';
import { deployment } from './deployment.ts';
import { events, indexOnce } from './indexer.ts';
import { recentSignals } from './agents.ts';
import { discoverBurns, relayerStatus } from './relayer.ts';
import { basePublic } from './cctp/evm.ts';
import { isHosted } from './hosted.ts';
import {
  allTransfers, auditEvents, clearMemo, memo, forecasters, markets, missions, playArena, proposals, rawMarket, marketView, reputation, treasuryIds, treasuryView,
} from './views.ts';
import type { AgentView, AuditEvent, ForecasterView, MarketView, OverviewView, ProposalView } from './view-types.ts';

export class HttpError extends Error {
  constructor(public status: number, message: string, public extra: Record<string, unknown> = {}) { super(message); }
}

export function publicConfig() {
  const d = deployment();
  return {
    // hosted = public keyless demo: every write is signed by the visitor's wallet; server-key actions are local-only.
    mode: isHosted() ? 'hosted' as const : 'local' as const,
    network: 'testnet', rpcUrl: STELLAR.rpcUrl, passphrase: STELLAR.passphrase,
    arena: d.arena, arenaAdmin: d.arenaAdmin,
    // Arena v2 (recurring rounds): where players register and predict now. Markets ≥ 101 live here.
    arenaV2: d.arenaV2 ? { id: d.arenaV2.id, firstMarket: 101, firstMission: 11, templates: d.arenaV2.templates } : null, treasuryWasmHash: d.wasmHashes.treasury, usdcSac: USDC.sac,
    treasuries: [...d.treasuries, ...treasuryIds().filter((id) => !d.treasuries.some((t) => t.id === id)).map((id) => ({ id, name: kv.get(`treasury_name_${id}`) ?? 'Custom treasury', owner: kv.get(`treasury_owner_${id}`) ?? '' }))],
    agents: d.agents.map(({ id, name, address, style }) => ({ id, name, address, style })),
    baseRecipient: d.baseRecipient,
    cctp: { tokenMessengerMinter: CCTP.tokenMessengerMinter, messageTransmitter: CCTP.messageTransmitter, stellarDomain: 27, domains: DOMAINS, base: { chainId: BASE_SEPOLIA.chainId, usdc: BASE_SEPOLIA.usdc, messageTransmitterV2: BASE_SEPOLIA.messageTransmitterV2 } },
    oracles: { reflector: ORACLES.reflectorPulse, redstone: ORACLES.redstone },
    explorer: { stellarTx: 'https://stellar.expert/explorer/testnet/tx/', stellarContract: 'https://stellar.expert/explorer/testnet/contract/', stellarAccount: 'https://stellar.expert/explorer/testnet/account/', baseTx: 'https://sepolia.basescan.org/tx/', baseAddress: 'https://sepolia.basescan.org/address/' },
  };
}

/**
 * Accept a treasury id: the demo treasury, an already-registered one, or a new EXODUS treasury
 * (any user can deploy one from the UI). New ones are verified on-chain before being indexed.
 */
export async function ensureTreasury(id: string | null | undefined): Promise<string> {
  const d = deployment();
  const tid = id || d.treasuries[0]!.id;
  if (!StrKey.isValidContract(tid)) throw new HttpError(400, 'treasury must be a Stellar contract id (C…)');
  if (treasuryIds().includes(tid)) return tid;
  const cfg = await read<{ owner: string; usdc: string; cctp_tmm: string; name: string }>(treasuryClient(tid), 'config').catch(() => null);
  if (!cfg || cfg.usdc !== USDC.sac || cfg.cctp_tmm !== CCTP.tokenMessengerMinter) throw new HttpError(404, 'not an EXODUS treasury on Stellar testnet (config check failed)');
  const extra = (kv.get('extra_treasuries') ?? '').split(',').filter(Boolean);
  if (extra.length >= 20) throw new HttpError(429, 'too many registered treasuries on this instance');
  kv.set('extra_treasuries', [...extra, tid].join(','));
  kv.set(`treasury_name_${tid}`, cfg.name);
  kv.set(`treasury_owner_${tid}`, cfg.owner);
  return tid;
}

async function allProposals(): Promise<ProposalView[]> {
  return (await Promise.all(treasuryIds().map((t) => proposals(t).catch(() => [] as ProposalView[])))).flat();
}

async function marketInputs(ms: MarketView[]) {
  const info = new Map(ms.map((m) => [m.id, { open: m.open, close: m.close, yesPoints: m.stats.yesPoints, noPoints: m.stats.noPoints, outcome: m.outcome, missionId: m.missionId, status: m.status }]));
  const mis = await missions([], ms);
  // The mission-completion bonus applies to fixed (v1) missions; v2 missions are open-ended series of rounds.
  return { info, missionMarkets: new Map(mis.filter((m) => m.arena === 'v1').map((m) => [m.id, m.marketIds])) };
}

function ownerActivity() {
  const owners = new Set<string>();
  const actions = new Map<string, { at: number; tx: string; kind: string }[]>();
  for (const t of treasuryIds()) {
    const owner = deployment().treasuries.find((x) => x.id === t)?.owner ?? kv.get(`treasury_owner_${t}`);
    if (!owner) continue;
    owners.add(owner);
    const list = actions.get(owner) ?? [];
    for (const e of events({ contract: t })) {
      if (e.name === 'paused' || (e.name === 'proposal_status' && Number(e.data.reject) === 13)) list.push({ at: e.closed_at, tx: e.tx_hash, kind: 'reject' });
      if (e.name === 'proposal_created' && Number(e.data.status) === 0) list.push({ at: e.closed_at, tx: e.tx_hash, kind: 'policy' });
    }
    actions.set(owner, list);
  }
  return { owners, actions };
}

export async function agentsView(): Promise<AgentView[]> {
  const [ps, ms] = await Promise.all([allProposals(), markets(undefined).catch(() => [] as MarketView[])]);
  return reputation(ps, new Map(ms.map((m) => [m.id, m.status === 'Resolved' ? m.outcome : null])));
}

export async function leaderboard(): Promise<{ forecasters: ForecasterView[]; agents: AgentView[] }> {
  const [ps, ms] = await Promise.all([allProposals(), markets(undefined)]);
  const { info, missionMarkets } = await marketInputs(ms);
  const { owners, actions } = ownerActivity();
  const fs = forecasters(info, missionMarkets, owners, actions);
  await Promise.all(fs.map(async (f) => { f.points = await pointsOf(f.address); }));
  return { forecasters: fs, agents: reputation(ps, new Map(ms.map((m) => [m.id, m.status === 'Resolved' ? m.outcome : null]))) };
}

export async function me(address: string): Promise<ForecasterView | null> {
  if (!StrKey.isValidEd25519PublicKey(address)) throw new HttpError(400, 'address must be a Stellar account (G…)');
  const [b, registered] = await Promise.all([leaderboard(), isRegistered(address)]);
  const f = b.forecasters.find((x) => x.address === address);
  if (f) return { ...f, registered };
  const points = await pointsOf(address);
  return registered || points > 0 ? { address, xp: 0, rank: 'Recruit', points, resolved: 0, correct: 0, accuracy: null, streak: 0, achievements: [], registered } : null;
}

/** Spendable virtual points in the arena where play happens now (v2 once deployed). */
async function pointsOf(player: string): Promise<number> {
  const d = deployment();
  const c = d.arenaV2 ? arenaV2Client(playArena()) : arenaClient(d.arena);
  return Number(await read<bigint>(c, 'points', { player }).catch(() => 0n));
}

async function isRegistered(player: string): Promise<boolean> {
  const d = deployment();
  if (!d.arenaV2) return (await pointsOf(player)) > 0;
  return read<boolean>(arenaV2Client(d.arenaV2.id), 'is_registered', { player }).catch(() => false);
}

export async function marketDetail(id: number, player?: string): Promise<{ market: MarketView; trail: AuditEvent[] }> {
  const m = await rawMarket(id);
  if (!m) throw new HttpError(404, `market ${id} not found`);
  const market = await marketView(m, player);
  return { market, trail: auditEvents().filter((e) => e.marketId === id) };
}

export async function proposalDetail(treasury: string, id: number): Promise<{ proposal: ProposalView; trail: AuditEvent[] }> {
  const p = (await proposals(treasury)).find((x) => x.id === id);
  if (!p) throw new HttpError(404, `proposal ${id} not found`);
  return { proposal: p, trail: auditEvents(treasury).filter((e) => e.proposalId === id) };
}

/** Several UI panels poll the overview; share one computation per treasury for a few seconds. */
export function overview(treasury: string): Promise<OverviewView> {
  return memo(`overview:${treasury}`, 3000, () => loadOverview(treasury));
}

async function loadOverview(treasury: string): Promise<OverviewView> {
  const d = deployment();
  const [ledger, baseOk, tv, ps, ms, relayer] = await Promise.all([
    latestLedger().catch(() => 0),
    basePublic().getBlockNumber().then(() => true, () => false),
    treasuryView(treasury).catch(() => null),
    proposals(treasury).catch(() => [] as ProposalView[]),
    markets(undefined).catch(() => [] as MarketView[]),
    relayerStatus(),
  ]);
  const ags = reputation(await allProposals(), new Map(ms.map((m) => [m.id, m.status === 'Resolved' ? m.outcome : null])));
  const transfers = allTransfers(treasury);
  const alerts: OverviewView['alerts'] = [];
  if (tv?.paused) alerts.push({ level: 'danger', text: 'Treasury is PAUSED: the Guardian rejects every new proposal until you unpause.' });
  const pending = ps.filter((p) => p.status === 'AwaitingApproval');
  const waitingGas = allTransfers().filter((t) => t.state === 'AwaitingGas');
  const hosted = isHosted();
  if (!hosted && (waitingGas.length || !relayer.canMint)) alerts.push({ level: 'warn', text: `CCTP relayer ${relayer.address || '(not configured)'} has no Base Sepolia ETH for gas: attested transfers wait in AwaitingGas until it is funded from a free faucet.` });
  const stuck = transfers.filter((t) => t.state === 'Failed');
  if (stuck.length) alerts.push({ level: 'danger', text: `${stuck.length} cross-chain transfer(s) failed; see the Cross-chain centre.` });
  if (!ledger) alerts.push({ level: 'danger', text: 'Stellar testnet RPC is unreachable.' });
  const nowS = Math.floor(Date.now() / 1000);
  const workerSeenAt = Number(kv.get('worker_seen_at') ?? 0) || null;
  if (hosted) {
    const toRelay = allTransfers().filter((t) => t.state === 'Attested' || t.state === 'AwaitingGas');
    if (toRelay.length) alerts.push({ level: 'info', text: `${toRelay.length} CCTP transfer(s) are attested by Circle and wait for a Base Sepolia mint. This public demo holds no keys and never submits mints; the operator's local relayer (or anyone, via receiveMessage) completes them.` });
  } else if (!workerSeenAt || nowS - workerSeenAt > 60) alerts.push({ level: 'danger', text: 'Background worker is not running: no indexing, CCTP relaying, market resolution or execution. Start EXODUS with `npm run dev` (or `npm run demo`).' });
  const overdue = ms.filter((m) => (m.status === 'Open' || m.status === 'Closed') && nowS > m.resolveAt + (m.arena === 'v2' ? 900 : 120));
  if (overdue.length) alerts.push({ level: 'warn', text: `${overdue.length} market(s) are past their resolve time and not yet resolved (#${overdue.map((m) => m.id).join(', #')}). Two-source markets must resolve within their RedStone skew window.` });
  const agentMinutes = Number(kv.get('agent_minutes') ?? 0);
  return {
    network: { stellar: 'testnet', rpcOk: ledger > 0, latestLedger: ledger, baseSepoliaOk: baseOk },
    contracts: { arena: d.arena, treasuryWasmHash: d.wasmHashes.treasury, arenaUrl: STELLAR.explorerContract(d.arena) },
    treasury: tv, pending, recentProposals: ps.slice(0, 10), transfers: transfers.slice(0, 10),
    markets: ms.slice(0, 8), missions: await missions(ps, ms).catch(() => []), agents: ags, signals: recentSignals(12), alerts, relayer,
    system: { mode: hosted ? 'hosted' : 'local', lastIndexAt: Number(kv.get('last_index_at') ?? 0) || null, agentLoop: hosted ? 'paused' : agentMinutes > 0 ? 'active' : 'paused', agentMinutes: hosted ? 0 : agentMinutes, workerSeenAt },
  };
}

export async function sync(): Promise<{ indexed: number }> {
  const indexed = await indexOnce();
  await discoverBurns().catch(() => 0); // e.g. a CCTP burn the owner just executed from their wallet
  clearMemo();
  return { indexed };
}

export { allProposals, auditEvents, allTransfers, markets, missions, proposals, treasuryView, recentSignals };
