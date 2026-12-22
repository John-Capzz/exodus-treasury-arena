# EXODUS architecture (as built)

> This is the as-built architecture. `technical-architecture.md` is the Phase 0 plan; where the two differ, this file is correct.
> Last verified: 2026-12-19 (release audit).

## Overview

```mermaid
flowchart LR
  subgraph Stellar Testnet
    ARENA[orbit_arena contract<br/>missions · markets · virtual points]
    TREAS[orbit_treasury contract<br/>policy · proposals · Guardian · pause · USDC custody]
    REFL[(Reflector Pulse)]
    RED[(RedStone feeds)]
    TMM[Circle CCTP<br/>TokenMessengerMinter]
  end
  subgraph EXODUS server - local operator, or keyless hosted
    WORKER[worker<br/>indexer · resolver · executor · relayer · scout · agents]
    API[Next.js route handlers /api/*]
    DB[(SQLite read model<br/>events · explanations · transfers · signals)]
  end
  subgraph Base Sepolia
    MT[MessageTransmitterV2]
    USDC[USDC]
  end
  IRIS[Circle Iris sandbox<br/>attestations]
  UI[Web UI + wallet<br/>Stellar Wallets Kit]

  UI -- owner/player txs signed in wallet --> TREAS & ARENA
  UI -- reads / privileged local actions --> API
  API --- DB
  WORKER --- DB
  ARENA -- resolve: cross-contract reads --> REFL & RED
  WORKER -- propose / execute (agent keys) --> TREAS
  TREAS -- approve + deposit_for_burn --> TMM
  WORKER -- poll --> IRIS
  WORKER -- receiveMessage --> MT --> USDC
```

**Principle:** people predict, agents strategise, humans govern, contracts enforce, chains execute. A prediction never moves money. It is an input to a strategy, which becomes a proposal. The proposal must pass the on-chain Guardian and, above the threshold, the owner's approval.

## Components

| Component | Where | Responsibility |
|---|---|---|
| Treasury contract | `contracts/treasury` | Owner policy (per-tx cap, daily limit, approval threshold, assets, domains, min interval, max fee, TTL), agent and recipient allowlists, proposals, **Guardian** (`guardian_check`, run at propose *and* at execute), approve/reject, pause, withdraw, CCTP burn with the contract as `caller` |
| Arena contract | `contracts/arena` | Missions, markets, one-time 1000 virtual points per player, forecasts, oracle resolution (Reflector primary + RedStone cross-check), claims, void |
| Core library | `packages/core/src` | Typed contract clients (`chain.ts`), oracle reads (`oracle.ts`), indexer (`indexer.ts`), views (`views.ts`), scoring (`scoring.ts`), agents (`agents.ts`), resolver policy (`resolver.ts`), CCTP (`cctp/*`, `relayer.ts`), worker loops (`worker.ts`), API facade (`api.ts`) |
| Worker | `scripts/worker.ts` → `core/worker.ts` | Loops: indexer every 5 s (+ heartbeat), relayer every 15 s, resolver every 30 s, executor every 20 s, scout every 5 min, agent cycles every `EXODUS_AGENT_MINUTES` (0 = paused) |
| API | `apps/web/app/api/**` | Thin route handlers over `core/api.ts`; access control in `_lib/respond.ts` |
| Web UI | `apps/web` | 11 screens; owner and player transactions are signed in the user's wallet (Stellar Wallets Kit) |

## Agents (deterministic, no LLM)

| Agent | Implementation | Can it move funds? |
|---|---|---|
| Scout | `scout()`: live Reflector and RedStone readings, their deviation and freshness, 1 h Reflector momentum, arena consensus; stored as signals | No |
| Strategist | `strategise()`: score in [−1, 1] = 0.5·crowd + 0.3·momentum ± oracle quality. Two personas: **Vega** (careful: fresh agreeing data only, sizes within known caps, dry-runs the Guardian) and **Rigel** (aggressive: weaker signals, sizes 8–20 USDC, does not pre-check caps). Explanation JSON is canonicalised; its sha256 is the on-chain `reason_hash` | No |
| Guardian | **The treasury contract** (`guardian_check`). Off-chain, careful agents may dry-run it with `check` | It is the gate |
| Executor | `runCycle()` → `propose` with the agent key; dedupe against pending/approved proposals (`findDuplicate`); `executeProposal()` only for `Approved` proposals. The contract re-runs the Guardian and refuses double execution | Only what the contract allows |
| Auditor | `views.ts` / `auditEvents()`: joins chain events, explanations (hash-verified), decisions and CCTP transfer history into one trail | No |

## CCTP flow (Stellar Testnet → Base Sepolia)

1. The owner approves a proposal (or it is under the threshold and auto-approved).
2. The Executor calls `execute`. The contract re-checks policy, marks the proposal **Executed and records spend before** the external call. It then `approve`s the TokenMessengerMinter and calls `deposit_for_burn(caller = treasury, amount − amount % 10, domain 6, mintRecipient, …, max_fee 0, finality 2000)`.
3. `executeProposal` records a `transfers` row (state `Burned`, id = Stellar tx hash).
4. The relayer (`relayer.ts`) polls Iris until `complete`. It then **validates** the attested message: source domain 27, destination domain, `mintRecipient` and amount (`message amount × 10 == burned stroops`). A mismatch is terminal `Failed` and is never minted.
5. Before any submission it checks `MessageTransmitterV2.usedNonces(nonce)`.
   - If the nonce is already used, it locates the existing mint via `MessageReceived` logs (`findMintTxByNonce`) and never resubmits.
   - Otherwise it simulates and then sends `receiveMessage`, and **persists the tx hash immediately**.
