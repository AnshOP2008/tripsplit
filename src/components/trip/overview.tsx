"use client";

import { ArrowRight, CalendarDays, HandCoins, Plus, Share2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Avatar, Money } from "@/components/bits";
import { CATEGORY_META, MODE_META } from "@/lib/labels";
import { baseAmount, isActiveAt, whoPaysNext } from "@/lib/money";
import { formatDateTime, timeAgo } from "@/lib/time";
import { useTripCtx } from "./context";
import { useNow } from "@/lib/use-now";
import type { TabKey } from "./shell";

export function Overview({ onAdd, go, onInvite }: { onAdd: () => void; go: (k: TabKey) => void; onInvite: () => void }) {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
  const total = ctx.expenses.reduce((s, e) => s + baseAmount(e), 0);
  const mine = ctx.me ? ctx.balances.get(ctx.me.id) : undefined;
  const next = whoPaysNext(ctx.balances);
  const now = useNow();
  const activeCount = ctx.members.filter((m) => isActiveAt(m, now)).length;
  const fmtDate = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="gap-1 p-4">
          <p className="text-xs text-muted-foreground">Group spend so far</p>
          <p className="text-2xl font-semibold tabular">
            <Money minor={total} currency={ctx.currency} />
          </p>
          {trip.budget ? (
            <div className="mt-1 space-y-1">
              <div className="h-1.5 rounded-full bg-muted">
                <div className={total > trip.budget ? "h-full rounded-full bg-negative" : "h-full rounded-full bg-primary"} style={{ width: `${Math.min(100, (total / trip.budget) * 100)}%` }} />
              </div>
              <p className="text-[11px] text-muted-foreground">
                {total > trip.budget ? "Over budget by " : ""}
                <Money minor={Math.abs(trip.budget - total)} currency={ctx.currency} /> {total > trip.budget ? "" : "left of "}
                {total > trip.budget ? "" : <Money minor={trip.budget} currency={ctx.currency} />}
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-muted-foreground">{ctx.expenses.length} expenses</p>
          )}
        </Card>
        <Card className="gap-1 p-4">
          <p className="text-xs text-muted-foreground">Your balance</p>
          <p className="text-2xl font-semibold">{mine ? <Money minor={mine.net} currency={ctx.currency} sign colored /> : "—"}</p>
          <p className="text-[11px] text-muted-foreground">{!mine ? "" : mine.net > 0 ? "Others owe you" : mine.net < 0 ? "You owe the group" : "You're all square"}</p>
          <button className="mt-1 w-fit text-xs text-primary hover:underline" onClick={() => go("balances")}>
            See why →
          </button>
        </Card>
        <Card className="gap-1 p-4">
          <p className="text-xs text-muted-foreground">Trip</p>
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <CalendarDays className="size-4" /> {fmtDate(trip.startDate)} – {fmtDate(trip.endDate)}
          </p>
          <p className="flex items-center gap-1.5 text-sm">
            <Users className="size-4" /> {activeCount} on the trip now · {ctx.members.length} total
          </p>
          {next && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <HandCoins className="size-3.5" /> Next bill: {ctx.memberById.get(next)?.name}
            </p>
          )}
        </Card>
      </div>

      <Card className="gap-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Route</h2>
          <Button variant="ghost" size="sm" onClick={() => go("route")}>
            Plan route <ArrowRight />
          </Button>
        </div>
        <ol className="flex items-center gap-1 overflow-x-auto pb-1 text-sm">
          {ctx.stops.map((s, i) => {
            const leg = i < ctx.stops.length - 1 ? ctx.legs.find((l) => l.fromId === s.id && l.toId === ctx.stops[i + 1].id) : null;
            const M = leg ? MODE_META[leg.mode] : null;
            return (
              <li key={s.id} className="flex shrink-0 items-center gap-1">
                <span className="rounded-full border px-2.5 py-1 font-medium">{s.name}</span>
                {M && (
                  <span className="flex items-center px-1" title={M.label} style={{ color: M.color }}>
                    <span className="h-px w-3 bg-current" />
                    <M.icon className="size-4" />
                    <span className="h-px w-3 bg-current" />
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-2 p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">Latest expenses</h2>
            <Button variant="ghost" size="sm" onClick={() => go("expenses")}>
              All <ArrowRight />
            </Button>
          </div>
          {ctx.expenses.length === 0 ? (
            <div className="flex flex-col items-start gap-2 py-4">
              <p className="text-sm text-muted-foreground">Nothing logged yet. Pre-booked hotels and tickets can be added now.</p>
              {!ctx.closed && (
                <Button size="sm" onClick={onAdd}>
                  <Plus /> Add expense
                </Button>
              )}
            </div>
          ) : (
            <ul className="divide-y">
              {ctx.expenses.slice(0, 5).map((e) => {
                const M = CATEGORY_META[e.category] ?? CATEGORY_META.other;
                return (
                  <li key={e.id} className="flex items-center gap-3 py-2">
                    <M.icon className="size-4 shrink-0" style={{ color: M.color }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{e.title}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {ctx.memberById.get(e.paidBy)?.name} · {formatDateTime(e.spentAt, trip.timeZone)}
                      </p>
                    </div>
                    <Money minor={e.amount} currency={e.currency} className="text-sm font-medium" />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="gap-2 p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">People</h2>
            <Button variant="ghost" size="sm" onClick={onInvite}>
              <Share2 /> Invite
            </Button>
          </div>
          <ul className="grid grid-cols-2 gap-2">
            {ctx.members.map((m) => {
              const b = ctx.balances.get(m.id);
              const active = isActiveAt(m, now);
              return (
                <li key={m.id} className="flex items-center gap-2 rounded-lg border p-2">
                  <Avatar name={m.name} color={m.color} size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{m.name}</p>
                    <p className="text-[10px] text-muted-foreground">{active ? (m.role === "admin" ? "admin" : "on trip") : "not on trip now"}</p>
                  </div>
                  {b && <Money minor={b.net} currency={ctx.currency} sign colored className="text-xs font-medium" />}
                </li>
              );
            })}
          </ul>
          {ctx.activity[0] && (
            <p className="mt-1 text-[11px] text-muted-foreground">
              Last change: {ctx.activity[0].actorName} {ctx.activity[0].summary} · {timeAgo(ctx.activity[0].at)}
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
