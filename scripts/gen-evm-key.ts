// Generates a TESTNET-ONLY EVM key for the CCTP relayer, stored outside the repo.
// Prints only the address. Never commit or share the key file.
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const dir = (process.env.EXODUS_KEYS_DIR ?? process.env.ORBIT_KEYS_DIR) ?? join(homedir(), '.orbit');
const file = join(dir, 'evm-relayer.key');
mkdirSync(dir, { recursive: true });
if (!existsSync(file)) writeFileSync(file, generatePrivateKey(), { mode: 0o600 });
const pk = readFileSync(file, 'utf8').trim() as `0x${string}`;
console.log('EVM relayer address (testnet only):', privateKeyToAccount(pk).address);
