# Testing report (2026-12-18)

This covers the final integration regression after the redesign and the engineering work. Everything ran on the developer machine (Windows 11, Node 26.1, Rust 1.92.0, stellar-cli 30.1.0) against **Stellar Testnet** and **Base Sepolia**. No mainnet, no real funds.

**Status legend**

| Status | Meaning |
|---|---|
| Passed | Ran and passed in this regression. |
| Failed | Ran and failed. |
| Blocked | Could not run; the reason is given. |
| Not tested | Not run. |
| Partially verified | Some paths ran; others are covered only by code or unit tests. |

This report is not a security audit. See `security-review.md`; ORBIT has not been professionally audited.

## Commands run

| Command | Outcome |
|---|---|
| `npm test` (vitest in `packages/core`, then `cargo test` in `contracts/`) | 57/57 vitest passed (incl. 4 strike-encoding tests added with the redesign). Cargo: 72 passed, 3 ignored, 0 failed. |
| `npm run typecheck` (core + web `tsc --noEmit`) | Clean. |
| `npx eslint .` in `apps/web` | Clean. |
| `npm run build` (`next build`) | Passed; every `/api/*` route is dynamic. |
| `ORBIT_AGENT_MINUTES=0 npm run demo` | Production server + worker up on `127.0.0.1:3100`; agent loop paused. |
| `node apps/web/e2e/smoke.mjs` (against the production build, after the "Daylight Orbit" redesign) | **33/33 passed**, with fresh screenshots written to `docs/screenshots/`. The tour check follows the new step order (welcome → Arena → agents → treasury → approvals → cross-chain); the mobile run now covers four steps instead of two. |
| `curl` checks on the API (see below) | All as expected. |

During this regression, `npm test` failed in its cargo half. From the repo root, rustup ignored `contracts/rust-toolchain.toml` and picked rustc 1.88. The script now runs `cd contracts && cargo test`, so the pinned 1.92.0 is used. No test was changed.

## Results

