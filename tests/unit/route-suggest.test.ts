import { describe, expect, it } from "vitest";
import { googleMapsDirections, suggestMode, suggestTimes } from "@/lib/route-suggest";
import { at } from "../support/at";

const delhi = { lat: 28.6139, lng: 77.209 };
const jaipur = { lat: 26.9124, lng: 75.7873 };
const ajmer = { lat: 26.4499, lng: 74.6399 };
const pushkar = { lat: 26.4897, lng: 74.5511 };
const mumbai = { lat: 19.076, lng: 72.8777 };

describe("suggestMode", () => {
  it("walks very short hops", () =>
    expect(suggestMode(pushkar, { lat: 26.49, lng: 74.555 }).mode).toBe("walk"));
  it("drives short legs", () => expect(suggestMode(ajmer, pushkar).mode).toBe("car"));
  it("flies long legs", () => expect(suggestMode(delhi, mumbai).mode).toBe("flight"));
  it("gives a positive duration and a reason", () => {
    const s = suggestMode(delhi, jaipur);
    expect(s.durationS).toBeGreaterThan(3600);
    expect(s.reason.length).toBeGreaterThan(5);
  });
});

describe("suggestTimes", () => {
  const H = 3_600_000;
  const start = Date.UTC(2026, 11, 1, 2, 30); // any instant
  it("rolls forward: leave + travel (rounded to 15 min) = arrive, keeps planned stays", () => {
    const stops = [
      { id: "a", arriveAt: null, departAt: null },
      { id: "b", arriveAt: 1000, departAt: 1000 + 24 * H }, // a planned one-day stay
      { id: "c", arriveAt: null, departAt: null },
      { id: "d", arriveAt: null, departAt: null },
    ];
    const r = suggestTimes(stops, [4 * 3600 + 10 * 60, 1800, null], start);
    expect(at(r, 0)).toEqual({ id: "a", arriveAt: null, departAt: start });
    expect(at(r, 1).arriveAt).toBe(start + 4 * H + 15 * 60_000);
    expect(at(r, 1).departAt).toBe(at(r, 1).arriveAt! + 24 * H);
    expect(at(r, 2).arriveAt).toBe(at(r, 1).departAt! + 30 * 60_000);
    expect(at(r, 2).departAt).toBe(at(r, 2).arriveAt! + 3 * H); // default stay
    expect(at(r, 3)).toEqual({ id: "d", arriveAt: at(r, 2).departAt, departAt: null }); // unknown leg time = 0
    expect(r.every((s) => s.arriveAt === null || s.arriveAt % (15 * 60_000) === 0)).toBe(true);
  });
  it("handles empty and single-stop routes", () => {
    expect(suggestTimes([], [], start)).toEqual([]);
    expect(suggestTimes([{ id: "a", arriveAt: null, departAt: null }], [], start)).toHaveLength(1);
  });
});

describe("googleMapsDirections", () => {
  it("builds a keyless directions URL with waypoints and mode", () => {
    const u = new URL(googleMapsDirections([delhi, jaipur, ajmer], "train"));
    expect(u.hostname).toBe("www.google.com");
    expect(u.searchParams.get("api")).toBe("1");
    expect(u.searchParams.get("origin")).toBe("28.61390,77.20900");
    expect(u.searchParams.get("waypoints")).toBe("26.91240,75.78730");
    expect(u.searchParams.get("travelmode")).toBe("transit");
  });
});
