import { describe, expect, it } from "vitest";
import { fromLocalInput, toLocalInput, tripDayNumber, timeAgo } from "@/lib/time";
import { estimateRoute, formatDistance, formatDuration, haversine } from "@/lib/geo";
import { initials } from "@/lib/labels";
import { currencyDigits, formatMoney, fromMinor, toMinor } from "@/lib/money";
import { ruleParse } from "@/lib/ai-client";

/** Small helpers the screens rely on: time zones, distances, money input and the no-AI sentence parser. */
const DELHI = { lat: 28.6139, lng: 77.209 };
const JAIPUR = { lat: 26.9124, lng: 75.7873 };

describe("time zones (trip times are stored as UTC and shown in the trip's zone)", () => {
  it("round-trips a datetime-local value in Asia/Kolkata", () => {
    const t = fromLocalInput("2026-12-04T09:30", "Asia/Kolkata");
    expect(new Date(t).toISOString()).toBe("2026-12-04T04:00:00.000Z");
    expect(toLocalInput(t, "Asia/Kolkata")).toBe("2026-12-04T09:30");
  });

  it("numbers trip days from the start date in the trip's zone", () => {
    expect(tripDayNumber(Date.parse("2026-12-02T20:00:00Z"), "2026-12-02", "Asia/Kolkata")).toBe(2); // 01:30 IST on 3 Dec
    expect(tripDayNumber(Date.parse("2026-12-05T06:00:00Z"), "2026-12-02", "Asia/Kolkata")).toBe(4); // Neha's join day in §9
  });

  it("describes recent times in words", () => {
    expect(timeAgo(Date.now() - 10_000)).toBe("just now");
    expect(timeAgo(Date.now() - 5 * 60_000)).toBe("5 min ago");
    expect(timeAgo(Date.now() - 3 * 3600_000)).toBe("3 h ago");
    expect(timeAgo(Date.now() - 2 * 86_400_000)).toBe("2 d ago");
  });
});

describe("distances and travel-time estimates", () => {
  it("measures Delhi → Jaipur as the crow flies (~235 km)", () => {
    expect(haversine(DELHI, JAIPUR) / 1000).toBeGreaterThan(230);
    expect(haversine(DELHI, JAIPUR) / 1000).toBeLessThan(240);
    expect(haversine(DELHI, DELHI)).toBe(0);
  });

  it("estimates each mode with its own speed and overhead, so a flight isn't faster on a short hop", () => {
    const car = estimateRoute(DELHI, JAIPUR, "car");
    const train = estimateRoute(DELHI, JAIPUR, "train");
    const walk = estimateRoute(DELHI, JAIPUR, "walk");
    const flight = estimateRoute(DELHI, JAIPUR, "flight");
    expect(car.estimated).toBe(true);
    expect(walk.durationS).toBeGreaterThan(car.durationS * 10);
    expect(flight.durationS).toBeGreaterThan(2.5 * 3600); // 150 min airport overhead
    expect(train.durationS).toBeLessThan(car.durationS + 3600);
    expect(flight.path).toHaveLength(21); // drawn as a curved arc
    expect(car.path).toHaveLength(2);
  });

  it("formats distances and durations for people", () => {
    expect(formatDistance(850)).toBe("850 m");
    expect(formatDistance(2_340)).toBe("2.3 km");
    expect(formatDistance(282_400)).toBe("282 km");
    expect(formatDuration(45 * 60)).toBe("45 min");
    expect(formatDuration(5 * 3600)).toBe("5 h");
    expect(formatDuration(5 * 3600 + 12 * 60)).toBe("5 h 12 min");
  });
});

describe("money input and display (integer minor units)", () => {
  it("knows each currency's minor digits", () => {
    expect(currencyDigits("INR")).toBe(2);
    expect(currencyDigits("JPY")).toBe(0);
    expect(currencyDigits("KWD")).toBe(3);
    expect(currencyDigits("NOT-A-CODE")).toBe(2);
  });

  it("parses what people type, including commas and symbols, rounding half up", () => {
    expect(toMinor("2,400", "INR")).toBe(240000);
    expect(toMinor("₹ 1,234.5", "INR")).toBe(123450);
    expect(toMinor("99.995", "INR")).toBe(10000);
    expect(toMinor("1500", "JPY")).toBe(1500);
    expect(toMinor(12.5, "EUR")).toBe(1250);
    expect(toMinor("abc", "INR")).toBeNaN();
    expect(toMinor("", "INR")).toBeNaN();
    expect(fromMinor(290000, "INR")).toBe(2900);
  });

  it("formats amounts the Indian way and drops .00", () => {
    expect(formatMoney(290000, "INR")).toBe("₹2,900");
    expect(formatMoney(12345678, "INR")).toBe("₹1,23,456.78");
    expect(formatMoney(-30000, "INR", { sign: true })).toMatch(/^[−-]₹300$/);
  });
});

describe("names", () => {
  it("makes avatar initials from up to two words", () => {
    expect(initials("Aman")).toBe("A");
    expect(initials("riya sharma")).toBe("RS");
    expect(initials("  Neha   K  Singh ")).toBe("NK");
  });
});

describe("type an expense as a sentence (built-in parser, no AI call)", () => {
  const members = ["Aman", "Riya", "Karan", "Neha"];
  it("reads payer, amount, title and an all-members split", () => {
    const r = ruleParse("Riya paid 2400 for dinner, split all", members, "Aman");
    expect(r?.amount).toBe(2400);
    expect(r?.paidBy).toBe("Riya");
    expect(r?.title?.toLowerCase()).toContain("dinner");
    expect(r?.category).toBe("food");
  });

  it("returns null when it isn't confident, so the AI (or the user) takes over", () => {
    expect(ruleParse("hmm", members, "Aman")).toBeNull();
  });
});
