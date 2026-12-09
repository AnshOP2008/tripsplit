import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { at } from "../support/at";
import {
  allocate,
  buildReport,
  computeBalances,
  computeShares,
  computeBaseShares,
  defaultParticipants,
  eligibilityIssues,
  explainBalance,
  findDuplicate,
  formatMoney,
  isActiveAt,
  maxZeroSumPartition,
  naiveTransferCount,
  simplifyDebts,
  toMinor,
  whoPaysNext,
  type ExpenseInput,
  type MemberInfo,
} from "@/lib/money";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1, 4, 30); // Day 1, 10:00 IST
const day = (n: number, h = 0) => T0 + (n - 1) * DAY + h * 3600_000;

function exp(
  p: Partial<ExpenseInput> & Pick<ExpenseInput, "id" | "amount" | "paidBy" | "participants">,
): ExpenseInput {
  return { title: p.id, currency: "INR", fxRate: 1, spentAt: day(1), splitType: "equal", ...p };
}
const eq = (...ids: string[]) => ids.map((memberId) => ({ memberId }));

// ---------------------------------------------------------------------------
describe("allocate (largest remainder rounding)", () => {
  it("splits ₹100 three ways into 33.34 / 33.33 / 33.33 that sum exactly", () => {
    const parts = allocate(10000, [1, 1, 1]);
    expect(parts).toEqual([3334, 3333, 3333]);
    expect(parts.reduce((a, b) => a + b)).toBe(10000);
  });
  it("respects weights and percentages", () => {
    expect(allocate(1000, [2, 1, 1])).toEqual([500, 250, 250]);
    expect(allocate(10000, [33.33, 33.33, 33.34])).toEqual([3333, 3333, 3334]);
  });
  it("never gives leftover units to a zero weight", () => {
    expect(allocate(5, [0, 1, 1])).toEqual([0, 3, 2]);
  });
  it("property: parts always sum to the total and differ by at most 1 for equal weights", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1e12 }),
        fc.integer({ min: 1, max: 40 }),
        (total, n) => {
          const parts = allocate(total, Array(n).fill(1));
          expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
          expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
        },
      ),
    );
  });
  it("property: arbitrary weights still sum exactly", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1e10 }),
        fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 1, maxLength: 20 }),
        (total, w) => {
          fc.pre(w.some((x) => x > 0));
          expect(allocate(total, w).reduce((a, b) => a + b, 0)).toBe(total);
        },
      ),
    );
  });
  it("rejects nonsense", () => {
    expect(() => allocate(10, [])).toThrow();
    expect(() => allocate(10.5, [1])).toThrow();
    expect(() => allocate(10, [0, 0])).toThrow();
  });
});

