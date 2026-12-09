import { afterEach, describe, expect, it, vi } from "vitest";
import fc from "fast-check";
import {
  buildReport,
  resetSettlementCheck,
  settlementPlan,
  simplifyDebts,
  verifySettlement,
  type Transfer,
} from "@/lib/money";
import { at } from "../support/at";

/** Random balances that sum to zero: n−1 free values and one that closes the sum. */
const balances = (maxPeople: number) =>
  fc
    .array(fc.integer({ min: -50_000, max: 50_000 }), { minLength: 1, maxLength: maxPeople - 1 })
    .map((xs) => {
      const vals = [...xs, -xs.reduce((a, b) => a + b, 0)];
      return Object.fromEntries(
        vals.map((v, i) => [`m${String(i).padStart(2, "0")}`, v]),
      ) as Record<string, number>;
    });

const problemsOf = (nets: Record<string, number>, plan: Transfer[]) => {
  const r = verifySettlement(nets, plan);
  return r.ok ? [] : r.problems;
};

describe("verifySettlement: every plan from simplifyDebts passes the independent check", () => {
  it("property: up to 12 people with any zero-sum balances", () => {
    fc.assert(
      fc.property(balances(12), (nets) => {
        expect(verifySettlement(nets, simplifyDebts(nets))).toEqual({ ok: true });
      }),
      { numRuns: 300 },
    );
  });

  it("property: also when several people are exactly even (zero balance)", () => {
    fc.assert(
      fc.property(balances(8), fc.integer({ min: 1, max: 4 }), (nets, zeros) => {
        const withZeros = {
          ...nets,
          ...Object.fromEntries(Array.from({ length: zeros }, (_, i) => [`z${i}`, 0])),
        };
        expect(verifySettlement(withZeros, simplifyDebts(withZeros)).ok).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  it("accepts a Map as well as a plain object", () => {
    const nets = new Map([
      ["a", 300],
      ["b", -100],
      ["c", -200],
    ]);
    expect(verifySettlement(nets, simplifyDebts(nets))).toEqual({ ok: true });
  });

  it("an empty plan is right when everyone is already even", () => {
    expect(verifySettlement({ a: 0, b: 0 }, [])).toEqual({ ok: true });
    expect(verifySettlement({}, [])).toEqual({ ok: true });
  });
});

describe("verifySettlement: hand-made bad plans are caught with the right message", () => {
  const nets = { a: 500, b: -300, c: -200 };

  it("a fractional amount", () => {
    const p = problemsOf({ a: 0.5, b: -0.5 }, [{ from: "b", to: "a", amount: 0.5 }]);
    expect(p.some((x) => x.includes("positive whole number"))).toBe(true);
  });

  it("a zero or negative amount", () => {
    expect(problemsOf(nets, [{ from: "b", to: "a", amount: 0 }]).join("\n")).toMatch(
      /positive whole number/,
    );
    expect(
      problemsOf(nets, [
        { from: "a", to: "b", amount: -300 },
        { from: "c", to: "a", amount: 200 },
      ]).join("\n"),
    ).toMatch(/positive whole number/);
  });

  it("someone paying themselves", () => {
    const p = problemsOf(nets, [
      { from: "b", to: "b", amount: 300 },
      { from: "c", to: "a", amount: 200 },
    ]);
    expect(p.some((x) => x.includes("pays themselves"))).toBe(true);
  });

  it("a member who is not in the trip", () => {
    const p = problemsOf(nets, [
      { from: "b", to: "a", amount: 300 },
      { from: "zed", to: "a", amount: 200 },
    ]);
    expect(p.some((x) => x.includes("unknown member zed"))).toBe(true);
    // c was never paid off either
    expect(p).toContain("c is left with -200 after the plan");
  });

  it("a member who was already even being pulled in", () => {
    const p = problemsOf({ ...nets, d: 0 }, [
      { from: "b", to: "d", amount: 300 },
      { from: "d", to: "a", amount: 300 },
    ]);
    expect(p.some((x) => x.includes("d has nothing to settle"))).toBe(true);
  });

  it("amounts that leave someone still owing", () => {
    const p = problemsOf(nets, [
      { from: "b", to: "a", amount: 300 },
      { from: "c", to: "a", amount: 150 },
    ]);
    expect(p).toEqual(["a is left with 50 after the plan", "c is left with -50 after the plan"]);
  });

  it("the payment going the wrong way", () => {
    const p = problemsOf({ a: 100, b: -100 }, [{ from: "a", to: "b", amount: 100 }]);
    expect(p).toEqual(["a is left with 200 after the plan", "b is left with -200 after the plan"]);
  });

  it("more payments than people minus one, even if the totals come out right", () => {
    const p = problemsOf({ a: 300, b: -300 }, [
      { from: "b", to: "a", amount: 100 },
      { from: "b", to: "a", amount: 200 },
    ]);
    expect(p).toEqual(["2 transfers is more than the 1 needed at most"]);
  });

  it("any payment at all when nobody owes anything", () => {
    expect(problemsOf({ a: 0, b: 0 }, [{ from: "a", to: "b", amount: 1 }])).toContain(
      "1 transfers is more than the 0 needed at most",
    );
  });

  it("names the transfer in each message so it can be found", () => {
    const p = problemsOf(nets, [{ from: "b", to: "b", amount: 300 }]);
    expect(p[0]).toMatch(/^transfer #1 \(b → b, 300\)/);
  });
});

describe("settlementPlan: the checked plan used by the Balances screen and the report", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetSettlementCheck();
  });

  it("returns exactly what simplifyDebts returns and logs nothing when the plan is right", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const nets = { a: 700, b: -200, c: -500 };
    expect(settlementPlan(nets)).toEqual(simplifyDebts(nets));
    expect(spy).not.toHaveBeenCalled();
  });

  it("a broken solver is reported once, and its plan is still shown", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = () => [{ from: "b", to: "a", amount: 1 }];
    const nets = { a: 300, b: -300 };
    expect(settlementPlan(nets, broken)).toEqual([{ from: "b", to: "a", amount: 1 }]);
    expect(settlementPlan(nets, broken)).toHaveLength(1);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(at(spy.mock.calls, 0)[1])).toContain("a is left with 299");
  });

  it("is skipped in production builds", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NODE_ENV", "production");
    try {
      settlementPlan({ a: 1, b: -1 }, () => []);
    } finally {
      vi.unstubAllEnvs();
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it("buildReport's transfers pass the check", () => {
    const at = Date.UTC(2026, 11, 2, 6);
    const r = buildReport(
      [],
      [
        {
          id: "e1",
          title: "Hotel",
          amount: 9000,
          currency: "INR",
          fxRate: 1,
          paidBy: "a",
          spentAt: at,
          splitType: "equal",
          participants: [{ memberId: "a" }, { memberId: "b" }, { memberId: "c" }],
        },
        {
          id: "e2",
          title: "Cab",
          amount: 1500,
          currency: "INR",
          fxRate: 1,
          paidBy: "b",
          spentAt: at,
          splitType: "equal",
          participants: [{ memberId: "b" }, { memberId: "c" }],
        },
      ],
    );
    const nets = Object.fromEntries(r.perPerson.map((p) => [p.memberId, p.net]));
    expect(verifySettlement(nets, r.transfers)).toEqual({ ok: true });
  });
});
