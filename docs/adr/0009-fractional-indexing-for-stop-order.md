# ADR 0009: Fractional indexing for stop order

**Status:** Accepted

## Context

Stops can be inserted between two others and reordered, and several people may do so at once (§9: inserting Ajmer between Jaipur and Pushkar). Integer positions would have to be renumbered on every insert.

## Decision

Each stop stores a string `position` generated with the `fractional-indexing` package (`generateKeyBetween`, `generateNKeysBetween`) in `src/lib/db/ops-route.ts`. Inserting between two stops computes a key between theirs and writes one document. We rejected renumbering integer positions.

## Consequences

- An insert writes one document, and two people inserting at once get different keys instead of clashing.
- Keys can grow longer after many inserts at the same spot; this is acceptable for trip-sized lists.
- Order is always read by sorting on `position`; move buttons (accessible alternatives to dragging) use the same operation.

**Where in the code:** `src/lib/db/ops-route.ts`

[All decisions](../DECISIONS.md)
