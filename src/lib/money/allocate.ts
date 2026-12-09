import { MoneyError } from "./types";

/**
 * Split an integer `total` across `weights` so that the parts are integers,
 * proportional to the weights, and ALWAYS sum exactly to `total`.
 *
 * Uses the largest remainder (Hamilton) method:
 *  1. give everyone floor(total * w / W)
 *  2. hand the leftover units one by one to the largest fractional remainders
 *  3. ties go to the earlier index (callers pass members in a stable order),
 *     so the result is fully deterministic.
 *
 * Works with BigInt internally so huge totals × weights never overflow.
 */
function compareRemainders(a: { i: number; r: bigint }, b: { i: number; r: bigint }): number {
  if (a.r === b.r) return a.i - b.i;
  return a.r > b.r ? -1 : 1;
}

export function allocate(total: number, weights: number[]): number[] {
  if (!Number.isSafeInteger(total)) {
    throw new MoneyError("Total must be an integer number of minor units");
  }
  if (weights.length === 0) throw new MoneyError("Cannot split an amount among nobody");
  if (weights.some((w) => !Number.isFinite(w) || w < 0)) {
    throw new MoneyError("Weights must be non-negative numbers");
  }

  // Normalise fractional weights (e.g. 33.33%) to integers by scaling.
  const scale = 10 ** Math.min(6, Math.max(0, ...weights.map(decimals)));
  const intWeights = weights.map((w) => BigInt(Math.round(w * scale)));
  const sumW = intWeights.reduce((a, b) => a + b, 0n);
  if (sumW === 0n) throw new MoneyError("At least one weight must be positive");

  const sign = total < 0 ? -1n : 1n;
  const T = BigInt(Math.abs(total));

  const base: bigint[] = [];
  const rema: { i: number; r: bigint }[] = [];
  let given = 0n;
  intWeights.forEach((w, i) => {
    const num = T * w;
    const q = num / sumW;
    base.push(q);
    given += q;
    rema.push({ i, r: num % sumW });
  });

  let left = T - given; // always < weights.length
  rema.sort((a, b) => compareRemainders(a, b));
  for (let k = 0; left > 0n; k++, left--) {
    // Only members with a positive weight may receive leftover units.
    while (intWeights[rema[k % rema.length]?.i ?? 0] === 0n) k++;
    const target = rema[k % rema.length]?.i ?? 0;
    base[target] = (base[target] ?? 0n) + 1n;
  }
  return base.map((b) => Number(b * sign));
}

function decimals(n: number): number {
  if (Number.isInteger(n)) return 0;
  const s = n.toString();
  const e = s.indexOf("e-");
  if (e >= 0) return parseInt(s.slice(e + 2), 10);
  const dot = s.indexOf(".");
  return dot >= 0 ? s.length - dot - 1 : 0;
}
