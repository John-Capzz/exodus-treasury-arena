import { ensureTreasury, proposals } from '@exodus-arena/core/api';
import { handle } from '../_lib/respond';

export async function GET(req: Request) {
  return handle(async () => proposals(await ensureTreasury(new URL(req.url).searchParams.get('treasury'))));
}
