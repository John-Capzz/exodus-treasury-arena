# Open issues (release audit, 2026-12-19)

Severity follows `security-review.md`. "Owner" means who must act.

| # | Severity | Issue | Why it is still open | Owner / next action |
|---|---|---|---|---|
| 1 | Medium | **Arena A-01:** the `register` player list lives in instance storage and stops new sign-ups after ~1,600–1,700 players | The fix needs a contract redeploy, which changes the arena ID and orphans the existing evidence | **User decision.** Recommended: leave it for the submission and document it (done). Fix diff in `contract-review.md` §4.1 |
| 2 | Low | **Arena A-03:** overflow on an absurd RedStone price aborts `resolve` instead of disputing | Needs a redeploy | Same decision as #1 |
| 3 | Info | **Treasury T-09:** `approve` on an expired proposal stores `reject=None` (the event says Expired) | Needs a redeploy | Same decision as #1 |
| 4 | Low | **Contract TTL.** Extended on 2026-12-19 by ~30 days (518,400 ledgers): arena and demo-treasury instances plus both Wasm entries now live until ledger ~6,846,272 (≈ 2027-01-18). Persistent entries (proposals, markets, agent/recipient allowlists) keep their own TTLs, extended by writes | Periodic | Before judging ends: `npx tsx scripts/check-ttl.ts`. Extension txs are in `submission-evidence.md` |
| 5 | Medium | **Wallet signing not exercised in automation.** Approve, reject, execute (owner), propose (manual), pause, set_policy, set_recipient, set_agent, deposit, withdraw, deploy treasury, register, predict, claim | Needs a human with a browser wallet; Claude never signs for the user | **User**: `docs/user-testing-guide.md` (journeys 1–12). The encodings of the new owner-execute and manual-propose calls were verified by testnet **simulation** |
| 6 | Info | **Proposals #4 and #6** (Vega, 6 USDC each, created before dedupe) passed their deadline unapproved | Historical | Shown as **Expired (historical)**: the on-chain record still reads AwaitingApproval until any call touches it; the contract refuses execution (`InvalidState`, verified by simulation) and marks them Expired on approve. **Do not approve.** No action needed |
| 17 | Info | **Proposal #7** (Vega, 6 USDC CCTP → Base) was created on 2026-12-19 by a release-audit API probe on the local instance (a request with a spoofed `Host` header reached the loopback-only agent-cycle route; see S-19) | A genuine Guardian-checked proposal; needs owner approval; nothing moved | Leave it: it expires on its own 24 h after creation. **Do not approve.** |
| 7 | Medium | **Sybil accounts** can farm leaderboard XP if they forecast correctly | Inherent to free virtual points; no free identity layer | Accepted and documented |
| 8 | Low | **Two-source markets need the operator worker running** around `resolve_at` (RedStone keeps only its latest price) | Oracle limitation; the hosted demo has no worker | Keep `npm run demo` running locally near resolve times. `resolve` is permissionless on-chain; the resolver voids provably unresolvable markets |
| 9 | Low | **Operator-only actions** (agent cycles, create market, agent Executor, market-resolution automation, Base mints) do not exist on the public demo | Deliberate: the hosted demo holds no keys | Labelled in the UI; HTTP 403 in hosted mode. Run locally to use them |
| 10 | Info | **The landing page's LayerZero/Axelar mentions** are labelled "planned, not integrated" | Out of scope | — |
| 12 | Info | **Name collision:** an "OrbitEscrow" submission exists in the same hackathon | User choice | **User** |
| 13 | Info | **Contract style warnings:** 4 clippy warnings (`clone_on_copy` ×3, `manual_abs_diff`) in contract code | Changing contract code would change the Wasm | Fix with the next redeploy |
| 14 | Info | **`canonicalJson` exists three times** (`packages/core/src/views.ts`, `apps/web/components/reason-verify.tsx`, `apps/web/components/treasury-forms.tsx`) | Kept separate so the browser bundle does not import server code | If one changes, change all three. `explanations.test.ts` and the reason-verify smoke check catch drift |
| 15 | Info | **Public RPC keeps ~7 days of events** | Infrastructure limit | Mitigated: `config/evidence-snapshot.json` preserves the public evidence. Re-export with `npx tsx scripts/export-evidence.ts` before the final push |
| 16 | Low | **Market #5 strike rounding:** the question text says "$0.1181", but the on-chain strike is **$0.12**. Market creation used to round strikes to cents. The market resolved NO against the on-chain $0.12. It is immutable, and the UI shows both values honestly | Fixed for new markets (`strikeToFixed14`, 7 decimals, unit-tested in `admin.test.ts`) | Mention it if a judge asks; do not reuse market #5 as evidence of precise strikes |
| 18 | Low | **The hosted read model is per serverless instance** (`/tmp`), rebuilt from the snapshot plus the chain. Manual-proposal explanations published on one instance may be missing on another until re-published | Serverless has no shared disk; a free shared DB is out of scope | Explanations are hash-verified, so any instance accepts a re-publish. The on-chain `reason_hash` is authoritative |
| 19 | Low | **Wallet-kit transitive advisories** (`npm audit --omit=dev`: 8 high, 9 moderate, 12 low), all inside Stellar Wallets Kit's bundled WalletConnect/Reown, NEAR and Solana SDKs (zod memory exhaustion, semver ReDoS, elliptic) | Browser-only; the only offered fix is a two-major downgrade of the wallet kit | Track upstream. next, the Stellar SDK and viem have no findings |

## Resolved in the release audit (2026-12-19)

| Issue | Status |
|---|---|
| No licence (#11) | **Apache-2.0** `LICENSE` added; `license` field in every package |
| Contract TTL near expiry (#4) | Extended ~30 days (4 testnet txs) |
| Judges could not test owner actions (the demo owner key is a developer CLI identity; there is no ownership transfer) | **Deploy-your-own-treasury path** documented, plus an **owner-signed Execute** and a **manual propose-as-agent** form, so a tester owns every step |
| Hosting would expose server-key actions or show a dead dashboard | **Hosted mode**: no keys; privileged routes always 403; throttled keyless refresh (indexing, burn discovery, attestation polling, mint verification); committed evidence snapshot |
| Burns executed outside the server Executor were not tracked | `discoverBurns()` creates the transfer from the treasury's `executed` event (keyless relaying unit-tested) |
| Expired proposals displayed as "awaiting approval" | Lapsed proposals display as Expired, with the raw on-chain status alongside (unit-tested) |
| DNS-rebinding / foreign-Host requests to loopback privileged routes (S-19) | `Host` and `Origin` must be loopback names; verified with curl |

## Resolved earlier

| Issue | Status |
|---|---|
| Indexer watched only 5 contracts | Fixed + tested |
| Duplicate agent proposals | Fixed + tested |
| Constant cost-efficiency score, placeholder badge dates and evidence | Fixed + tested |
| Missed resolution window left markets stuck | Resolver policy + auto-void; market #2 voided live |
| Relayer: invalid attestation retried forever; nonce-used stall | Fixed + tested |
| Unauthenticated server-key endpoints reachable from the LAN | Fixed (loopback bind + guard + token option) |
| Outdated README and CLAUDE.md | Rewritten |
