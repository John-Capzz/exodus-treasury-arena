# Open issues (2026-12-18)

Severity follows `security-review.md`. "Owner" means who must act.

| # | Severity | Issue | Why it is still open | Owner / next action |
|---|---|---|---|---|
| 1 | Medium | **Arena A-01:** the `register` player list lives in instance storage and stops new sign-ups after ~1,600–1,700 players | The fix needs a contract redeploy, which changes the arena ID and orphans the existing evidence | **User decision.** Recommended: leave it for the submission and document it (done). Fix diff in `contract-review.md` §4.1 |
| 2 | Low | **Arena A-03:** overflow on an absurd RedStone price aborts `resolve` instead of disputing | Needs a redeploy | Same decision as #1 |
| 3 | Info | **Treasury T-09:** `approve` on an expired proposal stores `reject=None` (the event says Expired) | Needs a redeploy | Same decision as #1 |
| 4 | Low | **Contract TTL:** about 6.5 days of instance TTL left on 2026-12-18 (expires ~2026-12-25 without writes) | Must be done close to judging | Before 2026-12-24: run `npx tsx scripts/check-ttl.ts`. If under ~10 days, extend the arena and treasury instance and Wasm TTLs with `stellar contract extend` (testnet XLM only). Agent and recipient allowlist entries last ~30 days from their last `set_*` |
| 5 | Medium | **Wallet signing not exercised in automation.** Approve, reject, pause, set_policy, set_recipient, deposit, withdraw, deploy treasury, register, predict, claim | Needs a human with a browser wallet | **User**: see "Manual test script" in `testing-report.md` |
| 6 | Low | **Duplicate proposals #4 and #6** (Vega, 6 USDC each) were created before dedupe existed | Owner decision | **User**: approve one in the wallet (this runs a new real CCTP transfer, ~6 USDC testnet) and reject the other. Or reject both |
| 7 | Medium | **Sybil accounts** can farm leaderboard XP if they forecast correctly | Inherent to free virtual points; no free identity layer | Accepted and documented |
| 8 | Low | **Two-source markets need the worker running** around `resolve_at` (RedStone keeps only its latest price) | Oracle limitation | Keep `npm run dev`/`demo` running during the demo. The resolver voids provably unresolvable markets |
| 9 | Low | **Privileged UI actions** (create market, run agent cycle, execute) return 403 on non-local or hosted deployments unless the admin token is used | Deliberate security trade-off | If hosting is ever wanted: set `ORBIT_ADMIN_TOKEN` and keep these as operator-only actions |
| 10 | Info | **The landing page's LayerZero/Axelar mentions** are labelled "planned, not integrated" | Out of scope | — |
| 11 | Info | **No licence file** | User choice (Phase 0 recommendation: Apache-2.0) | **User** |
| 12 | Info | **Name collision:** an "OrbitEscrow" submission exists in the same hackathon | User choice | **User** |
| 13 | Info | **Contract style warnings:** 4 clippy warnings (`clone_on_copy` ×3, `manual_abs_diff`) in contract code | Changing contract code would change the Wasm | Fix with the next redeploy |
| 14 | Info | **Reason-hash duplication:** the browser hash check duplicates `canonicalJson` (`apps/web/components/reason-verify.tsx`) | Kept separate so the browser bundle does not import server code | If `packages/core/src/views.ts#canonicalJson` changes, update both |
| 16 | Low | **Market #5 strike rounding:** the question text says "$0.1181", but the on-chain strike is **$0.12**. Market creation used to round strikes to cents. The market resolved NO against the on-chain $0.12. It is immutable, and the UI shows both values honestly | Fixed for new markets (`strikeToFixed14`, 7 decimals, unit-tested in `admin.test.ts`) | Mention it if a judge asks; do not reuse market #5 as evidence of precise strikes |
| 15 | Info | **Public RPC keeps ~7 days of events** | Infrastructure limit | The local `data/orbit.sqlite` preserves everything seen; back it up before the demo |

## Resolved in this round

| Issue | Status |
|---|---|
| Indexer watched only 5 contracts | Fixed + tested |
| Duplicate agent proposals | Fixed + tested |
| Constant cost-efficiency score, placeholder badge dates and evidence | Fixed + tested |
| Missed resolution window left markets stuck | Resolver policy + auto-void; market #2 voided live |
| Relayer: invalid attestation retried forever; nonce-used stall | Fixed + tested |
| Unauthenticated server-key endpoints reachable from the LAN | Fixed (loopback bind + guard + token option) |
| Outdated README and CLAUDE.md | Rewritten |
