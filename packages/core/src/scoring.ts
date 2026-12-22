/**
 * Reputation and XP, computed deterministically from on-chain events and verified
 * evidence (docs/gamification-system.md). Ratios, not counts: volume alone never
 * raises a score.
 */
import { deployment } from './deployment.ts';
import { getDb } from './db.ts';
import { events } from './indexer.ts';
import type { AchievementView, AgentView, ForecasterView, ProposalView, Rank } from './view-types.ts';

const HARD_CAP = new Set(['CapPerTx', 'CapDaily', 'Recipient', 'Destination']);
const laplace = (ok: number, total: number) => (ok + 1) / (total + 2);
const r2 = (x: number) => Math.round(x * 1000) / 1000;

export const REPUTATION_FORMULA =
  'rep = 1000 × (0.35·Compliance + 0.25·ExecutionSuccess + 0.20·SignalAlignment + 0.10·CostEfficiency + 0.10·FailureHandling) − penalties. ' +
  'Compliance = Laplace(1 − (guardianRejects + 0.5·ownerRejects)/proposals). ExecutionSuccess = Laplace(verified completions / finished executions). ' +
  'SignalAlignment = Laplace(cited markets that resolved as the strategy assumed / resolved cited markets). CostEfficiency = Laplace mean over executed actions of 1 − min(1, CCTP fee actually charged / (0.1% of amount)) (local transfers: no protocol fee). ' +
  'FailureHandling = 1 − unhandled failures / failures. Penalties: 25 per hard-cap rejection (CapPerTx, CapDaily, Recipient, Destination), 50 per proposal while paused. Provisional below 5 proposals.';

function agentRank(rep: number, proposals: number, compliance: number, cctpDone: number, recentHardCap: boolean): Rank {
  if (proposals >= 40 && rep >= 820 && !recentHardCap) return 'Commander';
  if (proposals >= 20 && rep >= 700 && cctpDone >= 1) return 'Strategist';
  if (proposals >= 10 && rep >= 550 && compliance >= 0.8) return 'Specialist';
  if (proposals >= 5 && rep >= 400) return 'Operator';
  return 'Recruit';
}

