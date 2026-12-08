# ADR 0004: Off-trip people need an explicit admin flag

**Status:** Accepted

## Context

A client might send a participant list that includes someone who was not on the trip at that time, through a stale tab, a bug or direct SDK access. Charging a late joiner for costs from before they arrived would break §4.3.3.

## Decision

A participant who was off the trip is charged only if their share carries `explicit: true`, which the app offers only to admins and marks with a lock icon. The money engine enforces it: `chargeableParticipants` drops an off-trip person unless the share is flagged. We rejected trusting the client's participant list.

## Consequences

- A stale or buggy client cannot charge a late joiner by accident; this is unit-tested.
- A limit we state openly: the Firestore rules cannot loop over the participant list, so they do not check the flag. A member bypassing the app could set it. The engine drops unflagged people, the UI restricts the flag to admins, and every edit is logged with its previous version (see `SECURITY.md`, Known limits).

**Where in the code:** `src/lib/money/eligibility.ts` (`chargeableParticipants`), expense sheet UI

[All decisions](../DECISIONS.md)
