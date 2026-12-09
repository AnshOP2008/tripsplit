import { isCategory, type Category, type Expense, type Member, type Trip } from "@/lib/domain";
import { CURRENCIES } from "@/lib/fx";
import { fromMinor, type SplitType } from "@/lib/money";
import { initialRows, memberByName, type RowState } from "@/lib/expense-form";
import type { ParsedExpense } from "@/lib/ai-client";

/** Readable text for anything thrown. */
export function errorMessage(error: unknown, fallback?: string) {
  if (error instanceof Error) return error.message;
  return fallback ?? String(error);
}

export interface InitialExpenseFields {
  amount: string;
  currency: string;
  title: string;
  category: Category;
  paidBy: string;
  splitType: SplitType;
  rows: Record<string, RowState>;
  stopId: string;
  isFixed: boolean;
  notes: string;
}

/** The form's starting values: the expense being edited, or blank defaults for a new one. */
export function initialExpenseFields(
  expense: Expense | null,
  trip: Trip,
  members: Member[],
  me: Member | null,
  openedAt: number,
): InitialExpenseFields {
  return {
    ...amountFields(expense, trip),
    ...splitFields(expense, members, me, openedAt),
  };
}

function amountFields(
  expense: Expense | null,
  trip: Trip,
): Pick<InitialExpenseFields, "amount" | "currency" | "title" | "category"> {
  return {
    amount: expense ? String(fromMinor(expense.amount, expense.currency)) : "",
    currency: expense?.currency ?? trip.baseCurrency,
    title: expense?.title ?? "",
    category: expense?.category ?? "food",
  };
}

function splitFields(
  expense: Expense | null,
  members: Member[],
  me: Member | null,
  openedAt: number,
): Omit<InitialExpenseFields, "amount" | "currency" | "title" | "category"> {
  return {
    paidBy: expense?.paidBy ?? me?.id ?? members[0]?.id ?? "",
    splitType: expense?.splitType ?? "equal",
    rows: initialRows(members, expense, openedAt),
    stopId: expense?.stopId ?? "",
    isFixed: expense?.isFixed ?? false,
    notes: expense?.notes ?? "",
  };
}

export interface ParsedSetters {
  setAmount: (value: string) => void;
  setCurrency: (value: string) => void;
  setTitle: (value: string) => void;
  setCategory: (value: Category) => void;
  setWhenFromDate: (date: string) => void;
  setPaidBy: (id: string) => void;
  selectOnly: (ids: Set<string>) => void;
}

/** Copies what the AI/rules parser understood into the form through the given setters. */
export function applyParsedExpense(
  parsed: ParsedExpense,
  members: Member[],
  me: Member | null,
  setters: ParsedSetters,
) {
  if (parsed.amount) setters.setAmount(String(parsed.amount));
  if (parsed.currency && CURRENCIES.includes(parsed.currency)) setters.setCurrency(parsed.currency);
  if (parsed.title) setters.setTitle(parsed.title);
  if (isCategory(parsed.category)) setters.setCategory(parsed.category);
  if (parsed.date) setters.setWhenFromDate(parsed.date);
  if (parsed.paidBy) {
    const payer = memberByName(members, me, parsed.paidBy);
    if (payer) setters.setPaidBy(payer.id);
  }
  const names = parsed.splitWith;
  if (names && names.length && !names.includes("all")) {
    const ids = new Set(names.flatMap((name) => memberByName(members, me, name)?.id ?? []));
    if (ids.size) setters.selectOnly(ids);
  }
}

/** Turns one row on or off, keeping what was typed in it. */
export function toggledRows(rows: Record<string, RowState>, id: string) {
  const row = rows[id];
  return {
    ...rows,
    [id]: { value: row?.value ?? "", explicit: row?.explicit ?? false, on: !row?.on },
  };
}

/** Sets a row's typed value and switches the row on. */
export function valuedRows(rows: Record<string, RowState>, id: string, value: string) {
  return { ...rows, [id]: { value, on: true, explicit: rows[id]?.explicit ?? false } };
}

/** Keeps exactly the rows whose id is in `ids` switched on. */
export function onlyRowsOn(rows: Record<string, RowState>, ids: Set<string>) {
  return Object.fromEntries(
    Object.entries(rows).map(([id, row]) => [id, { ...row, on: ids.has(id) }]),
  );
}
