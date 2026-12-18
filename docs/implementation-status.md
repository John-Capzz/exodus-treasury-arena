# Implementation status (2026-12-18)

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

## Web UI (`apps/web`)

| Feature | Status | Evidence |
|---|---|---|
| 11 screens + 404, desktop and mobile | **Verified** (render) | `apps/web/e2e/smoke.mjs`: 25/25 route checks; 35 screenshots in `docs/screenshots/` |
| Design system, dashboard, live orbital flow | **Verified** (render, real data) | Screenshots; the flow uses overview data only |
| Guided tour (first visit, next/back/skip, persisted, restartable) | **Verified** | Smoke interaction checks (desktop and mobile) |
| In-browser reason-hash verification | **Verified** | Smoke check: proposal #6 matches |
| Create-market form validation, owner gating, wallet picker | **Verified** (up to signing) | Smoke checks |
| Wallet-signed actions: approve, reject, pause, policy, recipients, agents, deposit, withdraw, deploy treasury, register, predict, claim | **Untested in a browser** | Needs the user's testnet wallet: see `testing-report.md` |
| Execute button / modal | **Untested** | No proposal is in Approved state right now |

## Not built (by decision)

- LLM-based agents (deterministic rules by design; $0 and reproducible).
- LayerZero / Axelar adapters (labelled as planned, not integrated).
- Hosting (local-only recommended; server-held keys).
