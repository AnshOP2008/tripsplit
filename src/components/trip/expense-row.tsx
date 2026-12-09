"use client";

import { Lock, MessageCircle, Pin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Avatar, Money } from "@/components/bits";
import type { Expense } from "@/lib/domain";
import { CATEGORY_META, tint } from "@/lib/labels";
import { baseAmount, computeBaseShares, isActiveAt } from "@/lib/money";
import { tripDayNumber } from "@/lib/time";
import { useTripCtx } from "./context";

/** How many sharer avatars a row shows before it stops adding more. */
const MAX_SHARER_AVATARS = 5;

/** The current member's share of an expense, or 0 when it cannot be computed. */
function useMyShare(e: Expense) {
  const ctx = useTripCtx();
  if (!ctx.me) return 0;
  const input = ctx.inputs.find((x) => x.id === e.id);
  if (!input) return 0;
  try {
    return computeBaseShares(input, ctx.infos).get(ctx.me.id) ?? 0;
  } catch {
    return 0;
  }
}

/** One expense in the list: payer, sharers, comment count, my share, and anyone the late-joiner rule left out. */
export function ExpenseRow({ e, onOpen }: { e: Expense; onOpen: () => void }) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const M = CATEGORY_META[e.category] ?? CATEGORY_META.other;
  const payer = ctx.memberById.get(e.paidBy);
  const myShare = useMyShare(e);
  const stop = e.stopId ? ctx.stops.find((s) => s.id === e.stopId) : null;
  const hasExplicit = e.participants.some((p) => p.explicit);
  const ids = new Set(e.participants.map((p) => p.memberId));
  const sharers = e.participants
    .map((p) => ctx.memberById.get(p.memberId))
    .filter((m): m is NonNullable<typeof m> => !!m);
  // §4.3 late-joiner rule, made visible: who was left out because they weren't on the trip yet (or had left).
  const excluded = ctx.infos.filter((m) => !ids.has(m.id) && !isActiveAt(m, e.spentAt));
  const comments = ctx.messages.filter((m) => m.section === `exp:${e.id}` && !m.deleted).length;
  return (
    <li className="rounded-[10px] border-2 border-ink bg-card shadow-btn">
      <button
        onClick={onOpen}
        disabled={ctx.closed}
        className="flex w-full items-center gap-3 rounded-[8px] p-3 text-left hover:bg-muted/40 disabled:cursor-default"
      >
        <span
          className="grid size-10 shrink-0 place-items-center rounded-[8px]"
          style={{ background: tint(M.color, 14), color: M.color }}
        >
          <M.icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
            {e.title}
            {hasExplicit && (
              <Lock
                className="size-3 text-warning"
                aria-label="Includes someone added by an admin"
              />
            )}
            {comments > 0 && (
              <span
                className="flex items-center gap-0.5 text-[11px] font-normal text-muted-foreground"
                aria-label={`${comments} comment${comments === 1 ? "" : "s"}`}
              >
                <MessageCircle className="size-3" /> {comments}
              </span>
            )}
          </p>
          <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
            {payer && <Avatar name={payer.name} color={payer.color} size={14} />}
            {payer?.name ?? "?"} paid{stop && ` · ${stop.name}`}
            {e.currency !== ctx.currency && (
              <>
                {" "}
                · ≈ <Money minor={baseAmount(e)} currency={ctx.currency} />
              </>
            )}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Money minor={e.amount} currency={e.currency} className="text-[15px] font-bold" />
          {e.isFixed ? (
            <Badge variant="outline" className="h-5 text-[10px]">
              <Pin /> Fixed cost
            </Badge>
          ) : (
            <span
              className="flex -space-x-1.5"
              aria-label={`Split between ${sharers.map((m) => m.name).join(", ")}`}
            >
              {sharers.slice(0, MAX_SHARER_AVATARS).map((m) => (
                <Avatar key={m.id} name={m.name} color={m.color} size={18} ring />
              ))}
            </span>
          )}
          {ctx.me && myShare > 0 && (
            <span className="text-[11px] text-muted-foreground">
              you <Money minor={myShare} currency={ctx.currency} />
            </span>
          )}
        </div>
      </button>
      {excluded.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-1.5 border-t px-3 py-1.5 text-xs text-muted-foreground">
          <span className="size-1.5 rounded-full bg-warning" aria-hidden />
          {excluded.map((m) => {
            const first = m.periods[0]?.joinedAt ?? 0;
            const why =
              first > e.spentAt
                ? `joined Day ${tripDayNumber(first, trip.startDate, trip.timeZone)}`
                : "wasn't on the trip then";
            return (
              <span key={m.id}>
                {ctx.memberById.get(m.id)?.name} excluded automatically — {why}.
              </span>
            );
          })}
          {ctx.isAdmin && !ctx.closed && (
            <button onClick={onOpen} className="font-semibold text-primary-text hover:underline">
              Include anyway
            </button>
          )}
        </p>
      )}
    </li>
  );
}
