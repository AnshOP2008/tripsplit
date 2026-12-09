/**
 * Core money types. All amounts are integers in MINOR units (paise, cents)
 * so that arithmetic is exact. No floating point money anywhere.
 */

export type MemberId = string;

/** A period during which a member is part of the trip. `leftAt: null` = still on the trip. */
export interface Period {
  joinedAt: number; // epoch ms
  leftAt: number | null; // epoch ms, exclusive
}

export interface MemberInfo {
  id: MemberId;
  name: string;
  periods: Period[];
}

export type SplitType = "equal" | "exact" | "shares" | "percent";

export interface Participant {
  memberId: MemberId;
  /**
   * equal: ignored
   * exact: amount in minor units of the expense currency
   * shares: weight (e.g. 2 for "2 shares")
   * percent: percentage (0–100, decimals allowed)
   */
  value?: number | undefined;
  /** Admin explicitly included this member even though they were not on the trip at that time. */
  explicit?: boolean | undefined;
}

export interface ExpenseInput {
  id: string;
  title: string;
  /** Total in minor units of `currency`. */
  amount: number;
  currency: string;
  /** Multiply an amount in `currency` by this to get the trip base currency. 1 when same currency. */
  fxRate: number;
  paidBy: MemberId;
  spentAt: number; // epoch ms
  splitType: SplitType;
  participants: Participant[];
  category?: string | undefined;
  stopId?: string | null | undefined;
}

export interface SettlementInput {
  id: string;
  from: MemberId;
  to: MemberId;
  /** Minor units of base currency. */
  amount: number;
  paidAt: number;
}

export interface Transfer {
  from: MemberId;
  to: MemberId;
  amount: number; // minor units, base currency
}

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}
