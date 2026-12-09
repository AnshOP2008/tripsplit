import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  baseAmount,
  computeBalances,
  computeBaseShares,
  computeShares,
  EXACT_LIMIT,
  explainBalance,
  maxZeroSumPartition,
  MoneyError,
  naiveTransferCount,
  simplifyDebts,
  whoPaysNext,
  type ExpenseInput,
  type MemberInfo,
  type SettlementInput,
  type Transfer,
} from "@/lib/money";
import { at } from "../support/at";

/** Random balances that sum to zero: n−1 free values and one that closes the sum. */
const zeroSum = (maxN: number) =>
  fc
    .array(fc.integer({ min: -50_000, max: 50_000 }), { minLength: 1, maxLength: maxN - 1 })
    .map((xs) => {
      const vals = [...xs, -xs.reduce((a, b) => a + b, 0)];
      return new Map(vals.map((v, i) => [`m${String(i).padStart(2, "0")}`, v]));
    });

const apply = (nets: Map<string, number>, ts: Transfer[]) => {
  const left = new Map(nets);
  for (const t of ts) {
    left.set(t.from, (left.get(t.from) ?? 0) + t.amount);
    left.set(t.to, (left.get(t.to) ?? 0) - t.amount);
  }
  return left;
};

describe("simplifyDebts: optimality and shape", () => {
  it("property: the number of payments is exactly (people with a balance) − (max zero-sum groups)", () => {
    fc.assert(
      fc.property(zeroSum(9), (nets) => {
        const vals = [...nets.entries()]
          .filter(([, v]) => v !== 0)
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([, v]) => v);
        const ts = simplifyDebts(nets);
        expect(ts.length).toBe(
          vals.length === 0 ? 0 : vals.length - maxZeroSumPartition(vals).length,
        );
      }),
    );
  });

  it("property: never more payments than the naive greedy plan, every amount positive, nobody both pays and receives", () => {
    fc.assert(
      fc.property(zeroSum(10), (nets) => {
        const ts = simplifyDebts(nets);
        expect(ts.length).toBeLessThanOrEqual(naiveTransferCount(nets));
        const payers = new Set(ts.map((t) => t.from));
        for (const t of ts) {
          expect(t.amount).toBeGreaterThan(0);
          expect(Number.isSafeInteger(t.amount)).toBe(true);
          expect(payers.has(t.to)).toBe(false);
          expect(nets.get(t.from)!).toBeLessThan(0);
          expect(nets.get(t.to)!).toBeGreaterThan(0);
        }
      }),
    );
  });

  it("property: the plan is identical whatever order the balances arrive in, as a Map or a plain object", () => {
    fc.assert(
      fc.property(zeroSum(8), fc.integer(), (nets, seed) => {
        const entries = [...nets.entries()];
        const shuffled = entries
          .map((e, i) => [e, ((i + 1) * (seed | 1) * 2654435761) >>> 0] as const)
          .sort((a, b) => a[1] - b[1])
          .map(([e]) => e);
        expect(simplifyDebts(new Map(shuffled))).toEqual(simplifyDebts(nets));
        expect(simplifyDebts(Object.fromEntries(shuffled))).toEqual(simplifyDebts(nets));
      }),
    );
  });

  it("matched pairs settle one-to-one: k debts that exactly mirror k credits need k payments", () => {
    const nets = { a: -700, b: 700, c: -1300, d: 1300, e: -2900, f: 2900 };
    const ts = simplifyDebts(nets);
    expect(ts).toEqual([
      { from: "e", to: "f", amount: 2900 },
      { from: "c", to: "d", amount: 1300 },
      { from: "a", to: "b", amount: 700 },
    ]);
  });

  it("ignores zero balances and returns no payments when everyone is square", () => {
    expect(simplifyDebts({ a: 0, b: 0 })).toEqual([]);
    expect(simplifyDebts(new Map())).toEqual([]);
    expect(simplifyDebts({ a: -5, z: 0, b: 5 })).toEqual([{ from: "a", to: "b", amount: 5 }]);
  });

  it("still settles everyone exactly just above the exact-solver limit", () => {
    const n = EXACT_LIMIT + 1;
    const nets = new Map(
      Array.from({ length: n }, (_, i) => [`p${i}`, i === n - 1 ? -(n - 1) * 100 : 100]),
    );
    const ts = simplifyDebts(nets);
    expect(ts.length).toBe(n - 1);
    for (const v of apply(nets, ts).values()) expect(v).toBe(0);
  });

  it("maxZeroSumPartition: groups cover every index exactly once and each sums to zero", () => {
    fc.assert(
      fc.property(zeroSum(10), (nets) => {
        const vals = [...nets.values()].filter((v) => v !== 0);
        if (vals.length === 0) return;
        const groups = maxZeroSumPartition(vals);
        expect(groups.flat().sort((a, b) => a - b)).toEqual(vals.map((_, i) => i));
        for (const g of groups) expect(g.reduce((s, i) => s + at(vals, i), 0)).toBe(0);
      }),
    );
  });
});

