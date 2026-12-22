# EXODUS Smart-Contract Review

**This is not a professional audit.** It is an internal review of the two EXODUS Soroban contracts: a manual read of the code plus a larger unit-test suite. The reviewer is part of the project team. Nothing here is a guarantee of security. EXODUS runs on Stellar **testnet** only and holds no real funds.

| | |
|---|---|
| Date | 2026-12-18 |
| Contracts | `contracts/treasury` (`orbit-treasury`), `contracts/arena` (`orbit-arena`) |
| Toolchain | Rust 1.92.0 (`contracts/rust-toolchain.toml`), soroban-sdk 30.0.0, soroban-env-host 30.0.1 |
| Deployed state | Both contracts are deployed on testnet. **No contract logic was changed** (`src/lib.rs` and `src/types.rs` are untouched), so the repository still matches the deployed Wasm. Only `src/test.rs` changed. |

## 1. Scope

In scope:

- `contracts/treasury/src/{lib.rs,types.rs}`: Guardian policy, agents, recipients, the proposal state machine, local transfers and CCTP burns, pause and withdraw.
- `contracts/arena/src/{lib.rs,types.rs}`: missions, markets, the virtual-points ledger, Reflector and RedStone resolution, claim and void.

Out of scope:

- Circle CCTP, the Reflector and RedStone contracts, and the Stellar Asset Contract. These are treated as trusted external dependencies.
- `contracts/probes/*`, the web app, the agents and the relayer.
- Deployment scripts and the testnet network configuration.

## 2. Method

1. **Baseline:** `cd contracts && cargo test`. Result: treasury 20 passed and arena 13 passed, with 0 failed and 0 ignored.
2. **Manual review:** I read both contracts line by line against the checklist in §5 and §6: authorization, the order of the Guardian rules, cap arithmetic, the day boundary, recipient and domain matching, the state machine, replay, expiry, CCTP dust and allowance, withdraw paths, storage TTL, events, points accounting, oracle paths and void rules.
3. **Tests:** I added a test for every behaviour on the checklist that had no test yet. Authorization tests use `mock_auths` with a single signer, which shows that the *wrong* signer is refused. A global `set_auths(&[])` would not show that.
   - Where the code behaves as designed, the test pins that behaviour.
   - Where a test exposed a genuine bug, the test is kept with `#[ignore = "BUG: …"]` (see §4). The contract was not changed.
4. **Clippy:** `cargo clippy --all-targets`. I fixed warnings only in test code.

## 3. Authorization matrix

"Auth" means the address whose `require_auth()` the function calls. Soroban's auth framework handles nonces and signature replay.

### 3.1 Treasury

| Function | Who may call (auth) | Extra on-chain checks | Works while paused | Tested by |
|---|---|---|---|---|
| `__constructor` | deployer (once) | `validate_policy` | n/a | fixture |
| `set_policy` | owner | `validate_policy`; bumps `policy_version` | yes | `owner_actions_fail_without_auth`, `non_owner_cannot_call_any_owner_function`, `invalid_policy_is_refused` |
| `set_agent` | owner | none | yes | `non_owner_cannot_call_any_owner_function` |
| `set_recipient` | owner | `Remote(27, _)` refused | yes | `non_owner_…`, `recipient_and_destination_mismatches_are_rejected` |
| `pause` / `unpause` | owner | none | yes | `non_owner_…`, `owner_actions_require_owner_signature` |
| `withdraw(to, amount)` | owner | `amount > 0`; USDC (`cfg.usdc`) only; bounded by balance | **yes** | `pause_blocks_agents_but_not_owner_withdrawal`, `withdraw_is_bounded_by_balance_and_pays_only_usdc`, `invalid_amounts_…` |
| `approve(id)` | owner | status must be `AwaitingApproval`; expiry → `Expired` | yes (execution is guarded) | `invalid_approval_and_rejection_transitions`, `expired_proposal_cannot_execute` |
| `reject(id)` | owner | status must be `AwaitingApproval` or `Approved` | yes | `invalid_approval_and_rejection_transitions`, `executed_proposal_cannot_be_replayed_…` |
| `propose(agent, input)` | `agent` | `agent` is active; Guardian verdict is stored (never panics on a policy violation) | records `Rejected(Paused)` | `only_registered_agents_can_propose`, `propose_requires_the_agents_own_signature` |
| `execute(caller, id)` | `caller` | `caller` is the owner or the proposing agent; the agent must still be active unless the caller is the owner; status `Approved`; not expired; full Guardian re-run incl. interval; threshold re-check | no (`Rejected(Paused)`, also for the owner) | `execute_and_cancel_require_the_callers_signature`, `another_agent_cannot_execute_or_cancel`, `deactivated_agent_cannot_execute_but_owner_can`, `owner_execution_is_also_guarded_while_paused` |
| `cancel(caller, id)` | `caller` | `caller` is the owner or the proposing agent; status `AwaitingApproval` or `Approved` | yes | `another_agent_cannot_execute_or_cancel`, `execute_and_cancel_require_…` |
| `check(input)` and all views | anyone (read-only) | none | yes | `guardian_rule_order_and_remaining_reasons` |

