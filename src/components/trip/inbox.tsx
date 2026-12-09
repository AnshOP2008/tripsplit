"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import {
  Bell,
  BellRing,
  CheckCircle2,
  Hourglass,
  Inbox as InboxIcon,
  MessageCircle,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Money } from "@/components/bits";
import { paymentStatus } from "@/lib/payments";
import { formatMoney } from "@/lib/money";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useStoredString, writeStored } from "@/lib/use-stored";
import { useTripCtx, type TripCtx } from "./context";
import { AnswerPayment } from "./pay-dialog";
import type { Settlement } from "@/lib/domain";

export interface InboxItem {
  id: string;
  at: number;
  kind:
    | "pay-confirm"
    | "pay-waiting"
    | "pay-confirmed"
    | "pay-declined"
    | "pay-received"
    | "message"
    | "reminder";
  title: React.ReactNode;
  /** Same as the title, as plain text (for notifications). */
  plain?: string;
  note?: string | null | undefined;
  /** Needs something from me (confirm a payment). Always counted in the badge. */
  needsAction?: boolean;
  settlement?: Settlement;
  /** Where tapping it goes. */
  go?: { tab: string; extra?: string };
}

/**
 * Everything addressed to me in this trip, newest first. It's derived from the trip's live data
 * (payments, private messages, replies), so nothing extra is stored and it can never drift.
 */
export function inboxItems(ctx: TripCtx, extra: InboxItem[] = []): InboxItem[] {
  const me = ctx.me?.id;
  if (!me) return [];
  const name = (id: string) => ctx.memberById.get(id)?.name ?? "Someone";
  const out: InboxItem[] = [];
  const money = (v: number) => formatMoney(v, ctx.currency);
  for (const s of ctx.settlements) {
    const item = paymentItem(s, me, ctx, name);
    if (item) out.push(item);
  }
  // Reminders to me (newest per person), until I've paid since.
  const seenFrom = new Set<string>();
  for (const r of ctx.reminders ?? []) {
    if (r.from !== me || seenFrom.has(r.to)) continue;
    seenFrom.add(r.to);
    const paidSince = ctx.settlements.some(
      (s) => s.from === me && s.to === r.to && s.paidAt >= r.at && paymentStatus(s) !== "declined",
    );
    if (paidSince) continue;
    out.push({
      id: `rem-${r.id}`,
      at: r.at,
      kind: "reminder",
      title: (
        <>
          {name(r.to)} reminded you to pay{" "}
          <Money minor={r.amount} currency={ctx.currency} className="font-bold" />
        </>
      ),
      plain: `${name(r.to)} reminded you to pay ${money(r.amount)}`,
      go: { tab: "balances" },
    });
  }
  out.push(...extra);
  return out.sort((a, b) => b.at - a.at).slice(0, 60);
}

/** The inbox line for one payment I sent or received, by its status; null for payments between others. */
function paymentItem(
  s: Settlement,
  me: string,
  ctx: TripCtx,
  name: (id: string) => string,
): InboxItem | null {
  const st = paymentStatus(s);
  const amount = <Money minor={s.amount} currency={ctx.currency} className="font-bold" />;
  const a = formatMoney(s.amount, ctx.currency);
  if (s.to === me) {
    if (st === "pending") {
      return {
        id: `p-${s.id}`,
        at: s.paidAt,
        kind: "pay-confirm",
        needsAction: true,
        settlement: s,
        note: s.payerNote,
        title: (
          <>
            {name(s.from)} says they paid you {amount}. Did you get it?
          </>
        ),
        plain: `${name(s.from)} says they paid you ${a}. Did you get it?`,
        go: { tab: "balances" },
      };
    } else if (st === "confirmed") {
      return {
        id: `r-${s.id}`,
        at: s.confirmedAt ?? s.paidAt,
        kind: "pay-received",
        note: s.payerNote ?? s.note ?? s.receiverNote,
        title: (
          <>
            You received {amount} from {name(s.from)}
          </>
        ),
        plain: `You received ${a} from ${name(s.from)}`,
        go: { tab: "balances" },
      };
    }
  } else if (s.from === me) {
    if (st === "pending") {
      return {
        id: `w-${s.id}`,
        at: s.paidAt,
        kind: "pay-waiting",
        note: s.payerNote,
        title: (
          <>
            You sent {amount} to {name(s.to)} · waiting for them to confirm
          </>
        ),
        go: { tab: "balances" },
      };
    } else if (st === "confirmed") {
      return {
        id: `c-${s.id}`,
        at: s.confirmedAt ?? s.paidAt,
        kind: "pay-confirmed",
        note: s.receiverNote,
        title: (
          <>
            {name(s.to)} confirmed your {amount}. You sent this money.
          </>
        ),
        plain: `${name(s.to)} confirmed your ${a}`,
        go: { tab: "balances" },
      };
    }
    return {
      id: `d-${s.id}`,
      at: s.confirmedAt ?? s.paidAt,
      kind: "pay-declined",
      note: s.receiverNote,
      title: (
        <>
          {name(s.to)} says they didn&apos;t receive your {amount}
        </>
      ),
      plain: `${name(s.to)} says they didn’t receive your ${a}`,
      go: { tab: "balances" },
    };
  }
  return null;
}

