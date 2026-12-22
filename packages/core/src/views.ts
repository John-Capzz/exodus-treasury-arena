/**
 * Builds API views from contract state (authoritative) + indexed events + the
 * local evidence store. Nothing here invents data: missing evidence stays missing.
 */
import { createHash } from 'node:crypto';
import { StrKey } from '@stellar/stellar-sdk';
import { BASE_SEPOLIA, DOMAINS, ORACLES, STELLAR } from './config.ts';
import { arenaClient, arenaV2Client, read, treasuryClient } from './chain.ts';
import { getDb, kv } from './db.ts';
import { deployment } from './deployment.ts';
import { events, type StoredEvent } from './indexer.ts';
import { liveReadings } from './oracle.ts';
import { MISSION_CATALOG } from './missions.ts';
import { parseCctpMessage } from './cctp/message.ts';
import { reputation, forecasters } from './scoring.ts';
import type {
  AuditEvent, MarketPhase, MarketView, MissionView, PolicyView, ProposalView, RecipientView, StrategyExplanation,
  TransferView, TreasuryView, TxRef,
} from './view-types.ts';

const STATUS = ['Rejected', 'AwaitingApproval', 'Approved', 'Executed', 'Cancelled', 'Expired'] as const;
const REJECT = ['None', 'Paused', 'SourceChain', 'Asset', 'Amount', 'CapPerTx', 'CapDaily', 'Destination', 'Recipient', 'Fee', 'Balance', 'Interval', 'Expired', 'Owner'] as const;
const MSTATUS = ['Open', 'Resolved', 'Disputed', 'Unresolved', 'Void'] as const;
const CHECK = ['NotAttempted', 'Ok', 'MissingPrimary', 'StalePrimary', 'MissingSecondary', 'StaleSecondary', 'Disagree', 'OutcomeSplit'] as const;
const KIND = ['MarketForecast', 'TreasuryStrategy', 'CrossChainExecution', 'AgentReliability', 'RiskManagement'] as const;

export const REJECT_TEXT: Record<string, string> = {
  None: 'Passed every policy rule.',
  Paused: 'The treasury is paused by its owner. No agent action can proceed.',
  SourceChain: 'Source chain is not Stellar; this treasury only spends from Stellar.',
  Asset: 'Asset is not on the owner\'s allowed-asset list.',
  Amount: 'Amount is zero or below one CCTP unit (10 stroops).',
  CapPerTx: 'Amount exceeds the owner\'s maximum per transfer.',
  CapDaily: 'Amount would exceed the owner\'s daily spending limit.',
  Destination: 'Destination chain is not approved by the owner.',
  Recipient: 'Recipient is not on the owner\'s allowlist for that chain.',
  Fee: 'Requested CCTP fee is above the owner\'s maximum fee.',
  Balance: 'Treasury balance is insufficient.',
  Interval: 'Too soon after the previous execution (minimum interval).',
  Expired: 'The proposal expired before it could be executed.',
  Owner: 'The treasury owner rejected this proposal.',
};

const n = (v: unknown) => Number(v as bigint | number);
const s = (v: unknown) => (v as bigint | number | string).toString();
export const stellarTx = (hash: string, label?: string): TxRef => ({ chain: 'stellar', hash, url: STELLAR.explorerTx(hash), label });
export const baseTx = (hash: string, label?: string): TxRef => ({ chain: 'base-sepolia', hash, url: BASE_SEPOLIA.explorerTx(hash), label });

export function treasuryIds(): string[] {
  const d = deployment();
  const extra = (kv.get('extra_treasuries') ?? '').split(',').filter(Boolean);
  return [...new Set([...d.treasuries.map((t) => t.id), ...extra])];
}

export function agentName(addr: string): string {
  return deployment().agents.find((a) => a.address === addr)?.name ?? `${addr.slice(0, 4)}…${addr.slice(-4)}`;
}

function recipientView(r: { tag: string; values: unknown[] }, allowed: boolean, owner: string): RecipientView {
  if (r.tag === 'Stellar') {
    const address = String(r.values[0]);
    return { kind: 'stellar', address, allowed, label: address === owner ? 'Owner reserve (Stellar)' : 'Stellar recipient' };
  }
  const domain = n(r.values[0]);
  const bytes = Buffer.from(r.values[1] as Uint8Array);
  const address = '0x' + bytes.subarray(12).toString('hex');
  return { kind: 'remote', domain, chain: DOMAINS[domain]?.name ?? `domain ${domain}`, address, bytes32: '0x' + bytes.toString('hex'), allowed, label: `${DOMAINS[domain]?.name ?? 'Remote'} operations wallet` };
}

