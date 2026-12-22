// Runs the CCTP relayer state machine until no transfer changes (single process; never run alongside the worker's relayer for the first submit).
import { relayOnce } from '@exodus-arena/core/relayer';
import { getDb } from '@exodus-arena/core/db';

const snap = () => getDb().prepare('SELECT id, state, dest_tx, verified, error FROM transfers ORDER BY updated_at').all();
for (let i = 0; i < 12; i++) {
  await relayOnce();
  const s = snap() as { state: string }[];
  console.log(`tick ${i}`, JSON.stringify(s));
  if (s.every((r) => r.state === 'Completed' || r.state === 'Failed')) break;
  await new Promise((r) => setTimeout(r, 8000));
}
