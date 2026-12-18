# ORBIT

**Predict the move. Govern the money.**

ORBIT is an autonomous treasury strategy arena on Stellar:

> People predict. Agents strategise. Humans govern. Smart contracts enforce. Blockchains execute.

> **Status: Phase 0 (research & planning). No application code or contracts exist yet.** Nothing below is implemented. This README describes the plan.

## What ORBIT will do

1. **Arena.** Players forecast objective, oracle-resolved questions ("Will ETH/USD close above $X at T?") using **virtual, non-redeemable points**. It is not a betting product.
2. **Signal engine.** Turns forecasts and oracle data into signals with recorded sources and freshness.
3. **Agents.** Deterministic, explainable modules (Scout, Strategist, Guardian, Executor, Auditor) propose treasury actions. No paid AI is required.
4. **Human policy.** A Soroban treasury contract enforces the owner's rules on every proposal and records every rejection on-chain. The rules are per-transfer and daily caps, approved destinations and recipients, USDC only, an approval threshold and an emergency pause.
5. **Cross-chain execution.** Approved USDC moves from Stellar Testnet to Base Sepolia via **Circle CCTP v2**, with burn, attestation and mint evidence.
6. **Reputation.** Agents rank by compliance and verified outcomes, not transaction volume.

## Planned technology

| Layer | Choice |
|---|---|
| Contracts | Rust, soroban-sdk 30.0.0 (Protocol 30), Stellar Testnet |
| Frontend | Next.js 16, TypeScript, Tailwind CSS 4, Stellar Wallets Kit |
| Stellar client | @stellar/stellar-sdk 17.x, stellar-cli 30.x |
| Cross-chain | Circle CCTP v2 (Stellar domain 27 → Base Sepolia domain 6), viem |
| Oracles | Reflector Pulse (primary), RedStone (cross-check) |
| Data | Local SQLite read model rebuilt from chain events |
| Planned adapters (not integrated) | Axelar GMP, LayerZero V2 |

Budget: **$0**. Testnets, faucets and open-source tools only.

## Documentation

- [Hackathon requirements (verified)](docs/hackathon-requirements.md)
- [Product brief](docs/product-brief.md) · [Blueprint](docs/product-blueprint.md) · [User flows](docs/user-flows.md)
- [Technical architecture](docs/technical-architecture.md) · [Smart contracts](docs/smart-contract-design.md) · [Agent system](docs/agent-system.md)
- [CCTP research](docs/cctp-integration-research.md) · [Cross-chain adapters](docs/cross-chain-adapters.md)
- [Gamification](docs/gamification-system.md) · [Security & risks](docs/security-and-risk-register.md)
- [Ecosystem & winners](docs/stellar-ecosystem-and-winner-research.md) · [Competitors](docs/competitor-analysis.md)
- [Zero-budget plan](docs/zero-budget-deployment-plan.md) · [Testing](docs/testing-strategy.md) · [Roadmap](docs/roadmap.md) · [Submission checklist](docs/submission-checklist.md)
- [Research: sources](research/sources.md) · [feasibility](research/technical-feasibility.md) · [open questions](research/open-questions.md)

## Feature status

| Feature | Status |
|---|---|
| Everything | **Not built** (planning phase) |

## How to run

Not applicable yet. A "How to run" section with a single demo command will be added during implementation.

## Hackathon

Built for **Stellar Hacks: Full Orbit 2026** (DoraHacks). Submission deadline 2026-12-29 20:00 UTC.
