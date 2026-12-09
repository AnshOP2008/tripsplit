"use client";

import type { TripCtx } from "@/components/trip/context";
import { baseAmount, buildReport, computeBaseShares, formatMoney, fromMinor } from "@/lib/money";
import { formatDateTime } from "@/lib/time";

function save(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/**
 * One CSV field. Text that a spreadsheet would run as a formula (starting with = + - @, tab or
 * carriage return, e.g. a trip member named "=HYPERLINK(...)") gets a leading apostrophe, so
 * Excel and Sheets show it as text (OWASP "CSV injection"). Numbers are written as they are.
 */
export const csvCell = (value: unknown) => {
  const raw = String(value ?? "");
  const text = typeof value === "string" && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** One row per expense with every member's share, in base currency. Opens in Excel / Sheets. */
export function downloadCsv(ctx: TripCtx) {
  const t = ctx.trip;
  const header = [
    "Date",
    "Title",
    "Category",
    "Paid by",
    "Amount",
    "Currency",
    "Amount (" + t.baseCurrency + ")",
    "Split",
    ...ctx.members.map((m) => `${m.name} share`),
  ];
  const rows = ctx.expenses
    .slice()
    .sort((a, b) => a.spentAt - b.spentAt)
    .map((e) => {
      const input = ctx.inputs.find((x) => x.id === e.id);
      const shares = input ? computeBaseShares(input, ctx.infos) : new Map<string, number>();
      return [
        formatDateTime(e.spentAt, t.timeZone, {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        }),
        e.title,
        e.category,
        ctx.memberById.get(e.paidBy)?.name ?? "",
        fromMinor(e.amount, e.currency),
        e.currency,
        fromMinor(baseAmount(e), t.baseCurrency),
        e.splitType,
        ...ctx.members.map((m) => fromMinor(shares.get(m.id) ?? 0, t.baseCurrency)),
      ];
    });
  save(
    `${t.name.replace(/\W+/g, "-")}-expenses.csv`,
    [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n"),
    "text/csv",
  );
}

/** Plain-text summary for WhatsApp / chat. */
export function settlementText(ctx: TripCtx): string {
  const t = ctx.trip;
  const r = buildReport(ctx.infos, ctx.inputs, ctx.settleInputs, t.timeZone);
  const name = (id: string) => ctx.memberById.get(id)?.name ?? "?";
  const lines = [
    `🧾 ${t.name}: settlement`,
    `Total spent: ${formatMoney(r.total, t.baseCurrency)} across ${r.expenseCount} expenses`,
    "",
    ...r.perPerson.map(
      (p) =>
        `• ${name(p.memberId)}: paid ${formatMoney(p.paid, t.baseCurrency)}, share ${formatMoney(p.consumed, t.baseCurrency)}`,
    ),
    "",
    r.transfers.length ? "To settle up:" : "Everyone is settled up 🎉",
    ...r.transfers.map(
      (x) => `➡️ ${name(x.from)} pays ${name(x.to)} ${formatMoney(x.amount, t.baseCurrency)}`,
    ),
    "",
    "Made with TripSplit",
  ];
  return lines.join("\n");
}
