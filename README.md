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
- **Try it in one click:** open the live app → **Try the demo trip**. You get your own copy of the problem statement's sample scenario (Rajasthan Trip, Delhi → Jaipur → Ajmer → Pushkar → Udaipur, Neha joins on Day 4). Nothing to sign up for.
- **Built for:** GDG IIT Patna × Hack2Skill, PromptWars, problem statement *TripSplit*.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark-overview.webp">
  <img src="docs/screenshots/light-overview.webp" alt="Trip overview: who is owed, stats, route, members and live activity">
</picture>

---

## Contents

1. [Features](#features)
2. [How the money logic works](#how-the-money-logic-works) (late joiners, rounding, settlement)
3. [Requirement checklist](#requirement-checklist) (every item of §4 → where it lives)
4. [Edge cases](#edge-cases-5) (every row of §5 → how it's handled → which test proves it)
5. [Extra features](#extra-features)
6. [Tech stack and architecture](#tech-stack-and-architecture)
7. [Run it locally](#run-it-locally) and [environment variables](#environment-variables)
8. [Testing](#testing)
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

All money logic is deterministic TypeScript in [`src/lib/money/`](src/lib/money). It has no UI or database code and no AI. **54 unit and property-based tests** cover it ([`money.test.ts`](src/lib/money/money.test.ts), [`payments.test.ts`](src/lib/payments.test.ts)), including the exact §9 scenario.

### 1. Amounts are integers
Every amount is stored in **minor units** (paise, cents) as an integer, so there are no floating-point errors. `₹2,400` is stored as `240000`.

### 2. Late joiners and early leavers ([`eligibility.ts`](src/lib/money/eligibility.ts))
Each member has one or more **periods** `{ joinedAt, leftAt }`. A person can leave and come back, so there can be several.

- A member is *on the trip* at time `t` if `joinedAt ≤ t < leftAt` for one of their periods.
- **Default split = only people on the trip when the expense happened.** Someone who joins on Day 4 is never pre-selected for a Day 1 or Day 2 expense. Someone who left is never pre-selected after they left.
- **The admin can include them anyway.** Ticking an off-trip person marks that share `explicit: true`. Only admins can do this, and the UI marks it with a 🔒 icon.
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

The report also shows how many payments the group saved compared with everyone paying back each payer directly.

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
| 4.3.3 | Late-joiner / early-leaver rule; admin may include explicitly | [`eligibility.ts`](src/lib/money/eligibility.ts); off-trip people are greyed out and only an admin can tick them |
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
5. **Provably minimal settlement.** Exact algorithm (not just greedy), plus "you saved N payments".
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

### AI, used carefully
- **AI never calculates money.** It only proposes form values, which the user reviews before saving. The split, balance and settlement code never calls AI.
- **Several providers in order:** text uses Groq → Gemini → Mistral → OpenRouter (free) → Cerebras; vision uses Gemini → Mistral. If a provider hits its rate limit, times out or returns bad JSON, the next one is tried, and a rate-limited provider is paused for its `retry-after` time.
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
| Other APIs | Frankfurter (exchange rates), Open-Meteo (weather), Groq / Gemini / Mistral / OpenRouter (AI, optional) |
| Hosting | **Vercel** (app and AI API route), **Firebase** (database and auth) |
| Quality | Vitest + fast-check (unit and property tests), Playwright (multi-user end-to-end), ESLint, GitHub Actions CI |

### Open-source libraries used

As the rules ask, these are the open-source packages the app is built on (installed from npm, used through their public APIs; the app's own code is in `src/`):

| Package | Licence | Used for |
|---|---|---|
| next, react, react-dom | MIT | App framework and UI |
| firebase | Apache-2.0 | Firestore database, real-time sync, anonymous auth |
| tailwindcss, tw-animate-css, @tailwindcss/turbopack | MIT | Styling |
| shadcn (with @base-ui/react), class-variance-authority, cn | MIT / Apache-2.0 | UI component primitives |
| lucide-react | ISC | Icons |
| recharts | MIT | Charts |
| leaflet, react-leaflet | BSD-2-Clause, Hippocratic-2.1 | Map |
| @dnd-kit/core, sortable, utilities | MIT | Drag-and-drop stop reordering |
| fractional-indexing | CC0-1.0 | Stop order keys |
| nanoid | MIT | IDs and join codes |
| qrcode.react | ISC | QR codes (invite, UPI) |
| sonner | MIT | Toast messages |
| zod | MIT | Validating AI replies and API input |
| tesseract.js | Apache-2.0 | In-browser receipt OCR fallback |
| date-fns, react-day-picker, cmdk, motion, next-themes, server-only | MIT | Dates, pickers, command menu, animation, dark mode |
| vitest, fast-check, @playwright/test, eslint, typescript | MIT / Apache-2.0 | Tests and tooling |

Free external services: OpenStreetMap tiles, Photon / Nominatim (search), OSRM (routing), Frankfurter (exchange rates), Open-Meteo (weather), and optional AI providers (Groq, Gemini, Mistral, OpenRouter, Cerebras).

```mermaid
flowchart LR
  subgraph Browser["Each member's browser"]
    UI["Next.js UI<br/>(tabs, sheets, charts, map)"] --> ENG["Money engine<br/>src/lib/money (pure TS)"]
    UI <--> FS[(Firestore SDK<br/>offline cache)]
  end
  FS <-->|real-time sync| DB[(Cloud Firestore<br/>+ security rules)]
  UI -->|suggestions only| API["/api/ai/[task]<br/>(Vercel server)"]
  API --> P1[Groq] & P2[Gemini] & P3[Mistral] & P4[OpenRouter]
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
| `GROQ_API_KEY` | no | First choice for text AI (sentence → expense, stop suggestions) |
| `GEMINI_API_KEY` | no | Receipt scanning (vision) and backup for text |
| `MISTRAL_API_KEY` | no | Backup for text and vision |
| `OPENROUTER_API_KEY` | no | Backup for text (free models) |
| `CEREBRAS_API_KEY` | no | Backup for text |

See [`.env.example`](.env.example). No secrets are committed.

## Testing

```bash
npm test          # 67 unit + property-based tests (money engine, payments, bills, calendar, insights, route suggestions, AI trip context, AI chat history)
npm run e2e       # Playwright: 11 multi-user tests (needs `npm run dev`)
npm run lint && npm run typecheck && npm run build
```

- **Unit and property tests** (`src/lib/money/money.test.ts`):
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
- **CI** runs lint, type check, unit tests and a production build on every push.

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
