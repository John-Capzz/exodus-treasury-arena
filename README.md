# EXODUS: The Treasury Strategy Arena

**Predict the move. Govern the money.**

EXODUS connects oracle-resolved prediction markets, deterministic strategy agents, an on-chain treasury policy (the **Guardian**), human approval and **real Circle CCTP v2 USDC transfers from Stellar Testnet to Base Sepolia**. Every treasury transfer carries a traceable reason, from forecast and signal through strategy, policy check and approval to a verified mint.

> People predict. Agents strategise. Humans govern. Smart contracts enforce. Blockchains execute.

Built for Stellar Hacks: Full Orbit 2026. **Testnet only (Stellar Testnet + Base Sepolia). No real funds. Prediction points are virtual and non-redeemable. This is not a betting product.**

| | |
|---|---|
| **Who it is for** | Small DAOs, crypto-native teams and treasury operators who want agents to *suggest* treasury moves while a human keeps the final say and an on-chain policy enforces hard limits. Also forecasters who want a scored, oracle-resolved arena whose crowd signal actually feeds a decision. |
| **Public demo** | **https://exodus-treasury-arena.vercel.app** (keyless, wallet-signed; Stellar Testnet). What it can and cannot do: [Public demo](#public-demo-hosted-mode) |
| **Run it yourself** | `npm install && npm run demo` → http://localhost:3100 ([details](#7-run-it-locally)) |
| **Test it without the developer's wallet** | Deploy your own treasury from the UI and own every action: [`docs/user-testing-guide.md`](docs/user-testing-guide.md) |
| **Evidence** | Contract IDs and tx hashes below; full list in [`docs/submission-evidence.md`](docs/submission-evidence.md) |

---

## 1. The problem

AI agents that hold money are usually "a wallet with spending limits". Nobody can answer *why* a transfer happened, whether it respected the owner's rules at the moment it executed, or whether the cross-chain leg actually landed. Treasury automation needs **reasons, rules and receipts**, not just limits.

## 2. How it works

