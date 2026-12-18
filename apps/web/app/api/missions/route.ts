import { allProposals, missions } from '@orbit/core/api';
import { handle } from '../_lib/respond';

export async function GET() {
  return handle(async () => missions(await allProposals()));
}
