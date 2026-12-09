import { describe, expect, it } from "vitest";
import { EXACT_LIMIT, simplifyDebts, verifySettlement } from "@/lib/money";
import { at } from "../support/at";

/**
 * How long the exact settlement (subset DP, O(2ⁿ·n)) takes as the group grows, up to the
 * largest size it is used for (EXACT_LIMIT). Bounds are generous so slow CI machines pass;
 * the medians are printed so they can be quoted.
 */

/** Small seeded generator (mulberry32) so every run measures the same balances. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomNets(n: number, seed: number): Record<string, number> {
  const next = rng(seed);
  const vals = Array.from({ length: n - 1 }, () => Math.round((next() - 0.5) * 2_000_000)).map(
    (v) => v || 1,
  );
  const last = -vals.reduce((a, b) => a + b, 0);
  // Keep the last person non-zero so the group size is exactly n.
  if (last === 0) {
    vals[0] = at(vals, 0) + 1;
    vals.push(-1);
  } else vals.push(last);
  return Object.fromEntries(vals.map((v, i) => [`p${String(i).padStart(2, "0")}`, v]));
}

function medianMs(n: number, runs: number): number {
  const times: number[] = [];
  for (let r = 0; r < runs; r++) {
    const nets = randomNets(n, 1000 + r);
    const t0 = performance.now();
    const plan = simplifyDebts(nets);
    times.push(performance.now() - t0);
    expect(verifySettlement(nets, plan)).toEqual({ ok: true });
  }
  times.sort((a, b) => a - b);
  return at(times, Math.floor(times.length / 2));
}

describe("settlement speed (exact up to EXACT_LIMIT members)", () => {
  it("the exact method covers groups of up to 18", () => {
    expect(EXACT_LIMIT).toBe(18);
  });

  const cases: [n: number, runs: number, boundMs: number][] = [
    [8, 25, 20],
    [12, 15, 50],
    [16, 5, 800],
    [18, 3, 2000],
  ];

  for (const [n, runs, bound] of cases) {
    it(`${n} people: median under ${bound} ms`, () => {
      const ms = medianMs(n, runs);
      console.info(`[settle-benchmark] ${n} members: median ${ms.toFixed(2)} ms over ${runs} runs`);
      expect(ms).toBeLessThan(bound);
    }, 30_000);
  }
});
