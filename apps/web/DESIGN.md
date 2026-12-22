# EXODUS design system: "Paper & Forest"

## Direction
Restrained and editorial, after the brand reference: one deep forest-green ink on warm off-white paper,
a high-contrast Didone for display, a fine script used as a single accent, and a quiet sans for
everything that has to be read. Restraint is the point: there is no gloss, glow, neon, glass,
decorative gradient or bouncy motion.

- **Green carries the brand and the action.** Primary buttons, links, active navigation, focus and the treasury.
- **Brass is the one accent.** The Arena and points; use it at most once per screen.
- **Status colours are muted.** Sage/green means verified, ochre means waiting, oxblood means rejected, failed or paused.
- **Identity colours are desaturated.** Plum-grey for agents, slate for the remote chain.

Each screen has **one** focal element, then calm content separated by hairlines and whitespace.

The logo mark (`ExodusMark`, `app/icon.svg`, `app/favicon.ico`, `public/orbit-logo.svg`) is
intentionally unchanged from the original brand.

## Tokens (`app/globals.css`)
Token names are kept from the previous system so components did not need rewriting. Their values changed:

| Role | Token / class | Value | Use |
|---|---|---|---|
| Paper | `bg-ivory` | #f4f1e8 with a faint SVG grain | page background |
| Surface | `card` (`--color-paper`) | #fbf9f3, 1px hairline, 10px radius | content groups. Never nest cards; use `inset` or dividers |
| Ink | `text-navy` / `text-fg-muted` / `text-fg-faint` | #17322a / #46564e / #6b756d | headings / body / meta |
| Forest | `cobalt`, `cobalt-deep`, `cobalt-soft` | #1f4d3d / #143529 / #e2e9e1 | brand, actions, links, focus |
| Brass | `coral`, `coral-ink`, `coral-soft` | #a7742f / #7d5418 / #f1e7d3 | Arena, points |
| Plum-grey | `lavender-*` | #6e5d7e | agents |
| Slate | `sky-*` | #4a6f86 | Base Sepolia |
| Sage | `mint`, `text-ok` | #3f7a58 / #2c6a46 | verified, approved, healthy |
| Status | `warn` / `danger` | #8c6216 / #a23b2c | waiting / rejected, failed |

`panel-cobalt` is a solid forest panel with the same paper grain. It is used for one closing band per page at most.

### Type
- **Display: Bodoni Moda** (`font-display`, h1–h4), weight 500, with near-zero tracking.
  - Page titles 2.25–3.25rem.
  - Italic for one emphasised phrase.
  - Big numbers use `.figure`: Didone, lining tabular figures.
- **Accent: Pinyon Script** (`.script`), one word or short phrase per screen, as on the landing hero ("Money moves"). Never use it for body copy, labels or numbers, and always give it a text alternative.
- **UI: Jost.** Body 15px, line-height 1.6.
- **Kickers and table heads: `.smallcaps`** (11px, tracked 0.16em, uppercase), often with a short hairline before it.
- **Wordmark:** `.wordmark`, Didone capitals tracked 0.16em, in forest green.
- **Machine strings:** hashes and addresses use `.mono` (JetBrains Mono) only.

## Shape, space and elevation
- Radii: control 6px, card 10px, panels 14px. Only status chips are pills. Buttons are near-rectangular.
- Space: page sections `space-y-12`–`space-y-16`; card padding `p-5 sm:p-7`; grid gaps 4–6.
- Elevation: a hairline plus the faintest shadow. `--shadow-lift` on hover, `--shadow-pop` for menus, modals and toasts.

### Motion
- Purposeful only:
  - `animate-enter` for page or section entry (stagger with `[animation-delay:…]`);
  - `animate-pop` for menus and modals;
  - `card-interactive` (lift on hover) for clickable cards only;
  - `animate-breathe` only for something *live and waiting*.
- Everything respects `prefers-reduced-motion`. No idle looping decoration except the flow map.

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
  - `Planet` (a matte seal: flat fill plus a fine inner rule), `StagePlanet`, `RolePlanet`, `AgentAvatar`, `ExodusMark`.
- **Signature**: `components/flow-map.tsx` (`ExodusFlow`), driven only by live data.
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
| `/` | Headline + live flow map | live numbers, six-stop journey, why different, honest band |
| `/command` Overview | balance + live flow map side by side | "Needs you" approvals, three pulses (Arena, Agents, Cross-chain), recent moves, system health strip |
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
