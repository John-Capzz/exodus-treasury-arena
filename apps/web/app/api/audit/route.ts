import { auditEvents } from '@exodus-arena/core/api';
import { handle } from '../_lib/respond';

export async function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const limit = Math.min(500, Math.max(1, Number(q.get('limit') ?? 100) || 100));
    return auditEvents(q.get('treasury') ?? undefined).slice(0, limit);
  });
}
