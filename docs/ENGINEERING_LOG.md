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

## Real defects found by tests and fixed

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
- **Firestore rules** ([`firestore.rules.test.ts`](../tests/rules/firestore.rules.test.ts), 14 tests on the emulator): a joiner can't backdate their join time (server clock ±5 min), can't make themselves admin; join codes and public reports are `get`-only (no listing); stale edits (version not +1) are refused; only the receiver confirms a payment; private messages are unreadable by a third member; a closed trip takes no new expenses; nobody can rewrite who created an expense.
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

## Debugging notes (problems in the tooling, and their root causes)

- **Playwright workers crashing (`0xC0000142`) and traces going missing:** two test runs shared the same `test-results` folder and deleted each other's files. Fix: each run gets its own `--output` folder.
- **Accessibility scans timing out:** waiting for `networkidle` never ends with Firestore's long-lived connections. Fix: wait for the content instead.
- **Three route tests suddenly failing late in the day:** the code was correct (verified by hand in the browser and by the same tests on a second server); the long-running dev server on the default port was out of date after many file and package changes while it was running. Fix: re-run against a fresh server, and CI always builds from scratch.
- **Lighthouse "best practices" at 93:** the CSP blocked Firebase Auth's Google helper script. Allowed exactly that host; score 100.
- **Lint scanning build output** of the emulator build folder: added to ESLint's ignores.
- **Repository over 10 MB:** PNG screenshots in the history. History rewritten with screenshots converted to WebP; a fresh clone is about 7 MB.

## Numbers today

275 unit, property-based and component tests · 14 security-rules tests · 18 Playwright end-to-end tests (14 multi-user + 4 accessibility scans) · coverage 96.5% statements over 15 pure-logic modules · 0 axe violations · `npm audit` 0 · Lighthouse desktop 99/100/100/100.
