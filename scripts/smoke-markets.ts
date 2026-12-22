// Prints on-chain market status/outcome/check (read-only).
import { markets } from '@exodus-arena/core/views';
for (const m of await markets()) console.log(m.id, m.status, 'outcome', m.outcome, 'check', m.oracle.lastCheck, 'snap', JSON.stringify(m.oracle.snapshot), 'resolveAt', new Date(m.resolveAt * 1000).toISOString());