// ---------------------------------------------------------------------------
describe("late joiner / early leaver eligibility", () => {
  const members: MemberInfo[] = [
    { id: "aman", name: "Aman", periods: [{ joinedAt: day(1), leftAt: null }] },
    { id: "neha", name: "Neha", periods: [{ joinedAt: day(4), leftAt: null }] },
    { id: "karan", name: "Karan", periods: [{ joinedAt: day(1), leftAt: day(5) }] },
    {
      id: "riya",
      name: "Riya",
      periods: [
        { joinedAt: day(1), leftAt: day(2) },
        { joinedAt: day(4), leftAt: null },
      ],
    },
  ];
  it("a Day-4 joiner is not active on Day 2", () => {
    expect(isActiveAt(at(members, 1), day(2))).toBe(false);
    expect(isActiveAt(at(members, 1), day(4))).toBe(true);
  });
  it("someone who left is not active after leaving (leftAt is exclusive)", () => {
    expect(isActiveAt(at(members, 2), day(5) - 1)).toBe(true);
    expect(isActiveAt(at(members, 2), day(5))).toBe(false);
  });
  it("supports leaving and re-joining", () => {
    expect(isActiveAt(at(members, 3), day(3))).toBe(false);
    expect(isActiveAt(at(members, 3), day(4, 1))).toBe(true);
  });
  it("default participants only include people on the trip at that time", () => {
    expect(defaultParticipants(members, day(2, 1))).toEqual(["aman", "karan"]);
    expect(defaultParticipants(members, day(5, 1))).toEqual(["aman", "neha", "riya"]);
  });
  it("flags ineligible participants unless explicitly included", () => {
    const e = { spentAt: day(2), participants: [{ memberId: "aman" }, { memberId: "neha" }] };
    expect(eligibilityIssues(members, e)).toEqual([{ memberId: "neha", reason: "not-joined-yet" }]);
    expect(
      eligibilityIssues(members, { spentAt: day(6), participants: [{ memberId: "karan" }] }),
    ).toEqual([{ memberId: "karan", reason: "already-left" }]);
    expect(
      eligibilityIssues(members, { ...e, participants: [{ memberId: "neha", explicit: true }] }),
    ).toEqual([]);
  });
  it("a late joiner sent by a stale client is still NOT charged (safety net)", () => {
    const e = exp({
      id: "dinner",
      amount: 2400_00,
      paidBy: "aman",
      spentAt: day(2),
      participants: eq("aman", "karan", "neha"),
    });
    const shares = computeShares(e, members);
    expect(shares.has("neha")).toBe(false);
    expect([...shares.values()].reduce((a, b) => a + b)).toBe(2400_00);
  });
  it("admin can explicitly include a late joiner in an earlier expense", () => {
    const e = exp({
      id: "hotel",
      amount: 900_00,
      paidBy: "aman",
      spentAt: day(1),
      participants: [{ memberId: "aman" }, { memberId: "neha", explicit: true }],
    });
    expect(computeShares(e, members).get("neha")).toBe(450_00);
  });
});

// ---------------------------------------------------------------------------
describe("split types", () => {
  it("equal split with uneven division sums exactly (₹1000 / 3)", () => {
    const s = computeShares(
      exp({ id: "x", amount: 1000_00, paidBy: "a", participants: eq("a", "b", "c") }),
    );
    expect([...s.values()]).toEqual([33334, 33333, 33333]);
  });
  it("exact amounts must add up to the total", () => {
    const ok = exp({
      id: "x",
      amount: 1000,
      paidBy: "a",
      splitType: "exact",
      participants: [
        { memberId: "a", value: 700 },
        { memberId: "b", value: 300 },
      ],
    });
    expect(computeShares(ok).get("b")).toBe(300);
    expect(() =>
      computeShares({
        ...ok,
        participants: [
          { memberId: "a", value: 700 },
          { memberId: "b", value: 200 },
        ],
      }),
    ).toThrow(/add up/);
  });
  it("shares and percent splits", () => {
    expect([
      ...computeShares(
        exp({
          id: "x",
          amount: 1200,
          paidBy: "a",
          splitType: "shares",
          participants: [
            { memberId: "a", value: 2 },
            { memberId: "b", value: 1 },
          ],
        }),
      ).values(),
    ]).toEqual([800, 400]);
    expect(() =>
      computeShares(
        exp({
          id: "x",
          amount: 1200,
          paidBy: "a",
          splitType: "percent",
          participants: [
            { memberId: "a", value: 50 },
            { memberId: "b", value: 40 },
          ],
        }),
      ),
    ).toThrow(/100%/);
  });
  it("result does not depend on the order people were listed in", () => {
    const a = computeShares(
      exp({ id: "x", amount: 100, paidBy: "a", participants: eq("c", "a", "b") }),
    );
    const b = computeShares(
      exp({ id: "x", amount: 100, paidBy: "a", participants: eq("b", "c", "a") }),
    );
    expect([...a.entries()].sort()).toEqual([...b.entries()].sort());
  });
  it("rejects duplicate people and empty splits", () => {
    expect(() =>
      computeShares(exp({ id: "x", amount: 100, paidBy: "a", participants: eq("a", "a") })),
    ).toThrow();
    expect(() =>
      computeShares(exp({ id: "x", amount: 100, paidBy: "a", participants: [] })),
    ).toThrow();
  });
  it("foreign currency: converted shares still sum to the converted total", () => {
    const e = exp({
      id: "x",
      amount: 1000,
      currency: "USD",
      fxRate: 83.37,
      paidBy: "a",
      participants: eq("a", "b", "c"),
    });
    const s = computeBaseShares(e);
    expect([...s.values()].reduce((x, y) => x + y)).toBe(Math.round(1000 * 83.37));
  });
});

