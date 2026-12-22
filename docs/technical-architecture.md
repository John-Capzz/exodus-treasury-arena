# Technical Architecture (proposed; awaiting approval)

**Status:** this is a design. Nothing is implemented, and the items marked ⚠ depend on the Phase 1 feasibility spike.

## 1. System diagram

```mermaid
flowchart LR
  subgraph Browser["Frontend (Next.js 16, TS, Tailwind 4)"]
    UI[Command centre UI]
    WK[Stellar Wallets Kit]
  end

  subgraph Node["EXODUS server (Node 22+, local)"]
    API[Route handlers / API]
    IDX[Event indexer<br/>Soroban RPC getEvents]
    DB[(SQLite<br/>read model only)]
    subgraph AG[Agent engine — deterministic TS]
      SC[Scout] --> ST[Strategist] --> GP[Guardian pre-check<br/>simulate only]
      EX[Executor] --> AU[Auditor]
    end
    REL[CCTP relayer<br/>Iris poller + viem]
  end

  subgraph Stellar["Stellar Testnet (Protocol 30)"]
    ARENA[orbit_arena contract<br/>missions · markets · points · resolution]
    TRES[orbit_treasury contract<br/>policy · proposals · approvals · pause · USDC custody]
    REF[Reflector Pulse<br/>SEP-40]
    RS[RedStone ETH/USD]
    SAC[USDC SAC]
    TMM[CCTP TokenMessengerMinter]
  end

  IRIS[Circle Iris sandbox<br/>attestations]
  subgraph Base["Base Sepolia"]
    MT[MessageTransmitterV2]
    BUSDC[USDC]
  end

  UI <--> API
  WK -- owner signs --> TRES
  WK -- players sign --> ARENA
  ARENA -- reads --> REF & RS
  IDX -- events --> DB
  ARENA -. events .-> IDX
  TRES -. events .-> IDX
  SC -- reads signal --> DB
  GP -- simulateTransaction --> TRES
  EX -- propose / execute<br/>agent key, limited --> TRES
  TRES -- approve + deposit_for_burn ⚠ --> SAC & TMM
  REL -- poll --> IRIS
  REL -- receiveMessage --> MT --> BUSDC
  AU -- verify receipts --> Base & Stellar
```

## 2. Components

### Frontend
- Next.js App Router (current stable 16.5.x), TypeScript, Tailwind CSS 4.3.x.
- Desktop-first command centre.
- Wallet: `@creit.tech/stellar-wallets-kit` 2.8.0 (the stable line; 3.0 is beta).
- Contract clients are generated with `stellar contract bindings typescript`.
- The UI never enforces policy. It only displays the contract's verdicts.
- Every simulated element carries a visible `SIMULATED` badge.

### Backend (local, $0)
- Next.js route handlers plus a small long-running worker process for the indexer, the agent tick and the relayer. One command (`npm run demo`) starts both.
- **SQLite is a read model only.** Authoritative state for treasury, policy, proposals, markets and points lives on-chain. The DB can be rebuilt from chain events, plus locally persisted CCTP evidence.
- Driver choice (Node built-in `node:sqlite` vs `better-sqlite3`) is decided in Phase 1 based on Windows build reliability.
- Indexer: Soroban RPC `getEvents` against `https://soroban-testnet.stellar.org`. ⚠ The public RPC keeps events for a limited window, so the indexer must run during the demo period and persist everything it sees.

### Stellar contracts
Two contracts (rationale in `smart-contract-design.md`):
1. **`orbit_treasury`:** holds USDC, the owner's policy, the proposal lifecycle, approvals, pause, and the CCTP burn call. **This contract is the Guardian of record.**
2. **`orbit_arena`:** missions, markets, virtual points, predictions, and oracle-guarded resolution.

Treasury factory, reputation registry and shared executables are stretch or future items.

### Agent engine
- Deterministic TypeScript modules (Scout, Strategist, Guardian pre-check, Executor, Auditor), described in `agent-system.md`. No LLM is required.
- The Executor holds a **testnet-only agent keypair** loaded from `.env`, which is never committed. The contract only lets that key call `propose` and `execute`. It cannot withdraw, change policy or unpause.

