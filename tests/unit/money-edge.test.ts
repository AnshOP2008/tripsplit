import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  allocate,
  billParticipants,
  billShares,
  buildReport,
  chargeableParticipants,
  currencyDigits,
  dayKey,
  defaultParticipants,
  eligibilityIssues,
  findDuplicate,
  formatMoney,
  fromMinor,
  MoneyError,
  toMinor,
  type ExpenseInput,
  type MemberInfo,
} from "@/lib/money";
import { at } from "../support/at";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1, 4, 30); // 1 Dec 10:00 IST

const exp = (
  p: Partial<ExpenseInput> & Pick<ExpenseInput, "id" | "amount" | "paidBy" | "participants">,
): ExpenseInput => ({
  title: p.id,
  currency: "INR",
  fxRate: 1,
  spentAt: T0,
  splitType: "equal",
  ...p,
});
const eq = (...ids: string[]) => ids.map((memberId) => ({ memberId }));
const sum = (xs: Iterable<number>) => [...xs].reduce((a, b) => a + b, 0);

describe("allocate: edge cases and invariants", () => {
  it("splits a negative total (refund) symmetrically", () => {
    expect(allocate(-10, [1, 1, 1])).toEqual([-4, -3, -3]);
  });

  it("ties on the remainder go to the earlier index", () => {
    expect(allocate(2, [1, 1, 1])).toEqual([1, 1, 0]);
  });

  it("handles fractional weights and the largest safe integer without losing a unit", () => {
    expect(allocate(100, [0.5, 0.5])).toEqual([50, 50]);
    const big = allocate(Number.MAX_SAFE_INTEGER, [1, 2]);
    expect(at(big, 0) + at(big, 1)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("throws a MoneyError for NaN, infinite or negative weights", () => {
    for (const w of [[NaN], [Infinity], [1, -1]]) expect(() => allocate(10, w)).toThrow(MoneyError);
  });

  it("property: negating the total negates every part", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1e9 }),
        fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 1, maxLength: 10 }),
        (t, w) => {
          expect(allocate(-t, w)).toEqual(allocate(t, w).map((x) => (x === 0 ? 0 : -x)));
        },
      ),
    );
  });

  it("property: every part is within one unit of its exact proportional share, never negative, zero weights get zero", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1e9 }),
        fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 1, maxLength: 15 }),
        (t, w) => {
          const W = sum(w);
          fc.pre(W > 0);
          const parts = allocate(t, w);
          parts.forEach((p, i) => {
            expect(p).toBeGreaterThanOrEqual(0);
            expect(Math.abs(p - (t * at(w, i)) / W)).toBeLessThan(1);
            if (w[i] === 0) expect(p).toBe(0);
          });
        },
      ),
    );
  });

  it("property: scaling all weights by the same factor does not change the result", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1e8 }),
        fc.array(fc.integer({ min: 1, max: 50 }), { minLength: 1, maxLength: 8 }),
        fc.integer({ min: 2, max: 9 }),
        (t, w, k) => {
          expect(
            allocate(
              t,
              w.map((x) => x * k),
            ),
          ).toEqual(allocate(t, w));
        },
      ),
    );
  });
});

describe("billShares / billParticipants: edge cases", () => {
  it("adds the unclaimed remainder to the payer's own claim", () => {
    const s = billShares(
      1000,
      [
        { memberId: "A", amount: 300 },
        { memberId: "B", amount: 200 },
      ],
      "A",
      "payer",
    );
    expect(Object.fromEntries(s)).toEqual({ A: 800, B: 200 });
  });

  it("with no claims and 'payer' mode, the payer covers the whole bill", () => {
    expect(Object.fromEntries(billShares(999, [], "A", "payer"))).toEqual({ A: 999 });
  });

  it("merges repeated claims by one person and ignores zero claims", () => {
    const s = billShares(
      1000,
      [
        { memberId: "B", amount: 100 },
        { memberId: "B", amount: 150 },
        { memberId: "C", amount: 0 },
      ],
      "A",
      "payer",
    );
    expect(Object.fromEntries(s)).toEqual({ B: 250, A: 750 });
  });

  it("'equal' remainder goes to claimants in member-id order, independent of claim order", () => {
    const s = billShares(
      1001,
      [
        { memberId: "z", amount: 500 },
        { memberId: "b", amount: 500 },
      ],
      "x",
      "equal",
    );
    expect(Object.fromEntries(s)).toEqual({ z: 500, b: 501 });
    expect(s.has("x")).toBe(false);
  });

  it("rejects a non-positive or fractional total and fractional claims", () => {
    expect(() => billShares(0, [], "A", "payer")).toThrow(/positive/);
    expect(() => billShares(10.5, [], "A", "payer")).toThrow(MoneyError);
    expect(() => billShares(1000, [{ memberId: "B", amount: 1.5 }], "A", "payer")).toThrow(/whole/);
  });

  it("property: shares always sum exactly to the total and are never negative", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1e8 }),
        fc.array(
          fc.record({
            memberId: fc.constantFrom("a", "b", "c", "d"),
            amount: fc.integer({ min: 0, max: 1e6 }),
          }),
          { maxLength: 8 },
        ),
        fc.constantFrom<"payer" | "equal">("payer", "equal"),
        (total, claims, mode) => {
          const claimed = sum(claims.map((c) => c.amount));
          fc.pre(claimed <= total && (mode === "payer" || claimed > 0));
          const s = billShares(total, claims, "a", mode);
          expect(sum(s.values())).toBe(total);
          for (const v of s.values()) expect(v).toBeGreaterThanOrEqual(0);
        },
      ),
    );
  });

  it("billParticipants flags only people outside their trip time as explicit", () => {
    const p = billParticipants(
      new Map([
        ["A", 600],
        ["B", 400],
      ]),
      new Set(["B"]),
    );
    expect(p).toEqual([
      { memberId: "A", value: 600 },
      { memberId: "B", value: 400, explicit: true },
    ]);
  });
});

