# ADR 0007: Firestore real-time listeners and an offline cache

**Status:** Accepted

## Context

Trip members need to see each other's changes quickly, on travel networks that drop. We have no server of our own to run for sync.

## Decision

The client subscribes with `onSnapshot` listeners (`src/lib/db/useTrip.ts`) and Firestore is initialised with `persistentLocalCache` and a multi-tab manager (`src/lib/firebase.ts`); with the emulators it uses a memory cache instead. We rejected REST plus polling and a self-run WebSocket server.

## Consequences

- Live sync with no polling and no server to operate; revisits read from disk and offline writes queue and sync later.
- We depend on Firestore's pricing and quotas: the live site runs on the free plan, and a read-quota limit is handled by the versioned-write fallback (ADR 0008) and is listed in the README's Known limitations.
- Security must live in the rules, because clients talk to the database directly (ADR 0011).

**Where in the code:** `src/lib/firebase.ts`, `src/lib/db/useTrip.ts`

[All decisions](../DECISIONS.md)
