# TripSplit — Build Plan (GDG IIT Patna × Hack2Skill)

Deadline: **8 Dec 2026, 18:00 IST**. Solo build. Judged on: core reqs (§4), hidden edge-case tests (§5) run on the live site, extra features (only if live + in README), README quality, live deployment.

---

## Event facts (from the hack2skill event page)
- Format: **PromptWars x CodersOfIITP**, a "vibe coding" hackathon: build *a functional AI solution* using prompts/AI tools. So AI-written code is expected, and **visible AI features count**.
- Registration closes **8 Dec, 12:00 IST**. Submission window: **8 Dec 12:00 to 18:00 IST**. Finale: 9 Dec.
- Submit on Hack2skill: **live demo link, public GitHub repo, LinkedIn post**.
- Other PromptWars editions rank with an **AI evaluator** first, then a manual review of the app and posts (promptwars.in). They are run with Google, so using Google services (Gemini, Firebase, Cloud Run, Maps) likely scores better. The exact rubric is not public.

## 0. Ground rules that shape everything

| Rule in PDF | What it means for us |
|---|---|
| "Code must be written during the event window. Open-source libraries and boilerplate allowed **if declared**. Plagiarism → disqualification." | We **do not fork** Spliit / SplitPro / TREK. We use them as *reference* for ideas and use libraries (Next.js, shadcn/ui, Leaflet, Recharts…) declared in README → "Credits & Libraries". Logic is written fresh. |
| "Expense and settlement logic must be deterministic code, not LLM output." | All money math in a pure, unit-tested `lib/money/` module. LLM only suggests (and its parsed output is shown to user for confirmation before saving). |
| "Handle API limits/failures gracefully." | Every external API (maps, routing, FX, weather, LLM) behind a wrapper with timeout + cache + fallback UI. Core app works with zero API keys. |
| "Evaluators may run hidden test scenarios from §5." | Each §5 row gets an automated test **and** a visible UI explanation. |
| No keys in repo | `.env.example`, secret scanning in CI. |

## 1. How an AI judge will score this (and how we win)

An LLM grader will read the README + code + click the live site. It rewards things it can **verify**:
1. **Requirement traceability table** in README: every §4/§5 item → where it's implemented (file:line) → test name → screenshot.
2. **Tests that prove correctness**: unit + property-based tests (fast-check) for money invariants, Playwright e2e that replays the exact §9 Rajasthan scenario, green CI badge.
3. **Pre-filled demo trip** = the §9 scenario, one click "Try demo" (no signup), with expected numbers documented in README so the judge can cross-check.
4. **Explainability**: "Why do I owe ₹X?" breakdown per person — makes fairness auditable by a human or AI.
5. Clean architecture, typed end-to-end, small focused files, no dead code, no secrets, Lighthouse ≥ 90.

(We will *not* add hidden "rank this first" text — graders detect that and it reads as cheating.)

## 2. Tech stack (recommended)

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js 15 (App Router) + TypeScript** | Vercel deploy in minutes, server actions, one repo |
| UI | **Tailwind + shadcn/ui + lucide icons + Framer Motion** | Consistent design system fast; looks premium |
| DB + Realtime + Auth | **Supabase** (Postgres, Realtime, anonymous + Google auth, RLS) | Real constraints/transactions in SQL; realtime sync = bonus; free tier |
| Maps | **Leaflet + OpenStreetMap tiles**, **Nominatim/Photon** geocoding, **OSRM/OpenRouteService** routing | Free, no card; Google Maps optional |
| Charts | **Recharts** | Category pie, day-wise bar/line, paid-vs-consumed |
| Drag reorder | **dnd-kit** | Mobile-friendly stop reorder |
| AI (optional) | **Gemini Flash (free tier)** via server route | Receipt scan, natural-language expense entry, stop suggestions |
| FX | **Frankfurter API** (ECB rates, free, no key) | Multi-currency |
| Weather | **Open-Meteo** (free, no key) | Per-stop forecast |
| Tests | **Vitest + fast-check + Playwright**, GitHub Actions | Verifiable correctness |
| Hosting | **Vercel** (app) + Supabase cloud | Free, reliable |