describe("eligibility: boundaries and unknown members", () => {
  const members: MemberInfo[] = [
    { id: "a", name: "A", periods: [{ joinedAt: T0, leftAt: null }] },
    {
      id: "r",
      name: "R",
      periods: [
        { joinedAt: T0, leftAt: T0 + DAY },
        { joinedAt: T0 + 3 * DAY, leftAt: null },
      ],
    },
  ];

  it("a member is active exactly at their join instant", () => {
    expect(defaultParticipants(members, T0)).toEqual(["a", "r"]);
    expect(defaultParticipants(members, T0 - 1)).toEqual([]);
  });

  it("someone in the gap between two periods has 'already-left', not 'not-joined-yet'", () => {
    expect(
      eligibilityIssues(members, { spentAt: T0 + 2 * DAY, participants: [{ memberId: "r" }] }),
    ).toEqual([{ memberId: "r", reason: "already-left" }]);
  });

  it("eligibilityIssues ignores ids that are not members; chargeableParticipants drops them", () => {
    const e = {
      spentAt: T0,
      participants: [
        { memberId: "a" },
        { memberId: "ghost" },
        { memberId: "ghost2", explicit: true },
      ],
    };
    expect(eligibilityIssues(members, e)).toEqual([]);
    expect(chargeableParticipants(members, e)).toEqual([{ memberId: "a" }]);
  });

  it("chargeableParticipants keeps an explicitly included absentee and drops an implicit one", () => {
    const e = { spentAt: T0 + 2 * DAY, participants: [{ memberId: "a" }, { memberId: "r" }] };
    expect(chargeableParticipants(members, e)).toEqual([{ memberId: "a" }]);
    expect(
      chargeableParticipants(members, { ...e, participants: [{ memberId: "r", explicit: true }] }),
    ).toEqual([{ memberId: "r", explicit: true }]);
  });
});

describe("money format: parsing and display edge cases", () => {
  it("knows minor-unit digits per currency and falls back to 2 for an invalid code", () => {
    expect(currencyDigits("JPY")).toBe(0);
    expect(currencyDigits("KWD")).toBe(3);
    expect(currencyDigits("INR")).toBe(2);
    expect(currencyDigits("not-a-code")).toBe(2);
  });

  it("parses currency symbols, spaces, leading dots and negatives", () => {
    expect(toMinor("₹ 1,000", "INR")).toBe(100000);
    expect(toMinor(".5", "INR")).toBe(50);
    expect(toMinor("-12.5", "INR")).toBe(-1250);
    expect(toMinor(-12.5, "INR")).toBe(-1250);
  });

  it("rounds half up on the first extra digit, per currency", () => {
    expect(toMinor("1.995", "INR")).toBe(200);
    expect(toMinor("1.994", "INR")).toBe(199);
    expect(toMinor("1.5", "JPY")).toBe(2);
    expect(toMinor("1.2345", "KWD")).toBe(1235);
  });

  it("returns NaN for malformed input", () => {
    for (const s of ["", ".", "-", "1.2.3", "12a", "1e5"]) {
      expect(Number.isNaN(toMinor(s, "INR"))).toBe(true);
    }
  });

  it("property: formatting minor units to major and parsing back is lossless", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1e12, max: 1e12 }),
        fc.constantFrom("INR", "USD", "JPY", "KWD"),
        (m, cur) => {
          const major = fromMinor(m, cur).toFixed(currencyDigits(cur));
          expect(toMinor(major, cur)).toBe(m);
        },
      ),
    );
  });

  it("shows decimals only when needed and signs only when asked", () => {
    expect(formatMoney(150, "USD")).toBe("$1.50");
    expect(formatMoney(500, "JPY")).toBe("¥500");
    expect(formatMoney(25000, "INR", { sign: true })).toBe("+₹250");
    expect(formatMoney(0, "INR", { sign: true })).toBe("₹0");
    expect(formatMoney(-25000, "INR", { sign: true })).toBe("−₹250");
  });
});

