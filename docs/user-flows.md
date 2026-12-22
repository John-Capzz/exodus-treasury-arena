# User Flows

Actors:
- **Owner:** the treasury human.
- **Player:** a forecaster.
- **Agent:** a server-side key (local operator instance) or an owner-activated browser key (F5b).
- **Anyone:** a permissionless caller (including the Arena v2 keeper).
- **Admin:** the EXODUS operator, i.e. the demo deployer.

## F1. Wallet connection
1. The user clicks Connect, and Stellar Wallets Kit shows the supported wallets (Freighter/Varial and others).
2. The app checks the wallet's network passphrase. If it is not Testnet, it blocks the user with instructions.
3. If the account has 0 XLM, the app shows a "Fund with Friendbot" link. The user opens it; the app never calls it silently.
4. If the account has no USDC trustline, the app offers a `changeTrust` transaction, signed by the user.

## F2. Treasury creation
1. The owner fills in the initial policy (F3 form). The app deploys an `orbit_treasury` instance from the uploaded Wasm hash and calls the constructor. The owner signs.
2. The app shows the contract ID with a stellar.expert link.
3. The owner deposits test USDC (obtained from faucet.circle.com) via a SAC `transfer` to the treasury.

## F3. Policy creation and update
1. The form collects: max per transfer, daily limit, approval threshold, allowed destinations (Stellar, Base Sepolia), recipients per destination, minimum interval, max CCTP fee (0) and proposal TTL.
2. Client validation runs first (threshold ≤ max ≤ daily). The contract validates again.
3. Owner signs `set_policy`. The policy version is bumped and a `policy_set` event is emitted.
4. Recipient allowlist changes are separate signed transactions.

## F4. Market participation
1. The player registers for the season once and receives 1,000 virtual points. These are non-transferable and non-redeemable.
2. The player opens a mission market, sees the question, the times, the resolution sources (Reflector + RedStone) and the current consensus.
3. The player chooses YES or NO and a point amount, then signs `predict`.
4. After `resolve_at`, anyone (normally the worker) calls `resolve`. The UI shows both oracle readings, their timestamps and the deviation.
5. The player calls `claim` to receive points. XP updates.

## F4b. Arena v2 recurring rounds
1. Each template (ETH Sprint 30 min, XLM Session 2 h, BTC Direction 4 h, ETH Daily 24 h with two oracles) has at most one live round.
2. When none is live, anyone calls `open_round` (the keeper every ~10 min, or a visitor via **Open next round** with their own wallet). The contract reads Reflector `lastprice` and stores it as the immutable opening reference.
3. Players register once and forecast YES/NO with points, as in F4.
4. After close, anyone calls `resolve` (keeper or **Resolve** button). A two-oracle round whose RedStone reading is stale ends **Disputed**.
5. If a round cannot be resolved (e.g. more than ~24 h after close, beyond Reflector's history), anyone may `void` it after a 24 h grace; the admin may void Disputed/Unresolved rounds earlier. Voided rounds refund points.

## F5. Agent strategy generation
1. On each tick or on market resolution, the Scout builds a `Signal`.
2. The Strategist evaluates the permitted strategies and produces a proposal with an explanation, or `HOLD` with its reason.
3. The proposal appears on the Agents screen as "Draft" with the Guardian pre-check prediction.

## F5b. Agent activation (owner, browser)
1. On their own treasury, the owner opens **Treasury → Activate an agent**.
2. The browser generates a testnet key (`localStorage` `exodus.agentKey.<treasury>`) and funds it with Friendbot.
3. The owner signs `set_agent` to authorise it.
4. `/api/agent/plan` (keyless) returns a deterministic plan: Scout → Strategist → Guardian dry-run.
5. The agent key signs `propose`; the flow continues at F6. The owner can **Revoke** at any time, after which the contract refuses the key (`NotAgent`).

## F6. Guardian validation
1. The Executor (or a browser-activated agent key) submits `propose`.
2. **Auto-approve:** amount ≤ threshold and all rules pass, so the status is `Approved`.
3. **Needs approval:** threshold < amount ≤ max, so the status is `AwaitingApproval`.
4. **Rejected:** any rule fails. The status is `Rejected(code)`, **recorded on-chain with a transaction hash**, and the UI explains the code.

## F7. Human approval
1. The Pending Approvals panel shows the proposal, its explanation, the signal reference, the amount after dust truncation, the destination and the recipient.
2. The owner signs `approve(id)` or `reject(id)`.
3. **Emergency:** `pause()` stops all `propose` and `execute` calls immediately. `withdraw` remains available to the owner.

## F8. Cross-chain execution (CCTP, Stellar → Base Sepolia)
1. The Executor calls `execute(id)`. The contract re-checks the policy, marks the proposal `Executed`, then approves and burns.
2. The relayer polls Iris (`/v2/messages/27?transactionHash=`) until the status is `complete`.
3. The relayer calls `receiveMessage` on Base Sepolia.
4. The Auditor re-reads the Base receipt and the USDC transfer log. Only then does the status become `COMPLETED`.
5. Failure paths:
   - Burn tx failed: `FAILED`, nothing burned; the proposal can be re-proposed.
   - Attestation is slow: `ATTESTATION_PENDING`, and polling resumes after a restart.
   - Mint reverted because the nonce was already used: check whether it was already minted.
   - Otherwise: `STUCK`, with a manual runbook.
   - The system never re-burns automatically.

## F9. Mission completion
A mission is complete when all its markets are resolved or voided, and its treasury-action objective (if any) has reached a terminal state (`COMPLETED`, `Rejected`, `Expired`). The completion screen lists the evidence links.

## F10. Reputation updates
After each terminal event, the deterministic scorer recomputes:
- Player XP and accuracy.
- Agent reputation components: compliance, execution success, forecast alignment, cost efficiency, failure handling.

Ranks update. The Leaderboard shows human and agent boards separately. Every score has a "show calculation" view.
