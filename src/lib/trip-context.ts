import type { Expense, Leg, Member, Stop, Trip } from "./domain";
import { formatMoney, type TripReport } from "./money";

/**
 * A compact plain-text summary of one trip for the AI chat. Every amount here was calculated by the
 * money engine; the AI is told to quote, not recalculate. No phone numbers, UPI IDs or chat messages.
 * Capped at `max` characters (most recent expenses are kept when it must be cut).
 */
export function tripContextText(
  d: {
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
  const { trip, members, stops, legs, expenses, report, meId } = d;
  const cur = trip.baseCurrency;
  const m = (v: number) => formatMoney(Math.round(v), cur);
  const name = (id: string) => {
    const x = members.find((p) => p.id === id);
    return x ? (x.id === meId ? `${x.name} (me)` : x.name) : "someone";
  };
  const tz = trip.timeZone;
  const when = (t: number | null | undefined) =>
    t
      ? new Date(t).toLocaleString("en-IN", {
          timeZone: tz,
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "numeric",
          minute: "2-digit",
        })
      : "?";
  const day = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: tz });

  const lines: string[] = [];
  lines.push(
    `Trip: ${trip.name}, ${trip.startDate} to ${trip.endDate}, currency ${cur}, status ${trip.status}${trip.budget ? `, budget ${m(trip.budget)}` : ""}.`,
  );
  lines.push(
    `People: ${members.map((p) => `${name(p.id)}${p.role === "admin" ? " [admin]" : ""} joined ${day(p.periods[0]?.joinedAt ?? 0)}${p.periods.some((x) => x.leftAt) ? " (left at some point)" : ""}`).join("; ")}.`,
  );
  lines.push("Route:");
  stops.forEach((s, i) => {
    const next = stops[i + 1];
    const leg = next && legs.find((l) => l.fromId === s.id && l.toId === next.id);
    const legText = leg
      ? ` → ${next.name} by ${leg.mode}${leg.durationS ? ` (~${Math.round(leg.durationS / 60)} min, ${Math.round((leg.distanceM ?? 0) / 1000)} km)` : ""}`
      : "";
    lines.push(
      `${i + 1}. ${s.name}: arrive ${when(s.arriveAt)}, leave ${when(s.departAt)}${s.notes ? `. Notes: ${s.notes.slice(0, 80)}` : ""}${legText}`,
    );
  });
  if (report) {
    lines.push(
      `Total spent: ${m(report.total)} in ${report.expenseCount} expenses. Top category: ${report.topCategory ?? "none"}.`,
    );
    lines.push(
      `By category: ${report.byCategory.map((c) => `${c.category} ${m(c.amount)}`).join(", ")}.`,
    );
    lines.push(
      `Per person (paid / consumed / net): ${report.perPerson.map((p) => `${name(p.memberId)} ${m(p.paid)} / ${m(p.consumed)} / ${m(p.net)}`).join("; ")}.`,
    );
    lines.push(
      report.transfers.length
        ? `To settle up: ${report.transfers.map((t) => `${name(t.from)} pays ${name(t.to)} ${m(t.amount)}`).join("; ")}.`
        : "Everyone is settled up.",
    );
  }
  const live = expenses.filter((e) => !e.deletedAt).sort((a, b) => b.spentAt - a.spentAt);
  const head = lines.join("\n");
  const out = [head, "Expenses (newest first):"];
  let used = head.length + 30;
  for (const e of live) {
    const line = `- ${day(e.spentAt)} ${e.title.slice(0, 50)} ${formatMoney(e.amount, e.currency)} (${e.category}), paid by ${name(e.paidBy)}, split ${e.splitType} among ${e.participants.map((p) => name(p.memberId)).join(", ")}`;
    if (used + line.length > max) {
      out.push(`…and ${live.length - (out.length - 2)} older expenses.`);
      break;
    }
    out.push(line);
    used += line.length + 1;
  }
  return out.join("\n");
}
