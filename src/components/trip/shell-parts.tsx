"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronDown, LayoutGrid, Plus, Sparkles } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar } from "@/components/bits";
import type { Member, Trip } from "@/lib/domain";
import { distinctTrips, recentTrips } from "@/lib/session";
import { type useTripCtx } from "./context";
import { type InboxItem } from "./inbox";
import { conversations, messagesIn, snippet } from "./chat";

export function AvatarStack({
  members,
  isOnline,
  max = 5,
  size = 32,
}: {
  members: Member[];
  isOnline: (m: Member) => boolean;
  max?: number;
  size?: number;
}) {
  const shown = members.slice(0, max);
  return (
    <div
      className="flex shrink-0 -space-x-2"
      aria-label={`${members.length} members, ${members.filter(isOnline).length} online`}
      role="img"
    >
      {shown.map((m) => (
        <span key={m.id} title={`${m.name}${isOnline(m) ? " · online now" : ""}`}>
          <Avatar name={m.name} color={m.color} size={size} ring online={isOnline(m)} />
        </span>
      ))}
      {members.length > max && (
        <span
          className="grid place-items-center rounded-full bg-muted text-[11px] font-semibold ring-2 ring-card"
          style={{ width: size, height: size }}
        >
          +{members.length - max}
        </span>
      )}
    </div>
  );
}

export function TripSwitcher({ trip }: { trip: Trip }) {
  const router = useRouter();
  const [list] = useState(() =>
    typeof window === "undefined"
      ? []
      : distinctTrips(recentTrips().filter((t) => t.id !== trip.id)).slice(0, 6),
  );
  const fmt = (d: string) =>
    new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button className="flex w-full items-center gap-2 rounded-[10px] border-2 border-ink bg-card p-2.5 text-left shadow-btn">
            <span className="text-xl" aria-hidden>
              {trip.coverEmoji ?? "🧳"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">{trip.name}</span>
              <span className="block truncate text-[11px] text-muted-foreground">
                {fmt(trip.startDate)} – {fmt(trip.endDate)} · {trip.baseCurrency}
              </span>
            </span>
            <ChevronDown className="size-4 text-muted-foreground" />
          </button>
        }
      />
      <DropdownMenuContent align="start" className="w-56">
        {list.map((t) => (
          <DropdownMenuItem key={t.id} onClick={() => router.push(`/trip/${t.id}`)}>
            <span aria-hidden>{t.emoji ?? "🧳"}</span> <span className="truncate">{t.name}</span>
          </DropdownMenuItem>
        ))}
        {list.length > 0 && <DropdownMenuSeparator />}
        <DropdownMenuItem onClick={() => router.push("/new")}>
          <Plus /> Plan a new trip
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push(`/trip/${trip.id}?tab=travels`)}>
          <Sparkles /> My spending insights
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push("/")}>
          <LayoutGrid /> All trips
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Private messages to me and replies to my messages, for the inbox. */
export function messageInboxItems(ctx: ReturnType<typeof useTripCtx>): InboxItem[] {
  const me = ctx.me?.id;
  if (!me) return [];
  const out: InboxItem[] = [];
  const { sections, dms } = conversations(ctx);
  for (const c of dms) {
    for (const m of messagesIn(ctx, c)
      .filter((x) => x.authorId !== me && !x.deleted)
      .slice(-5)) {
      out.push({
        id: `m-${m.id}`,
        at: m.at,
        kind: "message",
        title: (
          <>
            <b>{m.authorName}</b> sent you a private message
          </>
        ),
        plain: `${m.authorName}: ${snippet(m)}`,
        note: snippet(m),
        go: { tab: "chat", extra: `&c=${encodeURIComponent(c.key)}` },
      });
    }
  }
  const byId = new Map(ctx.messages.map((m) => [m.id, m]));
  for (const c of sections) {
    for (const m of messagesIn(ctx, c)) {
      if (m.authorId !== me && m.replyTo && byId.get(m.replyTo.id)?.authorId === me && !m.deleted) {
        out.push({
          id: `m-${m.id}`,
          at: m.at,
          kind: "message",
          title: (
            <>
              <b>{m.authorName}</b> replied to you in #{c.label}
            </>
          ),
          plain: `${m.authorName} replied to you in #${c.label}: ${snippet(m)}`,
          note: snippet(m),
          go: { tab: "chat", extra: `&c=${encodeURIComponent(c.key)}` },
        });
      }
    }
  }
  return out;
}
