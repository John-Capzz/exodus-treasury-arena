# Submission Checklist — Stellar Hacks: Full Orbit 2026

_Updated in the release audit, 2026-12-19, and on 2026-12-22 (Arena v2, keeper, agent activation, rename to EXODUS, "Paper & Forest" redesign). Ticked = done and evidenced in the repo. Unticked = still open, including everything that needs the human._

> **2026-12-22:** the repo and app URLs below are the **new** names (`exodus-treasury-arena`). They are live only after the renamed repo is published and redeployed. The local regression passed (`testing-report.md`, 2026-12-22); the hosted production site has **not** been re-verified yet.

**Deadline: 2026-12-29 20:00 UTC** (re-checked live on the DoraHacks event page on 2026-12-19; the DoraHacks countdown is the official clock). **Internal target: 2026-12-28.**
The rules page is unchanged ("Last updated December 9, 2026"). Source of every requirement: `docs/hackathon-requirements.md`.

## Requirement → evidence matrix (live-checked 2026-12-19)

| Requirement (DoraHacks detail + Official Rules) | Evidence | Status |
|---|---|---|
| Public GitHub/GitLab/Bitbucket repo with the full source | https://github.com/John-Capzz/exodus-treasury-arena (public) | Done |
| README: what it does, who it is for | `README.md` intro + "Who it is for" | Done |
| How to run: setup steps, env vars (no secrets), **one command** | README §7: `npm install && npm run demo`; env-var table (names only); verified from a clean clone | Done |
| Honest disclosure of unfinished or mocked parts | README §12, `implementation-status.md`, `open-issues.md` | Done |
| Runs on Stellar testnet or mainnet **with contract IDs or transaction hashes** | README §4 and §9, `submission-evidence.md` (22 tx hashes re-verified on 2026-12-19) | Done |
| A live link works too (optional) | https://exodus-treasury-arena.vercel.app (hosted, keyless, labelled; smoke 33/33 on the 2026-12-19 deployment) | Re-verify after the rename deploy |
| Demo video (optional) | — | Not made (optional) |
| Only work done during the submission period is scored | Git history starts 2026-12-14 or later | Done |
| No exposed secrets | Gitleaks over the history + tree; bundle scan | Done (2 documented false positives) |
| Own original work / third-party licences respected | Apache-2.0; dependencies under their own licences; Circle contract addresses are public | Done |

## Eligibility (human)
- [ ] I am 18+ and of the age of majority in my country.
- [ ] I am not in an excluded region or on a sanctions list, and holding crypto is legal where I live.
- [ ] I am not SDF staff, a judge or related to one; participation does not breach any agreement.
- [ ] I am prepared for Didit KYC, a W-8BEN/W-9 and a Stellar payout address if I win (within 14 days).

## Repository
- [x] Public GitHub repo containing the full source: https://github.com/John-Capzz/exodus-treasury-arena
- [x] Licence file: **Apache-2.0** (`LICENSE`).
- [x] Git history shows the work was done during the submission period (from 2026-12-14 16:00 UTC).
- [x] Third-party attributions: dependencies keep their own licences; Circle CCTP addresses are public protocol contracts.
- [x] No secrets: no `.env` files exist; `.gitignore` covers `.env*`, keys, `.stellar/`, `data/`; Gitleaks over the full history is clean except 2 documented false positives (public addresses).

## README
- [x] What it does, who it is for.
- [x] **How to run** section: prerequisites, env vars (names only), **one command that starts the demo** (verified from a clean clone).
- [x] Public-demo section (hosted mode, what it can and cannot do).
- [x] Judge path without the developer's wallet (`docs/user-testing-guide.md`).
- [x] Architecture diagram (`docs/architecture.md`).
- [x] Feature status (`docs/implementation-status.md`).
- [x] Honest disclosure of limitations.
- [ ] `AGENTS.md` (optional).
- [ ] Disclosure that AI assistance was used (not required; good practice): **user decision**.

## Working product on Stellar
- [x] Contracts deployed to Stellar Testnet; TTL extended to ~2027-01-18.
- [x] **Contract IDs** listed with stellar.expert links.
- [x] **Transaction hashes** for treasury creation/policy, Guardian rejection, owner approval, CCTP burn, Base mint, forecasts and oracle-guarded resolution.
- [x] Arena v2 deployed (2026-12-20) with recurring rounds; round evidence #101–#108 in `submission-evidence.md`.
- [x] Browser-signed register, forecast, deploy treasury, allow recipient, activate agent, Guardian rejection, pause, revoke: automated journeys 7/7 with fresh testnet keys (2026-12-22).
- [ ] Withdraw / owner execute / deposit from a browser wallet: contract tests + simulation only (`docs/user-testing-guide.md` journeys 7, 10, 12).
- [ ] Hosted production re-verified after the rename deploy (smoke + journeys with `EXODUS_URL=https://exodus-treasury-arena.vercel.app`).
- [ ] Keeper workflow observed running on GitHub Actions in the public repo.
- [x] All evidence is our own and re-verified on-chain on 2026-12-19.
- [x] The app runs from a clean clone by following the README alone (verified 2026-12-19).

## Media
- [x] Screenshots of each main screen (`docs/screenshots/`, regenerated 2026-12-22 in the "Paper & Forest" design).
- [ ] Demo video (**optional**).

## DoraHacks (human)
- [ ] Registered on DoraHacks (own account; only one account).
- [ ] BUIDL created: name, description, repo link (required): https://github.com/John-Capzz/exodus-treasury-arena, live link: https://exodus-treasury-arena.vercel.app, contract IDs.
- [ ] Rules page re-checked within 24 h of submitting.
- [ ] Submitted before 2026-12-29 20:00 UTC.
- [ ] After submitting: page reloaded, repo link opens, the submission appears as submitted.
- [ ] Final repo state pushed before the deadline (re-export `config/evidence-snapshot.json` first: `npx tsx scripts/export-evidence.ts`).