1. **Arena.** Players forecast objective questions ("Will ETH be above $1,420 in 45 minutes?") with 1,000 virtual points. Markets resolve **on-chain** from Reflector, cross-checked against RedStone. Stale or disagreeing data is refused, never forced. Since 2026-12-20 the **Arena v2** contract runs recurring rounds from four templates (ETH Sprint 30 min, XLM Session 2 h, BTC Direction 4 h, ETH Daily 24 h with two oracles). Opening a round, resolving it and voiding it after a 24 h grace are all **permissionless**; the contract itself reads Reflector `lastprice` as the immutable opening reference. See [Arena v2](#arena-v2-recurring-rounds).
2. **Scout.** Reads live oracles and arena consensus and records signals with source, freshness and agreement.
3. **Strategist.** Two deterministic personas turn signals into HOLD, REBALANCE_OUT (CCTP to Base) or LOCAL_PAY (back to the Stellar reserve):
   - **Vega** is careful: fresh, agreeing data only; sizes within known caps; dry-runs the Guardian.
   - **Rigel** is aggressive: weaker signals; sizes for upside; often stopped by the Guardian.

   Each explanation is hashed (sha256), and the hash is stored on-chain as the proposal's `reason_hash`.
4. **Guardian (on-chain).** The Soroban treasury contract checks every proposal against the owner's policy: per-tx cap, daily limit, allowed asset, chains and recipients, fee, balance, pause and minimum interval. A violation is **recorded on-chain as a rejection with a reason**. Proposals above the approval threshold wait for the owner.
5. **Human approval.** The owner approves or rejects from their wallet. On their own treasury, an owner can also **activate a browser agent**: a testnet key generated in the browser that can only `propose` (see [Agent activation](#agent-activation-your-own-agent)).
6. **Executor.** Executes approved proposals: the owner from their wallet, or the agent's Executor on the operator's local instance. The contract re-runs the Guardian at execution time and refuses double execution.
7. **CCTP.** The **treasury contract itself** burns USDC through Circle's TokenMessengerMinter. EXODUS's relayer then:
   - fetches the attestation from Circle's Iris;
   - validates domain, recipient and amount;
   - checks the nonce;
   - calls `receiveMessage` on Base Sepolia;
   - **independently verifies the USDC mint** before showing *Completed*.
8. **Auditor and reputation.** One evidence trail per action. Agents earn reputation for compliance, verified execution and signal alignment, never for volume. Forecasters earn XP only from oracle-resolved correct forecasts.

## 3. Why it is different

- **Prediction → strategy → policy → approval → execution → evidence**, linked end to end by IDs and hashes. A prediction never moves money directly.
- **Transparent Guardian rejections on-chain**, with plain-language reasons.
- **A real CCTP burn-and-mint initiated by a Soroban contract**, not by a hot wallet, and completed with independent verification.
- **Reputation based on responsible behaviour.** Published formula, Laplace-smoothed, with penalties for hard-cap violations.

## 4. Verified on testnet (real evidence)

All of this is reproducible from the explorers. Details: [`docs/submission-evidence.md`](docs/submission-evidence.md).

| What | Evidence |
|---|---|
| Treasury contract | [`CDDCFWW6TAVQN6DHHCMISBQG2YTWIIOEA5UW2C64SNSQV6DRVK4FCOPR`](https://stellar.expert/explorer/testnet/contract/CDDCFWW6TAVQN6DHHCMISBQG2YTWIIOEA5UW2C64SNSQV6DRVK4FCOPR) |
| Arena contract | [`CAORTYKMSYBV7UT6VO6T57IDEQMSRKPFHD3B4L6KR6LIX3HNA6NVZ32U`](https://stellar.expert/explorer/testnet/contract/CAORTYKMSYBV7UT6VO6T57IDEQMSRKPFHD3B4L6KR6LIX3HNA6NVZ32U) |
| Arena v2 contract (recurring rounds, 2026-12-20) | [`CDZYB5K5CODI6SVCHZ2IW7JCNP7GSCFQVXEYMTGRWUVCIIIV42ZDOULS`](https://stellar.expert/explorer/testnet/contract/CDZYB5K5CODI6SVCHZ2IW7JCNP7GSCFQVXEYMTGRWUVCIIIV42ZDOULS) |
| Agent proposal → owner approval → **treasury CCTP burn** (6 USDC) | burn [`d79464a9…`](https://stellar.expert/explorer/testnet/tx/d79464a956419e38c58bcd8cce6b99a0b466f202272b3e9eeef103444ede76cb) → mint [`0x38fd6a07…`](https://sepolia.basescan.org/tx/0x38fd6a073c058af4a7c0a1383c39fd3cf6f0bd81fbbc6c026b99c3cae2e53108), **verified** |
| Phase 1 contract-initiated burn (1 USDC) | burn [`93584e39…`](https://stellar.expert/explorer/testnet/tx/93584e39e9013dc849d7f220142aec48c0c840e4ae273cc7017a02615ab5655c) → mint [`0xebca6e8b…`](https://sepolia.basescan.org/tx/0xebca6e8bd87192055a7e51d7c5aff1d7d116e4339c980ae923c9e934aaadb0bc), **verified** |
| Guardian rejection (11 USDC > 10 USDC cap) | [`8eb6dd41…`](https://stellar.expert/explorer/testnet/tx/8eb6dd41dd5245d89f1bb13552e9a177b6483b7c07c0db9c56090064c10db4a5) |
| Two-oracle market resolutions | Markets #1 (ETH, 2 bps apart) and #4 (BTC, 18 bps apart) resolved YES; #5 (XLM, Reflector only) resolved NO; #2 refused as stale and voided |
| Arena v2 rounds (2026-12-22) | Rounds #101–#103 voided after the Reflector history window passed (refundable); #104 (ETH Daily, two oracles) resolved **Disputed / StaleSecondary** because the RedStone testnet feed was stale ([`2332738d…`](https://stellar.expert/explorer/testnet/tx/2332738dae6b9521e79d6cb0a713fdb7f3b0f05c125928b1f858567bdb202236)); rounds #105–#108 opened (last: [`bc84ee5b…`](https://stellar.expert/explorer/testnet/tx/bc84ee5b6cda3e5712cc75a6405fb387d5d7f10ea62554c88c896b080d7a183f)) |

## 5. Architecture

See [`docs/architecture.md`](docs/architecture.md) (with a diagram).

```
apps/web          Next.js 16 UI (11 screens) + API route handlers (/api/*)
apps/web/DESIGN.md  design system ("Paper & Forest", 2026-12-22); screenshots in docs/screenshots/
packages/core     chain clients, oracles, indexer, agents, scoring, resolver, CCTP relayer, worker, Arena v2 keeper
contracts/        Soroban contracts: treasury (Guardian + CCTP), arena (markets), arena_v2 (recurring rounds); probes from Phase 1
scripts/          demo launcher, worker, deploy, seed, smoke/verification scripts
config/           testnet.json: deployed contract IDs and deploy tx hashes (public)
docs/             architecture, evidence, testing, security, status, open issues
```

## 6. Tech stack

| Layer | Choice |
|---|---|
| Contracts | Rust 1.92.0, soroban-sdk 30.0.0 (Protocol 30), stellar-cli 30.1 |
| Frontend | Next.js 16.5, React 19, TypeScript (strict), Tailwind CSS 4, Stellar Wallets Kit 2.8. Design: "Paper & Forest" (Bodoni Moda, Pinyon Script, Jost, JetBrains Mono; forest green `#1f4d3d` on off-white paper) |
| Server | Next.js route handlers + a Node worker; SQLite (`node:sqlite`) read model |
| Chains | Stellar Testnet; Base Sepolia (viem 2.58) |
| Cross-chain | Circle CCTP v2: Stellar domain 27 → Base Sepolia domain 6; Iris sandbox (keyless) |
| Oracles | Reflector Pulse (primary, 24 h history), RedStone (cross-check, latest only) |
| Cost | **$0**: public testnet RPCs, faucets, free open-source tooling. No paid APIs or LLMs |

## Public demo (hosted mode)

The public deployment at **https://exodus-treasury-arena.vercel.app** runs EXODUS in **hosted mode** (`EXODUS_MODE=hosted`, automatic on Vercel):

- **No private keys on the server.** Every write (forecast, deploy a treasury, approve, reject, execute, pause, policy, deposit, withdraw) is signed by **your own** Stellar wallet in the browser, on Testnet.
- **No background worker.** Read requests trigger a throttled (30 s), keyless catch-up: index new contract events, discover CCTP burns, poll Circle's public attestation API and verify mints on Base Sepolia. Browsing never submits a transaction. Arena v2 rounds are kept open by a scheduled, keyless keeper ([`.github/workflows/arena-keeper.yml`](.github/workflows/arena-keeper.yml), every ~10 min) that makes only permissionless `open_round` / `resolve` / `void` calls from a throwaway Friendbot-funded testnet account; any visitor can also open or resolve a round from the Arena with their own wallet.
- **Operator-only actions are disabled and labelled:** agent strategy cycles, market creation, the agent Executor, market resolution automation and Base mints need server-held testnet keys. They run on the operator's local instance (`npm run demo`). The API refuses them with HTTP 403 in hosted mode, even with an admin token.
- **History survives RPC retention:** the instance starts from [`config/evidence-snapshot.json`](config/evidence-snapshot.json), a committed export of the public evidence (indexed contract events, agent explanations whose sha256 is the on-chain `reason_hash`, CCTP transfer progress, recent oracle signals). It contains no secrets.

**The demo treasury's owner is a local CLI identity held by the developer**, so on the demo treasury you can read everything but not approve. To exercise every owner action yourself, **deploy your own treasury** (one wallet signature) — see [`docs/user-testing-guide.md`](docs/user-testing-guide.md).

### Arena v2: recurring rounds

Arena v2 ([`CDZYB5K5…DOULS`](https://stellar.expert/explorer/testnet/contract/CDZYB5K5CODI6SVCHZ2IW7JCNP7GSCFQVXEYMTGRWUVCIIIV42ZDOULS), deployed 2026-12-20) replaces one-off admin-created markets with recurring templates:

| Template | Asset | Length | Resolution sources | Mission |
|---|---|---|---|---|
| 1 ETH Sprint | ETH | 30 min | Reflector | 11 `eth-price` |
| 2 XLM Session | XLM | 2 h | Reflector | 13 `stellar-market` |
| 3 BTC Direction | BTC | 4 h | Reflector | 12 `btc-direction` |
| 4 ETH Daily | ETH | 24 h | Reflector + RedStone (two oracles) | 11 `eth-price` |

- Missions 11–15: `eth-price`, `btc-direction`, `stellar-market`, `cross-chain-strategy`, `treasury-risk`. Round (market) ids start at 101.
- **`open_round` is permissionless.** The contract reads Reflector `lastprice` itself and stores it as the immutable opening reference. One live round per template.
- **`resolve` is permissionless**; so is **`void`** after a 24 h grace (the admin may void a Disputed or Unresolved round earlier). Voided rounds refund points.
- **Keeper.** [`.github/workflows/arena-keeper.yml`](.github/workflows/arena-keeper.yml) runs `npx tsx scripts/keeper-once.ts` (logic in `packages/core/src/keeper.ts`) every ~10 min on GitHub Actions (free for public repos; GitHub may delay scheduled runs). Each run generates a throwaway Friendbot-funded testnet key and signs only permissionless calls. The workflow uses no secrets. Visitors can also press **Open next round** or **Resolve** in the Arena and sign with their own wallet.
- **Limits (honest):** Reflector keeps ~24 h of history, so a round not resolved within ~24 h of its close can never resolve and is voided (refundable); rounds #101–#103 ended this way on 2026-12-22. RedStone testnet feeds update only every few hours, so the two-oracle ETH Daily round may end **Disputed** or **Unresolved** (round #104: Disputed, StaleSecondary).

### Agent activation (your own agent)

On a treasury you own: **Treasury → Activate an agent**.
1. The browser generates a testnet key (stored in `localStorage` as `exodus.agentKey.<treasury>`) and funds it with Friendbot.
2. You sign `set_agent` to authorise it.
3. `/api/agent/plan` (keyless) builds a deterministic plan: Scout → Strategist → Guardian dry-run.
4. The agent key signs `propose`; the on-chain Guardian rules on it; you approve or reject.
5. **Revoke** removes the agent; the contract then refuses its proposals (`NotAgent`).

The agent key is never the owner identity and can only propose. It is a testnet hot key in your browser: do not reuse it for anything else.

## 7. Run it locally

**Prerequisites:** Node.js **≥ 22.13** (tested on 26.1, which provides `node:sqlite`) and npm.

```bash
npm install
npm run demo        # one command: worker + production web app on http://localhost:3100
```

- **Development mode:** `npm run dev` (hot reload).
- **Agent cycles:** `EXODUS_AGENT_MINUTES` controls the automatic agent cycles (default 20; `0` = paused). On PowerShell:
  ```powershell
  $env:EXODUS_AGENT_MINUTES=0; $env:PORT=3100; npm run dev
  ```
- **Port:** the server binds to `127.0.0.1:3100` by default (`PORT`, `EXODUS_HOST` to change).

**What works without any keys:** the whole UI and every read view (treasury, proposals, markets, agents, reputation, CCTP evidence, audit trail), read live from testnet. Wallet actions (approve, reject, pause, policy, forecast, deploy your own treasury) are signed in **your** Stellar wallet (Freighter or another Wallets Kit wallet) on **testnet**.

**What needs local testnet keys:** these never leave your machine and are never committed.
- **Server-side automation** needs local keys: the agents (propose and execute), the arena admin (create and void markets) and the CCTP relayer.
- **Stellar identities:** `stellar keys generate <name> --network testnet --fund` for `orbit-deployer`, `orbit-owner`, `orbit-agent` and `orbit-agent-b`, then `npm run deploy` to deploy your own contracts and write `config/testnet.json`.
- **EVM relayer:** `npx tsx scripts/gen-evm-key.ts` (prints only the address). Fund it with free Base Sepolia ETH.

### Environment variables (names only; all optional)

| Name | Purpose |
|---|---|
| `PORT` | Web port (default 3100) |
| `EXODUS_HOST` | Bind address (default 127.0.0.1) |
| `EXODUS_AGENT_MINUTES` | Agent cycle interval in minutes; `0` pauses automatic proposals |
| `EXODUS_ADMIN_TOKEN` | If set, privileged API routes require header `x-exodus-admin-token` (use when not on loopback) |
| `EXODUS_DB` | SQLite path (default `data/exodus.sqlite`) |
| `EXODUS_KEYS_DIR` | Directory of the EVM relayer key file (default `~/.orbit`) |
| `EVM_RELAYER_PRIVATE_KEY` | Alternative to the key file (testnet only) |
| `STELLAR_RPC_URL`, `STELLAR_HORIZON_URL`, `BASE_SEPOLIA_RPC_URL` | Override public endpoints |
| `STELLAR_READ_SOURCE` | Funded public Stellar Testnet account used only as the Soroban simulation source for server-side reads; never a signing key |
| `EXODUS_ROOT` | Repo root override |
| `EXODUS_MODE` | `hosted` = public keyless mode (privileged routes always 403, no worker assumptions); `local` forces local mode on Vercel. Default: `hosted` when `VERCEL` is set, else `local` |
| `EXODUS_SNAPSHOT` | `0` disables loading `config/evidence-snapshot.json` into an empty read model |

No variable is required for the public demo. Never put a private key in a `NEXT_PUBLIC_*` variable; the app uses none.

## 8. Tests

```bash
npm test            # core unit tests (vitest, 73) + contract tests (cargo: arena_v2 22, treasury 30, arena 42)
npm run typecheck
npm run build
node apps/web/e2e/smoke.mjs      # browser smoke (33 checks, desktop + mobile) against a running instance; needs Chrome
node apps/web/e2e/journeys.mjs   # wallet-signed browser journeys (7) against a running instance
```

Latest run (2026-12-22, local production build in hosted mode): all of the above green; journeys 7/7, smoke 33/33. The hosted production deployment has **not** been re-verified since the rename and redesign (pending deploy).

Results and coverage: [`docs/testing-report.md`](docs/testing-report.md).

## 9. Smart contracts

| Contract | ID (testnet) | Wasm hash |
|---|---|---|
| `orbit_treasury` (demo treasury) | `CDDCFWW6TAVQN6DHHCMISBQG2YTWIIOEA5UW2C64SNSQV6DRVK4FCOPR` | `cf82ffea2d23fe0809c6eb34a2c5525ad8d415f9232b746c4ad5811f29e21630` |
| `orbit_arena` | `CAORTYKMSYBV7UT6VO6T57IDEQMSRKPFHD3B4L6KR6LIX3HNA6NVZ32U` | `b39750cc28b7b651a5c45e07ad51bb6aef2cc827591ef616280b39c06335ce3a` |
| `orbit_arena_v2` | `CDZYB5K5CODI6SVCHZ2IW7JCNP7GSCFQVXEYMTGRWUVCIIIV42ZDOULS` | `5a7751ea7c9f55bb1fdf240a24726084efdd48c76476278859a7a8f776dcf6b2` |

- **Build:** `stellar contract build` (soroban-sdk 30 requires stellar-cli ≥ 30; plain `cargo build` for wasm fails by design).
- **Test:** `cargo test` in `contracts/`.
- **Deployment and configuration transactions:** `config/testnet.json` → `deployTxs` (Arena v2: `arenaV2.deployTxs`).

## 10. CCTP details

| Item | Value |
|---|---|
| Source | Stellar Testnet (domain 27): TokenMessengerMinter `CDNG7HXA…RTHP`, USDC SAC `CBIELTK6…DAMA` |
| Destination | Base Sepolia (domain 6): MessageTransmitterV2 `0xE737e5cE…CE275`, USDC `0x036CbD53…dCF7e` |
| Decimals | Stellar USDC has 7 decimals and CCTP messages 6. The treasury burns `amount − amount % 10` stroops; the relayer requires `message_amount × 10 == burned` |
| Finality | Standard (2000), `max_fee = 0`, `destinationCaller = 0` |
| Safety | Nonce check before submit, tx hash persisted before waiting, mint verified from logs, invalid attestations never minted |

## 11. Demo script

1. **Command Centre.** Treasury balance, policy, pending approvals, system health, live flow map.
2. **Arena.** Open a market: the crowd consensus, live Reflector and RedStone readings and the resolution rule.
3. **Agents.** Run Vega or Rigel. Watch the strategy, its factors and risks, and the Guardian dry-run.
4. **Proposals.** Rigel's 11 USDC proposal *rejected on-chain (CapPerTx)*; Vega's 6 USDC proposal *awaiting approval*.
5. **Approve** in the wallet, then **Execute** (owner wallet, or the local Executor). The treasury burns via CCTP.
6. **Cross-chain.** The lifecycle: Burned → Attested → Minting → **Completed (verified)**, with Stellar and Base links.
7. **Activity.** The full audit trail, with the explanation hash matching the on-chain `reason_hash`.

## 12. Known limitations (honest disclosure)

- **Not professionally audited.** An internal review and tests only ([`docs/security-review.md`](docs/security-review.md), [`docs/contract-review.md`](docs/contract-review.md)).
- **Server-held testnet keys** for agents, the arena admin and the relayer: local instance only. Privileged routes require a loopback socket, `Host` and `Origin` (or `EXODUS_ADMIN_TOKEN`), and are always refused in hosted mode. The public demo therefore cannot run agent cycles, create markets or submit Base mints.
- **The demo treasury's owner key is a developer CLI identity** and there is no ownership transfer in the contract (by design). Judges test owner actions on a treasury they deploy themselves.
- **Historical proposals #4 and #6** (6 USDC each) passed their deadline without approval. They are shown as *Expired*: the on-chain record still reads AwaitingApproval until any call touches it, and the contract marks them Expired on any later approve/execute, so no funds can move. **Proposal #7** (6 USDC, created 2026-12-19 during the release audit's API probe) waits for approval and expires on its own after 24 h; it was not approved.
- **Wallet-kit dependency advisories:** `npm audit` reports issues in transitive browser-only dependencies of Stellar Wallets Kit (WalletConnect/Reown → zod, near/solana SDKs). No server-side package is affected; the only offered fix is a two-major downgrade of the kit.
- **Hosted mode is per-instance:** serverless instances keep their read model in `/tmp`, rebuilt from the snapshot plus chain events; in-process rate limits are per instance.
- **RedStone exposes only its latest price.** Two-source markets must be resolved within their skew window (2 h by default); otherwise they are voided (points refunded). The worker resolves on schedule and voids provably unresolvable markets. RedStone testnet feeds update only every few hours, so the Arena v2 two-oracle ETH Daily round may end Disputed or Unresolved.
- **Arena v2 depends on the keeper or a visitor.** GitHub may delay scheduled runs. A round not resolved within ~24 h of its close (Reflector's history window) can never resolve and is voided (refundable).
- **The browser agent key** is a testnet hot key in `localStorage`. It can only propose, the Guardian still applies, and the owner can revoke it.
- **Virtual points are per account**, so fake accounts are possible. XP comes only from oracle-resolved correct forecasts; registration alone earns nothing.
- **Agents are deterministic rules, not an LLM**, by design ($0 and reproducible).
- **The read model** (`data/exodus.sqlite`) is local. Public RPC keeps about 7 days of events; the committed evidence snapshot preserves the history for fresh clones and the hosted demo.
- **Naming.** EXODUS is also the name of an unrelated crypto-wallet company; this project is not affiliated with it (hence the npm packages `@exodus-arena/core` and `@exodus-arena/web`). The project was called ORBIT until 2026-12-22. Identifiers referenced by on-chain evidence or local setups keep the old name: the contract crates `orbit_treasury` / `orbit_arena` / `orbit_arena_v2`, the Stellar CLI identities `orbit-*`, the key directory `~/.orbit`, the logo file `orbit-logo.svg` and `config/evidence-snapshot.json`. Legacy `ORBIT_*` environment variables are still accepted as fallbacks for `EXODUS_*`.
- **More:** [`docs/open-issues.md`](docs/open-issues.md) and [`docs/implementation-status.md`](docs/implementation-status.md).

## License

[Apache License 2.0](LICENSE).
