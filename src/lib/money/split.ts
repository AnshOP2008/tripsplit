import { allocate } from "./allocate";
import { chargeableParticipants } from "./eligibility";
import { type ExpenseInput, type MemberId, type MemberInfo, MoneyError } from "./types";

export type Shares = Map<MemberId, number>;

/**
 * Work out how much of an expense each participant consumed, in minor units of the
 * EXPENSE currency. The result always sums exactly to expense.amount.
 */
export function computeShares(expense: ExpenseInput, members?: MemberInfo[]): Shares {
  // With a member list, enforce the late-joiner/early-leaver rule. Without one (pure maths), split as given.
  const parts =
    members && members.length > 0 ? chargeableParticipants(members, expense) : expense.participants;
  if (parts.length === 0) throw new MoneyError(`"${expense.title}" has no one to split between`);
  if (!Number.isSafeInteger(expense.amount) || expense.amount <= 0) {
    throw new MoneyError("Amount must be a positive whole number of minor units");
  }

  // Stable order so rounding is deterministic no matter how the client ordered people.
  const sorted = [...parts].sort((a, b) => compareIds(a.memberId, b.memberId));
  const ids = sorted.map((p) => p.memberId);
  if (new Set(ids).size !== ids.length) throw new MoneyError("A person appears twice in the split");

  let amounts: number[];
  switch (expense.splitType) {
    case "equal":
      amounts = allocate(
        expense.amount,
        ids.map(() => 1),
      );
      break;
    case "exact": {
      amounts = sorted.map((p) => p.value ?? 0);
      if (amounts.some((a) => !Number.isSafeInteger(a) || a < 0)) {
        throw new MoneyError("Exact amounts must be non-negative whole minor units");
      }
      const sum = amounts.reduce((a, b) => a + b, 0);
      if (sum !== expense.amount) {
        throw new MoneyError(
          `Exact amounts add up to ${sum}, but the expense total is ${expense.amount}`,
        );
      }
      break;
    }
    case "shares":
      amounts = allocate(
        expense.amount,
        sorted.map((p) => p.value ?? 1),
      );
      break;
    case "percent": {
      const pct = sorted.map((p) => p.value ?? 0);
      const sum = pct.reduce((a, b) => a + b, 0);
      if (Math.abs(sum - 100) > 0.01) {
        throw new MoneyError(`Percentages add up to ${round2(sum)}%, not 100%`);
      }
      amounts = allocate(expense.amount, pct);
      break;
    }
    default:
      throw new MoneyError(`Unknown split type ${String(expense.splitType)}`);
  }
  return new Map(ids.map((id, i) => [id, amounts[i] ?? 0]));
}

/** True only for a number above zero: NaN, zero and negatives are all false (unlike `!(n <= 0)`). */
export function isPositive(n: number): boolean {
  return n > 0;
}

/** Expense total converted to base currency minor units (rounded half away from zero). */
export function baseAmount(expense: Pick<ExpenseInput, "amount" | "fxRate">): number {
  if (!isPositive(expense.fxRate)) throw new MoneyError("Exchange rate must be positive");
  return roundHalfAway(expense.amount * expense.fxRate);
}

/**
 * Shares converted to the base currency. Re-allocated with the largest remainder method so the
 * converted shares still sum exactly to the converted total.
 */
export function computeBaseShares(expense: ExpenseInput, members?: MemberInfo[]): Shares {
  const shares = computeShares(expense, members);
  if (expense.fxRate === 1) return shares;
  const ids = [...shares.keys()];
  const converted = allocate(
    baseAmount(expense),
    [...shares.values()], // same order as the keys
  );
  return new Map(ids.map((id, i) => [id, converted[i] ?? 0]));
}

function compareIds(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

function roundHalfAway(x: number): number {
  return Math.sign(x) * Math.round(Math.abs(x));
}
function round2(x: number) {
  return Math.round(x * 100) / 100;
}