const P = [{ joinedAt: 0, leftAt: null }];
const members: MemberInfo[] = ["a", "b", "c", "d"].map((id) => ({
  id,
  name: id.toUpperCase(),
  periods: P,
}));
const ex = (o: Partial<ExpenseInput>): ExpenseInput => ({
  id: "e",
  title: "Dinner",
  amount: 1000,
  currency: "INR",
  fxRate: 1,
  paidBy: "a",
  spentAt: 100,
  splitType: "equal",
  participants: members.map((m) => ({ memberId: m.id })),
  ...o,
});

describe("computeShares: rejected inputs and fairness", () => {
  it("rejects zero, negative, fractional, NaN and unsafe amounts with a MoneyError", () => {
    for (const amount of [0, -100, 10.5, NaN, Infinity, 2 ** 53]) {
      expect(() => computeShares(ex({ amount }))).toThrow(MoneyError);
    }
  });

  it("rejects negative or fractional exact amounts even when they add up", () => {
    expect(() =>
      computeShares(
        ex({
          splitType: "exact",
          amount: 1000,
          participants: [
            { memberId: "a", value: 1100 },
            { memberId: "b", value: -100 },
          ],
        }),
      ),
    ).toThrow(/non-negative/);
    expect(() =>
      computeShares(
        ex({
          splitType: "exact",
          amount: 1000,
          participants: [
            { memberId: "a", value: 500.5 },
            { memberId: "b", value: 499.5 },
          ],
        }),
      ),
    ).toThrow(MoneyError);
  });

  it("allows percentages within a 0.01 rounding tolerance and rejects anything further off", () => {
    const pct = (x: number) =>
      ex({
        splitType: "percent",
        participants: [
          { memberId: "a", value: 33.333 },
          { memberId: "b", value: 33.333 },
          { memberId: "c", value: x },
        ],
      });
    expect([...computeShares(pct(33.334)).values()].reduce((s, v) => s + v, 0)).toBe(1000);
    expect(() => computeShares(pct(33.4))).toThrow(/not 100%/);
  });

  it("rejects an unknown split type", () => {
    expect(() => computeShares(ex({ splitType: "random" as ExpenseInput["splitType"] }))).toThrow(
      /Unknown split type/,
    );
  });

  it("a zero-weight share gets nothing and a missing weight counts as one share", () => {
    const s = computeShares(
      ex({
        splitType: "shares",
        amount: 900,
        participants: [{ memberId: "a", value: 0 }, { memberId: "b" }, { memberId: "c", value: 2 }],
      }),
    );
    expect(Object.fromEntries(s)).toEqual({ a: 0, b: 300, c: 600 });
  });

  it("property: equal shares differ by at most one minor unit and sum to the amount", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10 ** 9 }),
        fc.integer({ min: 1, max: 4 }),
        (amount, k) => {
          const v = [
            ...computeShares(
              ex({ amount, participants: members.slice(0, k).map((m) => ({ memberId: m.id })) }),
            ).values(),
          ];
          expect(v.reduce((s, x) => s + x, 0)).toBe(amount);
          expect(Math.max(...v) - Math.min(...v)).toBeLessThanOrEqual(1);
        },
      ),
    );
  });

  it("property: weighted shares are the same however the participants are ordered", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10 ** 8 }),
        fc.array(fc.integer({ min: 1, max: 9 }), { minLength: 4, maxLength: 4 }),
        (amount, w) => {
          const parts = members.map((m, i) => ({ memberId: m.id, value: w[i] }));
          const a = computeShares(ex({ amount, splitType: "shares", participants: parts }));
          const b = computeShares(
            ex({ amount, splitType: "shares", participants: [...parts].reverse() }),
          );
          expect(Object.fromEntries(b)).toEqual(Object.fromEntries(a));
        },
      ),
    );
  });
});

