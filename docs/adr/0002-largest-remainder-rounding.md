# ADR 0002: Largest-remainder rounding with a fixed tie order

**Status:** Accepted

## Context

Splitting 100 among 3 gives 33.33 each and one paisa unaccounted for. If each device rounded differently, or the shares did not sum to the total, balances would not be zero-sum (requirement §4.3.5).

## Decision

Equal, shares and percent splits use the largest remainder method in `src/lib/money/allocate.ts`: everyone gets `floor(total × weight / Σweights)`, the leftover minor units go one at a time to the largest fractional remainders, and ties go to the earlier index. Callers pass members in a stable order, so the result is identical on every device. We rejected rounding each share independently (the sum drifts) and giving the whole remainder to the payer (unfair, and it hides the rounding).

## Consequences

- Shares always sum exactly to the total; ₹100 ÷ 3 is 33.34 + 33.33 + 33.33. A property test checks this for random totals and up to 40 people.
- The result depends on member order, so the order must be stable and is part of the contract of `allocate`.
- Exact splits are rejected unless they add up, and percent splits must add up to 100%.

**Where in the code:** `src/lib/money/allocate.ts`, `src/lib/money/split.ts`

[All decisions](../DECISIONS.md)
