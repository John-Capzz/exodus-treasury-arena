# ORBIT security review (internal, 2026-12-18)

> **This is NOT a professional audit.** It is an internal review by the build team (manual review + automated tests). Contract-level details: [`contract-review.md`](contract-review.md). Planning-era risk register: [`security-and-risk-register.md`](security-and-risk-register.md).
> Scope: Soroban contracts (treasury, arena), `packages/core` (agents, relayer, resolver, indexer, scoring, API facade), `apps/web/app/api/**`, operational setup. Testnet only; no real funds.

## Summary

- No Critical or High issue is open.
- One **High** issue in the application layer was found and fixed (privileged API reachable from the LAN).
- The contracts have one **Medium** issue (A-01: arena registration list can outgrow instance storage). It is documented and would need a redeploy; nothing was redeployed.
- Agent caps, recipient and destination allowlists, owner approval and replay protection are enforced **on-chain** and covered by tests.

## Findings

| ID | Severity | Component | What can happen | Status | How tested | Remaining risk |
|---|---|---|---|---|---|---|
| S-01 | **High** | API (`/api/markets`, `/api/agents/[id]/cycle`, `/api/proposals/[id]/execute`) | These routes sign with server-held testnet keys (arena admin, agent keys). The dev server was bound to `0.0.0.0` with no auth, so anyone on the LAN could create markets, trigger agent proposals or execute approved proposals | **Fixed**. Next is bound to `127.0.0.1` by default (`ORBIT_HOST`). `requirePrivileged()` requires `ORBIT_ADMIN_TOKEN` (timing-safe compare) when it is set; otherwise every `x-forwarded-for` hop must be loopback. Per-route rate limits | curl: a request carrying a non-loopback `x-forwarded-for` gets **403** on all three routes; local requests reach input validation (400 for a bad asset, "not Approved" for execute). Netstat shows `127.0.0.1:3100` | The `Host` header check is defence-in-depth only (Next does not derive `req.url` from Host). Hosting publicly requires setting `ORBIT_ADMIN_TOKEN`, and the UI's privileged buttons then return 403 by design |
| S-02 | Medium | Relayer | An attested message with the wrong domain or recipient was treated as a transient error and retried forever; the amount was not checked | **Fixed**. `validateAttested()` checks source 27, destination domain, `mintRecipient` and `amount × 10 == burned`. A mismatch is terminal `Failed`, never minted | `relayer.test.ts`: wrong recipient, amount and domain → Failed, `receiveOnBase` never called | None known |
| S-03 | Medium | Relayer | If a nonce was already consumed (crash between submit and persist, or a third-party relayer), the transfer stalled with no recovery, and manual action risked confusion | **Fixed**. `findMintTxByNonce()` locates the `MessageReceived` log (topic verified against a real receipt) and verifies that tx. Never resubmits. A reverted tx that lost a race follows the winner | `relayer.test.ts` (5 cases) | Log search covers ~350k blocks (~8 days) |
| S-04 | Medium | Relayer | A dropped destination tx (no receipt) left an unexplained Minting state | **Fixed**. After 30 min it is flagged for manual review. It is never auto-resubmitted | Code review | Needs a human if it ever happens |
| S-05 | Medium | Indexer | Only the first 5 watched contracts were indexed. A 5th or later user treasury would silently miss events, leaving its audit trail incomplete | **Fixed**. Contracts are grouped by 5 (RPC filter limit), each group has its own cursor, and failures are reported (`index_errors`) | `indexer.test.ts`: 12 contracts all indexed, idempotent rerun, failing group reported | — |
| S-06 | Medium | Agents | Duplicate pending proposals (same agent, route, amount, mission and market) cause approval fatigue and could consume the daily cap twice if both are approved | **Fixed**. `findDuplicate()` runs before anything is stored or submitted; the API returns 409 `{duplicateOf}` | `agents.test.ts` (3 cases). Live: not triggered (Vega held) | Proposals #4 and #6 were created before the fix (both 6 USDC). The owner should reject one |
| S-07 | Medium | Arena (contract A-01) | `register` appends to an instance-storage list; past ~1,600–1,700 players the instance exceeds 64 KiB and all new registrations fail | **Open: needs redeploy**. Documented with a fix diff in `contract-review.md` | Ignored test `registration_keeps_working_after_many_players` reproduces it | Sign-ups only; no value at risk. A redeploy changes the contract ID and evidence |
| S-08 | Medium | Arena / scoring | Fake accounts get 1,000 virtual points each, so the leaderboard can be gamed | **Mitigated**. XP comes only from oracle-resolved correct forecasts; zero-resolved players sort last; provisional flag below 5 resolved | `scoring.test.ts` (sybil earns 0 XP) | Many accounts with correct forecasts can still farm XP. Points are virtual and non-redeemable |
| S-09 | Medium | Resolver | Worker downtime past the RedStone skew window left two-source markets stuck Unresolved | **Fixed (policy)**. `decideResolution()` retries while a valid window can exist and voids (points refundable) only when resolution is provably impossible. No prices are invented | `resolver.test.ts` (9 cases). Live: market #2 voided (tx `a33c2a23…`) | Keep the worker running near market resolve times |
| S-10 | Medium | Operations | Server-held testnet keys: the Stellar CLI keystore and `~/.orbit/evm-relayer.key` are plaintext on the dev machine | **Accepted**: testnet only, outside the repo, never logged | Secret scan before each commit | Use fresh keys for any hosted deployment |
| S-11 | Low | Arena (A-03) | An absurd RedStone price (~1e30) overflows the deviation maths and aborts `resolve` instead of Disputing | Open: needs redeploy | Ignored test | RedStone is a trusted feed; retry and void paths exist |
| S-12 | Low | Treasury (T-05) | Any Guardian failure at execution (paused, interval, balance, daily cap) is terminal; an early execute wastes an approval | Accepted (fails safe) | Contract tests | The owner re-approves a new proposal |
| S-13 | Low | Treasury (T-06) | The daily cap resets at 00:00 UTC (fixed window), so up to 2× `daily_limit` can leave across midnight | Accepted, documented | `daily_window_is_a_fixed_utc_day` | Use a smaller daily limit if this matters |
| S-14 | Low | Operations (T-07) | Contract instance TTL is extended only by writes (~7 days). Currently about 6.5 days left (2026-12-18) | **Action before judging**: check with `npx tsx scripts/check-ttl.ts` and extend | Live read | Archived entries are restorable; no loss |
| S-15 | Low | Scoring | Placeholder achievement dates (`now`), missing evidence, constant cost efficiency | **Fixed**. Real forecast tx and time; Laplace mean of real CCTP fees; Apex requires top-1 | `scoring.test.ts` | — |
| S-16 | Low | API | In-process rate limits reset on restart and are per process | Accepted (local demo) | Manual (`/api/sync` → 429 on the second call) | — |
| S-17 | Info | Treasury (T-09) | `approve` on an expired proposal stores `reject=None` while the event says Expired | Open (cosmetic; needs redeploy) | Ignored test | — |
| S-18 | Info | API | `ensureTreasury` auto-registers treasuries seen via GET routes (max 20), after an on-chain config check (USDC SAC + Circle TMM) | Accepted: read-only indexing only | Code review | A contract could fake `config()`, which gets it indexed but nothing more |

