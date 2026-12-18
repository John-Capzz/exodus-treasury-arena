import { ButtonLink } from '@/components/ui';
import { ConnectCta } from '@/components/connect-cta';
import { OrbitHero } from '@/components/orbit-hero';

const LOOP = [
  { k: 'People predict', d: 'Players forecast objective, oracle-resolved YES/NO questions with virtual, non-redeemable points.' },
  { k: 'Agents strategise', d: 'Deterministic agents read consensus, confidence and live oracle prices and propose treasury actions.' },
  { k: 'Humans govern', d: 'The treasury owner sets the policy: per-tx cap, daily limit, approval threshold, chains, recipients, pause.' },
  { k: 'Contracts enforce', d: 'The Soroban treasury is the Guardian of record. Every rejection is written on-chain with its reason.' },
  { k: 'Blockchains execute', d: 'Approved USDC moves Stellar → Base Sepolia through Circle CCTP: burn, attestation, mint, verified.' },
];

const STEPS = [
  ['01', 'Forecast', 'Join a mission, register once for 1,000 virtual points and predict YES or NO on markets like “Will ETH be above $X at T?”'],
  ['02', 'Signal', 'The signal engine measures points-weighted consensus, agreement strength, disagreement and two independent oracle prices.'],
  ['03', 'Propose', 'An agent runs Scout → Strategist → Guardian pre-check and submits a proposal linked to the mission and market that motivated it.'],
  ['04', 'Guard', 'The contract checks the owner’s policy. Small, compliant actions auto-approve; larger ones wait for the human; violations are rejected on-chain.'],
  ['05', 'Execute', 'The Executor calls the contract, which re-checks policy, then burns USDC via CCTP. Circle attests; the relayer mints on Base Sepolia.'],
  ['06', 'Audit', 'The Auditor verifies the destination mint independently. Only then is a transfer “Completed”, and reputation and XP update.'],
];

const FEATURES = [
  ['Traceable reasons', 'Every treasury action carries a mission, a market, a signal set and a sha256 reason hash stored on-chain.'],
  ['On-chain Guardian', 'Policy lives in the contract, not the UI. Agents can only propose; they can never bypass the owner’s limits.'],
  ['Explicit CCTP lifecycle', 'Created → Burned → Attestation pending → Attested → Minting → Completed, with Failed and Awaiting gas shown honestly.'],
  ['Dual-oracle resolution', 'Markets resolve only when Reflector Pulse and RedStone are both fresh and agree within tolerance. Otherwise: Disputed or Unresolved.'],
  ['Reputation from evidence', 'Agent reputation is computed from compliance, verified executions and signal alignment — never from volume.'],
  ['Evidence levels everywhere', 'Each event is labelled on-chain, off-chain computed, or SIMULATED, with explorer links you can check yourself.'],
];

export default function Landing() {
  return (
    <div className="space-y-20 pb-10">
      <section className="grid items-center gap-10 pt-2 lg:grid-cols-[1fr_1.15fr] lg:pt-8">
        <div className="animate-enter">
          <p className="eyebrow mb-4">The Treasury Strategy Arena · Stellar testnet · Circle CCTP</p>
          <h1 className="text-[2.5rem] leading-[1.04] font-semibold tracking-[-0.03em] text-fg sm:text-[3.5rem] lg:text-[4rem]">
            Predict the move.
            <br />
            <span className="text-champagne">Govern the money.</span>
          </h1>
          <p className="mt-5 max-w-xl text-base text-fg-muted sm:text-lg">
            ORBIT is a cross-chain treasury command centre. Forecasts become signals, agents turn signals into proposals, and an on-chain Guardian
            enforces the human owner’s policy before any USDC moves. Not an agent wallet: every action has a reason, a policy decision and evidence you
            can verify.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/arena" variant="gold" size="lg">
              Enter the Arena
            </ButtonLink>
            <ButtonLink href="/command" variant="secondary" size="lg">
              Open Command Centre
            </ButtonLink>
            <ConnectCta />
          </div>
          <p className="mt-4 text-xs text-fg-faint">Explore everything read-only without a wallet. Connect only to sign testnet transactions.</p>
        </div>
        <div className="animate-enter [animation-delay:120ms]">
          <OrbitHero />
        </div>
      </section>

      <section aria-labelledby="loop">
        <h2 id="loop" className="eyebrow mb-4">
          The loop
        </h2>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {LOOP.map((l, i) => (
            <li key={l.k} className="card card-interactive relative p-5">
              <span className="num text-xs text-champagne">0{i + 1}</span>
              <p className="mt-2 font-display text-base font-semibold text-fg">{l.k}</p>
              <p className="mt-2 text-sm text-fg-muted">{l.d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="how" className="grid gap-8 lg:grid-cols-[18rem_1fr]">
        <div>
          <h2 id="how" className="text-2xl font-semibold">
            How it works
          </h2>
          <p className="mt-2 text-sm text-fg-muted">One connected pipeline from a forecast to a verified cross-chain transfer. Each step feeds the next.</p>
        </div>
        <ol className="relative max-w-3xl space-y-0 border-l border-line pl-6">
          {STEPS.map(([n, t, d]) => (
            <li key={n} className="relative pb-6 last:pb-0">
              <span aria-hidden className="absolute top-1.5 -left-[29px] size-2.5 rounded-full border border-champagne bg-ink-900" />
              <p className="text-sm">
                <span className="num mr-2 text-fg-faint">{n}</span>
                <span className="font-semibold text-fg">{t}</span>
              </p>
              <p className="mt-1 max-w-2xl text-sm text-fg-muted">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="features">
        <h2 id="features" className="mb-4 text-2xl font-semibold">
          Key features
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(([t, d]) => (
            <div key={t} className="card card-interactive p-6">
              <p className="font-display font-semibold text-fg">{t}</p>
              <p className="mt-2 text-sm text-fg-muted">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="status" className="card border-warn/25 p-6">
        <h2 id="status" className="text-base font-semibold text-warn">
          Honest status
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-fg-muted">
          <li>Runs on Stellar testnet and Base Sepolia only. No real funds; arena points are virtual and cannot be redeemed.</li>
          <li>Circle CCTP is the only cross-chain rail integrated. LayerZero and Axelar are possible future adapters — planned, not integrated.</li>
          <li>Agents are deterministic programs, not LLMs. Their reasoning is published and its hash is stored on-chain.</li>
          <li>Anything not backed by a real transaction is labelled SIMULATED. A transfer is only “Completed” once the Base mint is independently verified.</li>
        </ul>
      </section>
    </div>
  );
}
