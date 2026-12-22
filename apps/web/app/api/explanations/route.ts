import { HttpError, ensureTreasury } from '@exodus-arena/core/api';
import { storeVerifiedExplanation } from '@exodus-arena/core/agents';
import { body, handle, intParam, rateLimit } from '../_lib/respond';

/**
 * Publish the reasoning behind a wallet-signed proposal. Not privileged and keyless: the text is
 * stored only if its sha256 equals the proposal's on-chain reason_hash (verified against chain state).
 */
export async function POST(req: Request) {
  return handle(async () => {
    rateLimit('explanations', 2);
    const b = await body<{ treasury?: string; id?: number; explanation?: unknown }>(req);
    const treasury = await ensureTreasury(b.treasury);
    const id = intParam(String(b.id ?? ''), 'id');
    try {
      return await storeVerifiedExplanation(treasury, id, b.explanation);
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message.split('\n')[0]! : String(e));
    }
  });
}