## Authorization (enforced where)

| Action | Who | Enforced by |
|---|---|---|
| Policy, pause/unpause, approve/reject, allowlists, withdraw | Treasury owner (wallet) | `require_auth` in contract (tested: `non_owner_cannot_call_any_owner_function`) |
| Propose | Allowlisted agent | Contract (`propose_requires_the_agents_own_signature`) |
| Execute | The proposing agent or the owner; only `Approved`; Guardian re-run; single execution | Contract (`executed_proposal_cannot_be_replayed…`, `deactivated_agent_cannot_execute_but_owner_can`) |
| CCTP burn | Treasury contract only, to an allowlisted `Remote(6, recipient)` | Contract |
| Mission/market creation, void | Arena admin | Contract (`non_admin_cannot_call_admin_functions`) + API guard |
| Resolve | Anyone; the contract reads the oracles itself | Contract |
| Register, predict, claim | The player's own signature | Contract (`player_actions_require_the_players_signature`) |

## Secrets handling

- No `.env` files exist in the repo. `.gitignore` covers `.env*`, keys, `.stellar/`, `data/`, `*.sqlite`.
- A pre-commit scan for Stellar secret seeds (`S…`, 56 chars) and hex private keys found none.
- Keys are loaded at runtime from the Stellar CLI keystore or `~/.orbit`, and are never printed. Logs contain tx hashes and addresses only.
