# Stellar Ecosystem & Prior-Winner Research

**Checked:** 2026-12-18.
- Some DoraHacks results are not on official pages that could be fetched. Those come from **StellarLight** (stellarlight.xyz), a third-party mirror, and are labelled as such.
- Project descriptions are the organisers' or the projects' own claims. They were not independently verified.

## 1. Prior Stellar hackathons

| Event | Winners (as published) | Source |
|---|---|---|
| **Sorobanathon: Road to Mainnet** (2023) | 1 Cowchain Farm (idle farming game on Soroban) · 2 Divify (expense splitting, iOS + Soroban) · 3 Kwickbit & Paltalabs (on-chain compliance reporting) · Best Beginner: Soro-shark (equity tokenisation). All MVPs. | stellar.org retrospective |
| **Consensus × EasyA 2024** (Cash-to-DeFi) | 1 DeFindexes (Palta Labs; diversified index vaults; later shipped as **DeFindex**) · 2 Global Rupee (INR stablecoin via an anchor) · 3 RampMeDaddy (Telegram on-ramp) · 4 Punch Starter (DAO crowdfunding) · 5 Lumen Finance (invoice financing) | stellar.org blog |
| **HackMeridian 2024** (London) | **Winners not verified.** Focus areas were cash-to-DeFi, DeFi, wallets | easya.io event page |
| **HackMeridian 2025** (Rio) | Open Innovation: The Simple Fund, 4Bridge, Stellar Forge · Composability (build on Blend, Soroswap, DeFindex, KALE, Reflector): Lance, Star Lends, Panorama Block. **Descriptions not verified.** | stellar.org "Blueprint at Meridian 2025"; StellarLight |
| **HackMeridian 2026** (Lisbon) | Nest (discovery + wallet-approved execution across Stellar DeFi) · Alloy (multi-asset RWA fund tokens, mainnet) · runners-up ZKross, TroqPay Private Yield, BookerBob, 4ward. Stated priorities: "smart contracts, smart accounts, and cross-chain transfers" | StellarLight (third-party winner list) |
| **Stellar Hack Pera** (Rise In) | Consumer: 1 **Kale Predict** (Soroban Higher/Lower prediction market on KALE) · Luminate (mainnet) · BrainOn · DJai · Oblivion. DeFi/Infra: 1 Riskon (on-chain credit scoring) · PayStream · Parallax (cross-chain LSTs) · Steptions · FlashPerp | risein.com blog |
| **Stellar Pro Hackathon 2026** (Istanbul) | Genesis: 1 **Pera Wallet** (TRY→USDC, DeFindex idle yield, **Soroban-enforced daily/weekly AI-agent spending rules**) · Plink · **StellarCard** (contract-enforced agent spend limits) · Payper. Scale: Pacta · **Koul** (if-then rules in Soroban + keeper, funds in a smart account) · Mono | risein.com blog |
| **Stellar Hacks: Agents** (Mar–Apr 2026, x402/MPP) | 1 Cards402 · 2 **CleverCon** (agents hire agents; Soroban USDC escrow with on-chain budgets) · 3 RenderGate · x402-mcp template · TollPay. SDF retro: "similar projects appeared several times… check the existing ecosystem before building" | StellarLight; developers.stellar.org/meetings/2026/04/23 |
| **Stellar Hacks: KALE × Reflector** (2025) | 1 xbid.ai (multi-LLM trading agent) … 5 **Reflector TradeBet** (incl. prediction markets) · 7 Stratum (multisig) · 9 **ARS Price Arena** (peso volatility betting) | StellarLight |
| **Build Better** (Mar 2025) | 1 PayZoll · 2 StellarFinance · 3 Soroban-to-MCP server + Policy Signers Playground | StellarLight |

## 2. Recurring patterns among winners

1. **Composability wins.** Winners build on live Stellar protocols (DeFindex, Blend, Soroswap, Reflector, KALE), and organisers create tracks for it.
2. **Real money flows:** anchors, local fiat, remittance, payroll.
3. **Programmable escrow and conditional release** keep recurring.
4. **AI-agent payments with contract-enforced limits** is *the* 2026 theme. Pera Wallet, StellarCard, Koul, CleverCon and Cards402 all placed.
5. **Being live is called out** when it is true (Luminate, Alloy). The 2026 rubrics stress MVP quality.
6. **Consumer winners are gamified or speculative** (Kale Predict, ARS Price Arena, Cowchain Farm).
7. **Cross-chain is rare among winners** even though CCTP and Axelar are live. CCTP reached Stellar mainnet only in May 2026, and no verified winner has used it.

## 3. What this means for EXODUS

- **Policy-gated agent spending alone is not novel.** It has won several times and is shipped in production by Eunomia and A-Identity. EXODUS must not pitch it as new.
- **Cross-chain execution under an on-chain policy is underused**, and the organisers explicitly list it as a Wild idea. This is EXODUS's strongest innovation lever, *if the transfer actually works on testnet with verifiable hashes*.
- **Prediction markets on Stellar are hackathon-grade only.** We found no live mainnet market. A market whose resolution is oracle-guarded (two feeds, a staleness check) and whose output is consumed by something downstream is still fresh.
- **Composability:** reading Reflector, cross-checking against RedStone, and moving funds through Circle's Stellar CCTP contracts fits the pattern judges have rewarded.
- **Working beats ambitious:** "A sharp, working 'mild' project beats an unfinished moonshot." EXODUS's MVP must prove one complete loop end to end, rather than five half-built layers.

## 4. Ecosystem building blocks EXODUS can use (all verified 2026-12-18)

| Building block | Use in EXODUS | Status |
|---|---|---|
| Circle CCTP on Stellar (domain 27) | Primary USDC execution rail | Testnet live; see `cctp-integration-research.md` |
| Reflector Pulse feed (testnet) | ETH/BTC/XLM price resolution | Live, free, SEP-40, 5-min resolution, 24 h history |
| RedStone push feeds (testnet) | Second price source for the guard | Live for ETH/USD and BTC/USD; latest value only |
| OpenZeppelin smart accounts 0.8.0 | Possible alternative to a custom policy contract | Stable; spending-limit policy exists |
| Stellar Wallets Kit 2.8.0 | Wallet connection (Freighter, now branded Varial, among others) | Stable |
| Scaffold Stellar | Contract and client scaffolding (Vite + React) | Pre-1.0 |
| Stellar 8004 (Trion Labs) | Possible future agent-reputation publishing | Claims testnet and mainnet; sources conflict on mainnet |
| Protocol 30 (muxed contract addresses, ML-DSA) | Stretch features | Live on testnet and mainnet |

See `competitor-analysis.md` for the competitor matrix.
