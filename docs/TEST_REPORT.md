# Test report

Last full run: **8 Dec 2026**. Every number below comes from an actual run; the commands to reproduce each are in the last section.

## Summary

| Suite | Tests | Where it ran | Result |
|---|---:|---|---|
| Unit, property-based and component (Vitest + fast-check + Testing Library) | 279 | Local and GitHub Actions CI | All pass |
| Coverage of the pure logic (`npm run coverage`) | — | Local and CI (fails below 90%) | 96.5% statements (15 pure-logic modules), 97.0% lines; money engine 100% lines, 100% functions |
| Firestore security rules (`tests/rules`) | 16 | Firebase emulators, locally and in CI | All pass |
| End-to-end, multi-user (Playwright) | 14 | GitHub Actions CI (production build on the emulators), locally, **and the live site** after every deploy | 14/14 in CI and on the live site |
| Accessibility (axe-core in Playwright) | 4 runs × 10 screens | CI, emulators and **the live site** | 0 violations in light/dark × desktop/phone |
| Live smoke test (`scripts/verify-live.mjs`) | 14 checks | Live site | All pass |
| Lighthouse (live site) | — | Desktop and mobile | Desktop 99/100/100/100; mobile 89–92/100/100/100 (perf/a11y/best practices/SEO) |

## Requirements traceability: spec → test

| Spec item | Proven by (test name) | File |
|---|---|---|
| §4.1.2–4.1.3 Invite and join, join time recorded | *PDF §9 scenario…* (Neha joins by code on Day 4); *approval-required trip: request, admin approves…; locked trip refuses* | `tests/e2e/scenario.spec.ts` |
| §4.1.3 Join time can't be faked | *a joiner cannot backdate their join time* | `tests/rules/firestore.rules.test.ts` |
| §4.1.4 Mark as left | *someone who left is not active after leaving (leftAt is exclusive)*; *supports leaving and re-joining* | `src/lib/money/money.test.ts` |
| §4.1.5 Admin and Member roles | *a member cannot change trip settings or close the trip*; *a member cannot mark someone else as left or change their role; the admin can* | `tests/rules/…` |
| §4.1.6 / §4.2.5 Everyone sees the same data, live | *PDF §9 scenario…* (four browsers, changes checked on the others' screens) | `tests/e2e/scenario.spec.ts` |
| §4.2.1–4.2.2 Many stops; insert mid-route | *PDF §9 scenario…* (Ajmer inserted between Jaipur and Pushkar, seen by another user) | `tests/e2e/scenario.spec.ts` |
| §4.2.3 Mode per leg | *PDF §9 scenario…* (train, cab, bus set by Aman, read by Riya); *legs need a supported travel mode* | e2e + rules |
| §4.2.4 Times and stay per stop | *route: suggested times fill every stop…* | `tests/e2e/round3.spec.ts` |
| §4.3.1 Expense fields | *PDF §9 scenario…*; *amounts must be positive whole minor units* | e2e + rules |
| §4.3.2 Equal and exact splits | *equal split with uneven division sums exactly (₹1000 / 3)*; *exact amounts must add up to the total*; *shares and percent splits* | `money.test.ts` |
| §4.3.3 Late-joiner rule; admin may include | *a Day-4 joiner is not active on Day 2*; *default participants only include people on the trip at that time*; *a late joiner sent by a stale client is still NOT charged (safety net)*; *admin can explicitly include a late joiner in an earlier expense* | `money.test.ts` |
| §4.3.4 Fixed costs up front | *Neha is not charged for the Day-2 dinner or the Jaipur hotel* (the hotel is the pre-booked cost) | `money.test.ts` |
| §4.3.5 Rounding adds up exactly | *splits ₹100 three ways into 33.34 / 33.33 / 33.33 that sum exactly*; *property: parts always sum to the total…*; *foreign currency: converted shares still sum to the converted total* | `money.test.ts` |
| §4.4 Running balances | *property: nets always sum to zero*; *as-of time travel only counts earlier expenses*; *explains a balance line by line and ends at the net* | `money.test.ts` |
| §4.5.1–4.5.4 Report | *per-person totals*; *category and day breakdowns add up to the total* | `money.test.ts` |
| §4.5.5 Minimal settlement | *minimal settlement: 3 payments, all to Aman*; *beats the greedy approach when a zero-sum subgroup exists (3 payments instead of 4)*; *property: transfers settle everyone exactly, with at most n−1 payments…* | `money.test.ts` |
| §5 Joins mid-trip / leaves early | see §4.3.3 and §4.1.4 rows | — |
| §5 Split among only some | *split among only some people affects only those people* | `money.test.ts` |
| §5 Payer is in the split | *payer's own share is not owed to themselves* | `money.test.ts` |
| §5 Uneven division | *equal split with uneven division sums exactly (₹1000 / 3)* | `money.test.ts` |
| §5 Circular debts | *circular debts A→B→C→A collapse to nothing* | `money.test.ts` |
| §5 Two people editing at once | *two people editing the same stop at once: one save wins, the other is told, nothing is lost*; *a stale edit (version not bumped by exactly 1) is rejected* | e2e + rules |
| §5 New stop between two stops | *PDF §9 scenario…* (Ajmer) | e2e |
| §5 Travel mode changed | *PDF §9 scenario…* (modes read back by another user) | e2e |
| §7 AI never computes money; works without AI | *insights: exact numbers from this device's trips; AI only on click, mocked here*; *route: … AI trip chat sends context and history* (amounts come from the app); *returns null when it isn't confident…* | e2e + `tests/unit/helpers.test.ts` |
| §7 External API failures handled | AI route: *rejects invalid input with 400…*, *rate-limits each user…* | `tests/unit/ai-route.test.ts` |
| §9 Sample scenario | *PDF §9 scenario: multi-stop route, late joiner, live sync, minimal settlement* (e2e) and *Neha is not charged…* / *minimal settlement: 3 payments, all to Aman* (unit) | both |

## What is not covered by automated tests (honest limits)

- **Real AI replies.** AI calls are mocked in tests to save quota. A real call was checked by hand on the live site on 8 Dec: the AI chat answered, and `POST /api/ai/chat` returned 200 with a verified sign-in.
- **Receipt OCR quality.** It depends on the photo and the provider. The fallback path (in-browser Tesseract) is not exercised in CI.
- **Screen readers.** The axe and Lighthouse checks are automated. No manual NVDA or VoiceOver pass is claimed.
- **Third-party services.** OSRM routing, exchange rates and weather are live services. Their failure paths fall back to estimates or manual entry, and are covered by code review rather than tests.
- **Load.** Trips are small groups. No load test was run beyond the exact-settlement cap (instant up to 18 people with a balance; greedy above that, tested with 30 people).

## Reproduce

```bash
npm test                    # 279 unit, property and component tests
npm run coverage            # with the coverage table and thresholds
npm run test:rules:emu      # 16 rules tests (starts the Firebase emulators; needs Java)
npm run emulators & npm run dev:emu
E2E_BASE_URL=http://localhost:3100 npx playwright test          # 18 e2e incl. axe, on the emulators
E2E_BASE_URL=https://tripsplit-gdg.vercel.app npx playwright test   # the same against the live site
node scripts/verify-live.mjs                                    # 14 live smoke checks
```
