import type { ExpenseInput, MemberId, MemberInfo, Participant } from "./types";

/**
 * Late-joiner / early-leaver rule (PDF §4.3.3, §5).
 *
 * A member is "on the trip" at time t when one of their periods covers t:
 *   joinedAt <= t < leftAt   (leftAt = null means still on the trip)
 *
 * Expenses default to only the members who were on the trip when the expense happened.
 * The admin can still include anyone explicitly (Participant.explicit = true).
 * Multiple periods let someone leave and come back.
 */
export function isActiveAt(member: MemberInfo, t: number): boolean {
  return member.periods.some((p) => p.joinedAt <= t && (p.leftAt === null || t < p.leftAt));
}

/** Members who are charged by default for an expense at time t, in stable order. */
export function defaultParticipants(members: MemberInfo[], t: number): MemberId[] {
  return members.filter((m) => isActiveAt(m, t)).map((m) => m.id);
}

export interface EligibilityIssue {
  memberId: MemberId;
  reason: "not-joined-yet" | "already-left";
}

/**
 * Participants of an expense who were NOT on the trip at its time and were not explicitly included.
 * The UI blocks saving (or asks the admin to tick "include anyway") when this is non-empty.
 */
export function eligibilityIssues(
  members: MemberInfo[],
  expense: Pick<ExpenseInput, "spentAt" | "participants">,
): EligibilityIssue[] {
  const byId = new Map(members.map((m) => [m.id, m]));
  const issues: EligibilityIssue[] = [];
  for (const p of expense.participants) {
    if (p.explicit) continue;
    const m = byId.get(p.memberId);
    if (!m || isActiveAt(m, expense.spentAt)) continue;
    const firstJoin = Math.min(...m.periods.map((x) => x.joinedAt));
    issues.push({
      memberId: p.memberId,
      reason: expense.spentAt < firstJoin ? "not-joined-yet" : "already-left",
    });
  }
  return issues;
}

/**
 * Participants that actually get charged: drops anyone ineligible who wasn't explicitly included.
 * This is the safety net that guarantees a late joiner is never charged for earlier expenses by accident,
 * even if a stale client sent them.
 */
export function chargeableParticipants(
  members: MemberInfo[],
  expense: Pick<ExpenseInput, "spentAt" | "participants">,
): Participant[] {
  const byId = new Map(members.map((m) => [m.id, m]));
  return expense.participants.filter((p) => {
    const m = byId.get(p.memberId);
    if (!m) return false;
    return p.explicit === true || isActiveAt(m, expense.spentAt);
  });
}
