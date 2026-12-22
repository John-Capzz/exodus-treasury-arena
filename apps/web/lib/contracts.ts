/**
 * Browser-side, wallet-signed contract calls. Every call is simulated first;
 * a simulation failure is surfaced with the contract's error name and nothing is
 * signed. All amounts are bigint stroops; u64 args are bigint; u32 args are number.
 */
import { contract, rpc, xdr, StrKey } from '@stellar/stellar-sdk';
import { TREASURY_SPEC, ARENA_SPEC, ARENA_V2_SPEC } from '@exodus-arena/core/specs';
import type { ExodusConfig } from './config';
import { errorMessage } from './api';

export type Signer = (
  xdrStr: string,
  opts?: { networkPassphrase?: string; address?: string },
) => Promise<{ signedTxXdr: string; signerAddress?: string }>;

export type TxContext = { config: ExodusConfig; publicKey: string; signTransaction: Signer };

export type TxResult<T = unknown> = { hash: string; result?: T };

export type TxProgress = (p: { phase: 'simulating' | 'signing' | 'submitted' | 'confirmed'; hash?: string }) => void;

export const TREASURY_ERRORS: Record<number, [string, string]> = {
  1: ['NotInitialized', 'The treasury contract is not initialised.'],
  2: ['InvalidPolicy', 'Policy rejected: need max per tx > 0, daily limit ≥ max per tx, threshold ≤ max per tx, TTL > 0 and at least one asset.'],
  3: ['NotAgent', 'That address is not an active agent of this treasury.'],
  4: ['Unauthorized', 'Only the owner or the proposing agent may do this.'],
  5: ['ProposalNotFound', 'No proposal with that id exists.'],
  6: ['InvalidState', 'The proposal is not in a state that allows this action.'],
  7: ['AlreadyExecuted', 'The proposal was already executed (double execution prevented).'],
  8: ['InvalidAmount', 'Amount must be greater than zero.'],
  9: ['InvalidRecipient', 'Invalid recipient (a remote recipient cannot use the Stellar domain).'],
};

export const ARENA_ERRORS: Record<number, [string, string]> = {
  1: ['MarketNotFound', 'Market not found.'],
  2: ['MissionNotFound', 'Mission not found.'],
  3: ['InvalidTimes', 'Invalid market times.'],
  4: ['MarketClosed', 'This market is not open for predictions.'],
  5: ['AlreadyPredicted', 'You already made a prediction on this market.'],
  6: ['InsufficientPoints', 'Not enough virtual points (or zero points entered). Register first to receive your allowance.'],
  7: ['TooEarly', 'Too early to resolve.'],
  8: ['InvalidState', 'The market is not in a state that allows this.'],
  9: ['NoPrediction', 'You have no prediction on this market.'],
  10: ['AlreadyClaimed', 'Already claimed.'],
  11: ['NotSettled', 'The market is not settled yet (resolved or void required).'],
  12: ['NoSecondSource', 'No second oracle source configured.'],
};

export const ARENA_V2_ERRORS: Record<number, [string, string]> = {
  ...ARENA_ERRORS,
  13: ['TemplateNotFound', 'Round template not found.'],
  14: ['TemplateInactive', 'This round template is paused.'],
  15: ['RoundLive', 'A round of this template is already live. Forecast on it instead; the next one opens when it closes.'],
  16: ['MissionClosed', 'The mission is not running (not started, ended or cancelled), or the round would end after it.'],
  17: ['NoOpeningPrice', 'Reflector returned no price for this asset, so no opening reference can be set. Try again shortly.'],
  18: ['StaleOpeningPrice', 'Reflector\'s latest price is too old to be an honest opening reference. Try again after the next oracle update (every 5 minutes).'],
  19: ['InvalidTemplate', 'Invalid template.'],
};

const TOKEN_ERRORS: Record<number, [string, string]> = {
  10: ['InsufficientBalance', 'Insufficient USDC balance.'],
  13: ['TrustlineMissing', 'Your account has no USDC trustline.'],
};

export class ContractCallError extends Error {
  code?: string;
  hash?: string;
  constructor(message: string, code?: string, hash?: string) {
    super(message);
    this.name = 'ContractCallError';
    this.code = code;
    this.hash = hash;
  }
}

