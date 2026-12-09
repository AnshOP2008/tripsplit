import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  baseAmount,
  buildReport,
  computeBaseShares,
  verifySettlement,
  type ExpenseInput,
  type MemberInfo,
  type SettlementInput,
} from "@/lib/money";
import { at } from "../support/at";

/** The end-of-trip report: every breakdown must add up to the same money. */
const IDS = ["a", "b", "c", "d", "e"];
const CATS = ["food", "stay", "transport", "activities", "shopping"];
const T0 = Date.UTC(2026, 11, 1, 4, 30);
const members: MemberInfo[] = IDS.map((id) => ({
  id,
  name: id,
  periods: [{ joinedAt: 0, leftAt: null }],
}));

const expense = fc
  .record({
    amount: fc.integer({ min: 1, max: 500_000 }),
    fx: fc.constantFrom(1, 1, 1, 83.25, 0.56),
    payer: fc.constantFrom(...IDS),
    who: fc.subarray(IDS, { minLength: 1 }),
    cat: fc.option(fc.constantFrom(...CATS), { nil: undefined }),
    day: fc.integer({ min: 0, max: 6 }),
    hour: fc.integer({ min: 0, max: 23 }),
  })
  .map((r): ExpenseInput => ({
    id: "",
    title: "x",
    amount: r.amount,
    currency: r.fx === 1 ? "INR" : "USD",
    fxRate: r.fx,
    paidBy: r.payer,
    spentAt: T0 + r.day * 86_400_000 + r.hour * 3_600_000,
    splitType: "equal",
    participants: r.who.map((memberId) => ({ memberId })),
    category: r.cat,
  }));
const expenses = fc
  .array(expense, { maxLength: 25 })
  .map((es) => es.map((e, i) => ({ ...e, id: `e${i}` })));
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

describe("buildReport: totals agree with each other", () => {
  it("property: category totals, day totals and per-person paid all equal the trip total", () => {
    fc.assert(
      fc.property(expenses, (es) => {
        const r = buildReport(members, es);
        expect(r.total).toBe(sum(es.map(baseAmount)));
        expect(sum(r.byCategory.map((c) => c.amount))).toBe(r.total);
        expect(sum(r.byDay.map((d) => d.amount))).toBe(r.total);
        expect(sum(r.perPerson.map((p) => p.paid))).toBe(r.total);
        expect(sum(r.perPerson.map((p) => p.consumed))).toBe(r.total);
        expect(sum(r.perPerson.map((p) => p.net))).toBe(0);
      }),
      { numRuns: 150 },
    );
  });

  it("property: each person's consumption is the sum of their shares across expenses", () => {
    fc.assert(
      fc.property(expenses, (es) => {
        const r = buildReport(members, es);
        for (const p of r.perPerson) {
          const mine = sum(es.map((e) => computeBaseShares(e, members).get(p.memberId) ?? 0));
          expect(p.consumed).toBe(mine);
          expect(p.net).toBe(p.paid - p.consumed);
        }
      }),
      { numRuns: 100 },
    );
  });

  it("property: the running total by day ends at the trip total and never goes down", () => {
    fc.assert(
      fc.property(expenses, (es) => {
        const r = buildReport(members, es);
        r.byDay.forEach((d, i) => {
          expect(d.cumulative).toBe(sum(r.byDay.slice(0, i + 1).map((x) => x.amount)));
          if (i) expect(d.day > at(r.byDay, i - 1).day).toBe(true);
        });
        expect(r.byDay.at(-1)?.cumulative ?? 0).toBe(r.total);
      }),
      { numRuns: 100 },
    );
  });

  it("property: categories are sorted largest first and the top category and priciest day match", () => {
    fc.assert(
      fc.property(expenses, (es) => {
        const r = buildReport(members, es);
        for (let i = 1; i < r.byCategory.length; i++) {
          expect(at(r.byCategory, i - 1).amount).toBeGreaterThanOrEqual(at(r.byCategory, i).amount);
        }
        expect(r.topCategory).toBe(r.byCategory[0]?.category ?? null);
        const maxDay = Math.max(0, ...r.byDay.map((d) => d.amount));
        if (r.priciestDay) {
          expect(r.byDay.find((d) => d.day === r.priciestDay)?.amount).toBe(maxDay);
        }
      }),
      { numRuns: 100 },
    );
  });

  it("property: the plan settles the current balances and is never longer than paying everyone back directly", () => {
    fc.assert(
      fc.property(expenses, (es) => {
        const r = buildReport(members, es);
        const nets = Object.fromEntries(r.perPerson.map((p) => [p.memberId, p.net]));
        expect(verifySettlement(nets, r.transfers)).toEqual({ ok: true });
        expect(r.transfers.length).toBeLessThanOrEqual(r.unsimplifiedCount);
      }),
      { numRuns: 100 },
    );
  });

  it("an expense with no category is counted under 'other'", () => {
    const r = buildReport(members, [
      {
        id: "x",
        title: "misc",
        amount: 999,
        currency: "INR",
        fxRate: 1,
        paidBy: "a",
        spentAt: T0,
        splitType: "equal",
        participants: [{ memberId: "a" }, { memberId: "b" }],
      },
    ]);
    expect(r.byCategory).toEqual([{ category: "other", amount: 999 }]);
  });

  it("a recorded payment changes balances and the plan but not what the trip cost", () => {
    const es: ExpenseInput[] = [
      {
        id: "x",
        title: "hotel",
        amount: 6000,
        currency: "INR",
        fxRate: 1,
        paidBy: "a",
        spentAt: T0,
        splitType: "equal",
        participants: IDS.slice(0, 3).map((memberId) => ({ memberId })),
      },
    ];
    const paid: SettlementInput[] = [{ id: "s", from: "b", to: "a", amount: 2000, paidAt: T0 + 1 }];
    const before = buildReport(members, es);
    const after = buildReport(members, es, paid);
    expect(after.total).toBe(before.total);
    expect(after.byCategory).toEqual(before.byCategory);
    expect(after.transfers).toEqual([{ from: "c", to: "a", amount: 2000 }]);
    expect(after.perPerson.find((p) => p.memberId === "b")?.net).toBe(0);
  });

  it("days are the trip's calendar days: 23:30 IST and 00:30 IST the next day are separate", () => {
    const at = (iso: string) => Date.parse(iso);
    const base = {
      title: "t",
      currency: "INR",
      fxRate: 1,
      paidBy: "a",
      splitType: "equal" as const,
      participants: [{ memberId: "a" }],
    };
    const r = buildReport(members, [
      { ...base, id: "1", amount: 100, spentAt: at("2026-12-03T23:30:00+05:30") },
      { ...base, id: "2", amount: 200, spentAt: at("2026-12-04T00:30:00+05:30") },
    ]);
    expect(r.byDay.map((d) => d.day)).toEqual(["2026-12-03", "2026-12-04"]);
    const utc = buildReport(
      members,
      [
        { ...base, id: "1", amount: 100, spentAt: at("2026-12-03T23:30:00+05:30") },
        { ...base, id: "2", amount: 200, spentAt: at("2026-12-04T00:30:00+05:30") },
      ],
      [],
      "UTC",
    );
    expect(utc.byDay.map((d) => d.day)).toEqual(["2026-12-03"]);
  });
});
