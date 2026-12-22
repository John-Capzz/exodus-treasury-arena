import { ensureTreasury, HttpError, proposalDetail } from '@exodus-arena/core/api';
import { runCycle } from '@exodus-arena/core/agents';
import { kv } from '@exodus-arena/core/db';
import { indexOnce } from '@exodus-arena/core/indexer';
import { handle, rateLimit, requirePrivileged } from '../../../_lib/respond';

/** Runs Scout → Strategist → Guardian dry-run → on-chain propose for one EXODUS agent. Rate-limited per agent. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    requirePrivileged(req);
    const { id } = await ctx.params;
    rateLimit('cycle', 5);
    const b = (await req.json().catch(() => ({}))) as { treasury?: string };
    const treasury = await ensureTreasury(b.treasury);
    const key = `cycle_at_${id}`;
    const now = Math.floor(Date.now() / 1000);
    const last = Number(kv.get(key) ?? 0);
    if (now - last < 60) throw new HttpError(429, `agent ran ${now - last}s ago; wait a minute`);
    kv.set(key, String(now));
    const r = await runCycle(id, treasury);
    if (r.duplicateOf != null) throw new HttpError(409, r.decision.summary, { duplicateOf: r.duplicateOf, decision: r.explanation });
    await indexOnce().catch(() => 0);
    const proposal = r.proposal ? ((await proposalDetail(treasury, r.proposal.id).catch(() => null))?.proposal ?? null) : null;
    return {
      decision: r.explanation, proposal,
      preCheck: r.precheck ?? (r.decision.strategy === 'HOLD' ? 'not needed (HOLD)' : 'skipped: this persona does not dry-run the Guardian'),
      reasonHash: r.reasonHash ?? null, tx: r.proposal?.hash ?? null, duplicateOf: null,
    };
  });
}
