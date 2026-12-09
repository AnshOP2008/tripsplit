<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-full-dark.svg">
    <img src="docs/logo-full.svg" alt="TripSplit" height="64">
  </picture>
</p>

# TripSplit

**Plan a multi-stop group trip together, track shared costs as you go, and settle up fairly with the fewest payments, even when friends join late, leave early or skip parts of the trip.**

[![CI](https://github.com/AnshOP2008/tripsplit/actions/workflows/ci.yml/badge.svg)](https://github.com/AnshOP2008/tripsplit/actions/workflows/ci.yml)

- **Live app:** https://tripsplit-gdg.vercel.app
- **Demo video:** https://vimeo.com/1253561043
- **Try it in one click:** open the live app → **Try the demo trip**. You get your own copy of the problem statement's sample scenario (Rajasthan Trip, Delhi → Jaipur → Ajmer → Pushkar → Udaipur, Neha joins on Day 4). Nothing to sign up for.
- **Built for:** GDG IIT Patna × Hack2Skill, PromptWars, problem statement *TripSplit*.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark-overview.webp">
  <img src="docs/screenshots/light-overview.webp" alt="Trip overview: who is owed, stats, route, members and live activity">
</picture>

---

## For evaluators

**Chosen vertical:** *TripSplit*, a collaborative group trip planner with multi-stop routes and fair, automatic expense settlement (GDG IIT Patna × Hack2Skill PromptWars).

**How we know it works:** every change passed lint, strict types, **413 unit/property/component tests**, **16 security-rules tests** and **20 multi-browser end-to-end tests** (including axe scans of every screen) locally, then again in CI, and the live site was re-checked after each deploy. Independent reviews scored the repo against the six judging criteria and every finding was fixed or documented. The full record, including each real bug the tests caught and how it was diagnosed, is in the [engineering log](docs/ENGINEERING_LOG.md) and the [test report](docs/TEST_REPORT.md).

**60-second path:** open https://tripsplit-gdg.vercel.app → **Try the demo trip** (no sign-up; you get your own copy of the §9 Rajasthan scenario) → *Skip the tour* → **Route & map** (5 stops, a different travel mode per leg, Ajmer inserted mid-route) → **Expenses** (Neha joined on Day 4 and is greyed out on earlier expenses) → **Balances** (drag the time slider; tap a balance for *Why do I owe?*) → **Analytics** (charts and the 3-payment settlement). Open the same trip link in a second browser to see changes sync live.

### How TripSplit meets the challenge expectations

| Expectation | What it looks like in TripSplit | Where |
|---|---|---|
| **A smart, dynamic assistant** | A per-trip **AI chat** that answers from the trip's live data: route, times, who joined when, exact balances and the settle-up plan, all computed by the app. Also: an expense typed as a sentence or scanned from a receipt fills the form; place and food suggestions for every stop; spending insights across your trips. **Google Gemini** comes first, with fallbacks, and the app still works when every provider is down. | [`ai-tab.tsx`](src/components/trip/ai-tab.tsx) · [`trip-context.ts`](src/lib/trip-context.ts) · [`route.ts`](src/app/api/ai/[task]/route.ts) |
| **Logical decisions based on user context** | Who is pre-selected for a split depends on **when the expense happened**: the join and leave times, and who skipped that stop. Off-trip people need an admin to include them. A likely **duplicate** (same payer and amount within 12 h) is flagged. **Who pays next** suggests who should cover the next bill. A **faster travel mode** is suggested per leg when it clearly saves time. **Suggested times** chain stops from the travel durations. Payments count only after the **receiver confirms**. | [`eligibility.ts`](src/lib/money/eligibility.ts) · [`analytics.ts`](src/lib/money/analytics.ts) (duplicates) · [`balances.ts`](src/lib/money/balances.ts) (who pays next) · [`route-suggest.ts`](src/lib/route-suggest.ts) · [`payments.ts`](src/lib/payments.ts) |
| **Practical, real-world usability** | Join with a name and no sign-up. Live sync works offline too. Expenses take 3 taps. UPI pay screen with QR. WhatsApp sharing, reminders, a calendar export and a read-only summary link. Mobile-first in light and dark. | [Features](#features) · [Extra features](#extra-features) |
| **Clean, maintainable code** | A pure money engine with no UI or database code, small single-purpose modules, strict TypeScript with no `any`, lint-clean, and CI on every push. | [Architecture](docs/ARCHITECTURE.md) · [CI](.github/workflows/ci.yml) |

### Spec section → code

| Spec | Code |
|---|---|
| §4.1 Trips, invites, joining, roles | [`app/new`](src/app/new/client.tsx) · [`join/[code]`](src/app/join/[code]/client.tsx) · [`people.tsx`](src/components/trip/people.tsx) · [`ops.ts`](src/lib/db/ops.ts) · [`firestore.rules`](firestore.rules) |
| §4.2 Route with stops and modes | [`route-planner.tsx`](src/components/trip/route-planner.tsx) · [`route-items.tsx`](src/components/trip/route-items.tsx) · [`ops-route.ts`](src/lib/db/ops-route.ts) |
| §4.3 Expenses, splits, late joiners, rounding | [`expense-sheet.tsx`](src/components/trip/expense-sheet.tsx) · [`split.ts`](src/lib/money/split.ts) · [`eligibility.ts`](src/lib/money/eligibility.ts) · [`allocate.ts`](src/lib/money/allocate.ts) |
| §4.4 Live balances | [`balances.tsx`](src/components/trip/balances.tsx) · [`balances.ts`](src/lib/money/balances.ts) |
| §4.5 Report and settlement | [`report.tsx`](src/components/trip/report.tsx) · [`analytics.ts`](src/lib/money/analytics.ts) · [`settle.ts`](src/lib/money/settle.ts) |
| §5 Edge cases | [Edge cases table](#edge-cases-5) · [test traceability](docs/TEST_REPORT.md#requirements-traceability-spec--test) |

### Evidence for each judging parameter

| Parameter | What we did | Proof you can open |
|---|---|---|
| **Problem statement alignment** | Every §4 requirement and every §5 edge case is implemented and mapped to code and to a test. The §9 scenario is the one-click demo, and its exact numbers are asserted in tests. | [Requirement checklist](#requirement-checklist) · [Edge cases](#edge-cases-5) · [`money.test.ts`](tests/unit/money.test.ts) · [`scenario.spec.ts`](tests/e2e/scenario.spec.ts) |
| **Code quality** | Strict TypeScript, **zero `any`**, ESLint clean. Money logic is a pure, UI-free module of small single-purpose files (`allocate`, `split`, `eligibility`, `balances`, `settle`, `bill`, `analytics`). Firestore writes live in `src/lib/db`, screens in `src/components/trip`, one validated API route. Comments explain *why*. | [`src/lib/money/`](src/lib/money) · [`src/lib/db/ops.ts`](src/lib/db/ops.ts) · [`route.ts`](src/app/api/ai/[task]/route.ts) · [CI](.github/workflows/ci.yml) |
| **Security** | Firestore rules enforce membership, admin-only actions, receiver-only payment confirmation, private DMs, a server-checked join time and version-checked edits, proven by **16 rules tests on the emulator**. The AI route requires a verified Firebase ID token, validates every input with zod (400 on bad input), rate-limits per user, per IP, per user per day and per server instance (bounded memory), and keeps keys server-side. CSP, HSTS, `X-Frame-Options: DENY`, nosniff, CORP, Referrer- and Permissions-Policy on every response; API responses get `default-src 'none'` and `Cache-Control: no-store`. The CSV export neutralises spreadsheet formulas (CSV injection). A [`security.txt`](public/.well-known/security.txt) says where to report problems. `npm audit`: **0 vulnerabilities**. No secrets in the repo or its history. | [`SECURITY.md`](SECURITY.md) · [`firestore.rules`](firestore.rules) · [`firestore.rules.test.ts`](tests/rules/firestore.rules.test.ts) · [`next.config.ts`](next.config.ts) · [`verify-user.ts`](src/lib/ai/verify-user.ts) · [`ai-route.test.ts`](tests/unit/ai-route.test.ts) |
| **Efficiency** | **Lighthouse (live site, 8 Dec 2026): desktop 99 / 100 / 100 / 100, mobile 89–92 / 100 / 100 / 100** (performance / accessibility / best practices / SEO; mobile performance varies by run), LCP 0.9 s desktop, CLS 0. Integer money maths; balances in O(expenses × participants); settlement is exact in O(2ⁿ·n) for up to 18 people with a balance, with a greedy fallback after that. Pages are prerendered and served from the CDN. Live data comes from Firestore listeners with an offline cache, so there is no polling. AI is called only when the user asks, results are cached (server, device and Firestore), and the input is capped (≤ 9,000 characters, last 10 messages). Heavy pieces (map, OCR) load only when used. Photos are shrunk in the browser before upload. | [Efficiency](#efficiency) · [`settle.ts`](src/lib/money/settle.ts) · [`providers.ts`](src/lib/ai/providers.ts) |
| **Testing** | **413 unit, property-based and component tests** (fast-check: random splits up to 10¹² paise and 40 people, settlement never worse than greedy, and its payment count equals an independent brute-force minimum over every set partition). Coverage of the pure logic: **98.6% statements (15 pure-logic modules), 99.3% lines** (money engine 100% lines, 100% functions; CI fails below 90% overall, with stricter per-area gates). **16 security-rules tests.** **20 Playwright end-to-end tests**: 16 tests written as `test(...)` in [`scenario`](tests/e2e/scenario.spec.ts) (3), [`features`](tests/e2e/features.spec.ts) (5), [`round3`](tests/e2e/round3.spec.ts) (6) and [`keyboard`](tests/e2e/keyboard.spec.ts) (1): 4 browsers playing the §9 story, concurrent edits, chat privacy, payments, and a whole journey (skip link, demo trip, add an expense) done with the keyboard alone. Plus 4 accessibility tests that [`a11y.spec.ts`](tests/e2e/a11y.spec.ts) generates in a loop (light/dark × desktop/phone). **CI runs all of it on every push**: lint, Prettier formatting, types, unit tests with coverage, `npm audit`, the build, the rules tests, and the full Playwright suite (e2e and axe) against a production build on the Firebase emulators. After every deploy a smoke check runs against the live site; the full suite runs on the emulators, which keeps the live database within its free daily quota. | [Testing](#testing) · [`tests/`](tests) · [`vitest.config.mts`](vitest.config.mts) |
| **Accessibility** | **Lighthouse accessibility 100** (desktop and mobile, live site, 8 Dec 2026). The full `eslint-plugin-jsx-a11y` recommended rule set runs in lint and CI (each exception has a stated reason in [`eslint.config.mjs`](eslint.config.mjs)). axe-core (WCAG 2.0, 2.1 and 2.2 A/AA) scans of the home page and all 9 trip screens in **light and dark mode, on desktop and phone**, with **0 violations**. Skip link, landmarks, labelled icon buttons, visible focus rings, keyboard-operable tour and dialogs, ≥ 40 px touch targets, `prefers-reduced-motion`, and no meaning carried by colour alone. | [`a11y.spec.ts`](tests/e2e/a11y.spec.ts) · [Accessibility](#accessibility) |

### Code quality standards (enforced, not aspirational)

Every rule below runs in `npm run check` and in CI; a pull request that breaks one cannot merge.

| Standard | Rule | Where it is set |
|---|---|---|
| Strict types | `strict` plus `noUncheckedIndexedAccess` (every array or map read may be missing and must be handled), `exactOptionalPropertyTypes` (an optional field is either set or absent, never silently `undefined`), `noImplicitReturns`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters` | [`tsconfig.json`](tsconfig.json) |
| No escape hatches | **0 `any`, 0 `@ts-ignore`/`@ts-expect-error`, 0 non-null `!` assertions** (all three fail lint); each of the 8 remaining `eslint-disable` comments names its rule and gives a reason, and an unused one fails lint | [`eslint.config.mjs`](eslint.config.mjs) |
| Checked at the edges | values from URLs, forms, AI replies and old records go through type guards (`isCategory`, `isTravelMode`, `isTabKey`) instead of casts; saved browser data, cached AI answers and the private profile are checked field by field ([`guards.ts`](src/lib/guards.ts): a malformed value falls back safely instead of crashing); every Firestore read goes through one documented helper ([`records.ts`](src/lib/db/records.ts)) whose shape the security rules enforce |
| React patterns | effects only sync with outside systems (Firestore, timers, the network); derived values are computed during render, forms mount fresh on each opening instead of being reset in effects, and effect callbacks that need the latest props use `useEffectEvent`; the React compiler lint rules run on every file | [`expense-sheet.tsx`](src/components/trip/expense-sheet.tsx) · [`use-exchange-rate.ts`](src/lib/use-exchange-rate.ts) |
| Bug patterns | SonarJS recommended rules on all app code, plus `eqeqeq`, `curly`, `no-nested-ternary`, `no-param-reassign`, `no-else-return`, type-only imports; lint fails on any warning (`--max-warnings 0`) | [`eslint.config.mjs`](eslint.config.mjs) |
| Small functions | cognitive complexity ≤ 15, cyclomatic complexity ≤ 20 and ≤ 150 lines for every function, with no per-file exceptions; nesting depth ≤ 4, ≤ 6 parameters, ≤ 500 lines per file (largest app file: 408 lines at 100 columns) | [`eslint.config.mjs`](eslint.config.mjs) |
| Accessibility lint | full `jsx-a11y` recommended set; each exception has a stated reason | [`eslint.config.mjs`](eslint.config.mjs) |
| One format | Prettier (LF, 100 columns) checked in CI; `.editorconfig` and `.gitattributes` match it | [`.prettierrc.json`](.prettierrc.json) |
| Layering | money engine is pure (no React, no Firebase); all Firestore access in `src/lib/db`; one validated server route | [Contributing: where code goes](CONTRIBUTING.md#where-code-goes) |
| Coverage gates | ≥ 90% overall; money engine ≥ 98% lines, 100% functions; AI helpers and pure feature logic have their own gates | [`vitest.config.mts`](vitest.config.mts) |
| Supply chain | `npm audit` (high) in CI, CodeQL, gitleaks over the full history, locked dependency versions | [CI](.github/workflows/ci.yml) · [CodeQL](.github/workflows/codeql.yml) |

New here? [CONTRIBUTING.md](CONTRIBUTING.md) has setup, the checks and the pull-request checklist; [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) applies to every issue and review.

**More:** [engineering log: how it was verified and what we fixed](docs/ENGINEERING_LOG.md) · [submission summary](docs/SUBMISSION.md) · [user guide](docs/USER_GUIDE.md) · [architecture](docs/ARCHITECTURE.md) · [design system](docs/DESIGN_SYSTEM.md) · [deployment](docs/DEPLOYMENT.md) · [prompt log](docs/PROMPT_LOG.md) · [test report and spec → test traceability](docs/TEST_REPORT.md) · [design decisions](docs/DECISIONS.md) · [security model](SECURITY.md) · [accessibility](ACCESSIBILITY.md) · [ADRs](docs/adr/) · [performance](docs/PERFORMANCE.md) · live smoke test: `node scripts/verify-live.mjs` (pages, security headers, 404s, health and AI-route sign-in check).

### Approach and logic (short)
1. **Money is deterministic code.** Integer minor units, the largest-remainder method so splits always add up, per-member join/leave *periods* for the late-joiner rule, then an exact minimum-payments settlement. AI never touches a number ([details](#how-the-money-logic-works)).
2. **Collaboration is real-time and conflict-safe.** Every member's browser listens to Firestore. Each stop and expense carries a `version`, and the security rules reject a stale write, so two people editing at once can't silently overwrite each other.
3. **The server is the source of truth for permissions.** The UI hides what you can't do, and `firestore.rules` refuses it anyway (tested).
4. **AI is an optional helper.** It fills forms from a sentence or a receipt photo, suggests places and answers questions about the trip. The app works fully without it.

### Assumptions
- A trip is small (typically 2–20 people), so the exact settlement search is instant. Above 18 people with a non-zero balance it falls back to greedy, which uses at most n − 1 payments.
- Joining needs only a name: each device gets a Firebase anonymous account. Someone using two devices appears as two members unless the admin merges them by hand.
- "Charged from their join time" uses the expense's date and time. An expense dated before someone joined excludes them unless an admin explicitly includes them (shown with a 🔒).
- Foreign-currency expenses use the exchange rate of the expense date (ECB data), which is saved with the expense so balances never change later.
- Deployment is on **Vercel**, which the problem statement lists as an allowed host (§7), with Firebase for the database and auth.

### Known limitations
- Identity is per device (anonymous Firebase auth). Clearing browser data means re-joining with the code; an admin can re-add or mark the old entry as left.
- The AI rate limit is kept in memory per server instance. It slows abuse but is not a global quota; the providers enforce their own limits behind it.
- The rules don't inspect each participant's `explicit` flag (the rules language can't loop over lists). The money engine drops any unflagged off-trip person, and that is unit-tested, but a member who bypassed the app and wrote to Firestore directly could set the flag; the app offers it only to admins, and every edit is logged with its previous version.
- Any member can edit any expense: the trip is a shared ledger. Edits are version-checked (no silent overwrites) and the activity log keeps the previous version so it can be restored; deleting is admin-only.
- Routing, exchange rates and weather use free public services. When they're down, the app falls back to estimates or manual entry.
- The live site runs on Firebase's free plan. If its daily read quota runs out, data you add still saves and edits still go through (a single version-checked write instead of a transaction), but other people's changes may not appear until the quota resets at midnight Pacific time.
- Automated accessibility checks (axe, Lighthouse) pass; no manual screen-reader audit is claimed.

---

## Contents

0. [For evaluators](#for-evaluators) (evidence per judging parameter)
1. [Features](#features)
2. [How the money logic works](#how-the-money-logic-works) (late joiners, rounding, settlement)
3. [Requirement checklist](#requirement-checklist) (every item of §4 → where it lives)
4. [Edge cases](#edge-cases-5) (every row of §5 → how it's handled → which test proves it)
5. [Extra features](#extra-features)
6. [Tech stack and architecture](#tech-stack-and-architecture)
7. [Run it locally](#run-it-locally) and [environment variables](#environment-variables)
8. [Testing](#testing), [security](#security), [efficiency](#efficiency) and [accessibility](#accessibility)
9. [Screenshots](#screenshots)

---

## Features

| | |
|---|---|
| **Plan** | Multi-stop route (any number of stops). Add, edit, delete, drag to reorder, or insert a stop between two others. Travel mode for every leg: car/cab, bus, train, flight, bike/two-wheeler, walking (+ ferry, metro). Each stop has arrival/departure time, length of stay and notes. Live OpenStreetMap map with each leg drawn in its mode's colour, with real road distance and time. **Suggested times** fill every stop from the travel times, a hint shows when another way to travel is clearly faster, and every leg opens in **Google Maps** for directions. |
| **Collaborate** | Invite by link, 6-letter code, QR code or WhatsApp. Join with just a name (no account). Join time is recorded. Admin and Member roles. The admin chooses whether anyone with the link can join, joins need approval, or the trip is locked. Real-time sync: every change shows up on everyone's screen within a second. **Group chat** with sections (#general, #payments, #travel, plus your own), **private messages** only the two people can read, replies, photos, polls and pinned notes. Shared packing list and to-dos. Activity feed and a personal inbox. |
| **Track** | Add an expense in 3 taps. Title, amount, category, date and time, who paid, who it's split between. Equal, exact, shares or percent splits. Fixed / pre-booked costs. Any currency, converted at that day's rate. Type the expense as a sentence, or scan a receipt. Or **post the bill in the chat**: everyone taps **＋ I had this** with what they had, and it becomes an exact-split expense. Comments on any expense. |
| **Settle** | Running net balance for everyone, plus a **time slider** to see balances at any moment of the trip. **"Why do I owe ₹X?"**: the line-by-line breakdown behind any balance. At the end: total and per-person spend, category chart, day-wise chart, paid vs. consumed, and a **provably minimal** settlement plan. **Pay screen** for each payment (UPI ID, phone if public, open UPI app, QR). The payer taps **I paid** with a note; the receiver confirms with their own note. A read-only summary link for people without the app, personal **spending insights** across trips, and an **AI chat** to ask anything about a trip. **Reminders** reach the payer's inbox. |

---

## How the money logic works

All money logic is deterministic TypeScript in [`src/lib/money/`](src/lib/money). It has no UI or database code and no AI. **92 unit and property-based tests** cover it ([`money.test.ts`](tests/unit/money.test.ts), [`money-edge.test.ts`](tests/unit/money-edge.test.ts), [`money-more.test.ts`](tests/unit/money-more.test.ts)), including the exact §9 scenario.

### 1. Amounts are integers
Every amount is stored in **minor units** (paise, cents) as an integer, so there are no floating-point errors. `₹2,400` is stored as `240000`.

### 2. Late joiners and early leavers ([`eligibility.ts`](src/lib/money/eligibility.ts))
Each member has one or more **periods** `{ joinedAt, leftAt }`. A person can leave and come back, so there can be several.

- A member is *on the trip* at time `t` if `joinedAt ≤ t < leftAt` for one of their periods.
- **Default split = only people on the trip when the expense happened.** Someone who joins on Day 4 is never pre-selected for a Day 1 or Day 2 expense. Someone who left is never pre-selected after they left.
- **The admin can include them anyway.** Ticking an off-trip person marks that share `explicit: true`. The app offers this only to admins and marks it with a 🔒 icon (the security rules can't check per-participant flags; see Known limitations).
- **Safety net:** even if a stale or buggy client sends an off-trip person without the explicit flag, the calculator drops them (`chargeableParticipants`). A late joiner can't be charged by accident.
- The join time is recorded **when they actually join**, or when the admin approves their request.
- **Skipping part of the trip:** members can be marked as skipping a stop. Expenses tagged to that stop leave them out by default.

### 3. Splits and rounding ([`allocate.ts`](src/lib/money/allocate.ts), [`split.ts`](src/lib/money/split.ts))
Equal, shares and percent splits all use the **largest remainder method**:

1. Everyone gets `floor(total × weight / Σweights)`.
2. The few paise left over go one at a time to the largest fractional remainders.
3. Ties go to the earlier person in a fixed order, so the result is the same on every device.

`₹100 ÷ 3 = 33.34 + 33.33 + 33.33`. **The shares always add up exactly to the total.** A property test checks this for random totals up to 10¹² and up to 40 people.

Exact splits are rejected unless they add up to the total. Percent splits must add up to 100%. Foreign-currency expenses are converted using the exchange rate saved on the expense, and the converted shares are re-allocated the same way, so they still add up exactly.

### 4. Balances ([`balances.ts`](src/lib/money/balances.ts))
`net = paid − consumed + settlements sent − settlements received`. The payer's own share is counted in both *paid* and *consumed*, so it cancels out; nobody owes themselves. A property test checks that all balances always sum to exactly 0. Passing `asOf` gives the balance at any moment, which powers the time slider.

### 5. Payments count only once the receiver confirms ([`payments.ts`](src/lib/payments.ts))
A payment is saved as **pending** when the payer taps *I paid*. It moves balances only when the receiver taps *Received* (`countsTowardBalance`). It is confirmed straight away only when the receiver records it themselves, an admin records it for two other people, or the receiver has no app account and so could never confirm. The security rules enforce the same thing: only the receiver (or an admin) can confirm, and only the payer can edit their note. Older payments without a status count as confirmed, so existing trips are unchanged.

### 6. Bills posted in the chat ([`bill.ts`](src/lib/money/bill.ts))
Each person's claim ("I had ₹600") becomes their **exact** share. Whatever nobody claimed is either kept by the payer or shared equally among the claimers with the same largest-remainder rule, so the shares always add up to the bill. The late-joiner rule still applies: someone who wasn't on the trip at the bill's time can only be included by an admin, and is flagged `explicit`.

### 7. Settlement with the fewest payments ([`settle.ts`](src/lib/money/settle.ts))
Settling on **net** balances automatically removes circular debts (A→B→C→A cancels to nothing).

Finding the fewest payments is NP-hard in general. If `n` people have a non-zero balance, the minimum number of payments is

> **n − (the largest number of separate groups whose balances each add up to zero)**

A group of `k` people whose balances add up to zero can always settle with `k − 1` payments, and never fewer. Trips are small, so TripSplit finds the best grouping **exactly**: it computes, for every subset of people, the largest number of zero-sum groups that subset can be split into, in O(2ⁿ·n) time. That is instant for up to 18 people with a balance. Above that it falls back to the standard greedy rule (largest debtor pays largest creditor, at most n − 1 payments).

The usual greedy approach is **not** always optimal, and a test proves the difference. With balances `A +6, B +4, C −4, D −3, E −3`, greedy uses 4 payments; TripSplit uses 3: `C → B 4`, `D → A 3`, `E → A 3`.


### §9 sample scenario: expected numbers (checked by tests)
| | Paid | Consumed | Net |
|---|---:|---:|---:|
| Aman | ₹9,000 | ₹4,100 | **+₹4,900** |
| Riya | ₹2,400 | ₹4,100 | **−₹1,700** |
| Karan | ₹1,200 | ₹4,100 | **−₹2,900** |
| Neha (joined Day 4) | ₹0 | ₹300 | **−₹300** |

**Settlement (3 payments):** Karan → Aman ₹2,900 · Riya → Aman ₹1,700 · Neha → Aman ₹300. Neha is not charged for the Day 2 dinner or the Jaipur hotel.

---

## Requirement checklist

| § | Requirement | Where |
|---|---|---|
| 4.1.1 | Create trip: name, origin, destination, dates, base currency | [`app/new/client.tsx`](src/app/new/client.tsx), `createTrip` in [`ops.ts`](src/lib/db/ops.ts) |
| 4.1.2 | Invite by shareable link or join code | [`invite-dialog.tsx`](src/components/trip/invite-dialog.tsx) (link, 6-char code, QR, WhatsApp), [`/join/[code]`](src/app/join/[code]/client.tsx) |
| 4.1.3 | Join an ongoing trip any time; join time recorded | `joinOpenTrip` / `approveJoin` write `periods[].joinedAt` |
| 4.1.4 | Mark someone as left from a given time | People tab → *Mark as left* (`markLeft`); *Re-join* adds a new period |
| 4.1.5 | Admin and Member roles | `adminUids` + member `role`; admin-only actions enforced in [`firestore.rules`](firestore.rules) |
| 4.1.6 | Everyone sees the same data; changes visible to others | Firestore real-time listeners ([`useTrip.ts`](src/lib/db/useTrip.ts)); real-time sync (the bonus) is implemented |
| 4.2.1 | Origin, destination and any number of stops | [`route-planner.tsx`](src/components/trip/route-planner.tsx) |
| 4.2.2 | Add, remove, edit, reorder, insert in the middle | Drag and drop (dnd-kit) or arrow buttons; *Stop here* on any leg. Positions use fractional indexing (only the moved stop changes) |
| 4.2.3 | Mode for every leg: car/cab, bus, train, flight, bike, walk | Leg selector between stops; stored per pair as `legs/{from}__{to}` |
| 4.2.4 | Arrival/departure, stay duration, notes per stop | [`stop-sheet.tsx`](src/components/trip/stop-sheet.tsx); stay is worked out from arrival and departure |
| 4.2.5 | Route shared by the whole group | Same real-time listeners; changes show for everyone |
| 4.3.1 | Expense: title, amount, category, date, payer, participants | [`expense-sheet.tsx`](src/components/trip/expense-sheet.tsx) |
| 4.3.2 | Equal and exact splits | Plus shares and percent ([`split.ts`](src/lib/money/split.ts)) |
| 4.3.3 | Late-joiner / early-leaver rule; admin may include explicitly | [`eligibility.ts`](src/lib/money/eligibility.ts); off-trip people are greyed out and only the admin is offered the tick (UI-enforced; see Known limitations) |
| 4.3.4 | Fixed costs entered up front with who pays | *Pre-booked / fixed cost* toggle; any date and any participants |
| 4.3.5 | Rounding always sums to the total | Largest remainder method ([`allocate.ts`](src/lib/money/allocate.ts)), property-tested |
| 4.4 | Running net balance at any point in the trip | Balances tab plus the time slider (`computeBalances(…, asOf)`). A payment changes balances once the receiver confirms it |
| 4.5.1 | Total cost and per-person spend | Report tab: summary cards and per-person table |
| 4.5.2 | Category breakdown with chart | Donut chart and legend (Recharts) |
| 4.5.3 | Day-wise spending trend | Bars per day plus a running-total line |
| 4.5.4 | Paid vs. consumed per person | Grouped bar chart plus table |
| 4.5.5 | Minimal settlement plan | Exact minimum-payments algorithm ([`settle.ts`](src/lib/money/settle.ts)) |
| 4.6 | Modern, responsive, mobile-first UI, loading, empty and error states, quick entry | shadcn/ui design system, bottom navigation on mobile, skeleton loaders, empty states on every tab, toasts for errors, offline banner, `N` shortcut, 3-tap expense entry |
| 4.7 | Live public URL plus GitHub | https://tripsplit-gdg.vercel.app · this repo |
| 7 | Deterministic money logic; LLM only suggests | AI only fills in form fields that the user confirms, and writes words for the insights page. Every number comes from `src/lib/money` (and `src/lib/insights.ts`, which uses it) |
| 7 | No committed keys; `.env.example` | [`.env.example`](.env.example); keys are only set in Vercel. AI keys are used only on the server |
| 7 | External API failures handled | Every map, routing, exchange-rate, weather and AI call has a timeout and a fallback (see below) |
| 8 | Pre-filled demo trip | One-click **Try the demo trip** (the §9 scenario) |

---

## Edge cases (§5)

| Scenario | How TripSplit handles it | Proven by |
|---|---|---|
| Person joins mid-trip | Join time recorded; only included by default in expenses at or after it; admin can include them explicitly (🔒) | unit: *late-joiner* tests · e2e: Neha in the §9 scenario |
| Person leaves early | *Mark as left* sets `leftAt`; later expenses leave them out | unit: *someone who left is not active after leaving* |
| Split among only some people | Only selected participants get shares; everyone else's balance is unchanged | unit: *split among only some people affects only those people* |
| Payer is part of the split | Their own share cancels between *paid* and *consumed* | unit: *payer's own share is not owed to themselves* |
| Amounts that don't divide evenly | Largest remainder method; always sums exactly | unit and property: `allocate`, *₹1000 / 3* |
| Circular debts A→B→C→A | Settled on net balances, so the cycle disappears | unit: *circular debts collapse to nothing* |
| Two people editing at the same time | Every stop and expense carries a `version`. An edit commits only if the version hasn't changed since it was opened (Firestore transaction). **Firestore rules require `version` to go up by exactly 1**, so a stale write is rejected on the server too. The second editor sees "someone else edited this" and the first edit is kept. New expenses never conflict (each is its own document). Stop order uses fractional keys, so two people inserting at once never renumber each other's stops. | e2e: *two people editing the same stop at once* |
| New stop added between two stops | Gets a fractional position between its neighbours; the old leg is split in two and both halves keep its travel mode; everyone sees it live | e2e: Ajmer inserted between Jaipur and Pushkar, checked from another user's browser |
| Travel mode changed between two stops | Saved on that leg (`legs/{from}__{to}`); the map line and distance update for everyone | e2e: modes set by Aman, read by Riya |

---

## Extra features

All of these work on the deployed site.

1. **Real-time collaboration.** Live updates for every member, green "online now" dots, and an activity feed of who changed what.
2. **Join approval and lock.** The admin chooses *open*, *approval required* (with a request queue) or *locked*, and can **reset the invite link** so old links stop working.
3. **"Why do I owe ₹X?"** Tap any balance to see every expense and payment behind it, and which expenses someone was *not* charged for because they weren't on the trip.
4. **Balance time-travel slider.** Balances at any hour of the trip.
5. **Provably minimal settlement.** Exact algorithm, not just greedy; a test shows a case where greedy needs 4 payments and TripSplit needs 3.
6. **UPI settle-up.** "Pay with UPI" links and QR codes, filled in with the payee's UPI ID and the exact amount. *Mark as paid* records the payment and updates balances.
7. **Live route map.** OpenStreetMap with numbered stops. Tap a leg to see its travel time, distance and when you leave and arrive. Each leg is coloured and dashed by travel mode, with **real road distance and time** (OSRM) for car, bike and walking, and estimates for train, bus, flight and ferry. Shows the route total.
8. **AI travel suggestions per stop** (the §9 extra): places to see, local food, best time, practical tips, and **stops worth adding on the way** to the next one. Fetched once on request and saved in the trip.
9. **Type an expense as a sentence.** "Riya paid 2400 for dinner, split all" fills the form. Common phrasings are handled by a **built-in parser with no API call**; AI is only used for harder ones.
10. **Receipt scanning.** Photo → amount, merchant, date and category, by a vision model. If AI isn't available, **text recognition runs in the browser** (Tesseract.js).
11. **Multi-currency.** Any currency per expense, rate from that day (ECB data via Frankfurter), saved with the expense so balances never drift; you can type a rate by hand when offline.
12. **More split types.** Shares (2:1:1) and percentages, in addition to equal and exact.
13. **Skip a stop.** Mark who's skipping a stop; expenses tagged to it leave them out by default.
14. **Duplicate warning.** Same amount, same payer, within 12 hours gets a warning before saving.
15. **"Who pays next".** Suggests who should pick up the next bill to even things out.
16. **Group budget.** Progress bar and over-budget warning.
17. **Undo.** Deleted expenses can be restored; the activity log keeps the previous version of edits.
18. **Members without the app.** The admin can add people (e.g. parents) with a join time; they're split with like anyone else.
19. **Weather forecast** for each stop's dates (Open-Meteo).
20. **Export and share.** Settlement summary for WhatsApp, CSV export of every expense and share, and print / save as PDF.
21. **Works offline.** Firestore offline cache: expenses added offline sync when back online, with an offline banner.
22. **Dark mode, keyboard shortcut (`N`), accessible controls** (labels, roles, focus rings, never colour alone).
23. **Mobile-first layout.** Bottom tab bar, slide-in sheets, large touch targets.
24. **Pay screen.** For each payment: the payee's UPI ID with a copy button, their phone number if they made it public (call, WhatsApp, copy), **Pay ₹X in UPI app** (amount filled in), **Open payments app**, and a QR code to scan from another phone.
25. **Payment confirmation with notes on both sides.** The payer taps *I paid* and says what it's for; the receiver gets it in their inbox and taps *Received* (or *Didn't get it*) with their own note. Only confirmed payments change balances.
26. **Phone number privacy.** Each person chooses whether their number is public to the trip or hidden. A hidden number is stored in a private document only its owner can read.
27. **Reminders.** The person who is owed taps **Remind**: the payer gets it in their inbox (and a live pop-up or browser notification) until they pay. At most one reminder per person every 6 hours. WhatsApp is offered too, with the amount, UPI ID and a link back to the trip.
28. **Inbox.** A bell with an unread count: payments to confirm (confirm right there), money sent, received or declined, private messages and replies to you.
29. **Group chat with sections.** #general, #payments and #travel, plus any section anyone adds with **＋** (e.g. #food-spots). Replies quote the original message. Photos are shrunk in the browser. Admins and authors can pin a message to the top of a section.
30. **Private messages.** One-to-one chats that **only the two people can read** (enforced by the security rules, not just hidden in the UI). Tap anyone's name in a group chat, or *Reply privately* on their message, to talk to them alone.
31. **Polls.** Ask the group ("Ajmer or Kishangarh?") in any chat; one vote per person, live results with who voted.
32. **Bills in the chat: who had what.** Post a receipt photo and total (optionally read by the receipt scanner). Everyone taps **＋ I had this** with their amount and items, a bar shows how much is claimed, then one tap turns it into an **exact-split expense**. Each person's row then gets a **Pay** button and a **✓** once the payer confirms they were paid back.
33. **Comments on expenses.** A thread under each expense, with a comment count in the list.
34. **Shared checklist.** Packing list and to-dos for the whole group, live, with who's doing each item and who ticked it.
35. **Add to calendar.** Download the itinerary as an `.ics` file: the whole trip, every stay and every journey with its travel mode.
36. **Read-only summary link.** An admin can share the trip summary (totals, paid vs. consumed, categories, days, settlement) with people who don't use the app, refresh it, or remove it so the link stops working. It contains no chat, phone numbers or UPI IDs.
37. **Spending insights.** Across the trips on your device: your total share, what you spend per day, how you compare with your group's average, your category mix, trip by trip, and your payment notes. All calculated by the app. Press **Show insights** and AI adds tips to spend smarter, a recap of your last trip and ideas for where to go next.
38. **AI chat section.** Each trip has an **AI chat** section laid out like a messenger (on phones it fills the screen, with the trip's sections behind a top-left menu, and *History* / *New chat* buttons; what the AI is sent is behind an ⓘ button): suggested questions when a chat is empty (they disappear once you send), **New chat**, and a **chat history** list (kept on your device, per trip). Replies are rendered as Markdown: **bold**, lists, small headings and **clickable links**, including Google Maps links for places. The app packs a compact summary (route and times, people and join dates, expenses, exact balances and the settle-up plan, plus your own totals from your other trips; no phone numbers, UPI IDs or group chat) and the **last 10 messages** of the open chat. Suggested questions elsewhere (Overview's *AI help*, Analytics, My travels) open the AI chat with the question typed in; *Give me insights on the travels I've done* opens **My travels** and runs the insights. One AI request per question.
39. **Guided tour.** The demo opens with a step-by-step tour that highlights the real buttons and explains each part: overview, route, expenses, balances, chat, analytics, people and AI. Go back, **skip a section**, **jump to any section**, or end it; restart any time with **Guide**. The page stays fully usable during the tour (click the highlighted map's legs, switch tabs, toggle dark mode), and the tour box can be **dragged anywhere** (or moved with the arrow keys).
40. **Example trips.** Four examples on the home page, each your own private copy with a route, expenses, a busy group chat (pinned note, replies, a poll, a bill), a payment waiting for you to confirm and a checklist: the §9 **Rajasthan** trip (late joiner, stop added mid-trip, guided tour), **Goa Beach Week** (5 friends, one leaves early, exact split, an activity for 3 of 5), **Kerala Family Trip** (splits by shares and percent, a late joiner) and **Europe by Rail** (base currency EUR with expenses in CZK and INR). Opening an example again reuses your copy (*Start over* makes a fresh one), and old duplicate copies are hidden from *Your trips*.
41. **Suggested times and directions.** *Suggest times* fills arrive/leave times for every stop from the leave time plus each leg's travel time (rounded to 15 min), keeping stays you planned; nothing changes until you apply. Each leg shows a faster way to travel when there clearly is one (e.g. *Train ≈ 5 h*), and **Directions** opens Google Maps (Google Flights for flights). *Whole route in Google Maps* opens all stops at once. No API key needed.
42. **Notifications.** New inbox items (payments to confirm, confirmations, reminders, private messages and replies) pop up while TripSplit is open, and show as browser notifications when it's in a background tab (after you turn them on in the inbox).
43. **My travels.** Spending insights across all the trips on your device are a section of every trip (no separate page needed): totals, per-day spend, categories, trip by trip, and AI suggestions on request.
44. **Shortest stop order.** When every stop is on the map, TripSplit checks whether visiting the middle stops in another order is shorter (start and end stay fixed). Exact for up to 12 middle stops (Held-Karp dynamic programming), nearest neighbour + 2-opt beyond that. It only speaks up when the saving is real (at least 2 km and 3%), shows the new order and the distance saved, and one tap reorders the route for everyone in a single atomic, version-checked write. [`route-order.ts`](src/lib/route-order.ts), tested against brute force in [`route-order.test.ts`](tests/unit/route-order.test.ts) and end to end in [`round3.spec.ts`](tests/e2e/round3.spec.ts).

### AI, used carefully
- **AI never calculates money.** It only proposes form values, which the user reviews before saving. The split, balance and settlement code never calls AI.
- **Several providers in order:** text uses **Google Gemini** → Groq → Mistral → OpenRouter (free) → Cerebras; vision uses Gemini → Mistral. If a provider hits its rate limit, times out or returns bad JSON, the next one is tried, and a rate-limited provider is paused for its `retry-after` time.
- **Small and cheap:** short prompts, low token limits, JSON mode, replies validated with zod, a per-IP limit, server-side caching, and suggestions saved in Firestore so they're only generated once.
- **Works without AI:** with no keys set, sentences use the built-in parser, receipts use in-browser OCR, and suggestions show a friendly "try later". The rest of the app is unaffected.
- **Trip chat is capped:** the summary is at most ~9,000 characters (trip ~5,500 with the newest expenses kept, other trips' totals ~2,800), only the last 10 messages of the open chat are sent, replies are limited to 900 tokens, and the AI is told to quote the app's amounts, never recalculate them.
- **Insights cost one small call, only when asked.** The page sends a summary of about 250 tokens (no names, phone numbers or chats) and allows at most 380 tokens back. The answer is saved on the device and on the server under a hash of the numbers, so pressing the button again without new spending makes **no new request**.

---

## Tech stack and architecture

| Layer | Choice |
|---|---|
| Framework | **Next.js 16** (App Router), **React 19**, **TypeScript** (strict) |
| UI | **Tailwind CSS v4**, **shadcn/ui** (Base UI), lucide icons, Recharts, react-leaflet, dnd-kit, sonner |
| Data and sync | **Cloud Firestore** (real-time listeners, offline cache, transactions) with security rules |
| Identity | **Firebase Anonymous Auth**: a stable ID per device, nothing to sign up for |
| Maps | OpenStreetMap tiles, Photon / Nominatim search, OSRM routing (all free, no keys) |
| Other APIs | Frankfurter (exchange rates), Open-Meteo (weather), Google Gemini (first) with Groq / Mistral / OpenRouter / Cerebras fallbacks (AI, optional) |
| Hosting | **Vercel** (app and AI API route), **Firebase** (database and auth) |
| Quality | Vitest + fast-check (unit and property tests), Playwright (multi-user end-to-end), ESLint, GitHub Actions CI |

### Open-source libraries used

As the rules ask, these are the open-source packages the app is built on (installed from npm, used through their public APIs; the app's own code is in `src/`):

| Package | Licence | Used for |
|---|---|---|
| next, react, react-dom | MIT | App framework and UI |
| firebase | Apache-2.0 | Firestore database, real-time sync, anonymous auth |
| tailwindcss, tw-animate-css, @tailwindcss/turbopack | MIT | Styling |
| shadcn (with @base-ui/react), class-variance-authority, cn | MIT / Apache-2.0 | UI component primitives: the files in [`src/components/ui/`](src/components/ui) are generated shadcn boilerplate, restyled with our tokens |
| lucide-react | ISC | Icons |
| recharts | MIT | Charts |
| leaflet, react-leaflet | BSD-2-Clause, Hippocratic-2.1 | Map |
| @dnd-kit/core, sortable, utilities | MIT | Drag-and-drop stop reordering |
| fractional-indexing | CC0-1.0 | Stop order keys |
| nanoid | MIT | IDs and join codes |
| qrcode.react | ISC | QR codes (invite, UPI) |
| sonner | MIT | Toast messages |
| zod | MIT | Validating AI replies and API input |
| jose | MIT | Verifying Firebase ID tokens on the AI route |
| tesseract.js | Apache-2.0 | In-browser receipt OCR fallback |
| next-themes, server-only | MIT | Dark mode, keeping server code out of the browser |
| react-markdown, remark-gfm | MIT | Rendering AI answers as safe Markdown (raw HTML skipped) |
| vitest, @vitest/coverage-v8, fast-check, @playwright/test, @axe-core/playwright, eslint, typescript | MIT / Apache-2.0 / MPL-2.0 | Tests, coverage, accessibility scans and tooling |

Free external services: OpenStreetMap tiles, Photon / Nominatim (search), OSRM (routing), Frankfurter (exchange rates), Open-Meteo (weather), and optional AI providers (Gemini first, then Groq, Mistral, OpenRouter, Cerebras).

```mermaid
flowchart LR
  subgraph Browser["Each member's browser"]
    UI["Next.js UI<br/>(tabs, sheets, charts, map)"] --> ENG["Money engine<br/>src/lib/money (pure TS)"]
    UI <--> FS[(Firestore SDK<br/>offline cache)]
  end
  FS <-->|real-time sync| DB[(Cloud Firestore<br/>+ security rules)]
  UI -->|suggestions only| API["/api/ai/[task]<br/>(Vercel server)"]
  API --> P1[Gemini] --> P2[Groq] --> P3[Mistral] --> P4[OpenRouter] --> P5[Cerebras]
  UI --> OSM["OSM tiles · Photon · OSRM"] & FX[Frankfurter] & WX[Open-Meteo]
```

**Data model** (`trips/{tripId}/…`): `members` (role, join/leave periods, UPI ID) · `stops` (position, times, notes, `skippedBy`, `version`) · `legs` (`{from}__{to}`, mode, distance, geometry) · `expenses` (amount in minor units, currency, `fxRate`, split type, participants with `explicit` flags, `version`, soft delete) · `settlements` (status, both notes) · `activity` · `joinRequests` · `ai` (cached suggestions) · `channels` (custom chat sections) · `messages` (group or private; text, photo, poll with votes, bill with claims) · `checklist` · `reminders` (who owes whom, amount, when). `joinCodes/{code}` lets someone look up a trip from its code before they're a member. `publicReports/{id}` holds read-only summaries an admin chose to share. `users/{uid}` is private to its owner (a hidden phone number).

**Security** ([`firestore.rules`](firestore.rules)):
- Only members can read a trip.
- Only admins can change settings, roles and members, or approve requests.
- A non-member can add **only themselves**, and only to an *open* trip.
- Amounts must be positive integers.
- Edits must increase `version` by exactly 1.
- A closed trip rejects new or edited expenses.
- Only the receiver of a payment (or an admin) can confirm it.
- Private messages can only be read by the two people in them; members may change only their own vote or claim on a message.
- `users/{uid}` can only be read and written by that user. Read-only report links can be published or removed only by an admin of the trip. Reminders can only be created as yourself, with a positive whole amount and no extra fields. Demo messages "from" the sample friends can only be written by the admin of a demo trip.

---

## Run it locally

```bash
git clone https://github.com/AnshOP2008/tripsplit && cd tripsplit
npm install
cp .env.example .env.local   # fill in the Firebase web config (AI keys are optional)
npm run dev                  # http://localhost:3000
```

Firebase setup (one time):
1. Create a Firebase project and add a **Web app**. Copy its config into `.env.local`.
2. Authentication → Sign-in method → enable **Anonymous**.
3. Create a **Firestore** database. Publish the rules: `npx firebase-tools deploy --only firestore:rules --project <your-project-id>`.

Deploy: import the repo in Vercel and add the same variables. That's all; there's no server to manage.

## Environment variables

| Variable | Required | What it's for |
|---|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `…_AUTH_DOMAIN`, `…_PROJECT_ID`, `…_STORAGE_BUCKET`, `…_MESSAGING_SENDER_ID`, `…_APP_ID` | yes | Firebase web app config (identifies the project to the browser; access is controlled by the security rules) |
| `GROQ_API_KEY` | no | Backup for text AI |
| `GEMINI_API_KEY` | no | First choice for all AI: text (sentence → expense, suggestions, chat, insights) and receipt scanning (vision) |
| `MISTRAL_API_KEY` | no | Backup for text and vision |
| `OPENROUTER_API_KEY` | no | Backup for text (free models) |
| `CEREBRAS_API_KEY` | no | Backup for text |

See [`.env.example`](.env.example). No secrets are committed.

## Testing

```bash
npm test            # 413 unit, property-based and component tests (Markdown XSS safety, UI accessibility, money engine, payments, bills, calendar, insights, route suggestions, AI context, AI route guards, security headers, time zones, geo, money input, sentence parser)
npm run coverage    # same, with a coverage report and thresholds
npm run test:rules:emu  # 16 Firestore security-rules tests in the emulators (needs Java)
npm run e2e         # Playwright: 14 multi-user tests + 4 accessibility scans (needs a running app)
npm run lint && npm run typecheck && npm run build
```

- **Unit and property tests** (`tests/unit/money.test.ts`):
  - Splits always sum to the total.
  - Balances always sum to zero.
  - Settlement always clears every balance with at most n − 1 payments and never more than greedy.
  - The result doesn't depend on input order.
  - Late-joiner and early-leaver rules, including leaving and re-joining.
  - The §9 numbers, line by line.
- **End-to-end** (`tests/e2e/scenario.spec.ts`). Four separate browsers play Aman, Riya, Karan (on a phone viewport) and Neha. Together they:
  - Create the trip and route, and set travel modes.
  - Join by code.
  - Add expenses, checking they show up live on the other users' screens.
  - Insert Ajmer mid-route.
  - Let Neha join late.
  - Close the trip and check the 3-payment settlement.

  A second test opens the same stop in two browsers at once and checks that the second save is refused, the user is told, and no data is lost.
- **End-to-end, new features** (`tests/e2e/features.spec.ts`):
  - Payment: *I paid* stays pending and doesn't change balances; the receiver confirms from the inbox; both notes show.
  - Chat with 3 users: group sections, replies, a custom section, a photo, and a private message that the third person can't see anywhere.
  - Bill in the chat: two people claim, it becomes an exact-split expense, one pays back and gets the ✓; a poll; an expense comment.
  - Checklist live between users, the `.ics` download, and the read-only link opening for a stranger and dying when removed.
  - Insights with the AI mocked: no request until the button is pressed, no other people's names sent, and no second request for the same data.
- **End-to-end, round 3** (`tests/e2e/round3.spec.ts`):
  - Reminder: the receiver taps *Remind*, the payer sees a live pop-up and an inbox item; a second tap is throttled; the reminder clears once the payer pays.
  - Demo and tour: seeded chat and pending payment; Next, Back, *Skip section*, *Jump to section* and *End tour*; it stays closed after a reload and *Guide* restarts it.
  - Suggested times applied to every stop, Google Maps links, and the AI chat with the AI mocked: a prompt from Analytics arrives typed in, replies render as Markdown (bold, list, link in a new tab), the summary has the exact settle-up amounts and no phone numbers, history is sent, *New chat* starts clean, and old chats reopen from the history after a reload.
  - Example trips: four on the home page, the Goa copy opens without the tour, has its chat and people, is reused on the next click (and *Start over* doesn't list it twice), and Overview's prompts open the AI chat; *My travels* shows the insights with each example once.
  - Phone: the AI chat fills the screen; the ⓘ note, chat history and the top-left section menu work.
- **Local testing without touching the live project:** `npm run emulators` (Firebase Auth + Firestore emulators with the real security rules; needs Java) and `npm run dev:emu` (port 3100). Then `E2E_BASE_URL=http://localhost:3100 npm run e2e`.
- **Security rules** (`tests/rules/firestore.rules.test.ts`, 16 tests, real `firestore.rules` in the emulator): strangers can't read trips or list join codes; a joiner can't backdate their join time or make themselves admin; members can't change settings, mark others as left, delete expenses or rewrite who created one; stale edits (version not +1) are refused; only the receiver confirms a payment; private messages are unreadable by a third member; votes are your own; a closed trip takes no new expenses; shared report links can't be listed.
- **Accessibility** (`tests/e2e/a11y.spec.ts`): axe-core on the home page and all 9 trip screens, light and dark, desktop and phone: 0 violations.
- **API guards** (`tests/unit/ai-route.test.ts`): 401 without a valid sign-in, 404 for unknown tasks, 400 with field names for bad input, 429 after 8 requests a minute.
- **CI** ([`ci.yml`](.github/workflows/ci.yml)) runs four jobs on every push: *secrets* (gitleaks over the full git history), *check* (lint, Prettier format check, strict type check, unit tests with coverage thresholds, `npm audit`, production build), *security-rules* (16 rules tests in the Firebase emulators), and *e2e* (all 20 Playwright tests, multi-user and axe, against a production build on the emulators, AI mocked). [`codeql.yml`](.github/workflows/codeql.yml) runs GitHub CodeQL (security-extended queries) on every push and weekly, and [`dependabot.yml`](.github/dependabot.yml) watches npm packages and Actions weekly (update PRs are capped at 0 so the repository keeps one branch; `npm audit` gates every push).

## Security

Full threat model and rules in [`SECURITY.md`](SECURITY.md). In short:

- **Server-enforced permissions.** [`firestore.rules`](firestore.rules): only members read a trip; admin-only settings, roles and member changes; a joiner's `joinedAt` must be "now" (checked against the server clock) so nobody can backdate a join; edits must raise `version` by exactly 1; amounts are positive integers; `createdBy` can't be rewritten; only the receiver confirms a payment; DMs readable only by their two people; join codes and shared reports can be fetched by exact ID but never listed. **14 emulator tests** prove these.
- **AI endpoint.** Requires a Firebase ID token verified against Google's public keys ([`verify-user.ts`](src/lib/ai/verify-user.ts)); zod schemas on every input and every AI reply; 400 for bad input, 401 without sign-in, 429 above 8 requests/min per user, 20 per IP, 150 per user per day or 120/min per instance (limiter memory is bounded, [`rate-limit.test.ts`](tests/unit/rate-limit.test.ts)); provider errors are never echoed to the client. AI keys exist only on the server.
- **Prompt injection.** AI replies are never trusted: the model can only return JSON that is validated and then shown to the user to confirm. It can't write to the database or change any amount.
- **Browser.** CSP (`default-src 'self'`, allow-listed `connect-src`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri`/`form-action 'self'`), HSTS, `X-Frame-Options: DENY`, nosniff, strict referrer policy and a Permissions-Policy, set in [`next.config.ts`](next.config.ts) and checked by a unit test. AI replies render as Markdown with **raw HTML disabled**, and links open with `rel="noopener noreferrer"`.
- **Privacy.** Hidden phone numbers live in `users/{uid}`, readable only by their owner. The AI never gets phone numbers, UPI IDs or the group chat. The read-only summary link contains no personal contact data.
- **Supply chain.** `npm audit --omit=dev`: 0 vulnerabilities (checked in CI). No secrets in the repo or its history; `.env.example` lists every variable.

## Efficiency

- **Algorithms.** Splits run in O(people); balances in O(expenses × participants); the exact settlement in O(2ⁿ·n) over the people with a non-zero balance (instant for n ≤ 18), and greedy O(n log n) above that. All of it is integer arithmetic.
- **Network.** Pages are prerendered and served from Vercel's CDN; fonts are self-hosted with `next/font`. Live updates come from Firestore listeners (no polling), with an offline cache so revisits read from disk. Route geometry and AI suggestions are saved in Firestore, so they're computed once per trip.
- **Lazy loading.** The Leaflet map loads with `next/dynamic` only on the screens that show it; tesseract.js (receipt OCR) is imported only if AI can't read a receipt.
- **AI cost.** One request per user action, never in the background. Small `max_tokens`, JSON mode, a server cache (24 h) plus a cache on the device and in Firestore, and capped input (≤ 9,000 characters, last 10 messages). Google **Gemini** is the first choice, and other providers are only fallbacks.
- **Uploads.** Photos are resized and compressed in the browser (≤ 300 KB) before they're stored or sent.

## Accessibility

- **Automated:** [`tests/e2e/a11y.spec.ts`](tests/e2e/a11y.spec.ts) runs axe-core with the WCAG 2.0/2.1/2.2 A and AA rule sets on the home page and all 9 trip screens, in light and dark mode, at desktop and phone sizes. The test fails on any violation.
- **Keyboard:** a *Skip to content* link, landmarks (`header`, `nav`, `main`), visible focus rings in both themes, keyboard-operable dialogs, sheets, drag-and-drop alternatives (up/down buttons) and the guided tour (arrow keys move it).
- **Screen readers:** every icon-only button has a label; charts come with a text table (per person, per category); live balances use text and signs (+/−), not only colour.
- **Comfort:** tap targets of at least 40 px, `prefers-reduced-motion` turns animations off, both themes meet AA contrast, and the layout works from 390 px phones to wide desktops.

## Screenshots

Every screen ships in light and dark mode and is built mobile-first (390 px phones up to 1280 px+ desktops).

**Design system.** One set of tokens in [`src/app/globals.css`](src/app/globals.css): a neo-brutalist style (2 px ink borders, hard offset shadows, 10 px radius) on a lime `#C6F432` + coral `#FF5C39` palette, Poppins for headings and Inter (tabular figures) for text and money. Expense categories and travel modes each have one icon and one colour token, used the same way in chips, lists, charts and map lines (flights dotted and curved, bike dashed, walking dotted). Light mode uses a soft gradient background and dark mode a bandhani dot pattern. Focus rings are always visible, tap targets are at least 40 px, and animations turn off with `prefers-reduced-motion`.

### Desktop

| Light | Dark |
|---|---|
| ![Landing, light](docs/screenshots/light-landing.webp) | ![Landing, dark](docs/screenshots/dark-landing.webp) |
| ![Guided tour on the demo trip, light](docs/screenshots/light-tour.webp) | ![Guided tour on the demo trip, dark](docs/screenshots/dark-tour.webp) |
| ![Overview, light](docs/screenshots/light-overview.webp) | ![Overview, dark](docs/screenshots/dark-overview.webp) |
| ![Route planner, light](docs/screenshots/light-route.webp) | ![Route planner, dark](docs/screenshots/dark-route.webp) |
| ![Add expense, light](docs/screenshots/light-add-expense.webp) | ![Add expense, dark](docs/screenshots/dark-add-expense.webp) |
| ![Expenses, light](docs/screenshots/light-expenses.webp) | ![Expenses, dark](docs/screenshots/dark-expenses.webp) |
| ![Balances, light](docs/screenshots/light-balances.webp) | ![Balances, dark](docs/screenshots/dark-balances.webp) |
| ![Analytics and settlement, light](docs/screenshots/light-report.webp) | ![Analytics and settlement, dark](docs/screenshots/dark-report.webp) |
| ![Settings with invite QR, light](docs/screenshots/light-people.webp) | ![Settings with invite QR, dark](docs/screenshots/dark-people.webp) |
| ![Group chat with a poll, light](docs/screenshots/light-chat.webp) | ![Group chat with a poll, dark](docs/screenshots/dark-chat.webp) |
| ![Spending insights, light](docs/screenshots/light-insights.webp) | ![Spending insights, dark](docs/screenshots/dark-insights.webp) |

### Mobile

| Overview | Route | Add expense | Expenses | Balances | Chat |
|---|---|---|---|---|---|
| ![](docs/screenshots/light-mobile-overview.webp) | ![](docs/screenshots/light-mobile-route.webp) | ![](docs/screenshots/light-mobile-add-expense.webp) | ![](docs/screenshots/light-mobile-expenses.webp) | ![](docs/screenshots/light-mobile-balances.webp) | ![](docs/screenshots/light-mobile-chat.webp) |
| ![](docs/screenshots/dark-mobile-overview.webp) | ![](docs/screenshots/dark-mobile-route.webp) | ![](docs/screenshots/dark-mobile-add-expense.webp) | ![](docs/screenshots/dark-mobile-expenses.webp) | ![](docs/screenshots/dark-mobile-balances.webp) | ![](docs/screenshots/dark-mobile-chat.webp) |

Regenerate them with `node scripts/screenshots.mjs` (uses the live site by default, or pass a URL).
