# Product Blueprint

## 1. The operating loop

```mermaid
flowchart LR
  A[Arena<br/>missions & forecasts] -->|resolved outcome + consensus| B[Signal engine]
  B -->|Signal w/ sources| C[Agents<br/>Scout → Strategist]
  C -->|proposal + reason_hash| D[Guardian<br/>orbit_treasury policy]
  D -->|AwaitingApproval| H[Human owner]
  H -->|approve / reject / pause| D
  D -->|Approved| E[Executor → CCTP]
  E -->|burn → attest → mint| F[Auditor]
  F -->|evidence| G[Reputation & XP]
  G -->|ranks, seasons| A
```

Each module consumes the previous module's output. If you remove one, the loop breaks. That is how we test that every feature belongs.

## 2. Modules

| Module | Responsibility | Inputs | Outputs | Where it lives | Scope |
|---|---|---|---|---|---|
| Arena | Missions, YES/NO markets, virtual points, resolution | Admin market definitions, player predictions, oracles | Market state, outcome, oracle snapshot | `orbit_arena` contract | MVP |
| Signal engine | Consensus, distribution, accuracy-weighted consensus, disagreement, freshness | Arena events, oracle reads | `Signal` records | Server (TS) | MVP |
| Scout | Gathers signals and treasury state | Signal engine, RPC | Context for the Strategist | Server | MVP |
| Strategist | Picks a permitted strategy and explains it | Context, owner objectives | Proposal draft + explanation | Server | MVP |
| Guardian | Enforces policy | Proposal | Verdict + reason code, on-chain | `orbit_treasury` (+ advisory pre-check) | MVP |
| Human control | Policy, approvals, pause, withdraw | Owner's wallet | Signed transactions | UI + `orbit_treasury` | MVP |
| Executor | Submits approved actions | Approved proposals | Stellar transactions | Server (agent key) | MVP |
| CCTP adapter | Burn, attest, mint | Executed burn | Base Sepolia mint | Contract + relayer | MVP |
| Auditor | Decision trail, verification | All of the above | Trail + flags | Server + UI | MVP |
| Reputation & XP | Scores, ranks, leaderboards | Audit trail, arena results | Scores | Server (deterministic) | MVP (basic) |
| Seasons/tournaments | Grouping and time-boxing | Missions | Season standings | Arena + server | Stretch (one season hard-coded in MVP) |
| ML-DSA approval | Post-quantum second approval for high-value actions | Owner PQ key | On-chain verification | `orbit_treasury` | Stretch |
| Muxed attribution | Per-mission/agent deposit attribution | W-addresses | Indexed attribution | Indexer | Stretch |
| Treasury factory | One-click treasuries; fleet upgrades | — | Instances | Factory contract | Stretch/Future |
| LayerZero/Axelar | Messaging adapters | — | — | — | Future |
| Confidential treasury | Hidden balances | — | — | — | Future (testnet preview only, unaudited) |
| MPP agent budgets | Agents pay for data/inference | — | — | — | Future |

## 3. Screens (9)

| Screen | Key content | MVP depth |
|---|---|---|
| Overview | Balances, active mission, agent status, pending approvals, latest transfers, signals, the cross-chain flow map | Full |
| Arena | Active markets, YES/NO bars, close countdown, forecast history, resolution with both oracle readings | Full |
| Missions | Mission cards: objective, window, scoring, evidence links | Basic |
| Agents | Agent identity cards: role, rank, reputation breakdown, proposals, compliance rate | Full |
| Treasury | Balance, deposits and transfers, supported asset (USDC), supported chains | Full |
| Policies | Policy editor (caps, threshold, domains, recipients, interval), pause/unpause, withdraw | Full |
| Cross-chain | Transfer timeline: source tx → attestation → destination tx, with status and explorer links | Full |
| Leaderboard | Separate human forecaster and agent boards | Basic |
| Activity / Audit | Per-proposal decision trail, filters for Rejected, Expired and Stuck | Full |

## 4. Visual direction

*Superseded on 2026-12-18 by the "Daylight" redesign, and again on 2026-12-22 by "Paper & Forest". The current system is in `apps/web/DESIGN.md`.*
- Light-first: a warm ivory canvas, white surfaces and navy ink.
- Colour roles:
  - cobalt for brand and action;
  - coral for the Arena and energy;
  - lavender for agents;
  - sky for Base;
  - green, amber and red for status.
- Signature element: an illustrated planetary flow map. The treasury is the central planet (forest green since 2026-12-22), and each step of the loop (Forecast, Strategise, Guard, Approve, Execute, Verify) is its own coloured world. Live proposals and transfers travel along it.
- Mission cards, agent crew identities and clean timelines. No neon, no glassmorphism, no generic dashboard tiles.
- Every simulated or unverified element carries a `SIMULATED` or `UNVERIFIED` badge.

## 5. Honest-status principle

The app shows a status ribbon on every evidence item:
- `ON-CHAIN ✓`: linked transaction hash.
- `PENDING`.
- `SIMULATED`.
- `FAILED`.

The README's feature-status table must match the ribbons.
