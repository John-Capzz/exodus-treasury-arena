# Testing EXODUS yourself: a guide for judges and testers

You don't need to be a developer, and you don't need anything from the EXODUS team. Everything happens on **Stellar Testnet** and, optionally, **Base Sepolia**. Test tokens are free and worth nothing. **Never use a wallet that holds real funds.**

You can test in two places:

- **The public demo** (link in the README). It has no keys: every action is signed by your own wallet.
- **Your own copy:** `npm install && npm run demo`, then open http://localhost:3100 (see the README's "Run it locally" section).

## Quick path (about 10 minutes)

1. Open **Arena** and pick a market marked **Live** (Arena v2 rounds, ids from 101). It shows the question, the close time and the opening reference price the contract read from Reflector.
2. Press **Connect wallet** and choose a testnet wallet (Freighter or another Stellar Wallets Kit wallet, switched to **Testnet**). Fund it with the Friendbot link if asked.
3. Press **Register (1,000 pts)** and sign, then choose YES or NO, set points and press **Sign forecast**. Your points drop by the stake and the forecast appears on the market.
4. Go to **Treasury → Run your own treasury → Create a new treasury**, keep the suggested policy and sign. You are now its owner.
5. Under **Recipient allowlist**, allow an address (e.g. a Base Sepolia `0x…`), then use **Activate an agent**: the browser creates and funds a testnet agent key, you sign `set_agent`, and the agent proposes. The on-chain Guardian rules on it, and you approve or reject. **Revoke** removes the agent.

If no market is Live, press **Open next round** (any wallet can do it; a keeper also does it every ~10 min). The 12 journeys below cover everything in more detail.

## Why you will deploy your own treasury

The ready-made "EXODUS Demo Treasury" belongs to a key that only exists on the developer's computer, and the contract has no "transfer ownership" function by design. On that treasury you can **look at everything**, but the owner buttons stay disabled, which is the correct behaviour.

To press every button yourself, you create **your own treasury** (one signature). You become its owner, and the same contract code then checks *your* rules.

## What you need (5 minutes, free)

1. **A Stellar wallet browser extension**, for example Freighter (freighter.app).
   - Create a **new** wallet and switch it to **Testnet** (Freighter: Settings → Network → Testnet).
2. **Free test XLM.** When you connect, EXODUS shows a Friendbot link if your account is not funded. Click it, then **check again**.
3. **Optional, to move money: free test USDC.**
   - In your wallet, add the testnet USDC asset (a "trustline"; issuer `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`).
   - Then request test USDC at https://faucet.circle.com (choose Stellar Testnet).
4. **Optional, for the cross-chain part:** a Base Sepolia address (any EVM wallet, e.g. MetaMask). You don't need Base ETH to *receive*.

## The 12 journeys

Each step says what to press and what you should see. Every signature opens your wallet: read it, then approve it. A green "Confirmed" line with a transaction link means it landed on-chain; click the link to see it on stellar.expert.

### 1. Look around (no wallet)
- Open the site. A short **guided tour** starts (Welcome → Arena → Agents → Treasury → Approvals → Cross-chain). Use **Next/Back**, or **Skip**. You can restart it later from **Settings**.
- **Overview** shows the demo treasury balance, the live "loop" diagram and system health. On the public demo, a blue banner explains that the site holds no keys.

### 2. Check the real evidence (no wallet)
- **Cross-chain** lists two completed Stellar → Base Sepolia USDC transfers. Each shows the Stellar burn and the Base mint links, and is marked **verified**.
- **Approvals → proposal #2**, section "Why": press **Verify in your browser**. Your browser recomputes the hash of the agent's reasoning and compares it to the hash stored on-chain.
- **Proposals #4 and #6** show **Expired (historical)**: they passed their deadline unapproved, so no money can move for them.

### 3. Connect your wallet
- Press **Connect wallet** (top right) and pick your wallet. The header shows your address and **Testnet**.
- If you see "Wrong network", switch the wallet to Testnet.

### 4. Join the Arena and forecast
- **Arena** → press **Register (1,000 pts)** and sign. These are virtual points with no value.
- Open a **Live** market, choose **YES** or **NO**, set your points and press **Sign forecast**. Your forecast appears on the market page.

