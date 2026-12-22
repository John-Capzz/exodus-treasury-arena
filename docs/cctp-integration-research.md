# Circle CCTP Integration Research (Stellar Testnet ↔ Base Sepolia)

**Checked:** 2026-12-18.
- **Method:** I read Circle's docs pages as raw markdown and read `circlefin/stellar-cctp` through the GitHub API. I also made keyless read-only GET requests to the Iris sandbox and stellar.expert.
- **No transactions were sent and no accounts were created.**

**Status labels:**
- **Confirmed** means it was read from an official source today.
- **Unverified** means it was not checked against an official source.
- **Conflict** means sources disagree.

## 1. Summary

- A real Stellar ↔ EVM CCTP v2 transfer on testnet is **feasible at $0**.
  - Stellar testnet support was added 2026-04-06 and mainnet support 2026-05-18 (Circle release notes).
  - Standard Transfers carry **0 protocol fee** on the routes we checked.
  - The Iris attestation API needs **no API key**.
  - Circle's faucet dispenses testnet USDC on Stellar and Base Sepolia.
- Circle ships TypeScript examples for both directions in `circlefin/stellar-cctp/examples`. They target Arc Testnet by default, but Base Sepolia uses the same V2 contract addresses, so switching the env vars should be enough.
- **Bridge Kit does not support Stellar CCTP yet.** `@circle-fin/bridge-kit@1.17.7` (2026-12-17) has `cctp: null` for StellarTestnet, so we integrate directly with `@stellar/stellar-sdk` and `viem`.
- **Recommended first route:** Stellar Testnet → Base Sepolia, Standard Transfer (`minFinalityThreshold = 2000`, `maxFee = 0`). This matches the product story: a treasury governed on Stellar pays out to Base. The reverse route (Base → Stellar via CctpForwarder) is the second proof.
- **Main open risk:** getting free **Base Sepolia ETH** for gas on the destination `receiveMessage`. No specific faucet has been verified yet.

## 2. What CCTP is and is not

- CCTP moves **native USDC only**, by burning it on the source chain and minting it on the destination. Circle attests to each message.
- It is **not** a general-purpose bridge or a messaging layer for arbitrary assets. EXODUS uses it only for USDC.
- CCTP v2 hooks (`depositForBurnWithHook`) carry `hookData`. On Stellar this is used only for the CctpForwarder recipient encoding.

## 3. Domains and addresses (testnet)

| Item | Value | Status |
|---|---|---|
| Stellar domain | `27` | Confirmed (domains table, `examples/config.ts`) |
| Ethereum Sepolia domain | `0` | Confirmed |
| Base Sepolia domain | `6` | Confirmed |
| Stellar TokenMessengerMinter | `CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP` | Confirmed (Circle contracts page; live on stellar.expert, upgraded 3 times) |
| Stellar MessageTransmitter | `CBJ6MTCKKZG73PMDZCJMSFRD7DQEMI4FKDH7CGDSV4W6FHCRBCQAVVJY` | Confirmed |
| Stellar CctpForwarder | `CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ` | Confirmed |
| Stellar testnet USDC (classic asset) | `USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` | Confirmed (Circle USDC addresses page) |
| Stellar testnet USDC SAC (contract) | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` | Confirmed (`.env.example`, quickstart; stellar.expert maps it to the asset above) |
| TokenMessengerV2 (Base Sepolia & Eth Sepolia) | `0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA` | Confirmed |
| MessageTransmitterV2 (Base Sepolia & Eth Sepolia) | `0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275` | Confirmed |
| TokenMinterV2 (Base Sepolia & Eth Sepolia) | `0xb43db544E2c27092c107639Ad201b3dEfAbcF192` | Confirmed |
| USDC Base Sepolia | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` | Confirmed |
| USDC Ethereum Sepolia | `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238` | Confirmed |
| Base Sepolia chain ID | `84532` | **Unverified on a Circle page.** It is the standard Base Sepolia ID; confirm via `eth_chainId`. |

Mainnet Stellar addresses are listed in `research/sources.md` for reference only. EXODUS will not use mainnet.

**Rule:** the app must read every address from config that cites these sources. Re-verify the addresses before deploying. The deployed Stellar contracts have been upgraded and may differ from the repo HEAD.

## 4. Contract interfaces

### Stellar (Rust source at `circlefin/stellar-cctp` HEAD `45746f2`, 2026-06-18)

