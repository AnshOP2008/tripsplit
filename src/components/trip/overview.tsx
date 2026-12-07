"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight, ChevronRight, Clock, Crown, History, MapPin, Plus, Radio, Receipt, Sparkles, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, BalanceChip, EmptyState, Money } from "@/components/bits";
import { CATEGORY_META, MODE_META, tint } from "@/lib/labels";
import { baseAmount, whoPaysNext } from "@/lib/money";
import type { Member, Trip } from "@/lib/domain";
import { formatDateTime, timeAgo, tripDayNumber } from "@/lib/time";
import { formatDistance, formatDuration } from "@/lib/geo";
import { useTripCtx } from "./context";
import { Checklist } from "./checklist";
import { useNow } from "@/lib/use-now";
import { presenceText, type TabKey } from "./shell";

const RouteMap = dynamic(() => import("./route-map"), { ssr: false, loading: () => <Skeleton className="h-full w-full rounded-none" /> });

/** "Tomorrow 07:00", "Today 18:30", "Sat 14 Dec 09:00" in the trip's time zone. */
function whenLabel(t: number, now: number, tz: string) {
  const day = (x: number) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(x));
  const hm = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(t));
  if (day(t) === day(now)) return `Today ${hm}`;
  if (day(t) === day(now + 86_400_000)) return `Tomorrow ${hm}`;
  return formatDateTime(t, tz, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
}

function joinedDay(m: Member, trip: Trip) {
  const first = m.periods[0]?.joinedAt;
  return first ? Math.max(1, tripDayNumber(first, trip.startDate, trip.timeZone)) : 1;
}

