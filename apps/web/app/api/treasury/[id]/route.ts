import { ensureTreasury, treasuryView } from '@exodus-arena/core/api';
import { handle } from '../../_lib/respond';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => treasuryView(await ensureTreasury((await ctx.params).id)));
}
