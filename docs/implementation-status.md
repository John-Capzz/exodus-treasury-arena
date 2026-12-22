# Implementation status (release audit, 2026-12-19; updated 2026-12-22)

> **2026-12-22:** renamed ORBIT → EXODUS (legacy on-chain/local identifiers keep the old name; see README "Known limitations"), UI restyled to "Paper & Forest", Arena v2 + keeper + browser agent activation added. Verified on a local production build in hosted mode; the hosted production deployment is **not yet re-verified** (pending deploy).

Legend:
- **Verified**: exercised end to end on testnet, or by automated tests against real data.
- **Partial**: implemented and tested in parts; some path not exercised.
- **Untested**: built but not exercised.
- **Mocked**: simulated. There is currently nothing mocked in the product; mocks exist only inside unit tests.

## Contracts (deployed on Stellar Testnet)

| Feature | Status | Evidence |
|---|---|---|
| Treasury: policy, agents, recipients, propose with the Guardian, approve/reject, execute with the Guardian re-run, pause, withdraw | **Verified** | 42 contract tests; live proposals #1–#6, Guardian rejections #1, #3, #5 (CapPerTx) |
| Treasury: CCTP burn with the contract as caller | **Verified** | Burn `d79464a9…` → Base mint `0x38fd6a07…` (verified) |
| Arena: missions, markets, register, predict | **Verified** | 30 contract tests; 3 missions and 5 markets live, forecasts from 2 identities |
| Arena: two-oracle resolution (Reflector + RedStone) | **Verified** | Markets #1 and #4 resolved YES (deviation 2 and 18 bps) |
| Arena: single-source market | **Verified** | Market #5 resolved NO from Reflector history |
| Arena: refuse stale secondary → Unresolved → Void | **Verified** | Market #2 StaleSecondary → voided (`a33c2a23…`) |
| Arena: claim | **Partial** | Contract tests only; no live claim yet (it needs the player's wallet) |
| Arena v2 (`orbit_arena_v2`, `CDZYB5K5…DOULS`, deployed 2026-12-20): 4 recurring templates, missions 11–15, permissionless open/resolve/void-after-grace, Reflector opening reference | **Verified** | 22 contract tests; rounds #101–#108 live on testnet (`submission-evidence.md`) |
| Arena v2: two-oracle round with a stale RedStone feed → Disputed | **Verified** | Round #104 Disputed / StaleSecondary (`2332738d…`) |
| Arena v2: round past Reflector's ~24 h history → void (refund) | **Verified** | Rounds #101–#103 voided on 2026-12-22 |
| Known contract issues A-01, A-03, T-09 | Open | `contract-review.md`; fixing them needs a redeploy |

## Backend (`packages/core`, worker, API)

| Feature | Status | Evidence |
|---|---|---|
| Indexer (any number of contracts, per-group cursors, idempotent) | **Verified** | `indexer.test.ts`; live indexing |
| Scout (oracles, deviation, momentum, consensus signals) | **Verified** | Live signals in `/api/signals` |
| Strategist (Vega / Rigel, explanation hash = on-chain `reason_hash`) | **Verified** | `agents.test.ts`; live proposals show `explanationVerified: true` |
| Guardian dry-run by the careful agent | **Verified** | Code path plus live HOLD decisions |
| Proposal deduplication | **Partial** | Unit tests; not triggered live (no equivalent signal since the fix) |
| Executor (auto-execute Approved; contract re-checks) | **Verified** | Proposal #2 executed by the worker |
| CCTP relayer (attestation, validation, nonce check, mint, verification, recovery) | **Verified** | 2 live verified mints; 15 relayer unit tests (restart, duplicate, wrong recipient/amount/domain, 429, revert, race) |
| Resolver policy (resolve, retry, void when provably impossible) | **Verified** | `resolver.test.ts`; live void of market #2 |
| Reputation and XP (evidence-based components, penalties, achievements) | **Verified** (formula) / **Partial** (live) | `scoring.test.ts`. Live forecasters have resolved forecasts, but nobody has 5+ yet |
| API access control (loopback / admin token, rate limits) | **Verified** | curl: 403 for non-loopback `x-forwarded-for`, 429 rate limit |
| Worker heartbeat and system health | **Verified** | `/api/overview.system` rendered on the dashboard |
| Hosted (keyless) mode: privileged routes always 403, throttled keyless refresh, hosted labels in the overview | **Verified** | `hosted.test.ts`; hosted production build on a local port: config `mode: hosted`, 403 on all privileged routes (even with a token), overview without worker alerts; hosted smoke 33/33 |
| Evidence snapshot (`config/evidence-snapshot.json`): export plus load into an empty read model | **Verified** | `hosted.test.ts`; a fresh hosted DB served 43 events, 6 explanations, 2 transfers, then indexed new events |
| Burn discovery from `executed` events (owner-executed CCTP burns are tracked) | **Partial** | Code + unit tests for keyless relaying; no new live burn (that needs a wallet-signed execute) |
| Hash-verified explanation publishing (`POST /api/explanations`) | **Verified** (unit) | `explanations.test.ts` (match, mismatch, malformed, oversized) |
| Lapsed proposals shown as Expired (raw on-chain status kept) | **Verified** | `hosted.test.ts`; `/proposals/6` shows Expired + historical note |
| Arena v2 keeper (`packages/core/src/keeper.ts`, `scripts/keeper-once.ts`, GitHub Actions every ~10 min, throwaway key, no secrets) | **Partial** | Code and workflow in the repo; the scheduled workflow can only be observed once the renamed public repo is live. GitHub may delay schedules |
| Keyless agent plan (`/api/agent/plan`: Scout → Strategist → Guardian dry-run) | **Verified** | `journeys.mjs` J5–J6 |

## Web UI (`apps/web`)

| Feature | Status | Evidence |
|---|---|---|
| 11 screens + 404, desktop and mobile ("Paper & Forest" design, 2026-12-22, superseding the 2026-12-18 "Daylight" redesign) | **Verified** (render) | `apps/web/e2e/smoke.mjs` against the production build: 33/33 (24 route checks + 404 + 8 interactions); screenshots regenerated 2026-12-22 in `docs/screenshots/` |
| Design system (`apps/web/DESIGN.md`: off-white paper, forest green `#1f4d3d`, Bodoni Moda, Pinyon Script, Jost, JetBrains Mono; logo and favicon unchanged), Overview dashboard, live flow map | **Verified** (render, real data) | Screenshots. The flow map, dashboard pulses and agent statuses use API data only |
| Guided tour (six stops in loop order: welcome, Arena, agents, treasury, approvals, cross-chain; next/back/skip/close; persisted; restartable) | **Verified** | Smoke tour checks (desktop: all six steps; mobile: four steps then skip) |
| Proposal decision room (what, why, policy, what happens next, owner-gated decision panel) | **Verified** (render) | Smoke: `/proposals/6`; Approve disabled without the owner wallet |
| In-browser reason-hash verification | **Verified** | Smoke check: proposal #6 matches |
| Create-market form validation, owner gating, wallet picker | **Verified** (up to signing) | Smoke checks |
| Wallet-signed actions: register, predict, deploy treasury, allow recipient, activate/revoke agent, agent propose, pause | **Verified** | `apps/web/e2e/journeys.mjs` 7/7 with fresh Friendbot-funded testnet keys (2026-12-22, local hosted-mode build) |
| Agent activation (browser testnet key in `localStorage`, owner-signed `set_agent`, Guardian rejection CapPerTx, rejection while paused, revoke) | **Verified** | Journeys J4–J7; treasury `CCXOXTKO…LW42S` |
| Arena v2 market view (Live rounds with opening reference; forecast) | **Verified** | Journeys J1–J2 |
| Visitor **Open next round** / **Resolve now (permissionless)** buttons | **Partial** | Built; not exercised by the journeys |
| Wallet-signed actions: approve, reject, policy, deposit, withdraw, claim | **Untested in a browser** | Needs a testnet wallet and (for deposit) test USDC: see `testing-report.md` |
| Owner-signed Execute (wallet) | **Partial** | Argument encoding verified by testnet simulation (owner caller accepted by auth; state errors as expected); browser signing needs the user's wallet |
| Manual "Propose as an agent" form (tester's own treasury) | **Partial** | `propose` encoding verified by testnet simulation (→ Approved for 1 USDC under threshold); browser signing needs the user's wallet |
| Server Executor button (local operator instance only) | **Untested** | No proposal is in Approved state right now |

## Not built (by decision)

- LLM-based agents (deterministic rules by design; $0 and reproducible).
- LayerZero / Axelar adapters (labelled as planned, not integrated).
- Server-key automation on the public host (by design: hosted mode is keyless; operator actions run locally).
