"use client";

import { Crown, History, type Receipt, Sparkles, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, BalanceChip } from "@/components/bits";
import { MODE_META, tint } from "@/lib/labels";
import { whoPaysNext } from "@/lib/money";
import type { Member, Trip } from "@/lib/domain";
import { formatDateTime, timeAgo, tripDayNumber } from "@/lib/time";
import { useTripCtx } from "./context";
import { PromptChips, TRAVEL_PROMPTS } from "@/components/travel-insights";
import { AiIcon } from "@/components/ai-icon";

/** How many recent activity entries the feed lists. */
const ACTIVITY_LIMIT = 30;

/** Trip day (1-based) on which a member first joined. */
function joinedDay(m: Member, trip: Trip) {
  const first = m.periods[0]?.joinedAt;
  return first ? Math.max(1, tripDayNumber(first, trip.startDate, trip.timeZone)) : 1;
}

/** Members list with balances, role / late-joiner / left badges, and the fair pick for the next bill. */
export function MembersCard({
  others,
  now,
  onInvite,
}: {
  others: Member[];
  now: number;
  onInvite: () => void;
}) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const next = whoPaysNext(ctx.balances);
  return (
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
              <Avatar
                name={m.name}
                color={m.color}
                size={36}
                online={others.some((o) => o.id === m.id)}
              />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                  {m.name}
                  {m.id === ctx.me?.id && (
                    <span className="text-xs font-normal text-muted-foreground">(you)</span>
                  )}
                  {m.role === "admin" && (
                    <Badge variant="secondary" className="h-5 text-[10px]">
                      <Crown /> Admin
                    </Badge>
                  )}
                  {d > 1 && (
                    <Badge variant="warning" className="h-5 text-[10px]">
                      Late joiner
                    </Badge>
                  )}
                  {left && left <= now && (
                    <Badge variant="outline" className="h-5 text-[10px]">
                      Left
                    </Badge>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  Joined Day {d} ·{" "}
                  {formatDateTime(m.periods[0]?.joinedAt ?? trip.createdAt, trip.timeZone, {
                    day: "numeric",
                    month: "short",
                  })}
                </p>
              </div>
              {b && <BalanceChip minor={b.net} currency={ctx.currency} />}
            </li>
          );
        })}
      </ul>
      {next && (
        <p className="flex items-center gap-1.5 px-(--card-spacing) pt-1 text-xs text-muted-foreground">
          <Sparkles className="size-3.5 text-primary-text" /> Fair pick for the next bill:{" "}
          <b className="text-foreground">{ctx.memberById.get(next)?.name}</b> (owes the most right
          now)
        </p>
      )}
    </Card>
  );
}

/** Big-number tile that jumps to a section. */
export function StatCard({
  icon: Icon,
  value,
  label,
  onClick,
}: {
  icon: typeof Receipt;
  value: number;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex flex-col items-start gap-1.5 rounded-[10px] border-2 border-ink bg-card p-3 text-left shadow-btn transition-transform duration-150 hover:-translate-y-px"
    >
      <Icon className="size-[18px] text-muted-foreground" />
      <span className="text-2xl leading-none font-bold tabular">{value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </button>
  );
}

/** Coloured chip for a travel mode (car, train, flight…). */
export function ModeChip({ mode }: { mode: keyof typeof MODE_META }) {
  const M = MODE_META[mode];
  return (
    <span
      className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[8px] border-[1.5px] px-2 text-xs font-semibold"
      style={{ color: M.color, borderColor: M.color, background: tint(M.color, 13) }}
    >
      <M.icon className="size-3.5" /> {M.label.split(" /")[0]}
    </span>
  );
}

/** Live feed of recent changes made by anyone in the group. */
export function ActivityFeed() {
  const ctx = useTripCtx();
  return (
    <Card className="gap-2">
      <h2 className="flex items-center gap-2 px-(--card-spacing) font-heading text-base font-bold">
        <History className="size-4" /> Activity
      </h2>
      {ctx.activity.length === 0 ? (
        <p className="px-(--card-spacing) text-sm text-muted-foreground">
          Changes by anyone in the group show up here live.
        </p>
      ) : (
        <ul className="max-h-80 space-y-2.5 overflow-auto px-(--card-spacing)">
          {ctx.activity.slice(0, ACTIVITY_LIMIT).map((a) => {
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

/** AI help as ready-made questions: each opens the AI chat (or My travels) with it. AI only runs when you send. */
export function AiCard({ askAi }: { askAi: (prompt: string) => void }) {
  return (
    <Card className="gap-2.5 p-4" data-tour="ai">
      <p className="flex items-center gap-2 font-heading text-[15px] font-bold">
        <AiIcon className="size-5" /> AI help
      </p>
      <PromptChips prompts={OVERVIEW_PROMPTS} onPick={askAi} />
    </Card>
  );
}

const OVERVIEW_PROMPTS = [
  "Give me ideas for each stop on our route",
  "Places we can visit at each stop, with Google Maps links",
  "What should we do at our next stop?",
  ...TRAVEL_PROMPTS.slice(0, 1),
  "What did we spend most on, and are we on budget?",
];
