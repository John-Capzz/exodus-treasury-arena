# Smart Contract Design (proposal; no contracts written yet)

Target: **soroban-sdk 30.0.0, Protocol 30, Stellar Testnet.** Items marked ⚠ need the Phase 1 spike.

## 1. Why two contracts, not six

The brief lists six conceptual modules: TreasuryFactory, TreasuryVault, PolicyManager, MissionRegistry, PredictionMarket and ReputationRegistry. We merge them into **two deployable contracts**:

| Contract | Absorbs | Why |
|---|---|---|
| `orbit_treasury` | TreasuryVault + PolicyManager + proposal and approval logic + CCTP call | Policy checks and fund movement **must be in the same contract call**. Splitting them adds cross-contract auth surface and makes a bypass more likely |
| `orbit_arena` | MissionRegistry + PredictionMarket + resolution + points | Missions group markets; both share admin and season state |
| *(off-chain)* | ReputationRegistry | Computed deterministically from on-chain events. An on-chain snapshot is stretch |
| *(stretch)* | TreasuryFactory | MVP deploys a treasury instance from the uploaded Wasm hash via the frontend. A factory, optionally with Protocol 28 shared executables, is stretch |

**One treasury contract instance per treasury.** The treasury's identity is its contract address. This keeps funds isolated and lets the contract itself be the CCTP `caller` ⚠.

## 2. `orbit_treasury`

### State

| Key | Storage | Type |
|---|---|---|
| `Owner` | instance | `Address` |
| `Usdc` | instance | `Address` (SAC `CBIELTK6…DAMA` on testnet) |
| `CctpTmm` | instance | `Address` (`CDNG7HX…RTHP`) |
| `LocalDomain` | instance | `u32` = 27 |
| `Paused` | instance | `bool` |
| `Policy` | instance | `Policy` |
| `PolicyVersion` | instance | `u32` (bumped on every change) |
| `Agent(Address)` | persistent | `AgentInfo { active: bool, label: Symbol }` |
| `Recipient(u32 domain, BytesN<32>)` | persistent | `bool` |
| `Proposal(u64)` | persistent | `Proposal` |
| `NextId` | instance | `u64` |
| `Spent(u64 day_index)` | temporary or persistent | `i128` (7-decimal stroops) |
| `LastExec` | instance | `u64` (timestamp) |

```rust
struct Policy {
  max_per_tx: i128,           // 7-dec stroops, e.g. 50 USDC = 500_000_000
  daily_limit: i128,          // e.g. 200 USDC
  approval_threshold: i128,   // amount > threshold → owner approval
  allowed_domains: Vec<u32>,  // e.g. [27 (local), 6 (Base Sepolia)]
  min_interval_secs: u64,
  max_cctp_fee: i128,         // 0 for Standard transfers
  proposal_ttl_secs: u64,
}

enum Kind { LocalTransfer, CctpBurn }
enum Status { Rejected, AwaitingApproval, Approved, Executed, Cancelled, Expired }

struct Proposal {
  id: u64, agent: Address, kind: Kind, asset: Address, amount: i128,
  dest_domain: u32, recipient: BytesN<32>, max_fee: i128,
  mission_id: u64, signal_ref: u64,       // orbit_arena market id
  reason_hash: BytesN<32>,                // sha256 of the off-chain explanation JSON
  policy_version: u32, created_at: u64, expires_at: u64,
  status: Status, reject_code: u32,
}
```

Only USDC is allowed in the MVP. `asset` must equal `Usdc`, so we do not need a general asset list yet.

### Functions and authorisation

