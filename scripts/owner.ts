// Owner actions with the local TESTNET owner identity (the UI does the same via the owner's wallet).
// Usage: npx tsx scripts/owner.ts approve|reject <proposalId> | pause | unpause   [treasuryId]
import { treasuryClient, write } from '@exodus-arena/core/chain';
import { deployment } from '@exodus-arena/core/deployment';
import { stellarKeypair } from '@exodus-arena/core/keys';

const [action, arg, tArg] = process.argv.slice(2);
const treasury = (action === 'pause' || action === 'unpause' ? arg : tArg) ?? deployment().treasuries[0]!.id;
const c = treasuryClient(treasury, stellarKeypair('orbit-owner'));
if (action === 'approve' || action === 'reject') console.log(action, arg, (await write(c, action, { id: BigInt(arg!) })).hash);
else if (action === 'pause' || action === 'unpause') console.log(action, (await write(c, action)).hash);
else throw new Error('usage: owner.ts approve|reject <id> | pause | unpause');
