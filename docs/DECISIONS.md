# Design decisions

Short records of the choices that shape TripSplit: what we picked, what we didn't, and why. Each row links to a full Architecture Decision Record in [`docs/adr/`](adr/) with its context, decision and consequences.

| # | Decision | Alternatives considered | Why |
|---|---|---|---|
| [0001](adr/0001-money-in-integer-minor-units.md) | **Money in integer minor units** (paise, cents) | Floats; decimal library | No rounding drift, exact equality in tests, and Firestore rules can check `amount is int`. |
| [0002](adr/0002-largest-remainder-rounding.md) | **Largest-remainder rounding** with a fixed tie order | Round each share; give the remainder to the payer | Shares always sum exactly to the total (§4.3.5), and every device computes the same split. |
| [0003](adr/0003-participation-from-join-leave-periods.md) | **Participation from join/leave periods** on each member, not a stored "who was on the trip" list per day | Snapshot the roster on each expense | One source of truth. Re-joining works (several periods), and the time slider can replay balances at any moment. |
| [0004](adr/0004-explicit-flag-for-off-trip-participants.md) | **Off-trip people need an explicit admin flag** (`explicit: true`), and the engine drops unflagged ones | Trust the client's participant list | Late joiners can't be charged by accident (§4.3.3), even by a stale client. |
| [0005](adr/0005-exact-minimum-payments-settlement.md) | **Exact minimum-payments settlement** (zero-sum subset search, O(2ⁿ·n)), greedy above 18 people | Greedy only | Greedy isn't always minimal, and a test shows a 4-vs-3-payment case. Trips are small, so the exact search is instant. |
| [0006](adr/0006-balances-computed-in-the-browser.md) | **Balances computed in the browser from the raw expenses** | Store running totals | Nothing to keep in sync and nothing to corrupt. Any member can verify every number, and offline edits just work. |
| [0007](adr/0007-firestore-realtime-listeners-and-offline-cache.md) | **Firestore real-time listeners and an offline cache** | REST plus polling; WebSockets server | Live sync (the §4.1.6 bonus) with no server to run. Works on flaky trip networks. |
| [0008](adr/0008-optimistic-concurrency-with-version.md) | **Optimistic concurrency with `version`**, enforced in the security rules | Last write wins; locks | Neither of two simultaneous edits is lost silently (§5). The second editor is told and keeps their text. |
| [0009](adr/0009-fractional-indexing-for-stop-order.md) | **Fractional indexing for stop order** | Integer positions renumbered on insert | Inserting Ajmer between Jaipur and Pushkar (§9) writes one document, and two people inserting at once never clash. |
| [0010](adr/0010-firebase-anonymous-auth.md) | **Firebase anonymous auth (join with a name)** | Email/OAuth sign-up | Nobody gets stuck on a sign-in wall mid-trip. Evaluators can try the demo in one click. |
| [0011](adr/0011-permissions-in-firestore-rules.md) | **Permissions in `firestore.rules`, tested in the emulator** | Checks only in the UI | The database is reachable from any client, so the server must enforce roles, payments and privacy. |
| [0012](adr/0012-ai-proposes-people-confirm.md) | **AI only proposes; people confirm. Gemini first, other providers as fallback** | AI computes splits; one provider | §7 forbids LLM money maths. A fallback chain survives rate limits, and the app works with no AI at all. |
| [0013](adr/0013-single-ai-route-verified-token.md) | **One AI route with a verified Firebase ID token, zod and rate limits** | Public endpoint | Stops quota abuse and malformed input; keys never reach the browser. |
| [0014](adr/0014-static-prerendered-pages-client-data.md) | **Static prerendered pages and client data** | Server-rendered trip pages | CDN-fast first load, and the trip data stays behind the security rules. |
| [0015](adr/0015-openstreetmap-osrm-and-google-maps-links.md) | **OpenStreetMap / OSRM for the map, deep links to Google Maps for directions** | Google Maps JavaScript API | No API key or billing is needed for the core app. Google Maps still opens in one tap for each leg. |
| [0016](adr/0016-deploy-on-vercel.md) | **Deployed on Vercel** | Cloud Run, Firebase Hosting | The problem statement lists Vercel (§7). It deploys from git with preview URLs and has a free tier. |
