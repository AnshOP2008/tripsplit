import { describe, expect, it } from "vitest";
import { InsightsSchema, ParsedExpenseSchema, SuggestionSchema } from "@/lib/ai/schemas";
import { CATEGORIES } from "@/lib/domain";

/**
 * AI output is untrusted. Each schema must keep valid fields, drop (not crash on) invalid or
 * oversized ones, and never let a bad field poison the rest of the answer.
 */
describe("ParsedExpenseSchema (AI-proposed expense)", () => {
  it("keeps a fully valid proposal and normalises the currency to upper case", () => {
    const r = ParsedExpenseSchema.parse({
      title: "Dinner at Chokhi Dhani",
      amount: 2400,
      currency: "inr",
      category: "food",
      paidBy: "Riya",
      splitWith: ["Aman", "Neha"],
      date: "2026-12-04",
      notes: "Thali for 3",
    });
    expect(r).toEqual({
      title: "Dinner at Chokhi Dhani",
      amount: 2400,
      currency: "INR",
      category: "food",
      paidBy: "Riya",
      splitWith: ["Aman", "Neha"],
      date: "2026-12-04",
      notes: "Thali for 3",
    });
  });

  it("coerces a numeric string amount", () => {
    expect(ParsedExpenseSchema.parse({ amount: "1250.50" }).amount).toBe(1250.5);
  });

  it("drops non-positive, non-numeric and absurdly large amounts instead of failing", () => {
    for (const amount of [0, -5, "abc", 1e10]) {
      const r = ParsedExpenseSchema.safeParse({ title: "Taxi", amount });
      expect(r.success).toBe(true);
      expect(r.data?.amount).toBeUndefined();
      expect(r.data?.title).toBe("Taxi");
    }
  });

  it("drops a currency that is not a 3-letter code", () => {
    expect(ParsedExpenseSchema.parse({ currency: "RUPEES" }).currency).toBeUndefined();
    expect(ParsedExpenseSchema.parse({ currency: "US" }).currency).toBeUndefined();
  });

  it("drops a category outside the app's list, and accepts every app category", () => {
    expect(ParsedExpenseSchema.parse({ category: "fuel" }).category).toBeUndefined();
    for (const c of CATEGORIES) expect(ParsedExpenseSchema.parse({ category: c }).category).toBe(c);
  });

  it("drops dates that are not YYYY-MM-DD", () => {
    for (const date of ["04/12/2026", "2026-12-4", "tomorrow", "2026-12-04T10:00"]) {
      expect(ParsedExpenseSchema.parse({ date }).date).toBeUndefined();
    }
  });

  it("drops oversized text fields and over-long split lists", () => {
    const r = ParsedExpenseSchema.parse({
      title: "x".repeat(81),
      paidBy: "y".repeat(41),
      notes: "z".repeat(301),
      splitWith: Array.from({ length: 31 }, (_, i) => `p${i}`),
    });
    expect(r).toEqual({});
  });

  it("accepts text fields exactly at their limits", () => {
    const r = ParsedExpenseSchema.parse({
      title: "x".repeat(80),
      notes: "z".repeat(300),
      splitWith: Array(30).fill("a"),
    });
    expect(r.title).toHaveLength(80);
    expect(r.notes).toHaveLength(300);
    expect(r.splitWith).toHaveLength(30);
  });

  it("rejects input that is not an object at all", () => {
    expect(ParsedExpenseSchema.safeParse("spent 500 on food").success).toBe(false);
    expect(ParsedExpenseSchema.safeParse(null).success).toBe(false);
  });
});

describe("SuggestionSchema (place suggestions)", () => {
  it("fills safe defaults for an empty answer", () => {
    expect(SuggestionSchema.parse({})).toEqual({ summary: "", mustSee: [], food: [], tips: [] });
  });

  it("keeps valid lists and defaults a missing 'why' to an empty string", () => {
    const r = SuggestionSchema.parse({
      summary: "Pink City",
      mustSee: [{ name: "Hawa Mahal" }],
      tips: ["Go early"],
    });
    expect(r.mustSee).toEqual([{ name: "Hawa Mahal", why: "" }]);
    expect(r.tips).toEqual(["Go early"]);
  });

  it("empties a list that is too long or has an item without a valid name", () => {
    const seven = Array.from({ length: 7 }, (_, i) => ({ name: `P${i}`, why: "" }));
    expect(SuggestionSchema.parse({ mustSee: seven }).mustSee).toEqual([]);
    expect(SuggestionSchema.parse({ food: [{ name: "n".repeat(81) }] }).food).toEqual([]);
    expect(SuggestionSchema.parse({ tips: ["a", "b", "c", "d", "e"] }).tips).toEqual([]);
  });

  it("a bad field does not affect the good ones", () => {
    const r = SuggestionSchema.parse({
      summary: "s".repeat(401),
      bestTime: "Oct to Mar",
      food: [{ name: "Lassiwala", why: "Famous lassi" }],
    });
    expect(r.summary).toBe("");
    expect(r.bestTime).toBe("Oct to Mar");
    expect(r.food).toEqual([{ name: "Lassiwala", why: "Famous lassi" }]);
  });
});

describe("InsightsSchema (personal spending insights)", () => {
  it("keeps valid insights", () => {
    const v = {
      summary: "You spend most on food",
      spending: ["Food is 40%"],
      lastTrip: "Goa was cheaper",
      nextTrips: [{ place: "Udaipur", why: "Lakes" }],
    };
    expect(InsightsSchema.parse(v)).toEqual(v);
  });

  it("defaults every field when the model returns junk types", () => {
    expect(
      InsightsSchema.parse({ summary: 42, spending: "lots", lastTrip: null, nextTrips: {} }),
    ).toEqual({
      summary: "",
      spending: [],
      lastTrip: "",
      nextTrips: [],
    });
  });

  it("caps the number of next-trip ideas at 3", () => {
    const four = Array.from({ length: 4 }, (_, i) => ({ place: `P${i}`, why: "" }));
    expect(InsightsSchema.parse({ nextTrips: four }).nextTrips).toEqual([]);
    expect(InsightsSchema.parse({ nextTrips: four.slice(0, 3) }).nextTrips).toHaveLength(3);
  });
});