```text
TokenMessengerMinter.deposit_for_burn(
  caller: Address, amount: i128, destination_domain: u32,
  mint_recipient: BytesN<32>, burn_token: Address,
  destination_caller: BytesN<32>, max_fee: i128, min_finality_threshold: u32)
  // caller.require_auth(); pulls funds with transfer_from, so the caller must
  // first approve TokenMessengerMinter on the USDC SAC

TokenMessengerMinter.deposit_for_burn_with_hook(... same ..., hook_data: Bytes)
  // panics HookDataEmpty if hook_data is empty

MessageTransmitter.receive_message(caller: Address, message: Bytes, attestation: Bytes) -> bool

CctpForwarder.mint_and_forward(message: Bytes, attestation: Bytes)
  // anyone can call it
```

USDC SAC approval: `approve(from, spender = TokenMessengerMinter, amount: i128, expiration_ledger: u32)`. The examples set the expiration to the latest ledger + 100_000.

### EVM (TokenMessengerV2 / MessageTransmitterV2)

```text
depositForBurn(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient,
               address burnToken, bytes32 destinationCaller, uint256 maxFee,
               uint32 minFinalityThreshold)
depositForBurnWithHook(... same ..., bytes hookData)
receiveMessage(bytes message, bytes attestation) returns (bool)
```

- `minFinalityThreshold`: `1000` = Fast, `2000` = Standard.
- `destinationCaller = bytes32(0)` lets anyone call `receiveMessage`.

**Conflict (minor):** the docs table names some internal and view functions differently from the source (for example `handle_receive_finalized_message` in the docs vs `handle_recv_finalized_message` in the source). Integrators never call these.

## 5. Amount precision (critical)

- Stellar USDC has **7 decimals**. CCTP message amounts always use **6-decimal** canonical units.
- **Stellar as source:** pass `amount` in 7-decimal local units (1 USDC = `10_000_000`). The contract truncates to 6 decimals.
  - Example: 0.1234567 USDC burns 0.1234560 and sends message amount `123456`. The 0.0000007 stays with the sender.
  - Amounts below 10 stroops panic with `BurnAmountTooSmall`.
- **Stellar as destination:** the 6-decimal message amount is multiplied by 10 when minted (`123456` becomes `1234560`).
- **`max_fee` on Stellar:** 7-decimal local units according to the contract source (`deposit.rs`: "Maximum fee in local decimal format") and the quickstart (`MAX_FEE = 100_000n // 0.01 USDC`).
  - **Conflict:** the JSDoc in `examples/stellar.ts` says 6 decimals. Follow the source.
  - The call reverts if canonical `max_fee >= canonical amount`.
- **EXODUS rule:** amounts are stored internally as integer 7-decimal stroops (`i128`/`bigint`), never as floats.
  - Policy caps are checked against the **canonical amount actually burned** (`amount - amount % 10`).
  - The UI shows the dust that remains.

## 6. Address encoding

- **EVM recipient from Stellar:** left-pad the 20-byte address to 32 bytes (viem `pad()`) and pass it as `BytesN<32>`.
- **Stellar recipient from EVM:** CCTP stores only the raw 32-byte contract ID and "assumes the `mintRecipient` is always a contract."
  - Encode with `StrKey.decodeContract(strkey)` → hex. Only C-addresses are valid.
- **Iris returns `null`** for every decoded address field in Stellar messages. To display them, parse the raw `message` hex.

## 7. CctpForwarder (inbound to Stellar), with Circle's exact warning

> "Always use `CctpForwarder` when routing CCTP USDC to a Stellar address. Set both `mintRecipient` and `destinationCaller` to the `CctpForwarder` contract address. If `destinationCaller` is wrong, the forwarder cannot complete the transfer. If `mintRecipient` is set to a user account or muxed address, USDC is not sent to the forwarder. In either case, funds become permanently stuck and **cannot be recovered**."

`hookData` layout:

| Bytes | Content |
|---|---|
| 0–23 | zero bytes (Circle-reserved magic) |
| 24–27 | version, big-endian uint32 = `0` |
| 28–31 | `L` = byte length of `forwardRecipient`, big-endian uint32 |
| 32 … 32+L−1 | `forwardRecipient` strkey as UTF-8 text (G…, C… or M…; a G address is 56 characters, so L = `0x38`) |
| after that | optional integrator bytes |

