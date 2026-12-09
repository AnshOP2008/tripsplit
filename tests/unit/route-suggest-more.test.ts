import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { at } from "../support/at";
import { estimateRoute, haversine } from "@/lib/geo";
import {
  googleFlights,
  googleMapsDirections,
  suggestMode,
  suggestTimes,
} from "@/lib/route-suggest";

/** A point `km` kilometres due north of (20, 75) — one degree of latitude is ~111.19 km. */
const base = { lat: 20, lng: 75 };
const north = (km: number) => ({ lat: 20 + km / 111.195, lng: 75 });
const Q = 15 * 60_000;

describe("suggestMode: thresholds and invariants", () => {
  it("walks just under 2 km and switches to a cab just over it", () => {
    expect(suggestMode(base, north(1.9)).mode).toBe("walk");
    const r = suggestMode(base, north(2.1));
    expect(r.mode).toBe("car");
    expect(r.reason).toMatch(/Short hop/);
  });

  it("calls a 50 km leg a plain door-to-door drive", () => {
    const r = suggestMode(base, north(50));
    expect(r).toMatchObject({ mode: "car", reason: "Quickest door to door" });
  });

  it("keeps the car at 100 km (train allowed but slower with station time) and picks the train at 250 km", () => {
    expect(suggestMode(base, north(100)).mode).toBe("car");
    const r = suggestMode(base, north(250));
    expect(r.mode).toBe("train");
    expect(r.reason).toMatch(/group can rest/);
  });

  it("never flies below 450 km, even where a flight would be quicker, and flies at 1000 km", () => {
    expect(suggestMode(base, north(400)).mode).toBe("train");
    expect(suggestMode(base, north(1000)).mode).toBe("flight");
  });

  it("reports exactly the estimated duration of the mode it picked", () => {
    for (const km of [1, 10, 120, 300, 900]) {
      const b = north(km);
      const r = suggestMode(base, b);
      expect(r.durationS).toBeCloseTo(estimateRoute(base, b, r.mode).durationS, 6);
    }
  });

  it("property: the pick is never slower than driving, and is the same in both directions", () => {
    fc.assert(
      fc.property(fc.double({ min: 2.5, max: 3000, noNaN: true }), (km) => {
        const b = north(km);
        const r = suggestMode(base, b);
        expect(r.durationS).toBeLessThanOrEqual(estimateRoute(base, b, "car").durationS + 1e-6);
        expect(suggestMode(b, base).mode).toBe(r.mode);
        expect(haversine(base, b) / 1000).toBeCloseTo(km, 0);
      }),
      { numRuns: 200 },
    );
  });
});

describe("suggestTimes: rounding, defaults and invalid input", () => {
  const stops = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `s${i}`, arriveAt: null, departAt: null }));

  it("rounds the first arrival up to the next quarter hour even with a zero-length leg", () => {
    const start = Date.UTC(2026, 0, 1, 9, 7);
    const out = suggestTimes(stops(2), [0], start);
    expect(at(out, 1).arriveAt).toBe(Date.UTC(2026, 0, 1, 9, 15));
  });

  it("treats a missing or negative leg time as zero travel", () => {
    const start = Date.UTC(2026, 0, 1, 9, 0);
    expect(at(suggestTimes(stops(2), [null], start), 1).arriveAt).toBe(start);
    expect(at(suggestTimes(stops(2), [-3600], start), 1).arriveAt).toBe(start);
    expect(at(suggestTimes(stops(2), [], start), 1).arriveAt).toBe(start);
  });

  it("ignores a planned stay whose leave time is not after its arrival and uses the default stay", () => {
    const start = Date.UTC(2026, 0, 1, 9, 0);
    const bad = [{ id: "a" }, { id: "b", arriveAt: 5_000, departAt: 5_000 }, { id: "c" }];
    const out = suggestTimes(bad, [3600, 3600], start, 2);
    expect(at(out, 1).departAt! - at(out, 1).arriveAt!).toBe(2 * 3_600_000);
  });

  it("keeps the first stop's own arrival and leaves the last stop without a leave time", () => {
    const out = suggestTimes(
      [{ id: "a", arriveAt: 42 }, { id: "b" }, { id: "c" }],
      [600, 600],
      Q * 100,
    );
    expect(at(out, 0)).toEqual({ id: "a", arriveAt: 42, departAt: Q * 100 });
    expect(out.at(-1)!.departAt).toBeNull();
    expect(out.map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("property: every later arrival is on a quarter hour and no earlier than leaving the previous stop plus travel", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 20_000 }), { minLength: 1, maxLength: 8 }),
        fc.integer({ min: 0, max: 10 ** 12 }),
        (legs, start) => {
          const out = suggestTimes(stops(legs.length + 1), legs, start);
          expect(out).toHaveLength(legs.length + 1);
          for (let i = 1; i < out.length; i++) {
            const prevLeave = at(out, i - 1).departAt!;
            expect(at(out, i).arriveAt! % Q).toBe(0);
            expect(at(out, i).arriveAt!).toBeGreaterThanOrEqual(prevLeave + at(legs, i - 1) * 1000);
            expect(at(out, i).arriveAt! - (prevLeave + at(legs, i - 1) * 1000)).toBeLessThan(Q);
          }
        },
      ),
    );
  });
});

describe("Google Maps and Flights links", () => {
  const pts = [
    { lat: 26.912434, lng: 75.787271 },
    { lat: 26.4499, lng: 74.6399 },
    { lat: 26.4897, lng: 74.5511 },
  ];

  it("has no waypoints for two points and rounds coordinates to 5 decimals", () => {
    const u = new URL(googleMapsDirections([at(pts, 0), at(pts, 2)]));
    expect(u.searchParams.get("origin")).toBe("26.91243,75.78727");
    expect(u.searchParams.get("destination")).toBe("26.48970,74.55110");
    expect(u.searchParams.has("waypoints")).toBe(false);
    expect(u.searchParams.get("api")).toBe("1");
  });

  it("joins middle stops as pipe-separated waypoints", () => {
    const u = new URL(googleMapsDirections(pts));
    expect(u.searchParams.get("waypoints")).toBe("26.44990,74.63990");
  });

  it("maps every travel mode onto a Google Maps travel mode", () => {
    const mode = (m: Parameters<typeof googleMapsDirections>[1]) =>
      new URL(googleMapsDirections(pts, m)).searchParams.get("travelmode");
    expect(mode("walk")).toBe("walking");
    for (const m of ["bus", "train", "metro", "ferry"] as const) expect(mode(m)).toBe("transit");
    for (const m of ["car", "bike", "flight"] as const) expect(mode(m)).toBe("driving");
    expect(mode(undefined)).toBe("driving");
  });

  it("encodes city names with spaces and symbols in the Flights search", () => {
    const url = googleFlights("New Delhi", "Goa & Panaji");
    expect(url.startsWith("https://www.google.com/travel/flights?q=")).toBe(true);
    expect(new URL(url).searchParams.get("q")).toBe("Flights from New Delhi to Goa & Panaji");
  });
});
