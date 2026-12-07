"use client";

import { useEffect, useState } from "react";
import { Bell, CheckCircle2, Hourglass, Inbox as InboxIcon, MessageCircle, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Money } from "@/components/bits";
import { paymentStatus } from "@/lib/payments";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useTripCtx, type TripCtx } from "./context";
import { AnswerPayment } from "./pay-dialog";
import type { Settlement } from "@/lib/domain";

export interface InboxItem {
  id: string;
  at: number;
  kind: "pay-confirm" | "pay-waiting" | "pay-confirmed" | "pay-declined" | "pay-received" | "message";
  title: React.ReactNode;
  note?: string | null;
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
  for (const s of ctx.settlements) {
    const st = paymentStatus(s);
    const amount = <Money minor={s.amount} currency={ctx.currency} className="font-bold" />;
    if (s.to === me) {
      if (st === "pending")
        out.push({ id: `p-${s.id}`, at: s.paidAt, kind: "pay-confirm", needsAction: true, settlement: s, note: s.payerNote, title: <>{name(s.from)} says they paid you {amount}. Did you get it?</>, go: { tab: "balances" } });
      else if (st === "confirmed")
        out.push({ id: `r-${s.id}`, at: s.confirmedAt ?? s.paidAt, kind: "pay-received", note: s.payerNote ?? s.note ?? s.receiverNote, title: <>You received {amount} from {name(s.from)}</>, go: { tab: "balances" } });
    } else if (s.from === me) {
      if (st === "pending") out.push({ id: `w-${s.id}`, at: s.paidAt, kind: "pay-waiting", note: s.payerNote, title: <>You sent {amount} to {name(s.to)} · waiting for them to confirm</>, go: { tab: "balances" } });
      else if (st === "confirmed")
        out.push({ id: `c-${s.id}`, at: s.confirmedAt ?? s.paidAt, kind: "pay-confirmed", note: s.receiverNote, title: <>{name(s.to)} confirmed your {amount}. You sent this money.</>, go: { tab: "balances" } });
      else out.push({ id: `d-${s.id}`, at: s.confirmedAt ?? s.paidAt, kind: "pay-declined", note: s.receiverNote, title: <>{name(s.to)} says they didn&apos;t receive your {amount}</>, go: { tab: "balances" } });
    }
  }
  out.push(...extra);
  return out.sort((a, b) => b.at - a.at).slice(0, 60);
}

const ICON: Record<InboxItem["kind"], { icon: typeof Bell; cls: string }> = {
  "pay-confirm": { icon: Hourglass, cls: "text-warning" },
  "pay-waiting": { icon: Hourglass, cls: "text-muted-foreground" },
  "pay-confirmed": { icon: CheckCircle2, cls: "text-positive" },
  "pay-received": { icon: CheckCircle2, cls: "text-positive" },
  "pay-declined": { icon: XCircle, cls: "text-negative" },
  message: { icon: MessageCircle, cls: "text-primary-text" },
};

const seenKey = (tripId: string, memberId: string) => `tripsplit:inboxSeen:${tripId}:${memberId}`;

export function useInbox(extra: InboxItem[] = []) {
  const ctx = useTripCtx();
  const items = inboxItems(ctx, extra);
  const key = ctx.me ? seenKey(ctx.trip!.id, ctx.me.id) : null;
  const [seen, setSeen] = useState(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only available after mount
    if (key) setSeen(Number(localStorage.getItem(key) ?? 0));
  }, [key]);
  const unread = items.filter((i) => i.needsAction || i.at > seen).length;
  const markSeen = () => {
    if (!key) return;
    const t = Date.now();
    localStorage.setItem(key, String(t));
    setSeen(t);
  };
  return { items, unread, seen, markSeen };
}

export function InboxButton({ onOpen, unread, className }: { onOpen: () => void; unread: number; className?: string }) {
  return (
    <Button variant="outline" size="icon" onClick={onOpen} aria-label={unread ? `Inbox, ${unread} new` : "Inbox"} className={cn("relative", className)}>
      <Bell />
      {unread > 0 && <span className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-card bg-accent px-1 text-[10px] font-bold text-accent-foreground tabular">{unread > 9 ? "9+" : unread}</span>}
    </Button>
  );
}

export function InboxSheet({ open, onOpenChange, go, inbox }: { open: boolean; onOpenChange: (o: boolean) => void; go: (tab: string, extra?: string) => void; inbox: ReturnType<typeof useInbox> }) {
  const { items, seen } = inbox;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b-2 border-ink">
          <SheetTitle className="flex items-center gap-2 font-heading text-xl font-bold">
            <InboxIcon className="size-5" /> Inbox
          </SheetTitle>
          <SheetDescription>Payments you sent and received, and messages for you.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto">
          {items.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">Nothing yet. When someone pays you or messages you, it shows up here.</p>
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
                        {i.note && <span className="mt-0.5 block truncate text-xs text-muted-foreground">“{i.note}”</span>}
                        <span className="mt-0.5 block text-[11px] text-muted-foreground">{timeAgo(i.at)}</span>
                      </span>
                      {fresh && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" aria-label="New" />}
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
