import { describe, expect, it } from "vitest";
import { aiPayload, buildInsights, payloadHash, type TripInput } from "@/lib/insights";
import { fromMinor } from "@/lib/money";

const P = [{ joinedAt: 0, leftAt: null }];
const trip = (
  id: string,
  start: string,
  end: string,
  expenses: TripInput["expenses"],
  extra: Partial<TripInput> = {},
): TripInput => ({
  id,
  name: `Trip ${id}`,
  startDate: start,
  endDate: end,
  currency: "INR",
  route: ["Delhi", "Jaipur"],
  me: "me",
  members: [
    { id: "me", name: "Me", periods: P },
    { id: "x", name: "X", periods: P },
  ],
  expenses,
  settlements: [],
  ...extra,
});
const exp = (
  id: string,
  amount: number,
  category: string,
  paidBy = "me",
  participants = ["me", "x"],
  notes?: string,
) => ({
  id,
  title: id,
  amount,
  currency: "INR",
  fxRate: 1,
  paidBy,
  spentAt: 10,
  splitType: "equal" as const,
  participants: participants.map((memberId) => ({ memberId })),
  category,
  notes,
});

describe("personal insights (deterministic numbers for the AI)", () => {
  const a = trip("a", "2026-01-01", "2026-01-02", [
    exp("hotel", 400000, "stay"),
    exp("dinner", 100000, "food", "x"),
  ]);
  const b = trip(
    "b",
    "2026-03-01",
    "2026-03-03",
    [exp("thali", 60000, "food", "me", ["me"], "only veg place")],
    {
      settlements: [
        { id: "s", from: "x", to: "me", amount: 100, paidAt: 20, payerNote: "my half of the cab" },
      ],
    },
  );
  const i = buildInsights([a, b]);

  it("my share, days, per-day and group comparison come from the money engine", () => {
    expect(i.trips.map((t) => t.id)).toEqual(["b", "a"]); // newest first
    const ta = i.trips.find((t) => t.id === "a")!;
    expect(ta.myShare).toBe(250000);
    expect(ta.myPaid).toBe(400000);
    expect(ta.total).toBe(500000);
    expect(ta.groupAvg).toBe(250000);
    expect(ta.days).toBe(2);
    expect(ta.perDay).toBe(125000);
    expect(i.totalShare).toBe(310000);
    expect(i.avgPerDay).toBe(Math.round(310000 / 5));
  });

  it("category mix of MY share, with percentages", () => {
    expect(i.byCategory).toEqual([
      { category: "stay", amount: 200000, pct: 65 },
      { category: "food", amount: 110000, pct: 35 },
    ]);
  });

  it("collects my payment and expense notes for context", () => {
    expect(i.notes).toEqual(
      expect.arrayContaining(["my half of the cab", "thali: only veg place"]),
    );
  });

  it("AI payload is small, has whole units and no other people's names", () => {
    const p = aiPayload(i, fromMinor);
    expect(p.trips[1]?.myShare).toBe(2500);
    const text = JSON.stringify(p);
    expect(text).not.toContain('"X"');
    expect(text.length).toBeLessThan(1200);
    expect(payloadHash(p)).toBe(payloadHash(aiPayload(buildInsights([a, b]), fromMinor)));
    expect(payloadHash(p)).not.toBe(payloadHash(aiPayload(buildInsights([a]), fromMinor)));
  });
});
