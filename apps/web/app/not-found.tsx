import { ButtonLink } from '@/components/ui';
import { Icon } from '@/components/glyphs';

function LostPlanet() {
  return (
    <svg viewBox="0 0 240 180" className="mx-auto h-44 w-auto" aria-hidden>
      <defs>
        <radialGradient id="nf-planet" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#7d8ffa" />
          <stop offset="100%" stopColor="#1c2fa8" />
        </radialGradient>
        <radialGradient id="nf-moon" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#ffa07f" />
          <stop offset="100%" stopColor="#ff6b3d" />
        </radialGradient>
      </defs>
      {/* the orbit it should be on */}
      <ellipse cx="110" cy="96" rx="92" ry="30" fill="none" stroke="#ddd4c3" strokeWidth="2" strokeDasharray="4 7" transform="rotate(-12 110 96)" />
      <circle cx="110" cy="96" r="34" fill="url(#nf-planet)" />
      <ellipse cx="98" cy="82" rx="11" ry="7" fill="#fff" opacity="0.35" />
      {/* the moon that drifted off */}
      <g className="animate-float">
        <path d="M184 52 q 14 -10 24 -26" fill="none" stroke="#ff6b3d" strokeOpacity="0.45" strokeWidth="2" strokeLinecap="round" strokeDasharray="2 6" />
        <circle cx="214" cy="22" r="11" fill="url(#nf-moon)" />
        <circle cx="210" cy="18" r="3" fill="#fff" opacity="0.5" />
      </g>
      <circle cx="30" cy="40" r="2" fill="#7c6cf2" opacity="0.6" />
      <circle cx="200" cy="150" r="2.5" fill="#38a3ee" opacity="0.6" />
      <circle cx="46" cy="150" r="1.6" fill="#131a3a" opacity="0.25" />
    </svg>
  );
}

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg animate-enter py-14 text-center sm:py-20">
      <LostPlanet />
      <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-coral-soft px-3 py-1 text-xs font-semibold text-coral-ink">
        <span aria-hidden className="size-2 rounded-full bg-coral" />
        404 · page not found
      </p>
      <h1 className="mt-4 text-[2.5rem] leading-none font-extrabold tracking-[-0.04em] sm:text-[3.25rem]">Out of orbit</h1>
      <p className="mx-auto mt-4 max-w-sm text-base text-fg-muted">This page drifted off course, or it never existed. Let’s get you back to the treasury.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <ButtonLink href="/command" variant="gold">
          Back to the overview
          <Icon name="arrow" size={16} />
        </ButtonLink>
        <ButtonLink href="/" variant="secondary">
          Home
        </ButtonLink>
      </div>
    </div>
  );
}
