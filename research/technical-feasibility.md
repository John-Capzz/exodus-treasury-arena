# Technical Feasibility

**Checked:** 2026-12-18. Labels: **C** = confirmed from an official source or a live read, **U** = unverified, **X** = conflicting sources.

## 1. Feasibility verdicts

| Capability | Verdict | Basis |
|---|---|---|
| Soroban contracts on Protocol 30 testnet | **Feasible (C)** | P30 "Bell" live on testnet since 2026-11-03 and on mainnet since 2026-11-23 (software-versions page). *X: stellar.org/protocol-upgrades still says "Upcoming"; the software-versions page is authoritative* |
| On-chain policy enforcement | **Feasible (C)** | Standard Soroban auth + storage |
| CCTP Stellar → Base Sepolia from a G account | **Feasible (C)** | Official addresses, examples, 0-bps Standard fee, keyless Iris |
| CCTP burn with a **contract** as caller | **Feasible (C), proven** | Phase 1 Spike B (`93584e39…`) and the treasury burn `d79464a9…`, both minted and verified on Base Sepolia |
| Base Sepolia gas at $0 | **Unknown (U)** | Faucet to be verified |
| ETH/USD price on testnet | **Feasible (C)** | Reflector Pulse `CCYOZJCO…RN63` returned ETH ≈ $1,436 (14 decimals, 5-min resolution, 24 h history). RedStone `CBCT7A5D…HWIM` returned ETH ≈ $1,434 (8 decimals) |
| Cross-contract oracle reads from Soroban | **Likely (U)** | SEP-40 is a standard interface; RedStone's interface types need checking |
| Deterministic agents, no LLM | **Feasible (C)** | Plain TypeScript |
| LayerZero on Stellar testnet | Exists (C), route to Base Sepolia unverified | EID 40600, endpoint `CALTBA5S…5AIV` |
| Axelar on Stellar testnet | Exists (C), Stellar→Base Sepolia untested | `stellar-2026-q1-2`, gateway `CB2JYOOZ…AYY3` |

## 2. Oracle survey (Stellar testnet)

| Provider | Testnet contract | Status | Free? | Interface |
|---|---|---|---|---|
| **Reflector Pulse** (CEX/DEX) | `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` | **Live (C)**: 16 assets incl. BTC, ETH, XLM, USDC, EURC | Yes (C) | SEP-40: `lastprice`, `price(asset, ts)`, `prices`, `twap`; `Asset::Other(Symbol)` |
| Reflector Stellar DEX feed | `CAVLP5DH2GJPZMVO7IJY4CVOD5MWEFTJFVPD2YY2FQXOQHRGHK4D6HLP` | Live (C) | Yes | SEP-40; base is a Stellar asset |
| Reflector FX feed | `CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W` | Live (C) | Yes | SEP-40 |
| **RedStone** ETH/USD | `CBCT7A5D5SBYUNXYD223N7ODZGENYJPEK32XNVWM3DJ4YFIWQGZUHWIM` | **Live (C)**, push model | Yes (C) | `read_price`, `read_price_data`, `read_timestamp`; latest value only |
| RedStone BTC/USD | `CA4ANRUJLWRNEY6JT46LP2O7YM2R7HJWYWWIQUPW3WQEYXTV7GHIPC3L` | Live (C) | Yes | Same |
| RedStone multi-feed | `CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3` | **X**: the docs call it a SEP-40 adapter, but SEP-40 calls failed | — | — |
| DIA | `CAEDPEZDRCEJCF73ASC5JGNKCIJDV2QJQSW6DJ6B74MYALBNKCJ5IFP4` | **Not usable (X)**: all reads failed with MissingValue; 0 calls | — | `read_oracle_value` |
| Band | `CBRV5ZEQSSCQ4FFO64OF46I3UASBVEJNE5C2MCFWVIXL4Z7DMD7PJJMF` | **Not found (X)**: 404 on the ledger, likely wiped by a reset | — | — |
| Pyth Pro (Lazer) | Verifier `CAYFT5JE3UQTKT4Q6ZOZK4FXVYVT6RE3MFC7STA4UB6WAEGBT65MRU52` | Exists (C) | **No.** Needs a Pyth Pro subscription or API key (C) | Pull: `verify_update(payload)` |
| Chainlink Data Feeds | Proxy `CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4` | Exists; 0 recent events (U) | U | `data_id` per feed |

