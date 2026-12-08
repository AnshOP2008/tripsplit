# ADR 0003: Participation derived from join and leave periods

**Status:** Accepted

## Context

People join a trip late or leave early, and some come back. An expense must charge only those who were on the trip at that moment (§4.3.3), and the app has a time slider that shows balances at any instant.

## Decision

Each member document holds a list of periods `{ joinedAt, leftAt }`. Eligibility is computed from these periods and an expense's date and time (`src/lib/money/eligibility.ts`), and `balances.ts` accepts an `asOf` timestamp. We rejected snapshotting a roster on every expense (duplicated state that can disagree with the member record).

## Consequences

- One source of truth: re-joining is a second period, and the time slider replays balances by passing `asOf`.
- The join time is recorded when the person actually joins or is approved, and `firestore.rules` requires a self-join to carry one period within 5 minutes of the server clock (rules test: *a joiner cannot backdate their join time*).
- Skipped stops are handled separately: expenses tagged to a stop leave out members marked as skipping it.
- Eligibility logic must stay in the pure money engine so every client agrees.

**Where in the code:** `src/lib/money/eligibility.ts`, `src/lib/money/balances.ts`, `firestore.rules` (`match /members`)

[All decisions](../DECISIONS.md)
