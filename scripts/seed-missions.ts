// Seeds arena missions and markets with strikes near LIVE oracle prices (testnet, deployer key).
// Usage: npx tsx scripts/seed-missions.ts   (safe to re-run: it creates a new round each time)
import { createMarket, createMission } from '@exodus-arena/core/admin';
import { liveReadings } from '@exodus-arena/core/oracle';
import { trackBurn } from '@exodus-arena/core/relayer';
import { getDb } from '@exodus-arena/core/db';

const now = Math.floor(Date.now() / 1000);
const H = 3600;
const price = async (a: string) => {
  const r = (await liveReadings(a)).find((x) => x.source === 'Reflector');
  if (!r) throw new Error(`no Reflector price for ${a}`);
  return r.price;
};
const round = (p: number, step: number) => Math.round(p / step) * step;

const eth = await price('ETH');
const btc = await price('BTC');
const xlm = await price('XLM');
console.log({ eth, btc, xlm });

const m1 = await createMission({ title: 'ETH: the next hours', kind: 'MarketForecast', start: now, end: now + 6 * H });
console.log('mission', m1);
for (const spec of [
  { q: `Will ETH be above $${round(eth, 5)} in 45 minutes?`, strike: round(eth, 5), cmp: 'Above' as const, close: now + 30 * 60, resolve: now + 45 * 60 },
  { q: `Will ETH be below $${round(eth * 0.99, 5)} in 3 hours?`, strike: round(eth * 0.99, 5), cmp: 'Below' as const, close: now + 2 * H, resolve: now + 3 * H },
])
  console.log('market', await createMarket({ missionId: m1.id, question: spec.q, asset: 'ETH', strikeUsd: spec.strike, comparator: spec.cmp, open: now, close: spec.close, resolveAt: spec.resolve }));

const m2 = await createMission({ title: 'Treasury call: risk-on or risk-off?', kind: 'TreasuryStrategy', start: now, end: now + 24 * H });
console.log('mission', m2);
console.log('market', await createMarket({ missionId: m2.id, question: `Will ETH close the day above $${round(eth, 10)}?`, asset: 'ETH', strikeUsd: round(eth, 10), comparator: 'Above', open: now, close: now + 20 * H, resolveAt: now + 22 * H }));
console.log('market', await createMarket({ missionId: m2.id, question: `Will BTC be above $${round(btc, 100)} in 2 hours?`, asset: 'BTC', strikeUsd: round(btc, 100), comparator: 'Above', open: now, close: now + 90 * 60, resolveAt: now + 2 * H }));

const m3 = await createMission({ title: 'Stellar watch: XLM (single oracle)', kind: 'RiskManagement', start: now, end: now + 12 * H });
console.log('mission', m3);
console.log('market', await createMarket({ missionId: m3.id, question: `Will XLM be above $${xlm.toFixed(4)} in 4 hours? (Reflector only)`, asset: 'XLM', strikeUsd: Number(xlm.toFixed(4)), comparator: 'Above', open: now, close: now + 3 * H, resolveAt: now + 4 * H, requireTwoSources: false }));

// Make the Phase 1 probe burn visible in the cross-chain centre (it was made by the probe contract, not a treasury).
if (!getDb().prepare('SELECT 1 FROM transfers WHERE id = ?').get('93584e39e9013dc849d7f220142aec48c0c840e4ae273cc7017a02615ab5655c')) {
  trackBurn({ id: '93584e39e9013dc849d7f220142aec48c0c840e4ae273cc7017a02615ab5655c', treasury: 'CATVL3EXQ4GD2GNI3AHUGF5X6WJCI7TZZLB6LN7W3JSRVIOXUZUAAO4M', proposalId: 0, destDomain: 6, amount: 10_000_000n, recipient: '0x04d9e253d821df2329af690790c108ef003b58df', note: 'Phase 1 proof B: contract-initiated burn via cctp-probe' });
  console.log('tracking phase-1 probe burn');
}