export function displayRecipient(r: { tag: string; values: unknown[] }): string {
  if (r.tag === 'Stellar') return String(r.values[0]);
  return '0x' + Buffer.from(r.values[1] as Uint8Array).subarray(12).toString('hex');
}

export async function treasuryView(id: string): Promise<TreasuryView> {
  const c = treasuryClient(id);
  const [cfg, pol, ver, paused, spent, bal, agents, rcpts] = await Promise.all([
    read<{ owner: string; usdc: string; cctp_tmm: string; name: string }>(c, 'config'),
    read<Record<string, unknown>>(c, 'policy'),
    read<number>(c, 'policy_version'),
    read<boolean>(c, 'paused'),
    read<bigint>(c, 'spent_today'),
    read<bigint>(c, 'balance'),
    read<[string, boolean][]>(c, 'agents'),
    read<[{ tag: string; values: unknown[] }, boolean][]>(c, 'recipients'),
  ]);
  const policy: PolicyView = {
    maxPerTx: s(pol.max_per_tx), dailyLimit: s(pol.daily_limit), approvalThreshold: s(pol.approval_threshold),
    allowedAssets: (pol.allowed_assets as string[]).map(String), allowedDomains: (pol.allowed_domains as number[]).map(Number),
    minIntervalSecs: n(pol.min_interval_secs), maxFee: s(pol.max_fee), proposalTtlSecs: n(pol.proposal_ttl_secs), version: n(ver),
  };
  return {
    id, name: cfg.name, owner: cfg.owner, usdc: cfg.usdc, balance: s(bal), spentToday: s(spent), paused, policy,
    agents: agents.map(([address, active]) => ({ address, active })),
    recipients: rcpts.map(([r, ok]) => recipientView(r, ok, cfg.owner)),
    explorerUrl: STELLAR.explorerContract(id),
  };
}

export function explanationFor(reasonHash: string): StrategyExplanation | undefined {
  const r = getDb().prepare('SELECT json FROM explanations WHERE reason_hash = ?').get(reasonHash) as { json: string } | undefined;
  return r ? (JSON.parse(r.json) as StrategyExplanation) : undefined;
}

export function sha256Hex(text: string) {
  return createHash('sha256').update(text).digest('hex');
}

/** Events of one treasury, grouped by proposal id. */
function proposalTxs(treasury: string, id: number, evs: StoredEvent[]): TxRef[] {
  const out: TxRef[] = [];
  for (const e of evs) {
    if (e.contract !== treasury) continue;
    const pid = e.name === 'proposal_created' || e.name === 'proposal_status' || e.name === 'executed' ? n(e.topics[1]) : -1;
    if (pid !== id) continue;
    const label = e.name === 'proposal_created' ? 'Proposed' : e.name === 'executed' ? 'Executed' : `Status → ${STATUS[n(e.data.status)] ?? e.data.status}`;
    if (!out.some((t) => t.hash === e.tx_hash && t.label === label)) out.push(stellarTx(e.tx_hash, label));
  }
  return out;
}

export function transferRow(treasury: string, proposalId: number): TransferView | undefined {
  const r = getDb().prepare('SELECT * FROM transfers WHERE treasury = ? AND proposal_id = ?').get(treasury, proposalId) as TransferRow | undefined;
  return r ? transferView(r) : undefined;
}

export type TransferRow = {
  id: string; treasury: string; proposal_id: number; dest_domain: number; amount: string; burned: string; recipient: string; state: string;
  nonce: string | null; message: string | null; attestation: string | null; attestation_status: string | null; dest_tx: string | null;
  verified: number; error: string | null; updated_at: number; history: string;
};

function safeFee(message: string): string | undefined {
  try { return parseCctpMessage(message).feeExecuted.toString(); } catch { return undefined; }
}

