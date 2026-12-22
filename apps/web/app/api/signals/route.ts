import { recentSignals } from '@exodus-arena/core/api';
import { handle } from '../_lib/respond';

export async function GET() {
  return handle(async () => recentSignals(50));
}
