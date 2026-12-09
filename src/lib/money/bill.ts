import { allocate } from "./allocate";
import { MoneyError, type MemberId, type Participant } from "./types";

/**
 * A bill posted in the chat becomes an EXACT split (PDF §4.3.2): everyone's share is what they
 * claimed ("I had ₹600"). Any amount nobody claimed is either kept by the payer or shared
 * equally among the people who claimed, using the same largest-remainder rule as every other
 * split, so the shares always add up exactly to the total.
 */
export interface BillClaim {
  memberId: MemberId;
  amount: number; // minor units
}

export function billShares(
  total: number,
  claims: BillClaim[],
  payer: MemberId,
  remainder: "payer" | "equal",
): Map<MemberId, number> {
  if (!Number.isSafeInteger(total) || total <= 0) {
    throw new MoneyError("The bill total must be a positive amount");
  }
  const live = claims.filter((c) => c.amount > 0);
  if (live.some((c) => !Number.isSafeInteger(c.amount))) {
    throw new MoneyError("Claims must be whole minor units");
  }
  const claimed = live.reduce((s, c) => s + c.amount, 0);
  if (claimed > total) {
    throw new MoneyError(
      "People claimed more than the bill total. Ask someone to lower their amount.",
    );
  }
  if (live.length === 0 && remainder === "equal") {
    throw new MoneyError("Nobody has claimed anything yet");
  }

  const shares = new Map<MemberId, number>();
  for (const c of live) shares.set(c.memberId, (shares.get(c.memberId) ?? 0) + c.amount);
  const left = total - claimed;
  if (left > 0) {
    if (remainder === "payer") shares.set(payer, (shares.get(payer) ?? 0) + left);
    else {
      // Order by member id so every device gets the same result.
      const sorted = [...shares].sort(([a], [b]) => (a < b ? -1 : 1));
      const parts = allocate(
        left,
        sorted.map(() => 1),
      );
      for (const [i, [id, before]] of sorted.entries()) shares.set(id, before + (parts[i] ?? 0));
    }
  }
  return shares;
}

/** Exact-split participants for the expense, flagging people an admin includes outside their trip time. */
export function billParticipants(
  shares: Map<MemberId, number>,
  offTrip: Set<MemberId>,
): Participant[] {
  return [...shares.entries()].map(([memberId, value]) =>
    offTrip.has(memberId) ? { memberId, value, explicit: true } : { memberId, value },
  );
}
