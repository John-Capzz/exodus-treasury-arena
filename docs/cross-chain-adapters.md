# Cross-chain Adapters

**Checked:** 2026-12-18.

## 1. Design rule

Every cross-chain protocol sits behind its own adapter with one narrow interface. **CCTP, LayerZero and Axelar are separate technologies, and no adapter claims another's capabilities.**

```ts
interface ExecutionAdapter {
  id: 'cctp-v2' | 'layerzero-v2' | 'axelar-gmp';
  supports(route: { srcChain: ChainId; dstChain: ChainId; asset: AssetId }): boolean;
  quote(req: TransferRequest): Promise<Quote>;          // fees read live, never hard-coded
  submitSource(req: ApprovedProposal): Promise<SourceEvidence>; // the policy contract performs the burn
  pollAttestation(ev: SourceEvidence): Promise<AttestationEvidence>;
  submitDestination(att: AttestationEvidence): Promise<DestinationEvidence>;
  verifyDestination(ev: DestinationEvidence): Promise<'COMPLETED' | 'PENDING' | 'FAILED'>;
}
```

- The Executor never chooses an adapter that the policy does not allow.
- Adapter IDs are mapped to on-chain policy route codes. The treasury contract stores which routes, meaning combinations of destination domain or chain, asset and protocol, are allowed.

## 2. Adapter comparison

| | **Circle CCTP v2** | **LayerZero V2** | **Axelar GMP / ITS** |
|---|---|---|---|
| What it moves | **Native USDC only**, by burning and minting | Arbitrary messages (OApp); OFT tokens (wrapped, not native USDC) | Arbitrary messages (GMP); ITS tokens |
| Stellar testnet | Domain 27; TMM `CDNG7HX…RTHP`, MT `CBJ6MTC…VVJY`, Forwarder `CA66Q2W…4VSZ` | EID `40600`; Endpoint `CALTBA5S6GRJEHAXFP45LGGLKWWAF7HTZCPNUBUJF2HWWRRLQNV35AIV` | Chain name `stellar-2026-q1-2`; Gateway `CB2JYOOZPHO43R57TC5PXV22QICKIDC5NKRF62BZG2J6JYFUIQPIAYY3`; Gas service `CCLZOCGHHC6F6JCZHEUP53LDQHRBPPCNRYXOVFZFS3O63OGRC47CKCGV`; ITS `CC7LAC4S7KAPIM26WKWFSOXWLNLSG7EXTC2EVY2H2UPKSTX3Z2A7M5YP` |
| Route to Base Sepolia | **Confirmed** (domain 6, Standard fee 0 bps) | **Unverified** for Stellar testnet → Base Sepolia | `base-sepolia` is in Axelar's testnet config; a Stellar → Base Sepolia message is **untested** |
| Fees | Standard: 0; Fast: bps fee; gas on each chain | Native XLM paid to the endpoint; per-destination gas options required (empty options → error `#1114`); amounts unverified | `pay_gas` in testnet XLM; amount from an off-chain estimate; unverified |
| Keys or accounts | None (Iris is keyless) | None found | None found |
| Maturity on Stellar | Testnet since 2026-04, mainnet since 2026-05 | Endpoint audited (Code4rena, 2026-04); testnet endpoint created ~2026-08 | Gateway v1.1.2, ITS v1.4.1; established examples |
| Testnet-reset risk | Circle-managed addresses | Addresses from the LayerZero metadata API | **Chain name and addresses change after resets.** Read them from `axelar-contract-deployments` config at runtime |
| Examples | `circlefin/stellar-cctp/examples` (both directions) | SDK packages only; no public example repo found | `axelar-amplifier-stellar`, `stellar-gmp-example` |

## 3. Decision

| Adapter | Scope | Reason |
|---|---|---|
| **CCTP v2** | **MVP** | Native USDC, verified addresses, $0 fees on Standard, official examples, and the product story needs USDC treasury movement |
| LayerZero V2 | **Future** | Adds nothing for native USDC. Would add messaging (e.g. broadcasting a resolved market to an EVM consumer), but the route to Base Sepolia is unverified and there are no public examples |
| Axelar GMP | **Future (preferred second adapter)** | Better examples. A sensible future use is a **cross-chain policy instruction** (e.g. "pause" mirrored to an EVM vault). It is not needed for the MVP and carries testnet-reset churn |

**We will not add an adapter just to show more logos.** The UI will list LayerZero and Axelar as "Planned adapters (not integrated)" in the roadmap, not as working features.

## 4. Mapping CCTP to the EXODUS flow

1. The Guardian (on-chain) validates that `destination_domain ∈ policy.allowed_domains`, that the recipient is in the allowlist for that domain, that the asset is USDC, and that the amount and daily caps hold.
2. The treasury contract approves TokenMessengerMinter and calls `deposit_for_burn` in the **same transaction** that marks the proposal `Executed`. Whether this works is a Phase 1 spike item.
3. The off-chain relayer polls Iris and submits `receiveMessage` on Base Sepolia.
4. The Auditor independently re-reads the destination receipt before marking the transfer `COMPLETED`.

Details: `cctp-integration-research.md`.