### 5. Deploy your own treasury
- **Treasury** → scroll to **Run your own treasury** → **Create a new treasury**.
- Give it a name and keep the suggested policy: a cap per move, a daily limit, and an "approve above" threshold.
- Press **Deploy treasury** and sign. Your new treasury is selected automatically, and you are its **owner**.

### 6. Set your rules
- On your treasury's page, change a value under **Policy** (e.g. the per-move cap) and press **Sign policy update**.
- Under **Recipient allowlist**, add where money may go:
  - your own Stellar address (G…), for a local payment;
  - and/or a Base Sepolia address (0x…), for a cross-chain transfer.
- Press **Allow** and sign each.

### 7. Fund it (needs test USDC)
- **Move funds → Deposit USDC**: enter e.g. `3`, then **Sign deposit**. The balance updates after a few seconds.

### 8. Activate an agent, or make yourself one, and propose
- **Activate an agent** (easiest): the browser generates a testnet agent key (kept in this browser's `localStorage`), funds it with Friendbot, and asks you to sign `set_agent`. The agent builds a deterministic plan (Scout → Strategist → Guardian dry-run) and its key signs `propose`. The key can only propose; **Revoke** removes it.
- Or **Authorised agents** → click **Use my wallet…** → **Authorise** and sign. In real use, this is where an AI agent's address goes. Here, you play the agent.
- **Propose as an agent**: pick an allowed recipient, enter an amount and a short reason, then press **Sign proposal**.
  - The reason's fingerprint (sha256) is stored on-chain.
  - The **Guardian** inside the contract judges your proposal immediately, exactly as it judges EXODUS's agents.
- Try both:
  - **Small, inside your rules** (e.g. `1`, below "approve above") → *Approved* automatically.
  - **Above your approval threshold** → *Awaiting approval*.

### 9. See the Guardian say no
- Propose an amount **above your per-move cap**. The proposal is recorded on-chain as **Rejected** with the reason ("exceeds the per-transaction cap"). No money moves.

### 10. Approve, reject and execute as owner
- **Approvals** → open your waiting proposal. The decision room shows what, why, which rules were checked, and what happens next.
- Press **Approve** (or **Reject**) and sign.
- On an **Approved** proposal, press **Execute** and sign. The contract re-checks every rule at that moment, then moves the USDC:
  - to a Stellar recipient: the payment is immediate;
  - to Base Sepolia: the treasury contract burns USDC through Circle CCTP. The transfer appears in **Cross-chain** and waits for Circle's attestation.

  On the public demo, nobody submits the final Base mint. Anyone can complete it with Circle's `receiveMessage`, and the operator's local relayer does it when it is running. EXODUS only shows **Completed** after the mint is verified on Base.

### 11. Emergency pause
- On your treasury, press **Emergency pause** → **Sign pause**. Every new proposal and execution is now refused by the contract. Try proposing again: it is *Rejected (paused)*.
- **Withdraw** still works for you as the owner, even while paused.
- Press **Unpause treasury** and sign.

### 12. Take your money back
- **Withdraw**: leave the destination empty (it defaults to your wallet), enter an amount and press **Sign withdrawal**.

## What you cannot do on the public demo (and why)

| Action | Why not | Where it works |
|---|---|---|
| Run Vega or Rigel (the EXODUS agents) | They sign with their own testnet keys, which the public site does not hold | Local copy (`npm run demo`) |
| Create a one-off market on the original arena | Needs the arena admin key | Local copy. Arena v2 rounds need no key: anyone can press **Open next round** |
| Automatic execution and the Base mint | Need the agent and relayer keys | Local copy |
| Approve anything on the *demo* treasury | Its owner key is on the developer's computer | Use your own treasury |

These are labelled in the app. The server refuses them (HTTP 403) on the public demo.

## If something looks wrong

- **"Account not funded"**: use the Friendbot link, then press **check again**.
- **A deposit fails**: you probably have no testnet USDC yet, or no USDC trustline.
- **A proposal shows Rejected** with a reason: that is the Guardian working. The reason says which rule stopped it.
- **A round shows Voided or Disputed**: voided rounds refund your points. A round that is not resolved within ~24 h of its close can no longer be resolved (Reflector keeps ~24 h of history), and the two-oracle ETH Daily round can end Disputed when the RedStone testnet feed is stale.
- **Nothing updates**: wait 30 seconds (the public demo refreshes from the chain at most every 30 s), then reload.
