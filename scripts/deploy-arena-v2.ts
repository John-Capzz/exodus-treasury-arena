/**
 * One-time Testnet deploy of EXODUS Arena v2 (recurring rounds). v1 stays deployed as evidence.
 * Signs with the local Stellar CLI identity `orbit-deployer` (arena admin). Testnet only.
 * Records every tx hash under `arenaV2` in config/testnet.json.
 *   npx tsx scripts/deploy-arena-v2.ts
 * After this, nobody needs the admin key for day-to-day play: any account may open the next
 * round of a published template, and resolution is permissionless.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { ORACLES } from '@exodus-arena/core/config';
import { arenaV2Client, write } from '@exodus-arena/core/chain';
import { stellarKeypair } from '@exodus-arena/core/keys';
import type { ArenaV2Deployment, ArenaV2Template } from '@exodus-arena/core/deployment';

const NET = ['--network', 'testnet'];
const txs: Record<string, string> = {};
const W = 'contracts/target/wasm32v1-none/release/orbit_arena_v2.wasm';
const CFG = 'config/testnet.json';

function stellar(args: string[]) {
  const r = spawnSync('stellar', args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`stellar ${args.slice(0, 3).join(' ')} failed:\n${r.stderr}`);
  return r;
}
function cliTx(label: string, args: string[]): string {
  const r = stellar(args);
  const m = /Signing transaction: ([0-9a-f]{64})/.exec(r.stderr);
  if (m) txs[label] = m[1]!;
  console.log(`  ${label}${m ? `  tx ${m[1]}` : ''}`);
  return r.stdout.trim().split('\n').pop() ?? '';
}

const cfg = JSON.parse(readFileSync(CFG, 'utf8'));
if (cfg.arenaV2) throw new Error('arenaV2 already recorded in config/testnet.json; refusing to deploy twice');

const deployerKp = stellarKeypair('orbit-deployer');
const deployer = deployerKp.publicKey();

console.log('Uploading Arena v2 wasm…');
const wasmHash = cliTx('upload_arena_v2_wasm', ['contract', 'upload', '--wasm', W, '--source', 'orbit-deployer', ...NET]);
console.log('Deploying Arena v2…');
const id = cliTx('deploy_arena_v2', ['contract', 'deploy', '--wasm-hash', wasmHash, '--source', 'orbit-deployer', ...NET, '--',
  '--admin', deployer, '--reflector', ORACLES.reflectorPulse]);
for (const [sym, feed] of Object.entries(ORACLES.redstone)) {
  cliTx(`arena_v2_set_redstone_${sym}`, ['contract', 'invoke', '--id', id, '--source', 'orbit-deployer', ...NET, '--',
    'set_redstone_feed', '--asset', sym, '--feed', feed]);
}

const admin = arenaV2Client(id, deployerKp);
const KINDS = ['MarketForecast', 'TreasuryStrategy', 'CrossChainExecution', 'AgentReliability', 'RiskManagement'];
const start = Math.floor(Date.now() / 1000) - 60;
const END = 1_801_353_600; // 2027-01-31T00:00:00Z

const missionDefs = [
  { slug: 'eth-price', title: 'ETH Price Challenge', kind: 'MarketForecast' },
  { slug: 'btc-direction', title: 'Bitcoin Direction Challenge', kind: 'MarketForecast' },
  { slug: 'stellar-market', title: 'Stellar Market Challenge', kind: 'MarketForecast' },
  { slug: 'cross-chain-strategy', title: 'Cross-chain Strategy Challenge', kind: 'CrossChainExecution' },
  { slug: 'treasury-risk', title: 'Treasury Risk Challenge', kind: 'RiskManagement' },
];
const missions: ArenaV2Deployment['missions'] = [];
for (const m of missionDefs) {
  const r = await write<bigint>(admin, 'create_mission', { title: m.title, kind: KINDS.indexOf(m.kind), start: BigInt(start), end: BigInt(END) });
  txs[`mission_${m.slug}`] = r.hash;
  missions.push({ id: Number(r.result), ...m });
  console.log(`  mission ${r.result} ${m.title}  tx ${r.hash}`);
}
const mid = (slug: string) => missions.find((m) => m.slug === slug)!.id;

const MIN = 60, H = 3600;
const templateDefs: (Omit<ArenaV2Template, 'id' | 'missionId'> & { mission: string; question: string; reward: number; skew: number })[] = [
  { mission: 'eth-price', asset: 'ETH', label: 'ETH Sprint', length: 'short', durationSecs: 30 * MIN, requireTwoSources: false, reward: 10, skew: H,
    question: 'Will ETH/USD finish above its opening reference 30 minutes after opening?' },
  { mission: 'stellar-market', asset: 'XLM', label: 'XLM Session', length: 'medium', durationSecs: 2 * H, requireTwoSources: false, reward: 20, skew: H,
    question: 'Will XLM/USD finish above its opening reference 2 hours after opening?' },
  { mission: 'btc-direction', asset: 'BTC', label: 'BTC Direction', length: 'medium', durationSecs: 4 * H, requireTwoSources: false, reward: 25, skew: H,
    question: 'Will BTC/USD finish above its opening reference 4 hours after opening?' },
  // RedStone testnet feeds update every few hours (measured ages 2–3 h on 2026-12-20), so the
  // two-source daily round accepts a RedStone value written within 6 h of the observation time.
  { mission: 'eth-price', asset: 'ETH', label: 'ETH Daily (two oracles)', length: 'long', durationSecs: 24 * H, requireTwoSources: true, reward: 40, skew: 6 * H,
    question: 'Will ETH/USD finish above its opening reference 24 hours after opening? (Reflector + RedStone must agree)' },
];
const templates: ArenaV2Template[] = [];
for (const t of templateDefs) {
  const spec = {
    mission_id: BigInt(mid(t.mission)), question: t.question, asset: t.asset, comparator: 0,
    duration_secs: BigInt(t.durationSecs), max_open_age_secs: 900n, max_staleness_secs: 600n,
    max_skew_secs: BigInt(t.skew), tolerance_bps: 100, require_two_sources: t.requireTwoSources, reward_points: t.reward,
  };
  const r = await write<number>(admin, 'publish_template', { spec });
  txs[`template_${t.label.replace(/\W+/g, '_').toLowerCase()}`] = r.hash;
  templates.push({ id: Number(r.result), missionId: mid(t.mission), asset: t.asset, label: t.label, durationSecs: t.durationSecs, requireTwoSources: t.requireTwoSources, length: t.length });
  console.log(`  template ${r.result} ${t.label}  tx ${r.hash}`);
}

cfg.arenaV2 = { id, admin: deployer, wasmHash, deployedAt: new Date().toISOString(), missions, templates, deployTxs: txs } satisfies ArenaV2Deployment;
writeFileSync(CFG, JSON.stringify(cfg, null, 2) + '\n');
console.log(`wrote ${CFG}`);
