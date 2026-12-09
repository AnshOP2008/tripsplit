import type { Expense, Member } from "@/lib/domain";
import { fromMinor, isActiveAt, toMinor, type Participant, type SplitType } from "@/lib/money";

/** One person's row in the expense split picker. */
export interface RowState {
  on: boolean;
  value: string; // exact amount (major units) / shares / percent as typed
  explicit: boolean;
}

/** Split rows when the sheet opens: the saved expense's split, or everyone on the trip at time `at`. */
export function initialRows(
  members: Member[],
  e: Expense | null | undefined,
  at: number,
): Record<string, RowState> {
  const rowsByMember: Record<string, RowState> = {};
  for (const member of members) {
    const participant = e?.participants.find((entry) => entry.memberId === member.id);
    rowsByMember[member.id] = {
      on: e ? !!participant : isActiveAt(member, at),
      value: rowValue(e, participant),
      explicit: !!participant?.explicit,
    };
  }
  return rowsByMember;
}

/** A saved participant's value as the form shows it: exact amounts in major units, shares and percents as typed. */
function rowValue(e: Expense | null | undefined, p: Participant | undefined): string {
  if (!e || p?.value === undefined) return "";
  return e.splitType === "exact" ? String(fromMinor(p.value, e.currency)) : String(p.value);
}

/**
 * Default selection for a new expense: everyone on the trip at `spentAt`, minus anyone who skipped the
 * tagged stop. Typed values are kept, so switching the date back and forth loses nothing.
 */
export function defaultSelection(
  members: Member[],
  rows: Record<string, RowState>,
  spentAt: number,
  skippedBy: readonly string[] | undefined,
): Record<string, RowState> {
  const next: Record<string, RowState> = { ...rows };
  for (const m of members) {
    next[m.id] = {
      value: rows[m.id]?.value ?? "",
      on: isActiveAt(m, spentAt) && !skippedBy?.includes(m.id),
      explicit: false,
    };
  }
  return next;
}

function splitValue(splitType: SplitType, typed: string, currency: string): number | undefined {
  if (splitType === "exact") return toMinor(typed || "0", currency);
  if (splitType === "shares") return Number(typed || "1");
  return splitType === "percent" ? Number(typed || "0") : undefined;
}

/** Participants as saved, from the ticked rows and their typed values. */
export function buildParticipants(
  members: Member[],
  rows: Record<string, RowState>,
  splitType: SplitType,
  currency: string,
  spentAt: number,
): Participant[] {
  return members
    .filter((m) => rows[m.id]?.on)
    .map((m) => {
      const r = rows[m.id] ?? { value: "", on: true, explicit: false };
      const value = splitValue(splitType, r.value, currency);
      const explicit = !isActiveAt(m, spentAt) || r.explicit ? true : undefined;
      return {
        memberId: m.id,
        ...(value !== undefined ? { value } : {}),
        ...(explicit ? { explicit } : {}),
      };
    });
}

/**
 * Member named `name` ("me" means `me`), case-insensitively. An exact name wins over a prefix,
 * so "Ankit" finds Ankit even when Ankita comes first. A blank name matches nobody.
 */
export function memberByName(
  members: Member[],
  me: Member | null,
  name: string,
): Member | null | undefined {
  const query = name.trim().toLowerCase();
  if (!query) return undefined;
  if (query === "me") return me;
  return (
    members.find((member) => member.name.toLowerCase() === query) ??
    members.find((member) => member.name.toLowerCase().startsWith(query))
  );
}
