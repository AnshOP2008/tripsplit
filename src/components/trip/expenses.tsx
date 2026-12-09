"use client";

import { useMemo, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { AlertTriangle, Download, Pin, Plus, Receipt, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, Money, NativeSelect } from "@/components/bits";
import { CATEGORIES, type Category, type Expense } from "@/lib/domain";
import { CATEGORY_META } from "@/lib/labels";
import { baseAmount, dayKey, findDuplicate } from "@/lib/money";
import { formatDay, tripDayNumber } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";
import { ExpenseSheet } from "./expense-sheet";
import { downloadCsv } from "@/lib/export";
import { ExpenseRow } from "./expense-row";

/** Sum of expenses in the trip's base currency. */
const sumBase = (list: Expense[]) => list.reduce((s, e) => s + baseAmount(e), 0);

/** First likely duplicate pair (same amount, currency and payer within 12 h), or null. */
function firstDuplicate(expenses: Expense[]): { a: Expense; b: Expense } | null {
  for (const e of expenses) {
    const other = findDuplicate(e, expenses);
    if (other) return { a: e, b: other };
  }
  return null;
}

/** Expenses tab: search and filters, day-grouped list, duplicate warning, and category / fixed-cost sidebar. */

export function ExpensesTab({ onAdd, initialQuery }: { onAdd: () => void; initialQuery?: string }) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const [q, setQ] = useState(initialQuery ?? "");
  const [cat, setCat] = useState<"all" | Category>("all");
  const [who, setWho] = useState("all");
  const [editing, setEditing] = useState<Expense | null>(null);
  const [dupDismissed, setDupDismissed] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return ctx.expenses.filter(
      (e) =>
        (cat === "all" || e.category === cat) &&
        (who === "all" || e.paidBy === who || e.participants.some((p) => p.memberId === who)) &&
        (!s ||
          e.title.toLowerCase().includes(s) ||
          e.notes?.toLowerCase().includes(s) ||
          ctx.memberById.get(e.paidBy)?.name.toLowerCase().includes(s) ||
          (e.stopId &&
            ctx.stops
              .find((x) => x.id === e.stopId)
              ?.name.toLowerCase()
              .includes(s))),
    );
  }, [ctx.expenses, ctx.memberById, ctx.stops, q, cat, who]);

  const groups = useMemo(() => {
    const m = new Map<string, Expense[]>();
    for (const e of filtered) {
      const k = dayKey(e.spentAt, trip.timeZone);
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    return [...m.entries()];
  }, [filtered, trip.timeZone]);

  // Possible duplicate: surfaced once, with Review.
  const dup = firstDuplicate(ctx.expenses);

  const total = sumBase(ctx.expenses);
  const shown = sumBase(filtered);
  const byCat = CATEGORIES.map((c) => ({
    c,
    v: sumBase(ctx.expenses.filter((e) => e.category === c)),
  })).filter((x) => x.v > 0);
  const fixed = ctx.expenses.filter((e) => e.isFixed);

  if (ctx.expenses.length === 0) {
    return (
      <div className="mx-auto max-w-md pt-6">
        <EmptyState
          icon={Receipt}
          title="No expenses yet"
          action={
            !ctx.closed && (
              <Button onClick={onAdd}>
                <Plus /> Add expense
              </Button>
            )
          }
        >
          Add the first one, or scan a receipt and we&apos;ll fill it in. Pre-booked hotels and
          tickets can go in now as fixed costs. Tip: press{" "}
          <kbd className="rounded border px-1">N</kbd>.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 *:min-w-0 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-3.5">
        <section className="rounded-[10px] border-2 border-ink bg-secondary p-4 text-secondary-foreground shadow-card">
          <p className="text-[11px] font-semibold tracking-[0.04em] uppercase">Spent so far</p>
          <p className="money-big mt-1 text-[36px] text-foreground">
            <Money minor={total} currency={ctx.currency} />
          </p>
          <p className="mt-1 text-xs">
            {ctx.expenses.length} expenses · {ctx.members.length} people
            {(q || cat !== "all" || who !== "all") && (
              <>
                {" "}
                · showing{" "}
                <b className="tabular">
                  <Money minor={shown} currency={ctx.currency} />
                </b>
              </>
            )}
          </p>
        </section>

        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search expenses, people, stops"
              className="pl-9"
              aria-label="Search expenses"
            />
          </div>
          <NativeSelect
            className="w-auto"
            value={who}
            onChange={(e) => setWho(e.target.value)}
            aria-label="Filter by person"
          >
            <option value="all">Everyone</option>
            {ctx.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </NativeSelect>
          <Button
            variant="outline"
            size="icon"
            className="size-[42px]"
            aria-label="Download expenses as CSV"
            onClick={() => downloadCsv(ctx)}
          >
            <Download />
          </Button>
        </div>

        <div
          className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="radiogroup"
          aria-label="Filter by category"
        >
          {(["all", ...CATEGORIES] as const).map((c) => {
            const M = c === "all" ? null : CATEGORY_META[c];
            const on = cat === c;
            return (
              <button
                key={c}
                role="radio"
                aria-checked={on}
                onClick={() => setCat(c)}
                className={cn(
                  "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[8px] border-2 px-3 text-sm font-semibold transition-colors",
                  on
                    ? "border-ink bg-primary text-primary-foreground"
                    : "border-ink bg-card hover:bg-muted",
                )}
              >
                {M && <M.icon className="size-4" style={{ color: on ? undefined : M.color }} />}
                {M ? M.label : "All"}
              </button>
            );
          })}
        </div>

        {dup && dupDismissed !== dup.a.id && (
          <div
            className="flex items-center gap-2.5 rounded-[10px] border-2 border-warning bg-warning/10 px-3 py-2 text-sm"
            role="status"
          >
            <AlertTriangle className="size-4 shrink-0 text-warning" />
            <p className="min-w-0 flex-1">
              Looks like <b>{ctx.memberById.get(dup.a.paidBy)?.name}</b> may have added{" "}
              <b>{dup.a.title}</b>{" "}
              <Money minor={dup.a.amount} currency={dup.a.currency} className="font-semibold" />{" "}
              twice.
            </p>
            <Button size="sm" variant="outline" onClick={() => setQ(dup.a.title)}>
              Review
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Dismiss duplicate warning"
              onClick={() => setDupDismissed(dup.a.id)}
            >
              <X />
            </Button>
          </div>
        )}

        {groups.length === 0 && (
          <EmptyState icon={Search} title="No matches">
            Try a different search or filter.
          </EmptyState>
        )}

        {groups.map(([day, list]) => {
          const first = list[0];
          if (!first) return null;
          return (
            <section key={day} className="space-y-2">
              <h3 className="flex items-baseline gap-2">
                <span className="eyebrow">
                  Day {tripDayNumber(first.spentAt, trip.startDate, trip.timeZone)} ·{" "}
                  {formatDay(first.spentAt, trip.timeZone)}
                </span>
                <span className="ml-auto text-xs font-semibold text-muted-foreground tabular">
                  <Money minor={sumBase(list)} currency={ctx.currency} />
                </span>
              </h3>
              <ul className="space-y-2.5">
                {list.map((e) => (
                  <ExpenseRow key={e.id} e={e} onOpen={() => setEditing(e)} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <aside className="hidden space-y-4 lg:block">
        <Card className="gap-3">
          <h2 className="px-(--card-spacing) font-heading text-base font-bold">By category</h2>
          <div className="flex items-center gap-3 px-(--card-spacing)">
            <div className="relative size-28 shrink-0">
              <ResponsiveContainer>
                <PieChart>
                  <Pie
                    data={byCat}
                    dataKey="v"
                    nameKey="c"
                    innerRadius="62%"
                    outerRadius="100%"
                    stroke="var(--card)"
                    strokeWidth={2}
                    isAnimationActive={false}
                  >
                    {byCat.map((x) => (
                      <Cell key={x.c} fill={CATEGORY_META[x.c].color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <div>
                  <p className="text-[9px] font-semibold text-muted-foreground uppercase">Total</p>
                  <p className="text-xs font-bold tabular">
                    <Money minor={total} currency={ctx.currency} />
                  </p>
                </div>
              </div>
            </div>
            <ul className="min-w-0 flex-1 space-y-1.5 text-sm">
              {byCat.map((x) => {
                const M = CATEGORY_META[x.c];
                return (
                  <li key={x.c} className="flex items-center gap-1.5">
                    <M.icon className="size-4 shrink-0" style={{ color: M.color }} />
                    <span className="min-w-0 flex-1 truncate">{M.label}</span>
                    <Money minor={x.v} currency={ctx.currency} className="font-semibold" />
                  </li>
                );
              })}
            </ul>
          </div>
        </Card>
        <Card className="gap-2">
          <h2 className="px-(--card-spacing) font-heading text-base font-bold">Fixed costs</h2>
          <p className="px-(--card-spacing) text-xs text-muted-foreground">
            Booked up front, split among the people chosen.
          </p>
          {fixed.length > 0 && (
            <ul className="divide-y px-(--card-spacing) text-sm">
              {fixed.map((e) => (
                <li key={e.id} className="flex items-center gap-2 py-1.5">
                  <Pin className="size-3.5 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{e.title}</span>
                  <Money minor={e.amount} currency={e.currency} className="font-semibold" />
                </li>
              ))}
            </ul>
          )}
          {!ctx.closed && (
            <div className="px-(--card-spacing)">
              <Button variant="secondary" size="sm" onClick={onAdd}>
                <Plus /> Add fixed cost
              </Button>
            </div>
          )}
        </Card>
      </aside>

      <ExpenseSheet
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        expense={editing}
      />
    </div>
  );
}
