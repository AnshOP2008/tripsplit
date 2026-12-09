import { describe, expect, it } from "vitest";
import type { Expense, Member, Stop, Trip } from "@/lib/domain";
import { tripContextText } from "@/lib/trip-context";

const trip = {
  id: "t",
  name: "Goa Trip",
  startDate: "2026-12-01",
  endDate: "2026-12-04",
  baseCurrency: "INR",
  timeZone: "Asia/Kolkata",
  status: "active",
  budget: 2000000,
} as Trip;
const member = (id: string, name: string, phone?: string): Member =>
  ({
    id,
    uid: id,
    name,
    role: "member",
    color: "#000",
    periods: [{ joinedAt: Date.UTC(2026, 11, 1), leftAt: null }],
    createdAt: 0,
    phone,
  }) as Member;
const members = [member("a", "Asha", "+919999999999"), member("b", "Bo")];
const stops = [
  { id: "s1", name: "Mumbai", arriveAt: null, departAt: null, notes: "" },
  { id: "s2", name: "Goa", arriveAt: null, departAt: null, notes: "" },
] as unknown as Stop[];
const exp = (i: number): Expense =>
  ({
    id: `e${i}`,
    title: `Expense number ${i} with a fairly long title`,
    amount: 10000 + i,
    currency: "INR",
    category: "food",
    spentAt: Date.UTC(2026, 11, 2) + i * 60_000,
    paidBy: "a",
    splitType: "equal",
    participants: [{ memberId: "a" }, { memberId: "b" }],
    deletedAt: null,
  }) as unknown as Expense;
const report = {
  total: 30000,
  expenseCount: 2,
  perPerson: [
    { memberId: "a", paid: 30000, consumed: 15000, net: 15000 },
    { memberId: "b", paid: 0, consumed: 15000, net: -15000 },
  ],
  byCategory: [{ category: "food", amount: 30000 }],
  byDay: [],
  transfers: [{ from: "b", to: "a", amount: 15000 }],
  unsimplifiedCount: 1,
  biggestExpense: null,
  topCategory: "food",
  priciestDay: null,
};

describe("tripContextText", () => {
  it("includes people, route, totals and the settle-up plan, marks me, and leaves out phone numbers", () => {
    const t = tripContextText({
      trip,
      members,
      stops,
      legs: [],
      expenses: [exp(1)],
      report,
      meId: "b",
    });
    expect(t).toContain("Bo (me)");
    expect(t).toContain("1. Mumbai");
    expect(t).toContain("Bo (me) pays Asha ₹150");
    expect(t).toContain("budget ₹20,000");
    expect(t).not.toContain("9999999999");
  });
  it("stays under the size cap and keeps the newest expenses", () => {
    const many = Array.from({ length: 300 }, (_, i) => exp(i));
    const t = tripContextText(
      { trip, members, stops, legs: [], expenses: many, report, meId: null },
      3000,
    );
    expect(t.length).toBeLessThanOrEqual(3100);
    expect(t).toContain("Expense number 299");
    expect(t).toMatch(/older expenses/);
  });
});
