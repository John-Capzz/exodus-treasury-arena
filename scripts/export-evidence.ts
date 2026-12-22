// Export the local read model's PUBLIC evidence rows to config/evidence-snapshot.json (committed).
// No secrets: chain events, Circle Iris attestations, agent explanations, oracle signals, decisions.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getDb } from '@exodus-arena/core/db';
import { repoRoot } from '@exodus-arena/core/paths';
import { exportSnapshot, SNAPSHOT_FILE } from '@exodus-arena/core/snapshot';

const snap = exportSnapshot(getDb());
writeFileSync(resolve(repoRoot(), SNAPSHOT_FILE), JSON.stringify(snap, null, 1) + '\n');
console.log(`wrote ${SNAPSHOT_FILE}:`, Object.fromEntries(Object.entries(snap.tables).map(([k, v]) => [k, v.length])), 'kv', Object.keys(snap.kv).length, 'maxLedger', snap.maxLedger);