export function reputation(all: ProposalView[], outcomes: Map<number, boolean | null>): AgentView[] {
  const d = deployment();
  const out: AgentView[] = d.agents.map((a) => {
    const mine = all.filter((p) => p.agent === a.address).sort((x, y) => x.createdAt - y.createdAt);
    const guardianRejects = mine.filter((p) => p.status === 'Rejected' && p.reject !== 'Owner' && p.reject !== 'None').length;
    const ownerRejects = mine.filter((p) => p.reject === 'Owner').length;
    const executed = mine.filter((p) => p.status === 'Executed');
    const finished = executed.filter((p) => p.kind === 'LocalTransfer' || (p.transfer && (p.transfer.state === 'Completed' || p.transfer.state === 'Failed')));
    const success = finished.filter((p) => p.kind === 'LocalTransfer' || (p.transfer?.state === 'Completed' && p.transfer.verified));
    const failures = executed.filter((p) => p.transfer?.state === 'Failed');
    const cited = mine.filter((p) => p.explanation?.assumes && outcomes.get(p.explanation.assumes.marketId) != null);
    const aligned = cited.filter((p) => outcomes.get(p.explanation!.assumes!.marketId) === p.explanation!.assumes!.outcome);
    const hardCaps = mine.filter((p) => HARD_CAP.has(p.reject)).length;
    const pausedTries = mine.filter((p) => p.reject === 'Paused').length;
    const compliance = laplace(mine.length - guardianRejects - 0.5 * ownerRejects, mine.length);
    const executionSuccess = laplace(success.length, finished.length);
    const signalAlignment = laplace(aligned.length, cited.length);
    // Per executed action: local transfers pay no protocol fee (1.0); verified CCTP transfers score
    // 1 − min(1, feeExecuted / 0.1% of amount) from the attested message. Unfinished transfers are excluded.
    const effs = executed.flatMap((p) => {
      if (p.kind === 'LocalTransfer') return [1];
      if (p.transfer?.state === 'Completed' && p.transfer.verified && p.transfer.feeExecuted !== undefined) {
        const fee6 = Number(p.transfer.feeExecuted), amount6 = Number(BigInt(p.transfer.burned) / 10n);
        return [1 - Math.min(1, fee6 / Math.max(1, amount6 * 0.001))];
      }
      return [];
    });
    const costEfficiency = (effs.reduce((a, b) => a + b, 0) + 1) / (effs.length + 2);
    const failureHandling = failures.length ? 1 - failures.filter((p) => !p.transfer?.error).length / failures.length : 1;
    const penalties = 25 * hardCaps + 50 * pausedTries;
    const raw = 1000 * (0.35 * compliance + 0.25 * executionSuccess + 0.2 * signalAlignment + 0.1 * costEfficiency + 0.1 * failureHandling) - penalties;
    const rep = Math.max(0, Math.round(raw));
    const cctpDone = mine.filter((p) => p.transfer?.state === 'Completed' && p.transfer.verified).length;
    const recentHardCap = mine.slice(-20).some((p) => HARD_CAP.has(p.reject));
    const dec = getDb().prepare('SELECT * FROM decisions WHERE agent = ? ORDER BY at DESC LIMIT 1').get(a.address) as { at: number; strategy: string; summary: string; proposal_id: number | null } | undefined;
    const achievements: AchievementView[] = [];
    const firstCctp = mine.find((p) => p.transfer?.state === 'Completed' && p.transfer.verified);
    if (firstCctp?.transfer) achievements.push({ id: 'cctp', name: 'Successful Cross-chain Execution', description: 'A CCTP transfer completed and its destination mint was independently verified.', earnedAt: firstCctp.transfer.updatedAt, evidence: firstCctp.transfer.destTx ?? null });
    if (success.length >= 5 && failures.length === 0 && hardCaps === 0) achievements.push({ id: 'reliable', name: 'Reliable Agent', description: '5+ successful executions with no failures and no hard-cap violations.', earnedAt: success[4]!.executedAt, evidence: success[4]!.txs.find((t) => t.label === 'Executed') ?? null });
    return {
      id: a.id, name: a.name, style: a.style, address: a.address, active: true,
      role: a.style === 'careful'
        ? 'Careful strategist: acts only on fresh, agreeing oracle data and sizes within the owner\'s known caps.'
        : 'Aggressive strategist: acts on weaker signals and sizes for upside; it does not pre-check caps, so the on-chain Guardian often has to stop it.',
      rank: agentRank(rep, mine.length, compliance, cctpDone, recentHardCap), reputation: rep, provisional: mine.length < 5,
      components: { compliance: r2(compliance), executionSuccess: r2(executionSuccess), signalAlignment: r2(signalAlignment), costEfficiency: r2(costEfficiency), failureHandling: r2(failureHandling) },
      penalties,
      stats: { proposals: mine.length, rejectedByGuardian: guardianRejects, rejectedByOwner: ownerRejects, executed: executed.length, completedTransfers: cctpDone, failures: failures.length },
      lastDecision: dec ? { at: dec.at, strategy: dec.strategy, summary: dec.summary, proposalId: dec.proposal_id ?? undefined } : undefined,
      achievements, formula: REPUTATION_FORMULA,
    };
  });
  return out.sort((x, y) => y.reputation - x.reputation);
}

function playerRank(xp: number): Rank {
  if (xp >= 1500) return 'Apex';
  if (xp >= 900) return 'Commander';
  if (xp >= 500) return 'Strategist';
  if (xp >= 250) return 'Specialist';
  if (xp >= 100) return 'Operator';
  return 'Recruit';
}

/**
 * Forecaster XP from arena events:
 *  correct forecast: 10 + round(20 × (1 − share of points on the chosen side)) ; ×0.5 if placed in the last 5% of the window
 *  streak of 3 correct: +15 ; completed mission (forecast in every market, all resolved): +25 ; incorrect: 0
 */
