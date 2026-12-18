import { sync } from '@orbit/core/api';
import { handle } from '../_lib/respond';

export async function POST() {
  return handle(async () => sync());
}