// ---------------------------------------------------------------------------
describe("balances", () => {
  it("payer's own share is not owed to themselves", () => {
    const b = computeBalances(
      [],
      [exp({ id: "x", amount: 300, paidBy: "a", participants: eq("a", "b", "c") })],
    );
    expect(b.get("a")!.net).toBe(200);
    expect(b.get("b")!.net).toBe(-100);
  });
  it("split among only some people affects only those people", () => {
    const members: MemberInfo[] = ["a", "b", "c", "d"].map((id) => ({
      id,
      name: id,
      periods: [{ joinedAt: 0, leftAt: null }],
    }));
    const b = computeBalances(members, [
      exp({ id: "x", amount: 200, paidBy: "a", participants: eq("a", "b") }),
    ]);
    expect(b.get("c")!.net).toBe(0);
    expect(b.get("d")!.net).toBe(0);
  });
  it("as-of time travel only counts earlier expenses", () => {
    const es = [
      exp({ id: "1", amount: 100, paidBy: "a", participants: eq("a", "b"), spentAt: day(1) }),
      exp({ id: "2", amount: 100, paidBy: "b", participants: eq("a", "b"), spentAt: day(3) }),
    ];
    expect(computeBalances([], es, [], day(2)).get("a")!.net).toBe(50);
    expect(computeBalances([], es).get("a")!.net).toBe(0);
  });
  it("recorded settlements move balances toward zero", () => {
    const es = [exp({ id: "1", amount: 100, paidBy: "a", participants: eq("a", "b") })];
    const b = computeBalances([], es, [
      { id: "s", from: "b", to: "a", amount: 50, paidAt: day(2) },
    ]);
    expect(b.get("a")!.net).toBe(0);
    expect(b.get("b")!.net).toBe(0);
  });
  it("property: nets always sum to zero", () => {
    const people = ["a", "b", "c", "d", "e"];
    const arbExp = fc.record({
      amount: fc.integer({ min: 1, max: 1e8 }),
      payer: fc.constantFrom(...people),
      parts: fc.subarray(people, { minLength: 1 }),
    });
    fc.assert(
      fc.property(fc.array(arbExp, { maxLength: 30 }), (list) => {
        const es = list.map((x, i) =>
          exp({ id: String(i), amount: x.amount, paidBy: x.payer, participants: eq(...x.parts) }),
        );
        const total = [...computeBalances([], es).values()].reduce((s, b) => s + b.net, 0);
        expect(total).toBe(0);
      }),
    );
  });
  it("explains a balance line by line and ends at the net", () => {
    const es = [
      exp({ id: "1", title: "Hotel", amount: 900, paidBy: "a", participants: eq("a", "b", "c") }),
      exp({
        id: "2",
        title: "Dinner",
        amount: 300,
        paidBy: "b",
        participants: eq("a", "b", "c"),
        spentAt: day(2),
      }),
    ];
    const lines = explainBalance("c", [], es);
    expect(lines.map((l) => l.delta)).toEqual([-300, -100]);
    expect(lines.at(-1)!.running).toBe(computeBalances([], es).get("c")!.net);
  });
  it("who pays next = the person who owes the most", () => {
    const b = computeBalances(
      [],
      [
        exp({ id: "1", amount: 900, paidBy: "a", participants: eq("a", "b", "c") }),
        exp({ id: "2", amount: 300, paidBy: "b", participants: eq("a", "b", "c") }),
      ],
    );
    expect(whoPaysNext(b)).toBe("c");
  });
});

