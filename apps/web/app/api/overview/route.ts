import { ensureTreasury, overview } from '@orbit/core/api';
import { handle } from '../_lib/respond';

export async function GET(req: Request) {
  return handle(async () => overview(await ensureTreasury(new URL(req.url).searchParams.get('treasury'))));
}