export function Overview({ onAdd, go, onInvite, others }: { onAdd: () => void; go: (k: TabKey) => void; onInvite: () => void; others: Member[] }) {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
  const now = useNow(60_000);
  const total = ctx.expenses.reduce((s, e) => s + baseAmount(e), 0);
  const mine = ctx.me ? ctx.balances.get(ctx.me.id) : undefined;
  const next = whoPaysNext(ctx.balances);
  const myName = ctx.me?.name ?? "you";

  // Next leg: the first stop we haven't left yet.
  const { stops, legs } = ctx;
  let nextIdx = stops.findIndex((s, i) => i < stops.length - 1 && (s.departAt ?? 0) > now);
  if (nextIdx < 0 && stops.length > 1 && !stops.some((s) => s.departAt)) nextIdx = 0;
  const nextLeg = nextIdx >= 0 ? { a: stops[nextIdx], b: stops[nextIdx + 1], leg: legs.find((l) => l.fromId === stops[nextIdx].id && l.toId === stops[nextIdx + 1].id) } : null;

  const heroTone = !mine ? "" : mine.net > 0 ? "are owed" : mine.net < 0 ? "owe" : "are all square";
  const heroLabel = mine ? `You (${myName}) ${heroTone}` : "Group spend so far";

  const presence = (
    others.length > 0 && (
      <div className="flex items-center gap-2.5 rounded-[10px] border-2 border-ink bg-card/85 px-3 py-2 text-[13px]" role="status">
        <div className="flex -space-x-2">
          {others.slice(0, 3).map((m) => (
            <Avatar key={m.id} name={m.name} color={m.color} size={24} ring online />
          ))}
        </div>
        <p className="min-w-0 flex-1">
          {others.slice(0, 2).map((m, i) => (
            <span key={m.id}>
              {i > 0 && " · "}
              <b>{m.name}</b> is {presenceText(m)}
            </span>
          ))}
          {others.length > 2 && ` · +${others.length - 2} more`}
        </p>
      </div>
    )
  );

  const hero = (
    <section className="rounded-[10px] border-2 border-ink bg-primary p-4 text-primary-foreground shadow-card md:p-5" aria-label="Your balance">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-semibold tracking-[0.04em] uppercase">{heroLabel}</p>
        <span className="inline-flex h-6 items-center gap-1 rounded-full border-[1.5px] border-[#0B0B0B] bg-[#FFFFFF]/50 px-2 text-[11px] font-semibold">
          <Radio className="size-3" /> Live
        </span>
      </div>
      <p className="money-big mt-2 text-[40px] md:text-[44px]">
        <Money minor={mine ? Math.abs(mine.net) : total} currency={ctx.currency} />
      </p>
      <div className="mt-3 flex items-center justify-between gap-2 text-[13px]">
        <span>
          Trip total <b className="tabular"><Money minor={total} currency={ctx.currency} /></b>
          {trip.budget ? <span className="opacity-75"> of <Money minor={trip.budget} currency={ctx.currency} /> budget</span> : null}
        </span>
        <button onClick={() => go("balances")} className="inline-flex h-10 items-center gap-0.5 rounded-[8px] px-1 font-semibold hover:underline">
          Settle up <ChevronRight className="size-4" />
        </button>
      </div>
      {trip.budget ? (
        <div className="mt-2 h-2 overflow-hidden rounded-full border-[1.5px] border-[#0B0B0B] bg-[#FFFFFF]/60" role="progressbar" aria-valuenow={Math.round((total / trip.budget) * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Budget used">
          <div className={total > trip.budget ? "h-full bg-[#DC2626]" : "h-full bg-[#0B0B0B]"} style={{ width: `${Math.min(100, (total / trip.budget) * 100)}%` }} />
        </div>
      ) : null}
    </section>
  );

  const stats = (
    <div className="grid grid-cols-3 gap-3">
      <StatCard icon={Receipt} value={ctx.expenses.length} label="Expenses" onClick={() => go("expenses")} />
      <StatCard icon={MapPin} value={stops.length} label="Stops" onClick={() => go("route")} />
      <StatCard icon={Users} value={ctx.members.length} label="Members" onClick={() => go("people")} />
    </div>
  );

  const nextLegCard = nextLeg && (
    <Card className="gap-2">
      <div className="flex items-center justify-between gap-2 px-(--card-spacing)">
        <p className="eyebrow">Next leg</p>
        {nextLeg.a.departAt ? (
          <Badge variant="secondary" className="tabular">
            <Clock /> {whenLabel(nextLeg.a.departAt, now, trip.timeZone)}
          </Badge>
        ) : null}
      </div>
      <div className="flex items-center gap-2.5 px-(--card-spacing)">
        <span className="min-w-0 truncate font-heading text-lg font-bold">{nextLeg.a.name}</span>
        <ModeChip mode={nextLeg.leg?.mode ?? "car"} />
        <span className="min-w-0 truncate font-heading text-lg font-bold">{nextLeg.b.name}</span>
      </div>
      {nextLeg.leg?.distanceM ? (
        <p className="px-(--card-spacing) text-xs text-muted-foreground tabular">
          {formatDuration(nextLeg.leg.durationS ?? 0)} · {formatDistance(nextLeg.leg.distanceM)}
          {nextLeg.a.departAt && nextLeg.leg.durationS ? ` · arrives ${whenLabel(nextLeg.a.departAt + nextLeg.leg.durationS * 1000, now, trip.timeZone).replace(/^(Today|Tomorrow) /, "")}` : ""}
        </p>
      ) : null}
    </Card>
  );

  const routeStrip = (
    <Card className="gap-3">
      <div className="flex items-center justify-between px-(--card-spacing)">
        <h2 className="font-heading text-base font-bold">Route</h2>
        <Button variant="ghost" size="sm" className="text-primary-text" onClick={() => go("route")}>
          Plan route <ArrowRight />
        </Button>
      </div>
      <ol className="flex items-center gap-1.5 overflow-x-auto px-(--card-spacing) pb-1 text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {stops.map((s, i) => {
          const leg = i < stops.length - 1 ? legs.find((l) => l.fromId === s.id && l.toId === stops[i + 1].id) : null;
          const M = leg ? MODE_META[leg.mode] : null;
          return (
            <li key={s.id} className="flex shrink-0 items-center gap-1.5">
              <span className="rounded-full border-[1.5px] border-ink bg-card px-2.5 py-1 font-semibold">{s.name}</span>
              {M && (
                <span className="flex items-center" title={M.label} style={{ color: M.color }}>
                  <span className="w-3 border-t-2 border-dashed" style={{ borderColor: M.color }} />
                  <M.icon className="size-4" aria-label={M.label} />
                  <span className="w-3 border-t-2 border-dashed" style={{ borderColor: M.color }} />
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );

  const members = (
    <Card className="gap-2">
      <div className="flex items-center justify-between px-(--card-spacing)">
        <h2 className="font-heading text-base font-bold">Members</h2>
        <Button variant="secondary" size="sm" onClick={onInvite}>
          <UserPlus /> Invite
        </Button>
      </div>
      <ul className="divide-y px-(--card-spacing)">
        {ctx.members.map((m) => {
          const b = ctx.balances.get(m.id);
          const d = joinedDay(m, trip);
          const left = m.periods.at(-1)?.leftAt;
          return (
            <li key={m.id} className="flex items-center gap-3 py-2.5">
              <Avatar name={m.name} color={m.color} size={36} online={others.some((o) => o.id === m.id)} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                  {m.name}
                  {m.id === ctx.me?.id && <span className="text-xs font-normal text-muted-foreground">(you)</span>}
                  {m.role === "admin" && (
                    <Badge variant="secondary" className="h-5 text-[10px]">
                      <Crown /> Admin
                    </Badge>
                  )}
                  {d > 1 && <Badge variant="warning" className="h-5 text-[10px]">Late joiner</Badge>}
                  {left && left <= now && <Badge variant="outline" className="h-5 text-[10px]">Left</Badge>}
                </p>
                <p className="text-xs text-muted-foreground">
                  Joined Day {d} · {formatDateTime(m.periods[0]?.joinedAt ?? trip.createdAt, trip.timeZone, { day: "numeric", month: "short" })}
                </p>
              </div>
              {b && <BalanceChip minor={b.net} currency={ctx.currency} />}
            </li>
          );
        })}
      </ul>
      {next && (
        <p className="flex items-center gap-1.5 px-(--card-spacing) pt-1 text-xs text-muted-foreground">
          <Sparkles className="size-3.5 text-primary-text" /> Fair pick for the next bill: <b className="text-foreground">{ctx.memberById.get(next)?.name}</b> (owes the most right now)
        </p>
      )}
    </Card>
  );

  const latest = (
    <Card className="gap-2">
      <div className="flex items-center justify-between px-(--card-spacing)">
        <h2 className="font-heading text-base font-bold">Latest expenses</h2>
        <Button variant="ghost" size="sm" className="text-primary-text" onClick={() => go("expenses")}>
          All <ArrowRight />
        </Button>
      </div>
      {ctx.expenses.length === 0 ? (
        <div className="px-(--card-spacing)">
          <EmptyState icon={Receipt} title="No expenses yet" action={!ctx.closed && <Button onClick={onAdd}><Plus /> Add expense</Button>}>
            Add the first one, or pre-booked hotels and tickets as fixed costs.
          </EmptyState>
        </div>
      ) : (
        <ul className="divide-y px-(--card-spacing)">
          {ctx.expenses.slice(0, 4).map((e) => {
            const M = CATEGORY_META[e.category] ?? CATEGORY_META.other;
            return (
              <li key={e.id} className="flex items-center gap-3 py-2">
                <M.icon className="size-[18px] shrink-0" style={{ color: M.color }} aria-label={M.label} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{e.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {ctx.memberById.get(e.paidBy)?.name} paid · {formatDateTime(e.spentAt, trip.timeZone)}
                  </p>
                </div>
                <Money minor={e.amount} currency={e.currency} className="text-sm font-bold" />
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );

  const map = stops.some((s) => s.lat != null) && (
    <div className="h-64 overflow-hidden rounded-[10px] border-2 border-ink bg-card shadow-card">
      <RouteMap stops={stops} legs={legs} showLabels={false} />
    </div>
  );

  return (
    <div className="space-y-3.5">
      {presence}
      <div className="grid grid-cols-1 gap-3.5 *:min-w-0 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-5">
        <div className="space-y-3.5">
          {hero}
          {stats}
          <AiCard go={go} />
          <div className="lg:hidden">{nextLegCard}</div>
          {routeStrip}
          {members}
          <Checklist />
        </div>
        <div className="space-y-3.5">
          <div className="hidden lg:block">{nextLegCard}</div>
          <div className="hidden lg:block">{map}</div>
          {latest}
          <ActivityFeed />
        </div>
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, value, label, onClick }: { icon: typeof Receipt; value: number; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex flex-col items-start gap-1.5 rounded-[10px] border-2 border-ink bg-card p-3 text-left shadow-btn transition-transform duration-150 hover:-translate-y-px">
      <Icon className="size-[18px] text-muted-foreground" />
      <span className="text-2xl leading-none font-bold tabular">{value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </button>
  );
}

export function ModeChip({ mode }: { mode: keyof typeof MODE_META }) {
  const M = MODE_META[mode];
  return (
    <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[8px] border-[1.5px] px-2 text-xs font-semibold" style={{ color: M.color, borderColor: M.color, background: tint(M.color, 13) }}>
      <M.icon className="size-3.5" /> {M.label.split(" /")[0]}
    </span>
  );
}

export function ActivityFeed() {
  const ctx = useTripCtx();
  return (
    <Card className="gap-2">
      <h2 className="flex items-center gap-2 px-(--card-spacing) font-heading text-base font-bold">
        <History className="size-4" /> Activity
      </h2>
      {ctx.activity.length === 0 ? (
        <p className="px-(--card-spacing) text-sm text-muted-foreground">Changes by anyone in the group show up here live.</p>
      ) : (
        <ul className="max-h-80 space-y-2.5 overflow-auto px-(--card-spacing)">
          {ctx.activity.slice(0, 30).map((a) => {
            const m = ctx.members.find((x) => x.uid === a.actorUid);
            return (
              <li key={a.id} className="flex gap-2.5 text-sm">
                <Avatar name={a.actorName} color={m?.color ?? "var(--cat-other)"} size={22} />
                <p className="min-w-0 flex-1">
                  <span className="font-semibold">{a.actorName}</span> {a.summary}
                  <span className="ml-1.5 text-xs text-muted-foreground">{timeAgo(a.at)}</span>
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}


/** Where the AI features live, so they're easy to find. AI only runs when you click; it never does the maths. */
function AiCard({ go }: { go: (k: TabKey) => void }) {
  return (
    <Card className="gap-2 p-4" data-tour="ai">
      <p className="flex items-center gap-2 font-heading text-[15px] font-bold">
        <Sparkles className="size-4 text-primary-text" /> AI help
      </p>
      <p className="text-xs text-muted-foreground">Ideas for places and food at each stop, spending insights across your trips, and a chat to ask anything about them.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => go("route")}>
          <MapPin /> Ideas for a stop
        </Button>
        <Button size="sm" nativeButton={false} render={<Link href="/insights" />}>
          <Sparkles /> Insights & AI chat
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">Tip: on the Route tab, tap Edit on any stop to see AI suggestions for it.</p>
    </Card>
  );
}