// ---------------------------------------------------------------------------
describe("debt simplification", () => {
  it("circular debts A→B→C→A collapse to nothing", () => {
    const es = [
      exp({ id: "1", amount: 100, paidBy: "b", participants: eq("a") }), // A owes B 100
      exp({ id: "2", amount: 100, paidBy: "c", participants: eq("b") }), // B owes C 100
      exp({ id: "3", amount: 100, paidBy: "a", participants: eq("c") }), // C owes A 100
    ];
    const nets = new Map([...computeBalances([], es).values()].map((b) => [b.memberId, b.net]));
    expect(simplifyDebts(nets)).toEqual([]);
  });
  it("beats the greedy approach when a zero-sum subgroup exists (3 payments instead of 4)", () => {
    const nets = new Map([
      ["A", 6],
      ["B", 4],
      ["C", -4],
      ["D", -3],
      ["E", -3],
    ]);
    expect(naiveTransferCount(nets)).toBe(4);
    const t = simplifyDebts(nets);
    expect(t).toHaveLength(3);
    expect(t).toContainEqual({ from: "C", to: "B", amount: 4 });
  });
  it("finds the maximum zero-sum partition", () => {
    expect(maxZeroSumPartition([5, -5, 3, -1, -2]).length).toBe(2);
  });
  it("throws if balances don't sum to zero", () => {
    expect(() => simplifyDebts({ a: 1 })).toThrow();
  });
  it("property: transfers settle everyone exactly, with at most n−1 payments, never paying yourself", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -1e6, max: 1e6 }), { minLength: 1, maxLength: 12 }),
        (vals) => {
          const all = [...vals, 0 - vals.reduce((a, b) => a + b, 0)]; // 0 - x, not -x: avoids JavaScript's -0
          const nets = new Map(all.map((v, i) => [`m${String(i).padStart(2, "0")}`, v]));
          const transfers = simplifyDebts(nets);
          const after = new Map(nets);
          for (const t of transfers) {
            expect(t.amount).toBeGreaterThan(0);
            expect(t.from).not.toBe(t.to);
            after.set(t.from, after.get(t.from)! + t.amount);
            after.set(t.to, after.get(t.to)! - t.amount);
          }
          for (const v of after.values()) expect(v + 0).toBe(0); // +0 normalises -0
          const nonZero = all.filter((v) => v !== 0).length;
          expect(transfers.length).toBeLessThanOrEqual(Math.max(0, nonZero - 1));
          expect(transfers.length).toBeLessThanOrEqual(naiveTransferCount(nets));
        },
      ),
    );
  });
  it("is deterministic regardless of input order", () => {
    const a = simplifyDebts(
      new Map([
        ["x", 5],
        ["y", -2],
        ["z", -3],
      ]),
    );
    const b = simplifyDebts(
      new Map([
        ["z", -3],
        ["x", 5],
        ["y", -2],
      ]),
    );
    expect(a).toEqual(b);
  });
  it("handles 30 people via the greedy fallback", () => {
    const nets = new Map(Array.from({ length: 30 }, (_, i) => [`p${i}`, i < 15 ? 100 : -100]));
    const t = simplifyDebts(nets);
    expect(t.length).toBeLessThanOrEqual(29);
  });
});