- G and M recipients **must already have a USDC trustline**, or the transfer fails.
- The forward recipient must not be the USDC token or the forwarder itself (`InvalidForwardRecipient`).
- Do **not** call `MessageTransmitter.receive_message` directly for G recipients. The example repo has an unused `receiveMessage` helper; EXODUS must not use it for that.
- **EXODUS guard:** the Executor builds inbound hookData with one audited function. A unit test round-trips a known G address and checks that `mintRecipient == destinationCaller == forwarder`. Any other combination is refused before signing.

## 8. Iris attestation API

- **Sandbox base URL:** `https://iris-api-sandbox.circle.com` (mainnet: `https://iris-api.circle.com`).
- **No API key.** The OpenAPI spec has `security: []`, and keyless GETs succeeded on 2026-12-18.
  - **Conflict:** a generic "API key required" banner appears on Circle docs pages. It does not apply to Iris.
- **Rate limit:** 40 req/s. Exceeding it causes a 5-minute block and HTTP 429. EXODUS polls every 5–10 s with backoff.
- **Poll:** `GET /v2/messages/{sourceDomain}?transactionHash={hash}`.
  - A 404 means the message is not indexed yet.
  - Done when `messages[0].status == "complete"`, then read `message` and `attestation`.
  - Other statuses: `pending_confirmations`. Possible `delayReason` values: `insufficient_fee`, `amount_above_max`, `insufficient_allowance_available`.
- **Fees:** `GET /v2/burn/USDC/fees/{src}/{dst}`. Live sandbox values on 2026-12-18:

| Route | Fast (1000) | Standard (2000) |
|---|---|---|
| 27 → 6 (Stellar → Base Sepolia) | 0 bps | 0 bps |
| 6 → 27 (Base Sepolia → Stellar) | 1.3 bps | 0 bps |
| 0 → 27 (Eth Sepolia → Stellar) | 1 bps | 0 bps |

Circle docs: "For USDC, CCTP charges fees on Fast Transfers only. Standard Transfers are free." EXODUS uses Standard with `maxFee = 0`. The app fetches fees live and never hard-codes them.

## 9. Finality and timing

| Source chain | Standard | Fast |
|---|---|---|
| Stellar | ~1 block, ~5 s | Marked "N/A" in the supported-chains table (**conflict:** the quickstart passes 1000) |
| Base Sepolia | ~15–19 min | ~8 s (fee > 0) |
| Ethereum Sepolia | ~15–19 min | ~20 s (fee > 0) |

Stellar does **not** support Circle's Forwarding Service or upfront fees. EXODUS must submit the destination mint transaction itself.

## 10. Step-by-step flows

### A. Stellar Testnet → Base Sepolia (EXODUS's primary proof)

1. Fund a testnet G account with Friendbot (`https://friendbot.stellar.org?addr=G…`).
2. `changeTrust` for `USDC:GBBD47IF…LFLA5`.
3. Get testnet USDC from https://faucet.circle.com (20 USDC per 2 h per address per chain; no account needed).
4. Call `approve(from, CDNG7HX…RTHP, amount, latestLedger+N)` on the USDC SAC `CBIELTK6…DAMA`.
5. Call `deposit_for_burn` with:
   - `caller` = the source address (in EXODUS, the treasury contract; see §12)
   - `amount` in 7-dec units
   - `destination_domain = 6`
   - `mint_recipient` = the EVM address padded to 32 bytes
   - `burn_token` = the SAC
   - `destination_caller` = 32 zero bytes
   - `max_fee = 0`
   - `min_finality_threshold = 2000`
6. Poll Iris `/v2/messages/27?transactionHash=<stellar tx hash>` until `complete` (~seconds).
7. On Base Sepolia, call `MessageTransmitterV2.receiveMessage(message, attestation)`. **This needs Base Sepolia ETH for gas.**
8. Verify independently: read the Base Sepolia receipt and check for the USDC `Transfer`/mint event to the recipient. Mark the transfer `COMPLETED` only after that.

### B. Base Sepolia → Stellar Testnet (second proof; treasury top-up story)

1. Get Base Sepolia USDC from the Circle faucet, plus Base Sepolia ETH for gas.
2. Make sure the Stellar recipient (G) has a USDC trustline. A C-address treasury contract does not need one; this must be checked in Phase 1.
3. `approve(TokenMessengerV2, amount)` on Base Sepolia USDC.
4. Call `depositForBurnWithHook` with:
   - `amount` in 6-dec units
   - `destinationDomain = 27`
   - `mintRecipient = destinationCaller = bytes32(CctpForwarder)`
   - `maxFee = 0`
   - `minFinalityThreshold = 2000`
   - `hookData` = forwarder layout (§7)