/** Turn a raw simulation / submission error into a human sentence. */
export function explainError(raw: string, table: Record<number, [string, string]>): ContractCallError {
  const m = /Error\(Contract, #(\d+)\)/.exec(raw);
  if (m) {
    const n = Number(m[1]);
    const hit = table[n];
    if (hit) return new ContractCallError(`${hit[0]}: ${hit[1]}`, hit[0]);
    return new ContractCallError(`Contract error #${n}.`, `#${n}`);
  }
  if (/Account not found|FakeAccount|does not exist/i.test(raw))
    return new ContractCallError('Your account is not funded on Stellar testnet. Fund it with Friendbot first.', 'Unfunded');
  if (/trustline/i.test(raw)) return new ContractCallError('Missing USDC trustline on this account.', 'Trustline');
  if (/Auth, InvalidAction|require_auth|NotAuthorized/i.test(raw))
    return new ContractCallError('Authorisation failed: the connected wallet is not allowed to do this.', 'Auth');
  const firstLine = raw.split('\n')[0]?.slice(0, 300) ?? raw;
  return new ContractCallError(firstLine);
}

function clientFor(spec: string[] | contract.Spec, contractId: string, ctx: TxContext) {
  return new contract.Client(spec instanceof contract.Spec ? spec : new contract.Spec(spec), {
    contractId,
    networkPassphrase: ctx.config.passphrase,
    rpcUrl: ctx.config.rpcUrl,
    publicKey: ctx.publicKey,
    signTransaction: ctx.signTransaction,
  });
}

async function send<T>(
  tx: contract.AssembledTransaction<T>,
  table: Record<number, [string, string]>,
  onProgress?: TxProgress,
): Promise<TxResult<T>> {
  const sim = tx.simulation;
  if (sim && rpc.Api.isSimulationError(sim)) throw explainError(sim.error, table);
  if (sim && rpc.Api.isSimulationRestore(sim))
    throw new ContractCallError('Contract state has expired and must be restored before this call. Try again shortly.', 'Restore');
  onProgress?.({ phase: 'signing' });
  let hash: string | undefined;
  let sent: contract.SentTransaction<T>;
  try {
    sent = await tx.signAndSend({
      watcher: {
        onSubmitted: (r?: rpc.Api.SendTransactionResponse) => {
          hash = r?.hash;
          onProgress?.({ phase: 'submitted', hash });
        },
        onProgress: () => {},
      } as unknown as contract.Watcher,
    });
  } catch (e) {
    const msg = errorMessage(e);
    if (/reject|declin|denied|cancel/i.test(msg)) throw new ContractCallError('You rejected the signature request in your wallet.', 'UserRejected');
    if (/still pending|did not/i.test(msg) && hash)
      throw new ContractCallError('Submitted but not yet confirmed. Check the explorer link.', 'Pending', hash);
    const err = explainError(msg, table);
    err.hash = hash;
    throw err;
  }
  hash = hash ?? sent.sendTransactionResponse?.hash;
  const final = sent.getTransactionResponse;
  if (final && final.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new ContractCallError('The transaction was included but failed on-chain.', 'Failed', hash);
  }
  onProgress?.({ phase: 'confirmed', hash });
  let result: T | undefined;
  try {
    result = sent.result;
  } catch {
    result = undefined;
  }
  return { hash: hash ?? '', result };
}

async function call<T = unknown>(
  spec: string[] | contract.Spec,
  table: Record<number, [string, string]>,
  contractId: string,
  method: string,
  args: Record<string, unknown> | null,
  ctx: TxContext,
  onProgress?: TxProgress,
): Promise<TxResult<T>> {
  onProgress?.({ phase: 'simulating' });
  const c = clientFor(spec, contractId, ctx);
  let tx: contract.AssembledTransaction<T>;
  try {
    tx = await contract.Client.invoke<T>(c, method, args);
  } catch (e) {
    throw explainError(errorMessage(e), table);
  }
  return send(tx, table, onProgress);
}

// ------------------------------------------------------------------ recipient encoding

export type RecipientArg = { tag: 'Stellar'; values: [string] } | { tag: 'Remote'; values: [number, Uint8Array] };

export const BASE_SEPOLIA_DOMAIN = 6;
export const STELLAR_DOMAIN = 27;

/** Stellar G/C address → Stellar(addr). 0x EVM address → Remote(6, 32-byte left-padded). */
export function parseRecipient(input: string): RecipientArg {
  const s = input.trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) {
    const bytes = new Uint8Array(32);
    const hex = s.slice(2);
    for (let i = 0; i < 20; i++) bytes[12 + i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return { tag: 'Remote', values: [BASE_SEPOLIA_DOMAIN, bytes] };
  }
  if (StrKey.isValidEd25519PublicKey(s) || StrKey.isValidContract(s)) return { tag: 'Stellar', values: [s] };
  throw new Error('Enter a Stellar address (G… or C…) or a Base Sepolia address (0x + 40 hex).');
}

/** Encode a RecipientView-like record back to its contract form (for remove/toggle). */
export function recipientFromView(r: { kind: 'stellar'; address: string } | { kind: 'remote'; domain: number; bytes32: string }): RecipientArg {
  if (r.kind === 'stellar') return { tag: 'Stellar', values: [r.address] };
  const hex = r.bytes32.replace(/^0x/, '').padStart(64, '0');
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return { tag: 'Remote', values: [r.domain, bytes] };
}

export function isStellarAddress(s: string): boolean {
  return StrKey.isValidEd25519PublicKey(s.trim()) || StrKey.isValidContract(s.trim());
}

// ------------------------------------------------------------------ treasury (owner)

export type PolicyArg = {
  max_per_tx: bigint;
  daily_limit: bigint;
  approval_threshold: bigint;
  allowed_assets: string[];
  allowed_domains: number[];
  min_interval_secs: bigint;
  max_fee: bigint;
  proposal_ttl_secs: bigint;
};

export type ProposalInputArg = {
  source_domain: number;
  dest_domain: number;
  asset: string;
  amount: bigint;
  recipient: RecipientArg;
  max_fee: bigint;
  mission_id: bigint;
  signal_ref: bigint;
  reason_hash: Uint8Array;
};

export const treasury = {
  approve: (ctx: TxContext, id: string, proposalId: number, p?: TxProgress) =>
    call(TREASURY_SPEC, TREASURY_ERRORS, id, 'approve', { id: BigInt(proposalId) }, ctx, p),
  reject: (ctx: TxContext, id: string, proposalId: number, p?: TxProgress) =>
    call(TREASURY_SPEC, TREASURY_ERRORS, id, 'reject', { id: BigInt(proposalId) }, ctx, p),
  /** Propose as an authorised agent (the connected wallet must be an active agent of this treasury). The Guardian decides on-chain. */
  propose: (ctx: TxContext, id: string, input: ProposalInputArg, p?: TxProgress) =>
    call<{ id: bigint; status: number; reject: number }>(TREASURY_SPEC, TREASURY_ERRORS, id, 'propose', { agent: ctx.publicKey, input }, ctx, p),
  /** Owner-signed execute: the contract accepts the owner (or the proposing agent) as caller and re-runs the Guardian. */
  execute: (ctx: TxContext, id: string, proposalId: number, p?: TxProgress) =>
    call(TREASURY_SPEC, TREASURY_ERRORS, id, 'execute', { caller: ctx.publicKey, id: BigInt(proposalId) }, ctx, p),
  pause: (ctx: TxContext, id: string, p?: TxProgress) => call(TREASURY_SPEC, TREASURY_ERRORS, id, 'pause', null, ctx, p),
  unpause: (ctx: TxContext, id: string, p?: TxProgress) => call(TREASURY_SPEC, TREASURY_ERRORS, id, 'unpause', null, ctx, p),
  setPolicy: (ctx: TxContext, id: string, policy: PolicyArg, p?: TxProgress) =>
    call<number>(TREASURY_SPEC, TREASURY_ERRORS, id, 'set_policy', { policy }, ctx, p),
  setRecipient: (ctx: TxContext, id: string, recipient: RecipientArg, allowed: boolean, p?: TxProgress) =>
    call(TREASURY_SPEC, TREASURY_ERRORS, id, 'set_recipient', { recipient, allowed }, ctx, p),
  setAgent: (ctx: TxContext, id: string, agent: string, active: boolean, p?: TxProgress) =>
    call(TREASURY_SPEC, TREASURY_ERRORS, id, 'set_agent', { agent, active }, ctx, p),
  withdraw: (ctx: TxContext, id: string, to: string, amount: bigint, p?: TxProgress) =>
    call(TREASURY_SPEC, TREASURY_ERRORS, id, 'withdraw', { to, amount }, ctx, p),
};

/** Deploy a new orbit_treasury instance from the uploaded wasm hash. Returns the new contract id. */
export async function deployTreasury(
  ctx: TxContext,
  args: { name: string; policy: PolicyArg; cctpTmm: string },
  onProgress?: TxProgress,
): Promise<TxResult<string>> {
  onProgress?.({ phase: 'simulating' });
  let tx: contract.AssembledTransaction<contract.Client>;
  try {
    tx = await contract.Client.deploy<contract.Client>(
      { owner: ctx.publicKey, usdc: ctx.config.usdcSac, cctp_tmm: args.cctpTmm, name: args.name, policy: args.policy },
      {
        wasmHash: ctx.config.treasuryWasmHash,
        publicKey: ctx.publicKey,
        signTransaction: ctx.signTransaction,
        networkPassphrase: ctx.config.passphrase,
        rpcUrl: ctx.config.rpcUrl,
      },
    );
  } catch (e) {
    throw explainError(errorMessage(e), TREASURY_ERRORS);
  }
  const r = await send(tx, TREASURY_ERRORS, onProgress);
  const id = r.result?.options.contractId;
  if (!id) throw new ContractCallError('Deployed, but the new contract id could not be read. Check the transaction on the explorer.', 'NoId', r.hash);
  return { hash: r.hash, result: id };
}

// ------------------------------------------------------------------ USDC deposit (SEP-41 transfer)

let tokenSpec: contract.Spec | null = null;
function sep41TransferSpec(): contract.Spec {
  if (!tokenSpec) {
    const input = (name: string, type: xdr.ScSpecTypeDef) => new xdr.ScSpecFunctionInputV0({ doc: '', name, type });
    tokenSpec = new contract.Spec([
      xdr.ScSpecEntry.scSpecEntryFunctionV0(
        new xdr.ScSpecFunctionV0({
          doc: '',
          name: 'transfer',
          inputs: [
            input('from', xdr.ScSpecTypeDef.scSpecTypeAddress()),
            input('to', xdr.ScSpecTypeDef.scSpecTypeAddress()),
            input('amount', xdr.ScSpecTypeDef.scSpecTypeI128()),
          ],
          outputs: [],
        }),
      ),
    ]);
  }
  return tokenSpec;
}

export function depositUsdc(ctx: TxContext, treasuryId: string, amount: bigint, p?: TxProgress) {
  return call(sep41TransferSpec(), TOKEN_ERRORS, ctx.config.usdcSac, 'transfer', { from: ctx.publicKey, to: treasuryId, amount }, ctx, p);
}

// ------------------------------------------------------------------ arena (player)

/** Market ids select the contract: v2 rounds start at 101; lower ids are the original (v1) arena. */
function arenaFor(config: ExodusConfig, market?: number): { spec: string[]; errors: Record<number, [string, string]>; id: string } {
  const v2 = config.arenaV2;
  if (v2 && (market === undefined || market >= v2.firstMarket)) return { spec: ARENA_V2_SPEC, errors: ARENA_V2_ERRORS, id: v2.id };
  return { spec: ARENA_SPEC, errors: ARENA_ERRORS, id: config.arena };
}

export const arena = {
  /** Registers in the arena where play happens now (v2 once deployed). */
  register: (ctx: TxContext, p?: TxProgress) => {
    const a = arenaFor(ctx.config);
    return call<bigint>(a.spec, a.errors, a.id, 'register', { player: ctx.publicKey }, ctx, p);
  },
  predict: (ctx: TxContext, market: number, yes: boolean, points: bigint, p?: TxProgress) => {
    const a = arenaFor(ctx.config, market);
    return call(a.spec, a.errors, a.id, 'predict', { player: ctx.publicKey, market: BigInt(market), yes, points }, ctx, p);
  },
  claim: (ctx: TxContext, market: number, p?: TxProgress) => {
    const a = arenaFor(ctx.config, market);
    return call<bigint>(a.spec, a.errors, a.id, 'claim', { player: ctx.publicKey, market: BigInt(market) }, ctx, p);
  },
  /** Permissionless: open the next round of a template. The contract reads the opening reference from Reflector itself. */
  openRound: (ctx: TxContext, templateId: number, p?: TxProgress) => {
    const a = arenaFor(ctx.config);
    return call<bigint>(a.spec, a.errors, a.id, 'open_round', { caller: ctx.publicKey, template_id: templateId }, ctx, p);
  },
  /** Permissionless: settle a round after its close time. The contract reads the oracles itself. */
  resolve: (ctx: TxContext, market: number, p?: TxProgress) => {
    const a = arenaFor(ctx.config, market);
    return call<number>(a.spec, a.errors, a.id, 'resolve', { market: BigInt(market) }, ctx, p);
  },
};

/** Read-only: a player's remaining virtual points (simulation only, no signature). */
export async function readPoints(config: ExodusConfig, player: string): Promise<bigint | null> {
  try {
    const a = arenaFor(config);
    const c = new contract.Client(new contract.Spec(a.spec), {
      contractId: a.id,
      networkPassphrase: config.passphrase,
      rpcUrl: config.rpcUrl,
      publicKey: player,
    });
    const tx = await contract.Client.invoke<bigint>(c, 'points', { player });
    return BigInt(tx.result as bigint);
  } catch {
    return null;
  }
}
