import { ensureTreasury, treasuryView } from '@orbit/core/api';
import { indexOnce } from '@orbit/core/indexer';
import { body, handle, rateLimit } from '../_lib/respond';

/** Register a treasury the user deployed from their wallet (verified on-chain before indexing). */
export async function POST(req: Request) {
  return handle(async () => {
    rateLimit('register-treasury', 10);
    const b = await body<{ id?: string }>(req);
    const id = await ensureTreasury(b.id);
    await indexOnce().catch(() => 0);
    return treasuryView(id);
  });
}