Who can move funds out:

- `execute`: an agent or the owner, within the policy, to allowlisted recipients only.
- `withdraw`: the owner only, to any address.

No other path transfers, approves or burns tokens.

### 3.2 Arena

| Function | Who may call (auth) | Checks | Tested by |
|---|---|---|---|
| `__constructor` | deployer (once) | none | fixture |
| `set_redstone_feed` | admin | none (can overwrite a feed at any time) | `non_admin_cannot_call_admin_functions` |
| `create_mission` | admin | `end > start` | `non_admin_…`, `invalid_market_specs_more_cases` |
| `create_market` | admin | `open < close ≤ resolve_at`, `strike > 0`, `1 ≤ tolerance_bps ≤ 1000`, feed exists if two sources are required, mission exists | `non_admin_…`, `invalid_market_specs_are_refused`, `invalid_market_specs_more_cases` |
| `void` | admin | not `Resolved` or `Void`; and either `Disputed`/`Unresolved` or more than 24 h after `resolve_at` | `non_admin_…`, `void_rules`, `cannot_void_a_resolved_market_or_too_early` |
| `register(player)` | `player` | idempotent: one allowance per address | `register_grants_points_once`, `player_actions_require_the_players_signature` |
| `predict(player, …)` | `player` | market `Open`, `open ≤ now < close`, one prediction per player, `0 < points ≤ balance` | `prediction_window_and_rules`, `invalid_forecasts_are_refused`, `player_actions_…` |
| `resolve(market)` | **anyone** (no auth) | `now ≥ resolve_at`; status `Open`, `Disputed` or `Unresolved` | `invalid_resolutions_are_refused`, the oracle tests |
| `claim(player, market)` | `player` | prediction exists, not yet claimed, market `Resolved` or `Void` | `claim_rules`, `void_claim_cannot_be_repeated`, `player_actions_…` |
| views | anyone | none | various |

## 4. Findings

Severity scale:

- **Critical:** loss or theft of funds, or a bypass of the policy.
- **High:** a privileged action is possible without authorization, or funds get stuck.
- **Medium:** a permissionless denial of service, or broken accounting.
- **Low:** an edge-case malfunction with limited impact.
- **Info:** a design note.

Status values:

- **tested:** the behaviour is pinned by a passing test.
- **confirmed:** a failing `#[ignore]`d test reproduces a bug.
- **needs-redeploy:** fixing it would change the Wasm.
- **accepted:** a known limitation, kept on purpose.

**No Critical or High findings.** I found no path where an agent can exceed the policy, move funds to a non-allowlisted recipient, execute twice, or act without the owner's approval above the threshold. I also found no path where a non-owner can change the policy, pause, approve or withdraw.

