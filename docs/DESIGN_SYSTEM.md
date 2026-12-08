# Design system

All tokens live in one place, [`src/app/globals.css`](../src/app/globals.css), as CSS custom properties consumed by Tailwind v4. Components never hard-code colours; they use these tokens, so light and dark mode come from one set of names.

## Colour

| Token | Light | Dark | Used for |
|---|---|---|---|
| `--background` | `#FFFDF5` | `#111110` | Page canvas |
| `--foreground` | `#0B0B0B` | `#EEEEEE` | Main text |
| `--card` | `#FFFFFF` | `#1E1E1D` | Cards, sheets, dialogs |
| `--primary` | `#C6F432` | `#C6F432` | Main actions (Add expense, Save), active tab |
| `--primary-text` | `#4D7C0F` | `#C6F432` | Lime-family text on light backgrounds (4.9:1) |
| `--accent` | `#FF5C39` | `#FF7A5C` | Pay via UPI, "new" badges |
| `--muted-foreground` | `#6B6A66` | `#A0A09F` | Captions, dates, helper text |
| `--positive` | `#047857` | `#34D399` | Money coming back to you, success |
| `--negative` | `#B91C1C` | `#FB7185` | Money you owe, errors (6.5:1 on white) |
| `--warning` | `#92400E` | `#FBBF24` | Late joiner, possible duplicate, offline |
| `--ink` | `#0B0B0B` | `#EEEEEE` | 2px borders and hard shadows |
| `--ring` | `#0B0B0B` | `#C6F432` | Focus ring |

Data colours: one token per expense category (`--cat-stay`, `--cat-food`, `--cat-transport`, `--cat-activities`, `--cat-shopping`, `--cat-other`) and per travel mode (`--mode-car` … `--mode-metro`), used in charts, map legs and chips. Money is never shown by colour alone: balances also carry the words "owes" / "is owed" and a sign.

Contrast: text tokens meet WCAG AA on their backgrounds; the axe scans in [`tests/e2e/a11y.spec.ts`](../tests/e2e/a11y.spec.ts) check every screen in light and dark, desktop and phone (0 violations).

## Type

- **Body:** Inter (400–700), `--font-sans`.
- **Headings:** Poppins (600–800), `--font-heading`; page titles are uppercase with tight tracking.
- Both load through `next/font` with `display: swap`, self-hosted at build time (no runtime request to Google Fonts).
- Amounts use tabular numbers so columns of money line up.

## Shape and depth

- `--radius: 0.625rem` (10px) for cards, buttons and inputs.
- A "soft brutalist" look: 2px `--ink` borders with hard offset shadows instead of blur: `--shadow-card` (4px 4px), `--shadow-btn` (3px 3px), `--shadow-sheet` (bottom sheets).

## Motion

- Short transitions only (button press, sheet slide, skeleton shimmer); nothing loops while you read.
- `prefers-reduced-motion: reduce` turns animations and transitions off globally, disables the press effect and the shimmer, and stops smooth scrolling.

## Components

- Primitives in [`src/components/ui/`](../src/components/ui) come from shadcn on Base UI (accessible dialogs, menus, tabs, sliders, switches with correct roles and keyboard support), restyled with the tokens above.
- Feature components in `src/components/trip/` compose those primitives; each screen is split into small files (for example `report.tsx` + `report-charts.tsx` + `report-public-link.tsx`).
- Layout is mobile-first: bottom tab bar and slide-in sheets on phones, a side navigation on desktop, large touch targets.
