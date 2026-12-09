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
import type { Settlement } from "@/lib/domain";
import { formatMoney, type Transfer } from "@/lib/money";
import { deleteSettlement, sendReminder } from "@/lib/db/ops";
import { formatDateTime, timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";

export function SettlePlan({
  transfers,
  compact,
}: {
  transfers: Transfer[];
  compact?: boolean | undefined;
}) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const [payTarget, setPayTarget] = useState<PayTarget | null>(null);

  const remindLink = (transfer: Transfer) => {
    const from = ctx.memberById.get(transfer.from);
    const to = ctx.memberById.get(transfer.to);
    const amount = formatMoney(transfer.amount, ctx.currency);
    const url =
      typeof window === "undefined" ? "" : `${window.location.origin}/trip/${trip.id}?tab=balances`;
    const text = `Hi ${from?.name ?? ""}! Quick reminder from TripSplit: you owe ${to?.name ?? "me"} ${amount} for “${trip.name}”.${to?.upiId ? ` UPI: ${to.upiId}.` : ""} Pay and tap “I paid” here: ${url}`;
    return whatsappLink(from?.phone ?? null, text);
  };

  // In-app reminder (shows in their inbox and as a notification); WhatsApp as an extra option.
  async function remind(transfer: Transfer) {
    const payer = ctx.memberById.get(transfer.from);
    const whatsapp = remindLink(transfer);
    const openWhatsapp = () => window.open(whatsapp, "_blank", "noopener,noreferrer");
    if (!payer?.uid) {
      openWhatsapp();
      return;
    }
    const recent = ctx.reminders.find(
      (reminder) =>
        reminder.from === transfer.from &&
        reminder.to === transfer.to &&
        Date.now() - reminder.at < 6 * 3_600_000,
    );
    if (recent) {
      toast(`You already reminded ${payer.name} ${timeAgo(recent.at)}.`, {
        action: { label: "WhatsApp", onClick: openWhatsapp },
      });
      return;
    }
    try {
      await sendReminder(trip.id, ctx.actor, {
        from: transfer.from,
        to: transfer.to,
        amount: transfer.amount,
      });
      toast.success(`Reminder sent. ${payer.name} will see it in their inbox.`, {
        action: { label: "Also WhatsApp", onClick: openWhatsapp },
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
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
          {transfers.map((transfer, index) => (
            <TransferRow
              key={`${transfer.from}-${transfer.to}`}
              transfer={transfer}
              isFirst={index === 0}
              compact={compact}
              onPay={() =>
                setPayTarget({ from: transfer.from, to: transfer.to, amount: transfer.amount })
              }
              onRemind={() => remind(transfer)}
            />
          ))}
        </ul>
      )}
      {!compact &&
        transfers.some((transfer) => !ctx.memberById.get(transfer.to)?.upiId) &&
        trip.baseCurrency === "INR" && (
          <p className="text-[11px] text-muted-foreground">
            Add a UPI ID in People &amp; settings → Your profile to get one-tap “Pay” buttons and QR
            codes.
          </p>
        )}
      <PayDialog target={payTarget} onOpenChange={(open) => !open && setPayTarget(null)} />
    </section>
  );
}

/** One suggested payment: who pays whom, any pending claim, and the actions for the current viewer. */
function TransferRow({
  transfer,
  isFirst,
  compact,
  onPay,
  onRemind,
}: {
  transfer: Transfer;
  isFirst: boolean;
  compact?: boolean | undefined;
  onPay: () => void;
  onRemind: () => void;
}) {
  const ctx = useTripCtx();
  const from = ctx.memberById.get(transfer.from);
  const to = ctx.memberById.get(transfer.to);
  const fromName = from?.name ?? "?";
  const toName = to?.name ?? "?";
  const upi =
    to?.upiId && ctx.trip.baseCurrency === "INR"
      ? upiLink({
          upiId: to.upiId,
          name: to.name,
          amountMinor: transfer.amount,
          note: `TripSplit: ${ctx.trip.name}`,
        })
      : null;
  const pending = pendingBetween(ctx.settlements, transfer.from, transfer.to);
  const iPay = ctx.me?.id === transfer.from;
  const iGet = ctx.me?.id === transfer.to;
  return (
    <li className="rounded-[10px] border-2 border-ink bg-card p-3 shadow-btn">
      <div className="flex flex-wrap items-center gap-3">
        {!compact && upi && isFirst && (
          <button
            onClick={onPay}
            className="shrink-0 rounded-[6px] border-[1.5px] border-ink bg-white p-1"
            aria-label={`Show how to pay ${toName}`}
          >
            <QRCodeSVG value={upi} size={52} />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            {from && <Avatar name={from.name} color={from.color} size={24} />}
            <span className="truncate">{fromName}</span>
            <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
            {to && <Avatar name={to.name} color={to.color} size={24} />}
            <span className="truncate">{toName}</span>
          </div>
          <Money
            minor={transfer.amount}
            currency={ctx.currency}
            className="mt-1 block text-xl font-bold"
          />
        </div>
        {pending && (
          <PendingNotice
            pending={pending}
            fromName={fromName}
            toName={toName}
            iGet={iGet}
            compact={compact}
          />
        )}
        {!compact && (
          <TransferActions
            toName={toName}
            iPay={iPay}
            iGet={iGet}
            hasPending={!!pending}
            onPay={onPay}
            onRemind={onRemind}
          />
        )}
      </div>
    </li>
  );
}

/** "X says they paid" box on a transfer, with the receiver's confirm buttons. */
function PendingNotice({
  pending,
  fromName,
  toName,
  iGet,
  compact,
}: {
  pending: Settlement;
  fromName: string;
  toName: string;
  iGet: boolean;
  compact?: boolean | undefined;
}) {
  const ctx = useTripCtx();
  return (
    <div className="w-full space-y-2 rounded-[8px] border-[1.5px] border-warning bg-warning/10 p-2 text-xs">
      <p className="flex items-center gap-1.5 font-semibold">
        <Hourglass className="size-3.5 text-warning" /> {fromName} says they paid{" "}
        <Money minor={pending.amount} currency={ctx.currency} /> · waiting for{" "}
        {iGet ? "you" : toName} to confirm
      </p>
      {pending.payerNote && <p className="text-muted-foreground">“{pending.payerNote}”</p>}
      {!compact && iGet && <AnswerPayment s={pending} compact />}
    </div>
  );
}

/** Buttons under a transfer: pay, remind, how to pay, mark received or record (depends on the viewer). */
function TransferActions({
  toName,
  iPay,
  iGet,
  hasPending,
  onPay,
  onRemind,
}: {
  toName: string;
  iPay: boolean;
  iGet: boolean;
  hasPending: boolean;
  onPay: () => void;
  onRemind: () => void;
}) {
  const ctx = useTripCtx();
  return (
    <div className="flex w-full flex-wrap items-center gap-2 border-t pt-2.5">
      {iPay && !hasPending && (
        <Button size="sm" variant="accent" onClick={onPay}>
          <Smartphone /> Pay {toName}
        </Button>
      )}
      {iGet && !hasPending && (
        <Button size="sm" variant="ghost" onClick={onRemind}>
          <BellRing /> Remind
        </Button>
      )}
      {!iPay && !iGet && (
        <Button size="sm" variant="ghost" onClick={onPay}>
          <QrCode /> How to pay
        </Button>
      )}
      {iGet && !hasPending && (
        <Button size="sm" variant="outline" className="ml-auto" onClick={onPay}>
          <CheckCircle2 /> Mark as received
        </Button>
      )}
      {!iPay && !iGet && ctx.isAdmin && !hasPending && (
        <Button size="sm" variant="outline" className="ml-auto" onClick={onPay}>
          <CheckCircle2 /> Record payment
        </Button>
      )}
    </div>
  );
}

/** Every payment with its status and both people's notes. The receiver confirms pending ones here. */
function PaymentStatusIcon({ status }: { status: ReturnType<typeof paymentStatus> }) {
  if (status === "confirmed") {
    return <CheckCircle2 className="size-4 shrink-0 text-positive" aria-label="Confirmed" />;
  }
  if (status === "pending") {
    return (
      <Hourglass className="size-4 shrink-0 text-warning" aria-label="Waiting for confirmation" />
    );
  }
  return <XCircle className="size-4 shrink-0 text-negative" aria-label="Not received" />;
}

export function PaymentsCard() {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const meId = ctx.me?.id;
  if (ctx.settlements.length === 0) return null;
  return (
    <Card className="gap-2">
      <h2 className="px-(--card-spacing) font-heading text-base font-bold">Payments</h2>
      <ul className="divide-y px-(--card-spacing)">
        {ctx.settlements.map((settlement) => {
          const status = paymentStatus(settlement);
          const from = ctx.memberById.get(settlement.from)?.name ?? "?";
          const to = ctx.memberById.get(settlement.to)?.name ?? "?";
          const payerNote = settlement.payerNote ?? settlement.note;
          return (
            <li key={settlement.id} className="space-y-1.5 py-2.5 text-sm">
              <div className="flex items-center gap-2">
                <PaymentStatusIcon status={status} />
                <span className="min-w-0 flex-1">
                  {from} paid {to}
                  <span className="ml-1 text-xs text-muted-foreground">
                    {formatDateTime(settlement.paidAt, trip.timeZone)}
                    {settlement.method && ` · ${settlement.method.toUpperCase()}`}
                    {status === "pending" && " · waiting for confirmation"}
                    {status === "declined" && ` · ${to} didn’t receive it`}
                  </span>
                </span>
                <Money
                  minor={settlement.amount}
                  currency={ctx.currency}
                  className={cn(
                    "font-bold",
                    status !== "confirmed" && "text-muted-foreground line-through decoration-1",
                  )}
                />
                {(settlement.createdBy === ctx.actor.uid || ctx.isAdmin) && (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Remove payment"
                    onClick={() =>
                      deleteSettlement(trip.id, ctx.actor, settlement.id).catch((error) =>
                        toast.error(String(error?.message ?? error)),
                      )
                    }
                  >
                    <Trash2 />
                  </Button>
                )}
              </div>
              {(payerNote || settlement.receiverNote) && (
                <div className="ml-6 space-y-0.5 text-xs">
                  {payerNote && (
                    <p>
                      <span className="font-semibold">{from}:</span>{" "}
                      <span className="text-muted-foreground">“{payerNote}”</span>
                    </p>
                  )}
                  {settlement.receiverNote && (
                    <p>
                      <span className="font-semibold">{to}:</span>{" "}
                      <span className="text-muted-foreground">“{settlement.receiverNote}”</span>
                    </p>
                  )}
                </div>
              )}
              {status === "pending" && meId === settlement.to && (
                <div className="ml-6">
                  <AnswerPayment s={settlement} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