### Policy enforcement
- **On-chain, in `orbit_treasury`.** The agent engine's Guardian pre-check is advisory only: it simulates the call to explain a likely rejection before the agent spends a fee. The contract re-checks everything at `propose` and again at `execute`.

### Prediction resolution
- `orbit_arena.resolve(market_id)` is callable by anyone after the market closes.
- It reads Reflector `price(Other("ETH"), floor(T/300)*300)` and RedStone ETH/USD `read_price_data`.
- It requires both readings to be fresh (within a configured window of T) and to deviate by at most a configured tolerance (e.g. 1%). Otherwise the market stays `Unresolvable` and can be voided by the admin. It is never silently resolved.
- ⚠ The cross-contract call shapes for both oracles must be verified in Phase 1.
- Fallback, if RedStone cannot be called from Soroban: Reflector only, plus a staleness check. The UI labels that resolution "single-source".
- The test-only manual resolver exists **only** in a `--features testutils` build and local tests, never in the deployed contract.

### CCTP integration
- The treasury contract performs approve + `deposit_for_burn` (⚠ spike).
- The off-chain relayer polls Iris, submits `receiveMessage` on Base Sepolia with viem 2.58.x using a testnet-only EVM key from `.env`, and stores the evidence.

### Additional adapters
- LayerZero and Axelar: interface stubs only in documentation. They are not built in the MVP (see `cross-chain-adapters.md`).

### Audit and reputation
- **Auditor:** joins the arena events, proposal events, approval and rejection events, and CCTP evidence into one decision trail per proposal.
- **Reputation:** computed off-chain, deterministically, from on-chain events, using the published formula in `gamification-system.md`. Anyone can recompute it from chain data.
- Stretch: write periodic reputation snapshots on-chain. Future: publish to Stellar 8004.

## 3. Data flow (central scenario)

1. Owner `create_treasury` (deploy plus init, or a factory call) → `set_policy` → deposit USDC.
2. Admin opens market M in `orbit_arena`. Players `predict(M, YES|NO, points)`.
3. After close, anyone calls `resolve(M)`, which reads the oracles. Points are scored.
4. The Scout reads M's consensus, the resolved outcome and fresh oracle prices. The Strategist emits a proposal JSON with `signal_ref = M`.
5. The Guardian pre-check simulates `propose`. The Executor submits `propose`, and the contract returns `AutoApproved`, `NeedsOwnerApproval` or a rejection error.
6. If approval is needed, the owner signs `approve(proposal_id)` in the wallet.
7. The Executor calls `execute(proposal_id)`. The contract re-validates, marks the proposal `Executed`, approves the SAC and burns via CCTP, and emits `cctp_burn` with the nonce.
8. The relayer gets the attestation and mints on Base Sepolia. The Auditor verifies the receipt, and the status becomes `COMPLETED`.
9. Reputation and XP are recomputed. The mission is marked complete.

## 4. Recommended versions (verified on registries 2026-12-18)

| Tool | Version | Note |
|---|---|---|
| Rust | **≥ 1.91.0** (local machine has 1.88.0, so it must be upgraded) | Required by soroban-sdk 30 |
| Rust target | `wasm32v1-none` | `rustup target add wasm32v1-none` |
| soroban-sdk | 30.0.0 | Matches Protocol 30 |
| stellar-cli | 30.1.0 (organisers cite 30.0.1; either works) | `winget install --id Stellar.StellarCLI` or `cargo install --locked stellar-cli` |
| @stellar/stellar-sdk | 17.5.0 (organisers cite 17.4.0) | Node ≥ 22.12 |
| @creit.tech/stellar-wallets-kit | 2.8.0 | |
| viem | 2.58.x | |
| next | 16.5.x | |
| tailwindcss | 4.3.x | |
| Node | 22 LTS or later (local machine has 26.1.0) | Check that the dependencies support Node 26, or pin Node 22 via nvm |

Scaffold Stellar (Vite + React) is the alternative if Next.js integration costs too much time. This is a human decision; see `research/open-questions.md`.
