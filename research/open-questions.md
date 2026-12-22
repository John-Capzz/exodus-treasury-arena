# Open Questions

## A. Decisions requiring human approval

| # | Decision | Recommendation | Why it matters |
|---|---|---|---|
| D1 | Approve the **two-contract architecture** (`orbit_treasury` + `orbit_arena`, reputation off-chain) | Approve | Less surface area, finishable in 11 days |
| D2 | Frontend: **Next.js 16** (as briefed) vs **Scaffold Stellar** (Vite + React, generated clients, pre-1.0) | Next.js + `stellar contract bindings typescript` | Matches the brief; Scaffold's speed-up is mostly the bindings, which the CLI already provides |
| D3 | CCTP route: **Stellar Testnet → Base Sepolia** first; Ethereum Sepolia as fallback | Approve | Same V2 addresses; depends on the gas faucet |
| D4 | Fallback if a contract cannot be the CCTP caller (Spike B fails): treasury releases to a single-purpose executor account that burns | Approve as fallback only, clearly disclosed | Weaker guarantee; needs your sign-off |
| D5 | Upgrade local Rust 1.88 → ≥ 1.91, add `wasm32v1-none`, install stellar-cli 30.x (winget) | Approve | Required by soroban-sdk 30 |
| D6 | Oracles: Reflector Pulse primary + RedStone cross-check; Reflector-only fallback labelled "single-source" | Approve | Pyth is paid; DIA and Band are dead on testnet |
| D7 | Stretch priority order: ML-DSA approval → muxed deposit attribution → on-chain reputation snapshot → inbound CCTP | Your call | ML-DSA matches the organisers' "Spicy" idea and makes a strong demo |
| D8 | Project name: **"OrbitEscrow" is already a submission** in this hackathon, and the hackathon itself is called "Full Orbit" | Keep EXODUS unless you prefer to avoid confusion | Judges may conflate the names |
| D9 | Licence (MIT vs Apache-2.0) | Apache-2.0 (matches Circle's examples; patent grant) | Not required by the rules |
| D10 | Reflector "Pulse" vs paid "Beam" | Pulse only | $0 |
| D11 | Whether to host a live link | No; clone and run only | Hosting the agent keys is a security risk |
| D12 | A demo video is optional; record one? | Yes | "Claims the judges can't confirm count as not done" |

## B. Technical unknowns (resolved in Phase 1)

1. Can a Soroban contract call CCTP `deposit_for_burn` with `caller = itself` (approve + `transfer_from` in one invocation)?
2. The exact cross-contract types for Reflector `price()` and RedStone `read_price_data()`.
3. A free Base Sepolia ETH faucet that works without payment or a mainnet balance.
4. Public Base Sepolia RPC rate limits; Soroban RPC event retention window.
5. Whether the deployed (upgraded ×3) Stellar TokenMessengerMinter matches the repo HEAD interface.
6. Recipient encoding for LocalTransfer (G vs C) in `BytesN<32>`.
7. Does stellar-cli or `node:sqlite` work cleanly on this Windows machine?
8. Whether Freighter/Varial supports W (muxed contract) addresses; only needed for the muxed stretch.
9. Is there a vetted JS ML-DSA library for in-browser signing? Only needed for the ML-DSA stretch.
10. Is OZ `stellar-accounts` 0.8.0 compatible with soroban-sdk 30? Only needed if adopted.

## C. Rules not verifiable

- Whether a DoraHacks BUIDL can be edited after submission.
- Maximum team size (none stated).
- Judging and announcement dates.

## D. Source conflicts recorded

- `stellar.org/protocol-upgrades` lists P30 as "Upcoming", but the software-versions page and news say it is live. We treat it as live.
- The CCTP `max_fee` units on Stellar: the example JSDoc says 6 decimals; the contract source and quickstart say 7. We follow the source.
- Circle docs show a generic "API key required" banner, but the Iris OpenAPI has `security: []` and keyless calls work.
- Stellar Fast Transfer is marked "N/A" as a source, while the quickstart passes 1000. We use 2000 (Standard).
- Stellar 8004 mainnet deployment: its README says yes; Eunomia says no.
- The organisers cite CLI 30.0.1 / JS SDK 17.4.0; the registries show 30.1.0 / 17.5.0. Either is compatible with P30.

## E. Status after implementation (2026-12-18)

| Item | Outcome |
|---|---|
| D1 two contracts | **Implemented** and deployed (`config/testnet.json`) |
| D2 Next.js | **Implemented** (Next.js 16.5, Stellar Wallets Kit 2.8) |
| D3 route | **Stellar Testnet → Base Sepolia** used and proven (2 verified mints). The Ethereum Sepolia fallback was not needed |
| D4 intermediary fallback | **Not needed**: a contract can be the CCTP caller (Phase 1 proof B, then the treasury burn `d79464a9…`) |
| D5 toolchain | Rust 1.92.0 pinned (stellar-cli refuses 1.91.0); stellar-cli 30.1.0 |
| D6 oracles | Reflector Pulse + RedStone implemented in the arena contract. Finding: RedStone exposes only its latest price, so two-source markets must resolve inside the skew window (resolver policy in `packages/core/src/resolver.ts`) |
| D8 name conflict | **Open**: the user must decide |
| D9 licence | **Open**: no LICENSE file yet; the user must choose |
| D11 hosting | Still recommended: local only. Privileged routes are loopback-only unless `EXODUS_ADMIN_TOKEN` is set |
| B1 contract as CCTP caller | **Yes** (proven) |
| B2 oracle types | Reflector `price/lastprice(Asset::Other(Symbol))` returns `{price i128 (14 dec), timestamp u64 s}`; RedStone `read_price_and_timestamp()` returns `(U256 (8 dec), u64 ms)` |
| B3 Base Sepolia gas | Funded by the user from a free faucet (0.3 test ETH) |
| B4 RPC | Soroban `getEvents` scans ~10k ledgers per page; retention ~7 days; max 5 contract ids per filter (the indexer groups contracts accordingly) |
| B7 Windows | stellar-cli and `node:sqlite` both work (Node 26.1) |