| Function | Auth | Behaviour |
|---|---|---|
| `__constructor(owner, usdc, cctp_tmm, policy)` | deployer | Sets owner and initial policy |
| `set_policy(policy)` | owner | Validates internal consistency (threshold ≤ max_per_tx ≤ daily_limit); bumps version; event `policy_set` |
| `add_agent` / `remove_agent` | owner | Event per change |
| `add_recipient(domain, bytes32)` / `remove_recipient` | owner | Allowlist per destination domain |
| `pause()` / `unpause()` | owner | `pause` always succeeds; event `paused` |
| `withdraw(to, amount)` | owner | Works even when paused, so the owner always keeps control |
| `propose(agent, input) -> (u64, Status)` | `agent.require_auth()`, the agent must be active | **Does not panic on a policy violation.** It records a `Rejected` proposal with a reason code and emits `proposal_rejected`. This gives on-chain evidence of every Guardian rejection |
| `approve(id)` / `reject(id)` | owner | Only from `AwaitingApproval` |
| `execute(id)` | agent who proposed, or owner | Re-validates **everything** against the *current* policy, pause, expiry, daily spend, interval and allowlist. Then sets `Executed` and updates spend **before** making the external call |
| `cancel(id)` | owner or proposing agent | |
| Views | — | `policy`, `proposal(id)`, `spent_today`, `is_paused`, `agents` |

### Guardian checks (order matters; first failure = reject code)

1. Not paused (`E_PAUSED`)
2. Agent registered and active (`E_AGENT`)
3. `asset == Usdc` (`E_ASSET`)
4. `amount > 0` and the CCTP canonical amount > 0 (`amount - amount % 10 > 0`) (`E_AMOUNT`)
5. `amount ≤ max_per_tx` (`E_CAP_TX`)
6. `spent_today + amount ≤ daily_limit` (`E_CAP_DAY`)
7. `dest_domain ∈ allowed_domains` (`E_DOMAIN`)
8. `Recipient(dest_domain, recipient)` allowlisted (`E_RECIPIENT`)
9. `now − LastExec ≥ min_interval_secs` (checked at execute) (`E_INTERVAL`)
10. `max_fee ≤ max_cctp_fee` and `max_fee < amount` (`E_FEE`)
11. If `amount > approval_threshold`, the proposal becomes `AwaitingApproval`; otherwise `Approved`.

With the brief's example policy (50 / 200 / 25):
- 40 USDC → `AwaitingApproval`.
- 60 USDC → `Rejected(E_CAP_TX)`.
- A transfer to an unlisted chain → `Rejected(E_DOMAIN)`.

### Execution

- **LocalTransfer** (`dest_domain == 27`): `usdc.transfer(this, recipient_address, amount)`. The recipient bytes are decoded back to a Stellar address; the encoding is decided in Phase 2.
  - This also serves as the **fallback demo path** if CCTP from a contract proves infeasible.
- **CctpBurn** (`dest_domain != 27`), ⚠ to be confirmed in the spike:
  1. `usdc.approve(this, cctp_tmm, amount, ledger + N)`
  2. `tmm.deposit_for_burn(this, amount, dest_domain, recipient, usdc, ZERO32, max_fee, 2000)`
  3. Emit `cctp_burn { proposal_id, amount, canonical_amount, dest_domain, recipient }`.

  CCTP's own `MessageSent` event carries the nonce. The relayer reads it from the transaction.

### Events (topics → data)

`policy_set`, `agent_added`, `agent_removed`, `recipient_added`, `recipient_removed`, `paused`, `unpaused`, `withdrawn`, `proposal_created(id, agent, status)`, `proposal_rejected(id, agent, code)`, `proposal_approved(id)`, `proposal_owner_rejected(id)`, `proposal_executed(id, kind)`, `cctp_burn(id, …)`, `proposal_cancelled(id)`.

### Security assumptions

- The owner key is trusted. The agent key is **not** trusted and is assumed compromisable; the policy bounds the worst-case loss to `daily_limit`.
- State changes happen before external calls. There is no re-entry path back into the treasury from the SAC or TMM.
- Re-execution is impossible because the status moves to `Executed` exactly once. Each proposal ID is unique, so the same proposal cannot be replayed.
- Proposals expire. Approvals are tied to the proposal ID and re-validated at execute time, so a policy tightened after approval still applies.
- Persistent-entry TTLs: extend on write. The demo period is short, but document `extend_ttl` thresholds.

## 3. `orbit_arena`

### State

- `Admin`
- `Season { id, start, end }`
- `Mission(u64) { title, kind, start, end, market_ids }`
- `Market(u64)`:
  - `{ question_hash, asset: Symbol /* "ETH" */, strike: i128 /* 14-dec, Reflector scale */, comparator: Above|Below, open, close, resolve_at, status: Open|Closed|Resolved|Unresolvable|Void, outcome: Option<bool>, yes_points, no_points, yes_count, no_count, snapshot: Option<OracleSnapshot> }`