export function transferView(r: TransferRow): TransferView {
  return {
    id: r.id, proposalId: r.proposal_id, treasuryId: r.treasury, sourceChain: 'Stellar Testnet',
    destChain: DOMAINS[r.dest_domain]?.name ?? `domain ${r.dest_domain}`, destDomain: r.dest_domain, asset: 'USDC',
    amount: r.amount, burned: r.burned, recipient: r.recipient, state: r.state as TransferView['state'],
    nonce: r.nonce ?? undefined, attestationStatus: r.attestation_status ?? undefined,
    sourceTx: stellarTx(r.id, 'CCTP burn'), destTx: r.dest_tx ? baseTx(r.dest_tx, 'CCTP mint') : undefined,
    verified: r.verified === 1, error: r.error ?? undefined, updatedAt: r.updated_at, history: JSON.parse(r.history),
    feeExecuted: r.message ? safeFee(r.message) : undefined,
  };
}

export function allTransfers(treasury?: string): TransferView[] {
  const rows = getDb().prepare(`SELECT * FROM transfers ${treasury ? 'WHERE treasury = ?' : ''} ORDER BY updated_at DESC`).all(...(treasury ? [treasury] : [])) as TransferRow[];
  return rows.map(transferView);
}

type RawProposal = {
  id: bigint; agent: string; input: { source_domain: number; dest_domain: number; asset: string; amount: bigint; recipient: { tag: string; values: unknown[] }; max_fee: bigint; mission_id: bigint; signal_ref: bigint; reason_hash: Uint8Array };
  policy_version: number; created_at: bigint; expires_at: bigint; approved_at: bigint; executed_at: bigint; status: number; reject: number; needs_owner: boolean;
};

const proposalCache = new Map<string, RawProposal>();

export async function rawProposal(treasury: string, id: number): Promise<RawProposal | undefined> {
  const key = `${treasury}:${id}`;
  const hit = proposalCache.get(key);
  if (hit) return hit;
  const p = await read<RawProposal | undefined>(treasuryClient(treasury), 'proposal', { id: BigInt(id) });
  // Terminal states never change: cache them.
  if (p && [0, 3, 4, 5].includes(n(p.status))) proposalCache.set(key, p);
  return p;
}

export function proposalFromRaw(treasury: string, p: RawProposal, evs: StoredEvent[]): ProposalView {
  const reasonHash = Buffer.from(p.input.reason_hash).toString('hex');
  const explanation = explanationFor(reasonHash);
  const onChainStatus = STATUS[n(p.status)] ?? 'Rejected';
  // A pending/approved proposal past expires_at can never move funds: the contract marks it Expired on
  // the next approve/execute. Show it as Expired now; the stored on-chain status is kept alongside.
  const lapsed = (onChainStatus === 'AwaitingApproval' || onChainStatus === 'Approved') && n(p.expires_at) > 0 && Math.floor(Date.now() / 1000) > n(p.expires_at);
  const status = lapsed ? 'Expired' : onChainStatus;
  const reject = lapsed ? 'Expired' : (REJECT[n(p.reject)] ?? 'None');
  const id = n(p.id);
  return {
    id, treasuryId: treasury, agent: p.agent, agentName: agentName(p.agent),
    kind: p.input.recipient.tag === 'Stellar' ? 'LocalTransfer' : 'CctpBurn',
    amount: s(p.input.amount), destDomain: n(p.input.dest_domain), destChain: DOMAINS[n(p.input.dest_domain)]?.name ?? `domain ${p.input.dest_domain}`,
    recipient: displayRecipient(p.input.recipient), missionId: n(p.input.mission_id), marketId: n(p.input.signal_ref), reasonHash,
    status, onChainStatus, lapsed, reject, rejectText: REJECT_TEXT[reject] ?? reject, needsOwner: p.needs_owner, policyVersion: n(p.policy_version),
    createdAt: n(p.created_at), expiresAt: n(p.expires_at), executedAt: n(p.executed_at),
    explanation, explanationVerified: !!explanation && sha256Hex(canonicalJson(explanation)) === reasonHash,
    transfer: transferRow(treasury, id), txs: proposalTxs(treasury, id, evs),
  };
}

/** Short-lived in-process memo: several API views need the same chain reads within one poll cycle. */
const memoStore = new Map<string, { at: number; v: Promise<unknown> }>();
export function memo<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = memoStore.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.v as Promise<T>;
  const v = fn();
  memoStore.set(key, { at: Date.now(), v });
  v.catch(() => memoStore.delete(key));
  return v;
}
export const clearMemo = () => memoStore.clear();

export function proposals(treasury: string): Promise<ProposalView[]> {
  return memo(`proposals:${treasury}`, 4000, () => loadProposals(treasury));
}

