import { ensureTreasury, proposalDetail } from '@exodus-arena/core/api';
import { executeProposal } from '@exodus-arena/core/agents';
import { indexOnce } from '@exodus-arena/core/indexer';
import { body, handle, intParam, rateLimit, requirePrivileged } from '../../../_lib/respond';

/**
 * Executor: executes an Approved proposal with the proposing agent's key. The contract
 * re-runs the Guardian at execution time and refuses double execution, so this endpoint
 * cannot move funds that the owner's on-chain policy has not allowed.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    requirePrivileged(req);
    const b = await body<{ treasury?: string }>(req);
    const treasury = await ensureTreasury(b.treasury);
    const id = intParam((await ctx.params).id, 'id');
    rateLimit(`execute:${treasury}:${id}`, 15);
    const r = await executeProposal(treasury, id);
    await indexOnce().catch(() => 0);
    return { ...r, proposal: (await proposalDetail(treasury, id)).proposal };
  });
}
