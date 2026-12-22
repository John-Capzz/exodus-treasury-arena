import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/** Walk up from cwd to the monorepo root (the folder containing config/ and contracts/, or config/testnet.json). */
export function repoRoot(): string {
  const root = process.env.EXODUS_ROOT ?? process.env.ORBIT_ROOT;
  if (root) return root;
  let d = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (existsSync(resolve(d, 'contracts')) && existsSync(resolve(d, 'packages'))) return d;
    // Serverless bundles (Vercel) ship only traced files: config/testnet.json marks the root there.
    if (existsSync(resolve(d, 'config/testnet.json'))) return d;
    d = dirname(d);
  }
  return process.cwd();
}
