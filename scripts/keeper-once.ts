// One permissionless keeper pass for Arena v2: opens the next round of each template and settles due
// rounds. Signs with a throwaway Friendbot-funded account (no admin, owner or agent rights).
//   npx tsx scripts/keeper-once.ts
import { keepArena, keeperAddress } from '@exodus-arena/core/keeper';

const r = await keepArena({ log: (m) => console.log('[keeper]', m) });
console.log(JSON.stringify({ keeper: keeperAddress(), ...r }, null, 2));
