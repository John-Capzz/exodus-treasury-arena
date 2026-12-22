/**
 * EXODUS agents: deterministic, explainable, and never able to bypass the on-chain Guardian.
 *
 *  Scout      – reads live oracles (Reflector + RedStone) and arena consensus; stores signals.
 *  Strategist – turns signals into HOLD / REBALANCE_OUT / LOCAL_PAY with an explanation whose
 *               sha256 becomes the on-chain reason_hash. Two personas: careful (Vega) and aggressive (Rigel).
 *  Guardian   – the treasury contract. Agents may dry-run it (`check`), but `propose` re-checks on-chain.
 *  Executor   – submits proposals with the agent's key; executes Approved proposals.
 *  Auditor    – evidence lives in chain events + explanations + transfers (see views.ts / relayer.ts).
 *
 * No LLM is used for decisions. Every number here is reproducible from the recorded signals.
 */
import { Address } from '@stellar/stellar-sdk';
import { USDC } from './config.ts';
import { read, treasuryClient, write } from './chain.ts';
import { getDb, now } from './db.ts';
import { deployment, type AgentConfig } from './deployment.ts';
import { evmAddressToBytes32 } from './cctp/encoding.ts';
import { deviationBps, liveReadings, reflectorAt } from './oracle.ts';
import { stellarKeypair } from './keys.ts';
import { canonicalJson, clearMemo, markets, proposals, REJECT_TEXT, sha256Hex, treasuryView } from './views.ts';
import type { MarketView, ProposalView, RecipientView, SignalView, StrategyExplanation } from './view-types.ts';

const REJECT = ['None', 'Paused', 'SourceChain', 'Asset', 'Amount', 'CapPerTx', 'CapDaily', 'Destination', 'Recipient', 'Fee', 'Balance', 'Interval', 'Expired', 'Owner'];
const STROOPS = 10_000_000n;
const pct = (x: number) => `${x >= 0 ? '+' : ''}${x.toFixed(2)}%`;

// ------------------------------------------------------------------ Scout

export type ScoutReport = {
  at: number;
  asset: string;
  reflector?: { price: number; ts: number; fresh: boolean };
  redstone?: { price: number; ts: number; fresh: boolean };
  deviationBps: number | null;
  momentumPct: number | null; // Reflector, last vs ~1h ago
  market?: MarketView; // the arena market used as the crowd signal
  signals: SignalView[];
};

