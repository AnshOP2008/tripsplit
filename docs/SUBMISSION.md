# TripSplit: submission summary

**Vertical:** TripSplit, a collaborative group trip planner with multi-stop routes and fair, automatic expense settlement (GDG IIT Patna x Hack2Skill, PromptWars).

| | |
|---|---|
| Repository | https://github.com/AnshOP2008/tripsplit |
| Demo video | https://vimeo.com/1253561043 |
| Live app | https://tripsplit-gdg.vercel.app (use **Try the demo trip**; no sign-up) |
| Hosting | Vercel (allowed by spec §7), with Cloud Firestore and Firebase anonymous auth |
| Guide for users | [USER_GUIDE.md](USER_GUIDE.md) |

Test numbers (from [TEST_REPORT.md](TEST_REPORT.md) and the README, last run 8 Dec 2026): 390 unit, property-based and component tests; 16 Firestore security-rules tests; 19 Playwright end-to-end tests (14 multi-user tests plus 4 axe accessibility runs); coverage of the pure logic 98.6% statements (15 pure-logic modules) and 99.3% lines (CI fails below 90% overall, with stricter per-area gates).

## Spec requirement, implementation, verification

Full per-item detail: README [Requirement checklist](../README.md#requirement-checklist), [Edge cases](../README.md#edge-cases-5) and [spec to test traceability](TEST_REPORT.md#requirements-traceability-spec--test).

| Spec § | Requirement | Where implemented | How verified (test file) |
|---|---|---|---|
| 4.1.1 | Create trip: name, origin, destination, dates, currency | `src/app/new/client.tsx`, `createTrip` in `src/lib/db/ops.ts` | `tests/e2e/scenario.spec.ts` |
| 4.1.2 | Invite by link or join code | `src/components/trip/invite-dialog.tsx`, `src/app/join/[code]/client.tsx` | `tests/e2e/scenario.spec.ts` (join by code, approval, locked trip) |
| 4.1.3 | Join an ongoing trip; join time recorded and not forgeable | `joinOpenTrip` / `approveJoin` in `ops.ts`; `firestore.rules` | `tests/e2e/scenario.spec.ts`; `tests/rules/firestore.rules.test.ts` (*a joiner cannot backdate their join time*) |
| 4.1.4 | Mark someone as left | People tab, `markLeft` | `tests/unit/money.test.ts` |
| 4.1.5 | Admin and Member roles | `adminUids`, member `role`, `firestore.rules` | `tests/rules/firestore.rules.test.ts` |
| 4.1.6 | Everyone sees the same data, live (bonus) | Firestore listeners, `src/lib/db/useTrip.ts` | `tests/e2e/scenario.spec.ts` (four browsers) |
| 4.2.1-4.2.2 | Many stops; add, edit, reorder, insert mid-route | `route-planner.tsx`, `route-items.tsx`, `ops-route.ts` | `tests/e2e/scenario.spec.ts` (Ajmer inserted) |
| 4.2.3 | Travel mode per leg | Leg selector, `legs/{from}__{to}` | `tests/e2e/scenario.spec.ts`; rules tests |
| 4.2.4 | Arrival, departure, stay, notes per stop | `stop-sheet.tsx` | `tests/e2e/round3.spec.ts` (suggested times) |
| 4.2.5 | Route shared by the group | Firestore listeners | `tests/e2e/scenario.spec.ts` |
| 4.3.1 | Expense fields | `expense-sheet.tsx` | `tests/e2e/scenario.spec.ts`; rules tests (integer amounts) |
| 4.3.2 | Equal and exact splits (shares and percent also) | `src/lib/money/split.ts` | `tests/unit/money.test.ts` |
| 4.3.3 | Late-joiner / early-leaver rule; admin may include | `src/lib/money/eligibility.ts` | `money.test.ts` (including the stale-client safety net) |
| 4.3.4 | Fixed costs up front | Pre-booked / fixed cost toggle | `money.test.ts` (Jaipur hotel in the §9 scenario) |
| 4.3.5 | Rounding always sums to the total | `src/lib/money/allocate.ts` (largest remainder) | `money.test.ts` (property tests) |
| 4.4 | Running balances, any point in time | `balances.tsx`, `src/lib/money/balances.ts` | `money.test.ts` (nets sum to zero; as-of replay; explain line by line) |
| 4.5.1-4.5.4 | Totals, category, day-wise, paid vs consumed | `report.tsx`, `src/lib/money/analytics.ts` | `money.test.ts` |
| 4.5.5 | Minimal settlement plan | `src/lib/money/settle.ts` | `money.test.ts` (3 payments; beats greedy; at most n-1 payments) |
| 4.6 | Responsive UI; loading, empty and error states | shadcn/ui, bottom nav, skeletons, empty states | `tests/e2e/a11y.spec.ts` (all screens, phone and desktop) |
| 4.7 | Live public URL plus GitHub | Links above | `scripts/verify-live.mjs` (14 live checks) |
| 5 | Edge cases: late join, early leave, partial split, payer in split, uneven division, circular debts | `src/lib/money/*` | `money.test.ts` |
| 5 | Two people editing at once | `version` field; rules require +1 | `tests/e2e/scenario.spec.ts` (*two people editing the same stop at once*); rules tests (*stale edit rejected*) |
| 5 | New stop between two stops; mode changed | `ops-route.ts` | `tests/e2e/scenario.spec.ts` |
| 7 | Deterministic money; AI only suggests; works without AI | `src/lib/money`, `src/lib/ai/` | `tests/unit/ai-schemas.test.ts`, `tests/unit/helpers.test.ts`, e2e insights test |
| 7 | External API failures handled; no committed keys | Timeouts and fallbacks; `.env.example` | `tests/unit/ai-route.test.ts`, `tests/unit/rate-limit.test.ts` |
| 8 | Pre-filled demo trip | **Try the demo trip** (the §9 scenario) | `tests/e2e/scenario.spec.ts` |
| 9 | Sample scenario and its numbers | Demo seed in `src/lib/db/demo` | `scenario.spec.ts` (e2e) and `money.test.ts` (Neha not charged; 3 payments to Aman) |

## Judging criteria and evidence

| Criterion | Evidence | Where to look |
|---|---|---|
| Code quality | Strict TypeScript with no `any`; ESLint clean; pure money engine with no UI or database code; small single-purpose modules; 16 recorded design decisions; CI runs lint, types, tests, audit and build | [ARCHITECTURE.md](ARCHITECTURE.md) · [DECISIONS.md](DECISIONS.md) · `src/lib/money/` · `.github/workflows/ci.yml` |
| Security | Firestore rules enforce membership, roles, receiver-only payment confirmation, private DMs, server-checked join time and version-checked edits (16 rules tests). AI route verifies the Firebase ID token, validates input with zod, applies per-user, per-IP and per-instance limits, keeps keys server-side. CSP, HSTS and related headers. `npm audit`: 0 vulnerabilities. Known limits are listed | [SECURITY.md](../SECURITY.md) · `firestore.rules` · `tests/rules/` · `tests/unit/ai-route.test.ts` · `tests/unit/security-headers.test.ts` |
| Efficiency | Integer money maths; balances in O(expenses x participants); exact settlement for up to 18 people with a balance, greedy beyond; prerendered pages on a CDN; Firestore listeners (no polling); lazy-loaded map and OCR; one AI call per user action with caching and input caps. Lighthouse (live, 8 Dec 2026): desktop 99/100/100/100, mobile 89-92/100/100/100 (performance / accessibility / best practices / SEO) | README [Efficiency](../README.md#efficiency) · [DECISIONS.md](DECISIONS.md) |
| Testing | 390 unit, property-based and component tests; 16 security-rules tests; 19 Playwright e2e (15 multi-user and keyboard-only tests, 4 axe runs); coverage 98.6% statements (15 pure-logic modules), 99.3% lines. CI runs the full suite on the emulators; a smoke check runs against the live site after deploys. Limits (mocked AI, no manual screen-reader pass, no load test) are stated | [TEST_REPORT.md](TEST_REPORT.md) · `tests/` · `vitest.config.mts` |
| Accessibility | axe-core (WCAG 2.0, 2.1, 2.2 A/AA) on the home page and all 9 trip screens, light and dark, desktop and phone: 0 violations. Lighthouse accessibility 100. Skip link, landmarks, labelled icon buttons, focus rings, keyboard alternatives to drag and drop, text tables for charts, reduced motion. No manual screen-reader audit is claimed | README [Accessibility](../README.md#accessibility) · `tests/e2e/a11y.spec.ts` · [USER_GUIDE.md](USER_GUIDE.md#accessibility-tips) |
| Problem statement alignment | Every §4 requirement and §5 edge case maps to code and a test (tables above). The §9 scenario is the one-click demo, and its numbers are asserted in tests | README [Requirement checklist](../README.md#requirement-checklist) · [Edge cases](../README.md#edge-cases-5) · [TEST_REPORT.md](TEST_REPORT.md#requirements-traceability-spec--test) |

## Submission rules

| Rule | Status |
|---|---|
| Public repository | https://github.com/AnshOP2008/tripsplit is public. |
| Single branch | Only `main` is used. |
| Repository under 10 MB | About 7 MB including history at the last check (8 Dec, 16:05 IST). Larger images live as WebP in `docs/screenshots/`. Re-check the GitHub repository size after any later push. |
| README contains vertical, approach, how it works, assumptions | Yes: [For evaluators](../README.md#for-evaluators) (chosen vertical), [Approach and logic](../README.md#approach-and-logic-short), [How the money logic works](../README.md#how-the-money-logic-works), [Assumptions](../README.md#assumptions), and [Known limitations](../README.md#known-limitations). |
| Live URL | https://tripsplit-gdg.vercel.app |
| No committed secrets | `.env.example` lists the variables; `.env*` files are git-ignored; AI keys are server-only. |
