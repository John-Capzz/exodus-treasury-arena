# Competitor Analysis

**Checked:** 2026-12-18. Status claims come from each project's own repo or page and were not independently verified unless marked.

## Positioning rule

EXODUS is **not** the first prediction market, agent wallet, smart treasury or cross-chain tool on Stellar, and must never claim to be. Our differentiation is the connected system:

> **Prediction intelligence → explainable agent strategy → on-chain human policy → cross-chain USDC execution via CCTP → reputation that rewards compliance.**

Each proposal carries a reference to the market signal that produced it. Each execution carries the policy check that allowed it. Each transfer carries the burn, attestation and mint evidence. Reputation is computed from that same audit trail.

## Competitor matrix

| Product | What it does | Stellar integration | Overlap with EXODUS | EXODUS differentiation |
|---|---|---|---|---|
| **Eunomia** (ex-PRISM) | Non-custodial agent treasury: per-payment, 24 h, monthly and per-payee caps; payee allowlist; session keys ("Leashes"); `request_budget`/`request_exception` owner approval; pause | Soroban, **mainnet beta** (capped) | **High** on the policy layer | Cross-chain CCTP destination policy (domain + recipient allowlist); proposals tied to verifiable market signals; reputation based on compliance. Eunomia has no cross-chain support (per its README) |
| **A-Identity** | AgentSpendPolicy vault: daily cap, auto-approve ceiling, payee allowlist, freeze, session keys, human approval above the limit | Stellar pubnet (1 USDC cap); also other chains | **High** on the policy layer | Same as above; plus the arena signal layer and audit trail |
| **Leash** (Full Orbit 2026 entrant) | "A Stellar wallet for AI agents with daily budgets and a merchant allowlist" | In this hackathon | **High.** A direct competitor in judging | Prediction-to-strategy loop, CCTP execution, reputation. Avoid pitching EXODUS as "an agent wallet" |
| **OrbitEscrow** (Full Orbit 2026 entrant) | Soroban escrow for AI-agent micro-tasks | In this hackathon | Low functionally; **name clash** | Consider naming implications (see open questions) |
| **Pera Wallet** (Stellar Pro winner) | Fiat on-ramp + DeFindex yield + Soroban-enforced AI-agent spending rules | Soroban + anchors + DeFindex | Medium | EXODUS is not a consumer wallet; focuses on treasury strategy, signals and cross-chain |
| **StellarCard** (Stellar Pro) | Contract-enforced spend limits for agents; virtual cards | Soroban | Medium | No cards; cross-chain USDC; signal-driven proposals |
| **Koul** (Stellar Pro) | User-defined if-then rules in Soroban, keeper-triggered | Soroban + smart account | Medium (rules → action) | EXODUS's "if" is a market-derived signal with provenance; the Guardian is policy, not trigger logic |
| **CleverCon** (Agents hackathon) | Agents hire agents; Soroban USDC escrow with budgets; x402/MPP | Soroban testnet | Low–medium | No agent marketplace (organisers mark it "already built a lot") |
| **Cards402** | Agent wallets + virtual Visa cards | Stellar | Low | — |
| **OpenZeppelin smart accounts** | Context rules, signers, policies (threshold, spending limit) | Library, v0.8.0 | Building block | A candidate implementation path, not a competitor |
| **Kale Predict** (Hack Pera winner) | Higher/Lower prediction market on KALE with pro-rata payouts | Soroban | Medium (arena) | EXODUS uses virtual points (no wagering), oracle-guarded resolution, and its signals feed treasury strategy |
| **Reflector TradeBet / ARS Price Arena** | Oracle-based trading bets / volatility betting | Soroban + Reflector | Medium (arena) | Same as above |
| **PredictIQ** | Soroban prediction markets resolved by Pyth/Reflector plus community vote | Repos only; deployment unverified | Medium | Same as above |
| **Stellar Trade** | YES/NO prediction prototype staked in XLM | Testnet | Low–medium | Same as above |
| **WarpDrive** | Off-chain automation framework (prediction markets are one use case) | SCF-funded | Low | — |
| **DeFindex** | Vaults and strategies (incl. Blend) | Mainnet, ~$17.4M TVL | Low (treasury yield) | Future: a permitted "park idle USDC in DeFindex" strategy |
| **Blend** | Lending pools | Mainnet, ~$106M TVL | Low | Future strategy target |
| **YieldBlox incident** | Blend pool drained ~$10.97M via an oracle exploit (funds returned) | Mainnet | **Lesson** | Directly motivates EXODUS's dual-oracle and staleness guard |
| **Stellar 8004** | ERC-8004 identity, reputation and validation registries on Soroban | Testnet; mainnet claimed (conflicting) | Medium (reputation) | Future: publish EXODUS agent reputation to 8004 rather than invent a new registry |
| **Circle CCTP** | Native USDC burn-and-mint | Stellar domain 27 | Infrastructure | EXODUS is a policy-governed *user* of CCTP |
| **Axelar GMP/ITS** | Cross-chain messaging and tokens | Stellar testnet and mainnet | Infrastructure | Future adapter |
| **LayerZero V2** | OApp messaging / OFT tokens | Stellar testnet (EID 40600) and mainnet | Infrastructure | Future adapter |
| **Allbridge Core, SODAX, ROZO Intents** | Bridges and intent-based cross-chain | Stellar | Low | EXODUS uses native CCTP, not liquidity bridges |
| **Crossmint agent wallets** | Delegated, limited agent keys across 50+ chains incl. Stellar | Stellar listed; specifics unverified | Medium | EXODUS's policy is on-chain on Stellar and inspectable; no custody provider |

## What EXODUS must therefore avoid

- Pitching itself as "an agent wallet with spending limits". That ground is taken: Leash is in this same hackathon, and Eunomia is on mainnet.
- Building an agent marketplace or registry (listed as "already built a lot").
- Presenting the arena as a betting product. It uses virtual, non-redeemable points only.

## Where EXODUS is defensibly different (to be demonstrated, not claimed)

1. **Signal provenance.** Every treasury proposal references an on-chain market ID and the oracle snapshot used to resolve it.
2. **Cross-chain destination policy enforced on Stellar.** The treasury contract checks the CCTP destination domain and recipient against the owner's allowlist *before* burning.
3. **Real CCTP evidence chain** shown in the UI: Stellar burn tx → Iris attestation → Base Sepolia mint tx.
4. **Reputation that penalises non-compliance.** An agent whose proposals are rejected by the Guardian loses reputation even if it has a high volume.
5. **Oracle guard.** Resolution requires agreement between two feeds (Reflector and RedStone) within a tolerance, plus a freshness check; otherwise the market stays unresolved.
