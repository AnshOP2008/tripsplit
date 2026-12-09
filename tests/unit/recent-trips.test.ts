import { describe, expect, it } from "vitest";
import { distinctTrips, parseRecentTrips, type RecentTrip } from "@/lib/session";

const trip = (id: string, extra: Partial<RecentTrip> = {}): RecentTrip => ({
  id,
  name: `Trip ${id}`,
  at: 1,
  ...extra,
});

describe("parseRecentTrips", () => {
  it("reads nothing stored as no trips", () => {
    expect(parseRecentTrips(null)).toEqual([]);
  });
  it("returns the stored list", () => {
    const list = [trip("a"), trip("b")];
    expect(parseRecentTrips(JSON.stringify(list))).toEqual(list);
  });
  it.each(["{not json", '{"id":"a"}', "42", '"text"', "null"])(
    "treats malformed storage %s as no trips",
    (raw) => {
      expect(parseRecentTrips(raw)).toEqual([]);
    },
  );
});

describe("distinctTrips", () => {
  it("keeps only the newest copy of each example trip", () => {
    const list = [
      trip("new", { example: "rajasthan" }),
      trip("plain"),
      trip("old", { example: "rajasthan" }),
    ];
    expect(distinctTrips(list).map((t) => t.id)).toEqual(["new", "plain"]);
  });
  it("matches older demo copies by their name", () => {
    const list = [trip("x", { name: "Goa (demo)" }), trip("y", { name: "Goa (demo)" })];
    expect(distinctTrips(list).map((t) => t.id)).toEqual(["x"]);
  });
});
