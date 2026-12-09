import { describe, expect, it } from "vitest";
import { ruleParse, totalFromText } from "@/lib/ai-client";

/** The no-AI sentence parser: many ways people type an expense. */
const members = ["Aman", "Riya", "Karan", "Neha"];
const parse = (s: string) => ruleParse(s, members, "Aman");

describe("ruleParse: picking the amount", () => {
  it("does not take the day number as the price (regression: 'Day 2 dinner 2400' gave 2)", () => {
    expect(parse("Day 2 dinner 2400")).toMatchObject({
      amount: 2400,
      title: "Dinner",
      category: "food",
    });
  });

  it("skips night, people and time counts", () => {
    expect(parse("2 nights hotel 5000")?.amount).toBe(5000);
    expect(parse("lunch for 4 people 1600")?.amount).toBe(1600);
    expect(parse("dinner at 9 pm 3200")?.amount).toBe(3200);
    expect(parse("room 204 hotel 4500")?.amount).toBe(4500);
  });

  it("a number with a currency mark wins over an earlier bare number", () => {
    expect(parse("3 of us had lunch ₹900")?.amount).toBe(900);
    expect(parse("Day 3 cab rs. 650")?.amount).toBe(650);
  });

  it("reads thousands separators and decimals", () => {
    expect(parse("Riya paid 1,250.50 for lunch")?.amount).toBe(1250.5);
    expect(parse("hotel 12,000")?.amount).toBe(12000);
  });

  it("reads 'k' as thousands", () => {
    expect(parse("hotel 2.5k")?.amount).toBe(2500);
    expect(parse("Karan paid 3k for the safari")?.amount).toBe(3000);
  });

  it("recognises dollars and euros, and leaves rupees to the trip currency", () => {
    expect(parse("I paid $40 for coffee")).toMatchObject({ amount: 40, currency: "USD" });
    expect(parse("paid 25 usd for the museum")).toMatchObject({ amount: 25, currency: "USD" });
    expect(parse("40 dollars taxi")).toMatchObject({ amount: 40, currency: "USD" });
    expect(parse("museum 18 euros")).toMatchObject({ amount: 18, currency: "EUR" });
    expect(parse("€30 dinner")).toMatchObject({ amount: 30, currency: "EUR" });
    expect(parse("₹1200 scooter")?.currency).toBeUndefined();
  });

  it("skips an hours count, and 'rs' at the end of a word is not rupees", () => {
    expect(parse("guide 2 hours 1800")?.amount).toBe(1800);
  });

  it("gives up without any usable number", () => {
    expect(parse("dinner")).toBeNull();
    expect(parse("Day 2 dinner")).toBeNull();
    expect(parse("dinner 0")).toBeNull();
  });
});

describe("ruleParse: payer, title, split, category and date", () => {
  it("'I paid' means the current user", () => {
    expect(parse("I paid 500 for chai")?.paidBy).toBe("me");
  });

  it("a member's name at the start is the payer, in any case", () => {
    expect(parse("neha spent 700 on snacks")?.paidBy).toBe("Neha");
    expect(parse("Karan bought tickets 1200")?.paidBy).toBe("Karan");
  });

  it("an unknown first word does not invent a payer", () => {
    expect(parse("Someone paid 400 for parking")?.paidBy).toBeUndefined();
  });

  it("takes the title from 'for …' and capitalises it", () => {
    expect(parse("Aman paid 800 for the boat ride, split all")?.title).toBe("Boat ride");
    expect(parse("paid 300 for momos")?.title).toBe("Momos");
  });

  it("falls back to the category word as the title", () => {
    expect(parse("Riya 600 cab")).toMatchObject({ title: "Cab", category: "transport" });
  });

  it("returns null when there is an amount but no title or category word", () => {
    expect(parse("Riya paid 600")).toBeNull();
  });

  it("'split all' / 'with everyone' means the whole group", () => {
    expect(parse("Riya paid 2400 for dinner, split all")?.splitWith).toEqual(["all"]);
    expect(parse("I paid 900 for lunch with everyone")?.splitWith).toEqual(["all"]);
  });

  it("names after 'between' and 'me' become the split list, without repeats", () => {
    expect(parse("I paid ₹1200 scooter split between me, Karan and Neha")?.splitWith).toEqual([
      "Karan",
      "Neha",
      "Aman",
    ]);
    expect(parse("I paid 500 for coffee with Riya and riya")?.splitWith).toEqual(["Riya"]);
  });

  it("no split words means no split list (the form default applies)", () => {
    expect(parse("Riya paid 2400 for dinner")?.splitWith).toBeUndefined();
  });

  it.each([
    ["hotel 4000", "stay"],
    ["airbnb 9000", "stay"],
    ["biryani 650", "food"],
    ["petrol 2000", "transport"],
    ["fort entry 300", "activities"],
    ["souvenirs 1500", "shopping"],
  ])("'%s' is %s", (text, category) => {
    expect(parse(text)?.category).toBe(category);
  });

  it("'yesterday' sets yesterday's date", () => {
    const want = new Date(Date.now() - 86_400_000).toLocaleDateString("en-CA");
    expect(parse("yesterday lunch 450")?.date).toBe(want);
    expect(parse("lunch 450")?.date).toBeUndefined();
  });
});

describe("totalFromText: the grand total in receipt text read on the phone", () => {
  it("prefers the last line that says total", () => {
    const r = totalFromText(
      "Cafe Sunrise\nMasala dosa 120.00\nCoffee 80.00\nSub total 200.00\nGST 10.00\nGrand Total 210.00",
    );
    expect(r).toEqual({ amount: 210, title: "Cafe Sunrise" });
  });

  it("falls back to the largest amount when no line says total", () => {
    expect(totalFromText("Hotel Lake View\nRoom 3,500.00\nFood 1,200.00").amount).toBe(3500);
  });

  it("ignores short numbers like quantities and table numbers", () => {
    expect(totalFromText("Table 12\nPaneer 2 x 250.00\nAmount due 500.00").amount).toBe(500);
  });

  it("returns no amount for text without prices", () => {
    expect(totalFromText("thank you\nvisit again").amount).toBeUndefined();
    expect(totalFromText("").title).toBeUndefined();
  });
});
