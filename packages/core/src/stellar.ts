import {
  Account, Address, Contract, Keypair, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr,
} from '@stellar/stellar-sdk';
import { STELLAR } from './config.ts';

export const server = () => new rpc.Server(STELLAR.rpcUrl);

export type InvokeResult = { hash: string; returnValue: unknown; ledger: number; events: xdr.DiagnosticEvent[] };

/** Read-only call via simulation (no fee, no signature). */
export async function simulateRead(contractId: string, method: string, args: xdr.ScVal[] = [], source?: string): Promise<unknown> {
  const s = server();
  // Any funded or unfunded account works as a simulation source.
  const src = new Account(source ?? 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7', '0');
  const tx = new TransactionBuilder(src, { fee: '100', networkPassphrase: STELLAR.passphrase })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await s.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new SimulationError(method, sim.error);
  return sim.result ? scValToNative(sim.result.retval) : undefined;
}

export class SimulationError extends Error {
  constructor(public method: string, public detail: string) {
    super(`simulation of ${method} failed: ${detail.split('\n')[0]}`);
  }
}

/** Simulate, sign (source = keypair), submit and wait. Throws on any failure. */
export async function invoke(kp: Keypair, contractId: string, method: string, args: xdr.ScVal[] = []): Promise<InvokeResult> {
  const s = server();
  const account = await s.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(account, { fee: '1000000', networkPassphrase: STELLAR.passphrase })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(120)
    .build();
  const sim = await s.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new SimulationError(method, sim.error);
  const prepared = rpc.assembleTransaction(tx, sim).build();
  prepared.sign(kp);
  return submit(prepared);
}

export async function submit(tx: ReturnType<TransactionBuilder['build']>): Promise<InvokeResult> {
  const s = server();
  const sent = await s.sendTransaction(tx);
  if (sent.status === 'ERROR') throw new Error(`send failed: ${JSON.stringify(sent.errorResult ?? sent)}`);
  const hash = sent.hash;
  const deadline = Date.now() + 120_000;
  let res = await s.getTransaction(hash);
  while (res.status === rpc.Api.GetTransactionStatus.NOT_FOUND) {
    if (Date.now() > deadline) throw new Error(`tx ${hash} not confirmed after 120s`);
    await new Promise((r) => setTimeout(r, 1500));
    res = await s.getTransaction(hash);
  }
  if (res.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw Object.assign(new Error(`tx ${hash} failed: ${res.status}`), { hash });
  }
  return {
    hash,
    ledger: res.ledger,
    returnValue: res.returnValue ? scValToNative(res.returnValue) : undefined,
    events: res.diagnosticEventsXdr ?? [],
  };
}

export const sv = {
  addr: (a: string) => new Address(a).toScVal(),
  i128: (n: bigint | number) => nativeToScVal(BigInt(n), { type: 'i128' }),
  u32: (n: number) => nativeToScVal(n, { type: 'u32' }),
  u64: (n: bigint | number) => nativeToScVal(BigInt(n), { type: 'u64' }),
  bytes: (b: Buffer | Uint8Array) => xdr.ScVal.scvBytes(Buffer.from(b)),
  sym: (s: string) => xdr.ScVal.scvSymbol(s),
  str: (s: string) => nativeToScVal(s, { type: 'string' }),
  bool: (b: boolean) => xdr.ScVal.scvBool(b),
};
