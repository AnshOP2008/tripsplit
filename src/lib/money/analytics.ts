import { computeBalances } from "./balances";
import { settlementPlan } from "./verify";
import { baseAmount, computeBaseShares } from "./split";
import type { ExpenseInput, MemberId, MemberInfo, SettlementInput, Transfer } from "./types";

/** YYYY-MM-DD of an instant in a given IANA time zone (trip-local calendar day). */
export function dayKey(t: number, timeZone = "Asia/Kolkata"): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(t));
  const g = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${g("year")}-${g("month")}-${g("day")}`;
}

export interface TripReport {
  total: number;
  expenseCount: number;
  perPerson: { memberId: MemberId; paid: number; consumed: number; net: number }[];
  byCategory: { category: string; amount: number }[];
  byDay: { day: string; amount: number; cumulative: number }[];
  /** Settlement plan from the CURRENT balances (already-recorded settlements are taken into account). */
  transfers: Transfer[];
  /** How many payments people would make with no simplification (everyone pays each payer back directly). */
  unsimplifiedCount: number;
  biggestExpense: { id: string; title: string; amount: number } | null;
  topCategory: string | null;
  priciestDay: string | null;
}

/** End-of-trip analysis (PDF §4.5). Pure function of the trip data. */
export function buildReport(
  members: MemberInfo[],
  expenses: ExpenseInput[],
  settlements: SettlementInput[] = [],
  timeZone = "Asia/Kolkata",
): TripReport {
  const balances = computeBalances(members, expenses, settlements);
  const cat = new Map<string, number>();
  const day = new Map<string, number>();
  const pairs = new Set<string>();
  let total = 0;
  let biggest: TripReport["biggestExpense"] = null;

  for (const e of expenses) {
    const amt = baseAmount(e);
    total += amt;
    const c = e.category ?? "other";
    cat.set(c, (cat.get(c) ?? 0) + amt);
    const d = dayKey(e.spentAt, timeZone);
    day.set(d, (day.get(d) ?? 0) + amt);
    if (!biggest || amt > biggest.amount) biggest = { id: e.id, title: e.title, amount: amt };
    for (const [id, share] of computeBaseShares(e, members)) {
      if (id !== e.paidBy && share > 0) pairs.add(`${id}->${e.paidBy}`);
    }
  }

  const byCategory = [...cat.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);
  let cum = 0;
  const byDay = [...day.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([d, amount]) => {
      cum += amount;
      return { day: d, amount, cumulative: cum };
    });
  const nets = new Map([...balances.values()].map((b) => [b.memberId, b.net]));

  return {
    total,
    expenseCount: expenses.length,
    perPerson: [...balances.values()].map((b) => ({
      memberId: b.memberId,
      paid: b.paid,
      consumed: b.consumed,
      net: b.net,
    })),
    byCategory,
    byDay,
    transfers: settlementPlan(nets),
    unsimplifiedCount: pairs.size,
    biggestExpense: biggest,
    topCategory: byCategory[0]?.category ?? null,
    priciestDay: [...byDay].sort((a, b) => b.amount - a.amount)[0]?.day ?? null,
  };
}

/**
 * Possible duplicate: same amount and currency, same payer, within 12 hours of each other.
 * Returns the existing expense it most likely duplicates.
 */
export function findDuplicate<
  T extends Pick<ExpenseInput, "id" | "amount" | "currency" | "paidBy" | "spentAt" | "title">,
>(
  candidate: Pick<T, "amount" | "currency" | "paidBy" | "spentAt"> & {
    id?: string;
    title?: string;
  },
  existing: T[],
): T | null {
  const WINDOW = 12 * 3600_000;
  return (
    existing.find(
      (e) =>
        e.id !== candidate.id &&
        e.amount === candidate.amount &&
        e.currency === candidate.currency &&
        e.paidBy === candidate.paidBy &&
        Math.abs(e.spentAt - candidate.spentAt) <= WINDOW,
    ) ?? null
  );
}
