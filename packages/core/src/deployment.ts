import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { repoRoot } from './paths.ts';

export type AgentConfig = { id: string; name: string; address: string; identity: string; style: 'careful' | 'aggressive' };
export type Deployment = {
  network: 'testnet';
  deployedAt: string;
  wasmHashes: { treasury: string; arena: string };
  arena: string;
  arenaAdmin: string;
  treasuries: { id: string; name: string; owner: string }[];
  agents: AgentConfig[];
  baseRecipient: string;
  deployTxs: Record<string, string>;
};

let cached: Deployment | null = null;
export function deployment(): Deployment {
  if (!cached) cached = JSON.parse(readFileSync(resolve(repoRoot(), 'config/testnet.json'), 'utf8')) as Deployment;
  return cached;
}
