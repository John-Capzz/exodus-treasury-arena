# Hackathon Requirements — Stellar Hacks: Full Orbit 2026

**Checked:** 2026-12-18. **Method:** the full text of every page below was downloaded and read. DoraHacks pages are server-rendered. DoraHacks rejects some automated clients with HTTP 405; plain HTTP fetches with a browser user-agent worked.

**Re-checked live: 2026-12-19** (release audit). The event page and Official Rules were fetched with a browser user-agent (HTTP 200). The rules still say "Last updated December 9, 2026". Timeline: Submission 2026/12/14 16:00 UTC → **Deadline 2026/12/29 20:00 UTC**. Submission requirement: a GitHub/GitLab/Bitbucket link. Judging is still Working product 30, Innovation 25, Market fit 25, Code quality 20. No changes were found.

| Source | URL | Loaded? |
|---|---|---|
| Event detail | https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail | Yes |
| Official rules ("Last updated December 9, 2026") | https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules | Yes |
| Ideas | https://dorahacks.io/hackathon/stellar-hacks-full-orbit/ideas | Yes |
| Resources | https://dorahacks.io/hackathon/stellar-hacks-full-orbit/resources | Yes |
| Rise In program page | https://www.risein.com/programs/stellar-hacks-full-orbit | Yes |

> The rules say organisers may change the rules and that changes "apply once posted". **Re-check the rules page before submitting** and again 24 h before the deadline.

## 1. Key dates (UTC)

| Milestone | Date/time | Status |
|---|---|---|
| Pre-registration | 2026-12-10 16:00 UTC | Confirmed (DoraHacks timeline, labelled UTC) |
| Submissions open | 2026-12-14 16:00 UTC | Confirmed |
| **Submission deadline** | **2026-12-29 20:00 UTC** | Confirmed (timeline + embedded timestamp 1798574400) |
| Judging / announcement | Not stated | **Unverified** |

- "The DoraHacks countdown is the official clock. Late submissions are not accepted." (Rules §2)
- "Your repository as it stood at the deadline is what gets judged." (Rules §4)
- Rise In lists only dates ("End date Dec 29, 2026") with no time. DoraHacks is authoritative.
- **Internal target:** feature freeze 2026-12-27, submit by 2026-12-28 20:00 UTC, which leaves 24 h of buffer. Submitting early earns no judging advantage. The buffer only protects against last-minute failures.

## 2. Event facts

| Item | Verified value | Source |
|---|---|---|
| Format | Online ("Virtual") | Detail, Rise In |
| Prize pool | $10,000 total, "valued in U.S. dollars and paid in XLM" at a public market rate on the payment day | Rules §6 |
| Prizes | 1st $3,000 · 2nd $2,000 · 3rd $1,250 · 4th $1,000 · 5th $750 · 6th–10th $400 each | Detail, Rules §6, Rise In |
| Prize limits | "Each project can win only one prize." Unawarded places if fewer than 10 eligible projects | Rules §6 |
| Theme | "No required theme, no required tech." | Detail |
| Stellar requirement | "Something that runs on Stellar. Testnet or mainnet, your choice." | Rules |

Note: the brief's phrase "must *meaningfully* build on Stellar" does not appear in the rules. The literal requirement is that the project *runs on Stellar*. We still treat meaningful integration as necessary to score well on Innovation and Working product.

## 3. Judging criteria (verified)

| Criterion | Points | Official question |
|---|---:|---|
| Working product | 30 | "Does it build, run and do what your README says?" |
| Innovation | 25 | "Is this new for Stellar…" |
| Market fit | 25 | "Who is it for, and would they actually use it?" |
| Code quality | 20 | "Would another developer trust it and build on it?" |

- "Ties go to the higher Working product score."
- **"Claims the judges can't confirm count as not done."** This sentence drives the whole plan. Every claimed feature needs evidence a judge can check: a contract ID, a transaction hash or a reproducible command.

## 4. Eligibility

| Question | Answer | Source |
|---|---|---|
| Solo builders allowed? | **Yes.** "You can enter on your own or as part of a team." | Rules |
| Team size limit | None stated (Rise In data: `maxTeamSize: null`) | Unverified as a rule |
| Age | 18+ and the age of majority where you live | Rules §3 |
| Excluded people | SDF employees, the Stellar Hacks team, judges, and their immediate family or household | Rules §3 |
| Excluded regions | Cuba, Iran, North Korea, Syria, Russian-controlled regions of Ukraine (incl. Crimea, DNR, LNR), and any other comprehensively US-sanctioned country or region | Rules §3 |
| Sanctions | Not on the SDN list or US, UN, EU or UK sanctions lists; not resident where holding crypto is illegal or needs a licence you lack | Rules §3 |
| When eligibility applies | "both when you enter and when a prize is paid" | Rules §3 |
| Conflicts | Participation must not break any agreement with an employer or anyone else | Rules §3 |
| Prize KYC | Identity check through **Didit** (government photo ID, live selfie, sanctions/PEP/watchlist screening, possible device and location checks) | Rules §7 |
| Tax forms | W-9 (US persons) or W-8BEN (others) | Rules §7 |
| Payout | To a Stellar address the payee controls (an exchange address needs the correct memo) | Rules §7 |
| Deadline to verify | Within 14 days of notice or the prize is forfeited | Rules §7 |

**Action for the human:** confirm you personally meet the age, residency, sanctions and employer-agreement conditions. Claude cannot verify these.

## 5. Mandatory submission items

