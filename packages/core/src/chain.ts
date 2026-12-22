/** Typed contract clients (spec-driven) for server-side reads and signed writes. */
import { contract, Keypair, rpc } from '@stellar/stellar-sdk';
import { STELLAR } from './config.ts';
import { ARENA_SPEC, ARENA_V2_SPEC, TREASURY_SPEC } from './specs.ts';

const treasurySpec = new contract.Spec(TREASURY_SPEC);
const arenaSpec = new contract.Spec(ARENA_SPEC);
const arenaV2Spec = new contract.Spec(ARENA_V2_SPEC);

// Any funded testnet account works as the simulation source for read-only calls.
// The old default account is retained for backwards compatibility, but deployments
// should set STELLAR_READ_SOURCE to a currently funded public account. This is a
// public address, never a secret or signing key.
const READ_SOURCE = process.env.STELLAR_READ_SOURCE ?? 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7';

function opts(contractId: string, kp?: Keypair): contract.ClientOptions {
  return {
    contractId,
    networkPassphrase: STELLAR.passphrase,
    rpcUrl: STELLAR.rpcUrl,
    publicKey: kp?.publicKey() ?? READ_SOURCE,
    ...(kp ? contract.basicNodeSigner(kp, STELLAR.passphrase) : {}),
  };
}

// The generated method surface is dynamic; we type it loosely and validate at use sites.
type AnyClient = contract.Client & Record<string, (args?: Record<string, unknown>, o?: contract.MethodOptions) => Promise<contract.AssembledTransaction<unknown>>>;

export const treasuryClient = (id: string, kp?: Keypair) => new contract.Client(treasurySpec, opts(id, kp)) as AnyClient;
export const arenaClient = (id: string, kp?: Keypair) => new contract.Client(arenaSpec, opts(id, kp)) as AnyClient;
export const arenaV2Client = (id: string, kp?: Keypair) => new contract.Client(arenaV2Spec, opts(id, kp)) as AnyClient;

/** Read-only call. Returns the decoded result or throws with the contract error. */
export async function read<T>(c: AnyClient, method: string, args?: Record<string, unknown>): Promise<T> {
  const fn = c[method];
  if (!fn) throw new Error(`unknown method ${method}`);
  const tx = await fn.call(c, args);
  return unwrap(tx.result) as T;
}

/** Signed write. Returns tx hash + decoded result. */
export async function write<T>(c: AnyClient, method: string, args?: Record<string, unknown>): Promise<{ hash: string; result: T }> {
  const fn = c[method];
  if (!fn) throw new Error(`unknown method ${method}`);
  const tx = await fn.call(c, args);
  const sent = await tx.signAndSend();
  const hash = sent.sendTransactionResponse?.hash ?? sent.getTransactionResponse?.txHash ?? '';
  return { hash, result: unwrap(sent.result) as T };
}

/** contract.Result wrappers (Ok/Err) → value or throw. */
function unwrap(v: unknown): unknown {
  if (v && typeof v === 'object' && 'isOk' in v && typeof (v as { isOk: unknown }).isOk === 'function') {
    const r = v as { isOk(): boolean; unwrap(): unknown; unwrapErr(): { message?: string } };
    if (r.isOk()) return r.unwrap();
    throw new Error(`contract error: ${JSON.stringify(r.unwrapErr())}`);
  }
  return v;
}

export async function latestLedger(): Promise<number> {
  return (await new rpc.Server(STELLAR.rpcUrl).getLatestLedger()).sequence;
}
