import { simplifyDebts } from "./settle";
import type { MemberId, Transfer } from "./types";

export type VerifyResult = { ok: true } | { ok: false; problems: string[] };

/**
 * Independent check of a settlement plan. It shares no code with `simplifyDebts`: it only
 * replays the transfers against the starting balances and checks the result.
 *
 * A plan is valid when
 *  - every amount is a positive whole number of minor units,
 *  - nobody pays themselves,
 *  - both sides of every transfer are known members whose balance is not zero,
 *  - after all transfers every balance is exactly 0,
 *  - it uses at most (members with a non-zero balance − 1) transfers.
 */
export function verifySettlement(
  nets: Map<MemberId, number> | Record<MemberId, number>,
  transfers: Transfer[],
): VerifyResult {
  const start = new Map<MemberId, number>(nets instanceof Map ? nets : Object.entries(nets));
  const left = new Map(start);
  const problems: string[] = [];

  transfers.forEach((t, i) => {
    const label = `transfer #${i + 1} (${t.from} → ${t.to}, ${t.amount})`;
    if (!Number.isInteger(t.amount) || t.amount <= 0) {
      problems.push(`${label}: amount must be a positive whole number`);
    }
    if (t.from === t.to) problems.push(`${label}: pays themselves`);
    for (const id of [t.from, t.to]) {
      if (!start.has(id)) problems.push(`${label}: unknown member ${id}`);
      else if (start.get(id) === 0) problems.push(`${label}: ${id} has nothing to settle`);
    }
    // A debtor (negative net) pays: their balance rises towards 0; the creditor's falls towards 0.
    left.set(t.from, (left.get(t.from) ?? 0) + t.amount);
    left.set(t.to, (left.get(t.to) ?? 0) - t.amount);
  });

  for (const [id, v] of left) {
    if (v !== 0 && start.has(id)) problems.push(`${id} is left with ${v} after the plan`);
  }

  const nonZero = [...start.values()].filter((v) => v !== 0).length;
  const limit = Math.max(0, nonZero - 1);
  if (transfers.length > limit) {
    problems.push(`${transfers.length} transfers is more than the ${limit} needed at most`);
  }

  return problems.length ? { ok: false, problems } : { ok: true };
}

/** True in `next dev` and under Vitest; false in production builds. */
const checking = () => process.env.NODE_ENV !== "production";
let reported = false;

/**
 * `simplifyDebts`, plus (in development and tests) an independent check of its output.
 * A failed check is logged once and the plan is still returned, so the screen never breaks.
 */
export function settlementPlan(
  nets: Map<MemberId, number> | Record<MemberId, number>,
  solve: (nets: Map<MemberId, number> | Record<MemberId, number>) => Transfer[] = simplifyDebts,
): Transfer[] {
  const plan = solve(nets);
  if (checking()) {
    const result = verifySettlement(nets, plan);
    if (!result.ok && !reported) {
      reported = true;
      console.error("Settlement plan failed its independent check:", result.problems);
    }
  }
  return plan;
}

/** Test hook: lets the once-only error be observed again. */
export function resetSettlementCheck(): void {
  reported = false;
}