| # | Requirement | Official wording (abridged) | Verified |
|---|---|---|---|
| 1 | Register on DoraHacks and submit a BUIDL before the deadline | Rules §4 | Yes |
| 2 | Public repository (GitHub, GitLab or Bitbucket) with the full source | "A public GitHub, GitLab or Bitbucket repository with your full source code" | Yes |
| 3 | Clear README | "what it does, who it is for, and how to run it" | Yes |
| 4 | Run instructions | "setup steps, any environment variables (no secrets) and the one command that starts your demo in a 'How to run' section of your README or an AGENTS.md file. A live link works too." | Yes |
| 5 | Runs on Stellar testnet or mainnet | "Testnet or mainnet, your choice." | Yes |
| 6 | On-chain evidence | "Include your contract IDs or a few transaction hashes so judges can verify it." | Yes |
| 7 | Honest disclosure | "If something is unfinished or mocked, say so." | Yes |
| 8 | Repository link field | DoraHacks sidebar: "GitHub/Gitlab/Bitbucket Link Required" | Yes |

## 6. Optional or unclear items

| Item | Finding |
|---|---|
| Demo video | **Optional.** "A demo video is optional." No length is given. We will still record one, because judges cannot confirm claims they cannot see. |
| Pitch deck | Not mentioned. |
| Licence | No licence required. "your public repository stays under whatever license you choose." SDF gets a non-exclusive licence to show and promote the submission (Rules §9). Recommendation: MIT or Apache-2.0, with the final choice made by the human. |
| Editing a BUIDL after submission | **Unverifiable.** Not stated. Only the repo state at the deadline is judged. |
| Live hosted link | Optional ("A live link works too"). Clone-and-run is the baseline. |

## 7. Originality, prior work and AI

- "**Only work done during the submission period is scored.**" Submissions opened 2026-12-14 16:00 UTC. EXODUS has no code yet, so every implementation commit will fall inside the period. Keep git history honest, with no backdated commits and no imported private code.
- "Your submission must be your own original work, or use third-party code, assets and services you have the right to use under their licenses." Third-party libraries and templates (such as Scaffold Stellar) are allowed under their licences. Record attributions in the README.
- **AI-generated code:** no rule found that prohibits it. The resources page recommends AI tooling (Raven MCP, Stellar skills, llms.txt). We will still say in the README that AI assistance was used. This is not required, but it is in the spirit of the honesty rule.
- Disqualification grounds:
  - Plagiarism.
  - Malware, exposed secrets or private keys.
  - Infringement.
  - Anything "built to break the law or harm users".
  - **Manipulation**, which includes "hidden or misleading content meant to influence how a submission is evaluated, fake or borrowed on-chain evidence, and using several accounts".
- Implication: never present simulated oracle data, simulated CCTP steps or placeholder hashes as real. Simulated items must carry a visible `SIMULATED` label in the UI and the README.

## 8. Ideas page: relevance to EXODUS

The ideas page ("prompts, not requirements") includes, at the **Wild** tier:

> "Cross-chain treasury agent: CCTP, LayerZero and Axelar under a human-set spending policy."

and also "A market Stellar doesn't have yet: a prediction market … with oracle guards".

EXODUS combines both. The organisers have effectively invited this idea, so **other teams may build something similar**. Innovation will be judged "against what already exists". The same page lists categories that are "Already built (a lot)", including "x402 paywalls, agent registries and marketplaces". EXODUS must not look like another agent registry.

Also from the ideas page: "**A sharp, working 'mild' project beats an unfinished moonshot.**" This supports a tightly scoped MVP. The relevant Mild and Spicy items are a price guard (median of oracles, rejecting stale or diverging prices), Deposit-from-any-chain (CCTP), Muxed contract addresses and ML-DSA quantum-safe accounts.

## 9. Versions the organisers recommend (Resources page)

> "Mainnet and testnet both run Protocol 30 'Bell'. Use Stellar CLI 30.0.1, Soroban Rust SDK 30.0.0 and JavaScript SDK 17.4.0 (Node 22.12 or later)."

Other notes from the resources page:
- Smart-account kits are not yet audited: "Keep demos on testnet or at small value."
- "Never trust a single price feed."
- USDT0 on LayerZero is mainnet-only.
- Circle CCTP works on testnet.

## 10. Compliance checklist

- [ ] Human confirms personal eligibility (age, residency, sanctions, employer).
- [ ] DoraHacks registration done (human, own account).
- [ ] Public repo created; licence chosen.
- [ ] README: what it is, who it is for, a "How to run" section with one start command, and env-var placeholders only.
- [ ] Optional `AGENTS.md` with run steps for AI-assisted judging.
- [ ] Deployed testnet contract IDs listed in the README, each with a stellar.expert link.
- [ ] Real transaction hashes listed in the README (treasury creation, policy set, proposal, approval, rejection, CCTP burn, Base mint).
- [ ] "Feature status" table in the README marking each feature Working, Partial, Simulated or Not built.
- [ ] No secrets in the repo (run a secret scan before the repo goes public).
- [ ] Third-party code attributions.
- [ ] Demo video (optional, recommended).
- [ ] Rules page re-checked for changes within 24 h of submission.
- [ ] BUIDL submitted before 2026-12-29 20:00 UTC (target: 2026-12-28).
- [ ] After submission, the submission page is reloaded and the repo link confirmed correct.

## 11. Could not be verified

- Whether a BUIDL can be edited after submission.
- Maximum team size, as a formal rule.
- Judging and winner announcement dates.
- Any explicit AI-code policy (none found, so nothing is prohibited as far as we know).
- Whether judges will actually run the app or rely on the video and live link. The rules say they "will clone and run", so plan for that.
