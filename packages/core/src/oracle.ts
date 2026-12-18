/**
 * Live oracle readings (Stellar testnet), read via simulation: no fees, no keys.
 * Reflector Pulse: SEP-40, 14 decimals, timestamps in seconds, 5-minute resolution.
 * RedStone: 8 decimals, timestamps in MILLISECONDS, latest value only.
 */
import { xdr } from '@stellar/stellar-sdk';
import { ORACLES } from './config.ts';
import { simulateRead, sv } from './stellar.ts';
import type { OracleReading } from './view-types.ts';

const otherAsset = (sym: string) => xdr.ScVal.scvVec([sv.sym('Other'), sv.sym(sym)]);

/** Freshness: Reflector must be within 2 resolution periods; RedStone within 2 hours (measured cadence). */
export const FRESH = { reflectorSecs: 600, redstoneSecs: 7200 };

export async function reflectorLast(asset: string): Promise<{ price: number; raw: bigint; ts: number } | null> {
  const r = (await simulateRead(ORACLES.reflectorPulse, 'lastprice', [otherAsset(asset)])) as { price: bigint; timestamp: bigint } | undefined;
  if (!r) return null;
  return { raw: r.price, price: Number(r.price) / 1e14, ts: Number(r.timestamp) };
}

export async function reflectorAt(asset: string, ts: number): Promise<{ price: number; raw: bigint; ts: number } | null> {
  const slot = ts - (ts % ORACLES.reflectorResolutionSecs);
  const r = (await simulateRead(ORACLES.reflectorPulse, 'price', [otherAsset(asset), sv.u64(slot)])) as { price: bigint; timestamp: bigint } | undefined;
  if (!r) return null;
  return { raw: r.price, price: Number(r.price) / 1e14, ts: Number(r.timestamp) };
}

export async function redstoneLast(asset: string): Promise<{ price: number; raw: bigint; ts: number } | null> {
  const feed = ORACLES.redstone[asset];
  if (!feed) return null;
  const r = (await simulateRead(feed, 'read_price_and_timestamp')) as [bigint, bigint] | undefined;
  if (!r) return null;
  return { raw: r[0], price: Number(r[0]) / 1e8, ts: Math.floor(Number(r[1]) / 1000) };
}

export async function liveReadings(asset: string): Promise<OracleReading[]> {
  const now = Math.floor(Date.now() / 1000);
  const out: OracleReading[] = [];
  const [refl, reds] = await Promise.allSettled([reflectorLast(asset), redstoneLast(asset)]);
  if (refl.status === 'fulfilled' && refl.value) {
    const age = now - refl.value.ts;
    out.push({ source: 'Reflector', contract: ORACLES.reflectorPulse, asset, price: refl.value.price, timestamp: refl.value.ts, ageSecs: age, fresh: age <= FRESH.reflectorSecs, network: 'stellar-testnet' });
  }
  if (reds.status === 'fulfilled' && reds.value) {
    const age = now - reds.value.ts;
    out.push({ source: 'RedStone', contract: ORACLES.redstone[asset]!, asset, price: reds.value.price, timestamp: reds.value.ts, ageSecs: age, fresh: age <= FRESH.redstoneSecs, network: 'stellar-testnet' });
  }
  return out;
}

/** Deviation between two prices in basis points. */
export const deviationBps = (a: number, b: number) => (a > 0 ? Math.round((Math.abs(a - b) / a) * 10_000) : Infinity);
