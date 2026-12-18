# ORBIT design system: "Daylight Orbit"

## Why the previous UI failed
- Every element had the same weight: identical dark bordered boxes, an uppercase eyebrow on every card, and monospace numbers everywhere. The screen had no focal point.
- Nine flat navigation links, with no grouping or priority.
- The orbit was a thin wireframe with letter glyphs. Nothing on screen was memorable.
- Dashboards filled every gap with another card, so the story (forecast → strategy → guard → approve → execute → verify) was invisible.

## Direction
Light-first, bright and confident. A warm ivory canvas with white surfaces and navy ink. One signature element, **the planetary orbit**: the treasury is a cobalt planet, and each step of the loop is a coloured world.

- **Planets carry identity:** stages and agent roles.
- **Colour carries status:** green, amber and red.
- **Cobalt carries action.**

Each screen has **one** hero element, then calm content.

## Tokens (`app/globals.css`)
| Role | Token / class | Use |
|---|---|---|
| Canvas | `bg-ivory` (#fbf8f1) | page background |
| Surface | `card` (white, hairline, soft shadow, 20px radius) | content groups. Never nest cards; inside a card use `inset` (sunken ivory) or dividers |
| Ink | `text-navy` / `text-fg-muted` / `text-fg-faint` | headings / body / meta |
| Brand | `cobalt`, `cobalt-soft`, `cobalt-deep` | primary buttons, links, active nav, focus |
| Energy | `coral`, `coral-soft`, `coral-ink` | Arena, XP, the one highlight per screen |
| Agents | `lavender`, `lavender-soft`, `lavender-ink` | agent identity, strategy |
| Remote | `sky`, `sky-soft`, `sky-ink` | Base Sepolia |
| Money ok | `mint`, `mint-soft`, `text-ok` | verified, approved, healthy |
| Status | `warn` / `warn-dim` (amber), `danger` / `danger-dim` | waiting, rejected, failed |

Legacy names still work and map onto this palette: `ink-*` are surfaces, `fg-*` is text, `champagne` is cobalt, `gold` is coral, `remote` is sky.

**Do not** use dark backgrounds (`bg-ink-950`/`black`), glows, neon, glass blur on content, or random gradients. The only gradients are planets and the single `panel-cobalt` feature band.

### Type
- Display: Bricolage Grotesque (`font-display`, or any h1–h4).
  - Page titles 2.75rem, bold, tracking −0.03em.
  - Section titles 1.75–2.25rem.
  - Card titles 1.25rem.
- UI: Inter.
- Numbers: `.num` (tabular, UI face). Big figures: `.figure` (display face, bold), e.g. `figure text-[2.5rem]`.
- Hashes and addresses only: `.mono`. Never use mono for ordinary numbers.
- `eyebrow` (uppercase kicker): at most once per page section, never on every card. Prefer a plain `text-xs font-semibold text-fg-faint` line, or a coloured kicker such as `text-sm font-semibold text-coral-ink`.

### Shape, space and elevation
- Radii: control 12px, card 20px, hero panels 28–32px. Buttons and chips are pills.
- Space: page sections `space-y-12`–`space-y-16`; card padding `p-5 sm:p-7`; grid gaps 4–6.
- Shadows: `--shadow-soft` (cards), `--shadow-lift` (hover), `--shadow-pop` (menus, modals, toasts).

### Motion
- Purposeful only:
  - `animate-enter` for page or section entry (stagger with `[animation-delay:…]`);
  - `animate-pop` for menus and modals;
  - `card-interactive` (lift on hover) for clickable cards only;
  - `animate-breathe` only for something *live and waiting*.
- Everything respects `prefers-reduced-motion`. No idle looping decoration except the orbit.

## Components
- **Primitives** (`components/ui.tsx`):
  - layout: `PageHeader` (eyebrow pill with `accent`), `Card`, `Stat`;
  - chips: `Chip` (tones), `Dot`, `EvidenceBadge`;
  - actions: `Button` / `ButtonLink` (variants: `gold` = cobalt CTA, `primary` = navy, `secondary` = white, `ok`, `danger`, `ghost`, `subtle`);
  - feedback: `Callout`, `EmptyState`, `ErrorState`, `DataState`, `Meter`;
  - data: `KV`, `FormField`, `TxLink`, `Addr`;
  - interactive: `Tabs`, `Modal`, `ConfirmModal`, `CopyButton`.
- **Identity** (`components/glyphs.tsx`):
  - `Icon` (24px line set);
  - `STAGES`: the six loop stops with verb, line, icon, accent and planet colours;
  - `ROLES`: Scout, Strategist, Guardian, Executor, Auditor;
  - `Planet`, `StagePlanet`, `RolePlanet`, `AgentAvatar`, `OrbitMark`.
- **Signature**: `components/orbital-map.tsx` (`OrbitFlow`), driven only by live data.
- **Accents**: `ACCENT` in `ui.tsx` gives `soft`, `dot`, `ink` and `solid` classes per accent.

### Stage colours (use them consistently)
| Stage | Accent | Screen |
|---|---|---|
| Forecast | coral | Arena, Leaderboard |
| Strategise | lavender | Agents |
| Guard | mint | Guardian decisions |
| Approve | amber | Approvals |
| Execute | cobalt | Treasury |
| Verify | sky | Cross-chain |

## Page plan
| Route | Hero element | Then |
|---|---|---|
| `/` | Headline + live orbit | live numbers, six-stop journey, why different, honest band |
| `/command` Overview | balance + live orbit side by side | "Needs you" approvals, three pulses (Arena, Agents, Cross-chain), recent moves, system health strip |
| `/arena` | mission cards (coral) | markets with YES/NO split + strike-vs-live gauge, resolved history with oracle evidence, operator tools collapsed |
| `/arena/[id]` | the question, big, with the YES/NO split | forecast panel, oracle evidence, trail |
| `/agents` | the crew: five role planets in a pipeline | strategist profiles (reputation ring, components, last decision), decisions feed |
| `/proposals` | approval queue | history list |
| `/proposals/[id]` | decision room: what, why, amount, destination, policy, what happens next | evidence and trail |
| `/treasury` | balance + limits visual | policy, recipients, agents, owner controls |
| `/crosschain` | Stellar → Circle → Base route visual | transfer cards with lifecycle stepper |
| `/leaderboard` | podium | tables (forecasters vs agents) |
| `/activity` | timeline grouped by day, coloured icons by event type | filters |
| `/settings` | sections: wallet, treasury, tour, network | |

## Rules that never change
- Every number, status and agent action comes from the API. No decorative mock data.
- A transfer is "Completed" only when `verified`.
- Simulated things carry a `SIMULATED` badge.
- Arena points are virtual. Always say so near any forecast control.
- Keep every `data-testid`, `data-tour` and `data-node` attribute and every accessible name the smoke tests use (`apps/web/e2e/smoke.mjs`).
