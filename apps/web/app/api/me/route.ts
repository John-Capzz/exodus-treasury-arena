import { HttpError, me } from '@exodus-arena/core/api';
import { handle } from '../_lib/respond';

export async function GET(req: Request) {
  return handle(async () => {
    const a = new URL(req.url).searchParams.get('address');
    if (!a) throw new HttpError(400, 'address is required');
    return me(a);
  });
}
