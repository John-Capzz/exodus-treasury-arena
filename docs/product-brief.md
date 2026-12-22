# EXODUS — Product Brief

**Tagline:** Predict the move. Govern the money.
**Category:** Autonomous treasury strategy arena.
**Principle:** People predict. Agents strategise. Humans govern. Smart contracts enforce. Blockchains execute.

## Problem

Small crypto-native teams, DAOs and individuals increasingly want software agents to manage routine treasury operations, such as moving USDC to where it is needed across chains. Today they face a bad trade-off:

- **Give an agent a key** and accept unbounded risk. A bug, a prompt injection or a compromised server can drain the funds.
- **Approve everything by hand,** which defeats the point of automation.
- **Trust opaque signals.** Agents act on data whose source, freshness and reliability nobody can audit afterwards.
- **Use fragmented cross-chain tools** that do not know about the owner's spending rules.

## Target users

1. **Primary:** small treasury operators. A DAO multisig steward, a crypto startup's finance lead, or a solo builder running an on-chain business with USDC on Stellar and an EVM chain.
2. **Secondary:** forecasters who enjoy competitive, skill-based prediction and want their accuracy to count for something, without gambling. Points are virtual.
3. **Tertiary:** developers who want a reference pattern for "agent under on-chain policy, executing cross-chain".

## Why it matters

- Agent-initiated payments are the dominant 2026 Stellar theme. The unsolved part is **bounded autonomy with an audit trail**, especially once money leaves the chain where the policy lives.
- The YieldBlox oracle exploit on Stellar showed how much damage a single bad price input can do. EXODUS's arena resolution and agent signals use two oracles and a staleness guard.

## Solution

EXODUS connects five layers into one loop:

1. **Arena:** objective, oracle-resolved prediction missions using virtual points.
2. **Signal engine:** consensus, disagreement, forecaster accuracy and freshness, with sources recorded.
3. **Agents:** deterministic Scout, Strategist, Guardian, Executor and Auditor that turn signals into explainable treasury proposals.
4. **Human policy:** a Soroban treasury contract enforces caps, daily limits, approved destinations and recipients, approval thresholds and pause. Every rejection is recorded on-chain.
5. **Execution:** approved USDC moves from Stellar to Base Sepolia via Circle CCTP, with burn, attestation and mint evidence.

Reputation and XP reward accuracy and **policy compliance**, not transaction volume.

## Key differentiator

Others on Stellar already offer the individual parts (see `competitor-analysis.md`). EXODUS's contribution is the **verifiable chain from signal to settlement**: every cross-chain USDC transfer can be traced back to the market that motivated it, the policy that allowed it and the human approval that authorised it.

## Main user journey

1. Connect a wallet and create a treasury.
2. Set a policy: 50 / 200 USDC caps, Stellar plus Base, USDC only, approval above 25 USDC.
3. Forecast on the "ETH above $X at T?" mission.
4. The market is resolved by two oracles.
5. The agent proposes moving 40 USDC to Base. The Guardian holds it for approval, and the owner approves.
6. The USDC is burned on Stellar, attested by Circle and minted on Base Sepolia.
7. The audit trail shows each step. XP and agent reputation update.

## Why Stellar is central

- **Policy enforcement, custody, the proposal state machine, approvals and arena resolution all live in Soroban contracts.** Stellar is the governance layer, not a wallet login.
- Native Stellar USDC (SAC), the Stellar CCTP contracts (domain 27) and the Stellar oracles (Reflector, RedStone) are all used directly.
- Low fees and fast finality make per-proposal on-chain evidence practical. Each rejection is a cheap transaction, not a log line.

## Hackathon relevance

- Matches the organisers' own **Wild** idea: "Cross-chain treasury agent: CCTP, LayerZero and Axelar under a human-set spending policy". EXODUS ships CCTP and documents the other two as future adapters. It also matches the "prediction market with oracle guards" idea.
- Built for the rubric:
  - **Working product (30):** one complete, verifiable loop.
  - **Innovation (25):** signal provenance plus a cross-chain policy.
  - **Market fit (25):** treasury operators.
  - **Code quality (20):** two small, tested contracts.
