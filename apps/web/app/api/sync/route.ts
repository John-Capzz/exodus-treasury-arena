import { sync } from '@exodus-arena/core/api';
import { handle, rateLimit } from '../_lib/respond';

export async function POST() {
  return handle(async () => {
    rateLimit('sync', 3);
    return sync();
  });
}