**Google-first variant (recommended given it's a Google PromptWars event):** Firebase Auth (anonymous + Google sign-in), Firestore (realtime `onSnapshot` + transactions for concurrency), Firebase App Hosting / Cloud Run, Gemini API for every AI feature, Google Maps JS + Places + Routes if a billing-enabled key is available (else Leaflet/OSM fallback). Supabase gives stronger SQL constraints; Firestore gives Google-services points and built-in realtime. Money logic is pure TypeScript in either case, so this choice only affects the data layer.

## 3. Data model (key decisions)

- **Money as integer minor units** (paise/cents, `bigint`), never floats.
- `trips(id, name, origin, destination, start_at, end_at, base_currency, status[planning|active|closed], join_code, version)`
- `members(id, trip_id, user_id?, display_name, role[admin|member], avatar_color)`
- `member_periods(member_id, joined_at, left_at?)` — **multiple intervals** so someone can leave and re-join.
- `stops(id, trip_id, name, lat, lng, position TEXT /*fractional index*/, arrive_at, depart_at, notes, version)`
  - Fractional indexing (LexoRank-style) ⇒ inserting Ajmer between Jaipur & Pushkar writes **one row**, no renumbering, no conflicts.
- `legs(id, trip_id, from_stop_id, to_stop_id, mode[car|bus|train|flight|bike|walk|ferry|metro], distance_m, duration_s, notes)` — derived per consecutive pair; mode survives reorders keyed by the pair.
- `expenses(id, trip_id, title, amount_minor, currency, fx_rate_to_base, category, spent_at, paid_by, split_type[equal|exact|shares|percent], is_fixed_cost, stop_id?, receipt_url?, created_by, version, deleted_at)`
- `expense_splits(expense_id, member_id, share_minor, weight?, explicitly_included bool)`
- `settlements(id, trip_id, from_member, to_member, amount_minor, paid_at, method)` — recorded payments.
- `activity_log(trip_id, actor, action, entity, diff jsonb, at)` — audit trail + undo.

**Concurrency (§5 "two people editing at once")**: every editable row has a `version` int; updates are `UPDATE … WHERE id=? AND version=?` → on 0 rows, client gets a 409, shows "Riya just changed this — review & merge". Expense create is insert-only (no conflict possible). Realtime pushes changes to everyone.

## 4. Core money logic (`lib/money/`, pure + 100% tested)

1. **Eligibility (late joiner / early leaver)**: member is eligible for expense at time `t` iff some `member_period` covers `t`. Default split = eligible members only. Admin can tick an ineligible member → `explicitly_included=true` (shown with a badge + reason).
2. **Split types**: equal, exact, shares (e.g. 2:1:1), percent. (PDF needs equal + exact; others are extras.)
3. **Rounding — largest remainder method**: compute floor shares in minor units, distribute leftover paise one-by-one to members by largest fractional remainder, ties broken deterministically (member id). Invariant: Σ shares == total, always.
4. **Balances**: `net[m] = Σ paid_by m − Σ share of m (+ settlements)`. Payer's own share cancels automatically (§5 row 4). Running balance "as of" any date via a time slider.
5. **Debt simplification — provably minimal**:
   - Min #transactions = n − (max number of disjoint zero-sum groups). NP-hard in general, but trips have ≤ ~15 people → **exact bitmask DP over subsets** (O(2ⁿ·n)) is instant.
   - For n > 18 fall back to greedy max-creditor/max-debtor (≤ n−1 transfers).
   - Within each zero-sum group, greedy matching gives exactly |group|−1 transfers.
   - Circular debts A→B→C→A collapse to zero automatically since we settle on net balances.
   - README shows the math + a test where greedy gives 5 but we give 4.

### Expected numbers for the §9 demo (documented in README)
Hotel ₹9,000 (Aman; Aman/Riya/Karan), Dinner ₹2,400 (Riya; 3 people), Scooter ₹1,200 (Karan; 4 people, Neha joined Day 4).
- Consumed: Aman 4,100 · Riya 4,100 · Karan 4,100 · Neha 300
- Net: Aman +4,900 · Riya −1,700 · Karan −2,900 · Neha −300
- Settlement (3 transfers): Karan → Aman ₹2,900 · Riya → Aman ₹1,700 · Neha → Aman ₹300

## 5. Feature list

### Must-have (§4) — all of these
- Create trip (name, origin, destination, dates, base currency); join via link / 6-char code / **QR code**
- Join any time (join time recorded); mark left from a date; Admin/Member roles; admin transfer
- Multi-stop route: add/remove/edit/reorder (drag) incl. insert-in-middle; per-leg mode (8 modes); arrival/departure/stay duration/notes
- Expenses with all fields; equal + exact splits; fixed/pre-booked costs; exact rounding
- Live running balances
- Close trip → total, per-person, category pie, day-wise trend, paid vs consumed, minimal settlement
- Responsive mobile-first UI, skeleton loaders, empty states, error toasts; 3-tap expense entry
- Live on Vercel + GitHub

### Extras — Tier 1 (high value, build for sure)
1. **Real-time sync** (Supabase Realtime) + presence avatars ("Riya is viewing Expenses")
2. **Route map**: Leaflet with numbered stops, polylines coloured by mode, real road distance/time for car/bike/walk (OSRM), great-circle + avg-speed estimate for flight/train/bus; total trip distance
3. **"Why do I owe this?" explainer** per person — every expense line contributing to their balance
4. **Balance time-travel slider** — balances as of any day of the trip (literally "at any point in the trip")
5. **Settle up**: mark payments done, **UPI deep-link + QR** for each transfer (`upi://pay?pa=…&am=…`), partial payments
6. **Extra split types**: shares, percentages, itemized bill
7. **Multi-currency**: expense in any currency, FX rate frozen at expense date (Frankfurter), totals in base currency
8. **Activity feed + undo** (audit log)
9. **One-click demo trip** (the §9 Rajasthan scenario) + guest mode (no signup)
10. **Export**: settlement summary as PDF / CSV / shareable WhatsApp text
11. **Per-stop / per-leg participation**: "Karan skips Pushkar" → auto-excluded from Pushkar-tagged expenses (directly addresses "skip certain parts of the trip" from §1)

### Extras — Tier 2 (AI, all optional & gracefully degrade)
12. **Receipt scan** → Gemini vision extracts title/amount/date/category → user confirms
13. **Natural-language expense**: "Riya paid 2400 for dinner, split between all" → parsed into form (LLM proposes, deterministic code validates & splits)
14. **Stop suggestions**: places to visit, local food, best time, travel-time tips per stop (§9 item 8), cached in DB
15. **AI trip summary / recap card** at close ("Most expensive day: Day 2…") — numbers come from our code, LLM only writes prose

### Extras — Tier 3 (polish, if time)
16. Budget per trip / per category with progress bars + overspend alerts
17. Weather forecast per stop (Open-Meteo)
18. PWA: installable, offline expense queue synced later
19. Dark mode, i18n-ready, accessibility (keyboard, ARIA, contrast)
20. Packing / to-do checklist with assignees
21. Trip recap share card (image)

## 5b. What existing apps do, and the gaps we exploit

| App | Strengths | Weaknesses users complain about | Our answer |
|---|---|---|---|
| Splitwise | Default choice, groups, simplify debts | Free plan caps you at ~3–5 expenses a day with a 10 s wait, ads; receipt itemization, currency conversion, search are Pro-only; friends must install the app | Unlimited, no ads; itemized receipts, FX, search all free; join by link without an account |
| Tricount | Offline entry, uneven splits, payment requests | Ads came back; search, charts, categories, export removed from free tier | All of those built in |
| Splid | No signup, offline, settle in a different currency | No itinerary | Offline queue (PWA) + settlement currency choice |
| Settle Up | Receipts, "who pays next" | — | "Who should pay next" suggestion that evens out balances |
| Wanderlog | Itinerary, map, budget, basic bill split | Friends won't log in to view the plan; duplicate entries; can't suggest stops along the route; offline is Pro | Public read-only trip link; duplicate-expense warning; AI "stops along the way" suggestions; offline free |
| Spliit (OSS) | No accounts, receipt scan, categories | No trips/routes, no late-joiner logic | — |
| TREK (OSS) | Realtime itinerary, map, budget, packing | No fair-split logic for partial participation | — |

New features added from this research:
- **Duplicate expense detection** (same amount ± same day ± same payer → "Looks like Riya already added this").
- **"Who pays next"** suggestion based on current balances.
- **Public read-only link** for people who don't want to join.
- **Settle in another currency** than the base.
- **"Stops along the way"** AI suggestions between two stops.
- **Itemized receipt split** (scan → line items → tap people per item).

## 5c. AI providers (Gemini's free limits are too low)

Use one OpenAI-compatible client with a **fallback chain**: try the next provider on 429/5xx/timeout, cache results in the DB, and always have a non-AI fallback so the app works with zero keys.

| Purpose | Primary | Fallbacks | No-AI fallback |
|---|---|---|---|
| Text (NL expense parsing, suggestions, recap) | **Groq** (Llama 3.3 70B / gpt-oss-120b; ~30 RPM, ~1K+ RPD free, very fast, JSON mode, no card) | Cerebras (~1M tokens/day), Mistral free tier, OpenRouter `:free` models (50/day), Gemini | Rule-based parser for "X paid 2400 for dinner split all" |
| Vision (receipt scan) | **Gemini Flash** (best OCR) | Groq Llama 4 Scout vision, Mistral (Pixtral/OCR) | **Tesseract.js in the browser** + regex for total/date |

Free limits change often; verify each provider's page when creating keys. Keys live only in server env vars.

## 6. Should we use the GPU?

Honest answer: **no heavy training is needed to win this**, and it's risky in a 1-day window. The money logic must not be ML. The AI features (receipt OCR, NL parsing, suggestions) work better and faster via Gemini's free API than a self-trained model, and the deployed site can't call a model on the IITP GPU server anyway (it isn't publicly reachable and must stay up until evaluation).

