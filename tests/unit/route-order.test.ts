import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  EXACT_MAX_MIDDLE,
  MIN_SAVING_M,
  pathLength,
  shortestOrder,
  suggestShorterOrder,
  type DistanceFn,
  type OrderPoint,
} from "@/lib/route-order";
import { at } from "../support/at";

/** Flat-plane distance so expected answers are easy to reason about (1 unit = 1 m). */
const flat: DistanceFn = (a, b) => Math.hypot(a.lat - b.lat, a.lng - b.lng);
const pt = (id: string, x: number, y = 0): OrderPoint => ({ id, lat: x, lng: y });
const ids = (ps: OrderPoint[]) => ps.map((p) => p.id);

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) =>
    permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]),
  );
}
function bruteForce(points: OrderPoint[], dist: DistanceFn): number {
  const mid = points.slice(1, -1);
  return Math.min(
    ...permutations(mid).map((m) =>
      pathLength([at(points, 0), ...m, at(points, points.length - 1)], dist),
    ),
  );
}

const pointsArb = (min: number, max: number) =>
  fc
    .array(fc.tuple(fc.integer({ min: -1000, max: 1000 }), fc.integer({ min: -1000, max: 1000 })), {
      minLength: min,
      maxLength: max,
    })
    .map((xs) => xs.map(([x, y], i) => pt(`s${i}`, x, y)));

describe("shortestOrder", () => {
  it("untangles a zig-zag on a line, keeping start and end fixed", () => {
    const route = [
      pt("start", 0),
      pt("c", 30_000),
      pt("a", 10_000),
      pt("b", 20_000),
      pt("end", 40_000),
    ];
    expect(ids(shortestOrder(route, flat))).toEqual(["start", "a", "b", "c", "end"]);
  });

  it("leaves routes with fewer than two middle stops unchanged", () => {
    const route = [pt("a", 0), pt("b", 5), pt("c", 1)];
    expect(ids(shortestOrder(route, flat))).toEqual(["a", "b", "c"]);
    expect(shortestOrder(route, flat)).not.toBe(route);
  });

  it("property: the exact algorithm matches brute force on small routes", () => {
    fc.assert(
      fc.property(pointsArb(4, 8), (points) => {
        const best = shortestOrder(points, flat);
        expect(pathLength(best, flat)).toBeCloseTo(bruteForce(points, flat), 6);
      }),
      { numRuns: 150 },
    );
  });

  it("property: always a permutation with the same first and last stop, never longer than now", () => {
    fc.assert(
      fc.property(pointsArb(2, EXACT_MAX_MIDDLE + 8), (points) => {
        const best = shortestOrder(points, flat);
        expect(best[0]).toBe(points[0]);
        expect(best[best.length - 1]).toBe(points[points.length - 1]);
        expect([...ids(best)].sort()).toEqual([...ids(points)].sort());
        expect(pathLength(best, flat)).toBeLessThanOrEqual(pathLength(points, flat) + 1e-6);
      }),
      { numRuns: 100 },
    );
  });

  it("long routes (heuristic) still untangle a shuffled line", () => {
    const n = EXACT_MAX_MIDDLE + 6;
    const middle = Array.from({ length: n }, (_, i) => pt(`m${i}`, (i + 1) * 1000));
    const shuffled = [...middle].sort((a, b) => ((a.lat * 7919) % 13) - ((b.lat * 7919) % 13));
    const best = shortestOrder([pt("start", 0), ...shuffled, pt("end", (n + 1) * 1000)], flat);
    expect(pathLength(best, flat)).toBeCloseTo((n + 1) * 1000, 6);
  });
});

describe("suggestShorterOrder", () => {
  it("suggests the shorter order with the distance saved", () => {
    const s = suggestShorterOrder(
      [pt("start", 0), pt("c", 30_000), pt("a", 10_000), pt("b", 20_000), pt("end", 40_000)],
      flat,
    );
    expect(s?.order).toEqual(["start", "a", "b", "c", "end"]);
    expect(s?.bestM).toBeCloseTo(40_000);
    expect(s?.currentM).toBeCloseTo(80_000);
    expect(s?.savedM).toBeCloseTo(40_000);
  });

  it("stays quiet when the route is already the shortest", () => {
    expect(
      suggestShorterOrder([pt("a", 0), pt("b", 10_000), pt("c", 20_000), pt("d", 30_000)], flat),
    ).toBeNull();
  });

  it("stays quiet for savings below the thresholds", () => {
    // Saving of 1 km: below the 2 km minimum.
    const small = [pt("a", 0), pt("c", 1_000), pt("b", 500), pt("d", 100_000)];
    expect(MIN_SAVING_M).toBeGreaterThan(1_000);
    expect(suggestShorterOrder(small, flat)).toBeNull();
  });

  it("needs every stop located and at least two middle stops", () => {
    expect(
      suggestShorterOrder(
        [
          { id: "a", lat: 0, lng: 0 },
          { id: "b", lat: null, lng: 0 },
          { id: "c", lat: 1, lng: 1 },
          { id: "d", lat: 2, lng: 2 },
        ],
        flat,
      ),
    ).toBeNull();
    expect(suggestShorterOrder([pt("a", 0), pt("c", 30_000), pt("b", 10_000)], flat)).toBeNull();
  });

  it("does not second-guess the §9 Rajasthan route (Delhi → Jaipur → Ajmer → Pushkar → Udaipur)", () => {
    const rajasthan = [
      { id: "delhi", lat: 28.6139, lng: 77.209 },
      { id: "jaipur", lat: 26.9124, lng: 75.7873 },
      { id: "ajmer", lat: 26.4499, lng: 74.6399 },
      { id: "pushkar", lat: 26.4897, lng: 74.5511 },
      { id: "udaipur", lat: 24.5854, lng: 73.7125 },
    ];
    expect(suggestShorterOrder(rajasthan)).toBeNull();
    // Swapping Jaipur and Pushkar is a detour the real-world (haversine) check catches.
    const detour = [0, 3, 2, 1, 4].map((i) => at(rajasthan, i));
    expect(suggestShorterOrder(detour)?.order).toEqual([
      "delhi",
      "jaipur",
      "ajmer",
      "pushkar",
      "udaipur",
    ]);
  });
});