- `Prediction(market, player) { side, points }`
- `Points(player)`: virtual, **non-transferable, non-redeemable**
- `Registered(player, season)`

### Functions

| Function | Auth | Notes |
|---|---|---|
| `register(player)` | player | Grants a one-time season allowance of points (e.g. 1,000) |
| `create_mission`, `create_market` | admin | Question text stored off-chain; only its hash is on-chain |
| `predict(player, market, side, points)` | player | Only between `open` and `close`; one prediction per player per market (MVP) |
| `resolve(market)` | anyone, after `resolve_at` | Oracle guard (below) |
| `void(market)` | admin, only if `Unresolvable` past a grace period | Refunds points |
| `claim(player, market)` | player | Winners receive their stake plus a pro-rata share of the losing side's points. Points only |

### Oracle guard ⚠

- Reflector Pulse testnet `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63`: `price(Other(asset), floor(resolve_at/300)*300)` → `{price: i128 (14 dec), timestamp}`.
- RedStone testnet ETH/USD `CBCT7A5D5SBYUNXYD223N7ODZGENYJPEK32XNVWM3DJ4YFIWQGZUHWIM`: `read_price_data()` (8 dec, latest only). It is accepted only if its timestamp is within ±`max_skew` of `resolve_at`.
- Resolve only if both readings exist and are fresh, and their prices differ by no more than `tolerance_bps`. Otherwise the market becomes `Unresolvable`.
- Store the snapshot (both prices and timestamps) on-chain for audit.
- Reflector keeps 24 h of history, so `resolve` must be called within 24 h of `resolve_at`. The worker does this automatically.
- **Fallback if RedStone cannot be called cross-contract:** Reflector only, plus a staleness check. Mark `snapshot.sources = 1` and show "single-source" in the UI.

### Not in the deployed contract

A manual `force_resolve` exists only behind the `testutils` feature for unit tests. It is never deployed.

## 4. Stretch contract features

| Feature | Design sketch | Difficulty |
|---|---|---|
| **ML-DSA approval** (CAP-87) | `policy.pq_threshold`, `owner_pq_pk: Bytes` (ML-DSA-44: 1312 B). `approve_pq(id, sig: Bytes)` calls `env.crypto().ml_dsa_44_verify(pk, msg, sig, ctx)` where `msg = sha256(contract ‖ id ‖ policy_version)`. This is required in addition to the owner's Ed25519 auth for amounts above `pq_threshold` | Medium. Contract side is easy; **browser-side ML-DSA key generation and signing needs a JS library, to be vetted**. Gas cost unverified |
| **Muxed contract deposits** (CAP-84) | A deposit to `W…` (treasury + mission or agent ID) is attributed through the SAC `to_muxed_id` event field. The indexer attributes deposits per mission | Low on the contract (none needed); medium in the indexer and wallet (Freighter W-address support unverified) |
| **Treasury factory + shared executables** (CAP-85) | A factory deploys instances with `ExternalRef` to an owner-controlled tag, so one update upgrades the whole fleet. **The trust trade-off must be disclosed**: the tag owner controls every instance | Medium–high; future |
| **On-chain reputation snapshot** | `orbit_arena.post_reputation(agent, score, merkle_root)` by admin | Low |

## 5. Open contract questions (for the spike)

1. Can the treasury contract be the `caller` of CCTP `deposit_for_burn`? This involves contract self-auth and `approve` followed by `transfer_from` inside one invocation.
2. The exact Soroban types for calling Reflector `price` and RedStone `read_price_data` cross-contract.
3. The encoding of a Stellar recipient in `BytesN<32>` for LocalTransfer: a G account ID versus a C contract ID. A tagged enum may be cleaner.
4. Whether OpenZeppelin smart accounts 0.8.0 (spending-limit policy) should replace the custom policy logic. Recommendation: **no for the MVP.** Their scope is auth on a smart account, not CCTP destination allowlists or proposal and approval states. Revisit later.
5. Whether OZ 0.8.0 is compatible with soroban-sdk 30 (unverified). This only matters if we adopt it.