**Decision:** Reflector Pulse is primary and RedStone ETH/USD is the cross-check. The decimals differ (14 vs 8), so normalise both before comparing.

## 3. Protocol 30 and related features

| Feature | Spec | What it is | Availability | EXODUS verdict |
|---|---|---|---|---|
| Muxed contract addresses | CAP-84 (P30) | `W…` strkey = contract ID + u64. Valid only as a `transfer` destination. SAC events carry `to_muxed_id`. **Distinct from classic M-address muxed accounts**: no memo-derived id, and forbidden in storage keys | Testnet + mainnet (C). soroban-sdk 30 `MuxedAddress`; js-sdk ≥ 17.3 `StrKey.encodeMuxedContract`; CLI 30.0.1 accepts W. Wallet (Freighter) W support **U** | **Stretch.** Per-mission or per-agent deposit attribution; low contract cost |
| ML-DSA verification | CAP-87 (P30) | `env.crypto().ml_dsa_{44,65,87}_verify(pk, msg, sig, ctx)`; traps on failure. ML-DSA-44: pk 1312 B, sig 2420 B. Contracts only; transaction signatures stay Ed25519 | Testnet + mainnet (C). Fee calibration not published (U) | **Stretch.** Extra approval for high-value proposals. Must not claim the whole account or network is "quantum-safe" |
| Millisecond close times | CAP-88 (P30) | Finer ledger timestamps | Live (C) | Not needed |
| Shared executables / fleet upgrades | CAP-85 (P28) | `ExternalRef(owner contract, tag)`; updating the tag upgrades every instance. The owner controls every instance | Live (C); soroban-sdk ≥ 28 | **Future.** Trust trade-off must be disclosed |
| Confidential tokens | OZ `stellar-confidential` (v0.8.0+), Noir + UltraHonk | Hides amounts and balances only; addresses and wrap/unwrap amounts stay public; auditor view keys | **Developer preview, testnet only, unaudited** (C) | **Future** |
| Stellar MPP | `@stellar/mpp` 0.7.1 | Machine Payments Protocol: charges and one-way channels | Testnet default; pre-1.0, breaking changes between minors (C) | **Future** |
| OZ smart accounts | `stellar-accounts` 0.8.0 | Context rules, signers, policies (threshold, weighted, spending limit) | Stable 0.8.0 (C). Do not use < 0.7.3 (advisory GHSA-jpg9-m7w4-c7wc). Compatibility with soroban-sdk 30: **U** | **Not for MVP**; consider for owner accounts in the future |

## 4. Tooling and versions (registries queried 2026-12-18)

| Item | Version | Notes |
|---|---|---|
| soroban-sdk | 30.0.0 (2026-11-24) | Rust ≥ 1.91.0 |
| stellar-cli | 30.1.0 (2026-12-16); organisers cite 30.0.1 | Windows: `winget install --id Stellar.StellarCLI`; needs MSVC C++ build tools |
| @stellar/stellar-sdk | 17.5.0 (2026-12-02); organisers cite 17.4.0 | 17.3+ needed for P30; contract clients reject M/W addresses for `Address` params |
| @stellar/freighter-api | 6.0.2 | Freighter is rebranded **Varial** |
| @creit.tech/stellar-wallets-kit | 2.8.0 stable; 3.0.0-beta.1 | Use 2.8.0 |
| viem | 2.58.14 | |
| next | 16.5.3 | |
| tailwindcss | 4.3.5 | |
| Scaffold Stellar CLI | 0.0.34 | Vite + React, not Next.js; pre-1.0 |
| @circle-fin/bridge-kit | 1.17.7 | **No Stellar CCTP support** (`cctp: null`) |
| Circle stellar-cctp examples | pin stellar-sdk 14.6.1, viem 2.23.2 | Adapt for SDK 17 |

**Local machine** (checked): rustc 1.88.0 (too old; upgrade needed), no `wasm32v1-none` target, no stellar-cli, Node 26.1.0, npm 10.9.0, git 2.47, Foundry 1.8.6, Docker 29.5.2.

## 5. Network endpoints

- RPC: `https://soroban-testnet.stellar.org`
- Horizon: `https://horizon-testnet.stellar.org`
- Friendbot: `https://friendbot.stellar.org`
- Passphrase: `Test SDF Network ; September 2015`
- Testnet resets: none scheduled for the rest of 2026 (C); 2027 dates not announced.