async function loadProposals(treasury: string): Promise<ProposalView[]> {
  const next = n(await read<bigint>(treasuryClient(treasury), 'next_id'));
  const evs = events({ contract: treasury });
  const ids = Array.from({ length: next - 1 }, (_, i) => next - 1 - i);
  const raws = await Promise.all(ids.map((id) => rawProposal(treasury, id)));
  return raws.filter((p): p is RawProposal => !!p).map((p) => proposalFromRaw(treasury, p, evs));
}

/** Stable JSON (sorted keys) so the on-chain reason_hash is reproducible. */
export function canonicalJson(v: unknown): string {
  const sort = (x: unknown): unknown =>
    Array.isArray(x) ? x.map(sort) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, sort((x as Record<string, unknown>)[k])])) : x;
  return JSON.stringify(sort(v));
}

// ------------------------------------------------------------------ arena

/** Arena v2 numbering starts above v1's: markets ≥ 101, missions ≥ 11. Ids alone select the contract. */
export const V2_FIRST_MARKET = 101;
export const V2_FIRST_MISSION = 11;
export function arenaForMarket(id: number): { version: 'v1' | 'v2'; id: string } {
  const d = deployment();
  return d.arenaV2 && id >= V2_FIRST_MARKET ? { version: 'v2', id: d.arenaV2.id } : { version: 'v1', id: d.arena };
}
export function arenaContracts(): string[] {
  const d = deployment();
  return d.arenaV2 ? [d.arena, d.arenaV2.id] : [d.arena];
}
/** The arena where new players register and play (v2 when deployed). */
export function playArena(): string {
  const d = deployment();
  return d.arenaV2?.id ?? d.arena;
}
const clientFor = (id: number) => {
  const a = arenaForMarket(id);
  return a.version === 'v2' ? arenaV2Client(a.id) : arenaClient(a.id);
};

export type RawMarket = {
  id: bigint; template_id?: number;
  opening?: { reflector_price: bigint; reflector_ts: bigint; redstone_price: bigint; redstone_ts: bigint; opened_by: string };
  spec: { mission_id: bigint; question: string; asset: string; strike: bigint; comparator: number; open: bigint; close: bigint; resolve_at: bigint; max_staleness_secs: bigint; max_skew_secs: bigint; tolerance_bps: number; require_two_sources: boolean; reward_points: number };
  status: number; outcome?: boolean | null; yes_points: bigint; no_points: bigint; yes_count: number; no_count: number;
  snapshot: { reflector_price: bigint; reflector_ts: bigint; redstone_price: bigint; redstone_ts: bigint; deviation_bps: number; sources: number }; last_check: number;
};

const settledMarkets = new Map<number, RawMarket>();
export async function rawMarket(id: number): Promise<RawMarket | undefined> {
  const hit = settledMarkets.get(id);
  if (hit) return hit;
  const m = await read<RawMarket | undefined>(clientFor(id), 'market', { id: BigInt(id) });
  // Resolved and Void are final: cache them (v1's history never changes again).
  if (m && (n(m.status) === 1 || n(m.status) === 4)) settledMarkets.set(id, m);
  return m;
}

export function marketPhase(status: MarketView['status'], now: number, open: number, close: number, resolveAt: number): MarketPhase {
  switch (status) {
    case 'Resolved': return 'Resolved';
    case 'Disputed': return 'Disputed';
    case 'Void': return 'Cancelled';
    case 'Unresolved': return 'Awaiting resolution';
    default:
      if (now < open) return 'Opening soon';
      if (now < close) return 'Live';
      return now < resolveAt ? 'Closed' : 'Awaiting resolution';
  }
}

function templateMeta(id: number | undefined) {
  if (id === undefined) return undefined;
  const t = deployment().arenaV2?.templates.find((x) => x.id === id);
  return t ? { id, label: t.label, length: t.length, durationSecs: t.durationSecs } : { id, label: `Template ${id}`, length: 'medium' as const, durationSecs: 0 };
}

const liveCache = new Map<string, { at: number; v: Awaited<ReturnType<typeof liveReadings>> }>();
export async function cachedReadings(asset: string) {
  const hit = liveCache.get(asset);
  if (hit && Date.now() - hit.at < 30_000) return hit.v;
  const v = await liveReadings(asset).catch(() => []);
  liveCache.set(asset, { at: Date.now(), v });
  return v;
}

