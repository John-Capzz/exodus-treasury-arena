import Link from 'next/link';
import { ButtonLink } from '@/components/ui';
import { Icon, Planet, STAGES, StagePlanet } from '@/components/glyphs';
import { LiveStats, ExodusHero, StartTourButton } from '@/components/exodus-hero';

const DIFFERENT = [
  {
    title: 'Your rules live on-chain',
    body: 'Agents can only propose. The treasury contract checks your per-transaction cap, daily limit, recipients and chains, and refuses anything outside them. A UI bug can’t get around it.',
    icon: 'shield' as const,
    colors: ['#8fb79c', '#3f7a58'] as [string, string],
  },
  {
    title: 'Every move explains itself',
    body: 'Each proposal publishes its reasoning: the signals, the factors and the risks. Its sha256 is stored on-chain, so you can check in your own browser that nothing was rewritten.',
    icon: 'strategy' as const,
    colors: ['#a597b3', '#6e5d7e'] as [string, string],
  },
  {
    title: '“Done” means verified',
    body: 'A transfer is only marked Completed once EXODUS has independently confirmed the USDC mint on Base Sepolia. Until then you see exactly which step it is on.',
    icon: 'target' as const,
    colors: ['#96b0c0', '#4a6f86'] as [string, string],
  },
];

export default function Landing() {
  return (
    <div className="space-y-24 pb-6 sm:space-y-32">
      {/* Hero */}
      <section className="grid items-center gap-10 lg:grid-cols-[1fr_1.12fr] lg:gap-12">
        <div className="animate-enter">
          <p className="smallcaps mb-8 flex items-center gap-3 text-cobalt">
            <span aria-hidden className="h-px w-10 bg-current opacity-60" />
            Forecasts &amp; Treasury · Stellar testnet
          </p>
          <h1 className="text-[3.1rem] leading-[0.95] font-medium tracking-[-0.02em] text-navy sm:text-[4.4rem] lg:text-[5rem]">
            Agents propose.
            <br />
            <span className="italic text-cobalt">You approve.</span>
          </h1>
          <p aria-hidden className="script mt-1 pl-[0.4em] text-[3.4rem] leading-none text-cobalt sm:text-[4.6rem] lg:text-[5.2rem]">
            Money moves
          </p>
          <span className="sr-only">Money moves.</span>
          <p className="mt-8 max-w-xl text-lg leading-relaxed text-fg-muted">
            EXODUS turns crowd forecasts into treasury strategy. Agents suggest where your USDC should go, an on-chain Guardian enforces your rules, and anything above your limit waits for
            your signature. Then Circle CCTP moves it across chains.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <ButtonLink href="/command" variant="gold" size="lg">
              Explore the live treasury
              <Icon name="arrow" size={18} />
            </ButtonLink>
            <StartTourButton />
          </div>
          <p className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-fg-faint">
            <span className="flex items-center gap-2">
              <Icon name="lock" size={16} />
              No wallet needed to look around. Testnet only, no real money.
            </span>
            <Link href="/arena" className="link text-sm">
              Open markets in the Arena →
            </Link>
          </p>
        </div>
        <div className="animate-enter [animation-delay:120ms]">
          <ExodusHero />
        </div>
      </section>

      {/* Live numbers */}
      <section aria-labelledby="live-h">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <h2 id="live-h" className="text-[1.75rem] font-medium tracking-[-0.015em] sm:text-[2.25rem]">
            Running right now
          </h2>
          <p className="text-sm text-fg-faint">Read live from Stellar testnet and Base Sepolia.</p>
        </div>
        <LiveStats />
      </section>

      {/* How it works */}
      <section aria-labelledby="how-h">
        <div className="max-w-2xl">
          <p className="smallcaps mb-4 text-coral-ink">How EXODUS works</p>
          <h2 id="how-h" className="text-[2rem] leading-[1.05] font-medium tracking-[-0.015em] sm:text-[2.75rem]">
            One loop, six stops, from a forecast to verified money
          </h2>
          <p className="mt-4 text-lg text-fg-muted">Each stop feeds the next. You can open any of them and see the real evidence behind it.</p>
        </div>
        <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {STAGES.map((s) => (
            <li key={s.id}>
              <Link href={s.href} className="card card-interactive group flex h-full gap-4 p-6">
                <StagePlanet id={s.id} size={52} />
                <div className="min-w-0">
                  <p className="smallcaps text-fg-faint">
                    {String(s.n).padStart(2, '0')} · {s.name}
                  </p>
                  <h3 className="mt-1.5 text-[1.5rem] font-medium tracking-[-0.01em]">{s.verb}</h3>
                  <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-fg-muted">{s.line}</p>
                </div>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      {/* What makes it different */}
      <section aria-labelledby="diff-h" className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <p className="smallcaps mb-4 text-cobalt">Why it’s different</p>
          <h2 id="diff-h" className="text-[2rem] leading-[1.05] font-medium tracking-[-0.015em] sm:text-[2.75rem]">
            Autonomous strategy, without handing over the keys
          </h2>
          <p className="mt-4 text-lg text-fg-muted">
            Most agent wallets ask you to trust the agent. EXODUS asks you to trust a contract you control, and shows you the evidence for every step.
          </p>
        </div>
        <div className="space-y-4">
          {DIFFERENT.map((d) => (
            <div key={d.title} className="card flex gap-5 p-6">
              <Planet colors={d.colors} icon={d.icon} size={48} />
              <div>
                <h3 className="text-[1.375rem] font-medium tracking-[-0.01em]">{d.title}</h3>
                <p className="mt-1.5 leading-relaxed text-fg-muted">{d.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Honest status + final call */}
      <section className="panel-cobalt relative overflow-hidden px-6 py-12 sm:px-12 sm:py-16">
        <div className="relative grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <h2 className="text-[2.25rem] leading-[1.02] font-medium tracking-[-0.015em] sm:text-[3rem]">
              See the whole loop <span className="italic">running on testnet</span>
            </h2>
            <p className="mt-4 max-w-lg text-lg text-[#f4f1e8]/80">Real contracts, real oracle prices, real CCTP transfers with explorer links. Nothing on the dashboard is a mock-up.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/command" className="inline-flex h-12 items-center gap-2 rounded-[6px] bg-[#f4f1e8] px-7 font-medium text-cobalt transition-colors duration-200 hover:bg-white">
                Open the dashboard
                <Icon name="arrow" size={18} />
              </Link>
              <Link href="/arena" className="inline-flex h-12 items-center rounded-[6px] px-7 font-medium text-[#f4f1e8] ring-1 ring-[#f4f1e8]/40 transition-colors hover:bg-white/5 hover:ring-[#f4f1e8]">
                Visit the Arena
              </Link>
            </div>
          </div>
          <ul className="space-y-3 text-[0.9375rem]">
            {[
              'Stellar testnet and Base Sepolia only. No real funds.',
              'Arena points are virtual and can’t be redeemed. EXODUS is not a betting product.',
              'Agents are deterministic programs, not LLMs. Their reasoning is published and hashed on-chain.',
              'Circle CCTP is the only cross-chain rail. Other bridges are future ideas, not features.',
            ].map((t) => (
              <li key={t} className="flex gap-3 border-t border-[#f4f1e8]/15 pt-3 text-[#f4f1e8]/90 first:border-0 first:pt-0">
                <Icon name="check" size={18} className="mt-0.5 text-[#b3cfbb]" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
