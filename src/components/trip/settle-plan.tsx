"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  Hourglass,
  QrCode,
  Smartphone,
  Trash2,
  Wallet,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AnswerPayment, PayDialog, type PayTarget } from "./pay-dialog";
import { paymentStatus, pendingBetween, upiLink, whatsappLink } from "@/lib/payments";
import { Avatar, Money } from "@/components/bits";
import { formatMoney, type Transfer } from "@/lib/money";
import { deleteSettlement, sendReminder } from "@/lib/db/ops";
import { formatDateTime, timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";

export function SettlePlan({ transfers, compact }: { transfers: Transfer[]; compact?: boolean }) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const [pay, setPay] = useState<PayTarget | null>(null);
  const name = (id: string) => ctx.memberById.get(id)?.name ?? "?";
  const meId = ctx.me?.id;

  const remindLink = (t: Transfer) => {
    const from = ctx.memberById.get(t.from);
    const to = ctx.memberById.get(t.to);
    const amount = formatMoney(t.amount, ctx.currency);
    const url =
      typeof window === "undefined" ? "" : `${window.location.origin}/trip/${trip.id}?tab=balances`;
    const text = `Hi ${from?.name ?? ""}! Quick reminder from TripSplit: you owe ${to?.name ?? "me"} ${amount} for “${trip.name}”.${to?.upiId ? ` UPI: ${to.upiId}.` : ""} Pay and tap “I paid” here: ${url}`;
    return whatsappLink(from?.phone ?? null, text);
  };

  // In-app reminder (shows in their inbox and as a notification); WhatsApp as an extra option.
  async function remind(t: Transfer) {
    const payer = ctx.memberById.get(t.from);
    const wa = remindLink(t);
    if (!payer?.uid) {
      window.open(wa, "_blank", "noopener,noreferrer");
      return;
    }
    const recent = ctx.reminders.find(
      (r) => r.from === t.from && r.to === t.to && Date.now() - r.at < 6 * 3_600_000,
    );
    if (recent) {
      toast(`You already reminded ${payer.name} ${timeAgo(recent.at)}.`, {
        action: {
          label: "WhatsApp",
          onClick: () => window.open(wa, "_blank", "noopener,noreferrer"),
        },
      });
      return;
    }
    try {
      await sendReminder(trip.id, ctx.actor, { from: t.from, to: t.to, amount: t.amount });
      toast.success(`Reminder sent. ${payer.name} will see it in their inbox.`, {
        action: {
          label: "Also WhatsApp",
          onClick: () => window.open(wa, "_blank", "noopener,noreferrer"),
        },
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <section className="space-y-2.5" aria-label="Settle up" data-tour="settle-plan">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-heading text-base font-bold">
          <Wallet className="size-4 text-primary-text" />{" "}
          {compact ? "Settle up" : "Suggested settlement"}
        </h2>
        {transfers.length > 0 && (
          <Badge variant="positive">
            {transfers.length} payment{transfers.length === 1 ? "" : "s"} · minimum
          </Badge>
        )}
      </div>
      {!compact && (
        <p className="text-xs text-muted-foreground">
          The fewest possible payments to make everyone even. Circular debts cancel out. A payment
          counts once the receiver confirms it.
        </p>
      )}
      {transfers.length === 0 ? (
        <p className="flex items-center gap-2 rounded-[10px] border-2 border-positive bg-positive/10 p-3 text-sm font-semibold text-positive">
          <CheckCircle2 className="size-4" /> Everyone is settled up.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {transfers.map((t, i) => {
            const from = ctx.memberById.get(t.from);
            const to = ctx.memberById.get(t.to);
            const upi =
              to?.upiId && trip.baseCurrency === "INR"
                ? upiLink({
                    upiId: to.upiId,
                    name: to.name,
                    amountMinor: t.amount,
                    note: `TripSplit: ${trip.name}`,
                  })
                : null;
            const pending = pendingBetween(ctx.settlements, t.from, t.to);
            const iPay = meId === t.from;
            const iGet = meId === t.to;
            return (
              <li
                key={`${t.from}-${t.to}`}
                className="rounded-[10px] border-2 border-ink bg-card p-3 shadow-btn"
              >
                <div className="flex flex-wrap items-center gap-3">
                  {!compact && upi && i === 0 && (
                    <button
                      onClick={() => setPay({ from: t.from, to: t.to, amount: t.amount })}
                      className="shrink-0 rounded-[6px] border-[1.5px] border-ink bg-white p-1"
                      aria-label={`Show how to pay ${name(t.to)}`}
                    >
                      <QRCodeSVG value={upi} size={52} />
                    </button>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-sm font-semibold">
                      {from && <Avatar name={from.name} color={from.color} size={24} />}
                      <span className="truncate">{name(t.from)}</span>
                      <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                      {to && <Avatar name={to.name} color={to.color} size={24} />}
                      <span className="truncate">{name(t.to)}</span>
                    </div>
                    <Money
                      minor={t.amount}
                      currency={ctx.currency}
                      className="mt-1 block text-xl font-bold"
                    />
                  </div>
                  {pending && (
                    <div className="w-full space-y-2 rounded-[8px] border-[1.5px] border-warning bg-warning/10 p-2 text-xs">
                      <p className="flex items-center gap-1.5 font-semibold">
                        <Hourglass className="size-3.5 text-warning" /> {name(t.from)} says they
                        paid <Money minor={pending.amount} currency={ctx.currency} /> · waiting for{" "}
                        {iGet ? "you" : name(t.to)} to confirm
                      </p>
                      {pending.payerNote && (
                        <p className="text-muted-foreground">“{pending.payerNote}”</p>
                      )}
                      {!compact && iGet && <AnswerPayment s={pending} compact />}
                    </div>
                  )}
                  {!compact && (
                    <div className="flex w-full flex-wrap items-center gap-2 border-t pt-2.5">
                      {iPay && !pending && (
                        <Button
                          size="sm"
                          variant="accent"
                          onClick={() => setPay({ from: t.from, to: t.to, amount: t.amount })}
                        >
                          <Smartphone /> Pay {name(t.to)}
                        </Button>
                      )}
                      {iGet && !pending && (
                        <Button size="sm" variant="ghost" onClick={() => remind(t)}>
                          <BellRing /> Remind
                        </Button>
                      )}
                      {!iPay && !iGet && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setPay({ from: t.from, to: t.to, amount: t.amount })}
                        >
                          <QrCode /> How to pay
                        </Button>
                      )}
                      {iGet && !pending && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="ml-auto"
                          onClick={() => setPay({ from: t.from, to: t.to, amount: t.amount })}
                        >
                          <CheckCircle2 /> Mark as received
                        </Button>
                      )}
                      {!iPay && !iGet && ctx.isAdmin && !pending && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="ml-auto"
                          onClick={() => setPay({ from: t.from, to: t.to, amount: t.amount })}
                        >
                          <CheckCircle2 /> Record payment
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!compact &&
        transfers.some((t) => !ctx.memberById.get(t.to)?.upiId) &&
        trip.baseCurrency === "INR" && (
          <p className="text-[11px] text-muted-foreground">
            Add a UPI ID in People &amp; settings → Your profile to get one-tap “Pay” buttons and QR
            codes.
          </p>
        )}
      <PayDialog target={pay} onOpenChange={(o) => !o && setPay(null)} />
    </section>
  );
}

/** Every payment with its status and both people's notes. The receiver confirms pending ones here. */
export function PaymentsCard() {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const meId = ctx.me?.id;
  if (ctx.settlements.length === 0) return null;
  return (
    <Card className="gap-2">
      <h2 className="px-(--card-spacing) font-heading text-base font-bold">Payments</h2>
      <ul className="divide-y px-(--card-spacing)">
        {ctx.settlements.map((s) => {
          const st = paymentStatus(s);
          const from = ctx.memberById.get(s.from)?.name ?? "?";
          const to = ctx.memberById.get(s.to)?.name ?? "?";
          const payerNote = s.payerNote ?? s.note;
          return (
            <li key={s.id} className="space-y-1.5 py-2.5 text-sm">
              <div className="flex items-center gap-2">
                {st === "confirmed" ? (
                  <CheckCircle2 className="size-4 shrink-0 text-positive" aria-label="Confirmed" />
                ) : st === "pending" ? (
                  <Hourglass
                    className="size-4 shrink-0 text-warning"
                    aria-label="Waiting for confirmation"
                  />
                ) : (
                  <XCircle className="size-4 shrink-0 text-negative" aria-label="Not received" />
                )}
                <span className="min-w-0 flex-1">
                  {from} paid {to}
                  <span className="ml-1 text-xs text-muted-foreground">
                    {formatDateTime(s.paidAt, trip.timeZone)}
                    {s.method && ` · ${s.method.toUpperCase()}`}
                    {st === "pending" && " · waiting for confirmation"}
                    {st === "declined" && ` · ${to} didn’t receive it`}
                  </span>
                </span>
                <Money
                  minor={s.amount}
                  currency={ctx.currency}
                  className={cn(
                    "font-bold",
                    st !== "confirmed" && "text-muted-foreground line-through decoration-1",
                  )}
                />
                {(s.createdBy === ctx.actor.uid || ctx.isAdmin) && (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Remove payment"
                    onClick={() =>
                      deleteSettlement(trip.id, ctx.actor, s.id).catch((e) =>
                        toast.error(String(e?.message ?? e)),
                      )
                    }
                  >
                    <Trash2 />
                  </Button>
                )}
              </div>
              {(payerNote || s.receiverNote) && (
                <div className="ml-6 space-y-0.5 text-xs">
                  {payerNote && (
                    <p>
                      <span className="font-semibold">{from}:</span>{" "}
                      <span className="text-muted-foreground">“{payerNote}”</span>
                    </p>
                  )}
                  {s.receiverNote && (
                    <p>
                      <span className="font-semibold">{to}:</span>{" "}
                      <span className="text-muted-foreground">“{s.receiverNote}”</span>
                    </p>
                  )}
                </div>
              )}
              {st === "pending" && meId === s.to && (
                <div className="ml-6">
                  <AnswerPayment s={s} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
