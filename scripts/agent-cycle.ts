// Runs one Scout → Strategist → Guardian → Executor cycle for an agent (testnet).
// Usage: npx tsx scripts/agent-cycle.ts <agentId|address>
import { runCycle } from '@exodus-arena/core/agents';
import { indexOnce } from '@exodus-arena/core/indexer';

const id = process.argv[2];
if (!id) throw new Error('usage: agent-cycle <agentId>');
console.log(JSON.stringify(await runCycle(id), (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
await indexOnce();
