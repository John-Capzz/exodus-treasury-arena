# Testing Strategy

The goal is that judges can trust the code (Code quality, 20) and that every claim has evidence (Working product, 30).

## 1. Contract tests (Rust, `soroban-sdk` testutils)

### `orbit_treasury`

- Policy validation:
  - `threshold ≤ max_per_tx ≤ daily_limit`.
  - Version bump on every change.
- The brief's canonical cases, with policy 50 / 200 / 25:
  - 20 USDC → `Approved`.
  - 40 USDC → `AwaitingApproval`.
  - 60 USDC → `Rejected(E_CAP_TX)`.
  - Unlisted domain → `Rejected(E_DOMAIN)`.
  - Unlisted recipient → `Rejected(E_RECIPIENT)`.
  - Non-USDC asset → `Rejected(E_ASSET)`.
- Daily limit: 4 × 50 passes, the 5th is rejected; it resets on the next day index.
- Minimum interval is enforced at `execute`.
- Auth:
  - Non-owner calls to `set_policy`, `approve`, `pause` and `withdraw` fail.
  - An unregistered agent cannot propose.
  - An agent cannot approve its own proposal.
- Pause:
  - `propose` and `execute` fail while paused.
  - `withdraw` still works.
- Lifecycle:
  - Double `execute` fails.
  - Executing an expired proposal fails.
  - Tightening the policy after approval makes `execute` reject.
- Precision:
  - 0.1234567 USDC → canonical 1234560.
  - An amount below 10 stroops is rejected.
- CCTP path: use a mock TokenMessengerMinter contract in tests to assert the argument shape (domain, recipient, `max_fee`, threshold 2000, `destination_caller` zero).
- Property tests (stretch): random proposal sequences never exceed `daily_limit` in executed totals.

### `orbit_arena`

- Prediction window: before open, after close and duplicate predictions all fail.
- Points accounting: the sum is conserved; a voided market refunds every stake.
- Resolution guard, using mock oracle contracts:
  - Both feeds agree → resolved.
  - Deviation above the tolerance → `Unresolvable`.
  - A stale timestamp → `Unresolvable`.
  - A missing price → `Unresolvable`.
- `claim`: pro-rata payout and rounding.

### `orbit_arena_v2` (recurring rounds)

- `open_round` is permissionless, stores the Reflector `lastprice` as the opening reference, and refuses a second live round for the same template.
- `resolve` is permissionless; a two-oracle template with a stale secondary ends Disputed.
- `void` is permissionless only after the 24 h grace; the admin may void Disputed/Unresolved rounds earlier; voids refund stakes.

Current counts (2026-12-22): arena_v2 22, treasury 30, arena 42 (`cargo test` in `contracts/`).

## 2. TypeScript unit tests (Vitest)

- Encoding helpers:
  - EVM → bytes32 padding.
  - Contract strkey → bytes32.
  - CctpForwarder hookData builder, checked against a known G address, including the length `0x38`.
- Amount conversions: 7↔6 decimals, bigint only.
- Signal engine: consensus, accuracy-weighted consensus, freshness.
- Strategist: deterministic output for fixed inputs (snapshot tests).
- Reputation and XP formulas: fixture-based, including the anti-volume cases.
- Relayer state machine: transitions, idempotency on a duplicate nonce, resume after a restart.
- Arena v2 (`arena-v2.test.ts`): market ids ≥ 101 route to Arena v2, visitor-facing round phases, the mission catalogue and templates, and keeper cursors never leaking into the public evidence snapshot. The keeper itself (`packages/core/src/keeper.ts`) is exercised live by `scripts/keeper-once.ts`.

Current count (2026-12-22): 73 vitest tests.

## 3. Integration tests (local)

- `stellar container start` (local quickstart network), or the Testnet: deploy both contracts, run the scripted scenario, and assert the events.
- The Iris client runs against recorded fixtures, with no network access in CI.

## 3b. Browser tests (Chrome, against a running instance)

- `apps/web/e2e/smoke.mjs`: 33 checks, every route on desktop and mobile, tour, verifier, form validation, hosted labels; regenerates `docs/screenshots/`.
- `apps/web/e2e/journeys.mjs`: wallet-signed journeys with fresh testnet keys (visitor sees live rounds; register and forecast; deploy a treasury, allow a Base recipient, activate an agent; Guardian rejection; paused treasury; revoked agent; 390 px mobile overflow). Run against a local production build in hosted mode (`EXODUS_MODE=hosted`).
- Hosted production (`EXODUS_URL=https://exodus-treasury-arena.vercel.app`) is re-run after each deploy.

## 4. Live testnet acceptance (manual, recorded as evidence)

| # | Scenario | Evidence to record |
|---|---|---|
| A1 | Deploy treasury + arena | Contract IDs |
| A2 | Set policy (50/200/25, domains 27+6, one Base recipient) | tx hash |
| A3 | Agent proposes 60 USDC → rejected on-chain | tx hash + event |
| A4 | Agent proposes 40 USDC → awaiting approval → owner approves | 2 tx hashes |
| A5 | Execute → CCTP burn | Stellar tx hash |
| A6 | Attestation complete | Iris response (saved) |
| A7 | `receiveMessage` on Base Sepolia | Base tx hash + USDC transfer log |
| A8 | Market created → predictions → resolved with both oracles | tx hashes + snapshot |
| A9 | Pause blocks execution; withdraw works | tx hashes |

The A-series hashes go straight into the README's "On-chain evidence" section.

## 5. Pre-submission checks

- `cargo test`, `npm test`, `npm run lint` and `npm run build` all pass from a clean clone on a second machine or in a fresh directory.
- Secret scan over the full git history.
- Follow the README "How to run" steps word for word from a clean clone.
- Every README claim has a working link.
