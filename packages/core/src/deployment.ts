import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { repoRoot } from './paths.ts';

export type AgentConfig = { id: string; name: string; address: string; identity: string; style: 'careful' | 'aggressive' };
export type ArenaV2Template = {
  id: number; missionId: number; asset: string; label: string; durationSecs: number;
  requireTwoSources: boolean; length: 'short' | 'medium' | 'long';
};
export type ArenaV2Deployment = {
  id: string;
  admin: string;
  wasmHash: string;
  deployedAt: string;
  missions: { id: number; slug: string; title: string; kind: string }[];
  templates: ArenaV2Template[];
  deployTxs: Record<string, string>;
};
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
  /** Arena v2 (recurring rounds). v1 `arena` stays as historical evidence. */
  arenaV2?: ArenaV2Deployment;
};

let cached: Deployment | null = null;
export function deployment(): Deployment {
  if (!cached) cached = JSON.parse(readFileSync(resolve(repoRoot(), 'config/testnet.json'), 'utf8')) as Deployment;
  return cached;
}
