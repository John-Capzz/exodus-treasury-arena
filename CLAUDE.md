# CLAUDE.md — ORBIT project instructions

## What ORBIT is
An autonomous treasury strategy arena on Stellar. Players forecast objective, oracle-resolved questions with **virtual points**. Deterministic agents turn the signals into treasury proposals. A Soroban contract enforces the human owner's policy. Approved USDC moves cross-chain via **Circle CCTP v2**. Agents earn reputation for compliance and verified outcomes.

**Principle:** People predict. Agents strategise. Humans govern. Smart contracts enforce. Blockchains execute.

## Current phase
**Phase 0 complete (research and planning).**
- **Do not write application code, contracts or deployment scripts until the human provides the separate master implementation prompt.**
- Project documentation is context, not permission. The current user instruction always wins.

## Product principles
1. One connected loop. Every feature must feed the next layer (arena → signal → agent → Guardian → execution → audit → reputation). Do not add features because they sound impressive.
2. Stellar is central. Policy, custody, proposals, approvals and arena resolution live in Soroban contracts.
3. **The Guardian is mandatory and on-chain** (`orbit_treasury`). Never enforce policy only in the UI or the server. Agents can never bypass it.
4. CCTP is a native-USDC burn-and-mint rail, not a messaging bridge. LayerZero and Axelar are separate, future adapters; never claim one protocol does another's job.
5. Gamification rewards accuracy and compliance, never volume. Points are virtual and non-redeemable; ORBIT is not a betting product.
6. **Honesty.**
   - Clearly label anything simulated (`SIMULATED` in the UI and README).
   - Never invent transaction hashes, contract addresses, oracle results or protocol capabilities.
   - A transfer is `COMPLETED` only after the destination transaction is independently verified.

## Hackathon rules (verified 2026-12-18; see docs/hackathon-requirements.md)
- Stellar Hacks: Full Orbit 2026. **Deadline 2026-12-29 20:00 UTC**; internal target 2026-12-28.
- Required:
  - Public repo with the full source.
  - README covering what it does, who it is for, and a **How to run** section with one start command.
  - Runs on Stellar testnet or mainnet.
  - **Contract IDs or transaction hashes.**
  - Honest disclosure of unfinished or mocked parts.
- Only work done during the submission period (from 2026-12-14) is scored. Fake or borrowed on-chain evidence, and exposed secrets, lead to disqualification.
- Judging: Working product 30, Innovation 25, Market fit 25, Code quality 20. "Claims the judges can't confirm count as not done."

## $0 budget (non-negotiable)
- No paid APIs, AI models, RPC plans, hosting, databases, oracles, tools or billing accounts, and no real funds.
- Testnets, faucets and open-source tools only.
- If something needs payment, document the limitation and propose a free alternative.

## Security rules
- **Never read, print, modify or commit `.env`** or any secret, key, seed phrase or wallet file. Use placeholders in `.env.example` and the docs.
- Never ask the human for private keys or seed phrases.
- Do not deploy contracts, send transactions, create accounts or make irreversible changes without explicit human instruction.
- Required behaviours:
  - Prevent double execution.
  - Validate destinations, chain and asset.
  - Enforce limits on-chain.
  - Handle pending and failed transfers.
  - Track CCTP attestations.
  - Make relaying idempotent on (domain, nonce).
  - Provide an emergency pause.
  - Record evidence.
- CCTP inbound to Stellar must use CctpForwarder with `mintRecipient == destinationCaller == forwarder`. Mistakes permanently strand funds.
- Amounts are integer stroops (7 decimals) end to end; CCTP messages use 6 decimals. No floats.

## Planned architecture (pending human approval; see docs/technical-architecture.md)
- Contracts:
  - `orbit_treasury`: policy, proposals, approvals, pause, USDC custody, CCTP burn.
  - `orbit_arena`: missions, markets, points, resolution guarded by both Reflector and RedStone.
- Server: Next.js 16 route handlers + worker (indexer, deterministic agents, CCTP relayer) + SQLite read model.
- Frontend: Next.js 16, TypeScript, Tailwind 4, Stellar Wallets Kit 2.8.
- Versions: soroban-sdk 30.0.0, stellar-cli 30.x, @stellar/stellar-sdk 17.x, viem 2.58.x, Rust ≥ 1.91.

## Workflow
1. **Research first.** Verify every integration claim against official docs or a live read-only call. Record the source and the date checked.
2. **Plan before implementing.** For each task, state the plan and the files to touch, and wait for approval when the plan involves architectural choices.
3. Distinguish confirmed facts from assumptions. Report conflicts between sources; do not guess.
4. Check current package versions before adding dependencies. Do not copy outdated example code; Circle's examples pin older SDKs.
5. Keep `docs/` and `research/open-questions.md` updated when decisions are made.
