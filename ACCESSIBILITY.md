# Accessibility

## Target

TripSplit aims for **WCAG 2.2 level AA** on every screen: the home page, the create and join pages, and the nine trip screens (overview, route, expenses, balances, chat, AI, report, travels, people), in light and dark mode, on desktop and on a phone.

## How it is verified

| Check | What it covers | Where |
|---|---|---|
| **axe-core in Playwright** | WCAG 2.0, 2.1 and 2.2 A and AA rules (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) on the home page and all 9 trip screens of the demo trip. The test loop runs light and dark by desktop and phone, so there are 4 tests; any violation fails the test | [`tests/e2e/a11y.spec.ts`](tests/e2e/a11y.spec.ts), run in CI and again against the live site after a deploy |
| **eslint-plugin-jsx-a11y** | The full recommended rule set on every `.tsx` file, on every commit. Each exception has a written reason in the config | [`eslint.config.mjs`](eslint.config.mjs) |
| **Lighthouse** | Accessibility score 100 on desktop and mobile (live site, 8 Dec 2026) | numbers in the [README](README.md) |
| **Reduced-motion emulation** | The axe tests run with `reducedMotion: "reduce"`, so scans see final colours, not mid-animation ones | `a11y.spec.ts` |

One scoping note: the axe scan excludes the Leaflet marker layer (`.leaflet-marker-pane`), because map markers can sit closer than 24 px when zoomed out (WCAG 2.5.8 target spacing). Every stop is fully operable from the stop list next to the map, so nothing is available only through a marker.

## Features

- **Skip link.** "Skip to content" is the first focusable element in [`src/app/layout.tsx`](src/app/layout.tsx) and jumps to `#main`. The page's `<main id="main" tabIndex={-1}>` can receive focus.
- **Language and landmarks.** `<html lang="en">`; `main`, a labelled `aside` and `nav` ("Trip navigation", "Trip sections" on the phone tab bar), `header`, and a `search` role on the trip search form ([`src/components/trip/shell.tsx`](src/components/trip/shell.tsx)).
- **Sheets and dialogs.** Built on Base UI primitives ([`src/components/ui/sheet.tsx`](src/components/ui/sheet.tsx), `dialog.tsx`, `popover.tsx`, `dropdown-menu.tsx`), which trap and restore focus and close on Escape. Opening a sheet or dialog moves focus to its first field, as the WAI-ARIA dialog pattern asks.
- **Keyboard.** Every action works from the keyboard. Pressing **N** on a trip opens the add-expense sheet; it is ignored while you type in a field, and the buttons that open it are labelled "Add expense (shortcut: N)". The guided tour closes on Escape and moves with the left and right arrow keys, and its movable box can be moved with the arrow keys too.
- **Labelled controls.** Icon buttons carry accessible names that start with their visible text. The balance time slider's handle has a name. Status messages use `role="status"`.
- **Per-stop reordering without dragging.** Each stop has "Move *stop name* up" and "Move *stop name* down" buttons ([`src/components/trip/route-items.tsx`](src/components/trip/route-items.tsx)), so drag-and-drop is never the only way to reorder (WCAG 2.5.7).
- **Visible focus.** A global `:focus-visible` ring for links, buttons, fields, tabs, switches, sliders and menu items ([`src/app/globals.css`](src/app/globals.css)).
- **Reduced motion.** `@media (prefers-reduced-motion: reduce)` shortens animations and transitions to 0.01 ms, turns off the press effect and the shimmer, and disables smooth scrolling.
- **Colour is never the only signal.** Money is shown with the words "owes" and "is owed" and a sign, not only red and green. An admin's explicit inclusion of an off-trip person is marked with a lock icon and not only a colour ([`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) lists the colour tokens).
- **Contrast tokens.** Text colours are defined as design tokens for light and dark; for example the lime-family text on light backgrounds is 4.9:1 and the error red is 6.5:1 on white (see the token table in [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md)). The axe scans check the result on every screen.
- **Touch and layout.** Mobile-first layout with a bottom tab bar and large touch targets; the pages work at phone width (the tests use 390 by 844).
- **Works without AI.** No task requires the AI features; they only pre-fill forms or answer questions.

## Fixes made along the way

From the accessibility section of [`docs/ENGINEERING_LOG.md`](docs/ENGINEERING_LOG.md):

- Red and amber text was below 4.5:1 and was darkened to `#B91C1C` and `#92400E`.
- Buttons whose accessible name did not start with their visible text were renamed.
- A scrollable route list that keyboard users could not focus was made focusable.
- The balance time slider's handle had no name; it now has one.
- A skip link was missing; it was added.
- Adding an unread count to the Chat tab made its accessible name start with the number. The phone test failed, and the count was moved after the label.
- Move-up and move-down buttons now name their stop ("Move Jaipur down") instead of repeating a bare "Move down".
- The accessibility scans once timed out waiting for `networkidle`, which never ends with Firestore's long-lived connections; they now wait for the content.

## Known gaps

- **No manual screen-reader audit.** The automated checks (axe, Lighthouse, lint rules) pass, but they find only part of the problems a person using NVDA, VoiceOver or TalkBack might meet. We do not claim full conformance.
- **Map markers.** They are excluded from the axe scan (see above) and the map itself is a visual aid; the stop list is the accessible route.
- **Third-party content.** Map tiles, and text produced by AI, are outside our control. AI replies are plain Markdown rendered as ordinary text and links.

Found a barrier? Please open an issue, or a private advisory if it also affects security (see [SECURITY.md](SECURITY.md)).
