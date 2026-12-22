# Agent System

The agent engine is **deterministic, explainable TypeScript**, with no paid model and no LLM dependency. The five roles are modules in one process, not separate services.

**Invariant:** an agent cannot move funds except by having the `orbit_treasury` contract accept and execute a proposal. The on-chain Guardian checks cannot be bypassed from off-chain code.

## 1. Pipeline

```mermaid
sequenceDiagram
  participant Scout
  participant Strategist
  participant Guardian as Guardian (pre-check, off-chain)
  participant Treasury as orbit_treasury (on-chain Guardian)
  participant Owner
  participant Executor
  participant Relayer as CCTP relayer
  participant Auditor
  Scout->>Strategist: Signal{market, consensus, outcome, oracle prices, freshness}
  Strategist->>Guardian: Proposal draft + explanation
  Guardian->>Treasury: simulateTransaction(propose)
  Guardian-->>Strategist: predicted verdict (advisory)
  Executor->>Treasury: propose()  [agent key]
  Treasury-->>Executor: Approved | AwaitingApproval | Rejected(code)
  Owner->>Treasury: approve(id)  [wallet signature, if required]
  Executor->>Treasury: execute(id)
  Treasury-->>Relayer: cctp_burn event
  Relayer->>Relayer: Iris poll → receiveMessage on Base Sepolia
  Auditor->>Auditor: verify receipts, link signal→proposal→verdict→tx
```

## 2. Roles

### Scout
- **Inputs:**
  - Indexed arena events: consensus, participant count, resolved outcome and the oracle snapshot.
  - Live oracle reads: Reflector `lastprice` for ETH, BTC and XLM, plus RedStone ETH/USD.
  - Treasury state: balance, spent today, pending proposals.
- **Output:** a `Signal` record. Every field carries `source` (contract ID or endpoint) and `observed_at`.
- **Freshness:** `fresh` if the oracle timestamp is under 2 × the resolution period (10 min); otherwise `stale`. A stale signal cannot produce a proposal.

### Strategist
- Chooses from a **fixed menu of permitted strategies**, configured per treasury:
  - `HOLD`: no action.
  - `REBALANCE_OUT`: move X USDC to an allowlisted Base recipient, e.g. an EVM operating wallet.
  - `REBALANCE_IN`: stretch; needs the inbound Base → Stellar route.
  - `LOCAL_PAY`: pay an allowlisted Stellar recipient.
- **Deterministic scoring:**
  - Inputs: market consensus (YES share weighted by forecaster accuracy), oracle agreement, the treasury target allocation set by the owner, and the remaining daily budget.
  - Output: a proposal and a human-readable `explanation` that lists each input and its contribution.
- **No fabricated probabilities.** Consensus is reported as "x % of staked points on YES (n forecasters)", not as a probability that the event will happen.
- The explanation JSON is stored off-chain and its SHA-256 goes on-chain as `reason_hash`.

### Guardian
- **On-chain (authoritative):** `orbit_treasury.propose` and `execute` checks. The ordered rules and reject codes are in `smart-contract-design.md`.
- **Off-chain pre-check (advisory):** simulates the call and translates reject codes into plain language, e.g. "60 USDC exceeds the 50 USDC per-transfer limit". The pre-check can be removed without weakening security.

### Executor
- Holds a **testnet-only Stellar agent key**, which can only `propose`, `execute` and `cancel` its own proposals, and a **testnet-only Base Sepolia key** for `receiveMessage` gas.
- Neither key can withdraw, change policy or unpause.
- **Idempotency:**
  - Each proposal ID is executed at most once (enforced on-chain).
  - Relayer jobs are keyed by `(source_domain, nonce)`.
  - Restarts resume from persisted state.

### Auditor
- Builds one **decision trail** per proposal: `signal → proposal(reason_hash) → verdict → approval tx → execute/burn tx → attestation → mint tx → verification`.
- Flags items that are `Rejected`, `Expired`, `STUCK` (no attestation after N minutes) or unverified at the destination.
- **Never marks a transfer COMPLETED** until it has re-read the destination receipt itself.

## 3. Action proposal schema (off-chain JSON)

```json
{
  "agent_id": "G...",
  "treasury_id": "C...",
  "mission_id": 1,
  "action_type": "CCTP_BURN",
  "source_chain": "stellar-testnet",
  "destination_chain": "base-sepolia",
  "destination_domain": 6,
  "asset": "USDC",
  "amount_stroops": "400000000",
  "recipient": "0x…",
  "reason": "…human-readable…",
  "signal_ref": { "market_id": 7, "oracle_snapshot": {"reflector": "...", "redstone": "..."} },
  "policy_validation": { "predicted": "AWAITING_APPROVAL", "onchain": null },
  "approval_required": true,
  "expiry": "2026-12-24T12:00:00Z",
  "execution_status": "PROPOSED",
  "reason_hash": "sha256:…"
}
```

## 4. Multiple agents

- The demo uses **two or three agent identities**, each a separately registered key with a different strategy configuration (e.g. "Careful" and "Aggressive").
- This shows the reputation system: the Aggressive agent proposes more and gets more Guardian rejections, and ranks lower.
- The agents are **configured personas, not independent AI**. The UI and README say so.

## 4a. Owner-activated browser agent (hosted demo, 2026-12-22)

The public demo holds no keys, so Vega and Rigel cannot run there. Instead, an owner can activate an agent on **their own** treasury from the browser (**Treasury → Activate an agent**, `apps/web/components/agent-activation.tsx`):

1. The browser generates a testnet key, stores it in `localStorage` (`exodus.agentKey.<treasury>`) and funds it with Friendbot.
2. The owner signs `set_agent` to authorise it.
3. `/api/agent/plan` (keyless, signs nothing) runs the same deterministic pipeline: Scout → Strategist → Guardian dry-run, and returns the plan with its explanation.
4. The agent key signs `propose`. The **on-chain Guardian** rules on it exactly as for Vega and Rigel; the explanation hash is the `reason_hash`.
5. The owner approves or rejects. **Revoke** (`set_agent(…, false)`) removes the agent; the contract then refuses its proposals (`NotAgent`).

The agent key is never the owner identity and is used only to propose; like any agent key it cannot approve, withdraw, change policy or unpause. It is a testnet hot key in browser storage; the invariant above still holds because every proposal goes through the contract.

Verified on 2026-12-22 (browser journeys, `apps/web/e2e/journeys.mjs`): an aggressive plan proposed 13 USDC to Base, tagged mission 15 with Arena v2 market #105 as its signal, and was **Rejected by the Guardian (CapPerTx)** with a verified explanation hash; while paused, a second aggressive proposal was rejected and the careful agent chose HOLD; after revoke, the agent could no longer propose. See `testing-report.md`.

## 5. Optional LLM (future, never required)

- An optional, user-supplied local model could rephrase explanations. It would never generate amounts or bypass the deterministic Strategist.
- Off by default. No paid APIs.
