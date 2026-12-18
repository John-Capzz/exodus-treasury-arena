# Submission Checklist — Stellar Hacks: Full Orbit 2026

_Status updated 2026-12-18. Ticked = done and evidenced in the repo. Unticked = still open, including everything that needs the human._

**Deadline: 2026-12-29 20:00 UTC** (DoraHacks countdown is the official clock). **Internal target: 2026-12-28.**
Source of every requirement: `docs/hackathon-requirements.md`.

## Eligibility (human)
- [ ] I am 18+ and of the age of majority in my country.
- [ ] I am not in an excluded region or on a sanctions list, and holding crypto is legal where I live.
- [ ] I am not SDF staff, a judge or related to one; participation does not breach any agreement.
- [ ] I am prepared for Didit KYC, a W-8BEN/W-9 and a Stellar payout address if I win (within 14 days).

## Repository
- [ ] Public GitHub, GitLab or Bitbucket repo containing the full source.
- [ ] Licence file chosen by the human (MIT or Apache-2.0 suggested; not required).
- [x] Git history shows the work was done during the submission period (from 2026-12-14 16:00 UTC).
- [ ] Third-party code attributions (e.g. Circle stellar-cctp examples are Apache-2.0).
- [ ] No secrets: `.env` gitignored, `.env.example` has placeholders only, secret scan of the full history is clean.

## README
- [x] What it does, who it is for.
- [x] **How to run** section: prerequisites, env vars (names only), **one command that starts the demo**.
- [ ] `AGENTS.md` with the same run steps (optional but recommended).
- [x] Architecture diagram.
- [x] **Feature status table:** each feature marked Working, Partial, Simulated or Not built.
- [x] Honest disclosure of mocked or simulated parts and known limitations.
- [ ] Disclosure that AI assistance was used (not required; good practice).

## Working product on Stellar
- [x] Contracts deployed to Stellar Testnet.
- [x] **Contract IDs** listed with stellar.expert links (orbit_treasury, orbit_arena).
- [ ] **Transaction hashes** listed for:
  - [x] Treasury creation / policy set
  - [x] Guardian rejection (as built: Rigel 11 USDC > 10 USDC cap → `Rejected / CapPerTx`)
  - [x] Approval-required proposal + owner approval (as built: proposal #2, 6 USDC, owner approval tx `3ba62fa5…`)
  - [x] CCTP burn on Stellar
  - [x] Destination mint on Base Sepolia (+ explorer link)
  - [x] Market prediction + oracle-guarded resolution
  - [ ] Pause / withdraw (contract tests only; no live tx yet: part of the manual wallet script in `testing-report.md`)
- [x] All evidence is our own. No borrowed or fake hashes (that is grounds for disqualification).
- [ ] The app runs from a clean clone by following the README alone (not yet tested from a fresh clone).

## Media
- [x] Screenshots of each main screen (in `docs/screenshots/`).
- [ ] Demo video (**optional** per rules; recommended), showing the central scenario end to end with explorer links.

## DoraHacks
- [ ] Registered on DoraHacks (human's own account; only one account).
- [ ] BUIDL created: name, description, repo link (required field), demo video link, contract IDs.
- [ ] Rules page re-checked within 24 h of submitting (rules can change "once posted").
- [ ] Submitted before 2026-12-29 20:00 UTC.
- [ ] After submitting: page reloaded, repo link opens, the submission appears as submitted.
- [ ] Final repo state is pushed before the deadline (the repo "as it stood at the deadline" is what gets judged).