export async function scout(asset = 'ETH'): Promise<ScoutReport> {
  const at = now();
  const live = await liveReadings(asset);
  const refl = live.find((r) => r.source === 'Reflector');
  const reds = live.find((r) => r.source === 'RedStone');
  const dev = refl && reds ? deviationBps(refl.price, reds.price) : null;
  let momentum: number | null = null;
  if (refl) {
    const past = await reflectorAt(asset, refl.timestamp - 3600).catch(() => null);
    if (past && past.price > 0) momentum = ((refl.price - past.price) / past.price) * 100;
  }
  // Crowd signal: the open market on this asset with the most committed points, else the latest resolved one.
  const all = (await markets().catch(() => [] as MarketView[])).filter((m) => m.asset === asset);
  // markets() lists Arena v2 rounds first, so a live recurring round wins over v1 history.
  const open = all.filter((m) => (m.status === 'Open' || m.status === 'Closed') && m.stats.participants > 0).sort((a, b) => b.stats.yesPoints + b.stats.noPoints - (a.stats.yesPoints + a.stats.noPoints));
  const market = open[0] ?? all.find((m) => m.status === 'Resolved');

  const signals: SignalView[] = [];
  const add = (s: Omit<SignalView, 'id' | 'evidence'> & { evidence?: SignalView['evidence'] }) => {
    const id = `${s.kind}:${s.asset}:${s.source}:${at}`;
    signals.push({ id, evidence: s.evidence ?? 'onchain', ...s });
  };
  for (const r of live) add({ kind: 'oracle', asset, value: `$${r.price.toFixed(2)}`, source: r.source, timestamp: r.timestamp, freshness: r.fresh ? 'fresh' : 'stale', reliability: `${r.source} on Stellar testnet, ${r.ageSecs}s old` });
  if (!refl) add({ kind: 'oracle', asset, value: 'no data', source: 'Reflector', timestamp: at, freshness: 'missing', reliability: 'Reflector returned no price' });
  if (dev !== null) add({ kind: 'agreement', asset, value: `${dev} bps`, source: 'Reflector vs RedStone', timestamp: at, freshness: refl!.fresh && reds!.fresh ? 'fresh' : 'stale', reliability: dev <= 50 ? `2 sources agree within ${(dev / 100).toFixed(2)}%` : `sources disagree by ${(dev / 100).toFixed(2)}%`, evidence: 'offchain' });
  if (momentum !== null) add({ kind: 'movement', asset, value: pct(momentum), source: 'Reflector 1h', timestamp: refl!.timestamp, freshness: refl!.fresh ? 'fresh' : 'stale', reliability: 'Reflector history (5-min resolution)', evidence: 'offchain' });
  if (market) add({ kind: 'consensus', asset, value: `${market.stats.consensus === 'SPLIT' ? 'split' : `crowd ${market.stats.consensus}`} · ${market.stats.pointsYesPct}% of points on YES · ${market.stats.participants} forecaster${market.stats.participants === 1 ? '' : 's'}`, source: `Arena market #${market.id}`, timestamp: at, freshness: market.status === 'Resolved' ? 'stale' : 'fresh', reliability: market.status === 'Resolved' ? `resolved ${market.outcome ? 'YES' : 'NO'} by oracle` : `confidence ${market.stats.confidence}/100 (agreement, not probability)` });

  const ins = getDb().prepare('INSERT OR REPLACE INTO signals (id, kind, asset, value, source, ts, freshness, reliability, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const s of signals) ins.run(s.id, s.kind, s.asset, s.value, s.source, s.timestamp, s.freshness, s.reliability, at);
  return {
    at, asset, deviationBps: dev, momentumPct: momentum, market, signals,
    reflector: refl ? { price: refl.price, ts: refl.timestamp, fresh: refl.fresh } : undefined,
    redstone: reds ? { price: reds.price, ts: reds.timestamp, fresh: reds.fresh } : undefined,
  };
}

export function recentSignals(limit = 30): SignalView[] {
  const rows = getDb().prepare('SELECT * FROM signals ORDER BY created_at DESC, id LIMIT ?').all(limit) as { id: string; kind: SignalView['kind']; asset: string; value: string; source: string; ts: number; freshness: SignalView['freshness']; reliability: string }[];
  return rows.map((r) => ({ id: r.id, kind: r.kind, asset: r.asset, value: r.value, source: r.source, timestamp: r.ts, freshness: r.freshness, reliability: r.reliability, evidence: r.kind === 'oracle' || r.kind === 'consensus' ? 'onchain' : 'offchain' }));
}

// ------------------------------------------------------------------ Strategist

type Policy = { max_per_tx: bigint; daily_limit: bigint; approval_threshold: bigint; allowed_domains: number[]; max_fee: bigint };

export type Decision = {
  strategy: StrategyExplanation['strategy'];
  amount: bigint; // stroops
  score: number;
  explanation: StrategyExplanation;
};

/**
 * Directional score in [-1, 1]:
 *   crowd   (weight 0.5): arena consensus on the market (YES on an "Above" market = bullish), scaled by confidence;
 *                         for a resolved market, its oracle-confirmed outcome at full weight × 0.5
 *   momentum(weight 0.3): 1h Reflector change, saturating at ±1%
 *   quality (weight 0.2): +0.2 × direction if both oracles fresh and within 50 bps, otherwise pulls the score to 0
 */
export function strategise(agent: AgentConfig, r: ScoutReport, policy: Policy, spentToday: bigint, missionId: number): Decision {
  const careful = agent.style === 'careful';
  const factors: StrategyExplanation['factors'] = [];
  const risks: string[] = [];
  let crowd = 0;
  let assumes: StrategyExplanation['assumes'] = null;
  if (r.market) {
    const m = r.market;
    const bullishYes = m.comparator === 'Above' ? 1 : -1;
    if (m.status === 'Resolved' && m.outcome !== null) crowd = (m.outcome ? 1 : -1) * bullishYes * 0.6;
    else if (m.stats.consensus !== 'SPLIT') crowd = (m.stats.consensus === 'YES' ? 1 : -1) * bullishYes * (m.stats.confidence / 100);
    if (m.status !== 'Resolved' && m.stats.consensus !== 'SPLIT') assumes = { marketId: m.id, outcome: m.stats.consensus === 'YES' };
    factors.push({ name: `Arena market #${m.id}`, value: m.status === 'Resolved' ? `resolved ${m.outcome ? 'YES' : 'NO'}` : `${m.stats.pointsYesPct}% of points on YES, ${m.stats.participants} forecasters`, effect: crowd === 0 ? 'neutral' : crowd > 0 ? 'risk-on' : 'risk-off' });
    if (m.status !== 'Resolved' && m.stats.participants < 3) risks.push(`Only ${m.stats.participants} forecaster(s) on market #${m.id}: thin crowd signal.`);
  } else risks.push('No arena market with forecasts for this asset.');
  const mom = r.momentumPct ?? 0;
  const momentum = Math.max(-1, Math.min(1, mom));
  factors.push({ name: `${r.asset} 1h momentum (Reflector)`, value: r.momentumPct === null ? 'unavailable' : pct(mom), effect: Math.abs(momentum) < 0.05 ? 'neutral' : momentum > 0 ? 'risk-on' : 'risk-off' });
  const fresh = !!r.reflector?.fresh && !!r.redstone?.fresh;
  const agree = r.deviationBps !== null && r.deviationBps <= 50;
  factors.push({ name: 'Oracle quality', value: r.deviationBps === null ? 'single source' : `${r.deviationBps} bps apart, ${fresh ? 'both fresh' : 'stale source'}`, effect: fresh && agree ? 'confirms' : 'weakens' });
  if (!fresh) risks.push('At least one oracle reading is stale.');
  if (!agree) risks.push(r.deviationBps === null ? 'Only one oracle source available.' : `Oracles disagree by ${r.deviationBps} bps.`);

  const raw = 0.5 * crowd + 0.3 * momentum;
  let score = fresh && agree ? raw + 0.2 * Math.sign(raw) : raw * 0.5;
  score = Math.max(-1, Math.min(1, Math.round(score * 1000) / 1000));

  const threshold = careful ? 0.3 : 0.1;
  const remaining = policy.daily_limit - spentToday;
  let strategy: Decision['strategy'] = 'HOLD';
  let amount = 0n;
  let summary: string;
  if (careful && (!fresh || !agree)) {
    summary = `HOLD: ${agent.name} only acts on fresh, agreeing oracle data (${r.deviationBps ?? '—'} bps, ${fresh ? 'fresh' : 'stale'}).`;
  } else if (Math.abs(score) < threshold) {
    summary = `HOLD: signal strength ${Math.abs(score).toFixed(2)} is below ${agent.name}'s threshold ${threshold}.`;
  } else if (careful) {
    // Within known caps: 60% of the smaller of per-tx cap and remaining daily budget, whole USDC.
    const cap = policy.max_per_tx < remaining ? policy.max_per_tx : remaining;
    amount = ((cap * 6n) / 10n / STROOPS) * STROOPS;
    if (amount < STROOPS) { strategy = 'HOLD'; summary = 'HOLD: daily budget is exhausted.'; }
    else {
      strategy = score > 0 ? 'REBALANCE_OUT' : 'LOCAL_PAY';
      summary = score > 0
        ? `Risk-on (${score.toFixed(2)}): move ${amount / STROOPS} USDC to the Base operations wallet via CCTP.`
        : `Risk-off (${score.toFixed(2)}): move ${amount / STROOPS} USDC back to the Stellar reserve.`;
    }
  } else {
    // Aggressive: size for upside from signal strength alone (8–20 USDC); it does not look at the caps.
    amount = BigInt(Math.round(8 + 12 * Math.abs(score))) * STROOPS;
    strategy = score > 0 ? 'REBALANCE_OUT' : 'LOCAL_PAY';
    summary = score > 0
      ? `Risk-on (${score.toFixed(2)}): push ${amount / STROOPS} USDC to Base via CCTP while the signal lasts.`
      : `Risk-off (${score.toFixed(2)}): pull ${amount / STROOPS} USDC into the Stellar reserve now.`;
    if (amount > policy.max_per_tx) risks.push(`Size ${amount / STROOPS} USDC exceeds the per-transaction cap; the Guardian will reject it.`);
  }
  if (strategy !== 'HOLD' && amount > policy.approval_threshold) risks.push(`Above the ${policy.approval_threshold / STROOPS} USDC approval threshold: needs the owner's approval.`);

  return {
    strategy, amount, score,
    explanation: {
      agent: agent.name, persona: agent.style, strategy, summary, factors, risks,
      signals: r.signals.map((s) => s.id), assumes: strategy === 'HOLD' ? null : assumes,
      missionId, marketId: r.market?.id ?? 0, createdAt: r.at,
    },
  };
}

// ------------------------------------------------------------------ Executor

/** Candidate proposal shape used for deduplication (display forms, as in ProposalView). */
export type ProposalKey = { agent: string; destDomain: number; recipient: string; amount: string; missionId: number; marketId: number };

/**
 * An equivalent proposal is one from the same agent, still pending or approved (not yet executed),
 * for the same strategy route (destination domain + recipient), amount, mission and market.
 * A change in any of these (e.g. a new market, a different size because conditions changed) is a
 * legitimately new proposal. Executed, rejected, cancelled and expired proposals never block.
 */
export function findDuplicate(existing: Pick<ProposalView, 'id' | 'agent' | 'status' | 'destDomain' | 'recipient' | 'amount' | 'missionId' | 'marketId'>[], c: ProposalKey): number | null {
  const hit = existing.find((p) =>
    (p.status === 'AwaitingApproval' || p.status === 'Approved') && p.agent === c.agent && p.destDomain === c.destDomain &&
    p.recipient.toLowerCase() === c.recipient.toLowerCase() && BigInt(p.amount) === BigInt(c.amount) &&
    p.missionId === c.missionId && p.marketId === c.marketId);
  return hit ? hit.id : null;
}

export type CycleResult = {
  agent: string;
  treasury: string;
  decision: Pick<Decision, 'strategy' | 'score'> & { amount: string; summary: string };
  explanation: StrategyExplanation;
  reasonHash?: string;
  precheck?: string;
  proposal?: { id: number; status: number; reject: string; hash: string };
  /** Set when an equivalent pending/approved proposal already exists; nothing was submitted. */
  duplicateOf?: number;
};

function recipientFor(strategy: Decision['strategy'], baseRecipient: string, owner: string) {
  return strategy === 'REBALANCE_OUT'
    ? { domain: 6, recipient: { tag: 'Remote', values: [6, evmAddressToBytes32(baseRecipient)] } }
    : { domain: 27, recipient: { tag: 'Stellar', values: [Address.fromString(owner).toString()] } };
}

/** One full agent cycle: Scout → Strategist → (Guardian dry-run) → Executor propose. */
export async function runCycle(agentId: string, treasuryId?: string, missionId = 0): Promise<CycleResult> {
  const d = deployment();
  const agent = d.agents.find((a) => a.id === agentId || a.address === agentId || a.name.toLowerCase() === agentId.toLowerCase());
  if (!agent) throw new Error(`unknown agent ${agentId}`);
  const treasury = treasuryId ?? d.treasuries[0]!.id;
  const owner = d.treasuries.find((t) => t.id === treasury)?.owner ?? d.treasuries[0]!.owner;
  const tc = treasuryClient(treasury);
  const [policy, spent, paused] = await Promise.all([read<Policy>(tc, 'policy'), read<bigint>(tc, 'spent_today'), read<boolean>(tc, 'paused')]);
  const report = await scout('ETH');
  const mission = missionId || report.market?.missionId || 0;
  const dec = strategise(agent, report, policy, spent, mission);
  const db = getDb();
  const base: CycleResult = { agent: agent.name, treasury, decision: { strategy: dec.strategy, score: dec.score, amount: dec.amount.toString(), summary: dec.explanation.summary }, explanation: dec.explanation };

  if (dec.strategy === 'HOLD') {
    db.prepare('INSERT INTO decisions (agent, treasury, at, strategy, summary) VALUES (?, ?, ?, ?, ?)').run(agent.address, treasury, now(), 'HOLD', dec.explanation.summary);
    return base;
  }
  if (paused && agent.style === 'careful') {
    const summary = 'HOLD: treasury is paused by its owner; Vega does not submit while paused.';
    db.prepare('INSERT INTO decisions (agent, treasury, at, strategy, summary) VALUES (?, ?, ?, ?, ?)').run(agent.address, treasury, now(), 'HOLD', summary);
    return { ...base, decision: { ...base.decision, strategy: 'HOLD', summary }, explanation: { ...dec.explanation, strategy: 'HOLD', summary } };
  }

  // Deduplicate against this agent's pending/approved proposals before anything is stored or submitted.
  const { domain: dDomain } = recipientFor(dec.strategy, d.baseRecipient, owner);
  const dupOf = findDuplicate(await proposals(treasury), {
    agent: agent.address, destDomain: dDomain, recipient: dec.strategy === 'REBALANCE_OUT' ? d.baseRecipient : owner,
    amount: dec.amount.toString(), missionId: mission, marketId: report.market?.id ?? 0,
  });
  if (dupOf !== null) {
    const summary = `HOLD: an equivalent proposal (#${dupOf}) is already awaiting a decision; ${agent.name} does not submit a duplicate.`;
    db.prepare('INSERT INTO decisions (agent, treasury, at, strategy, summary, proposal_id) VALUES (?, ?, ?, ?, ?, ?)').run(agent.address, treasury, now(), 'HOLD', summary, dupOf);
    return { ...base, decision: { ...base.decision, strategy: 'HOLD', summary }, explanation: { ...dec.explanation, strategy: 'HOLD', summary }, duplicateOf: dupOf };
  }

  const json = canonicalJson(dec.explanation);
  const reasonHash = sha256Hex(json);
  db.prepare('INSERT OR IGNORE INTO explanations (reason_hash, json, created_at) VALUES (?, ?, ?)').run(reasonHash, json, now());
  const { domain, recipient } = recipientFor(dec.strategy, d.baseRecipient, owner);
  const input = {
    source_domain: 27, dest_domain: domain, asset: USDC.sac, amount: dec.amount, recipient, max_fee: 0n,
    mission_id: BigInt(mission), signal_ref: BigInt(report.market?.id ?? 0), reason_hash: Buffer.from(reasonHash, 'hex'),
  };

  // Careful agents dry-run the Guardian and shrink or hold instead of submitting a doomed proposal.
  let precheck: string | undefined;
  if (agent.style === 'careful') {
    precheck = REJECT[Number(await read<number>(tc, 'check', { input }))] ?? 'None';
    if (precheck !== 'None') {
      const summary = `HOLD: Guardian dry-run says "${REJECT_TEXT[precheck] ?? precheck}", so Vega does not submit.`;
      db.prepare('INSERT INTO decisions (agent, treasury, at, strategy, summary, reason_hash, precheck) VALUES (?, ?, ?, ?, ?, ?, ?)').run(agent.address, treasury, now(), 'HOLD', summary, reasonHash, precheck);
      return { ...base, decision: { ...base.decision, strategy: 'HOLD', summary }, explanation: { ...dec.explanation, strategy: 'HOLD', summary }, reasonHash, precheck };
    }
  }

  const kp = stellarKeypair(agent.identity);
  const { hash, result } = await write<{ id: bigint; status: number; reject: number }>(treasuryClient(treasury, kp), 'propose', { agent: agent.address, input });
  clearMemo();
  const id = Number(result.id);
  const reject = REJECT[Number(result.reject)] ?? 'None';
  db.prepare('INSERT INTO decisions (agent, treasury, at, strategy, summary, reason_hash, proposal_id, precheck) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(agent.address, treasury, now(), dec.strategy, dec.explanation.summary, reasonHash, id, precheck ?? null);
  return { ...base, reasonHash, precheck, proposal: { id, status: Number(result.status), reject, hash } };
}

/**
 * Execute one Approved proposal with its agent's key. On a CCTP burn, records the transfer
 * (state Burned) so the relayer can take it from there. Idempotent: the contract refuses a second execute.
 */
export async function executeProposal(treasury: string, id: number): Promise<{ hash: string; status: number; reject: string; transferId?: string }> {
  const d = deployment();
  const tc = treasuryClient(treasury);
  const p = await read<{ agent: string; status: number; input: { amount: bigint; dest_domain: number; recipient: { tag: string; values: unknown[] } } } | undefined>(tc, 'proposal', { id: BigInt(id) });
  if (!p) throw new Error(`proposal ${id} not found`);
  if (Number(p.status) !== 2) throw new Error(`proposal ${id} is not Approved`);
  const agent = d.agents.find((a) => a.address === p.agent);
  if (!agent) throw new Error('proposal agent is not managed by this EXODUS instance; the owner must execute it from their wallet');
  const kp = stellarKeypair(agent.identity);
  const { hash, result } = await write<{ status: number; reject: number }>(treasuryClient(treasury, kp), 'execute', { caller: agent.address, id: BigInt(id) });
  clearMemo();
  const status = Number(result.status);
  const reject = REJECT[Number(result.reject)] ?? 'None';
  if (status === 3 && p.input.recipient.tag === 'Remote') {
    const amount = p.input.amount;
    const burned = amount - (amount % 10n);
    const recipient = '0x' + Buffer.from(p.input.recipient.values[1] as Uint8Array).toString('hex').slice(24);
    const at = now();
    getDb().prepare(`INSERT OR IGNORE INTO transfers (id, treasury, proposal_id, dest_domain, amount, burned, recipient, state, updated_at, history)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Burned', ?, ?)`).run(hash, treasury, id, Number(p.input.dest_domain), amount.toString(), burned.toString(), recipient, at,
      JSON.stringify([{ state: 'Approved', at }, { state: 'Burning', at }, { state: 'Burned', at, note: `Stellar tx ${hash}` }]));
    return { hash, status, reject, transferId: hash };
  }
  return { hash, status, reject };
}

/**
 * Store the published reasoning of a proposal made outside EXODUS's own agents (e.g. a tester proposing
 * from their wallet as an authorised agent of their own treasury). Accepted only if its canonical sha256
 * equals the proposal's on-chain reason_hash, so nobody can attach text the proposer did not commit to.
 */
export async function storeVerifiedExplanation(treasury: string, id: number, explanation: unknown): Promise<{ reasonHash: string }> {
  const e = explanation as Partial<StrategyExplanation> | null;
  const ok = !!e && typeof e === 'object' && typeof e.agent === 'string' && typeof e.summary === 'string' && typeof e.strategy === 'string' &&
    ['HOLD', 'REBALANCE_OUT', 'LOCAL_PAY'].includes(e.strategy) && Array.isArray(e.factors) && Array.isArray(e.risks) && Array.isArray(e.signals) &&
    typeof e.createdAt === 'number' && typeof e.missionId === 'number' && typeof e.marketId === 'number';
  if (!ok) throw new Error('explanation has the wrong shape');
  const json = canonicalJson(explanation);
  if (json.length > 4000) throw new Error('explanation is too large (max 4000 characters)');
  const p = await read<{ input: { reason_hash: Uint8Array } } | undefined>(treasuryClient(treasury), 'proposal', { id: BigInt(id) });
  if (!p) throw new Error(`proposal ${id} not found`);
  const onChain = Buffer.from(p.input.reason_hash).toString('hex');
  const reasonHash = sha256Hex(json);
  if (onChain !== reasonHash) throw new Error('explanation hash does not match the on-chain reason_hash');
  getDb().prepare('INSERT OR IGNORE INTO explanations (reason_hash, json, created_at) VALUES (?, ?, ?)').run(reasonHash, json, now());
  clearMemo();
  return { reasonHash };
}

// ------------------------------------------------------------------ user-activated agents (keyless plan)

export type PlanRecipient = { kind: 'stellar'; address: string } | { kind: 'remote'; domain: number; address: string; bytes32: string };

export type AgentPlan = {
  treasury: string;
  owner: string;
  agent: string;
  persona: 'careful' | 'aggressive';
  agentActive: boolean;
  paused: boolean;
  strategy: Decision['strategy'];
  score: number;
  summary: string;
  explanation: StrategyExplanation;
  reasonHash: string;
  /** Present when the plan is a proposal: the exact `propose` input, JSON-safe (amount in stroops). */
  input?: { source_domain: number; dest_domain: number; asset: string; amount: string; recipient: PlanRecipient; max_fee: string; mission_id: number; signal_ref: number; reason_hash: string };
  /** Guardian dry-run (`check`, simulation only): 'None' = would pass every policy rule. */
  guardian?: { reject: string; text: string };
  needsOwnerApproval?: boolean;
  duplicateOf?: number;
  holdReason?: string;
};

const ALLOWED_MISSION_TAGS = () => new Set((deployment().arenaV2?.missions ?? []).filter((m) => m.slug === 'cross-chain-strategy' || m.slug === 'treasury-risk').map((m) => m.id));
const missionBySlug = (slug: string) => deployment().arenaV2?.missions.find((m) => m.slug === slug)?.id ?? 0;

function pickRecipient(strategy: Decision['strategy'], recipients: RecipientView[], owner: string): PlanRecipient | null {
  const allowed = recipients.filter((r) => r.allowed);
  if (strategy === 'REBALANCE_OUT') {
    const r = allowed.find((x): x is Extract<RecipientView, { kind: 'remote' }> => x.kind === 'remote' && x.domain === 6);
    return r ? { kind: 'remote', domain: r.domain, address: r.address, bytes32: r.bytes32 } : null;
  }
  if (strategy === 'LOCAL_PAY') {
    const st = allowed.filter((x): x is Extract<RecipientView, { kind: 'stellar' }> => x.kind === 'stellar');
    const r = st.find((x) => x.address === owner) ?? st[0];
    return r ? { kind: 'stellar', address: r.address } : null;
  }
  return null;
}

function inputArg(i: NonNullable<AgentPlan['input']>) {
  const recipient = i.recipient.kind === 'stellar'
    ? { tag: 'Stellar', values: [i.recipient.address] }
    : { tag: 'Remote', values: [i.recipient.domain, Buffer.from(i.recipient.bytes32.replace(/^0x/, ''), 'hex')] };
  return { source_domain: i.source_domain, dest_domain: i.dest_domain, asset: i.asset, amount: BigInt(i.amount), recipient, max_fee: BigInt(i.max_fee), mission_id: BigInt(i.mission_id), signal_ref: BigInt(i.signal_ref), reason_hash: Buffer.from(i.reason_hash, 'hex') };
}

/**
 * Scout → Strategist → Guardian dry-run for ANY treasury and a user-held agent key. Keyless and
 * side-effect free: it signs nothing and stores nothing. The browser signs `propose` with the user's
 * own agent key (authorised by the owner with set_agent); the Guardian re-checks everything on-chain;
 * the owner approves and executes with their wallet. A forecast never triggers a transfer by itself.
 */
export async function planForTreasury(p: { treasury: string; agent: string; persona: 'careful' | 'aggressive'; asset?: string; missionId?: number }): Promise<AgentPlan> {
  if (!/^G[A-Z2-7]{55}$/.test(p.agent)) throw new Error('agent must be a Stellar account (G…)');
  const asset = (p.asset ?? 'ETH').toUpperCase();
  if (!['ETH', 'BTC', 'XLM'].includes(asset)) throw new Error('asset must be ETH, BTC or XLM');
  const tc = treasuryClient(p.treasury);
  const [tv, policy] = await Promise.all([treasuryView(p.treasury), read<Policy>(tc, 'policy')]);
  const agentActive = tv.agents.some((a) => a.address === p.agent && a.active);
  const persona: AgentConfig = { id: p.persona, name: p.persona === 'careful' ? 'Careful agent' : 'Aggressive agent', address: p.agent, identity: '', style: p.persona };
  const report = await scout(asset);
  const tags = ALLOWED_MISSION_TAGS();
  const requested = p.missionId && tags.has(p.missionId) ? p.missionId : 0;
  // Provisional mission for the explanation; finalised once the strategy is known (it is part of the hash).
  const draft = strategise(persona, report, policy, BigInt(tv.spentToday), 0);
  const mission = requested || (draft.strategy === 'REBALANCE_OUT' ? missionBySlug('cross-chain-strategy') : draft.strategy === 'LOCAL_PAY' ? missionBySlug('treasury-risk') : 0);
  const dec = strategise(persona, report, policy, BigInt(tv.spentToday), mission);
  const base = { treasury: p.treasury, owner: tv.owner, agent: p.agent, persona: p.persona, agentActive, paused: tv.paused, strategy: dec.strategy, score: dec.score, summary: dec.explanation.summary };
  const hold = (reason: string): AgentPlan => {
    const explanation = { ...dec.explanation, strategy: 'HOLD' as const, summary: reason, assumes: null };
    return { ...base, strategy: 'HOLD', summary: reason, holdReason: reason, explanation, reasonHash: sha256Hex(canonicalJson(explanation)) };
  };
  if (dec.strategy === 'HOLD') return { ...base, explanation: dec.explanation, reasonHash: sha256Hex(canonicalJson(dec.explanation)) };
  if (tv.paused && p.persona === 'careful') return hold('HOLD: the treasury is paused by its owner; a careful agent does not submit while paused.');
  const recipient = pickRecipient(dec.strategy, tv.recipients, tv.owner);
  if (!recipient) return hold(dec.strategy === 'REBALANCE_OUT'
    ? 'HOLD: the strategy is risk-on, but this treasury has no allowed Base Sepolia recipient. Add one in the policy first.'
    : 'HOLD: the strategy is risk-off, but this treasury has no allowed Stellar recipient. Add one in the policy first.');
  const destDomain = recipient.kind === 'remote' ? recipient.domain : 27;
  const dupOf = findDuplicate(await proposals(p.treasury).catch(() => []), { agent: p.agent, destDomain, recipient: recipient.address, amount: dec.amount.toString(), missionId: mission, marketId: report.market?.id ?? 0 });
  const reasonHash = sha256Hex(canonicalJson(dec.explanation));
  const input = { source_domain: 27, dest_domain: destDomain, asset: USDC.sac, amount: dec.amount.toString(), recipient, max_fee: '0', mission_id: mission, signal_ref: report.market?.id ?? 0, reason_hash: reasonHash };
  const rj = REJECT[Number(await read<number>(tc, 'check', { input: inputArg(input) }).catch(() => 0))] ?? 'None';
  const plan: AgentPlan = {
    ...base, explanation: dec.explanation, reasonHash, input, guardian: { reject: rj, text: REJECT_TEXT[rj] ?? rj },
    needsOwnerApproval: dec.amount > policy.approval_threshold, duplicateOf: dupOf ?? undefined,
  };
  if (dupOf !== null) return { ...hold(`HOLD: an equivalent proposal (#${dupOf}) from this agent is already awaiting a decision; no duplicate.`), duplicateOf: dupOf };
  // A careful agent will not submit a proposal the Guardian would refuse; an aggressive one does (and the contract stops it).
  if (p.persona === 'careful' && rj !== 'None') return { ...hold(`HOLD: Guardian dry-run says "${REJECT_TEXT[rj] ?? rj}", so the careful agent does not submit.`), guardian: plan.guardian };
  return plan;
}