export async function marketView(m: RawMarket, player?: string, withLive = true): Promise<MarketView> {
  const now = Math.floor(Date.now() / 1000);
  const yesP = n(m.yes_points), noP = n(m.no_points), yc = n(m.yes_count), nc = n(m.no_count);
  const totalP = yesP + noP, parts = yc + nc;
  const pointsYesPct = totalP ? Math.round((yesP / totalP) * 1000) / 10 : 0;
  const participantsYesPct = parts ? Math.round((yc / parts) * 1000) / 10 : 0;
  const confidence = totalP ? Math.round(Math.abs(pointsYesPct - 50) * 2) : 0;
  let status = MSTATUS[n(m.status)] as MarketView['status'];
  if (status === 'Open' && now >= n(m.spec.close)) status = 'Closed';
  const snap = m.snapshot;
  const id = n(m.id);
  const where = arenaForMarket(id);
  const evs = events({ contract: where.id }).filter((e) => (e.name === 'market_created' || e.name === 'round_opened' || e.name === 'market_resolved' || e.name === 'predicted' || e.name === 'scored') && n(e.topics[1]) === id);
  let myPrediction: MarketView['myPrediction'] = null;
  if (player && StrKey.isValidEd25519PublicKey(player)) {
    const p = await read<{ yes: boolean; points: bigint; claimed: boolean } | undefined>(clientFor(id), 'prediction', { market: BigInt(id), player }).catch(() => undefined);
    myPrediction = p ? { yes: p.yes, points: n(p.points), claimed: p.claimed } : null;
  }
  const openTx = evs.find((e) => e.name === 'round_opened' || e.name === 'market_created');
  const o = m.opening;
  return {
    id, arena: where.version, arenaId: where.id,
    phase: marketPhase(status, now, n(m.spec.open), n(m.spec.close), n(m.spec.resolve_at)),
    template: templateMeta(m.template_id === undefined ? undefined : n(m.template_id)),
    opening: o ? {
      reflectorPrice: n(o.reflector_price) / 1e14, reflectorTs: n(o.reflector_ts),
      redstonePrice: n(o.redstone_price) > 0 ? n(o.redstone_price) / 1e14 : null, redstoneTs: n(o.redstone_ts) > 0 ? n(o.redstone_ts) : null,
      openedBy: String(o.opened_by), tx: openTx ? stellarTx(openTx.tx_hash, 'Round opened') : undefined,
    } : undefined,
    rewardPoints: n(m.spec.reward_points),
    missionId: n(m.spec.mission_id), question: m.spec.question, asset: m.spec.asset, strikeUsd: n(m.spec.strike) / 1e14,
    comparator: n(m.spec.comparator) === 0 ? 'Above' : 'Below', open: n(m.spec.open), close: n(m.spec.close), resolveAt: n(m.spec.resolve_at),
    status, outcome: m.outcome ?? null,
    stats: { yesPoints: yesP, noPoints: noP, yesCount: yc, noCount: nc, participants: parts, pointsYesPct, participantsYesPct,
      consensus: totalP === 0 || pointsYesPct === 50 ? 'SPLIT' : pointsYesPct > 50 ? 'YES' : 'NO', confidence, disagreement: totalP ? 100 - confidence : 0 },
    oracle: {
      requireTwoSources: m.spec.require_two_sources, toleranceBps: n(m.spec.tolerance_bps), maxStalenessSecs: n(m.spec.max_staleness_secs), maxSkewSecs: n(m.spec.max_skew_secs),
      lastCheck: CHECK[n(m.last_check)] ?? String(m.last_check),
      snapshot: n(snap.sources) === 0 && n(snap.reflector_ts) === 0 ? null : {
        reflectorPrice: n(snap.reflector_price) / 1e14, reflectorTs: n(snap.reflector_ts), redstonePrice: n(snap.redstone_price) / 1e14,
        redstoneTs: n(snap.redstone_ts), deviationBps: n(snap.deviation_bps), sources: n(snap.sources),
      },
    },
    live: withLive ? await cachedReadings(m.spec.asset) : [],
    myPrediction,
    txs: evs.filter((e) => e.name !== 'round_opened').map((e) => stellarTx(e.tx_hash, e.name === 'market_created' ? (where.version === 'v2' ? 'Round opened' : 'Created') : e.name === 'market_resolved' ? 'Resolution' : e.name === 'predicted' ? 'Forecast' : 'Settlement')).slice(0, 40),
  };
}

