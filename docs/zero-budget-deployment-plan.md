# Zero-Budget Development & Deployment Plan

Budget: **$0**. No paid APIs, subscriptions, RPC plans, hosting, databases, oracles, tools or billing accounts, and no real funds.

## 1. Confirmed free (checked 2026-12-18)

| Resource | Use | Evidence |
|---|---|---|
| Stellar Testnet RPC `https://soroban-testnet.stellar.org` | Contracts, simulation, events | SDF public endpoint (developers.stellar.org/docs/networks) |
| Horizon testnet `https://horizon-testnet.stellar.org` | Account and trustline data | Same |
| Friendbot `https://friendbot.stellar.org` | Testnet XLM | Same; rate-limited (HTTP 400 when limited) |
| Circle faucet `https://faucet.circle.com` | Testnet USDC on Stellar and Base Sepolia | "20 USDC on testnet every 2 hours, per address, and per blockchain… no account required" |
| Circle Iris sandbox `https://iris-api-sandbox.circle.com` | CCTP attestations, fees | OpenAPI `security: []`; keyless GETs succeeded |
| CCTP Standard Transfer fee (27→6) | Protocol fee | Live fee endpoint: 0 bps |
| Reflector Pulse (testnet) | ETH/BTC/XLM prices | README: "ReflectorPulse … free access"; live reads succeeded |
| RedStone ETH/USD (testnet) | Second oracle | Push model; live reads succeeded |
| stellar-cli, soroban-sdk, @stellar/stellar-sdk, Stellar Wallets Kit, viem, Next.js, Tailwind | Tooling | Open source |
| Freighter (Varial) wallet extension | Owner/player signing | Free browser extension |
| SQLite (`node:sqlite` or `better-sqlite3`) | Local read model | Open source, local |
| GitHub public repository | Submission | Free for public repos |
| stellar.expert, Stellar Lab | Explorers for evidence links | Free public sites |

## 2. Needs verification before relying on it

| Resource | Why it matters | Plan |
|---|---|---|
| **Base Sepolia ETH faucet** | Gas for `receiveMessage` (and Base-side approve/burn if inbound) | The human tests 1–2 well-known faucets in Phase 1. Some require a mainnet balance or a sign-in; reject any that need payment. Fallback: Ethereum Sepolia |
| Public Base Sepolia RPC `https://sepolia.base.org` | viem transport | Test the rate limits in Phase 1 |
| Base Sepolia block explorer (Basescan / Blockscout) | Evidence links | Read-only, no key needed for links |
| Soroban RPC event retention window | Indexer completeness | Measure in Phase 1; persist everything |
| Free static hosting for a live link (optional) | "A live link works too" | Not required. Judges can clone and run. Hosting a server holding agent keys is **not** planned |
| Demo video hosting | Optional video | YouTube (unlisted) or another free host, chosen by the human |

## 3. Local demo architecture (no hosting required)

```
npm install
cp .env.example .env      # fill in testnet-only keys yourself; never commit
npm run demo              # starts Next.js + worker (indexer, agents, relayer)
```

- Contracts are deployed once to testnet by the human using stellar-cli. Their IDs go into `config/testnet.json`, which is committed and is not secret.
- Judges can run the UI against the already-deployed contracts with read-only access and their own wallet for owner actions. For a judge to use agent actions, they need their own testnet agent key. The README explains how to generate one with `stellar keys generate`.

## 4. Key handling

- The agent keys (Stellar, Base Sepolia) are generated locally, testnet only, and funded only from faucets.
- They live in `.env` only. `.env.example` lists the variable names with placeholders:

```
STELLAR_NETWORK=testnet
STELLAR_RPC_URL=https://soroban-testnet.stellar.org
AGENT_SECRET_KEY=<testnet-only S... key — never commit>
EVM_RPC_URL=https://sepolia.base.org
EVM_RELAYER_PRIVATE_KEY=<testnet-only 0x... key — never commit>
EXODUS_TREASURY_ID=<C... from config>
EXODUS_ARENA_ID=<C... from config>
```

- Claude and future agents must **never read, print or commit `.env`**.

## 5. Costs we deliberately avoid

| Avoided | Free alternative |
|---|---|
| Pyth Pro (requires subscription/API key) | Reflector + RedStone |
| Paid RPC (Alchemy, QuickNode paid tiers) | SDF public RPC; public Base Sepolia RPC |
| LLM APIs | Deterministic strategist |
| Hosted DB | SQLite |
| Circle Forwarding Service / paid relayers | Our own relayer; not supported on Stellar anyway |
| Fast Transfer fees | Standard transfers (`maxFee = 0`) |