5. Poll Iris `/v2/messages/6?transactionHash=0x…`. This takes ~15–19 min.
6. On Stellar, call `CctpForwarder.mint_and_forward(message, attestation)`. Any funded account can do this, paying only the XLM fee.
7. Verify via a Stellar RPC `getTransaction` and a SAC transfer event to the recipient.

### Running Circle's examples against Base Sepolia (Phase 1 spike)

Set:
- `EVM_DOMAIN=6`
- `EVM_CHAIN_ID=84532`
- `EVM_TOKEN_HEX=0x036CbD…CF7e`
- `EVM_RPC_URL=<free Base Sepolia RPC>`
- `EVM_TOKEN_MESSENGER_ADDRESS` and `EVM_MESSAGE_TRANSMITTER_ADDRESS` as in §3

Then run `npm run bridge stellar2evm -- --amount 10000000`.

The examples pin `@stellar/stellar-sdk` 14.6.1 and `viem` 2.23.2 and require Node 22+. EXODUS will use SDK 17.x, so check API differences instead of copying code verbatim.

## 11. Failure handling and evidence

| State | Evidence recorded | Recovery |
|---|---|---|
| `PROPOSED` | proposal id, Guardian verdict | n/a |
| `APPROVED` | approval tx hash | Proposal expiry |
| `BURN_SUBMITTED` | Stellar tx hash | If the tx fails, nothing is burned. Mark `FAILED`; the proposal can be retried under a new nonce |
| `BURNED` | Stellar tx hash, ledger, event | Persist it; the burn must never be repeated |
| `ATTESTATION_PENDING` | Iris poll log | Backoff polling; resumable after restart from the persisted tx hash |
| `ATTESTED` | `message`, `attestation`, `eventNonce` | — |
| `MINT_SUBMITTED` | Base tx hash | If it reverts because the nonce is already used, check whether someone else relayed it |
| `COMPLETED` | Base receipt + USDC transfer log, independently re-read | — |
| `FAILED` / `STUCK` | reason | Manual runbook; never auto-reburn |

**Anti-duplication:**
- The treasury contract marks a proposal `Executed` in the same transaction as the burn, so it cannot burn twice.
- The off-chain relayer keys on `(sourceDomain, eventNonce)`.
- The CCTP MessageTransmitter also rejects a reused nonce.

## 12. Open questions for the Phase 1 spike

1. **Can a Soroban treasury contract be the `caller` of `deposit_for_burn`?** It would call `approve` on the SAC and then `deposit_for_burn` itself, with `caller = env.current_contract_address()`. This looks consistent with Soroban's auth model, where a contract invoking another contract authorises its own address, but it is **unverified**. If it fails, the fallback is that the treasury releases the approved amount to a single-purpose executor account in the same flow. This is weaker, and the README would have to say so.
2. Does a C-address recipient need anything special for Base → Stellar? Can the forwarder forward to a C-address treasury contract? Docs say G, C or M are allowed; test it.
3. A free Base Sepolia ETH faucet that works without mainnet balance or paid accounts. Candidates must be tested by the human. Fallback: Ethereum Sepolia, which has the same V2 addresses.
4. A free Base Sepolia RPC: the public `https://sepolia.base.org` (rate-limited; unverified today).
5. Exact current behaviour of the upgraded deployed Stellar contracts compared with the repo HEAD.

## 13. Sources

- https://developers.circle.com/cctp/references/stellar
- https://developers.circle.com/cctp/references/stellar-contracts
- https://developers.circle.com/cctp/quickstarts/transfer-usdc-stellar-arc
- https://developers.circle.com/cctp/references/contract-addresses
- https://developers.circle.com/cctp/concepts/supported-chains-and-domains
- https://developers.circle.com/cctp/concepts/fees
- https://developers.circle.com/cctp/concepts/finality-and-block-confirmations
- https://developers.circle.com/api-reference/cctp/all/get-messages-v2
- https://developers.circle.com/cctp/references/technical-guide
- https://developers.circle.com/release-notes/cctp-2026
- https://developers.circle.com/stablecoins/usdc-contract-addresses
- https://developers.circle.com/stablecoins/quickstart-setup-usdc-trustline-stellar
- https://github.com/circlefin/stellar-cctp (Apache-2.0; HEAD `45746f2`, 2026-06-18)
- https://faucet.circle.com
