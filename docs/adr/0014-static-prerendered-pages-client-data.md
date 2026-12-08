# ADR 0014: Static prerendered pages with client-side data

**Status:** Accepted

## Context

First load should be fast and cacheable, while trip data must stay behind the security rules.

## Decision

Pages are prerendered and served from the CDN (`cacheComponents: true` in `next.config.ts`); trip data is loaded in the browser through Firestore under the rules. We rejected server-rendered trip pages, which would need a server-side identity layer in front of the rules.

## Consequences

- Fast first load and no per-request rendering cost.
- A nonce-based CSP would need per-request rendering, so `script-src` keeps `'unsafe-inline'`; the compensating controls are in `SECURITY.md`.
- Content that depends on the trip appears after the data arrives, so pages show skeletons while loading.

**Where in the code:** `next.config.ts`, `src/app/`

[All decisions](../DECISIONS.md)
