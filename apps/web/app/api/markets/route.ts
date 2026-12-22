import { HttpError, markets } from '@exodus-arena/core/api';
import { createMarket } from '@exodus-arena/core/admin';
import { indexOnce } from '@exodus-arena/core/indexer';
import { body, handle, rateLimit, requirePrivileged } from '../_lib/respond';

export async function GET(req: Request) {
  return handle(async () => markets(new URL(req.url).searchParams.get('player') ?? undefined));
}

type NewMarketBody = { asset?: string; comparator?: 'Above' | 'Below'; strikeUsd?: number; closeInMinutes?: number; resolveInMinutes?: number; missionId?: number; question?: string };

/**
 * Creates an oracle-resolved market (arena admin = EXODUS deployer key, testnet only).
 * Bounded inputs so a public demo cannot spam or create unresolvable markets.
 */
export async function POST(req: Request) {
  return handle(async () => {
    requirePrivileged(req);
    rateLimit('create-market', 30);
    const b = await body<NewMarketBody>(req);
    const asset = String(b.asset ?? '').toUpperCase();
    if (!['ETH', 'BTC', 'XLM'].includes(asset)) throw new HttpError(400, 'asset must be ETH, BTC or XLM');
    const comparator = b.comparator === 'Below' ? 'Below' : 'Above';
    const close = Number(b.closeInMinutes), resolve = Number(b.resolveInMinutes);
    if (!(close >= 5 && close <= 24 * 60)) throw new HttpError(400, 'closeInMinutes must be 5–1440');
    if (!(resolve >= close && resolve <= close + 6 * 60)) throw new HttpError(400, 'resolveInMinutes must be at least closeInMinutes and at most 6h later');
    const strike = Number(b.strikeUsd);
    if (!(strike > 0)) throw new HttpError(400, 'strikeUsd must be positive');
    const missionId = Number(b.missionId ?? 1);
    const now = Math.floor(Date.now() / 1000);
    const question = b.question?.trim() || `Will ${asset} be ${comparator.toLowerCase()} $${strike} in ${resolve} minutes?`;
    const r = await createMarket({ missionId, question, asset, strikeUsd: strike, comparator, open: now, close: now + close * 60, resolveAt: now + resolve * 60, requireTwoSources: asset !== 'XLM' });
    await indexOnce().catch(() => 0);
    return { marketId: r.id, tx: r.hash };
  });
}
