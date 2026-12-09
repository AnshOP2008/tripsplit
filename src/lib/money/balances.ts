import { baseAmount, computeBaseShares } from "./split";
import type { ExpenseInput, MemberId, MemberInfo, SettlementInput } from "./types";

export interface MemberBalance {
  memberId: MemberId;
  /** Total this person paid for group expenses (base minor units). */
  paid: number;
  /** Total of this person's shares, i.e. what they actually consumed. */
  consumed: number;
  /** Settlement money sent to others. */
  sent: number;
  /** Settlement money received from others. */
  received: number;
  /** paid − consumed + sent − received. Positive = is owed money, negative = owes money. */
  net: number;
}

/**
 * Running balances (PDF §4.4). Pass `asOf` to see balances at any point in the trip:
 * only expenses and settlements up to that time are counted.
 *
 * The payer's own share is counted in both `paid` and `consumed`, so it cancels out
 * and is never "owed to themselves" (PDF §5).
 * Invariant: the nets of all members always sum to exactly 0.
 */
export function computeBalances(
  members: MemberInfo[],
  expenses: ExpenseInput[],
  settlements: SettlementInput[] = [],
  asOf?: number,
): Map<MemberId, MemberBalance> {
  const out = new Map<MemberId, MemberBalance>();
  const get = (id: MemberId) => {
    let b = out.get(id);
    if (!b) {
      b = { memberId: id, paid: 0, consumed: 0, sent: 0, received: 0, net: 0 };
      out.set(id, b);
    }
    return b;
  };
  members.forEach((m) => get(m.id));

  for (const e of expenses) {
    if (asOf !== undefined && e.spentAt > asOf) continue;
    get(e.paidBy).paid += baseAmount(e);
    for (const [id, share] of computeBaseShares(e, members)) get(id).consumed += share;
  }
  for (const s of settlements) {
    if (asOf !== undefined && s.paidAt > asOf) continue;
    get(s.from).sent += s.amount;
    get(s.to).received += s.amount;
  }
  for (const b of out.values()) b.net = b.paid - b.consumed + b.sent - b.received;
  return out;
}

export interface ExplainLine {
  kind: "expense" | "settlement";
  id: string;
  title: string;
  at: number;
  /** What this person paid on this line. */
  paid: number;
  /** This person's share (consumed) on this line. */
  share: number;
  /** Effect on their net balance: paid − share (or ± settlement). */
  delta: number;
  /** Running net after this line. */
  running: number;
  explicit?: boolean | undefined;
}

/** "Why do I owe ₹X?" — every line that moved one member's balance, in time order. */
export function explainBalance(
  memberId: MemberId,
  members: MemberInfo[],
  expenses: ExpenseInput[],
  settlements: SettlementInput[] = [],
): ExplainLine[] {
  const lines: Omit<ExplainLine, "running">[] = [];
  for (const e of expenses) {
    const shares = computeBaseShares(e, members);
    const paid = e.paidBy === memberId ? baseAmount(e) : 0;
    const share = shares.get(memberId) ?? 0;
    if (paid === 0 && share === 0) continue;
    const explicit = e.participants.find((p) => p.memberId === memberId)?.explicit;
    lines.push({
      kind: "expense",
      id: e.id,
      title: e.title,
      at: e.spentAt,
      paid,
      share,
      delta: paid - share,
      explicit,
    });
  }
  for (const s of settlements) {
    if (s.from === memberId) {
      lines.push({
        kind: "settlement",
        id: s.id,
        title: "Settlement paid",
        at: s.paidAt,
        paid: s.amount,
        share: 0,
        delta: s.amount,
      });
    } else if (s.to === memberId) {
      lines.push({
        kind: "settlement",
        id: s.id,
        title: "Settlement received",
        at: s.paidAt,
        paid: 0,
        share: s.amount,
        delta: -s.amount,
      });
    }
  }
  lines.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  let running = 0;
  return lines.map((l) => {
    running += l.delta;
    return { ...l, running };
  });
}

/** "Who pays next?" — the person who currently owes the most should pick up the next bill. */
export function whoPaysNext(
  balances: Map<MemberId, MemberBalance>,
  activeIds?: Set<MemberId>,
): MemberId | null {
  let best: MemberBalance | null = null;
  for (const b of balances.values()) {
    if (activeIds && !activeIds.has(b.memberId)) continue;
    if (!best || b.net < best.net || (b.net === best.net && b.memberId < best.memberId)) best = b;
  }
  return best && best.net < 0 ? best.memberId : null;
}