6. `verifyBaseMint` requires a successful receipt **and** a USDC `Transfer` log to the recipient for the exact amount. Only then is the transfer `Completed` with `verified = 1`.

States: `Burned → AttestationPending → Attested → (AwaitingGas) → Minting → Completed | Failed`, with a timestamped history.

## Market resolution

The contract reads both oracles itself and refuses stale, disagreeing or split data. The worker's policy (`resolver.ts`):
- **Before `resolve_at`:** wait.
- **Due or overdue Open market:** attempt once. The contract decides using real data.
- **Unresolved or Disputed:** retry every 5 minutes while a valid window can still exist.
- **Void (points refundable)** only when the market can provably never resolve:
  - RedStone's latest timestamp is already past `resolve_at + max_skew` (RedStone exposes only its latest price, and it only moves forward); or
  - Reflector's ~24 h history for `resolve_at` has expired.

No historical price is ever invented.

## Indexer

`indexOnce()` splits watched contracts (arena, configured treasuries, user-registered treasuries) into groups of 5, the RPC filter limit, each with its own cursor in `kv`. Inserts are idempotent on the RPC event id. A failing group is reported (`index_errors`); it is never silently skipped. Public RPC keeps about 7 days of events, and everything seen is persisted locally.

## Access control

| Who | What | Enforced by |
|---|---|---|
| Owner (wallet) | approve, reject, pause, unpause, set_policy, set_agent, set_recipient, withdraw | `require_auth` in the treasury contract |
| Agent key (server) | propose, execute own proposals | contract (agent allowlist + Guardian) and the API guard |
| Arena admin key (server) | create mission and market, void | contract (`require_admin`) and the API guard |
| Anyone | resolve markets, register, predict, claim (own wallet) | contract rules |
| Owner (wallet) | execute (as caller) | contract: `caller == owner` or the proposing agent; only Approved; Guardian re-run |
| Any authorised agent address (incl. a tester's own wallet) | propose (manual form) | contract agent allowlist + Guardian |
| API: privileged routes (`POST /api/markets`, `/api/agents/[id]/cycle`, `/api/proposals/[id]/execute`) | **Hosted mode: always 403.** Local mode: `EXODUS_ADMIN_TOKEN` (header `x-exodus-admin-token`) if set; otherwise loopback only. Next binds to 127.0.0.1, every `x-forwarded-for` hop must be loopback, and the `Host` and `Origin` headers must be loopback names. Rate-limited | `apps/web/app/api/_lib/respond.ts` |
| API: `POST /api/sync`, `POST /api/treasuries`, `POST /api/explanations` | Public, keyless and rate-limited. Treasuries are verified on-chain (USDC + TMM config) before indexing, max 20. Explanations are stored only if their sha256 equals the proposal's on-chain `reason_hash` | same |

## Deployment modes

| | Local (operator) | Hosted (public demo) |
|---|---|---|
| How | `npm run demo` (worker + web on 127.0.0.1:3100) | Vercel (`VERCEL=1` ⇒ `EXODUS_MODE=hosted`), or `EXODUS_MODE=hosted` anywhere |
| Keys | Stellar CLI keystore + `~/.orbit/evm-relayer.key` | **None** |
| Background work | Worker: indexer 5 s, relayer 15 s, executor 20 s, resolver 30 s, scout 5 min, agents (optional) | None. API requests trigger `hostedRefresh()` at most every 30 s per instance: index → discover burns → poll Iris → verify mints (`relayOnce({ submit: false })`) |
| Writes | Wallet-signed in the browser, plus operator server-key actions | Wallet-signed in the browser only |
| Read model | `data/exodus.sqlite` | `/tmp/exodus.sqlite` per instance |
| History | Indexed continuously | Seeded from `config/evidence-snapshot.json`, then indexed from its last ledger (or from the oldest retained ledger) |

Serverless packaging: `next.config.ts` traces from the repo root (`outputFileTracingRoot`) and includes `config/testnet.json` and `config/evidence-snapshot.json` in every server bundle. `repoRoot()` recognises a bundle root by `config/testnet.json`. `node:sqlite` needs Node ≥ 22.13 (`engines`).

## Data and keys

- `config/testnet.json`: deployed contract IDs, agent addresses and deploy tx hashes. Public, committed.
- `data/exodus.sqlite`: local read model. Gitignored and rebuildable from chain events, except explanations and transfer history, which are evidence.
- `config/evidence-snapshot.json`: committed public export of that evidence (`scripts/export-evidence.ts`): chain events, explanations, transfers, the latest 300 signals, decisions and `void_reason_*`. It never contains cursors, worker state or keys. It is loaded automatically into an empty read model (disable with `EXODUS_SNAPSHOT=0`).
- **CCTP burns discovered from events:** a burn executed outside the local Executor (e.g. by an owner's wallet) is picked up from the treasury's `executed` event (`discoverBurns()`) and tracked like any other.
- **Testnet keys:**
  - Stellar identities live in the Stellar CLI keystore (`orbit-deployer`, `orbit-owner`, `orbit-agent`, `orbit-agent-b`).
  - The EVM relayer key is in `~/.orbit/evm-relayer.key` or `EVM_RELAYER_PRIVATE_KEY`.
  - Keys are never in the repo.
