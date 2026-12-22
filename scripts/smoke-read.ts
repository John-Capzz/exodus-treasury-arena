import { arenaClient, read, treasuryClient } from '@exodus-arena/core/chain';
import { deployment } from '@exodus-arena/core/deployment';
const d = deployment();
const t = treasuryClient(d.treasuries[0]!.id);
console.log('policy', await read(t, 'policy'));
console.log('recipients', await read(t, 'recipients'));
console.log('next_id', await read(t, 'next_id'), 'paused', await read(t, 'paused'), 'balance', await read(t, 'balance'));
const a = arenaClient(d.arena);
console.log('counts', await read(a, 'counts'));
