import { marketDetail } from '@exodus-arena/core/api';
import { handle, intParam } from '../../_lib/respond';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => marketDetail(intParam((await ctx.params).id, 'id'), new URL(req.url).searchParams.get('player') ?? undefined));
}
