// Read-only: remaining lifetime (TTL) of the deployed contract instances, in ledgers and approximate days.
import { rpc, xdr } from '@stellar/stellar-sdk';
import { STELLAR } from '@exodus-arena/core/config';
import { deployment } from '@exodus-arena/core/deployment';
const s = new rpc.Server(STELLAR.rpcUrl);
const latest = (await s.getLatestLedger()).sequence;
const d = deployment();
for (const [name, id] of [['arena', d.arena], ...d.treasuries.map((t) => ['treasury', t.id])] as [string, string][]) {
  const e = await s.getContractData(id, xdr.ScVal.scvLedgerKeyContractInstance(), rpc.Durability.Persistent);
  const left = (e.liveUntilLedgerSeq ?? 0) - latest;
  console.log(name, id.slice(0, 8), 'liveUntil', e.liveUntilLedgerSeq, `≈ ${(left * 5 / 86400).toFixed(1)} days left`);
}