describe("analytics: dayKey, buildReport and findDuplicate", () => {
  it("dayKey uses the trip's calendar day, not UTC", () => {
    const t = Date.UTC(2026, 11, 1, 19, 0); // 00:30 on 2 Dec in India
    expect(dayKey(t)).toBe("2026-12-02");
    expect(dayKey(t, "UTC")).toBe("2026-12-01");
    expect(dayKey(t, "America/New_York")).toBe("2026-12-01");
  });

  it("an empty trip gives an empty, null-safe report", () => {
    const r = buildReport([], []);
    expect(r).toMatchObject({
      total: 0,
      expenseCount: 0,
      byCategory: [],
      byDay: [],
      transfers: [],
      unsimplifiedCount: 0,
      biggestExpense: null,
      topCategory: null,
      priciestDay: null,
    });
  });

  it("totals in base currency, buckets missing categories as 'other', and the cumulative line ends at the total", () => {
    const r = buildReport(
      [],
      [
        exp({
          id: "fuel",
          amount: 1000,
          currency: "USD",
          fxRate: 80,
          paidBy: "a",
          participants: eq("a", "b"),
          category: "transport",
        }),
        exp({
          id: "misc",
          amount: 500,
          paidBy: "b",
          participants: eq("a", "b"),
          spentAt: T0 + DAY,
        }),
        exp({
          id: "chai",
          amount: 300,
          paidBy: "b",
          participants: eq("a", "b"),
          spentAt: T0 + DAY,
          category: "food",
        }),
      ],
    );
    expect(r.total).toBe(80800);
    expect(r.byCategory).toEqual([
      { category: "transport", amount: 80000 },
      { category: "other", amount: 500 },
      { category: "food", amount: 300 },
    ]);
    expect(r.byDay.at(-1)!.cumulative).toBe(r.total);
    expect(r.biggestExpense).toEqual({ id: "fuel", title: "fuel", amount: 80000 });
    expect(r.priciestDay).toBe("2026-12-01");
  });

  it("the first of two equally big expenses is reported as the biggest", () => {
    const r = buildReport(
      [],
      [
        exp({ id: "x", amount: 700, paidBy: "a", participants: eq("a") }),
        exp({ id: "y", amount: 700, paidBy: "a", participants: eq("a") }),
      ],
    );
    expect(r.biggestExpense?.id).toBe("x");
  });

  it("recorded settlements remove the matching transfer; nets always sum to zero", () => {
    const es = [exp({ id: "hotel", amount: 1000, paidBy: "a", participants: eq("a", "b") })];
    const before = buildReport([], es);
    expect(before.transfers).toEqual([{ from: "b", to: "a", amount: 500 }]);
    expect(before.unsimplifiedCount).toBe(1);
    expect(sum(before.perPerson.map((p) => p.net))).toBe(0);
    const after = buildReport([], es, [
      { id: "s1", from: "b", to: "a", amount: 500, paidAt: T0 + 1 },
    ]);
    expect(after.transfers).toEqual([]);
  });

  it("findDuplicate: the 12-hour window is inclusive, and an expense never duplicates itself", () => {
    const existing = [
      { id: "1", title: "Cab", amount: 800, currency: "INR", paidBy: "a", spentAt: T0 },
    ];
    const c = { amount: 800, currency: "INR", paidBy: "a" };
    expect(findDuplicate({ ...c, spentAt: T0 + 12 * 3600_000 }, existing)?.id).toBe("1");
    expect(findDuplicate({ ...c, spentAt: T0 - 12 * 3600_000 - 1 }, existing)).toBeNull();
    expect(findDuplicate({ ...c, id: "1", spentAt: T0 }, existing)).toBeNull();
    expect(findDuplicate({ ...c, currency: "USD", spentAt: T0 }, existing)).toBeNull();
  });
});
