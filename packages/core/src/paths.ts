import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/** Walk up from cwd to the monorepo root (the folder containing config/ and contracts/). */
export function repoRoot(): string {
  if (process.env.ORBIT_ROOT) return process.env.ORBIT_ROOT;
  let d = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (existsSync(resolve(d, 'contracts')) && existsSync(resolve(d, 'packages'))) return d;
    d = dirname(d);
  }
  return process.cwd();
}
