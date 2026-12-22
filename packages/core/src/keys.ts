/**
 * Testnet-only key loading. Secrets are never logged.
 * Stellar: env var (e.g. EXODUS_AGENT_SECRET) or a Stellar CLI identity
 *   (`stellar keys generate <name>`), resolved via `stellar keys secret`.
 * EVM: env EVM_RELAYER_PRIVATE_KEY or ~/.orbit/evm-relayer.key (outside the repo).
 */
import { Keypair } from '@stellar/stellar-sdk';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const cache = new Map<string, Keypair>();

export function stellarKeypair(identity: string, envVar?: string): Keypair {
  const hit = cache.get(identity);
  if (hit) return hit;
  const fromEnv = envVar ? process.env[envVar] : undefined;
  let secret = fromEnv?.trim();
  if (!secret) {
    try {
      secret = execFileSync('stellar', ['keys', 'secret', identity], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
      throw new Error(`No key for "${identity}". Set ${envVar ?? 'an env var'} or run: stellar keys generate ${identity} --network testnet --fund`);
    }
  }
  const kp = Keypair.fromSecret(secret);
  cache.set(identity, kp);
  return kp;
}

export function stellarAddress(identity: string, envVar?: string): string {
  return stellarKeypair(identity, envVar).publicKey();
}

export function evmRelayerKey(): `0x${string}` {
  const env = process.env.EVM_RELAYER_PRIVATE_KEY?.trim();
  if (env) return env as `0x${string}`;
  const file = join((process.env.EXODUS_KEYS_DIR ?? process.env.ORBIT_KEYS_DIR) ?? join(homedir(), '.orbit'), 'evm-relayer.key');
  if (!existsSync(file)) throw new Error('No EVM relayer key. Run: npx tsx scripts/gen-evm-key.ts');
  return readFileSync(file, 'utf8').trim() as `0x${string}`;
}
