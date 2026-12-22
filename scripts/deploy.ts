/**
 * Deploys EXODUS to Stellar Testnet with the Stellar CLI and records every tx hash.
 * Uses CLI identities (stellar keys): orbit-deployer (arena admin), orbit-owner
 * (treasury owner), orbit-agent / orbit-agent-b (agents). Testnet only.
 *   npx tsx scripts/deploy.ts            # full deploy
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { CCTP, ORACLES, USDC } from '@exodus-arena/core/config';
import { evmAddressToBytes32 } from '@exodus-arena/core/cctp/encoding';
import { relayerAccount } from '@exodus-arena/core/cctp/evm';

const NET = ['--network', 'testnet'];
const txs: Record<string, string> = {};

function stellar(args: string[]) {
  const r = spawnSync('stellar', args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`stellar ${args.slice(0, 3).join(' ')} failed:\n${r.stderr}`);
  return r;
}
/** Run a CLI command, recording the signed tx hash (printed on stderr) under `label`. */
function cliTx(label: string, args: string[]): string {
  const r = stellar(args);
  const m = /Signing transaction: ([0-9a-f]{64})/.exec(r.stderr);
  if (m) txs[label] = m[1]!;
  console.log(`  ${label}${m ? `  tx ${m[1]}` : ''}`);
  return r.stdout.trim().split('\n').pop() ?? '';
}
const addr = (id: string) => stellar(['keys', 'address', id]).stdout.trim();

const W = 'contracts/target/wasm32v1-none/release';
const deployer = addr('orbit-deployer');
const owner = addr('orbit-owner');
const agentA = addr('orbit-agent');
const agentB = addr('orbit-agent-b');
const evmRecipient = relayerAccount().address;
const USDC_UNIT = 10_000_000n;

console.log('Uploading wasm…');
const treasuryHash = cliTx('upload_treasury_wasm', ['contract', 'upload', '--wasm', `${W}/orbit_treasury.wasm`, '--source', 'orbit-deployer', ...NET]);
const arenaHash = cliTx('upload_arena_wasm', ['contract', 'upload', '--wasm', `${W}/orbit_arena.wasm`, '--source', 'orbit-deployer', ...NET]);

console.log('Deploying arena…');
const arena = cliTx('deploy_arena', ['contract', 'deploy', '--wasm-hash', arenaHash, '--source', 'orbit-deployer', ...NET, '--',
  '--admin', deployer, '--reflector', ORACLES.reflectorPulse]);
for (const [sym, feed] of Object.entries(ORACLES.redstone)) {
  cliTx(`arena_set_redstone_${sym}`, ['contract', 'invoke', '--id', arena, '--source', 'orbit-deployer', ...NET, '--',
    'set_redstone_feed', '--asset', sym, '--feed', feed]);
}

console.log('Deploying demo treasury…');
const policy = {
  max_per_tx: (10n * USDC_UNIT).toString(),
  daily_limit: (25n * USDC_UNIT).toString(),
  approval_threshold: (5n * USDC_UNIT).toString(),
  allowed_assets: [USDC.sac],
  allowed_domains: [27, 6],
  min_interval_secs: 60,
  max_fee: '0',
  proposal_ttl_secs: 86_400,
};
const treasury = cliTx('deploy_treasury', ['contract', 'deploy', '--wasm-hash', treasuryHash, '--source', 'orbit-owner', ...NET, '--',
  '--owner', owner, '--usdc', USDC.sac, '--cctp_tmm', CCTP.tokenMessengerMinter, '--name', 'EXODUS Demo Treasury',
  '--policy', JSON.stringify(policy)]);
const inv = (label: string, fn: string, ...a: string[]) =>
  cliTx(label, ['contract', 'invoke', '--id', treasury, '--source', 'orbit-owner', ...NET, '--', fn, ...a]);
inv('set_agent_scout_strategist', 'set_agent', '--agent', agentA, '--active', 'true');
inv('set_agent_aggressive', 'set_agent', '--agent', agentB, '--active', 'true');
inv('set_recipient_base', 'set_recipient', '--recipient', JSON.stringify({ Remote: [6, evmAddressToBytes32(evmRecipient).toString('hex')] }), '--allowed', 'true');
inv('set_recipient_local_owner', 'set_recipient', '--recipient', JSON.stringify({ Stellar: owner }), '--allowed', 'true');
cliTx('fund_treasury_60_usdc', ['contract', 'invoke', '--id', USDC.sac, '--source', 'orbit-owner', ...NET, '--',
  'transfer', '--from', owner, '--to', treasury, '--amount', (60n * USDC_UNIT).toString()]);

const cfg = {
  network: 'testnet',
  deployedAt: new Date().toISOString(),
  wasmHashes: { treasury: treasuryHash, arena: arenaHash },
  arena,
  arenaAdmin: deployer,
  treasuries: [{ id: treasury, name: 'EXODUS Demo Treasury', owner }],
  agents: [
    { id: 'careful', name: 'Vega', address: agentA, identity: 'orbit-agent', style: 'careful' },
    { id: 'aggressive', name: 'Rigel', address: agentB, identity: 'orbit-agent-b', style: 'aggressive' },
  ],
  baseRecipient: evmRecipient,
  deployTxs: txs,
};
mkdirSync('config', { recursive: true });
writeFileSync('config/testnet.json', JSON.stringify(cfg, null, 2) + '\n');
console.log('wrote config/testnet.json');
