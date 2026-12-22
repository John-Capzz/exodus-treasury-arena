// Arena v2 integration: id-based contract dispatch, visitor-facing phases, mission catalogue,
// and the keeper's no-key guarantees (it never touches the snapshot and refuses without a deployment).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

process.env.EXODUS_DB = join(mkdtempSync(join(tmpdir(), 'exodus-v2-')), 'test.sqlite');
process.env.EXODUS_SNAPSHOT = '0';
const { arenaForMarket, arenaContracts, marketPhase, playArena, V2_FIRST_MARKET } = await import('../src/views.ts');
const { deployment } = await import('../src/deployment.ts');
const { MISSION_CATALOG } = await import('../src/missions.ts');
const { exportSnapshot } = await import('../src/snapshot.ts');
const { getDb, kv } = await import('../src/db.ts');

const d = deployment();

describe('contract dispatch by id', () => {
  it('routes market ids ≥ 101 to Arena v2 and lower ids to the original arena', () => {
    expect(d.arenaV2).toBeDefined();
    expect(arenaForMarket(5)).toEqual({ version: 'v1', id: d.arena });
    expect(arenaForMarket(V2_FIRST_MARKET)).toEqual({ version: 'v2', id: d.arenaV2!.id });
    expect(arenaContracts()).toEqual([d.arena, d.arenaV2!.id]);
    expect(playArena()).toBe(d.arenaV2!.id);
  });
});

describe('market phase (visitor-facing status)', () => {
  const open = 1_000, close = 2_000, resolveAt = 2_000;
  it('derives Live / Opening soon / Awaiting resolution from time for open markets', () => {
    expect(marketPhase('Open', 999, open, close, resolveAt)).toBe('Opening soon');
    expect(marketPhase('Open', 1_500, open, close, resolveAt)).toBe('Live');
    expect(marketPhase('Closed', 2_000, open, close, resolveAt)).toBe('Awaiting resolution');
    // v1 markets had resolve_at after close: between them the market is merely Closed
    expect(marketPhase('Closed', 2_500, open, close, 3_000)).toBe('Closed');
  });
  it('maps settled states and never labels anything Simulated', () => {
    expect(marketPhase('Resolved', 9_999, open, close, resolveAt)).toBe('Resolved');
    expect(marketPhase('Disputed', 9_999, open, close, resolveAt)).toBe('Disputed');
    expect(marketPhase('Void', 9_999, open, close, resolveAt)).toBe('Cancelled');
    expect(marketPhase('Unresolved', 9_999, open, close, resolveAt)).toBe('Awaiting resolution');
  });
});

describe('mission catalogue', () => {
  it('describes every deployed v2 mission, with rules and oracle sources', () => {
    for (const m of d.arenaV2!.missions) {
      const c = MISSION_CATALOG[m.slug];
      expect(c, m.slug).toBeDefined();
      expect(c!.resolutionRules.length).toBeGreaterThan(0);
      expect(c!.oracleSources.length).toBeGreaterThan(0);
      expect(c!.objectiveKind).toBe(m.kind === 'MarketForecast' ? 'markets' : 'treasury');
    }
  });
  it('every market mission has at least one round template; single-source templates are labelled', () => {
    for (const m of d.arenaV2!.missions.filter((x) => x.kind === 'MarketForecast')) {
      const ts = d.arenaV2!.templates.filter((t) => t.missionId === m.id);
      expect(ts.length, m.slug).toBeGreaterThan(0);
      for (const t of ts.filter((x) => !x.requireTwoSources)) expect(MISSION_CATALOG[m.slug]!.oracleSources.join(' ')).toMatch(/Reflector/);
    }
    // short, medium and long rounds all exist, so the Arena is never empty for long
    expect(new Set(d.arenaV2!.templates.map((t) => t.length))).toEqual(new Set(['short', 'medium', 'long']));
  });
});

describe('keeper state stays private', () => {
  it('keeper cursors are never exported in the public evidence snapshot', () => {
    kv.set('keeper_scan_from', '140');
    kv.set('keeper_run_at', '1');
    kv.set('void_reason_120', 'not settled 24 h after its observation time');
    const snap = exportSnapshot(getDb());
    expect(snap.kv).toEqual({ void_reason_120: 'not settled 24 h after its observation time' });
  });
});
