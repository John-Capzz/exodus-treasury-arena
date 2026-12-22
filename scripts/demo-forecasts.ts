// Places real testnet forecasts from local test identities (virtual points only).
// Usage: npx tsx scripts/demo-forecasts.ts <identity> <market>:<yes|no>:<points> [...]
import { arenaClient, write } from '@exodus-arena/core/chain';
import { deployment } from '@exodus-arena/core/deployment';
import { stellarKeypair } from '@exodus-arena/core/keys';

const [identity, ...picks] = process.argv.slice(2);
if (!identity || picks.length === 0) throw new Error('usage: demo-forecasts <identity> <market>:<yes|no>:<points> ...');
const kp = stellarKeypair(identity);
const player = kp.publicKey();
const c = arenaClient(deployment().arena, kp);
try {
  const r = await write(c, 'register', { player });
  console.log('registered', player, r.hash);
} catch (e) {
  console.log('register skipped:', (e as Error).message.split('\n')[0]);
}
for (const p of picks) {
  const [m, side, points] = p.split(':');
  const r = await write(c, 'predict', { player, market: BigInt(m!), yes: side === 'yes', points: BigInt(points!) });
  console.log(`predicted market ${m} ${side} ${points}`, r.hash);
}
