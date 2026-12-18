/** Arena admin actions (deployer key, testnet only): missions and oracle-resolved markets. */
import { arenaClient, write } from './chain.ts';
import { deployment } from './deployment.ts';
import { stellarKeypair } from './keys.ts';
import { ORACLES } from './config.ts';
import type { MissionKind } from './view-types.ts';

const KINDS: MissionKind[] = ['MarketForecast', 'TreasuryStrategy', 'CrossChainExecution', 'AgentReliability', 'RiskManagement'];
const admin = () => arenaClient(deployment().arena, stellarKeypair('orbit-deployer'));

export async function createMission(p: { title: string; kind: MissionKind; start: number; end: number }) {
  if (!p.title.trim() || p.title.length > 80) throw new Error('title must be 1–80 characters');
  if (!KINDS.includes(p.kind)) throw new Error('unknown mission kind');
  if (p.end <= p.start) throw new Error('end must be after start');
  const { hash, result } = await write<bigint>(admin(), 'create_mission', { title: p.title.trim(), kind: KINDS.indexOf(p.kind), start: BigInt(p.start), end: BigInt(p.end) });
  return { id: Number(result), hash };
}

export type NewMarket = {
  missionId: number; question: string; asset: string; strikeUsd: number; comparator: 'Above' | 'Below';
  open: number; close: number; resolveAt: number; requireTwoSources?: boolean; toleranceBps?: number;
  maxStalenessSecs?: number; maxSkewSecs?: number; rewardPoints?: number;
};

/**
 * USD strike → the contract's 14-decimal fixed point (Reflector precision).
 * Keeps 7 significant decimals so sub-dollar assets (XLM ≈ $0.12) keep the strike shown in the question.
 * (Earlier versions rounded to cents, which turned $0.1181 into $0.12 for market #5.)
 */
export function strikeToFixed14(usd: number): bigint {
  if (!(usd > 0) || !Number.isFinite(usd)) throw new Error('strike must be a positive number');
  return BigInt(Math.round(usd * 1e7)) * 10n ** 7n;
}

export async function createMarket(m: NewMarket) {
  const asset = m.asset.toUpperCase();
  if (!/^[A-Z]{2,9}$/.test(asset)) throw new Error('asset must be a Reflector symbol such as ETH');
  const two = m.requireTwoSources ?? !!ORACLES.redstone[asset];
  if (two && !ORACLES.redstone[asset]) throw new Error(`no RedStone feed for ${asset}; set requireTwoSources=false`);
  if (!(m.strikeUsd > 0) || !Number.isFinite(m.strikeUsd)) throw new Error('strike must be a positive number');
  if (!(m.open < m.close && m.close <= m.resolveAt)) throw new Error('need open < close <= resolveAt');
  if (!m.question.trim() || m.question.length > 140) throw new Error('question must be 1–140 characters');
  const strike = strikeToFixed14(m.strikeUsd);
  const spec = {
    mission_id: BigInt(m.missionId), question: m.question.trim(), asset, strike, comparator: m.comparator === 'Above' ? 0 : 1,
    open: BigInt(m.open), close: BigInt(m.close), resolve_at: BigInt(m.resolveAt),
    max_staleness_secs: BigInt(m.maxStalenessSecs ?? 600),
    // RedStone testnet feeds update irregularly (measured gaps up to ~80 min), so the skew window is 2h by default.
    max_skew_secs: BigInt(m.maxSkewSecs ?? 7200),
    tolerance_bps: m.toleranceBps ?? 100, require_two_sources: two, reward_points: m.rewardPoints ?? 25,
  };
  const { hash, result } = await write<bigint>(admin(), 'create_market', { spec });
  return { id: Number(result), hash };
}