| Area | Test | Result | Evidence | Remaining issue |
|---|---|---|---|---|
| Contracts | Treasury unit tests (auth, policy, Guardian at propose + execute, replay, expiry, pause, withdraw, CCTP burn) | Passed | `cargo test`: 42 passed, 1 ignored | T-09 ignored test documents a known bug (`contract-review.md`) |
| Contracts | Arena unit tests (missions, markets, predict, two-oracle resolve, stale/void, claim) | Passed | `cargo test`: 30 passed, 2 ignored | A-01 and A-03 ignored tests document known bugs; fixing them needs a redeploy |
| Contracts | Deployed contracts reachable, TTL | Passed | `scripts/check-ttl.ts`: about 6.5 days left on 2026-12-18 | TTL must be extended before judging (user action) |
| CCTP | Message parse / layout (nonce, recipient, amount, fees) | Passed | `cctp.test.ts` (8) with a real message fixture | — |
| CCTP | Relayer state machine (restart, duplicate nonce, wrong recipient/amount/domain, 429 backoff, revert, race, missing receipt) | Passed | `relayer.test.ts` (15) | — |
| CCTP | Live Stellar → Base Sepolia transfers | Passed | Two burns minted and independently verified: `0xebca6e8b…` (1 USDC) and `0x38fd6a07…` (6 USDC). `/api/transfers` shows both `Completed`, `verified: true`. Relayer EVM nonce 0→2 (no duplicates). | — |
| Agents | Strategist, explanation hash = on-chain `reason_hash`, dedupe, HOLD | Passed | `agents.test.ts` (10) | Dedupe not triggered live (no matching signal since the fix) |
| Agents | Live cycle | Partially verified | Live Vega cycle returned HOLD (oracle deviation 67 bps). Earlier live proposals #1–#6 exist on-chain. | Auto-generation is kept off (`ORBIT_AGENT_MINUTES=0`) by design |
| Resolver | Resolve / retry / void policy | Passed | `resolver.test.ts` (9); live: markets #1 and #4 resolved YES, #5 resolved NO, #2 voided (`a33c2a23…`) | — |
| Indexer | More than 5 contracts, per-group cursors, failure reporting | Passed | `indexer.test.ts` (4, 12 contracts) | — |
| Scoring | XP, reputation components, achievements, provisional ranks | Passed | `scoring.test.ts` (7) | Nobody has 5+ resolved forecasts yet, so every forecaster rank is provisional |
| API | Read endpoints (`overview`, `agents`, `leaderboard`, `markets`, `proposals`, `transfers`, `config`, `audit`) | Passed | HTTP 200 on the production server; overview has no alerts, worker heartbeat current, agent loop `paused` | — |
| API | Privileged guard | Passed | `POST /api/markets` with `x-forwarded-for: 8.8.8.8` → 403 | Host check is defence-in-depth only (`security-review.md`) |
| API | Rate limit | Passed | A second `POST /api/sync` within 3 s → 429 | Limits are in-memory and per-process |
| API | 409 duplicate response on agent cycle | Partially verified | Code + unit test of `findDuplicate` | Not triggered over HTTP live |
| Web | 12 routes + 404, desktop (1440 px) and mobile (390 px), no console errors | Passed | `smoke.mjs` route checks (25) | — |
| Web | Guided tour (auto-start, next/back/keys, spotlight, skip, persist, restart), desktop + mobile | Passed | `smoke.mjs` | — |
| Web | Reason-hash verifier modal (proposal #6) | Passed | `smoke.mjs` | — |
| Web | Create-market and add-treasury validation; owner controls disabled without a wallet | Passed | `smoke.mjs` (no submission) | — |
| Web | Command dashboard: approvals gated, orbital flow drawn from live data | Passed | `smoke.mjs`; `docs/screenshots/command-desktop.png` | — |
| Web | Wallet picker opens | Passed | `smoke.mjs` | — |
| Web | Mobile navigation | Passed | `smoke.mjs` | — |
| Web | Wallet-signed actions (approve, reject, pause, policy, recipients, agents, deposit, withdraw, deploy treasury, register, predict, claim) | Blocked | Needs the user's own testnet wallet extension; never signed on the user's behalf | See the manual test script below |
| Web | Execute modal | Blocked | No proposal is in `Approved` state; approving #4 or #6 would start a real 6 USDC CCTP transfer, which needs the user's decision | — |
| Web | 403 / 409 / 429 error toasts in the UI | Partially verified | API side verified by curl; the UI path is verified by code review only | — |
| Security | Secret scan of the pending changes (Stellar secret seeds, hex private keys, `.env`) | Passed | 47 pending text files: no `S…` 56-character seeds, no 64-hex keys, no key/mnemonic keywords, no `.env` tracked or pending | Scan the full history again before publishing |

## User journeys

| Journey | Status | Notes |
|---|---|---|
| A. Visitor explores the landing page, tour and dashboards | Passed | Smoke routes + tour |
| B. Player registers, forecasts and claims | Partially verified | Forecasts placed from CLI identities live. Browser signing not tested. Claim tested by contract tests only. |
| C. Agent signal → proposal → Guardian → owner decision | Passed (live via CLI/worker) | Proposals #1–#6; Guardian rejections #1, #3, #5; #2 approved and executed |
| D. Approved proposal → CCTP burn → attestation → Base mint → verified | Passed | Two verified mints |
| E. Market resolution with two oracles, and void when impossible | Passed | Markets #1, #2, #4, #5 |
| F. Owner pauses / changes policy from the browser | Blocked | Needs the user's wallet |
| G. Leaderboard and reputation reflect verified outcomes | Partially verified | Formula verified; live data is still provisional |

## Manual test script (wallet signing)

Use a **testnet-only** wallet (for example Freighter on Testnet) holding no real assets. Never share its secret key. Start the app with:

```powershell
$env:ORBIT_AGENT_MINUTES=0; npm run demo
```

Then open `http://127.0.0.1:3100`.

**Owner flow** (the wallet must be the treasury owner; otherwise the owner controls stay disabled, which is the correct behaviour):

1. Connect the wallet. The header shows the address and the network as Testnet.
2. On **Treasury → Policy**, change the per-transaction cap. Sign. Check the transaction on stellar.expert and that the new value shows after the next sync.
3. On **Proposals → #4 or #6**, choose **Reject** for one of them and sign. The status becomes `Rejected`.
   - Approving the other one starts a real 6 USDC testnet CCTP transfer to Base Sepolia. Do this only if you want a third live transfer.
4. Press **Pause**, sign, and check that the dashboard shows the paused alert. Then press **Unpause** and sign.
5. Optional: deposit 1 testnet USDC, then withdraw it.

**Player flow** (any testnet wallet with XLM from Friendbot):

1. Connect. On **Arena**, press **Register** and sign.
2. Open an open market and place a forecast. Sign. Check that the forecast appears on the market detail page.
3. After the market resolves, press **Claim** and sign. XP should update on the **Leaderboard**.

Record each transaction hash in `docs/submission-evidence.md`.
