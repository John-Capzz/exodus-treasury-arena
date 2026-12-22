# Roadmap

Today is 2026-12-18. The deadline is **2026-12-29 20:00 UTC**, about 11 days away. The dates below are targets, not completion claims.
Tags: **[MVP]** must ship · **[Stretch]** only if MVP is done · **[Future]** after the hackathon.

## Progress record (updated 2026-12-18)
The plan below was written in Phase 0. Phases 1–5 and most of Phase 6 were completed early, on 2026-12-18:
- Spikes A–C passed; S17 (contract-as-caller CCTP burn) works. Both contracts are deployed on Testnet.
- The treasury, the arena, the agents, the indexer, the resolver and the CCTP relayer are built and tested. Two Stellar → Base Sepolia transfers were minted and verified.
- The UI went through two redesigns. The second, "Daylight" (2026-12-18), was light-first, with an illustrated planetary flow map, an Overview dashboard, a decision room for approvals, the agent crew, an Arena with missions and markets, and a six-stop tour. It was **superseded on 2026-12-22 by "Paper & Forest"** (`apps/web/DESIGN.md`: off-white paper, forest green, Bodoni Moda / Pinyon Script / Jost / JetBrains Mono). Logo and favicon unchanged. Browser smoke: 33/33.
- Status: `implementation-status.md`. Tests: `testing-report.md`. Open items: `open-issues.md`.

## Progress record (updated 2026-12-22)
- **2026-12-20: Arena v2 deployed** (`CDZYB5K5…DOULS`): recurring rounds from four templates, permissionless open/resolve/void, missions 11–15, round ids from 101.
- **Keeper:** `.github/workflows/arena-keeper.yml` runs `scripts/keeper-once.ts` every ~10 min with a throwaway testnet key and no secrets.
- **Browser agent activation** on a user's own treasury (testnet key in the browser, owner-signed `set_agent`, keyless `/api/agent/plan`, revocable).
- **2026-12-22: renamed ORBIT → EXODUS** (on-chain and local legacy identifiers keep the old name; see README "Known limitations") and restyled to "Paper & Forest".
- Regression on a local hosted-mode production build: cargo, vitest 73/73, smoke 33/33, wallet-signed journeys 7/7 (`testing-report.md`).

Remaining before submission: deploy under the new repo and URL, then re-verify the hosted production site; re-export the evidence snapshot; DoraHacks registration and submission; optional demo video.

Remaining before submission (dates are targets):
- **User:** wallet-signed browser test (`testing-report.md`, manual script); decide on proposals #4 and #6; extend contract TTL (it expires around 2026-12-24); licence; repo publication; DoraHacks registration, eligibility and KYC; demo video.
- **Optional, needs a redeploy:** fix contract issues A-01, A-03 and T-09. The recommendation is to document them and not redeploy before the deadline.
- Inbound Base Sepolia → Stellar via CctpForwarder stays a stretch goal and was not built.

## Phase 0 — Research & preparation (2026-12-18) — done
- Verified rules, ecosystem, CCTP, oracles and versions; produced the documentation set.
- Exit: the human approves the architecture and answers `research/open-questions.md`.

## Phase 1 — Technical proof of feasibility (target 12-19 → 12-20)
**Goal:** remove the unknowns that could invalidate the architecture before building on it.
1. [MVP] Toolchain:
   - Rust ≥ 1.91 and `wasm32v1-none`.
   - stellar-cli 30.x on Windows.
   - Node 22+ dependency compatibility.
2. [MVP] **Spike A:** run Circle's `stellar-cctp` example **Stellar Testnet → Base Sepolia** from a plain G account, using faucet funds. Record the burn and mint hashes.
3. [MVP] **Spike B:** a minimal Soroban contract that holds USDC, approves TokenMessengerMinter and calls `deposit_for_burn` with itself as `caller`. Pass or fail decides S17.
4. [MVP] **Spike C:** a minimal contract that reads Reflector `price()` and RedStone `read_price_data()` cross-contract.
5. [MVP] Verify a free Base Sepolia ETH faucet (human) and the public RPC.

Exit: three spike reports with hashes, and a go/no-go per risk. If B fails → decide the fallback with the human.

## Phase 2 — Core treasury & policy (target 12-20 → 12-22)
- [MVP] `orbit_treasury`: policy, agents, recipients, propose/approve/reject/execute (LocalTransfer + CctpBurn), pause, withdraw, events, and the tests listed in `testing-strategy.md`.
- [MVP] Deploy to testnet; generate TS bindings.
- [MVP] Next.js shell: wallet connect, Treasury and Policies screens, pending approvals.
- [Stretch] Treasury factory.

## Phase 3 — Prediction arena & agent engine (target 12-22 → 12-24)
- [MVP] `orbit_arena`: register, markets, predict, oracle-guarded resolve, claim, void; tests; deploy.
- [MVP] Indexer → SQLite read model.
- [MVP] Signal engine, Scout, Strategist, Guardian pre-check, Executor (local transfers first).
- [MVP] Arena and Agents screens.

## Phase 4 — CCTP execution (target 12-24 → 12-25)
- [MVP] `execute` → CCTP burn via the treasury (or the approved fallback).
- [MVP] Relayer: Iris polling, `receiveMessage` on Base Sepolia, independent verification, state machine with persistence.
- [MVP] Cross-chain screen with the evidence timeline.
- [Stretch] Inbound Base Sepolia → Stellar via CctpForwarder (treasury top-up).

## Phase 5 — Gamification & polish (target 12-25 → 12-27)
- [MVP] XP, agent reputation, ranks, Leaderboard (human vs agent), Missions, Activity/Audit trail, Overview with the flow map.
- [MVP] Visual polish, empty, loading and error states, `SIMULATED` badges.
- [Stretch] ML-DSA second approval for high-value proposals (CAP-87).
- [Stretch] Muxed-contract deposit attribution per mission (CAP-84).
- [Stretch] On-chain reputation snapshot.

## Phase 6 — Testing & submission (target 12-27 → 12-28; hard stop 12-29 20:00 UTC)
- **12-27: feature freeze.**
- Run live acceptance scenarios A1–A9 and record the hashes.
- README with run steps, feature status and evidence; AGENTS.md; screenshots; optional video.
- Clean-clone test, secret scan, rules re-check.
- **12-28: submit the BUIDL.** 12-29: buffer only.

## Future (post-hackathon)
- Axelar GMP adapter (cross-chain policy instructions); LayerZero adapter if a concrete use emerges.
- Treasury fleet via Protocol 28 shared executables (with the trust trade-off disclosed).
- Confidential Treasury Mode, once confidential tokens leave developer preview and are audited.
- Agent budgets for paid data via Stellar MPP (`@stellar/mpp`, pre-1.0).
- Publish agent reputation to Stellar 8004.
- Idle-USDC strategies via DeFindex or Blend (permitted strategies under policy).
- OpenZeppelin smart-account integration for owner accounts (passkeys).

## Cut order if time runs short
Cut first:
1. Stretch items.
2. Inbound CCTP.
3. Seasons UI.
4. Missions screen depth.
5. RedStone cross-check (fall back to Reflector only, labelled "single-source").

**Never cut:**
- On-chain policy enforcement.
- On-chain rejection evidence.
- One verified Stellar → Base Sepolia CCTP transfer.
- The honest README.
