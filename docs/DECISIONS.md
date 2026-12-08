# Design decisions

Short records of the choices that shape TripSplit: what we picked, what we didn't, and why.

| # | Decision | Alternatives considered | Why |
|---|---|---|---|
| 1 | **Money in integer minor units** (paise, cents) | Floats; decimal library | No rounding drift, exact equality in tests, and Firestore rules can check `amount is int`. |
| 2 | **Largest-remainder rounding** with a fixed tie order | Round each share; give the remainder to the payer | Shares always sum exactly to the total (§4.3.5), and every device computes the same split. |
| 3 | **Participation from join/leave periods** on each member, not a stored "who was on the trip" list per day | Snapshot the roster on each expense | One source of truth. Re-joining works (several periods), and the time slider can replay balances at any moment. |
| 4 | **Off-trip people need an explicit admin flag** (`explicit: true`), and the engine drops unflagged ones | Trust the client's participant list | Late joiners can't be charged by accident (§4.3.3), even by a stale client. |
| 5 | **Exact minimum-payments settlement** (zero-sum subset search, O(2ⁿ·n)), greedy above 18 people | Greedy only | Greedy isn't always minimal, and a test shows a 4-vs-3-payment case. Trips are small, so the exact search is instant. |
| 6 | **Balances computed in the browser from the raw expenses** | Store running totals | Nothing to keep in sync and nothing to corrupt. Any member can verify every number, and offline edits just work. |
| 7 | **Firestore real-time listeners and an offline cache** | REST plus polling; WebSockets server | Live sync (the §4.1.6 bonus) with no server to run. Works on flaky trip networks. |
| 8 | **Optimistic concurrency with `version`**, enforced in the security rules | Last write wins; locks | Neither of two simultaneous edits is lost silently (§5). The second editor is told and keeps their text. |
| 9 | **Fractional indexing for stop order** | Integer positions renumbered on insert | Inserting Ajmer between Jaipur and Pushkar (§9) writes one document, and two people inserting at once never clash. |
| 10 | **Firebase anonymous auth (join with a name)** | Email/OAuth sign-up | Nobody gets stuck on a sign-in wall mid-trip. Evaluators can try the demo in one click. |
| 11 | **Permissions in `firestore.rules`, tested in the emulator** | Checks only in the UI | The database is reachable from any client, so the server must enforce roles, payments and privacy. |
| 12 | **AI only proposes; people confirm. Gemini first, other providers as fallback** | AI computes splits; one provider | §7 forbids LLM money maths. A fallback chain survives rate limits, and the app works with no AI at all. |
| 13 | **One AI route with a verified Firebase ID token, zod and rate limits** | Public endpoint | Stops quota abuse and malformed input; keys never reach the browser. |
| 14 | **Static prerendered pages and client data** | Server-rendered trip pages | CDN-fast first load, and the trip data stays behind the security rules. |
| 15 | **OpenStreetMap / OSRM for the map, deep links to Google Maps for directions** | Google Maps JavaScript API | No API key or billing is needed for the core app. Google Maps still opens in one tap for each leg. |
| 16 | **Deployed on Vercel** | Cloud Run, Firebase Hosting | The problem statement lists Vercel (§7). It deploys from git with preview URLs and has a free tier. |
