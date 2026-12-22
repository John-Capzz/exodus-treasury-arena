# Submission Evidence

Only evidence that actually exists is recorded here. Every entry can be checked on a public explorer.
Network: **Stellar Testnet** (`Test SDF Network ; September 2015`) and **Base Sepolia** (chain 84532).

## Phase 1: feasibility proofs (2026-12-18)

### Proof B: a Soroban contract can be the CCTP `caller` ✅ (source side)

| Item | Value |
|---|---|
| Probe contract (`contracts/probes/cctp-probe`) | [`CATVL3EXQ4GD2GNI3AHUGF5X6WJCI7TZZLB6LN7W3JSRVIOXUZUAAO4M`](https://stellar.expert/explorer/testnet/contract/CATVL3EXQ4GD2GNI3AHUGF5X6WJCI7TZZLB6LN7W3JSRVIOXUZUAAO4M) |
| Funding tx (2 USDC to the contract) | [`5029e2f7…b480`](https://stellar.expert/explorer/testnet/tx/5029e2f746a40fbb3f50c5f91a83c019950e853d40cee18ef16377034684b480) |
| **Burn tx** (contract → `approve` → TMM `deposit_for_burn`) | [`93584e39e9013dc849d7f220142aec48c0c840e4ae273cc7017a02615ab5655c`](https://stellar.expert/explorer/testnet/tx/93584e39e9013dc849d7f220142aec48c0c840e4ae273cc7017a02615ab5655c) |
| Events observed | USDC `approve` (contract → TMM), `transfer` (contract → TMM, 10,000,000 stroops), `burn`, MessageTransmitter `message_sent`, TMM `deposit_for_burn` (depositor = probe contract, amount 1,000,000 in 6 decimals, destination domain 6, max_fee 0, finality 2000) |
| Circle Iris attestation | `status: complete`, `cctpVersion: 2`, eventNonce `0x124374d89f7eed521f54ad6d75e701b8305cd86b4b1e2c82df1008c8c5e6c107`. Query: `https://iris-api-sandbox.circle.com/v2/messages/27?transactionHash=93584e39e9013dc849d7f220142aec48c0c840e4ae273cc7017a02615ab5655c` |
| Message sender in the CCTP message | Decodes to the probe contract (unit test `packages/core/test/cctp.test.ts`) |
| Destination mint on Base Sepolia | ✅ `receiveMessage` tx [`0xebca6e8bd87192055a7e51d7c5aff1d7d116e4339c980ae923c9e934aaadb0bc`](https://sepolia.basescan.org/tx/0xebca6e8bd87192055a7e51d7c5aff1d7d116e4339c980ae923c9e934aaadb0bc), block 73401777, status success. The USDC `Transfer` mint log to `0x04d9…58df` is exactly 1,000,000 (6 dec) and the nonce shows as used (2026-12-18) |

**Conclusion:** the treasury contract can initiate CCTP burns itself. The intermediary-account fallback is **not needed**.

### Proof C: cross-contract oracle reads ✅

| Item | Value |
|---|---|
| Probe contract (`contracts/probes/oracle-probe`) | [`CDBN2HUXSYHYDO2BOIHKEOHDLMPFKAKM5FWB3XBX2HDOTRB7I76PRSPW`](https://stellar.expert/explorer/testnet/contract/CDBN2HUXSYHYDO2BOIHKEOHDLMPFKAKM5FWB3XBX2HDOTRB7I76PRSPW) |
| Read tx | [`14132c3d07f05ea16003a4674290ce7a67484723003959396e02aadd34212ca2`](https://stellar.expert/explorer/testnet/tx/14132c3d07f05ea16003a4674290ce7a67484723003959396e02aadd34212ca2) |
| Result | Reflector Pulse ETH `145088443935524365` (14 decimals ≈ $1,450.88, ts 1797558900 s); RedStone ETH `144921674490` (8 decimals ≈ $1,449.22, ts 1797552730000 **ms**). Deviation ≈ 0.12 % |
| Historical read | Reflector `price(ETH, 1797555300)` → `144727446758709806` |
| Findings | Reflector timestamps are in **seconds** and RedStone timestamps in **milliseconds**. The RedStone ETH value was ~79 min old at read time, so updates are not every 5 min. Freshness windows must be configured per market |

### Test USDC source ($0)
The owner account obtained Circle testnet USDC (issuer `GBBD47…LFLA5`) by swapping 200 Friendbot XLM on the testnet DEX: tx [`54d47867…0ec7`](https://stellar.expert/explorer/testnet/tx/54d47867a40132a0b9dc0250808413d6283c1baae57606120d13c31df9e30ec7).

## Deployed system (2026-12-18)

| Item | Value |
|---|---|
| Arena contract (`orbit_arena`) | [`CAORTYKMSYBV7UT6VO6T57IDEQMSRKPFHD3B4L6KR6LIX3HNA6NVZ32U`](https://stellar.expert/explorer/testnet/contract/CAORTYKMSYBV7UT6VO6T57IDEQMSRKPFHD3B4L6KR6LIX3HNA6NVZ32U) (deploy tx [`e1d6f62b…8fb1`](https://stellar.expert/explorer/testnet/tx/e1d6f62b196a5e863b0effa8fff0b542cba0661e2c3ae2bf7cff440391748fb1)) |
| Demo treasury (`orbit_treasury`) | [`CDDCFWW6TAVQN6DHHCMISBQG2YTWIIOEA5UW2C64SNSQV6DRVK4FCOPR`](https://stellar.expert/explorer/testnet/contract/CDDCFWW6TAVQN6DHHCMISBQG2YTWIIOEA5UW2C64SNSQV6DRVK4FCOPR) (deploy tx [`ac7ddb59…7af6`](https://stellar.expert/explorer/testnet/tx/ac7ddb59c5783fc63828cff31f4f91c4f04e914b9d095990a06021b0f4c77af6)) |
| Treasury Wasm hash | `cf82ffea2d23fe0809c6eb34a2c5525ad8d415f9232b746c4ad5811f29e21630` |
| Arena Wasm hash | `b39750cc28b7b651a5c45e07ad51bb6aef2cc827591ef616280b39c06335ce3a` |
| All configuration txs | `config/testnet.json` → `deployTxs` |

## End-to-end: agent proposal → Guardian → owner approval → treasury CCTP burn (2026-12-18)

Proposal #2 on the demo treasury, by the careful agent **Vega**:

| Step | Evidence |
|---|---|
| Strategy | "Risk-on (0.50): move 6 USDC to the Base operations wallet via CCTP." The explanation's sha256 `49684a08…fce` equals the on-chain `reason_hash` (`explanationVerified: true`) |
| Proposed: the Guardian passes it but requires owner approval (6 > 5 USDC threshold) | [`1f298a4d73eee5f379bda141d80b0c0d471c42385145a4712f1b1825889ea917`](https://stellar.expert/explorer/testnet/tx/1f298a4d73eee5f379bda141d80b0c0d471c42385145a4712f1b1825889ea917) |
| Approved by the owner | [`3ba62fa59502a80a4536c24b564cf326b8ad8458fb4d422d0790f966b73d2b25`](https://stellar.expert/explorer/testnet/tx/3ba62fa59502a80a4536c24b564cf326b8ad8458fb4d422d0790f966b73d2b25) |
| Executed: **the treasury contract burns 6 USDC via CCTP** to Base Sepolia (domain 6) | [`d79464a956419e38c58bcd8cce6b99a0b466f202272b3e9eeef103444ede76cb`](https://stellar.expert/explorer/testnet/tx/d79464a956419e38c58bcd8cce6b99a0b466f202272b3e9eeef103444ede76cb) |
| Circle attestation | `complete` about 13 s after the burn; nonce `0x952d7abee34facd980cf07dc3af9f41a7c78ca6a16611e82a6b262ddbe2cf6fd` |
| Base Sepolia mint | ✅ `receiveMessage` tx [`0x38fd6a073c058af4a7c0a1383c39fd3cf6f0bd81fbbc6c026b99c3cae2e53108`](https://sepolia.basescan.org/tx/0x38fd6a073c058af4a7c0a1383c39fd3cf6f0bd81fbbc6c026b99c3cae2e53108), block 73401788, status success. The USDC mint log to `0x04d9…58df` is exactly 6,000,000 (6 dec) and the nonce is used. State: **Completed, verified** |

Approval was signed with the local testnet owner identity (`scripts/owner.ts`); the UI path signs the same call from the owner's wallet.

## Guardian rejection on-chain (2026-12-18)

The aggressive agent **Rigel** proposed 11 USDC (above the 10 USDC per-transaction cap). The contract stored it as `Rejected / CapPerTx`: tx [`8eb6dd41dd5245d89f1bb13552e9a177b6483b7c07c0db9c56090064c10db4a5`](https://stellar.expert/explorer/testnet/tx/8eb6dd41dd5245d89f1bb13552e9a177b6483b7c07c0db9c56090064c10db4a5).

## Arena (2026-12-18)

Three missions and five oracle-resolved markets were created by `scripts/seed-missions.ts`, with strikes taken from live Reflector prices. First market tx: [`a114c8be…9dda`](https://stellar.expert/explorer/testnet/tx/a114c8be99a05bc9f69b00fe6685982200ef226c4648c6c416f60023daab9dda). Forecasts were placed from two test identities, for example [`586d2527…4ec8`](https://stellar.expert/explorer/testnet/tx/586d2527ad7632396ecb04a22f92140fe30e2e9f7f48bcb9aee8968df5fd4ec8).

## CCTP mint completion (2026-12-18, after relayer funding)

- **Relayer funding.** The user funded `0x04D9e253D821DF2329aF690790c108eF003b58DF` with Base Sepolia test ETH; on-chain balance before minting was 0.3 ETH (nonce 0).
- **Preflight.** `scripts/cctp-preflight.ts` is read-only. It checks four things:
  - the Iris attestation is complete;
  - the decoded destination domain (6), recipient and amount match the recorded burn;
  - the nonce is unused;
  - a simulated `receiveMessage` returns `true`.
- **Mint.** Done by the product relayer (`packages/core/src/relayer.ts`, `scripts/relay-once.ts`). Exactly 2 Base transactions were sent (relayer nonce 0 → 2).
- **Verification.** `scripts/verify-mints.ts` checks each receipt is `success`, that it contains the USDC mint log to the recipient for the exact amount, and that `usedNonces` is set. The recipient's Base Sepolia USDC balance is 7.000000 = 1 + 6.

## Oracle-resolved markets (2026-12-18)

| Market | Result |
|---|---|
| #1 ETH above $1420 | Resolved **YES**. Reflector $1425.63, RedStone $1426.00, deviation 2 bps |
| #4 BTC above strike | Resolved **YES**. Reflector $44,574.08, RedStone $44,492.74, deviation 18 bps |
| #5 XLM (Reflector only) | Resolved **NO** from Reflector history |
| #2 ETH below | **Unresolved / StaleSecondary**. The resolver ran about 7.5 h late (the worker was stopped), and RedStone only exposes its latest price, so the contract refused to resolve. This is the guard working as designed. The resolver then proved that resolution was impossible and **voided** the market on-chain: tx [`a33c2a23…`](https://stellar.expert/explorer/testnet/tx/a33c2a23c263f482b61c1e4b528662708f67049da779c884be91ddd04b3933fb) |

## Screenshots (refreshed 2026-12-19)

There are 35 real screenshots of the running app, at desktop (1440 px) and mobile (390 px) widths, in [`docs/screenshots/`](screenshots/):
- every screen;
- the guided tour;
- the reason-hash verifier;
- form validation;
- the wallet picker;
- the 404 page.

They were captured by `apps/web/e2e/smoke.mjs` against live testnet data. Nothing in them is mocked.

## Release audit (2026-12-19)

### Re-verification of every hash above
- All 22 Stellar transaction hashes in this file, the README and `config/testnet.json` were fetched from Horizon: **22/22 successful**. The two 64-hex values that are not transactions are the Wasm hashes.
- Base Sepolia mints `0xebca6e8b…` and `0x38fd6a07…`: receipts status `success` (blocks 73401777 and 73401788).
- CCTP nonces `0x124374d8…` and `0x952d7abe…`: `MessageTransmitterV2.usedNonces = 1` for both, so each was minted exactly once.
- Contracts `CAORTYKM…`, `CDDCFWW6…`, `CATVL3EX…` and `CDBN2HUX…` exist.
- The live Wasm of the arena is `b39750cc…ce3a` and of the demo treasury `cf82ffea…1630`, matching `config/testnet.json`.

### Storage TTL extension (testnet XLM, `orbit-deployer`, approved by the user)

| Entry | Tx | New live-until ledger |
|---|---|---|
| Arena instance | [`6fdfaa03…`](https://stellar.expert/explorer/testnet/tx/6fdfaa03beb7a1c9293c39e3d976bf905dfff13b0444d5a4427037ef7d260726) | 6,846,272 |
| Demo treasury instance | [`5e6b9d4d…`](https://stellar.expert/explorer/testnet/tx/5e6b9d4d42bb8528e627f799de5e1ddb6e88d017909cc40c247ca9f3d7d42cde) | 6,846,273 |
| Arena Wasm | [`fcdec1fa…`](https://stellar.expert/explorer/testnet/tx/fcdec1fa0cb490c936ba26aec0a68883246e1d7ce34379190a5aa5c0bc9106a6) | 6,846,274 |
| Treasury Wasm | [`9cf3212d…`](https://stellar.expert/explorer/testnet/tx/9cf3212d953a51520582e58d0f6787666e78186c9467139ef401859d6f089ca2) | 6,846,275 |

### Proposal #7 (disclosure)
On 2026-12-19, a security probe of the local API caused a live Vega cycle. The probe was a request with a spoofed `Host` header to the loopback-only agent-cycle route; the hole is now fixed (security-review S-19).
- It created proposal **#7**: 6 USDC CCTP → Base Sepolia, Guardian passed, status **AwaitingApproval**.
- Its reasoning is hash-verified like every other proposal.
- It was **not approved** and expires on its own 24 h after creation. No funds moved.

### Historical proposals #4 and #6
Both passed their deadline without approval. The UI shows them as **Expired (historical)** and keeps the raw on-chain status ("AwaitingApproval") visible. A testnet simulation of an owner `execute` on #6 returns `InvalidState`, so no funds can move for them.

## Arena v2: recurring rounds (deployed 2026-12-20)

Contract [`CDZYB5K5CODI6SVCHZ2IW7JCNP7GSCFQVXEYMTGRWUVCIIIV42ZDOULS`](https://stellar.expert/explorer/testnet/contract/CDZYB5K5CODI6SVCHZ2IW7JCNP7GSCFQVXEYMTGRWUVCIIIV42ZDOULS), Wasm hash `5a7751ea7c9f55bb1fdf240a24726084efdd48c76476278859a7a8f776dcf6b2` (matches `stellar contract build` of `contracts/arena_v2`). Deployment and configuration, signed by `orbit-deployer` with the user's approval:

| Step | Transaction |
|---|---|
| upload arena v2 wasm | [`8a4bd363…`](https://stellar.expert/explorer/testnet/tx/8a4bd36367a64e9a3a3d954a7d1d29c5986769fc77d61314449cad54d1d46b01) |
| deploy arena v2 | [`3ff0c71e…`](https://stellar.expert/explorer/testnet/tx/3ff0c71ee818017aa4dbe4d153bdc5b934714404cbe11ad1ac8ab6732141337b) |
| arena v2 set redstone ETH | [`f088415e…`](https://stellar.expert/explorer/testnet/tx/f088415e92679aee42af7aa9456b94dd5f0819f6f77cf8ae2855e2b50e0597fd) |
| arena v2 set redstone BTC | [`692ff229…`](https://stellar.expert/explorer/testnet/tx/692ff22904e22e1e9536b7a60fca4e746fa5c1f7d7da303a1bef9d5b30c020f5) |
| mission eth-price | [`900a36b5…`](https://stellar.expert/explorer/testnet/tx/900a36b5f9256ca3134287fda255b0422319c8bd91e68cb913a616c65fa797e0) |
| mission btc-direction | [`63300085…`](https://stellar.expert/explorer/testnet/tx/6330008554611203a8b86c8b645d9a5c033d5057b89da18b515fc2c04f9982ec) |
| mission stellar-market | [`87a01fa3…`](https://stellar.expert/explorer/testnet/tx/87a01fa38d866ce1cb65baa45f543decd51ad16bc4b3701a300caf5c300d3294) |
| mission cross-chain-strategy | [`e938357c…`](https://stellar.expert/explorer/testnet/tx/e938357cba384780d631275ca7805c0a6666d5daeaa3c88b42ed8d9836c40e1e) |
| mission treasury-risk | [`1e441693…`](https://stellar.expert/explorer/testnet/tx/1e4416938a2fd4a69049d2d3fc92c5d102c7ba47249fc7225ad6ad040267be5f) |
| template eth sprint | [`98d80aae…`](https://stellar.expert/explorer/testnet/tx/98d80aae65c6492bd04753048724577ac8a9387b5bc3c3c6c9f4d8ded9438519) |
| template xlm session | [`29647fac…`](https://stellar.expert/explorer/testnet/tx/29647fac6980abbead8f4ee08f97384041df1b0a30bfe6a34f30ed19e54c934e) |
| template btc direction | [`444be82f…`](https://stellar.expert/explorer/testnet/tx/444be82f66bde8a073338598df865d67823701e1cd267236ab7bce578215c137) |
| template eth daily two oracles | [`9ce7ae08…`](https://stellar.expert/explorer/testnet/tx/9ce7ae080f655587420eb7f022eb019ff986aab0ef1a54c2322e4a3177ecc9be) |

### Keeper pass (2026-12-22, `scripts/keeper-once.ts`, throwaway Friendbot-funded key)
| Action | Transaction |
|---|---|
| Void #101 (past Reflector's ~24 h history; refundable) | [`76c50189…`](https://stellar.expert/explorer/testnet/tx/76c501899ec17d04900747f79eac39bfd5902bf2f74d1a3c084f2787df9e80cf) |
| Void #102 | [`fe785d56…`](https://stellar.expert/explorer/testnet/tx/fe785d56537df47a6866c8c855f3a4560aae2cf70887875a7834a5e58dc216ab) |
| Void #103 | [`72644c0b…`](https://stellar.expert/explorer/testnet/tx/72644c0b0f5f23dfc7f7f78a70c2eface48f318080318757e90bc5bb63ac2cbd) |
| Resolve #104 → Disputed (StaleSecondary: RedStone testnet feed stale) | [`2332738d…`](https://stellar.expert/explorer/testnet/tx/2332738dae6b9521e79d6cb0a713fdb7f3b0f05c125928b1f858567bdb202236) |
| Open #108 (rounds #105–#108 opened in the same pass) | [`bc84ee5b…`](https://stellar.expert/explorer/testnet/tx/bc84ee5b6cda3e5712cc75a6405fb387d5d7f10ea62554c88c896b080d7a183f) |

### Browser journeys (2026-12-22, local production build, fresh Friendbot-funded wallets)
| Journey | Evidence |
|---|---|
| J2 register + forecast YES 100 on #105 (player `GCULD6…SAC45`) | [`1db5f63d…`](https://stellar.expert/explorer/testnet/tx/1db5f63d7d0d95f1a366ad9a1e58fcea26a65bed9e020717b0b48bb2c39425f8), [`d6fa8f2a…`](https://stellar.expert/explorer/testnet/tx/d6fa8f2a40d5fd4b802d3eafb8df64fab74ee079feec001e18d0c85d705ad24f) |
| J4 deploy treasury `CCXOXTKOPO6HIVB7JREYIPI3TXCKQSUCYDVZ26DRYU2JSKI3SGTLW42S`, allow Base recipient, authorise browser agent | [`30f8c61a…`](https://stellar.expert/explorer/testnet/tx/30f8c61aad652a7b676b2ef4a0d321208dfed062c1c1721e58e842c7165000c4), [`50b2d1a9…`](https://stellar.expert/explorer/testnet/tx/50b2d1a9443297f3981b92da69f4edef90a71c5cb629c870396d4cab82c2a000), [`2c1e3084…`](https://stellar.expert/explorer/testnet/tx/2c1e308458e0b4f923db4e82025896d9d2326a6c41b0008351db190018a94f38) |
| J5 agent proposal #1 on that treasury → Rejected by the Guardian (CapPerTx) | proposal #1 on `CCXOXT…LW42S` (read it in the app or on the contract) |
