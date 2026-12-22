import { ensureTreasury, HttpError } from '@exodus-arena/core/api';
import { planForTreasury } from '@exodus-arena/core/agents';
import { body, handle, rateLimit } from '../../_lib/respond';

/**
 * Keyless agent plan for a user's own treasury: Scout → Strategist → Guardian dry-run (simulation).
 * Signs nothing and stores nothing. The browser signs `propose` with the user's own agent key.
 */
export async function POST(req: Request) {
  return handle(async () => {
    rateLimit('agent-plan', 3);
    const b = await body<{ treasury?: string; agent?: string; persona?: string; asset?: string; missionId?: number }>(req);
    const treasury = await ensureTreasury(b.treasury);
    const persona = b.persona === 'aggressive' ? 'aggressive' : 'careful';
    try {
      return await planForTreasury({ treasury, agent: String(b.agent ?? ''), persona, asset: b.asset, missionId: Number(b.missionId ?? 0) || undefined });
    } catch (e) {
      const msg = e instanceof Error ? e.message.split('\n')[0]! : String(e);
      if (/must be/.test(msg)) throw new HttpError(400, msg);
      throw e;
    }
  });
}