export function forecasters(marketInfo: Map<number, { open: number; close: number; yesPoints: number; noPoints: number; outcome: boolean | null; missionId: number; status: string }>, missionMarkets: Map<number, number[]>, owners: Set<string>, ownerActions: Map<string, { at: number; tx: string; kind: string }[]>): ForecasterView[] {
  // Both arenas: v1 history and v2 rounds (market ids never overlap: v2 starts at 101).
  const d = deployment();
  const arenas = new Set([d.arena, ...(d.arenaV2 ? [d.arenaV2.id] : [])]);
  const evs = events().filter((e) => arenas.has(e.contract));
  const players = new Map<string, { points: number; preds: { market: number; yes: boolean; points: number; at: number; tx: string }[] }>();
  for (const e of evs) {
    if (e.name === 'registered') players.set(String(e.topics[1]), { points: Number(e.data.points), preds: players.get(String(e.topics[1]))?.preds ?? [] });
    // events() is ordered by ledger, so v1 and v2 predictions merge chronologically.
    if (e.name === 'predicted') {
      const p = players.get(String(e.topics[2])) ?? { points: 0, preds: [] };
      p.preds.push({ market: Number(e.topics[1]), yes: Boolean(e.data.yes), points: Number(e.data.points), at: e.closed_at, tx: e.tx_hash });
      players.set(String(e.topics[2]), p);
    }
  }
  const out: ForecasterView[] = [];
  for (const [address, p] of players) {
    let xp = 0, correct = 0, resolved = 0, streak = 0, best = 0;
    let consistentAt: { at: number; tx: string } | null = null;
    const achievements: AchievementView[] = [];
    for (const pr of p.preds.sort((a, b) => a.at - b.at)) {
      const m = marketInfo.get(pr.market);
      if (!m || m.status !== 'Resolved' || m.outcome == null) continue;
      resolved++;
      if (pr.yes === m.outcome) {
        correct++; streak++;
        const total = m.yesPoints + m.noPoints;
        const sideShare = total ? (pr.yes ? m.yesPoints : m.noPoints) / total : 1;
        let gain = 10 + Math.round(20 * (1 - sideShare));
        const late = pr.at > m.close - (m.close - m.open) * 0.05;
        if (late) gain = Math.round(gain * 0.5);
        xp += gain;
        if (streak % 3 === 0) xp += 15;
        if (correct === 1) achievements.push({ id: 'first', name: 'First Accurate Forecast', description: 'First forecast confirmed correct by oracle resolution.', earnedAt: pr.at, evidence: { chain: 'stellar', hash: pr.tx, url: `https://stellar.expert/explorer/testnet/tx/${pr.tx}` } });
        if (streak === 3) achievements.push({ id: 'streak', name: 'Streak Builder', description: 'Three correct forecasts in a row.', earnedAt: pr.at, evidence: { chain: 'stellar', hash: pr.tx, url: `https://stellar.expert/explorer/testnet/tx/${pr.tx}` } });
      } else streak = 0;
      best = Math.max(best, streak);
      // Consistent Forecaster: first moment with >= 5 resolved and >= 60% accuracy (dated by that forecast).
      if (!consistentAt && resolved >= 5 && correct / resolved >= 0.6) consistentAt = { at: pr.at, tx: pr.tx };
    }
    // Missions completed / perfect missions
    for (const [, mids] of missionMarkets) {
      if (mids.length === 0) continue;
      const mine = mids.map((id) => p.preds.find((x) => x.market === id));
      const allResolved = mids.every((id) => marketInfo.get(id)?.status === 'Resolved');
      if (mine.every(Boolean) && allResolved) {
        xp += 25;
        const perfect = mids.length >= 2 && mids.every((id, i) => mine[i]!.yes === marketInfo.get(id)!.outcome);
        if (perfect && !achievements.some((a) => a.id === 'perfect')) {
          const last = mine.reduce((a, b) => (b!.at > a!.at ? b : a))!;
          achievements.push({ id: 'perfect', name: 'Perfect Mission', description: 'Every forecast in a multi-market mission was correct (oracle-resolved).', earnedAt: last.at, evidence: { chain: 'stellar', hash: last.tx, url: `https://stellar.expert/explorer/testnet/tx/${last.tx}` } });
        }
      }
    }
    const accuracy = resolved >= 5 ? Math.round((correct / resolved) * 1000) / 10 : null;
    if (consistentAt) achievements.push({ id: 'consistent', name: 'Consistent Forecaster', description: '5+ resolved forecasts with at least 60% accuracy.', earnedAt: consistentAt.at, evidence: { chain: 'stellar', hash: consistentAt.tx, url: `https://stellar.expert/explorer/testnet/tx/${consistentAt.tx}` } });
    if (owners.has(address)) for (const a of ownerActions.get(address) ?? []) {
      const name = a.kind === 'reject' ? 'Risk Defender' : 'Policy Guardian';
      if (!achievements.some((x) => x.name === name)) achievements.push({ id: a.kind, name, description: a.kind === 'reject' ? 'Rejected an agent proposal or paused the treasury.' : 'Your on-chain policy stopped an unsafe agent proposal.', earnedAt: a.at, evidence: { chain: 'stellar', hash: a.tx, url: `https://stellar.expert/explorer/testnet/tx/${a.tx}` } });
    }
    out.push({ address, xp, rank: playerRank(xp), points: 0, resolved, correct, accuracy, streak: best, achievements, provisional: resolved < 5 });
  }
  // Ranked by XP earned from oracle-resolved forecasts only; players with no resolved forecast sort last
  // (registering accounts alone never earns XP).
  out.sort((a, b) => b.xp - a.xp || b.resolved - a.resolved);
  // Apex = >= 1500 XP AND top of the board (gamification-system.md); others at that XP stay Commander.
  out.forEach((f, i) => { if (f.rank === 'Apex' && i > 0) f.rank = 'Commander'; });
  return out;
}
