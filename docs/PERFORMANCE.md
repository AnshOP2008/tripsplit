# Performance and efficiency

This page lists what TripSplit does to stay fast and cheap, where each piece lives, and the numbers already published in the [README](../README.md). Nothing here is a claim we cannot point to in the code.

## Measured results (live site)

From the README's Efficiency row (Lighthouse on the live site, 8 Dec 2026):

| Form factor | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| Desktop | 99 | 100 | 100 | 100 |
| Mobile | 89 to 92 (varies by run) | 100 | 100 | 100 |

Largest Contentful Paint is 0.9 s on desktop and layout shift (CLS) is 0.

## Delivery

- **Prerendered pages from the CDN.** Pages are static (`cacheComponents: true` in [`next.config.ts`](../next.config.ts)) and trip data loads in the browser after the shell is up (see [ADR 0014](adr/0014-static-prerendered-pages-client-data.md)). Security headers are applied to every path from the same config.
- **Self-hosted fonts** through `next/font` (Inter and Poppins in [`src/app/layout.tsx`](../src/app/layout.tsx)), so no font request leaves the origin.
- **Lazy loading.** The Leaflet map is loaded with `next/dynamic` and `ssr: false` only on the screens that show it (`overview.tsx`, `route-planner.tsx`), with a skeleton while it loads. tesseract.js, the in-browser receipt reader, is imported with a dynamic `import("tesseract.js")` in [`src/lib/ai-client.ts`](../src/lib/ai-client.ts) only when the AI cannot read a receipt.
- **Photos are shrunk in the browser** before upload (`compressImage` in [`src/lib/image.ts`](../src/lib/image.ts) tries smaller sizes and lower quality until the result fits `maxBytes`, default 300,000), so documents and requests stay small.

## Data and sync

- **Firestore real-time listeners, no polling.** `onSnapshot` subscriptions in [`src/lib/db/useTrip.ts`](../src/lib/db/useTrip.ts).
- **Offline cache.** `persistentLocalCache` with a multi-tab manager in [`src/lib/firebase.ts`](../src/lib/firebase.ts) (a memory cache is used on the emulators), so revisits read from disk and offline writes sync later.
- **Computed once.** Route geometry and AI suggestions are saved in Firestore, so they are computed once per trip.
- **Cheap, bounded writes.** `versionedUpdate` ([`src/lib/db/ops-core.ts`](../src/lib/db/ops-core.ts)) uses a transaction normally and one write when the read quota is exhausted. Fractional indexing means inserting a stop writes one document ([ADR 0009](adr/0009-fractional-indexing-for-stop-order.md)). The security rules cap sizes on edits as well as on creation.

## Money maths

- **Integer arithmetic** throughout ([ADR 0001](adr/0001-money-in-integer-minor-units.md)): no floating-point error and no decimal library.
- **Splits** run in O(people) (largest remainder, [ADR 0002](adr/0002-largest-remainder-rounding.md)).
- **Balances** are computed in the browser in O(expenses × participants) ([ADR 0006](adr/0006-balances-computed-in-the-browser.md)).
- **Exact settlement.** `maxZeroSumPartition` in [`src/lib/money/settle.ts`](../src/lib/money/settle.ts) is a bitmask dynamic programme over subsets of the people with a non-zero balance: O(2^n · n) time. It allocates one `Float64Array` and two `Int8Array`s of size 2^n, which at the limit `EXACT_LIMIT = 18` is 2^18 entries (about 2 MiB for the sums and 0.5 MiB for the other two). Above 18 people it uses greedy matching, O(n log n), which needs at most n − 1 payments ([ADR 0005](adr/0005-exact-minimum-payments-settlement.md)). Zero-balance people are filtered out first, so n is the number of people who actually owe or are owed.

## Route order suggestion

[`src/lib/route-order.ts`](../src/lib/route-order.ts) suggests a shorter stop order when the start and end stop are fixed:

- **Exact for small routes.** Held-Karp dynamic programming, O(2^k · k²) for k middle stops, runs up to `EXACT_MAX_MIDDLE = 12` middle stops, about 2^12 × 12² ≈ 0.6 million steps by the file's own estimate.
- **Heuristic beyond that.** Nearest neighbour from the start, then 2-opt swaps until nothing improves.
- **Quiet by default.** A new order is suggested only if it saves at least `MIN_SAVING_M = 2,000` m and at least `MIN_SAVING_SHARE = 3%` of the current distance, so tiny gains do not nag. Distances are straight-line (haversine), so the saving is presented as approximate.

## AI cost and load

- **Only on request.** One AI call per user action, never in the background.
- **Bounded input and output.** zod limits on every field in [`src/app/api/ai/[task]/route.ts`](../src/app/api/ai/%5Btask%5D/route.ts) (chat context at most 9,000 characters, at most 12 messages of 800 characters each) and small `max_tokens` per task (200, 250, 380, 550, 900).
- **Caching.** A server cache for 24 hours (up to 500 entries) in [`src/lib/ai/providers.ts`](../src/lib/ai/providers.ts) for place suggestions and insights; the insights payload carries a stable hash so unchanged data does not trigger a second call; results are also cached on the device and in Firestore.
- **Fallback with cooldown.** A provider that returns 429 or a server error is skipped for a while (up to 10 minutes, from `retry-after`) instead of being retried on each request. Calls time out after 12 s for text and 25 s for vision, and the timer is always cleared.
- **Rate limits.** Sliding-window limits per user, per IP and per instance, with memory bounded at 5,000 keys (details in [SECURITY.md](../SECURITY.md)). They protect shared free-tier quota.
- **No AI needed.** Rule-based parsing and in-browser OCR cover the case when no provider is available.

## Settlement benchmark

Measured by `tests/unit/settle-benchmark.test.ts`. The test times the exact settlement as the group grows up to `EXACT_LIMIT`, and prints the medians so they can be quoted.

Medians on a Windows 11 laptop, 8 Dec 2026 (Node 22, Vitest). Every plan the benchmark produces is also checked by `verifySettlement`.

| People with a balance | Median time | Runs | Bound the test enforces |
|---|---|---|---|
| 8 | 0.12 ms | 25 | < 20 ms |
| 12 | 0.25 ms | 15 | < 50 ms |
| 16 | 3.22 ms | 5 | < 800 ms |
| 18 (`EXACT_LIMIT`) | 14.50 ms | 3 | < 2000 ms |

Above 18 people with a non-zero balance the app switches to the greedy plan, which is still verified but may use a few more payments.

## How to re-measure

- Lighthouse: run it against the live site on desktop and mobile; mobile performance varies from run to run.
- Settlement: `npx vitest run tests/unit/settle-benchmark.test.ts` (see the test file for the printed medians).