export function markets(player?: string): Promise<MarketView[]> {
  return memo(`markets:${player ?? ''}`, 4000, () => loadMarkets(player));
}

/** Market ids of both arenas, newest first (v2 rounds, then v1 history). */
export async function marketIds(): Promise<number[]> {
  const d = deployment();
  const [, n1] = await read<[bigint, bigint]>(arenaClient(d.arena), 'counts');
  const v1 = Array.from({ length: n(n1) }, (_, i) => n(n1) - i);
  if (!d.arenaV2) return v1;
  const [, n2] = await read<[bigint, bigint, number]>(arenaV2Client(d.arenaV2.id), 'counts');
  const v2 = Array.from({ length: n(n2) }, (_, i) => V2_FIRST_MARKET + n(n2) - 1 - i);
  return [...v2, ...v1];
}

async function loadMarkets(player?: string): Promise<MarketView[]> {
  const raws = await Promise.all((await marketIds()).map(rawMarket));
  return Promise.all(raws.filter((m): m is RawMarket => !!m).map((m) => marketView(m, player)));
}

type RawMission = { id: bigint; title: string; kind: number; start: bigint; end: bigint; markets?: bigint[]; cancelled?: boolean };

/** Missions of both arenas: the live v2 programme first, then v1 history. */
export function missions(allProposals: ProposalView[] = [], ms?: MarketView[]): Promise<MissionView[]> {
  return memo(`missions:${allProposals.length}:${ms?.length ?? -1}`, 10_000, () => loadMissions(allProposals, ms));
}

async function loadMissions(allProposals: ProposalView[], given?: MarketView[]): Promise<MissionView[]> {
  const d = deployment();
  const now = Math.floor(Date.now() / 1000);
  const ms = given ?? (await markets(undefined).catch(() => [] as MarketView[]));
  const out: MissionView[] = [];
  if (d.arenaV2) {
    const c = arenaV2Client(d.arenaV2.id);
    const [raws, tpls] = await Promise.all([
      Promise.all(d.arenaV2.missions.map((m) => read<RawMission | undefined>(c, 'mission', { id: BigInt(m.id) }).catch(() => undefined))),
      Promise.all(d.arenaV2.templates.map((t) => read<{ active: boolean } | undefined>(c, 'template', { id: t.id }).catch(() => undefined))),
    ]);
    d.arenaV2.missions.forEach((meta, i) => {
      const m = raws[i];
      if (!m) return;
      const cat = MISSION_CATALOG[meta.slug];
      const templates = d.arenaV2!.templates.map((t, k) => ({ t, active: tpls[k]?.active ?? false })).filter(({ t }) => t.missionId === meta.id).map(({ t, active }) => {
        const live = ms.find((x) => x.template?.id === t.id && x.phase === 'Live');
        return { id: t.id, label: t.label, length: t.length, durationSecs: t.durationSecs, asset: t.asset, requireTwoSources: t.requireTwoSources, liveMarketId: live?.id ?? null, active };
      });
      const marketIdsOf = ms.filter((x) => x.arena === 'v2' && x.missionId === meta.id).map((x) => x.id);
      const objective = cat?.objectiveKind ?? (n(m.kind) === 0 ? 'markets' : 'treasury');
      // Never "Active" without something usable right now: a live round, or (objective missions) an open window.
      const usable = objective === 'treasury' ? true : templates.some((t) => t.liveMarketId !== null);
      const status: MissionView['status'] = m.cancelled ? 'Cancelled' : now < n(m.start) ? 'Published' : now >= n(m.end) ? 'Expired' : usable ? 'Active' : 'Published';
      out.push({
        id: meta.id, title: m.title, kind: KIND[n(m.kind)] ?? 'MarketForecast', start: n(m.start), end: n(m.end), status, arena: 'v2',
        marketIds: marketIdsOf, proposalIds: allProposals.filter((p) => p.missionId === meta.id).map((p) => p.id), rewardXp: cat?.rewardXp ?? 25,
        slug: meta.slug, description: cat?.description, category: cat?.category, difficulty: cat?.difficulty, objective: cat?.objective,
        resolutionRules: cat?.resolutionRules, oracleSources: cat?.oracleSources, templates, objectiveKind: objective, featured: !!cat?.featured,
      });
    });
  }
  const a = arenaClient(d.arena);
  const [nmis] = await read<[bigint, bigint]>(a, 'counts');
  for (let id = n(nmis); id >= 1; id--) {
    const m = await memo(`v1mission:${id}`, 600_000, () => read<RawMission | undefined>(a, 'mission', { id: BigInt(id) }));
    if (!m) continue;
    out.push({
      id, title: m.title, kind: KIND[n(m.kind)] ?? 'MarketForecast', start: n(m.start), end: n(m.end), arena: 'v1',
      status: now < n(m.start) ? 'Upcoming' : now > n(m.end) ? 'Completed' : 'Active',
      marketIds: (m.markets ?? []).map(n), proposalIds: allProposals.filter((p) => p.missionId === id).map((p) => p.id), rewardXp: 25,
      objectiveKind: 'markets',
    });
  }
  return out;
}

