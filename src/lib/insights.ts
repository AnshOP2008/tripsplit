import {
  computeBalances,
  computeBaseShares,
  type ExpenseInput,
  type MemberInfo,
  type SettlementInput,
} from "@/lib/money";

/**
 * Personal spending insights across the trips saved on this device. Every number here is
 * deterministic code (the same money engine as the app). The AI only gets this small summary
 * and writes words: suggestions, a recap and trip ideas. It never calculates money.
 */

export interface TripInput {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  currency: string;
  route: string[];
  me: string; // my member id in this trip
  members: MemberInfo[];
  expenses: (ExpenseInput & { notes?: string | undefined })[];
  settlements: (SettlementInput & {
    payerNote?: string | null | undefined;
    receiverNote?: string | null | undefined;
  })[];
}

export interface TripStat {
  id: string;
  name: string;
  route: string[];
  currency: string;
  days: number;
  people: number;
  total: number; // whole trip
  myShare: number; // what I consumed
  myPaid: number; // what I paid for the group
  groupAvg: number; // average share per person
  perDay: number; // my share per day
  byCategory: { category: string; amount: number }[]; // my share, largest first
  biggest: { title: string; amount: number } | null; // my biggest share
  start: string;
}

export interface Insights {
  currency: string | null; // null when trips use different currencies
  trips: TripStat[];
  totalShare: number;
  avgPerDay: number;
  byCategory: { category: string; amount: number; pct: number }[];
  /** My share compared to the group average, across trips (1 = average). */
  vsGroup: number;
  notes: string[];
}

const dayCount = (startDate: string, endDate: string) =>
  Math.max(1, Math.round((Date.parse(endDate) - Date.parse(startDate)) / 86_400_000) + 1);

export function tripStat(t: TripInput): TripStat {
  const bal = computeBalances(t.members, t.expenses, t.settlements).get(t.me);
  const cats = new Map<string, number>();
  let biggest: TripStat["biggest"] = null;
  let total = 0;
  for (const e of t.expenses) {
    const shares = computeBaseShares(e, t.members);
    for (const share of shares.values()) total += share;
    const mine = shares.get(t.me) ?? 0;
    if (mine > 0) {
      cats.set(e.category ?? "other", (cats.get(e.category ?? "other") ?? 0) + mine);
      if (!biggest || mine > biggest.amount) biggest = { title: e.title, amount: mine };
    }
  }
  const days = dayCount(t.startDate, t.endDate);
  const people = t.members.length;
  const myShare = bal?.consumed ?? 0;
  return {
    id: t.id,
    name: t.name,
    route: t.route,
    currency: t.currency,
    days,
    people,
    total,
    myShare,
    myPaid: bal?.paid ?? 0,
    groupAvg: people ? Math.round(total / people) : 0,
    perDay: Math.round(myShare / days),
    byCategory: [...cats.entries()]
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount),
    biggest,
    start: t.startDate,
  };
}

/** Notes on my own payments and on expenses I shared (bill notes added automatically are skipped). */
function myNotes(t: TripInput): string[] {
  const mine = t.settlements.filter((s) => s.from === t.me || s.to === t.me);
  const paymentNotes = mine
    .flatMap((s) => [s.payerNote, s.receiverNote])
    .filter((n): n is string => !!n);
  const expenseNotes = t.expenses
    .filter(
      (e) =>
        e.notes &&
        !e.notes.startsWith("From a bill") &&
        e.participants.some((p) => p.memberId === t.me),
    )
    .map((e) => `${e.title}: ${e.notes}`);
  return [...paymentNotes, ...expenseNotes];
}

export function buildInsights(trips: TripInput[]): Insights {
  const stats = trips
    .map(tripStat)
    .filter((s) => s.total > 0)
    .sort((a, b) => b.start.localeCompare(a.start));
  const currencies = new Set(stats.map((s) => s.currency));
  const currency = currencies.size === 1 ? [...currencies][0] : null;
  // Totals across trips only make sense in one currency.
  const same = currency ? stats : stats.filter((s) => s.currency === stats[0]?.currency);
  const totalShare = same.reduce((s, t) => s + t.myShare, 0);
  const totalDays = same.reduce((s, t) => s + t.days, 0);
  const cats = new Map<string, number>();
  for (const t of same) {
    for (const c of t.byCategory) cats.set(c.category, (cats.get(c.category) ?? 0) + c.amount);
  }
  const groupAvgSum = same.reduce((s, t) => s + t.groupAvg, 0);
  const notes = trips.flatMap(myNotes);
  return {
    currency: currency ?? stats[0]?.currency ?? null,
    trips: stats,
    totalShare,
    avgPerDay: totalDays ? Math.round(totalShare / totalDays) : 0,
    byCategory: [...cats.entries()]
      .map(([category, amount]) => ({
        category,
        amount,
        pct: totalShare ? Math.round((amount / totalShare) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount),
    vsGroup: groupAvgSum ? Math.round((totalShare / groupAvgSum) * 100) / 100 : 1,
    notes: [...new Set(notes.map((n) => n.trim().slice(0, 60)))].slice(0, 8),
  };
}

/**
 * The compact text the AI sees (about 150–300 tokens). Amounts are whole currency units.
 * No names of other people, no phone numbers or UPI IDs.
 */
export function aiPayload(i: Insights, toMajor: (minor: number, cur: string) => number) {
  const cur = i.currency ?? "INR";
  return {
    currency: cur,
    avgPerDay: toMajor(i.avgPerDay, cur),
    vsGroupAverage: i.vsGroup,
    categoriesPct: Object.fromEntries(i.byCategory.slice(0, 6).map((c) => [c.category, c.pct])),
    trips: i.trips.slice(0, 5).map((t) => ({
      name: t.name.slice(0, 40),
      route: t.route.slice(0, 6).join(" > ").slice(0, 120),
      days: t.days,
      people: t.people,
      myShare: toMajor(t.myShare, t.currency),
      groupAvgShare: toMajor(t.groupAvg, t.currency),
      topCategory: t.byCategory[0]?.category ?? null,
      biggest: t.biggest
        ? `${t.biggest.title.slice(0, 30)} ${toMajor(t.biggest.amount, t.currency)}`
        : null,
    })),
    notes: i.notes,
  };
}

/** Stable hash so the same data never triggers a second AI call. */
export function payloadHash(payload: unknown): string {
  const json = JSON.stringify(payload);
  let hash = 5381;
  for (let i = 0; i < json.length; i++) hash = ((hash << 5) + hash + json.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
}