const ICON: Record<InboxItem["kind"], { icon: typeof Bell; cls: string }> = {
  "pay-confirm": { icon: Hourglass, cls: "text-warning" },
  "pay-waiting": { icon: Hourglass, cls: "text-muted-foreground" },
  "pay-confirmed": { icon: CheckCircle2, cls: "text-positive" },
  "pay-received": { icon: CheckCircle2, cls: "text-positive" },
  "pay-declined": { icon: XCircle, cls: "text-negative" },
  message: { icon: MessageCircle, cls: "text-primary-text" },
  reminder: { icon: BellRing, cls: "text-warning" },
};

const seenKey = (tripId: string, memberId: string) => `tripsplit:inboxSeen:${tripId}:${memberId}`;

export function useInbox(extra: InboxItem[] = []) {
  const ctx = useTripCtx();
  const items = inboxItems(ctx, extra);
  const key = ctx.me ? seenKey(ctx.trip.id, ctx.me.id) : null;
  const seen = Number(useStoredString(key) ?? 0);
  const unread = items.filter((i) => i.needsAction || i.at > seen).length;
  const markSeen = () => {
    if (!key) return;
    writeStored(key, String(Date.now()));
  };
  return { items, unread, seen, markSeen };
}

const NOTIFY: InboxItem["kind"][] = [
  "pay-confirm",
  "pay-confirmed",
  "pay-declined",
  "reminder",
  "message",
];

/**
 * Tells you about new inbox items while TripSplit is open: a toast when you're looking at it, a
 * system notification when the tab is in the background (if you allowed notifications).
 * Only items newer than the last one we told you about; nothing on the first load.
 */
export function useInboxNotifications(items: InboxItem[], tripName: string, onOpen: () => void) {
  const ctx = useTripCtx();
  const key = ctx.me ? `tripsplit:notified:${ctx.trip.id}:${ctx.me.id}` : null;
  const last = useRef<number | null>(null);
  const openRef = useRef(onOpen);
  useEffect(() => {
    openRef.current = onOpen;
  });
  useEffect(() => {
    if (!key || ctx.status !== "ready") return;
    const since = (last.current ??= Number(localStorage.getItem(key) ?? 0) || Date.now());
    const fresh = items
      .flatMap((i) =>
        i.at > since && NOTIFY.includes(i.kind) && i.plain ? [{ ...i, plain: i.plain }] : [],
      )
      .sort((a, b) => a.at - b.at);
    if (!fresh.length) return;
    last.current = Math.max(...fresh.map((i) => i.at));
    localStorage.setItem(key, String(last.current));
    for (const i of fresh.slice(-3)) {
      if (document.visibilityState === "visible") {
        toast(i.plain, { icon: "🔔", action: { label: "Open", onClick: () => openRef.current() } });
      } else if ("Notification" in window && Notification.permission === "granted") {
        try {
          const n = new Notification(`TripSplit · ${tripName}`, {
            body: i.plain,
            tag: i.id,
            icon: "/icons/icon-192.png",
          });
          n.onclick = () => {
            window.focus();
            openRef.current();
          };
        } catch {
          /* some mobile browsers only allow notifications from a service worker */
        }
      }
    }
  }, [items, key, ctx.status, tripName]);
}

