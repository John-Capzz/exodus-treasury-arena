import { allTransfers } from '@exodus-arena/core/api';
import { handle } from '../_lib/respond';

/** Without ?treasury, returns every tracked transfer (including the Phase 1 probe burn). */
export async function GET(req: Request) {
  return handle(async () => allTransfers(new URL(req.url).searchParams.get('treasury') ?? undefined));
}