// ------------------------------------------------------------------ audit

const KIND_LABEL = ['local transfer', 'CCTP burn'];

export function auditEvents(treasury?: string): AuditEvent[] {
  const d = deployment();
  const out: AuditEvent[] = [];
  for (const e of events()) {
    if (treasury && e.contract !== treasury && !arenaContracts().includes(e.contract)) continue;
    const base = { id: e.id, at: e.closed_at, tx: stellarTx(e.tx_hash), evidence: 'onchain' as const };
    const t = e.topics;
    switch (e.name) {
      case 'proposal_created': {
        const st = STATUS[n(e.data.status)];
        const rj = REJECT[n(e.data.reject)] ?? 'None';
        const rejected = st === 'Rejected';
        out.push({ ...base, type: rejected ? 'proposal_rejected' : 'proposal_created', proposalId: n(t[1]), missionId: n(e.data.mission_id), marketId: n(e.data.signal_ref), actor: String(t[2]),
          title: rejected ? `Guardian rejected proposal #${n(t[1])}` : `Proposal #${n(t[1])} by ${agentName(String(t[2]))}: ${st === 'AwaitingApproval' ? 'awaiting owner approval' : 'auto-approved'}`,
          detail: `${fmt(e.data.amount)} USDC to ${DOMAINS[n(e.data.dest_domain)]?.name ?? e.data.dest_domain}${rejected ? `. ${REJECT_TEXT[rj]}` : ''}` });
        break;
      }
      case 'proposal_status': {
        const st = STATUS[n(e.data.status)];
        const rj = REJECT[n(e.data.reject)] ?? 'None';
        const type = st === 'Approved' ? 'proposal_approved' : st === 'Expired' ? 'proposal_expired' : st === 'Cancelled' ? 'proposal_cancelled' : rj === 'Owner' ? 'proposal_owner_rejected' : 'proposal_rejected';
        out.push({ ...base, type, proposalId: n(t[1]), title: `Proposal #${n(t[1])} → ${st}`, detail: rj !== 'None' ? REJECT_TEXT[rj] ?? rj : st === 'Approved' ? 'Owner approved with a wallet signature.' : '' });
        break;
      }
      case 'executed':
        out.push({ ...base, type: n(e.data.kind) === 1 ? 'cctp_burn' : 'proposal_executed', proposalId: n(t[1]), title: `Proposal #${n(t[1])} executed (${KIND_LABEL[n(e.data.kind)]})`,
          detail: n(e.data.kind) === 1 ? `Burned ${fmt(e.data.burned)} USDC for domain ${e.data.dest_domain} via Circle CCTP` : `Transferred ${fmt(e.data.amount)} USDC on Stellar` });
        break;
      case 'policy_set':
        out.push({ ...base, type: 'policy_set', title: `Policy v${e.data.version} set`, detail: `Max ${fmt(e.data.max_per_tx)} · daily ${fmt(e.data.daily_limit)} · approval above ${fmt(e.data.approval_threshold)} USDC` });
        break;
      case 'paused':
        out.push({ ...base, type: e.data.paused ? 'paused' : 'unpaused', title: e.data.paused ? 'Treasury PAUSED by owner' : 'Treasury unpaused', detail: '' });
        break;
      case 'recipient_set':
        out.push({ ...base, type: 'recipient_set', title: `Recipient ${e.data.allowed ? 'allowed' : 'removed'}`, detail: Array.isArray(e.data.recipient) ? String((e.data.recipient as unknown[]).slice(-1)[0]) : '' });
        break;
      case 'agent_set':
        out.push({ ...base, type: 'agent_set', actor: String(t[1]), title: `Agent ${agentName(String(t[1]))} ${e.data.active ? 'enabled' : 'disabled'}`, detail: '' });
        break;
      case 'withdrawn':
        out.push({ ...base, type: 'withdrawn', title: `Owner withdrew ${fmt(e.data.amount)} USDC`, detail: String(t[1]) });
        break;
      case 'treasury_created':
        out.push({ ...base, type: 'policy_set', title: 'Treasury created', detail: `Owner ${String(t[1])}` });
        break;
      case 'market_created':
        out.push({ ...base, type: 'market_created', marketId: n(t[1]), missionId: n(t[2]), title: `Market #${n(t[1])} opened`, detail: `${e.data.asset} ${e.contract === d.arena ? 'strike' : 'opening reference'} $${(n(e.data.strike) / 1e14).toLocaleString('en-US', { maximumFractionDigits: 6 })}` });
        break;
      case 'round_opened':
        // market_created (same tx) already records the round; the opening reference is shown on the market page.
        break;
      case 'predicted':
        out.push({ ...base, type: 'predicted', marketId: n(t[1]), actor: String(t[2]), title: `Forecast on market #${n(t[1])}`, detail: `${e.data.yes ? 'YES' : 'NO'} · ${e.data.points} pts` });
        break;
      case 'market_resolved': {
        const st = MSTATUS[n(e.data.status)];
        out.push({ ...base, type: 'market_resolved', marketId: n(t[1]), title: `Market #${n(t[1])} → ${st}`, detail: st === 'Resolved' ? `Outcome ${e.data.outcome ? 'YES' : 'NO'} (oracle check ${CHECK[n(e.data.check)]})` : `Oracle check: ${CHECK[n(e.data.check)]}` });
        break;
      }
      case 'scored':
        out.push({ ...base, type: 'scored', marketId: n(t[1]), actor: String(t[2]), title: `Forecast settled on market #${n(t[1])}`, detail: e.data.void ? 'Void: stake refunded' : e.data.correct ? `Correct (+${e.data.payout} pts)` : 'Incorrect' });
        break;
    }
  }
  // Off-chain evidence: agent decisions and CCTP relay steps.
  const decs = getDb().prepare(`SELECT * FROM decisions ${treasury ? 'WHERE treasury = ?' : ''}`).all(...(treasury ? [treasury] : [])) as { id: number; agent: string; at: number; strategy: string; summary: string; proposal_id: number | null }[];
  for (const d2 of decs) {
    out.push({ id: `dec-${d2.id}`, at: d2.at, type: 'agent_decision', actor: d2.agent, proposalId: d2.proposal_id ?? undefined, title: `${agentName(d2.agent)} decided ${d2.strategy}`, detail: d2.summary, evidence: 'offchain' });
  }
  for (const tr of allTransfers(treasury)) {
    for (const h of tr.history) {
      if (h.state === 'Attested') out.push({ id: `${tr.id}-att`, at: h.at, type: 'cctp_attested', proposalId: tr.proposalId, title: `Circle attestation complete for proposal #${tr.proposalId}`, detail: `nonce ${tr.nonce?.slice(0, 18)}…`, evidence: 'offchain' });
      if (h.state === 'Completed') out.push({ id: `${tr.id}-mint`, at: h.at, type: 'cctp_minted', proposalId: tr.proposalId, title: `USDC minted on ${tr.destChain}`, detail: tr.verified ? 'Mint independently verified from the Base Sepolia receipt' : '', tx: tr.destTx, evidence: 'onchain' });
      if (h.state === 'Failed') out.push({ id: `${tr.id}-fail-${h.at}`, at: h.at, type: 'cctp_failed', proposalId: tr.proposalId, title: 'CCTP relay failed', detail: h.note ?? '', evidence: 'offchain' });
    }
  }
  return out.sort((a, b) => b.at - a.at);
}

export function fmt(stroops: unknown): string {
  const v = BigInt(String(stroops));
  const whole = v / 10_000_000n;
  const frac = (v % 10_000_000n).toString().padStart(7, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac.slice(0, 2).padEnd(2, '0')}` : whole.toString();
}

export { reputation, forecasters, ORACLES };