/** Notification permission, or "unsupported" where the browser has no Notification API. */
function notificationPermission(): NotificationPermission | "unsupported" {
  return "Notification" in window ? Notification.permission : "unsupported";
}
/** The permission only changes through our own request, which `NotifyToggle` records itself. */
const noSubscription = () => () => {};

function NotifyToggle() {
  // The browser's current answer, read without a render-time effect; `answered` holds a reply given here.
  const current = useSyncExternalStore(
    noSubscription,
    notificationPermission,
    () => "default" as const,
  );
  const [answered, setPerm] = useState<NotificationPermission | null>(null);
  const perm = answered ?? current;
  if (perm === "granted") {
    return (
      <p className="text-xs text-positive">
        🔔 Notifications are on: you&apos;ll get one when TripSplit is open in the background.
      </p>
    );
  }
  if (perm === "unsupported") return null;
  if (perm === "denied") {
    return (
      <p className="text-xs text-muted-foreground">
        Notifications are blocked for this site. Allow them in your browser&apos;s site settings to
        get reminders.
      </p>
    );
  }
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={() => Notification.requestPermission().then(setPerm)}
    >
      <BellRing /> Turn on notifications
    </Button>
  );
}

export function InboxButton({
  onOpen,
  unread,
  className,
}: {
  onOpen: () => void;
  unread: number;
  className?: string;
}) {
  return (
    <Button
      variant="outline"
      size="icon"
      onClick={onOpen}
      aria-label={unread ? `Inbox, ${unread} new` : "Inbox"}
      className={cn("relative", className)}
    >
      <Bell />
      {unread > 0 && (
        <span className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-card bg-accent px-1 text-[10px] font-bold text-accent-foreground tabular">
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </Button>
  );
}

export function InboxSheet({
  open,
  onOpenChange,
  go,
  inbox,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  go: (tab: string, extra?: string) => void;
  inbox: ReturnType<typeof useInbox>;
}) {
  const { items, seen } = inbox;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b-2 border-ink">
          <SheetTitle className="flex items-center gap-2 font-heading text-xl font-bold">
            <InboxIcon className="size-5" /> Inbox
          </SheetTitle>
          <SheetDescription>
            Payments you sent and received, reminders and messages for you.
          </SheetDescription>
          <NotifyToggle />
        </SheetHeader>
        <div className="flex-1 overflow-y-auto">
          {items.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Nothing yet. When someone pays you or messages you, it shows up here.
            </p>
          ) : (
            <ul className="divide-y">
              {items.map((i) => {
                const I = ICON[i.kind];
                const fresh = i.needsAction || i.at > seen;
                return (
                  <li key={i.id} className={cn("space-y-2 p-4", fresh && "bg-primary/10")}>
                    <button
                      className="flex w-full items-start gap-3 text-left"
                      onClick={() => {
                        if (i.go) go(i.go.tab, i.go.extra);
                        onOpenChange(false);
                      }}
                    >
                      <I.icon className={cn("mt-0.5 size-5 shrink-0", I.cls)} />
                      <span className="min-w-0 flex-1 text-sm">
                        <span className="block">{i.title}</span>
                        {i.note && (
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                            “{i.note}”
                          </span>
                        )}
                        <span className="mt-0.5 block text-[11px] text-muted-foreground">
                          {timeAgo(i.at)}
                        </span>
                      </span>
                      {fresh && (
                        <span
                          className="mt-1.5 size-2 shrink-0 rounded-full bg-accent"
                          aria-label="New"
                        />
                      )}
                    </button>
                    {i.kind === "pay-confirm" && i.settlement && (
                      <div className="pl-8">
                        <AnswerPayment s={i.settlement} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
