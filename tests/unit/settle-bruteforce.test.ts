import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { simplifyDebts } from "@/lib/money";
import { at } from "../support/at";

/**
 * Independent check of "fewest possible payments", written without the engine's own helpers.
 * Theory: n people with non-zero balances need exactly n − k payments, where k is the largest
 * number of groups the people can be split into with every group summing to zero.
 * Here k is found by brute force over every set partition (Bell numbers: 877 partitions for n = 7).
 */
function* setPartitions<T>(items: T[]): Generator<T[][]> {
  if (items.length === 0) {
    yield [];
    return;
  }
  const first = at(items, 0);
  const rest = items.slice(1);
  for (const part of setPartitions(rest)) {
    for (let i = 0; i < part.length; i++) {
      yield [...part.slice(0, i), [first, ...at(part, i)], ...part.slice(i + 1)];
    }
    yield [[first], ...part];
  }
}

function bruteForceMinPayments(balances: number[]): number {
  const nonZero = balances.filter((b) => b !== 0);
  if (nonZero.length === 0) return 0;
  let bestGroups = 0;
  for (const p of setPartitions(nonZero)) {
    if (p.every((g) => g.reduce((s, x) => s + x, 0) === 0)) {
      bestGroups = Math.max(bestGroups, p.length);
    }
  }
  return nonZero.length - bestGroups;
}

/** Balances for up to 7 people that sum to zero, with small values so equal-sum groups are common. */
const balancesArb = fc
  .array(fc.integer({ min: -6, max: 6 }), { minLength: 1, maxLength: 6 })
  .map((xs) => [...xs, -xs.reduce((s, x) => s + x, 0)]);

describe("simplifyDebts against an independent brute force", () => {
  it("setPartitions enumerates the Bell numbers (sanity check of the oracle)", () => {
    const bell = [1, 1, 2, 5, 15, 52, 203, 877];
    for (let n = 0; n <= 7; n++) {
      expect([...setPartitions(Array.from({ length: n }, (_, i) => i))].length).toBe(bell[n]);
    }
  });

  it("property: the payment count equals the brute-force minimum for up to 7 people", () => {
    fc.assert(
      fc.property(balancesArb, (balances) => {
        const nets = Object.fromEntries(balances.map((b, i) => [`m${i}`, b * 100]));
        expect(simplifyDebts(nets).length).toBe(bruteForceMinPayments(balances));
      }),
      { numRuns: 300 },
    );
  });

  it("two exact pairs settle in two payments", () => {
    expect(bruteForceMinPayments([5, 3, -5, -3])).toBe(2);
    expect(simplifyDebts({ a: 500, b: 300, c: -500, d: -300 })).toHaveLength(2);
  });
});