| ID | Sev. | Component | Description | Impact | Status | Test |
|---|---|---|---|---|---|---|
| A-01 | **Medium** | arena `register` | Every new player is appended to `Key::Players`, a `Vec<Address>` in **instance** storage. The instance entry grows without bound. Between 1,600 and 1,700 registrations it passes the 65,536-byte contract-data entry limit (the host's default limit, measured in the test host as `size: 65548 > 65536`). From then on, every `register` of a new address fails. Registration is permissionless and testnet accounts are free, so one Sybil script can trigger it. Every call also loads the whole instance, so fees for all users rise as the list grows. | Permanent DoS of onboarding new players. Existing players can still predict, resolve and claim. Instance writes that do not grow the entry (mission and market counters) keep working until the entry is full. A new RedStone feed (`set_redstone_feed`) cannot be added once the entry is full. The exact threshold depends on the network's `contract_data_entry_size_bytes` setting, but the list is unbounded either way. | confirmed, needs-redeploy | `registration_keeps_working_after_many_players` (ignored, takes about 2 min) |
| A-02 | Info | arena | Sybil: any new address gets 1,000 points. Points are virtual and cannot be redeemed, so nothing of value is at stake. Raw consensus and leaderboards can still be skewed. | Leaderboard and consensus integrity | accepted (already in risk register S10) | `sybil_registration_is_unlimited_per_address` |
| A-03 | Low | arena `resolve` | If RedStone returns an absurd price (≈1e30 at 8 decimals), the price still fits in `i128` after scaling, but `diff * 10_000` overflows. With `overflow-checks = true` the call aborts instead of recording `Disagree`. The market stays `Open` until a sane value arrives. After `max_skew` it can only become `Unresolved` and then `Void`. `deviation_bps` is also stored with `as u32`, which truncates. | Liveness only, and only with a malfunctioning or hostile oracle. The admin can still void the market after the grace period. | confirmed, needs-redeploy | `absurd_secondary_price_is_disputed_not_aborted` (ignored) |
| A-04 | Low | arena `resolve`/`void` | `Disputed` is not terminal. Anyone may call `resolve` again, and the admin may `void` a `Disputed` or `Unresolved` market immediately. RedStone is read as "latest", not "at T". Inside the `max_skew` window, the time a resolver calls therefore decides between `Resolved`, `Disputed` and a void. The *outcome* itself always comes from the Reflector price at T and needs both sources to agree, so no one can force a wrong outcome. | Timing games around `Resolved` vs `Void` (a refund) | tested, accepted | `disputed_market_is_retryable_by_anyone`, `stale_secondary_is_unresolved_and_retryable` |
| A-05 | Info | arena | Liveness: a market that needs two sources can resolve only while RedStone's latest timestamp is within `max_skew_secs` of T. Otherwise it stays `Unresolved` and must be voided after the grace period. | Missed resolutions become refunds | accepted (risk register S9) | `missing_oracles_leave_market_unresolved` |
| A-06 | Info | arena admin trust | The admin is fully trusted for market integrity: they can re-point a RedStone feed at any time, including for live markets, choose staleness, skew and single-source settings, and void any `Open` market 24 h after `resolve_at`. The admin cannot be rotated and the contract cannot be upgraded. | Centralised trust in market integrity | accepted | `void_rules` |
| A-07 | Info | arena events | `void` emits `MarketResolved{outcome:false}`. `resolve` emits `outcome:false` when the market did not resolve. Consumers must read `status` and `check`, not `outcome`. | Indexer or UI misread | accepted | n/a |
| A-08 | Info | arena | A price exactly equal to the strike resolves `false` for both `Above` and `Below`, because the comparisons are strict. Market questions should say "strictly above" or "strictly below". | Wording | tested | `equal_to_strike_is_neither_above_nor_below` |
| A-09 | Info | arena points | Winners get `stake + floor(stake × losing / winning)`. Rounding dust is burned. If nobody is on the winning side, the whole pool is burned. The sum of payouts is never more than the pool, so `claim` cannot inflate points. `claim` cannot run twice and refuses `Open`, `Disputed` and `Unresolved` markets. | None | tested | `payouts_never_exceed_the_pool`, `nobody_on_winning_side_burns_the_pool`, `claim_rules`, `void_claim_cannot_be_repeated` |
| A-10 | Info | arena | `predict` does not check the mission's start and end. `create_market` accepts `open` in the past. Strike and tolerance errors reuse `InvalidTimes`. `resolve_at + 86_400` in `void` could overflow only for `resolve_at` near `u64::MAX`, which only the admin can set. Reflector resolution (300 s) and decimals (14) are hard-coded. | Cosmetic, or limited to the admin | accepted | `invalid_market_specs_more_cases` |
| T-01 | Info | treasury | The owner key is a single point of control. There is no `set_owner` and no upgrade path. Losing the key locks the funds; a compromised key can drain them through `withdraw`. | Key management | accepted (testnet; risk register S15) | n/a |
| T-02 | Low | treasury `withdraw` | `withdraw` pays out `cfg.usdc` only. If the owner ever adds another token to `allowed_assets`, that token can leave the treasury only through proposals. The deployed policy allows USDC only (`scripts/deploy.ts`). | Possible stuck non-USDC balance | accepted (not reachable with the deployed policy) | `withdraw_is_bounded_by_balance_and_pays_only_usdc` |
| T-03 | Info | treasury | `AgentList` and `RecipientList` are `Vec`s in instance storage. They are unbounded but writable by the owner only, so there is no DoS vector. | None in practice | accepted | n/a |
| T-04 | Info | treasury caps | With absurd policy limits (`i128::MAX`), `spent_today + amount` overflows. Overflow checks abort the transaction, so the treasury fails closed with no approval and no state change. `propose` then panics instead of storing a `Rejected` proposal. | None | tested | `absurd_policy_limits_fail_closed_on_overflow` |
| T-05 | Low | treasury `execute` | Any Guardian failure at execution is **terminal** (`Rejected`), even when the condition is temporary: `Paused`, `Interval`, `Balance`, a full daily cap, or a recipient that is temporarily removed. The proposal cannot be retried after unpausing or the next day. An agent calling `execute` too early can therefore void an owner-approved proposal, and the owner has to approve a fresh one. | UX and re-approval cost; fails safe | tested, accepted | `paused_rejection_is_terminal_after_unpause`, `daily_cap_is_rechecked_at_execution_for_preapproved_proposals`, `min_interval_between_executions` |
| T-06 | Info | treasury caps | The daily cap is per **UTC calendar day** (`timestamp / 86400`), not a rolling 24 h window. Up to `2 × daily_limit` can leave the treasury across midnight, limited only by `min_interval_secs`. Spend is charged to the day of *execution*, not of proposal. | Effective worst-case spend is 2× the daily limit in a short window | tested, accepted | `daily_window_is_a_fixed_utc_day`, `proposed_before_midnight_counts_on_execution_day` |
| T-07 | Info | storage TTL | Agent and recipient flags (persistent) are bumped only by `set_agent` and `set_recipient`, not by use. They archive after about 30 days without an owner touch. Proposals, `Spent(day)` and arena entries are bumped on write (about 30 days). The instance is bumped on write calls only, to about 7 days. After a quiet week the instance itself may be archived. Archived entries are **restorable** (`stellar contract restore`, or the automatic restore in simulation), not lost. Before demos and judging, check the TTLs and restore or extend if needed. | Operational: transactions need a restore first | tested (allowlist TTL) | `allowlist_entries_are_not_ttl_bumped_by_use` |
| T-08 | Info | treasury fee | The Guardian requires `max_fee × 10 < amount`. With CCTP's `max_fee` in 7-decimal local units (`docs/cctp-integration-research.md`), this caps the fee below 10 % of the amount. That is stricter than CCTP's own canonical check, so no reverts can come from it. The `Policy` comment says "stroops" while the in-code comment talks about "canonical" units: the units should be documented in one place. The deployed policy has `max_fee = 0`. | None (conservative) | tested | `fee_guard_is_stricter_than_cctp` |
| T-09 | Info | treasury `approve` | Calling `approve` on an expired proposal stores `status = Expired` but leaves `reject = None`, while the emitted event says `Reject::Expired`. The `execute` path sets both. | Inconsistent state vs event for indexers | confirmed, needs-redeploy (cosmetic) | `approve_after_expiry_records_expired_reason` (ignored) |
| T-10 | Info | treasury CCTP | A CCTP burn of `amount` sends `amount − amount % 10`. The dust (≤ 9 stroops) stays in the treasury, but the full `amount` is charged to `Spent(day)`. The `Executed` event carries both `amount` and `burned`. The SAC allowance to the TokenMessengerMinter (TMM) equals the burned amount, expires after 100 ledgers, and is fully used, so no allowance is left over. Note: risk register S8 says "caps are checked on the canonical burned amount". In fact they are checked on the full amount, which is more conservative. | None (conservative) | tested | `cctp_allowance_is_fully_consumed_and_dust_counts_toward_daily_spend`, `cctp_burn_uses_contract_as_caller_and_strips_dust` |
| T-11 | Info | treasury | A proposal stuck in `AwaitingApproval` stays in that state after its expiry until someone calls `approve` (which marks it `Expired`) or `cancel`. UIs must compare `expires_at` with the current time. | Display | accepted | `expired_proposal_cannot_execute` |
| T-12 | Info | treasury | The owner can execute an `Approved` proposal whose agent has since been deactivated. The deactivated agent can no longer execute it but can still cancel it. | Design choice | tested | `deactivated_agent_cannot_execute_but_owner_can` |

### 4.1 Proposed fixes (not applied: each would require a redeploy)

**A-01**: keep players in per-index persistent entries instead of one growing instance `Vec`, and page the view.

```diff
--- a/contracts/arena/src/types.rs
+++ b/contracts/arena/src/types.rs
@@ pub enum Key {
-    Players,
+    PlayerCount,
+    PlayerAt(u32),
--- a/contracts/arena/src/lib.rs
+++ b/contracts/arena/src/lib.rs
@@ pub fn register(e: Env, player: Address) -> i128 {
         set_p(&e, &k, &true);
         set_p(&e, &Key::Points(player.clone()), &POINTS_ALLOWANCE);
-        let mut list: Vec<Address> = e.storage().instance().get(&Key::Players).unwrap_or(Vec::new(&e));
-        list.push_back(player.clone());
-        e.storage().instance().set(&Key::Players, &list);
+        let n: u32 = e.storage().instance().get(&Key::PlayerCount).unwrap_or(0);
+        set_p(&e, &Key::PlayerAt(n), &player);
+        e.storage().instance().set(&Key::PlayerCount, &(n + 1));
         bump(&e);
@@
-    pub fn players(e: Env) -> Vec<Address> {
-        e.storage().instance().get(&Key::Players).unwrap_or(Vec::new(&e))
+    pub fn players(e: Env, start: u32, limit: u32) -> Vec<Address> {
+        let n: u32 = e.storage().instance().get(&Key::PlayerCount).unwrap_or(0);
+        let mut out = Vec::new(&e);
+        for i in start..n.min(start.saturating_add(limit.min(200))) {
+            if let Some(a) = e.storage().persistent().get(&Key::PlayerAt(i)) { out.push_back(a); }
+        }
+        out
     }
```

Alternative with no view change: drop the list completely and rebuild the player set off-chain from the `Registered` events.

**A-03**: checked arithmetic in the deviation computation.

```diff
--- a/contracts/arena/src/lib.rs
+++ b/contracts/arena/src/lib.rs
@@ pub fn resolve(e: Env, market: u64) -> ResolveCheck {
-                        let diff = (snap.reflector_price - scaled).abs();
-                        let bps = diff * 10_000 / snap.reflector_price;
-                        snap.deviation_bps = bps as u32;
+                        let diff = (snap.reflector_price - scaled).abs();
+                        let bps = diff.checked_mul(10_000).map(|v| v / snap.reflector_price).unwrap_or(i128::MAX);
+                        snap.deviation_bps = u32::try_from(bps).unwrap_or(u32::MAX);
```

**T-09**: record the reason as well as the status.

```diff
--- a/contracts/treasury/src/lib.rs
+++ b/contracts/treasury/src/lib.rs
@@ pub fn approve(e: Env, id: u64) {
         if e.ledger().timestamp() > p.expires_at {
             p.status = Status::Expired;
+            p.reject = Reject::Expired;
             save_proposal(&e, &p);
```

**Redeploy consequences**, for any of these fixes:

- Each fix produces a new Wasm hash and a **new contract ID**. Neither contract has an upgrade entry point, and the treasury and arena are constructed with immutable owner and admin values.
- All on-chain state stays at the old address: missions, markets, predictions, points, proposals, the evidence transaction hashes and the treasury's USDC balance.
- The treasury owner would have to `withdraw` and re-fund the new treasury. Agents, recipients and the policy would have to be set again.
- Every contract ID in the web app, agents, relayer, `.env` and `docs/submission-evidence.md` would need updating.
- The A-01 fix also changes the `players()` view signature. A grep found no caller in `apps/` or `packages/`.

**Recommendation:** do **not** redeploy for the submission.

- A-01 is the only finding with a permissionless trigger. It blocks onboarding only, never funds, and the arena moves no value.
- Document A-01, A-03 and T-09 as known issues. Apply the fixes in the source only after the judging window, or together with a planned redeploy.
- This decision belongs to the lead and the user.

## 5. Treasury checklist

| Area | Result |
|---|---|
| Owner, agent and admin `require_auth` | Every owner function calls `require_owner` first. `propose`, `execute` and `cancel` authenticate the address passed in, then check its role. Signatures from the wrong party are refused (tested for all 8 owner functions, `propose`, `execute` and `cancel`). |
| Order of policy enforcement | Paused → SourceChain → Asset → Amount → CapPerTx → CapDaily → Destination → Recipient (domain match + allowlist) → Fee (cap, then CCTP bound) → Balance → Interval (execution only). The first failing rule is recorded. Tested. |
| Caps | Per-tx and daily caps are re-checked at execution. Pre-approved proposals cannot collectively exceed the daily cap. There is no negative-amount bypass (`amount < 1` or `< 10`). Overflow fails closed. The cap uses a fixed UTC day (T-06). |
| Recipients and destinations | `Stellar` recipients only with `dest_domain == 27`. `Remote(d, _)` only with `d == dest_domain != 27`. `Remote(27, _)` cannot be allowlisted. Allowlist removal blocks execution. CCTP uses the domain from the stored recipient, which is checked to equal `dest_domain`. |
| State machine | `approve`: AwaitingApproval → Approved or Expired. `reject`: AwaitingApproval or Approved → Rejected(Owner). `cancel`: AwaitingApproval or Approved → Cancelled. `execute`: Approved → Executed, Expired, Rejected(reason) or AwaitingApproval (threshold lowered). Every other transition reverts with `InvalidState`, `AlreadyExecuted` or `ProposalNotFound`. Tested. |
| Replay and duplicates | `Executed` is stored before the token or CCTP call. Re-execution gives `AlreadyExecuted`, from the agent and from the owner. Identical input gets a new id and is checked again. Soroban prevents reentrancy into the contract. |
| Policy change, pause, expiry | Execution re-validates against the current policy, pause flag, balance, interval and threshold. Expiry is checked first, and `expires_at` itself is still valid. |
| CCTP | The burn amount has its dust removed. The contract is the `caller`. `destination_caller` is zero. Finality is 2000. The allowance equals the burned amount, expires after 100 ledgers, and is fully used. |
| Balance and withdraw | The balance is checked at propose and at execute. `withdraw` is owner-only, works while paused, needs a positive amount, is bounded by the token balance, and covers USDC only (T-02). |
| Events | Each state change emits exactly one event. One inconsistency: T-09. |

## 6. Arena checklist

| Area | Result |
|---|---|
| Points accounting | Allowance once per address. A stake debits the balance before it is recorded. Payouts are rounded down, so total points never grow from claims. No double claim. Claims are refused on `Open`, `Disputed` and `Unresolved`. Void refunds the exact stake. With a 1,000-point allowance, `i128` overflow is unreachable. |
| Prediction window | `open ≤ now < close`, the market must be `Open`, one prediction per market, `0 < points ≤ balance`. Unregistered players have a balance of 0 and are refused. |
| Resolution | `now ≥ resolve_at`. Reflector must be fresh (`|ts − T| ≤ max_staleness`, inclusive) and positive. Two-source markets also need a RedStone value that is positive, can be scaled, has `|ts − T| ≤ max_skew`, lies within `tolerance_bps` (inclusive), and is on the same side of the strike. Otherwise the market becomes `Disputed` (disagreement or outcome split) or `Unresolved` (missing or stale), and stays retryable. `Resolved` is final. |
| Void | Admin only. Allowed on `Disputed` or `Unresolved` at any time, or on `Open` more than 24 h after `resolve_at`. Never on `Resolved` or `Void`. |
| Sybil | Unlimited registrations (A-02, accepted). The size limit on the registration list is a DoS vector (A-01). |

## 7. Test inventory

Commands (run from `contracts/`):

```
cargo test                           # default suite
cargo test -p orbit-treasury -- --ignored
cargo test -p orbit-arena -- --ignored  # includes the ~2 min A-01 reproduction
cargo clippy --all-targets
```

| Suite | Before | After (passed / ignored) | New tests |
|---|---|---|---|
| `orbit-treasury` | 20 passed | **42 passed, 1 ignored** (43) | 23 |
| `orbit-arena` | 13 passed | **30 passed, 2 ignored** (32) | 19 |
| Total | 33 | **72 passed, 3 ignored, 0 failed** | 42 |

The 3 ignored tests are the confirmed bugs A-01, A-03 and T-09. Running them with `--ignored` gives 3 failures, as expected:

- T-09: `left: (Expired, None) right: (Expired, Expired)`.
- A-03: `left: Err(Ok(Error(Context, InvalidAction))) right: Ok(Ok(Disagree))`.
- A-01: `contract data entry … LedgerKeyContractInstance … size: 65548 > 65536`.

All 33 original tests are unchanged and still pass. In test code I only removed the redundant `#![cfg(test)]` inner attribute (clippy `duplicated_attributes`) and annotated the existing `transmute` calls in the arena fixture (clippy `missing_transmute_annotations`).

New treasury tests:

- `non_owner_cannot_call_any_owner_function`
- `propose_requires_the_agents_own_signature`
- `execute_and_cancel_require_the_callers_signature`
- `invalid_amounts_are_rejected_not_panicking`
- `guardian_rule_order_and_remaining_reasons`
- `fee_guard_is_stricter_than_cctp`
- `recipient_and_destination_mismatches_are_rejected`
- `daily_cap_is_rechecked_at_execution_for_preapproved_proposals`
- `daily_window_is_a_fixed_utc_day`
- `proposed_before_midnight_counts_on_execution_day`
- `absurd_policy_limits_fail_closed_on_overflow`
- `invalid_approval_and_rejection_transitions`
- `executed_proposal_cannot_be_replayed_rejected_or_cancelled`
- `auto_approved_proposal_expires_at_execution`
- `owner_approved_proposal_expires_at_execution`
- `approve_after_expiry_records_expired_reason` *(ignored, T-09)*
- `paused_rejection_is_terminal_after_unpause`
- `owner_execution_is_also_guarded_while_paused`
- `deactivated_agent_cannot_execute_but_owner_can`
- `cctp_allowance_is_fully_consumed_and_dust_counts_toward_daily_spend`
- `raised_threshold_does_not_auto_approve_pending_proposal`
- `withdraw_is_bounded_by_balance_and_pays_only_usdc`
- `allowlist_entries_are_not_ttl_bumped_by_use`

New arena tests:

- `non_admin_cannot_call_admin_functions`
- `player_actions_require_the_players_signature`
- `invalid_forecasts_are_refused`
- `cannot_predict_on_a_settled_market`
- `invalid_resolutions_are_refused`
- `missing_oracles_leave_market_unresolved`
- `stale_primary_is_retryable_and_staleness_bound_is_inclusive`
- `disputed_market_is_retryable_by_anyone`
- `equal_to_strike_is_neither_above_nor_below`
- `tolerance_bound_is_inclusive`
- `claim_rules`
- `void_claim_cannot_be_repeated`
- `void_rules`
- `payouts_never_exceed_the_pool`
- `nobody_on_winning_side_burns_the_pool`
- `sybil_registration_is_unlimited_per_address`
- `registration_keeps_working_after_many_players` *(ignored, A-01)*
- `absurd_secondary_price_is_disputed_not_aborted` *(ignored, A-03)*
- `invalid_market_specs_more_cases`

**Clippy** (`cargo clippy --all-targets`): no warnings remain in test code. Four warnings remain in contract code and were left alone on purpose, because changing them would change the Wasm:

- `clippy::clone_on_copy` ×3 in `treasury/src/lib.rs` (`status.clone()`, `verdict.clone()`).
- `clippy::manual_abs_diff` ×1 in `arena/src/lib.rs` (`abs_diff`).

All four are style warnings with no effect on behaviour.

## 8. Remaining risks and limitations of this review

- **Not an audit.** One reviewer, manual reading, and unit tests in the native test host. I did no fuzzing, no property-based testing and no formal verification.
- **External contracts are mocked.** `MockTmm`, `MockReflector` and `MockRedStone` follow the interfaces as the code assumes them. Differences in the real Circle TMM (for example the units of `max_fee`), in Reflector (decimals, timestamp semantics) or in RedStone (timestamps in ms, 8 decimals) are not covered by these tests. Only the testnet evidence covers them.
- **Resource limits** in the test host are the SDK defaults. The real testnet settings can differ (relevant for A-01).
- **TTL and archival** (T-07): check the live TTLs of the instance and entries before the demo or judging, and restore or extend if needed.
- **Trust assumptions:** the treasury owner and the arena admin are fully trusted single keys, with no rotation and no upgrade path.
- **Test snapshots** (`test_snapshots/`) are gitignored and were regenerated locally. I deleted the multi-MB snapshot files written by the failing or exploratory runs.