describe("baseAmount and computeBaseShares", () => {
  it("rejects a zero, negative or missing exchange rate", () => {
    for (const fxRate of [0, -1, NaN]) {
      expect(() => baseAmount({ amount: 100, fxRate })).toThrow(/Exchange rate/);
    }
  });

  it("rounds the converted total half away from zero", () => {
    expect(baseAmount({ amount: 1, fxRate: 0.5 })).toBe(1);
    expect(baseAmount({ amount: 3, fxRate: 0.5 })).toBe(2);
    expect(baseAmount({ amount: 1, fxRate: 0.49 })).toBe(0);
  });

  it("property: converted shares always sum exactly to the converted total", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10 ** 7 }),
        fc.double({ min: 0.001, max: 500, noNaN: true }),
        (amount, fxRate) => {
          const s = computeBaseShares(ex({ amount, fxRate }));
          expect([...s.values()].reduce((a, b) => a + b, 0)).toBe(baseAmount({ amount, fxRate }));
        },
      ),
    );
  });
});

describe("balances: settling up and edge cases", () => {
  const randomExpenses = fc.array(
    fc.record({
      amount: fc.integer({ min: 1, max: 100_000 }),
      payer: fc.constantFrom("a", "b", "c", "d"),
      who: fc.subarray(["a", "b", "c", "d"], { minLength: 1 }),
      fxRate: fc.constantFrom(1, 0.0123, 83.2),
    }),
    { minLength: 1, maxLength: 12 },
  );

  it("property: recording the simplified plan as settlements leaves every balance at exactly zero", () => {
    fc.assert(
      fc.property(randomExpenses, (list) => {
        const exps = list.map((x, i) =>
          ex({
            id: `e${i}`,
            amount: x.amount,
            paidBy: x.payer,
            fxRate: x.fxRate,
            participants: x.who.map((memberId) => ({ memberId })),
          }),
        );
        const before = computeBalances(members, exps);
        const plan = simplifyDebts(new Map([...before].map(([id, b]) => [id, b.net])));
        const settlements: SettlementInput[] = plan.map((t, i) => ({
          id: `s${i}`,
          from: t.from,
          to: t.to,
          amount: t.amount,
          paidAt: 1_000,
        }));
        const after = computeBalances(members, exps, settlements);
        for (const b of after.values()) expect(b.net).toBe(0);
        expect(whoPaysNext(after)).toBeNull();
      }),
    );
  });

  it("property: the explanation's last running total equals the member's net balance", () => {
    fc.assert(
      fc.property(randomExpenses, fc.constantFrom("a", "b", "c", "d"), (list, me) => {
        const exps = list.map((x, i) =>
          ex({
            id: `e${i}`,
            amount: x.amount,
            paidBy: x.payer,
            spentAt: i,
            participants: x.who.map((memberId) => ({ memberId })),
          }),
        );
        const settlements: SettlementInput[] = [
          { id: "s", from: "b", to: "a", amount: 123, paidAt: 5 },
        ];
        const lines = explainBalance(me, members, exps, settlements);
        expect(lines.at(-1)?.running ?? 0).toBe(
          computeBalances(members, exps, settlements).get(me)!.net,
        );
      }),
    );
  });

  it("counts an expense or settlement made exactly at the as-of time, but not one a millisecond later", () => {
    const exps = [ex({ id: "e1", spentAt: 100 }), ex({ id: "e2", spentAt: 101 })];
    const s: SettlementInput[] = [{ id: "s", from: "b", to: "a", amount: 50, paidAt: 100 }];
    const at = computeBalances(members, exps, s, 100).get("a")!;
    expect(at).toMatchObject({ paid: 1000, received: 50 });
  });

  it("keeps a payer who is no longer on the member list, so nets still sum to zero", () => {
    const b = computeBalances(members, [ex({ paidBy: "ghost" })]);
    expect(b.get("ghost")).toMatchObject({ paid: 1000, consumed: 0, net: 1000 });
    expect([...b.values()].reduce((s, x) => s + x.net, 0)).toBe(0);
  });

  it("whoPaysNext breaks ties by member id and only considers active people", () => {
    const b = computeBalances(members, [
      ex({
        paidBy: "a",
        amount: 900,
        participants: [{ memberId: "b" }, { memberId: "c" }, { memberId: "a" }],
      }),
    ]);
    expect(whoPaysNext(b)).toBe("b");
    expect(whoPaysNext(b, new Set(["c", "d"]))).toBe("c");
    expect(whoPaysNext(b, new Set(["a", "d"]))).toBeNull();
  });
});
