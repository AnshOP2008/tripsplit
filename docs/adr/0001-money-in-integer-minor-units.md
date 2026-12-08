# ADR 0001: Money in integer minor units

**Status:** Accepted

## Context

A trip splits shared costs among several people in several currencies. Floating-point numbers drift (0.1 + 0.2), and a ledger that does not add up to the paisa loses the group's trust. Firestore also needs to validate amounts without running application code.

## Decision

Every amount is stored as an integer count of minor units (paise, cents); ₹2,400 is stored as `240000`. Formatting to a major unit happens only at the screen edge (`src/lib/money/format.ts`). We considered floats and a decimal library and rejected both: floats drift, and a decimal library adds a dependency and a serialisation problem for no benefit when integers suffice.

## Consequences

- No rounding drift; equality in tests is exact, and property tests run random totals up to 10^12 paise.
- `firestore.rules` can enforce `amount is int` and positive (rules test: *amounts must be positive whole minor units*).
- Foreign-currency amounts are converted once, using a rate saved on the expense, and the converted shares are re-allocated as integers.
- Every display and input path must convert between major and minor units; mistakes there are covered by the unit tests in `src/lib/money/`.

**Where in the code:** `src/lib/money/`, `firestore.rules` (`match /expenses`)

[All decisions](../DECISIONS.md)
