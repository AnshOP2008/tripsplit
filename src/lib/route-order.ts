import { pinOf } from "@/lib/domain";
import { haversine } from "./geo";

/**
 * Shortest stop order for a route whose start and end are fixed (you leave from home and finish
 * at the destination). Exact for small routes (Held-Karp dynamic programming), and nearest
 * neighbour plus 2-opt for longer ones. Pure and deterministic; distances are straight-line
 * estimates, so the UI presents the saving as approximate.
 */

export interface OrderPoint {
  id: string;
  lat: number;
  lng: number;
}

export type DistanceFn = (a: OrderPoint, b: OrderPoint) => number;

export interface OrderSuggestion {
  /** Stop ids in the suggested order (same first and last stop as now). */
  order: string[];
  currentM: number;
  bestM: number;
  savedM: number;
}

/** Up to this many middle stops the exact algorithm runs (2^12 × 12² ≈ 0.6M steps). */
export const EXACT_MAX_MIDDLE = 12;
/** Only suggest a new order when it saves at least this much... */
export const MIN_SAVING_M = 2_000;
/** ...and at least this share of the current distance, so tiny gains don't nag the group. */
export const MIN_SAVING_SHARE = 0.03;

/** Element at an index that is always in range; a miss is a bug, not a case to handle. */
function nth<T>(xs: readonly T[], i: number): T {
  const x = xs[i];
  if (x === undefined) throw new Error(`Index ${i} is out of range`);
  return x;
}

/** Total length of visiting `points` in the given order. */
export function pathLength(points: OrderPoint[], dist: DistanceFn = haversine): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist(nth(points, i - 1), nth(points, i));
  return total;
}

/** Exact shortest path from points[0] to points[n-1] through every middle point. */
function heldKarp(points: OrderPoint[], dist: DistanceFn): OrderPoint[] {
  const start = nth(points, 0);
  const end = nth(points, points.length - 1);
  const mid = points.slice(1, -1);
  const k = mid.length;
  const full = (1 << k) - 1;
  // cost[mask][j]: shortest path from start visiting exactly `mask`, ending at mid[j].
  const cost: number[][] = Array.from({ length: 1 << k }, () =>
    new Array<number>(k).fill(Infinity),
  );
  const prev: number[][] = Array.from({ length: 1 << k }, () => new Array<number>(k).fill(-1));
  for (let j = 0; j < k; j++) nth(cost, 1 << j)[j] = dist(start, nth(mid, j));
  // Extend the best path ending at mid[j] (having visited `mask`) to every unvisited mid[n].
  const extend = (mask: number, j: number) => {
    for (let n = 0; n < k; n++) {
      const next = mask | (1 << n);
      const c = nth(nth(cost, mask), j) + dist(nth(mid, j), nth(mid, n));
      if (next !== mask && c < nth(nth(cost, next), n)) {
        nth(cost, next)[n] = c;
        nth(prev, next)[n] = j;
      }
    }
  };
  for (let mask = 1; mask <= full; mask++) {
    for (let j = 0; j < k; j++) {
      if (mask & (1 << j) && nth(nth(cost, mask), j) !== Infinity) extend(mask, j);
    }
  }
  const toEnd = (j: number) => nth(nth(cost, full), j) + dist(nth(mid, j), end);
  let last = 0;
  for (let j = 1; j < k; j++) if (toEnd(j) < toEnd(last)) last = j;
  const order: OrderPoint[] = [];
  for (let mask = full, j = last; j !== -1;) {
    order.unshift(nth(mid, j));
    const p = nth(nth(prev, mask), j);
    mask &= ~(1 << j);
    j = p;
  }
  return [start, ...order, end];
}

/** Nearest neighbour from the start, then 2-opt swaps of middle segments until nothing improves. */
function heuristic(points: OrderPoint[], dist: DistanceFn): OrderPoint[] {
  const route = nearestNeighbour(points, dist);
  while (twoOptPass(route, dist));
  return route;
}

/** Greedy route: from the start, always go to the closest stop not yet visited; the end stays last. */
function nearestNeighbour(points: OrderPoint[], dist: DistanceFn): OrderPoint[] {
  const left = points.slice(1, -1);
  const route = [nth(points, 0)];
  while (left.length) {
    const here = nth(route, route.length - 1);
    let best = 0;
    for (let i = 1; i < left.length; i++) {
      if (dist(here, nth(left, i)) < dist(here, nth(left, best))) best = i;
    }
    route.push(nth(left.splice(best, 1), 0));
  }
  route.push(nth(points, points.length - 1));
  return route;
}

/** One round of 2-opt: reverse every middle segment that shortens the route. True if anything changed. */
function twoOptPass(route: OrderPoint[], dist: DistanceFn): boolean {
  let improved = false;
  for (let i = 1; i < route.length - 2; i++) {
    for (let j = i + 1; j < route.length - 1; j++) {
      const [a, b, c, d] = [nth(route, i - 1), nth(route, i), nth(route, j), nth(route, j + 1)];
      const before = dist(a, b) + dist(c, d);
      const after = dist(a, c) + dist(b, d);
      if (after < before - 1e-9) {
        route.splice(i, j - i + 1, ...route.slice(i, j + 1).reverse());
        improved = true;
      }
    }
  }
  return improved;
}

/** Shortest visiting order with the first and last point fixed. Returns a new array. */
export function shortestOrder(points: OrderPoint[], dist: DistanceFn = haversine): OrderPoint[] {
  if (points.length <= 3) return [...points];
  return points.length - 2 <= EXACT_MAX_MIDDLE ? heldKarp(points, dist) : heuristic(points, dist);
}

/**
 * A shorter order worth suggesting, or null. Needs every stop located and at least two middle
 * stops (otherwise there is nothing to reorder), and a saving above both thresholds.
 */
export function suggestShorterOrder(
  stops: { id: string; lat?: number | null; lng?: number | null }[],
  dist: DistanceFn = haversine,
): OrderSuggestion | null {
  if (stops.length < 4) return null;
  const points = stops.flatMap((s) => {
    const pin = pinOf(s);
    return pin ? [{ id: s.id, ...pin }] : [];
  });
  if (points.length < stops.length) return null;
  const currentM = pathLength(points, dist);
  const best = shortestOrder(points, dist);
  const bestM = pathLength(best, dist);
  const savedM = currentM - bestM;
  if (savedM < MIN_SAVING_M || savedM < currentM * MIN_SAVING_SHARE) return null;
  return { order: best.map((p) => p.id), currentM, bestM, savedM };
}
