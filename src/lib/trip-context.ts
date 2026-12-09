import type { Expense, Leg, Member, Stop, Trip } from "./domain";
import { formatMoney, type TripReport } from "./money";

/**
 * A compact plain-text summary of one trip for the AI chat. Every amount here was calculated by the
 * money engine; the AI is told to quote, not recalculate. No phone numbers, UPI IDs or chat messages.
 * Capped at `max` characters (most recent expenses are kept when it must be cut).
 */
export function tripContextText(
  context: {
    trip: Trip;
    members: Member[];
    stops: Stop[];
    legs: Leg[];
    expenses: Expense[];
    report: TripReport | null;
    meId: string | null;
  },
  max = 5500,
): string {
  const { trip, members, stops, legs, expenses, report, meId } = context;
  const cur = trip.baseCurrency;
  const money = (value: number) => formatMoney(Math.round(value), cur);
  const name = (id: string) => {
    const found = members.find((member) => member.id === id);
    if (!found) return "someone";
    return found.id === meId ? `${found.name} (me)` : found.name;
  };
  const tz = trip.timeZone;
  const when = (timestamp: number | null | undefined) =>
    timestamp
      ? new Date(timestamp).toLocaleString("en-IN", {
          timeZone: tz,
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "numeric",
          minute: "2-digit",
        })
      : "?";
  const day = (timestamp: number) =>
    new Date(timestamp).toLocaleDateString("en-CA", { timeZone: tz });

  const lines: string[] = [];
  lines.push(
    `Trip: ${trip.name}, ${trip.startDate} to ${trip.endDate}, currency ${cur}, status ${trip.status}${trip.budget ? `, budget ${money(trip.budget)}` : ""}.`,
  );
  lines.push(
    `People: ${members.map((person) => `${name(person.id)}${person.role === "admin" ? " [admin]" : ""} joined ${day(person.periods[0]?.joinedAt ?? 0)}${person.periods.some((period) => period.leftAt) ? " (left at some point)" : ""}`).join("; ")}.`,
  );
  lines.push("Route:");
  stops.forEach((stop, i) => {
    const next = stops[i + 1];
    const leg = next && legs.find((l) => l.fromId === stop.id && l.toId === next.id);
    const legText = leg
      ? ` → ${next.name} by ${leg.mode}${leg.durationS ? ` (~${Math.round(leg.durationS / 60)} min, ${Math.round((leg.distanceM ?? 0) / 1000)} km)` : ""}`
      : "";
    lines.push(
      `${i + 1}. ${stop.name}: arrive ${when(stop.arriveAt)}, leave ${when(stop.departAt)}${stop.notes ? `. Notes: ${stop.notes.slice(0, 80)}` : ""}${legText}`,
    );
  });
  if (report) {
    lines.push(
      `Total spent: ${money(report.total)} in ${report.expenseCount} expenses. Top category: ${report.topCategory ?? "none"}.`,
    );
    lines.push(
      `By category: ${report.byCategory.map((row) => `${row.category} ${money(row.amount)}`).join(", ")}.`,
    );
    lines.push(
      `Per person (paid / consumed / net): ${report.perPerson.map((row) => `${name(row.memberId)} ${money(row.paid)} / ${money(row.consumed)} / ${money(row.net)}`).join("; ")}.`,
    );
    lines.push(
      report.transfers.length
        ? `To settle up: ${report.transfers.map((transfer) => `${name(transfer.from)} pays ${name(transfer.to)} ${money(transfer.amount)}`).join("; ")}.`
        : "Everyone is settled up.",
    );
  }
  const live = expenses.filter((e) => !e.deletedAt).sort((a, b) => b.spentAt - a.spentAt);
  const head = lines.join("\n");
  const out = [head, "Expenses (newest first):"];
  let used = head.length + 30;
  for (const e of live) {
    const line = `- ${day(e.spentAt)} ${e.title.slice(0, 50)} ${formatMoney(e.amount, e.currency)} (${e.category}), paid by ${name(e.paidBy)}, split ${e.splitType} among ${e.participants.map((participant) => name(participant.memberId)).join(", ")}`;
    if (used + line.length > max) {
      out.push(`…and ${live.length - (out.length - 2)} older expenses.`);
      break;
    }
    out.push(line);
    used += line.length + 1;
  }
  return out.join("\n");
}
