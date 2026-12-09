# Engineering log: how TripSplit was verified and hardened

This is the record of the quality work behind the app: how each change was checked, which real defects the checks found, and how they were fixed. Every item below links to the code or test that proves it.

## The loop every change went through

1. **Write the change** in small modules (no source file over ~320 lines; most under 250).
2. **Local gates**, all of which must pass before anything is pushed:
   `npm run lint` (ESLint + the full `jsx-a11y` set) → `tsc --noEmit` (strict) → `npm run coverage` (Vitest, thresholds enforced) → `npm run test:rules` (Firestore rules on the emulator) → the whole Playwright suite on the emulators.
3. **Push**, then **GitHub Actions** re-runs everything on a clean machine in three jobs: `check` (lint, types, coverage, `npm audit`, build), `security-rules`, and `e2e` (a production build on the Firebase emulators).
4. **Deploy** to Vercel, then check the **live site**: [`scripts/verify-live.mjs`](../scripts/verify-live.mjs) (pages, security headers, 404s, health, AI route refuses unsigned calls) and the **full Playwright suite against production**.
5. Only a state that passed all of the above is called a save point. `main` and the live site are always such a pair.

## Independent reviews

- **Cold-judge reviews.** Fresh reviewers with no context scored the repo against the six judging criteria several times. Each pass produced a ranked list of concrete deductions; the fixes below came from those lists. Early passes scored 75–79/100, then 82, then 87, before the final round of fixes.
- **Spec traceability.** Every numbered section of the problem statement maps to code and to the test that proves it: [`TEST_REPORT.md`](TEST_REPORT.md#requirements-traceability-spec--test) and the README's *Spec section → code* table.

## Timeline (from the commit history, 7–8 Dec 2026)

| When | Round | What was built and verified |
|---|---|---|
| 7 Dec, morning | 1. Core | Money engine written test-first (integer minor units, late-joiner eligibility, splits, minimal settlement), Firebase data layer and security rules, then the app: create/join with approval, route planner with map, expenses, balances, report. Playwright e2e and CI from the first hour. |
| 7 Dec, midday | 2. Design | Full visual system applied (tokens, type, logo, shell); mobile layout checked on phone-sized viewports and fixed. |
| 7 Dec, afternoon–evening | 3. Real-world use | Payment confirmation by the receiver, UPI pay screen, phone privacy, inbox, group and private chat (private enforced by rules), polls, bills split in chat, checklist, calendar export, public report link, spending insights, reminders, guided tour, suggested stop times. Each feature landed with unit and/or e2e tests. |
| 8 Dec, morning | 4. Polish | AI chat grounded in the trip's data, phone layouts for chat, tour usability, layout stability. |
| 8 Dec, afternoon | 5. Hardening | Security, accessibility, efficiency and testing evidence; independent reviews; refactors into small modules; 279 unit tests; route-order optimisation; live verification after every deploy. |

## Earlier problems found and fixed (rounds 1–4)

| Problem | How it showed up | Fix |
|---|---|---|
| Late-joiner eligibility needs the exact moment of an expense: an expense entered with only a date could fall on the wrong side of someone's join time | Writing the §9 scenario tests | The exact expense time is kept and compared with each member's join/leave periods |
| Currencies with 0 or 3 decimal places (JPY, KWD) were formatted and converted as if they had 2 | Unit tests on money formatting | Minor-unit digits per currency everywhere (`toMinor`, `formatMoney`) |
| A property test generated balances containing `-0`, which compared unequal in assertions | fast-check shrinking a failing case | Generated balances normalised; engine already treated them as zero |
| CI failed the type check on generated Next.js types that only exist after a build | First CI run | Types declared explicitly instead of relying on generated ones |
| Content overflowed sideways on phones; the desktop expense dialog sat off-centre; the map didn't fill its area after its container resized | Checking every screen at phone and desktop sizes | Overflow fixed, dialog centred, map size recalculated on resize; e2e updated for the new layout |
| After pressing Back, the *Try the demo*, *Create* and *Join* buttons stayed stuck on a spinner (Next.js keeps page state alive) | Manual testing of navigation | Busy state reset when the page is shown again, plus a 25 s timeout on trip creation |
| The guided tour blocked the page: clicks under the highlight didn't work, arrow keys were captured everywhere, tabs snapped back | Using the tour on real screens | Click-through highlight, keys handled only when the tour card has focus, no snap-back; the card can be dragged or moved with arrow keys; e2e covers skip / jump / end / restart |
| The page jumped when switching sections, because a "Syncing" notice pushed content down on every change | Visual check while switching tabs | The notice appears only for slow syncs (over 1.5 s) and floats; scrollbar space reserved |
| Insights counted every copy of the demo trip as a separate trip | Checking *My travels* numbers by hand | Each example trip counted once |
| Chat e2e assertions matched text in a pop-up notification as well as the chat | Flaky e2e after adding notifications | Assertions scoped to the chat panel |

## Defects found in the final review rounds (8 Dec)

| Defect | How it was found | Fix and proof |
|---|---|---|
| Typing "Ankit" in the sentence parser picked **Ankita** (prefix matched before exact); a blank name matched everyone | New unit tests for [`expense-form.ts`](../src/lib/expense-form.ts) | Exact match wins, blanks match nobody; regression tests in [`expense-form.test.ts`](../tests/unit/expense-form.test.ts) |
| Calendar export folded lines by **characters**, not the 75 **bytes** RFC 5545 requires; Hindi place names produced 152-byte lines and an emoji could be cut in half | New tests for [`ics.ts`](../src/lib/ics.ts) | Folding by UTF-8 bytes, never splitting a character; test with Devanagari + emoji in [`payments-ics-more.test.ts`](../tests/unit/payments-ics-more.test.ts) |
| Indian numbers typed with a trunk 0 (`09876543210`) became an invalid `+0987…` WhatsApp/call link | New tests for [`payments.ts`](../src/lib/payments.ts) | Trunk-0 + 10 digits → `+91…`; other trunk-0 numbers rejected |
| The settlement-optimality test compared the engine with **its own helper** (circular) | Cold-judge review | New oracle written from scratch: brute force over every set partition (Bell numbers checked), 300 random cases, in [`settle-bruteforce.test.ts`](../tests/unit/settle-bruteforce.test.ts) |
| "Add an expense in 3 taps" was not literally true: a title was required | Cold-judge review | A blank title now falls back to the category name ([`expense-sheet.tsx`](../src/components/trip/expense-sheet.tsx)) |
| The expense preview's `useMemo` never hit (an input was rebuilt every render) | Cold-judge review | Participants are memoised |
| AI provider timeout was not cleared on error paths and didn't cover reading the body | Cold-judge review | Timer covers the whole call, cleared in `finally` ([`providers.ts`](../src/lib/ai/providers.ts)) |
| Inserting a stop left the old leg document behind | Cold-judge review | Replaced leg deleted in the same atomic batch ([`ops-route.ts`](../src/lib/db/ops-route.ts)) |

## Security hardening (each with a test)

- **AI route** ([`route.ts`](../src/app/api/ai/[task]/route.ts)): Firebase ID token verified against Google's keys (RS256, issuer, audience, expiry) via [`verify-user.ts`](../src/lib/ai/verify-user.ts); zod on every input (400 with field names, dates must be `YYYY-MM-DD`); 401 / 404 / 429 paths tested in [`ai-route.test.ts`](../tests/unit/ai-route.test.ts).
- **Rate limits** ([`rate-limit.test.ts`](../tests/unit/rate-limit.test.ts)): per user per minute and per day, per IP, and per server instance; the limiter's memory is bounded (it previously grew without limit).
- **Firestore rules** ([`firestore.rules.test.ts`](../tests/rules/firestore.rules.test.ts), 16 tests on the emulator): a joiner can't backdate their join time (server clock ±5 min), can't make themselves admin; join codes and public reports are `get`-only (no listing); stale edits (version not +1) are refused; only the receiver confirms a payment; private messages are unreadable by a third member; a closed trip takes no new expenses; nobody can rewrite who created an expense; edits keep the same size limits as creation (names, messages, checklist items); cached AI suggestions have a fixed shape and can't be deleted.
- **Headers** ([`next.config.ts`](../next.config.ts), [`security-headers.test.ts`](../tests/unit/security-headers.test.ts)): CSP with an explicit allow-list, HSTS with preload, `X-Frame-Options: DENY`, nosniff, Referrer- and Permissions-Policy.
- **Dependencies:** `npm audit` reports 0 vulnerabilities (a transitive `@grpc/grpc-js` advisory was fixed with an override); unused packages removed.

## Accessibility work

- axe-core (WCAG 2.0/2.1/2.2 A and AA) on the home page and all 9 trip screens, in light and dark, on desktop and phone: **0 violations**, in CI and on the live site ([`a11y.spec.ts`](../tests/e2e/a11y.spec.ts)). Lighthouse accessibility 100.
- Issues the scans found and we fixed: red and amber text below 4.5:1 (darkened to `#B91C1C` / `#92400E`), buttons whose accessible name didn't start with their visible text, a scrollable route list that keyboard users couldn't focus, the balance time slider's handle without a name, a missing skip link.
- A regression we caught ourselves: adding an unread count to the Chat tab made its accessible name start with the number; the phone e2e test failed, and the count was moved after the label.
- Move-up/down buttons now name their stop ("Move Jaipur down") instead of a bare "Move down" repeated five times.
- The full `eslint-plugin-jsx-a11y` recommended set runs in lint and CI; each exception has a written reason in [`eslint.config.mjs`](../eslint.config.mjs).

## Code-quality passes

- Large screens split into focused modules (for example the expense sheet: 563 → 317 lines plus split picker, form parts, detail fields, AI fill, an exchange-rate hook and pure helpers; the report, chat, shell, overview, AI tab, tour, stop sheet and pay dialog likewise).
- Every refactor was checked for unchanged behaviour by comparing all string literals and accessible names before and after, then by the full e2e suite.
- 15 unused generated UI files and 4 unused packages removed; stale section comments and copy-pasted lint reasons corrected.
- Coverage scope widened from 7 to 15 pure-logic modules (now 96.5% statements, 97.0% lines; money engine 100% lines and functions).
- Late on 8 Dec:
  - The trip context now types the trip as always present, because the page renders the provider only after the trip document arrives. That removed 44 non-null assertions (`ctx.trip!`) across 29 files.
  - Browser storage is now read through one `useSyncExternalStore` hook ([`use-stored.ts`](../src/lib/use-stored.ts)) instead of copying it into state in effects. This removed five lint exceptions. The hook keeps working in memory when the browser refuses storage, and it stays in sync across tabs.
  - The missing-config error is now derived rather than set in an effect.
- Prettier now formats all source code (`npm run format`), and CI fails on unformatted files. `.gitattributes` normalises line endings to LF; the tree had mixed CRLF and LF.
- A settlement verifier ([`verify.ts`](../src/lib/money/verify.ts)) checks every plan the app shows against the balances. It shares no code with the solver, and it surfaced no faults.
- Writing 97 more unit tests found three bugs in the offline sentence parser, each fixed with a regression test:
  - "Day 2 dinner 2400" was read as 2;
  - "rs" at the end of a word was read as rupees;
  - a currency written after the number ("25 usd") was ignored.
- CI gained a gitleaks secret scan over the full history, GitHub CodeQL and Dependabot.
- Last pass on 8 Dec, stricter checks:
  - TypeScript now also rejects implicit returns, fall-through `switch` cases, unused locals and unused parameters. This found one unused parameter in the trip-creation helper and two handlers that returned a toast's id by accident.
  - ESLint gained the SonarJS recommended rules and hard limits: cognitive complexity 15 per function, nesting depth 4, 6 parameters, 500 lines per file, with no per-file exceptions. Ten functions were above 15 and were split into named helpers (for example the AI route now maps each task to a handler, the provider loop calls one provider per helper, the route map builds each leg's path and summary separately, and the pay dialog takes all its wording from one function). A stale `eslint-disable` comment is now an error.
  - Forms start from their initial state instead of being reset in effects. The expense and stop sheets now mount a fresh form each time they open, the late-joiner default split is derived during render, and the exchange-rate hook no longer resets itself. A side effect: a live update to a stop no longer wipes what someone is typing in it. Ten `eslint-disable` comments went with them (22 to 12).
  - Casts replaced by type guards: `?tab=` values, categories and travel modes from the URL, forms and AI replies are checked with `isTabKey`, `isCategory` and `isTravelMode` (an unknown `?tab=` used to reach the shell unchecked). Every Firestore read goes through one `record()` helper. Five new tests cover the guards and the default split.
  - All 58 non-null `!` assertions removed and now forbidden by lint. Stops without coordinates go through one `pinOf()` helper; bill and poll messages have their own types (`isBillMessage`, `isPollMessage`), so the cards never assume the bill is there; the chat view receives the signed-in member instead of assuming one; map lookups fall back explicitly.
  - `noUncheckedIndexedAccess` turned on: an indexed read such as `stops[i]` is typed as possibly missing, so all 289 places that assumed it was there now iterate directly, destructure with a guard, or fail loudly on a broken invariant. Tests read by index through one `at()` helper that fails the test instead of passing `undefined` along.
  - Two more `exhaustive-deps` exceptions removed with `useEffectEvent`: the reset that runs when a page is hidden, and the insights question asked once the numbers load. Two more went the same way (the private phone load uses an effect event; the exchange-rate spinner is set during render). 8 `eslint-disable` comments remain, each with its reason.
  - Readability pass: Prettier now wraps at 100 columns instead of 160, so no line needs sideways scrolling. The trip shell, report and expense sheet were split into named sections (`shell-sections.tsx`, `report-parts.tsx`, `expense-sheet-parts.tsx`) with pure helpers for the split preview and the recap text, and the demo seed's data moved to `demo-data.ts` apart from the code that writes it.
  - Stricter lint: cyclomatic `complexity` ≤ 20 next to the cognitive limit, `curly` for multi-line bodies, and `npm run lint` now fails on any warning. The 10 functions over the new limit (expense form, stop form, stop card, bill card, message row, pay dialog, settle plan, overview, profile card, `addStop`) were split into named sub-components and pure helpers. Single-letter and abbreviated local names were replaced with descriptive ones across the components and helpers (`r` → `report`, `K` → `kindMeta`, `s` → `settlement`, `fmtDay` → `formatDay`).
  - Strictest settings: `exactOptionalPropertyTypes` on (43 places fixed: optional props are passed only when set, and our own types say where `undefined` is allowed), `no-nested-ternary` (28 chains became named helpers such as `netLabel`, `saveLabel`, `stopRole`) and `max-lines-per-function` 150 (18 long components split, e.g. the expense form into `useExpenseFields`, `useExpenseSplit`, `useExpenseAi` and `saveExpense`; the demo seed into `addMembers`, `addRoute`, `addExpenses` and friends). The toast wrapper's theme cast became a check.
  - Bug fixed: opening the demo, going home with the logo and opening it again showed the error screen. Next.js keeps a page mounted but hidden after you leave and replays its effects when you return, and Leaflet cannot re-attach layers to a map it already tore down. The map is now removed while its page is hidden and built fresh each time it is shown (`useShown` in `route-map.tsx`). A new e2e test repeats demo → home → demo three times and checks for the map and no page errors; it fails without the fix.
  - The same test then caught a rarer error in the production build: leaving the page while the map was still animating its zoom-to-fit let a late animation frame read a removed pane. The map now fits its route instantly (`animate: false`); the test passed 15 runs in a row against a production build, where it failed 2 in 6 before.
  - Unchecked casts at the data edges replaced by checks: the saved AI chats, saved insights, recent-trips list, cached stop suggestions, AI replies and the private profile are now checked field by field with small guards in `src/lib/guards.ts` (no schema library shipped to the browser). A malformed entry is dropped or reads as empty instead of crashing a screen. Simple casts became typed constants or `satisfies`, and the section menu is now one `Record<TabKey, NavItem>` the compiler checks for completeness. The generic fetch and Firestore helpers keep one documented cast each, where the server's validation or the security rules guarantee the shape.
  - Fixes the new rules asked for: two running totals written as nested assignments were made explicit, and six `!(x > 0)` checks became `isPositive(x)` (a named helper that stays false for NaN). The OCR total pattern lost an ambiguous alternation, and the parser's inputs are capped before any regular expression runs.
  - Colocated tests moved from `src/` to `tests/unit/`, so app code and tests are linted by their own rules.
  - Coverage gates per area: money engine ≥ 98% lines and 100% functions, AI helpers and pure feature logic with their own limits.
  - Security: API responses now get `default-src 'none'` and `Cache-Control: no-store`; every response gets CORP `same-origin`. The CSV export neutralises spreadsheet formulas (CSV injection), with tests on a hostile member name. A `security.txt` points to private reporting.
  - CONTRIBUTING, a code of conduct, pull-request and issue templates, `.editorconfig` and `npm run check` (everything CI runs before the build).

## Debugging notes (problems in the tooling, and their root causes)

- **Playwright workers crashing (`0xC0000142`) and traces going missing:** two test runs shared the same `test-results` folder and deleted each other's files. Fix: each run gets its own `--output` folder.
- **Accessibility scans timing out:** waiting for `networkidle` never ends with Firestore's long-lived connections. Fix: wait for the content instead.
- **Three route tests suddenly failing late in the day:** the code was correct (verified by hand in the browser and by the same tests on a second server); the long-running dev server on the default port was out of date after many file and package changes while it was running. Fix: re-run against a fresh server, and CI always builds from scratch.
- **Stop edits failing on the live site only, late on 8 Dec:** the same three route tests passed on the emulator but failed in production. Reading the network log showed Firestore answering the transaction's read (`documents:batchGet`) with HTTP 429; a direct probe returned `RESOURCE_EXHAUSTED: Quota exceeded`. Root cause: the free Firebase plan's daily read quota had been used up by our own repeated multi-browser test runs against production. Writes still worked. Fix in [`ops-core.ts`](../src/lib/db/ops-core.ts): when a transaction's read is refused for quota, `versionedUpdate` falls back to a single write of `version + 1`, which the security rules accept only if it is exactly the stored version + 1, so stale edits are still refused server-side. Four unit tests cover the normal path, the fallback, a refused fallback (reported as a conflict) and other errors (passed through). We also stopped running the full suite against production more than once per deploy.
- **Lighthouse "best practices" at 93:** the CSP blocked Firebase Auth's Google helper script. Allowed exactly that host; score 100.
- **Lint scanning build output** of the emulator build folder: added to ESLint's ignores.
- **Repository over 10 MB:** PNG screenshots in the history. History rewritten with screenshots converted to WebP; a fresh clone is about 7 MB.

## Numbers today

413 unit, property-based and component tests · 16 security-rules tests · 20 Playwright end-to-end tests (16 multi-user and keyboard-only + 4 accessibility scans) · coverage 98.6% statements, 99.3% lines over 15 pure-logic modules · lint: 0 errors with SonarJS and complexity limits · 0 axe violations · `npm audit` 0 · Lighthouse desktop 99/100/100/100.