// ---------------------------------------------------------------------------
describe("PDF §9 sample scenario: Rajasthan Trip", () => {
  const members: MemberInfo[] = [
    { id: "aman", name: "Aman", periods: [{ joinedAt: day(1), leftAt: null }] },
    { id: "riya", name: "Riya", periods: [{ joinedAt: day(1), leftAt: null }] },
    { id: "karan", name: "Karan", periods: [{ joinedAt: day(1), leftAt: null }] },
    { id: "neha", name: "Neha", periods: [{ joinedAt: day(4, 2), leftAt: null }] },
  ];
  const everyone = ["aman", "riya", "karan", "neha"];
  const expenses: ExpenseInput[] = [
    // The UI pre-fills participants with defaultParticipants(); we pass everyone to prove the rule holds anyway.
    exp({
      id: "hotel",
      title: "Jaipur hotel",
      category: "stay",
      amount: 9000_00,
      paidBy: "aman",
      spentAt: day(1, 2),
      participants: eq("aman", "riya", "karan"),
    }),
    exp({
      id: "dinner",
      title: "Dinner in Jaipur",
      category: "food",
      amount: 2400_00,
      paidBy: "riya",
      spentAt: day(2, 10),
      participants: eq(...everyone),
    }),
    exp({
      id: "scooter",
      title: "Scooter rental",
      category: "transport",
      amount: 1200_00,
      paidBy: "karan",
      spentAt: day(4, 4),
      participants: eq(...everyone),
    }),
  ];
  const report = buildReport(members, expenses);
  const pp = Object.fromEntries(report.perPerson.map((p) => [p.memberId, p]));

  it("Neha is not charged for the Day-2 dinner or the Jaipur hotel", () => {
    expect(explainBalance("neha", members, expenses).map((l) => l.id)).toEqual(["scooter"]);
    expect(pp.neha?.consumed).toBe(300_00);
  });
  it("per-person totals", () => {
    expect(report.total).toBe(12600_00);
    expect(pp.aman).toMatchObject({ paid: 9000_00, consumed: 4100_00, net: 4900_00 });
    expect(pp.riya).toMatchObject({ paid: 2400_00, consumed: 4100_00, net: -1700_00 });
    expect(pp.karan).toMatchObject({ paid: 1200_00, consumed: 4100_00, net: -2900_00 });
    expect(pp.neha).toMatchObject({ paid: 0, consumed: 300_00, net: -300_00 });
  });
  it("minimal settlement: 3 payments, all to Aman", () => {
    expect(report.transfers).toEqual([
      { from: "karan", to: "aman", amount: 2900_00 },
      { from: "riya", to: "aman", amount: 1700_00 },
      { from: "neha", to: "aman", amount: 300_00 },
    ]);
  });
  it("category and day breakdowns add up to the total", () => {
    expect(report.byCategory.reduce((s, c) => s + c.amount, 0)).toBe(report.total);
    expect(report.byDay.at(-1)!.cumulative).toBe(report.total);
    expect(report.byDay.map((d) => d.day)).toEqual(["2026-12-01", "2026-12-02", "2026-12-04"]);
  });
});

// ---------------------------------------------------------------------------
describe("helpers", () => {
  it("parses typed amounts into minor units", () => {
    expect(toMinor("1,234.5", "INR")).toBe(123450);
    expect(toMinor("0.005", "INR")).toBe(1);
    expect(toMinor("500", "JPY")).toBe(500);
    expect(Number.isNaN(toMinor("abc", "INR"))).toBe(true);
  });
  it("formats money for display", () => {
    expect(formatMoney(290000, "INR")).toBe("₹2,900");
    expect(formatMoney(12345678, "INR")).toBe("₹1,23,456.78");
    expect(formatMoney(-500, "USD")).toBe("−$5");
  });
  it("detects likely duplicate expenses", () => {
    const existing = [
      { id: "1", title: "Dinner", amount: 2400, currency: "INR", paidBy: "riya", spentAt: day(2) },
    ];
    expect(
      findDuplicate(
        { title: "dinner", amount: 2400, currency: "INR", paidBy: "riya", spentAt: day(2, 1) },
        existing,
      )?.id,
    ).toBe("1");
    expect(
      findDuplicate(
        { title: "dinner", amount: 2400, currency: "INR", paidBy: "aman", spentAt: day(2, 1) },
        existing,
      ),
    ).toBeNull();
  });
});
