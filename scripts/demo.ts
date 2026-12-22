// One command: starts the EXODUS worker (indexer, relayer, resolver, executor, agents) and the Next.js app.
// Usage: npm run demo   (production build)   |   npm run dev   (Next dev server)
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const dev = process.argv.includes('--dev');
const port = process.env.PORT ?? '3100';
// Loopback only by default: privileged API routes sign with server-held testnet keys.
const host = (process.env.EXODUS_HOST ?? process.env.ORBIT_HOST) ?? '127.0.0.1';
const isWin = process.platform === 'win32';
const procs: ChildProcess[] = [];

function run(name: string, cmd: string, args: string[], cwd = root) {
  const p = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], shell: isWin, env: process.env });
  const prefix = (d: Buffer) => d.toString().split(/\r?\n/).filter(Boolean).forEach((l) => console.log(`[${name}] ${l}`));
  p.stdout!.on('data', prefix);
  p.stderr!.on('data', prefix);
  p.on('exit', (code) => { console.log(`[${name}] exited (${code})`); shutdown(code ?? 0); });
  procs.push(p);
  return p;
}

function shutdown(code: number) {
  for (const p of procs) if (p.exitCode === null) p.kill();
  process.exit(code);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

if (!existsSync(join(root, 'config', 'testnet.json'))) {
  console.error('config/testnet.json missing: run `npm run deploy` first (see README).');
  process.exit(1);
}

const web = join(root, 'apps', 'web');
const npx = isWin ? 'npx.cmd' : 'npx';
run('worker', npx, ['tsx', 'scripts/worker.ts']);
if (dev) run('web', npx, ['next', 'dev', '-p', port, '-H', host], web);
else if (existsSync(join(web, '.next', 'BUILD_ID'))) run('web', npx, ['next', 'start', '-p', port, '-H', host], web);
else {
  console.log('[demo] building the web app once (next build)…');
  const b = spawn(npx, ['next', 'build'], { cwd: web, stdio: 'inherit', shell: isWin });
  b.on('exit', (code) => (code === 0 ? run('web', npx, ['next', 'start', '-p', port, '-H', host], web) : shutdown(code ?? 1)));
}
console.log(`[demo] EXODUS on http://${host === '127.0.0.1' ? 'localhost' : host}:${port}  (Stellar testnet; Ctrl+C to stop)`);
