# ADR 0006: Balances computed in the browser from raw expenses

**Status:** Accepted

## Context

Balances could be stored as running totals, updated whenever an expense changes. That means two sources of truth that can disagree, and a place where concurrent edits corrupt totals.

## Decision

Nothing running is stored. Each client reads the raw expenses and settlements and computes balances with the pure functions in `src/lib/money/` (`balances.ts`, `analytics.ts`). The cost is O(expenses × participants), which is small for a trip. We rejected stored totals.

## Consequences

- Nothing to keep in sync or corrupt; any member can verify every number, and the "Why do I owe ₹X?" breakdown is a view of the same data.
- Offline edits just work, because computation needs no server.
- Every device must run the same code on the same data, which is why the engine is pure, deterministic and heavily tested.
- The AI chat receives numbers computed by this engine and is told to quote them, not recalculate.

**Where in the code:** `src/lib/money/balances.ts`, `src/lib/money/analytics.ts`

[All decisions](../DECISIONS.md)
