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
| Destination mint on Base Sepolia | **Pending.** The relayer `0x04D9e253D821DF2329aF690790c108eF003b58DF` needs Base Sepolia ETH for gas |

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