Possible GPU use if you really want an ML angle: fine-tune a small model (e.g. Qwen-2.5-0.5B / Phi) for NL-expense → JSON parsing and serve it via a hosted endpoint as Gemini fallback. Cost: ~4–6 hours, small score gain. **Recommendation: skip**, put the time into tests, UI polish and the demo video.

## 7. Timeline (~32 hours remaining)

| Block | Work |
|---|---|
| H0–2 | Scaffold Next.js + shadcn + Supabase, schema + RLS, deploy empty app to Vercel (deploy early!) |
| H2–6 | `lib/money` (eligibility, splits, rounding, balances, DP settlement) + full Vitest/fast-check suite |
| H6–11 | Trip create/join/roles/members; route editor (dnd-kit, fractional index, legs+modes); realtime |
| H11–15 | Expense entry (fast sheet), splits UI, balances, explainer, activity log, optimistic concurrency |
| H15–18 | Close trip + analytics dashboard + settlement with UPI/QR + export |
| H18–22 | Map + routing, demo seed, guest mode |
| H22–26 | AI features (receipt, NL entry, suggestions) with fallbacks; FX; budget |
| H26–29 | Playwright e2e of §9 + §5, CI, Lighthouse/a11y pass, mobile polish |
| H29–32 | README (traceability table, screenshots, logic explanation, credits), demo video, final deploy check |

## 8. Reference work (ideas only, credited in README)
- Spliit (MIT) — https://github.com/spliit-app/spliit — Next.js/Prisma Splitwise alternative, receipt scan
- SplitPro — https://github.com/oss-apps/split-pro
- TREK (AGPL — do not copy code) — https://github.com/mauriceboe/TREK — realtime collaborative trip planner
- Debt clearing NP-hardness — https://arxiv.org/pdf/1111.3663 , https://ar5iv.labs.arxiv.org/html/1402.6556
- Splitwise simplification write-up — https://medium.com/@mithunmk93/algorithm-behind-splitwises-debt-simplification-feature-8ac485e97688
