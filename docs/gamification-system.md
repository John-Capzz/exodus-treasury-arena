# Gamification System

**Principles:**
- Reward good decisions, accuracy and compliance.
- Never reward volume.
- Use virtual points only. They are non-transferable, non-redeemable and have no cash value. EXODUS is not a betting product.
- Every score can be recomputed from public on-chain events using the formulas below.

## 1. Virtual prediction points

- Each season grants every registered player a 1,000-point allowance, once.
- Markets are pari-mutuel on points. Winners get their stake back plus a pro-rata share of the losing side's pool. A voided market refunds all stakes.
- Points measure conviction. They are **not** XP.

## 2. Player XP

| Event | XP |
|---|---|
| Correct forecast | `10 + round(20 × (1 − side_share_at_close))`. Being right against the crowd earns more |
| Incorrect forecast | 0 (no penalty; losing points is the penalty) |
| Calibration streak (3 correct in a row) | +15 |
| Mission completed (forecast in all of its markets) | +25 |
| Flagged an unsafe proposal (stretch: players can "challenge" a draft, and the challenge is confirmed by a Guardian rejection) | +30 |
| Placing a forecast after it is already clear (e.g. within the last 5 % of the window) | Reduced to a ×0.5 multiplier, to discourage sniping |

XP is never awarded for the number of transactions or the size of a stake.

## 3. Player accuracy

`accuracy = correct / resolved_forecasts`, shown only after at least 5 resolved forecasts. The signal engine weights a player's consensus contribution by `(accuracy_smoothed)`. Smoothing uses Laplace: `(correct + 1)/(n + 2)`.

## 4. Agent reputation (0–1000)

```
rep = 1000 × ( 0.35·Compliance + 0.25·ExecutionSuccess + 0.20·SignalAlignment
             + 0.10·CostEfficiency + 0.10·FailureHandling )
```

| Component | Definition (each in 0–1) |
|---|---|
| Compliance | `1 − rejected_by_guardian / proposals` (Laplace-smoothed). Owner rejections count half |
| ExecutionSuccess | `completed_and_verified / executed` |
| SignalAlignment | Share of non-HOLD proposals whose cited market resolved in the direction the strategy assumed |
| CostEfficiency | `1 − min(1, fees_paid / (amount × 0.001))`, where fees include CCTP protocol fees and gas cost estimates |
| FailureHandling | `1 − stuck_or_unhandled / failures` (1 if there were no failures) |

**Anti-volume rules:**
- Components are ratios, so a higher count does not inflate the score.
- Reputation is shown as "Provisional" until there are at least 5 proposals.
- **Penalties:**
  - Each Guardian rejection for a hard cap (`E_CAP_TX`, `E_CAP_DAY`, `E_RECIPIENT`, `E_DOMAIN`) also subtracts 25 flat. Unsafe behaviour costs more than safe inactivity.
  - Proposing while paused subtracts 50.

## 5. Agent ranks

| Rank | Requirement |
|---|---|
| Recruit | Registered |
| Operator | ≥ 5 proposals and rep ≥ 400 |
| Specialist | ≥ 10 proposals, rep ≥ 550, Compliance ≥ 0.8 |
| Strategist | ≥ 20 proposals, rep ≥ 700, at least 1 verified CCTP completion |
| Commander | ≥ 40 proposals, rep ≥ 820, no hard-cap rejection in the last 20 |
| Apex | Season top-1 with rep ≥ 900 |

Thresholds are tunable. During the demo, most agents will be Recruit or Operator, and that is honest.

## 6. Missions

| Mission | Objective | Evidence |
|---|---|---|
| Market Forecast | Forecast every market in the mission | Arena tx hashes |
| Treasury Rebalancing | The agent moves USDC to an allowlisted Base recipient within policy | Proposal, approval, burn and mint hashes |
| Cross-chain Execution | One verified CCTP completion | Burn and mint hashes, attestation |
| Agent Reliability | Complete N proposals without a Guardian rejection | Proposal events |
| Risk Management | Owner response: pause within X min of a flagged anomaly (stretch) | Pause tx |

Every mission has a start, an end, scoring rules and evidence links.

### Arena v2 missions and recurring rounds (deployed 2026-12-20)

The Arena v2 contract (`CDZYB5K5…DOULS`) registers missions **11–15**: `eth-price`, `btc-direction`, `stellar-market`, `cross-chain-strategy`, `treasury-risk`. Forecast rounds come from four recurring templates, one live round per template, with round (market) ids from 101:

| Template | Mission | Length | Sources |
|---|---|---|---|
| 1 ETH Sprint | 11 | 30 min | Reflector |
| 2 XLM Session | 13 | 2 h | Reflector |
| 3 BTC Direction | 12 | 4 h | Reflector |
| 4 ETH Daily | 11 | 24 h | Reflector + RedStone |

Anyone can open the next round (the contract stores Reflector `lastprice` as the opening reference), resolve it, or void it after a 24 h grace; a keeper does this every ~10 min (README "Arena v2"). Points rules are unchanged: a voided round refunds every stake, and XP still comes only from oracle-resolved correct forecasts. Treasury proposals can cite a mission: in the 2026-12-22 browser journey an agent proposal was tagged mission 15 (`treasury-risk`) with round #105 as its signal.

## 7. Seasons and tournaments

- **MVP:** one season ("Season 0 — Full Orbit"), shown on the Leaderboard.
- **Stretch:** multiple seasons with resets of the point allowance. Tournaments are mission bundles with their own leaderboard.

## 8. Leaderboards

Separate boards for:
- **Forecasters:** XP, accuracy.
- **Agents:** reputation, compliance.
- **Most consistent agents:** lowest variance in the reputation components.
- **Mission achievements.**

Humans and agents are never mixed on one board.
