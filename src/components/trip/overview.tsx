"use client";

import dynamic from "next/dynamic";
import { ArrowRight, ChevronRight, Clock, MapPin, Plus, Radio, Receipt, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, EmptyState, Money } from "@/components/bits";
import { CATEGORY_META, MODE_META } from "@/lib/labels";
import { baseAmount } from "@/lib/money";
import type { Member } from "@/lib/domain";
import { formatDateTime } from "@/lib/time";
import { formatDistance, formatDuration } from "@/lib/geo";
import { useTripCtx } from "./context";
import { Checklist } from "./checklist";
import { useNow } from "@/lib/use-now";
import { presenceText, type TabKey } from "./shell-nav";
import { ActivityFeed, AiCard, MembersCard, ModeChip, StatCard } from "./overview-parts";

const DAY_MS = 86_400_000;
/** How often the overview re-checks "now" (next leg, left badges). */
const NOW_TICK_MS = 60_000;
/** Latest expenses shown on the overview. */
const LATEST_EXPENSES_LIMIT = 4;

const RouteMap = dynamic(() => import("./route-map"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none" />,
});

/** "Tomorrow 07:00", "Today 18:30", "Sat 14 Dec 09:00" in the trip's time zone. */
function whenLabel(time: number, now: number, timeZone: string) {
  const day = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(ms));
  const hm = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(time));
  if (day(time) === day(now)) return `Today ${hm}`;
  if (day(time) === day(now + DAY_MS)) return `Tomorrow ${hm}`;
  return formatDateTime(time, timeZone, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/** The next leg: from the first stop we haven't left yet. With no departure times at all, the first leg. */
export function upcomingLeg<
  S extends { id: string; departAt?: number | null },
  L extends { fromId: string; toId: string },
>(stops: S[], legs: L[], now: number) {
  let fromIndex = stops.findIndex(
    (stop, index) => index < stops.length - 1 && (stop.departAt ?? 0) > now,
  );
  if (fromIndex < 0 && stops.length > 1 && !stops.some((stop) => stop.departAt)) fromIndex = 0;
  if (fromIndex < 0) return null;
  const a = stops[fromIndex];
  const b = stops[fromIndex + 1];
  if (!a || !b) return null;
  return { a, b, leg: legs.find((leg) => leg.fromId === a.id && leg.toId === b.id) };
}

/** "You (Asha) are owed" when I'm a member; the group's total spend otherwise. */
function heroTitle(net: number | undefined, myName: string): string {
  return net === undefined ? "Group spend so far" : `You (${myName}) ${balanceTone(net)}`;
}

function balanceTone(net: number): string {
  if (net > 0) return "are owed";
  if (net < 0) return "owe";
  return "are all square";
}

/** Who else has the trip open right now. */
function Presence({ others }: { others: Member[] }) {
  return (
    <div
      className="flex items-center gap-2.5 rounded-[10px] border-2 border-ink bg-card/85 px-3 py-2 text-[13px]"
      role="status"
    >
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
  );
}

/** Balance hero: what I am owed or owe, trip total and the budget bar. */
function BalanceHero({ go }: { go: (tab: TabKey) => void }) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const total = ctx.expenses.reduce((sum, expense) => sum + baseAmount(expense), 0);
  const mine = ctx.me ? ctx.balances.get(ctx.me.id) : undefined;
  const heroLabel = heroTitle(mine?.net, ctx.me?.name ?? "you");
  return (
    <section
      className="rounded-[10px] border-2 border-ink bg-primary p-4 text-primary-foreground shadow-card md:p-5"
      aria-label="Your balance"
    >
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
          Trip total{" "}
          <b className="tabular">
            <Money minor={total} currency={ctx.currency} />
          </b>
          {trip.budget ? (
            <span className="opacity-75">
              {" "}
              of <Money minor={trip.budget} currency={ctx.currency} /> budget
            </span>
          ) : null}
        </span>
        <button
          onClick={() => go("balances")}
          className="inline-flex h-10 items-center gap-0.5 rounded-[8px] px-1 font-semibold hover:underline"
        >
          Settle up <ChevronRight className="size-4" />
        </button>
      </div>
      {trip.budget ? (
        <div
          className="mt-2 h-2 overflow-hidden rounded-full border-[1.5px] border-[#0B0B0B] bg-[#FFFFFF]/60"
          role="progressbar"
          aria-valuenow={Math.round((total / trip.budget) * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Budget used"
        >
          <div
            className={total > trip.budget ? "h-full bg-[#DC2626]" : "h-full bg-[#0B0B0B]"}
            style={{ width: `${Math.min(100, (total / trip.budget) * 100)}%` }}
          />
        </div>
      ) : null}
    </section>
  );
}

function NextLegCard({ now }: { now: number }) {
  const ctx = useTripCtx();
  const nextLeg = upcomingLeg(ctx.stops, ctx.legs, now);
  const timeZone = ctx.trip.timeZone;
  if (!nextLeg) return null;
  return (
    <Card className="gap-2">
      <div className="flex items-center justify-between gap-2 px-(--card-spacing)">
        <p className="eyebrow">Next leg</p>
        {nextLeg.a.departAt ? (
          <Badge variant="secondary" className="tabular">
            <Clock /> {whenLabel(nextLeg.a.departAt, now, timeZone)}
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
          {nextLeg.a.departAt && nextLeg.leg.durationS
            ? ` · arrives ${whenLabel(nextLeg.a.departAt + nextLeg.leg.durationS * 1000, now, timeZone).replace(/^(Today|Tomorrow) /, "")}`
            : ""}
        </p>
      ) : null}
    </Card>
  );
}

function RouteStrip({ go }: { go: (tab: TabKey) => void }) {
  const { stops, legs } = useTripCtx();
  return (
    <Card className="gap-3">
      <div className="flex items-center justify-between px-(--card-spacing)">
        <h2 className="font-heading text-base font-bold">Route</h2>
        <Button variant="ghost" size="sm" className="text-primary-text" onClick={() => go("route")}>
          Plan route <ArrowRight />
        </Button>
      </div>
      <ol
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the list scrolls sideways, so keyboard users must be able to focus it (axe: scrollable-region-focusable)
        tabIndex={0}
        aria-label="Route stops and travel modes"
        className="flex items-center gap-1.5 overflow-x-auto px-(--card-spacing) pb-1 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {stops.map((stop, i) => {
          const leg =
            i < stops.length - 1
              ? legs.find((leg) => leg.fromId === stop.id && leg.toId === stops[i + 1]?.id)
              : null;
          const meta = leg ? MODE_META[leg.mode] : null;
          return (
            <li key={stop.id} className="flex shrink-0 items-center gap-1.5">
              <span className="rounded-full border-[1.5px] border-ink bg-card px-2.5 py-1 font-semibold">
                {stop.name}
              </span>
              {meta && (
                <span
                  className="flex items-center"
                  title={meta.label}
                  style={{ color: meta.color }}
                >
                  <span
                    className="w-3 border-t-2 border-dashed"
                    style={{ borderColor: meta.color }}
                  />
                  <meta.icon className="size-4" aria-label={meta.label} />
                  <span
                    className="w-3 border-t-2 border-dashed"
                    style={{ borderColor: meta.color }}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function LatestExpenses({ go, onAdd }: { go: (tab: TabKey) => void; onAdd: () => void }) {
  const ctx = useTripCtx();
  return (
    <Card className="gap-2">
      <div className="flex items-center justify-between px-(--card-spacing)">
        <h2 className="font-heading text-base font-bold">Latest expenses</h2>
        <Button
          variant="ghost"
          size="sm"
          className="text-primary-text"
          onClick={() => go("expenses")}
        >
          All <ArrowRight />
        </Button>
      </div>
      {ctx.expenses.length === 0 ? (
        <div className="px-(--card-spacing)">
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
            Add the first one, or pre-booked hotels and tickets as fixed costs.
          </EmptyState>
        </div>
      ) : (
        <ul className="divide-y px-(--card-spacing)">
          {ctx.expenses.slice(0, LATEST_EXPENSES_LIMIT).map((expense) => {
            const meta = CATEGORY_META[expense.category] ?? CATEGORY_META.other;
            return (
              <li key={expense.id} className="flex items-center gap-3 py-2">
                <meta.icon
                  className="size-[18px] shrink-0"
                  style={{ color: meta.color }}
                  aria-label={meta.label}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{expense.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {ctx.memberById.get(expense.paidBy)?.name} paid ·{" "}
                    {formatDateTime(expense.spentAt, ctx.trip.timeZone)}
                  </p>
                </div>
                <Money
                  minor={expense.amount}
                  currency={expense.currency}
                  className="text-sm font-bold"
                />
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** Trip home: balance hero, stats, next leg, route strip, members, latest expenses and activity. */
export function Overview({
  onAdd,
  go,
  onInvite,
  others,
  askAi,
}: {
  onAdd: () => void;
  go: (tab: TabKey) => void;
  onInvite: () => void;
  others: Member[];
  askAi: (prompt: string) => void;
}) {
  const ctx = useTripCtx();
  const now = useNow(NOW_TICK_MS);
  const { stops, legs } = ctx;
  const nextLegCard = <NextLegCard now={now} />;
  const presence = others.length > 0 && <Presence others={others} />;

  const stats = (
    <div className="grid grid-cols-3 gap-3">
      <StatCard
        icon={Receipt}
        value={ctx.expenses.length}
        label="Expenses"
        onClick={() => go("expenses")}
      />
      <StatCard icon={MapPin} value={stops.length} label="Stops" onClick={() => go("route")} />
      <StatCard
        icon={Users}
        value={ctx.members.length}
        label="Members"
        onClick={() => go("people")}
      />
    </div>
  );

  const members = <MembersCard others={others} now={now} onInvite={onInvite} />;

  const map = stops.some((stop) => stop.lat != null) && (
    <div className="h-64 overflow-hidden rounded-[10px] border-2 border-ink bg-card shadow-card">
      <RouteMap stops={stops} legs={legs} showLabels={false} timeZone={ctx.trip.timeZone} />
    </div>
  );

  return (
    <div className="space-y-3.5">
      {presence}
      <div className="grid grid-cols-1 gap-3.5 *:min-w-0 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-5">
        <div className="space-y-3.5">
          <BalanceHero go={go} />
          {stats}
          <AiCard askAi={askAi} />
          <div className="lg:hidden">{nextLegCard}</div>
          <RouteStrip go={go} />
          {members}
          <Checklist />
        </div>
        <div className="space-y-3.5">
          <div className="hidden lg:block">{nextLegCard}</div>
          <div className="hidden lg:block">{map}</div>
          <LatestExpenses go={go} onAdd={onAdd} />
          <ActivityFeed />
        </div>
      </div>
    </div>
  );
}
