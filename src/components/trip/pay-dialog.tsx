"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Avatar, Money } from "@/components/bits";
import { answerPayment, recordSettlement } from "@/lib/db/ops";
import type { Settlement } from "@/lib/domain";
import { formatMoney } from "@/lib/money";
import { confirmsImmediately, upiLink } from "@/lib/payments";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";
import { MethodPicker, PayeeDetails, type PayMethod } from "./pay-details";

export interface PayTarget {
  from: string;
  to: string;
  amount: number;
  /** Set when this pays back a bill posted in the chat. */
  billMessageId?: string | null;
  /** What it's for, prefilled into the note (e.g. the bill title). */
  label?: string;
}

/** Longest note a payer or receiver can add. */
const NOTE_MAX = 120;

/** Identifies one payment, so the form resets when a different one is opened. */
const paymentKey = (payment: PayTarget | null) =>
  payment ? `${payment.from}>${payment.to}>${payment.amount}` : "";

/**
 * "Pay Riya ₹1,700": the payee's payment details (UPI ID, phone if public), buttons that open a UPI
 * app with the amount filled in or just open the app, a QR code for paying from another phone, and
 * then "I paid" with a note. The payment counts only after the receiver confirms it.
 *
 * When the person opening it is the receiver, it records "X paid me" (confirmed straight away).
 */
