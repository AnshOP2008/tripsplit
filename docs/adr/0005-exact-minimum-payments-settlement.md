# ADR 0005: Exact minimum-payments settlement with a greedy fallback

**Status:** Accepted

## Context

After a trip, the group wants the fewest payments that clear every balance. Greedy matching (largest debtor pays largest creditor) is simple but not always minimal. Minimising the payments is equivalent to splitting the people into the largest number of groups whose balances sum to zero; a group of k people then needs k − 1 payments.

## Decision

`simplifyDebts` in `src/lib/money/settle.ts` finds the maximum zero-sum partition by subset search, in O(2^n · n) over the people with a non-zero balance, for up to `EXACT_LIMIT = 18` people. Above that it uses greedy, which needs at most n − 1 payments. Trips are small, so the exact search is effectively instant. We rejected greedy-only after a test showed a case where greedy needs 4 payments and the exact result needs 3.

## Consequences

- The plan is provably minimal for up to 18 people with a balance; an independent brute-force oracle over set partitions checks the payment count, and a property test checks it is never worse than greedy.
- Cost grows exponentially with n, which is why the cap exists. Past 18 people the plan is valid but may not be minimal.
- Timing of the exact search is described in `docs/PERFORMANCE.md`.

**Where in the code:** `src/lib/money/settle.ts`

[All decisions](../DECISIONS.md)
