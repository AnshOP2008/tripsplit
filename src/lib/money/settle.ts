import type { MemberId, Transfer } from "./types";

/**
 * Debt simplification (PDF §4.5.5, §5 "circular debts").
 *
 * Settling on NET balances already removes circular debts (A→B→C→A cancels to nothing).
 * The remaining question is the fewest payments. Known result: with n people who have a
 * non-zero balance, the minimum number of payments is
 *
 *      n − (maximum number of disjoint groups whose balances sum to zero)
 *
 * because a zero-sum group of k people can always be settled with k − 1 payments, and never fewer.
 * Finding that maximum is NP-hard in general, but trips are small, so we solve it EXACTLY with a
 * dynamic programme over subsets (O(2ⁿ · n)), which is instant for n ≤ EXACT_LIMIT.
 * Above that we fall back to the classic greedy (largest debtor pays largest creditor), which
 * always uses at most n − 1 payments.
 *
 * Fully deterministic: same input → same output, independent of input order.
 */
export const EXACT_LIMIT = 18;

function compareIds(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

export function simplifyDebts(nets: Map<MemberId, number> | Record<MemberId, number>): Transfer[] {
  const entries = (nets instanceof Map ? [...nets.entries()] : Object.entries(nets))
    .filter(([, v]) => v !== 0)
    .sort(([a], [b]) => compareIds(a, b));
  const total = entries.reduce((s, [, v]) => s + v, 0);
  if (total !== 0) throw new Error(`Balances must sum to zero (got ${total})`);
  if (entries.length === 0) return [];

  const groups =
    entries.length <= EXACT_LIMIT
      ? maxZeroSumPartition(entries.map(([, v]) => v))
      : [entries.map((_, i) => i)];
  const transfers: Transfer[] = [];
  for (const g of groups) {
    transfers.push(
      ...greedy(
        g.flatMap((i) => {
          const entry = entries[i];
          return entry ? [entry] : [];
        }),
      ),
    );
  }
  return transfers.sort(
    (a, b) => b.amount - a.amount || a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
  );
}

/** Partition indices into the maximum number of zero-sum groups (exact, bitmask DP). */
export function maxZeroSumPartition(values: number[]): number[][] {
  const n = values.length;
  const full = (1 << n) - 1;
  const sum = new Float64Array(1 << n);
  const dp = new Int8Array(1 << n);
  const removed = new Int8Array(1 << n); // which element was removed to reach the best sub-state

  for (let mask = 1; mask <= full; mask++) {
    const low = mask & -mask;
    const i = 31 - Math.clz32(low);
    sum[mask] = (sum[mask ^ low] ?? 0) + (values[i] ?? 0);
    let best = -1;
    let arg = 0;
    for (let j = 0; j < n; j++) {
      if (mask & (1 << j)) {
        const v = dp[mask ^ (1 << j)] ?? 0;
        if (v > best) {
          best = v;
          arg = j;
        }
      }
    }
    dp[mask] = best + (sum[mask] === 0 ? 1 : 0);
    removed[mask] = arg;
  }

  // Walk back from the full set. Elements removed between two consecutive zero-sum
  // masks form one zero-sum group.
  const groups: number[][] = [];
  let cur: number[] = [];
  let mask = full;
  while (mask) {
    const j = removed[mask] ?? 0;
    cur.push(j);
    mask ^= 1 << j;
    if (sum[mask] === 0) {
      groups.push(cur.sort((a, b) => a - b));
      cur = [];
    }
  }
  return groups;
}

/** Greedy settlement inside one zero-sum group: at most (size − 1) payments. */
function greedy(group: [MemberId, number][]): Transfer[] {
  const debtors = group.filter(([, v]) => v < 0).map(([id, v]) => ({ id, amt: -v }));
  const creditors = group.filter(([, v]) => v > 0).map(([id, v]) => ({ id, amt: v }));
  const order = (a: { id: string; amt: number }, b: { id: string; amt: number }) =>
    b.amt - a.amt || a.id.localeCompare(b.id);
  const out: Transfer[] = [];
  while (debtors.length && creditors.length) {
    debtors.sort(order);
    creditors.sort(order);
    const d = debtors[0];
    const c = creditors[0];
    if (!d || !c) break;
    const amt = Math.min(d.amt, c.amt);
    out.push({ from: d.id, to: c.id, amount: amt });
    d.amt -= amt;
    c.amt -= amt;
    if (d.amt === 0) debtors.shift();
    if (c.amt === 0) creditors.shift();
  }
  return out;
}

/** The naive approach for comparison in the UI ("we saved you N payments"). */
export function naiveTransferCount(nets: Map<MemberId, number>): number {
  return greedy([...nets.entries()].filter(([, v]) => v !== 0)).length;
}
