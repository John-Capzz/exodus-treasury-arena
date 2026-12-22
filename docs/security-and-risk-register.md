# Security & Risk Register

Severity: **Critical / High / Medium / Low**. "Residual" is the risk left after the mitigation. Testnet only; there are no real funds at any point.

## Security threats

| # | Threat | Sev. | Mitigation | Residual / open |
|---|---|---|---|---|
| S1 | **Unrestricted agent spending** | Critical | The agent key can only `propose`, `execute` and `cancel`. It cannot `withdraw`, `set_policy` or `unpause`. The worst case is bounded by `daily_limit` | If the owner sets loose caps, the loss is still bounded by them |
| S2 | **Policy bypass** (frontend, server or a direct contract call) | Critical | All checks are in `orbit_treasury`. `execute` re-validates against the current policy. Fund movement happens only inside `execute`, after the checks. The UI is never trusted | Contract bugs → unit tests, property tests, owner-only admin paths, and an internal review checklist |
| S3 | **Malicious action proposals** (crafted amounts, recipients, fees) | High | Allowlisted domain and recipient, cap checks, `max_fee` ≤ policy and < amount, canonical-amount check, and USDC only | Recipient allowlist hygiene is the owner's responsibility |
| S4 | **Replay attacks** | High | Unique proposal IDs; the transition to `Executed` happens once. Approval is tied to the ID and re-checked. Soroban auth nonces protect signatures. CCTP nonces prevent message replay on the destination | — |
| S5 | **Duplicate transfers** (retry after timeout, double click, worker restart) | High | On-chain, the status flips before the burn in one atomic transaction. The relayer is idempotent on `(domain, nonce)`. Evidence is persisted before each next step. The system never re-burns automatically | Manual runbook for `STUCK` |
| S6 | **Incorrect destination addresses** | High | Recipients must be on the on-chain allowlist per domain. EVM addresses are checksum-validated and padded with one tested function. The UI shows the decoded recipient before approval | — |
| S7 | **CCTP forwarding mistakes** (inbound to Stellar) | Critical (funds unrecoverable) | One audited hookData builder; `mintRecipient == destinationCaller == CctpForwarder` asserted before signing; round-trip unit test; trustline check for G recipients. The inbound route is stretch | Testnet only |
| S8 | **Amount precision errors** (7 vs 6 decimals) | High | Integer stroops end to end (`i128`/`bigint`), no floats. *As built:* caps and the daily spend are checked on the full requested amount, including the sub-6-decimal dust that is not burned. This is the conservative direction (contract review T-10). Dust is shown. Tests cover 0.1234567 → 0.1234560 | — |
| S9 | **Oracle manipulation / stale prices** | High | Two sources (Reflector + RedStone), a deviation tolerance and freshness windows. Otherwise the market is `Unresolvable`. The snapshot is stored on-chain. Lesson: the YieldBlox exploit | Both feeds are testnet; RedStone has the latest value only, so resolution must happen soon after T |
| S10 | **Prediction market manipulation** (sybil players, sniping) | Medium | Points are virtual and non-redeemable, so there is no money incentive. Late predictions get an XP multiplier. Consensus is accuracy-weighted with smoothing. Agents never treat the majority as truth | Sybil accounts can still skew raw consensus; the UI shows the participant count |
| S11 | **Inaccurate agent reputation** | Medium | Ratio-based components, minimum sample before ranking, penalties for hard-cap rejections, published formula, recomputable from events | Gaming the scorer through many trivial safe proposals → interval limit, plus `SignalAlignment` requires non-HOLD outcomes |
| S12 | **Failed cross-chain execution** | Medium | Explicit state machine; resumable polling; `COMPLETED` only after an independent destination check; `STUCK` alerts | Iris sandbox outages are out of our control |
| S13 | **Compromised frontend or wallet session** | High | Every owner action is a wallet-signed transaction that shows the decoded contract call. The contract enforces the policy, so a malicious UI cannot exceed the caps without a fresh owner signature on `set_policy`. Policy changes emit events and are shown prominently. Use a CSP | A user who blindly signs a malicious `set_policy` is still at risk. Stretch: ML-DSA second factor for policy changes |
| S14 | **Secret leakage** (agent keys, EVM key) | High | *As built:* keys live in the Stellar CLI keystore and `~/.orbit/evm-relayer.key`, outside the repo; they are testnet-only with minimal balances. Env var names are listed in the README; no `.env` file is used. Secret scan before the repo goes public. Never log keys | Rules disqualify exposed secrets, so a pre-submit scan is mandatory |
| S15 | **Emergency response** | Medium | `pause()` is owner-only and always succeeds; `withdraw` works while paused | Owner key loss → out of scope (testnet) |
| S16 | **Storage TTL expiry** (proposals archived mid-demo) | Medium | `extend_ttl` on write; TTL thresholds documented; restore runbook | Verify the defaults in Phase 2 |
| S17 | **Contract as CCTP caller fails** ✅ resolved: proven on testnet, no fallback needed | High (feasibility) | Phase 1 spike. Fallback: LocalTransfer to a single-purpose executor account, which then burns, clearly disclosed as weaker | Decision required after the spike |
| S18 | **Dependency supply chain** | Medium | Pin exact versions, use lockfiles, official packages only, `npm audit` before submission | — |

## Project and delivery risks

| # | Risk | Sev. | Mitigation |
|---|---|---|---|
| P1 | **About 11 days to the deadline** (2026-12-29 20:00 UTC) | Critical | Strict MVP; feature freeze on 12-27; submit on 12-28 |
| P2 | Base Sepolia ETH faucet unavailable for free | High | Test early (Phase 1); fall back to Ethereum Sepolia (same V2 addresses) |
| P3 | Rust 1.88 locally; soroban-sdk 30 needs 1.91+ | Medium | Upgrade in Phase 1, with the human's approval |
| P4 | Testnet reset or RPC event retention | Medium | No 2026 resets scheduled; persist indexed events; keep a redeploy script |
| P5 | Competing entries with the same concept (Leash; organisers' Wild idea) | Medium | Lead with signal provenance and verifiable CCTP evidence |
| P6 | Name clash ("OrbitEscrow" in the same hackathon) | Low | **Resolved 2026-12-22** by renaming the project to EXODUS (not affiliated with the unrelated Exodus wallet company; npm scope `@exodus-arena/*`) |
| P7 | Windows tooling friction (stellar-cli, native Node modules) | Medium | Use the winget install; prefer pure-JS deps; WSL as a fallback |

## Unresolved questions

See `research/open-questions.md`. The questions that affect security are S17 (whether a contract can be the CCTP caller), the oracle cross-contract types, and the encoding of LocalTransfer recipients.