export function PayDialog({
  target: openTarget,
  onOpenChange,
}: {
  target: PayTarget | null;
  onOpenChange: (open: boolean) => void;
}) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const [note, setNote] = useState("");
  const [method, setMethod] = useState<PayMethod>("upi");
  const [busy, setBusy] = useState(false);
  const [lastKey, setLastKey] = useState("");
  // Keep showing the last payment while the dialog animates closed.
  const [kept, setKept] = useState<PayTarget | null>(null);
  if (openTarget && openTarget !== kept) setKept(openTarget);
  const target = openTarget ?? kept;

  const key = paymentKey(target);
  if (key !== lastKey) {
    // Reset the form whenever a different payment is opened (PayeeDetails resets via its `key`).
    setLastKey(key);
    setNote(defaultNote(target));
    setMethod("upi");
  }

  const from = target ? ctx.memberById.get(target.from) : undefined;
  const to = target ? ctx.memberById.get(target.to) : undefined;
  const { iAmPayer, iAmReceiver, canRecord } = viewerRole(target, ctx.me?.id ?? null, ctx.isAdmin);
  const amountText = target ? formatMoney(target.amount, ctx.currency) : "";
  const { upiWithAmount, upiOpen } = payeeUpiLinks(
    target,
    to,
    trip.baseCurrency === "INR",
    trip.name,
  );
  const copy = payCopy(
    payRole(iAmPayer, iAmReceiver, canRecord),
    from?.name ?? "",
    to?.name ?? "",
    amountText,
  );

  async function submit() {
    if (!target || !from || !to) return;
    setBusy(true);
    try {
      const immediate = await recordPayment({
        ctx,
        target,
        payer: from.name,
        payee: to,
        method,
        note,
        amountText,
        iAmReceiver,
      });
      toast.success(
        immediate
          ? `Recorded: ${from.name} paid ${to.name} ${amountText}`
          : `Sent to ${to.name} to confirm. It counts once they tap “Received”.`,
      );
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!openTarget} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>

        {target && from && to && (
          <div className="space-y-4">
            <PaymentSummary target={target} fromName={from.name} to={to} />

            {!iAmReceiver && (
              <PayeeDetails
                key={key}
                to={to}
                amountText={amountText}
                tripName={trip.name}
                upiWithAmount={upiWithAmount}
                upiOpen={upiOpen}
              />
            )}

            {canRecord && (
              <RecordPaymentSection
                copy={copy}
                method={method}
                onMethodChange={setMethod}
                note={note}
                onNoteChange={setNote}
                busy={busy}
                onSubmit={submit}
              />
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The note prefilled for a payment, e.g. "For Dinner" when it pays back a bill. */
const defaultNote = (target: PayTarget | null) => (target?.label ? `For ${target.label}` : "");

/** Whether the viewer is the payer or the receiver of this payment, and whether they may record it. */
function viewerRole(target: PayTarget | null, meId: string | null, isAdmin: boolean) {
  const iAmPayer = !!target && meId === target.from;
  const iAmReceiver = !!target && meId === target.to;
  return { iAmPayer, iAmReceiver, canRecord: iAmPayer || iAmReceiver || isAdmin };
}

/** Saves the payment; resolves to true when it counts straight away, false when the receiver must confirm. */
async function recordPayment({
  ctx,
  target,
  payer,
  payee,
  method,
  note,
  amountText,
  iAmReceiver,
}: {
  ctx: ReturnType<typeof useTripCtx>;
  target: PayTarget;
  payer: string;
  payee: { name: string; uid?: string | null };
  method: PayMethod;
  note: string;
  amountText: string;
  iAmReceiver: boolean;
}): Promise<boolean> {
  const immediate = confirmsImmediately({
    actorMemberId: ctx.me?.id ?? null,
    isAdmin: ctx.isAdmin,
    from: target.from,
    to: target.to,
    receiverHasAccount: !!payee.uid,
  });
  const now = Date.now();
  const trimmedNote = note.trim() || null;
  await recordSettlement(
    ctx.trip.id,
    ctx.actor,
    {
      from: target.from,
      to: target.to,
      amount: target.amount,
      paidAt: now,
      method,
      status: immediate ? "confirmed" : "pending",
      payerNote: iAmReceiver ? null : trimmedNote,
      receiverNote: iAmReceiver ? trimmedNote : null,
      confirmedAt: immediate ? now : null,
      confirmedBy: immediate ? ctx.actor.uid : null,
      billMessageId: target.billMessageId ?? null,
    },
    { from: payer, to: payee.name, amount: amountText },
  );
  return immediate;
}

/** Who is paying whom, and how much. */
function PaymentSummary({
  target,
  fromName,
  to,
}: {
  target: PayTarget;
  fromName: string;
  to: { name: string; color: string };
}) {
  const ctx = useTripCtx();
  return (
    <div className="flex items-center gap-3 rounded-[10px] border-2 border-ink bg-muted/40 p-3">
      <Avatar name={to.name} color={to.color} size={44} />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">
          {fromName} → {to.name}
        </p>
        <Money
          minor={target.amount}
          currency={ctx.currency}
          className="font-heading text-2xl font-bold"
        />
      </div>
    </div>
  );
}

/** UPI deep links for the payee: one with the amount filled in (INR trips only) and one that just opens the app. */
function payeeUpiLinks(
  target: PayTarget | null,
  payee: { upiId?: string | null; name: string } | undefined,
  isRupeeTrip: boolean,
  tripName: string,
) {
  const upiId = payee?.upiId;
  if (!payee || !upiId) return { upiWithAmount: null, upiOpen: null };
  const upiOpen = upiLink({ upiId, name: payee.name });
  const upiWithAmount =
    target && isRupeeTrip
      ? upiLink({
          upiId,
          name: payee.name,
          amountMinor: target.amount,
          note: `TripSplit: ${tripName}`,
        })
      : null;
  return { upiWithAmount, upiOpen };
}

/** The "record the payment" part of the dialog: method, note and the confirm button. */
function RecordPaymentSection({
  copy,
  method,
  onMethodChange,
  note,
  onNoteChange,
  busy,
  onSubmit,
}: {
  copy: ReturnType<typeof payCopy>;
  method: PayMethod;
  onMethodChange: (method: PayMethod) => void;
  note: string;
  onNoteChange: (note: string) => void;
  busy: boolean;
  onSubmit: () => void;
}) {
  return (
    <section className="space-y-2 border-t-2 border-dashed pt-3" aria-label="Record the payment">
      <p className="eyebrow">{copy.eyebrow}</p>
      <MethodPicker value={method} onChange={onMethodChange} />
      <label htmlFor="paynote" className="block text-sm font-semibold">
        {copy.noteLabel} <span className="font-normal text-muted-foreground">· optional</span>
      </label>
      <Input
        id="paynote"
        value={note}
        onChange={(e) => onNoteChange(e.target.value)}
        maxLength={NOTE_MAX}
        placeholder={copy.placeholder}
      />
      <Button className="w-full" disabled={busy} onClick={onSubmit}>
        <CheckCircle2 /> {copy.button}
      </Button>
    </section>
  );
}

type PayRole = "payer" | "receiver" | "admin" | "viewer";

function payRole(iAmPayer: boolean, iAmReceiver: boolean, canRecord: boolean): PayRole {
  if (iAmReceiver) return "receiver";
  if (iAmPayer) return "payer";
  return canRecord ? "admin" : "viewer";
}

/** The dialog's wording for who is looking at it: the payer, the receiver, an admin recording it, or someone who can't. */
export function payCopy(role: PayRole, from: string, to: string, amountText: string) {
  const receiver = role === "receiver";
  const descriptions: Record<PayRole, string> = {
    receiver: "Counts straight away, because you're the one receiving it.",
    payer: `${to} confirms when the money arrives. Until then it shows as waiting.`,
    admin: "You're an admin, so this is recorded straight away.",
    viewer: `Only ${from}, ${to} or an admin can record this payment.`,
  };
  const buttons: Record<PayRole, string> = {
    payer: `I paid ${amountText}`,
    receiver: `${from} paid me ${amountText}`,
    admin: `Record ${from} paid ${amountText}`,
    viewer: `Record ${from} paid ${amountText}`,
  };
  return {
    title: receiver ? `Record that ${from} paid you` : `Pay ${to}`,
    description: descriptions[role],
    eyebrow: role === "payer" ? "After paying" : "Record it",
    noteLabel: receiver ? "Your note (why you got it)" : "Note (what it's for)",
    placeholder: receiver
      ? "e.g. Hotel share, received in cash"
      : "e.g. My share of the hotel and dinner",
    button: buttons[role],
  };
}

/** Confirm / decline a pending payment, with the receiver's own note. */
export function AnswerPayment({ s: settlement, compact }: { s: Settlement; compact?: boolean }) {
  const ctx = useTripCtx();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const from = ctx.memberById.get(settlement.from)?.name ?? "?";
  const amount = formatMoney(settlement.amount, ctx.currency);
  const answer = async (accept: boolean) => {
    setBusy(true);
    try {
      await answerPayment(ctx.trip.id, ctx.actor, settlement, accept, note, { from, amount });
      toast.success(
        accept
          ? `Confirmed. ${from}'s ${amount} now counts.`
          : `Marked as not received. ${from} has been told.`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className={cn(
        "space-y-2",
        !compact && "rounded-[8px] border-2 border-warning bg-warning/10 p-2.5",
      )}
    >
      <Input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={NOTE_MAX}
        placeholder="Your note (optional), e.g. Got it, thanks!"
        aria-label="Your note about this payment"
        className="h-9"
      />
      <div className="flex gap-2">
        <Button size="sm" disabled={busy} onClick={() => answer(true)}>
          <CheckCircle2 /> Received
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => answer(false)}>
          <XCircle /> Didn&apos;t get it
        </Button>
      </div>
    </div>
  );
}
