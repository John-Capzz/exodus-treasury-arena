import { ensureTreasury, proposalDetail } from '@exodus-arena/core/api';
import { handle, intParam } from '../../_lib/respond';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const treasury = await ensureTreasury(new URL(req.url).searchParams.get('treasury'));
    return proposalDetail(treasury, intParam((await ctx.params).id, 'id'));
  });
}
