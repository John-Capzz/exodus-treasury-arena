// Smoke test of the API facade against live testnet (read-only).
import { agentsView, auditEvents, leaderboard, marketDetail, overview, proposalDetail, publicConfig } from '@exodus-arena/core/api';
import { indexOnce } from '@exodus-arena/core/indexer';
import { toJson } from '@exodus-arena/core/json';

const t0 = Date.now();
console.log('indexed', await indexOnce());
const cfg = publicConfig();
const ov = await overview(cfg.treasuries[0]!.id);
console.log('overview', { ms: Date.now() - t0, rpc: ov.network, alerts: ov.alerts, pending: ov.pending.length, recent: ov.recentProposals.map((p) => [p.id, p.agentName, p.status, p.reject, p.explanationVerified]), transfers: ov.transfers.length, markets: ov.markets.map((m) => [m.id, m.status, m.stats.pointsYesPct, m.live.length]), missions: ov.missions.map((m) => [m.id, m.title, m.marketIds]), signals: ov.signals.length, relayer: ov.relayer });
console.log('agents', toJson((await agentsView()).map((a) => ({ name: a.name, rep: a.reputation, rank: a.rank, prov: a.provisional, c: a.components, pen: a.penalties, stats: a.stats, last: a.lastDecision?.summary }))));
const lb = await leaderboard();
console.log('forecasters', toJson(lb.forecasters));
console.log('market1', toJson((await marketDetail(1)).trail.map((e) => [e.type, e.title])));
console.log('proposal1', toJson((await proposalDetail(cfg.treasuries[0]!.id, 1)).proposal.explanation?.summary));
console.log('audit', auditEvents().slice(0, 6).map((e) => `${e.type}: ${e.title}`));
console.log('total ms', Date.now() - t0);
