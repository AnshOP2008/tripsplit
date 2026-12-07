"use client";

import { useMemo, useState } from "react";
import { Download, Lock, Pin, Receipt, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, EmptyState, Money, NativeSelect } from "@/components/bits";
import { CATEGORIES, type Expense } from "@/lib/domain";
import { CATEGORY_META } from "@/lib/labels";
import { baseAmount, computeBaseShares, dayKey } from "@/lib/money";
import { formatDateTime, formatDay, tripDayNumber } from "@/lib/time";
import { useTripCtx } from "./context";
import { ExpenseSheet } from "./expense-sheet";
import { downloadCsv } from "@/lib/export";

export function ExpensesTab({ onAdd }: { onAdd: () => void }) {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [who, setWho] = useState("all");
  const [editing, setEditing] = useState<Expense | null>(null);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return ctx.expenses.filter(
      (e) =>
        (cat === "all" || e.category === cat) &&
        (who === "all" || e.paidBy === who || e.participants.some((p) => p.memberId === who)) &&
        (!s || e.title.toLowerCase().includes(s) || e.notes?.toLowerCase().includes(s) || ctx.memberById.get(e.paidBy)?.name.toLowerCase().includes(s)),
    );
  }, [ctx.expenses, ctx.memberById, q, cat, who]);

  const groups = useMemo(() => {
    const m = new Map<string, Expense[]>();
    for (const e of filtered) {
      const k = dayKey(e.spentAt, trip.timeZone);
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    return [...m.entries()];
  }, [filtered, trip.timeZone]);

  const total = filtered.reduce((s, e) => s + baseAmount(e), 0);

  if (ctx.expenses.length === 0)
    return (
      <EmptyState icon={Receipt} title="No expenses yet" action={!ctx.closed && <Button onClick={onAdd}>Add the first expense</Button>}>
        Add costs as the trip goes, or enter pre-booked costs like hotels and tickets up front. Tip: press <kbd className="rounded border px-1">N</kbd>.
      </EmptyState>
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search expenses" className="pl-8" aria-label="Search expenses" />
        </div>
        <NativeSelect className="w-auto" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter by category">
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_META[c].label}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect className="w-auto" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filter by person">
          <option value="all">Everyone</option>
          {ctx.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </NativeSelect>
        <Button variant="outline" size="icon" aria-label="Download expenses as CSV" onClick={() => downloadCsv(ctx)}>
          <Download />
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        {filtered.length} expense{filtered.length === 1 ? "" : "s"} · <Money minor={total} currency={ctx.currency} className="font-medium text-foreground" />
      </p>

      {groups.length === 0 && <EmptyState icon={Search} title="No matches">Try a different search or filter.</EmptyState>}

      {groups.map(([day, list]) => (
        <section key={day} className="space-y-2">
          <h3 className="flex items-baseline gap-2 text-sm font-medium">
            Day {tripDayNumber(list[0].spentAt, trip.startDate, trip.timeZone)}
            <span className="font-normal text-muted-foreground">{formatDay(list[0].spentAt, trip.timeZone)}</span>
            <span className="ml-auto font-normal text-muted-foreground">
              <Money minor={list.reduce((s, e) => s + baseAmount(e), 0)} currency={ctx.currency} />
            </span>
          </h3>
          <Card className="gap-0 divide-y p-0">
            {list.map((e) => {
              const M = CATEGORY_META[e.category] ?? CATEGORY_META.other;
              const payer = ctx.memberById.get(e.paidBy);
              let myShare = 0;
              try {
                myShare = ctx.me ? (computeBaseShares(ctx.inputs.find((x) => x.id === e.id)!, ctx.infos).get(ctx.me.id) ?? 0) : 0;
              } catch {
                /* ignore */
              }
              const stop = e.stopId ? ctx.stops.find((s) => s.id === e.stopId) : null;
              const hasExplicit = e.participants.some((p) => p.explicit);
              return (
                <button key={e.id} onClick={() => !ctx.closed && setEditing(e)} className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-muted/50 disabled:cursor-default" disabled={ctx.closed}>
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ background: `${M.color}1f`, color: M.color }}>
                    <M.icon className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                      {e.title}
                      {e.isFixed && (
                        <Badge variant="outline" className="h-4 gap-0.5 px-1 text-[10px]">
                          <Pin className="size-2.5" /> fixed
                        </Badge>
                      )}
                      {hasExplicit && <Lock className="size-3 text-amber-500" aria-label="Includes someone added by an admin" />}
                    </p>
                    <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                      {payer && <Avatar name={payer.name} color={payer.color} size={14} />}
                      {payer?.name ?? "?"} paid · {e.participants.length} {e.participants.length === 1 ? "person" : "people"}
                      {stop && ` · ${stop.name}`} · {formatDateTime(e.spentAt, trip.timeZone, { hour: "numeric", minute: "2-digit" })}
                    </p>
                  </div>
                  <div className="text-right">
                    <Money minor={e.amount} currency={e.currency} className="text-sm font-semibold" />
                    {e.currency !== ctx.currency && <p className="text-[11px] text-muted-foreground">≈ <Money minor={baseAmount(e)} currency={ctx.currency} /></p>}
                    {ctx.me && myShare > 0 && <p className="text-[11px] text-muted-foreground">your share <Money minor={myShare} currency={ctx.currency} /></p>}
                  </div>
                </button>
              );
            })}
          </Card>
        </section>
      ))}
      <ExpenseSheet open={!!editing} onOpenChange={(o) => !o && setEditing(null)} expense={editing} />
    </div>
  );
}
