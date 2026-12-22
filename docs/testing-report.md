# Testing report

## Regression after Arena v2, the EXODUS rename and the "Paper & Forest" redesign (2026-12-22)

Run against a **local production build in hosted mode** (`EXODUS_MODE=hosted`, http://127.0.0.1:3200) on Stellar Testnet. **The hosted production deployment (Vercel) has not been re-verified yet**: it is pending the deploy under the new name.

| Command | Outcome |
|---|---|
| `cargo test` in `contracts/` | **Passed**: arena_v2 22, treasury 30, arena 42 |
| `npm test` (vitest, `packages/core`) | **Passed**: 73/73 |
| `npm run typecheck` | **Passed** |
| `npx eslint .` in `apps/web` | **Passed** (clean) |
| `npm run build` (`next build`) | **Passed** |
| `node apps/web/e2e/smoke.mjs` | **33/33 passed**; screenshots in `docs/screenshots/` regenerated |
| `node apps/web/e2e/journeys.mjs` (wallet-signed, fresh Friendbot-funded testnet keys; no project key used) | **7/7 passed** (below) |

| Journey | Result | Evidence |
|---|---|---|
| J1 Visitor sees live Arena v2 markets | Passed | Rounds #105–#108 shown as live with their opening reference |
| J2 Register and forecast | Passed | New player `GCULD6JXMI22JRCGZGIWNRF6D427HCWSZPR4GE5X2VBGTQ2ULTQSAC45` registered ([`1db5f63d…`](https://stellar.expert/explorer/testnet/tx/1db5f63d7d0d95f1a366ad9a1e58fcea26a65bed9e020717b0b48bb2c39425f8)) and forecast YES 100 ([`d6fa8f2a…`](https://stellar.expert/explorer/testnet/tx/d6fa8f2a40d5fd4b802d3eafb8df64fab74ee079feec001e18d0c85d705ad24f)); points 1000 → 900; the duplicate forecast form is hidden |
| J4 Deploy a treasury, allow a Base recipient, activate an agent | Passed | Owner `GBOTRA55GWGYIWBC53R5BWSS7UOT2DVKPAAS6CTQ6UCIZB2THYGKRZLE` created treasury `CCXOXTKOPO6HIVB7JREYIPI3TXCKQSUCYDVZ26DRYU2JSKI3SGTLW42S`; txs [`30f8c61a…`](https://stellar.expert/explorer/testnet/tx/30f8c61aad652a7b676b2ef4a0d321208dfed062c1c1721e58e842c7165000c4), [`50b2d1a9…`](https://stellar.expert/explorer/testnet/tx/50b2d1a9443297f3981b92da69f4edef90a71c5cb629c870396d4cab82c2a000), [`2c1e3084…`](https://stellar.expert/explorer/testnet/tx/2c1e308458e0b4f923db4e82025896d9d2326a6c41b0008351db190018a94f38) |
| J5 Aggressive agent vs the Guardian | Passed | 13 USDC to Base, tagged mission 15, signal market #105 → Proposal #1 **Rejected (CapPerTx)**; explanation hash verified |
| J6 Paused treasury | Passed | Aggressive Proposal #2 Rejected; the careful agent chose HOLD |
| J7 Revoked agent | Passed | The revoked agent cannot propose (the contract would refuse with `NotAgent`) |
| J8 Mobile 390 px | Passed | No horizontal overflow |

(J3, a duplicate forecast, is checked inside J2: the UI replaces the form, and the contract refuses `AlreadyPredicted` in a contract test.) Still not exercised in a browser: deposit, owner approve/execute, CCTP from a user treasury, withdraw, claim.

---

## Release audit (2026-12-19)

This is the final release regression, run before publication. Everything ran on the developer machine (Windows 11, Node 26.1, Rust 1.92.0, stellar-cli 30.1.0) against **Stellar Testnet** and **Base Sepolia**. No mainnet, no real funds.

**Status legend**

| Status | Meaning |
|---|---|
| Passed | Ran and passed in this regression. |
| Failed | Ran and failed. |
| Blocked | Could not run; the reason is given. |
| Not tested | Not run. |
| Partially verified | Some paths ran; others are covered only by code, unit tests or simulation. |

This report is not a security audit. See `security-review.md`; EXODUS has not been professionally audited.

## Commands run

| Command | Outcome |
|---|---|
| `npm test` (vitest in `packages/core`, then `cargo test` in `contracts/`) | **Passed.** 67/67 vitest (10 files; new: `hosted.test.ts` 5, `explanations.test.ts` 3, 2 keyless-relayer cases). Cargo: 72 passed, 3 ignored (known contract issues), 0 failed |
| `npm run typecheck` | **Passed.** It now runs `next typegen` first: a fresh clone failed before this fix because Next's global route types did not exist yet |
| `npx eslint .` in `apps/web` | **Passed** (clean) |
| `npm run build` | **Passed.** All `/api/*` routes dynamic. Server traces include `config/testnet.json` and `config/evidence-snapshot.json` |
| `node apps/web/e2e/smoke.mjs`, local mode (`npm run demo`, port 3100) | **33/33 passed**; fresh screenshots in `docs/screenshots/` |
| `node apps/web/e2e/smoke.mjs`, **hosted mode** (`EXODUS_MODE=hosted`, empty DB, port 3200) | **33/33 passed**. The create-market check is replaced by a hosted check: banner shown, operator actions labelled, 3 privileged routes → 403 with a guessed admin token |
| **Clean clone** (`git clone` → `npm ci` → `npm run typecheck` → `npm test` → `EXODUS_AGENT_MINUTES=0 PORT=3300 npm run demo`) | **Passed** after the typecheck fix. `npm ci` installed 864 packages from the lockfile; the demo built itself on first start. A fresh read model was seeded from the snapshot (7 proposals with verified reasoning, transfer Completed ✓, no alerts). Smoke against the clone: **33/33** |
| **Production (Vercel)**, `https://exodus-treasury-arena.vercel.app`: `EXODUS_URL=… node apps/web/e2e/smoke.mjs` | **33/33 passed**. The first run gave 30/33, and all 3 failures were harness issues specific to a CDN-served site, fixed in `smoke.mjs`: (1) over HTTP/2, Chrome logs the expected document 404 without a reason phrase; (2) the test clicked "Restart tour" before hydration, because the static HTML is served instantly from the CDN; (3) a strict-mode locator matched the outgoing and incoming spotlight rings. A manual browser run and screenshots confirmed the tour and spotlight work |
| Production API checks | **Passed**: `/api/config` → `mode: hosted`, testnet passphrase; all read routes 200 in < 1 s warm; the 3 privileged routes → 403, even with `x-exodus-admin-token` and a spoofed loopback `x-forwarded-for`; no CORS allow headers; HSTS present; `node:sqlite` works on Vercel's Node 24; snapshot loaded and indexed to the current ledger |
| `npm audit --omit=dev` | 29 advisories (8 high, 9 moderate, 12 low), **all** transitive in Stellar Wallets Kit's bundled browser SDKs (Reown/WalletConnect → zod, NEAR, Solana). next, the Stellar SDK and viem are unaffected. Documented (open-issues #19) |
| Gitleaks 8.30.1: full git history + working tree | 2 findings, both public contract addresses (false positives, recorded in `.gitleaksignore`); everything else was in gitignored build output. Re-run after the final commit: see the release gate |
| Browser-bundle scan (`.next/static`) | **Passed**: no Stellar secret seeds, no key-file names, no key loaders, no `NEXT_PUBLIC_*` variables in the source |
| On-chain evidence re-verification | **Passed**: 22/22 Stellar tx hashes successful (Horizon), 2/2 Base mints successful, both CCTP nonces consumed (`usedNonces = 1`), 4/4 contracts exist, both live Wasm hashes match `config/testnet.json` |
| TTL extension (`stellar contract extend`, testnet XLM) | **Passed**: 4 txs; `check-ttl.ts` → 30.0 days left for the arena and treasury instances |

## Results

| Area | Test | Result | Evidence | Remaining issue |
|---|---|---|---|---|
| Contracts | Treasury unit tests (auth, policy, Guardian at propose + execute, replay, expiry, pause, withdraw, CCTP burn) | Passed | `cargo test`: 42 passed, 1 ignored | T-09 ignored test documents a known bug |
| Contracts | Arena unit tests | Passed | `cargo test`: 30 passed, 2 ignored | A-01 and A-03 need a redeploy |
| Contracts | Owner-signed `execute` and agent `propose` encodings used by the new UI | Partially verified | Testnet **simulation** (never signed or sent): propose → Approved; owner execute on non-approved → `InvalidState`; stranger → `Unauthorized`; executed → `AlreadyExecuted`; lapsed #6 → `InvalidState` | Browser signing needs the user's wallet |
| CCTP | Message parsing, relayer state machine | Passed | `cctp.test.ts` (8), `relayer.test.ts` (17) | — |
| CCTP | Keyless relaying (hosted): tracks attestation, never submits, still verifies someone else's mint | Passed | 2 new relayer tests | — |
| CCTP | Live Stellar → Base Sepolia transfers | Passed | Two verified mints; nonces consumed on MessageTransmitterV2 | — |
| Agents | Strategist, reason hash, dedupe | Passed | `agents.test.ts` (10) | — |
| Agents | Live cycle | Partially verified | A live Vega cycle on 2026-12-19 produced proposal #7 (AwaitingApproval). It was triggered unintentionally by a security probe; see S-19 | #7 expires unapproved |
| Evidence | Snapshot export/import; cursors and worker state excluded | Passed | `hosted.test.ts` | — |
| Evidence | Explanation publishing only on a hash match | Passed | `explanations.test.ts` | — |
| Proposals | Lapsed AwaitingApproval shown as Expired, on-chain status kept | Passed | `hosted.test.ts`; screenshot of `/proposals/6` (hosted) | — |
| API | Read endpoints | Passed | HTTP 200 in local, hosted and clean-clone runs | — |
| API | Privileged guard, local mode | Passed | curl: non-loopback `x-forwarded-for` → 403; foreign `Host` → 403; foreign `Origin` → 403; same-origin localhost → validation (400) | — |
| API | Privileged guard, hosted mode | Passed | curl + smoke: 403 on all three routes, also with `x-exodus-admin-token` | — |
| API | CORS | Passed | Preflight `OPTIONS` from a foreign origin returns no `Access-Control-Allow-*`; GET responses carry none | — |
| API | Input validation | Passed | Bad address → 400; bad treasury id → 400 | — |
| API | Rate limit | Passed | A second `POST /api/sync` within 3 s → 429 (earlier round) | Per-instance limits |
| Web | 12 routes + 404, desktop and mobile, no console errors | Passed | Smoke, three runs (local, hosted, clean clone) | — |
| Web | Tour, verifier modal, form validation, owner gating, wallet picker, mobile nav | Passed | Smoke | — |
| Web | Hosted labels (banner, "Local operator only", operator tools collapsed, "Meet the agents") | Passed | Hosted smoke + screenshots | — |
| Web | Wallet-signed actions (approve, reject, owner execute, manual propose, pause, policy, recipients, agents, deposit, withdraw, deploy, register, predict, claim) | Blocked | Needs the user's own testnet wallet; Claude never signs for the user | `docs/user-testing-guide.md` |
| Security | Secret scans (pending files, history, bundle) | Passed | See the commands above | — |

## User journeys (see `docs/user-testing-guide.md`)

| # | Journey | Status | Notes |
|---|---|---|---|
| 1 | Look around, guided tour | Passed | Smoke (desktop all six steps; mobile four steps then skip) |
| 2 | Check the evidence (transfers, reason-hash verifier, historical #4/#6) | Passed | Smoke + on-chain re-verification |
| 3 | Connect a wallet | Partially verified | The wallet picker opens without errors; an actual connection needs a wallet extension |
| 4 | Register and forecast | Partially verified | Live forecasts exist from CLI identities; browser signing not run |
| 5 | Deploy your own treasury | Blocked | Needs the user's wallet signature |
| 6 | Set policy and allowlists | Blocked | Needs the user's wallet |
| 7 | Deposit | Blocked | Needs the user's wallet and test USDC |
| 8 | Authorise yourself as an agent and propose | Partially verified | `propose` encoding simulated on testnet; signing needs the wallet |
| 9 | Guardian rejection | Passed (live via agents) | Rejections #1, #3, #5 on-chain; same contract path for manual proposals |
| 10 | Approve / reject / execute as owner | Partially verified | Approve + server execute of #2 live (earlier); owner-execute encoding simulated; signing needs the wallet |
| 11 | Pause / unpause | Blocked | Contract tests only; needs the user's wallet |
| 12 | Withdraw | Blocked | Contract tests only; needs the user's wallet |

Journeys marked **Blocked** are not failures: they need a human-held testnet wallet, and the release policy forbids signing on the user's behalf.


## Hosted production verification (2026-12-22, https://exodus-treasury-arena.vercel.app)

| Check | Result |
|---|---|
| Smoke suite (`e2e/smoke.mjs`, 33 checks, desktop + mobile) | **33/33 pass** (after fixing the tour card leaving the viewport on the Arena step) |
| J1 visitor: live markets #108–#111 with opening reference | **Pass** |
| J2 new player registers and forecasts YES 100 (txs `704f5904…`, `e4327df6…`) | **Pass** (after keeping the confirmation visible once the form is replaced) |
| J4 owner deploys treasury `CD6OFKZ27IPWRSSEO6WLDXGQMBLEAWD6OOZJJU3QDQQWPAPUWMEW4Z6A`, allows a Base recipient, activates an agent (txs `65f426c1…`, `d408bd1c…`, `3913db2f…`) | **Pass** |
| J5 agent proposal #1 → Rejected by the Guardian (CapPerTx), mission 15; explanation verified **in the browser** against the on-chain `reason_hash` (see open issue #24) | **Pass** |
| J6 paused treasury: aggressive proposal #2 rejected, careful agent HOLDs | **Pass** |
| J7 revoked agent cannot propose | **Pass** |
| J8 mobile Arena, no horizontal overflow | **Pass** |
| Keeper workflow (manual dispatch on GitHub Actions) | **Pass**: resolved #105–#107 (`Ok`), opened #109–#111, voided #104; scheduled runs not yet observed at the time of writing |
