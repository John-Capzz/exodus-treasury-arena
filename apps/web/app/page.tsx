import Link from 'next/link';
import { ButtonLink } from '@/components/ui';
import { Icon, Planet, STAGES, StagePlanet } from '@/components/glyphs';
import { LiveStats, OrbitHero, StartTourButton } from '@/components/orbit-hero';

const DIFFERENT = [
  {
    title: 'Your rules live on-chain',
    body: 'Agents can only propose. The treasury contract checks your per-transaction cap, daily limit, recipients and chains, and refuses anything outside them. A UI bug can’t get around it.',
    icon: 'shield' as const,
    colors: ['#6fdca4', '#22b46e'] as [string, string],
  },
  {
    title: 'Every move explains itself',
    body: 'Each proposal publishes its reasoning: the signals, the factors and the risks. Its sha256 is stored on-chain, so you can check in your own browser that nothing was rewritten.',
    icon: 'strategy' as const,
    colors: ['#b3a9ff', '#7c6cf2'] as [string, string],
  },
  {
    title: '“Done” means verified',
    body: 'A transfer is only marked Completed once ORBIT has independently confirmed the USDC mint on Base Sepolia. Until then you see exactly which step it is on.',
    icon: 'target' as const,
    colors: ['#8fd0ff', '#38a3ee'] as [string, string],
  },
];

export default function Landing() {
  return (
    <div className="space-y-24 pb-6 sm:space-y-32">
      {/* Hero */}
      <section className="grid items-center gap-10 lg:grid-cols-[1fr_1.12fr] lg:gap-12">
        <div className="animate-enter">
          <p className="mb-6 inline-flex items-center gap-2 rounded-full bg-paper px-3.5 py-1.5 text-[0.8125rem] font-semibold text-navy shadow-[var(--shadow-soft)] ring-1 ring-line">
            <span aria-hidden className="size-2 rounded-full bg-coral" />
            The treasury strategy arena on Stellar
          </p>
          <h1 className="text-[3rem] leading-[0.98] font-extrabold tracking-[-0.045em] text-navy sm:text-[4.25rem] lg:text-[5rem]">
            Agents propose.
            <br />
            <span className="relative inline-block text-cobalt">
              You approve.
              <svg aria-hidden viewBox="0 0 300 18" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-3 w-full sm:-bottom-3 sm:h-4">
                <path d="M3 13 C 70 3, 160 3, 297 9" fill="none" stroke="#ff6b3d" strokeWidth="5" strokeLinecap="round" />
              </svg>
            </span>
            <br />
            Money moves.
          </h1>
          <p className="mt-8 max-w-xl text-lg leading-relaxed text-fg-muted">
            ORBIT turns crowd forecasts into treasury strategy. Agents suggest where your USDC should go, an on-chain Guardian enforces your rules, and anything above your limit waits for
            your signature. Then Circle CCTP moves it across chains.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <ButtonLink href="/command" variant="gold" size="lg">
              Explore the live treasury
              <Icon name="arrow" size={18} />
            </ButtonLink>
            <StartTourButton />
          </div>
          <p className="mt-5 flex items-center gap-2 text-sm text-fg-faint">
            <Icon name="lock" size={16} />
            No wallet needed to look around. Testnet only, with no real money.
          </p>
        </div>
        <div className="animate-enter [animation-delay:120ms]">
          <OrbitHero />
        </div>
      </section>

      {/* Live numbers */}
      <section aria-labelledby="live-h">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <h2 id="live-h" className="text-[1.75rem] font-bold tracking-[-0.03em] sm:text-[2.25rem]">
            Running right now
          </h2>
          <p className="text-sm text-fg-faint">Read live from Stellar testnet and Base Sepolia.</p>
        </div>
        <LiveStats />
      </section>

      {/* How it works */}
      <section aria-labelledby="how-h">
        <div className="max-w-2xl">
          <p className="mb-3 text-sm font-semibold text-coral-ink">How ORBIT works</p>
          <h2 id="how-h" className="text-[2rem] leading-[1.05] font-bold tracking-[-0.03em] sm:text-[2.75rem]">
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
                  <p className="text-xs font-semibold text-fg-faint">
                    Step {s.n} · {s.name}
                  </p>
                  <h3 className="mt-1 text-[1.375rem] font-bold tracking-[-0.02em]">{s.verb}</h3>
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
          <p className="mb-3 text-sm font-semibold text-cobalt">Why it’s different</p>
          <h2 id="diff-h" className="text-[2rem] leading-[1.05] font-bold tracking-[-0.03em] sm:text-[2.75rem]">
            Autonomous strategy, without handing over the keys
          </h2>
          <p className="mt-4 text-lg text-fg-muted">
            Most agent wallets ask you to trust the agent. ORBIT asks you to trust a contract you control, and shows you the evidence for every step.
          </p>
        </div>
        <div className="space-y-4">
          {DIFFERENT.map((d) => (
            <div key={d.title} className="card flex gap-5 p-6">
              <Planet colors={d.colors} icon={d.icon} size={48} />
              <div>
                <h3 className="text-[1.25rem] font-bold tracking-[-0.02em]">{d.title}</h3>
                <p className="mt-1.5 leading-relaxed text-fg-muted">{d.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Honest status + final call */}
      <section className="panel-cobalt relative overflow-hidden px-6 py-12 sm:px-12 sm:py-16">
        <svg aria-hidden viewBox="0 0 400 400" className="pointer-events-none absolute -bottom-40 -left-28 size-[28rem] opacity-20">
          <ellipse cx="200" cy="200" rx="190" ry="70" fill="none" stroke="#fff" strokeWidth="1.5" transform="rotate(-20 200 200)" />
          <ellipse cx="200" cy="200" rx="130" ry="48" fill="none" stroke="#fff" strokeWidth="1.5" strokeDasharray="3 8" transform="rotate(-20 200 200)" />
          <circle cx="200" cy="200" r="44" fill="#fff" fillOpacity="0.5" />
          <circle cx="372" cy="138" r="12" fill="#ff6b3d" fillOpacity="1" />
        </svg>
        <div className="relative grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <h2 className="text-[2rem] leading-[1.05] font-bold tracking-[-0.03em] sm:text-[2.75rem]">See the whole loop running on testnet</h2>
            <p className="mt-4 max-w-lg text-lg text-white/80">Real contracts, real oracle prices, real CCTP transfers with explorer links. Nothing on the dashboard is a mock-up.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/command" className="inline-flex h-[3.25rem] items-center gap-2 rounded-full bg-white px-7 font-semibold text-cobalt transition-transform duration-200 hover:-translate-y-px">
                Open the dashboard
                <Icon name="arrow" size={18} />
              </Link>
              <Link href="/arena" className="inline-flex h-[3.25rem] items-center rounded-full px-7 font-semibold text-white ring-1 ring-white/40 transition-colors hover:bg-white/10 hover:ring-white">
                Visit the Arena
              </Link>
            </div>
          </div>
          <ul className="space-y-3 text-[0.9375rem]">
            {[
              'Stellar testnet and Base Sepolia only. No real funds.',
              'Arena points are virtual and can’t be redeemed. ORBIT is not a betting product.',
              'Agents are deterministic programs, not LLMs. Their reasoning is published and hashed on-chain.',
              'Circle CCTP is the only cross-chain rail. Other bridges are future ideas, not features.',
            ].map((t) => (
              <li key={t} className="flex gap-3 rounded-2xl bg-white/10 px-4 py-3 text-white/90">
                <Icon name="check" size={18} className="mt-0.5 text-[#8ff0c0]" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
