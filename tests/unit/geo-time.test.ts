import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { estimateRoute, formatDistance, formatDuration, haversine } from "@/lib/geo";
import { formatDay, fromLocalInput, toLocalInput, tripDayNumber } from "@/lib/time";
import type { TravelMode } from "@/lib/domain";
import { at } from "../support/at";

const MODES: TravelMode[] = ["car", "bus", "train", "flight", "bike", "walk", "ferry", "metro"];
const point = fc.record({
  lat: fc.double({ min: -80, max: 80, noNaN: true }),
  lng: fc.double({ min: -179, max: 179, noNaN: true }),
});

describe("haversine", () => {
  it("one degree of latitude is about 111 km anywhere", () => {
    expect(haversine({ lat: 0, lng: 10 }, { lat: 1, lng: 10 })).toBeCloseTo(111_195, -2);
    expect(haversine({ lat: 45, lng: -70 }, { lat: 46, lng: -70 })).toBeCloseTo(111_195, -2);
  });

  it("half way round the equator is half the Earth's circumference", () => {
    expect(haversine({ lat: 0, lng: 0 }, { lat: 0, lng: 180 })).toBeCloseTo(Math.PI * 6371e3, -1);
  });

  it("crossing the date line takes the short way", () => {
    expect(haversine({ lat: 0, lng: 179.5 }, { lat: 0, lng: -179.5 }) / 1000).toBeCloseTo(111.2, 0);
  });

  it("property: symmetric, non-negative and obeys the triangle inequality", () => {
    fc.assert(
      fc.property(point, point, point, (a, b, c) => {
        const ab = haversine(a, b);
        expect(ab).toBeGreaterThanOrEqual(0);
        expect(ab).toBeCloseTo(haversine(b, a), 6);
        expect(ab).toBeLessThanOrEqual(haversine(a, c) + haversine(c, b) + 1e-6);
      }),
    );
  });
});

describe("estimateRoute", () => {
  const goa = { lat: 15.4909, lng: 73.8278 };
  const pune = { lat: 18.5204, lng: 73.8567 };

  it("property: every mode is marked as an estimate, is the same both ways and never shorter than a straight line", () => {
    fc.assert(
      fc.property(point, point, fc.constantFrom(...MODES), (a, b, mode) => {
        const there = estimateRoute(a, b, mode);
        const back = estimateRoute(b, a, mode);
        expect(there.estimated).toBe(true);
        expect(there.distanceM).toBeGreaterThanOrEqual(haversine(a, b));
        expect(there.durationS).toBeCloseTo(back.durationS, 3);
      }),
    );
  });

  it("road and rail paths are a straight segment from start to end", () => {
    expect(estimateRoute(goa, pune, "train").path).toEqual([
      [goa.lat, goa.lng],
      [pune.lat, pune.lng],
    ]);
  });

  it("a flight arc starts and ends at the two airports and bends off the straight line", () => {
    const { path } = estimateRoute(goa, pune, "flight");
    expect(path[0]).toEqual([goa.lat, goa.lng]);
    expect(at(path, 20)[0]).toBeCloseTo(pune.lat, 9);
    expect(at(path, 20)[1]).toBeCloseTo(pune.lng, 9);
    const mid = at(path, 10);
    const straight: [number, number] = [(goa.lat + pune.lat) / 2, (goa.lng + pune.lng) / 2];
    expect(Math.hypot(mid[0] - straight[0], mid[1] - straight[1])).toBeGreaterThan(0.1);
  });

  it("standing still costs only the fixed overhead of the mode", () => {
    expect(estimateRoute(goa, goa, "car").durationS).toBe(0);
    expect(estimateRoute(goa, goa, "bus").durationS).toBe(15 * 60);
    expect(estimateRoute(goa, goa, "flight").durationS).toBe(150 * 60);
  });

  it("over the same distance walking is slowest and a car beats a bus", () => {
    const t = (m: TravelMode) => estimateRoute(goa, pune, m).durationS;
    for (const m of MODES.filter((x) => x !== "walk")) expect(t("walk")).toBeGreaterThan(t(m));
    expect(t("car")).toBeLessThan(t("bus"));
  });
});

describe("formatDistance and formatDuration at their switch-over points", () => {
  it.each([
    [0, "0 m"],
    [999, "999 m"],
    [1000, "1.0 km"],
    [9_949, "9.9 km"],
    [9_999, "10.0 km"],
    [10_000, "10 km"],
    [1_234_567, "1235 km"],
  ])("%d m → %s", (m, s) => expect(formatDistance(m)).toBe(s));

  it.each([
    [0, "0 min"],
    [29, "0 min"],
    [59 * 60, "59 min"],
    [59 * 60 + 31, "1 h"], // rounds to 60 min
    [61 * 60, "1 h 1 min"],
    [26 * 3600, "26 h"],
  ])("%d s → %s", (s, out) => expect(formatDuration(s)).toBe(out));
});

describe("trip time zones", () => {
  it("round-trips local input in a zone behind UTC, across a daylight-saving change", () => {
    for (const local of ["2026-03-07T22:15", "2026-03-09T08:00", "2026-11-02T12:00"]) {
      expect(toLocalInput(fromLocalInput(local, "America/New_York"), "America/New_York")).toBe(
        local,
      );
    }
    expect(new Date(fromLocalInput("2026-07-01T12:00", "America/New_York")).toISOString()).toBe(
      "2026-07-01T16:00:00.000Z",
    );
    expect(new Date(fromLocalInput("2026-12-01T12:00", "America/New_York")).toISOString()).toBe(
      "2026-12-01T17:00:00.000Z",
    );
  });

  it("handles a quarter-hour zone (Nepal, UTC+5:45)", () => {
    expect(new Date(fromLocalInput("2026-12-04T10:00", "Asia/Kathmandu")).toISOString()).toBe(
      "2026-12-04T04:15:00.000Z",
    );
  });

  it("property: any minute round-trips through Asia/Kolkata", () => {
    fc.assert(
      fc.property(fc.integer({ min: Date.UTC(2020, 0, 1), max: Date.UTC(2035, 0, 1) }), (t) => {
        const minute = Math.floor(t / 60_000) * 60_000;
        expect(fromLocalInput(toLocalInput(minute, "Asia/Kolkata"), "Asia/Kolkata")).toBe(minute);
      }),
    );
  });

  it("counts the start date as day 1 and the day before as day 0", () => {
    expect(
      tripDayNumber(Date.parse("2026-12-02T00:00:00+05:30"), "2026-12-02", "Asia/Kolkata"),
    ).toBe(1);
    expect(
      tripDayNumber(Date.parse("2026-12-01T23:59:00+05:30"), "2026-12-02", "Asia/Kolkata"),
    ).toBe(0);
  });

  it("the same instant can be a different trip day in a different zone", () => {
    const t = Date.parse("2026-12-02T03:00:00Z");
    expect(tripDayNumber(t, "2026-12-02", "Asia/Tokyo")).toBe(1);
    expect(tripDayNumber(t, "2026-12-02", "America/Los_Angeles")).toBe(0);
  });

  it("formats the weekday of the trip's own calendar day", () => {
    const t = Date.parse("2026-12-04T20:00:00Z"); // Saturday 01:30 in India, Friday in the UK
    expect(formatDay(t, "Asia/Kolkata")).toMatch(/Sat/);
    expect(formatDay(t, "Europe/London")).toMatch(/Fri/);
  });
});
