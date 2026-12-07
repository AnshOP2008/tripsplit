"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { AppWindow, CheckCircle2, Copy, MessageCircle, Phone, QrCode, Smartphone, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Avatar, Money } from "@/components/bits";
import { answerPayment, recordSettlement } from "@/lib/db/ops";
import type { Settlement } from "@/lib/domain";
import { formatMoney } from "@/lib/money";
import { confirmsImmediately, upiLink, whatsappLink } from "@/lib/payments";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";

export interface PayTarget {
  from: string;
  to: string;
  amount: number;
  /** Set when this pays back a bill posted in the chat. */
  billMessageId?: string | null;
  /** What it's for, prefilled into the note (e.g. the bill title). */
  label?: string;
}

const METHODS: { v: NonNullable<Settlement["method"]>; label: string }[] = [
  { v: "upi", label: "UPI" },
  { v: "cash", label: "Cash" },
  { v: "bank", label: "Bank" },
  { v: "other", label: "Other" },
];

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error("Couldn't copy. Select and copy it by hand.");
  }
}

/**
 * "Pay Riya ₹1,700": the payee's payment details (UPI ID, phone if public), buttons that open a UPI
 * app with the amount filled in or just open the app, a QR code for paying from another phone, and
 * then "I paid" with a note. The payment counts only after the receiver confirms it.
 *
 * When the person opening it is the receiver, it records "X paid me" (confirmed straight away).
 */
export function PayDialog({ target: openTarget, onOpenChange }: { target: PayTarget | null; onOpenChange: (open: boolean) => void }) {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
  const [note, setNote] = useState("");
  const [method, setMethod] = useState<NonNullable<Settlement["method"]>>("upi");
  const [showQr, setShowQr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastKey, setLastKey] = useState("");
  // Keep showing the last payment while the dialog animates closed.
  const [kept, setKept] = useState<PayTarget | null>(null);
  if (openTarget && openTarget !== kept) setKept(openTarget);
  const target = openTarget ?? kept;

  const key = target ? `${target.from}>${target.to}>${target.amount}` : "";
  if (key !== lastKey) {
    // Reset the form whenever a different payment is opened.
    setLastKey(key);
    setNote(target?.label ? `For ${target.label}` : "");
    setMethod("upi");
    setShowQr(false);
  }

  const from = target ? ctx.memberById.get(target.from) : undefined;
  const to = target ? ctx.memberById.get(target.to) : undefined;
  const meId = ctx.me?.id ?? null;
  const iAmPayer = !!target && meId === target.from;
  const iAmReceiver = !!target && meId === target.to;
  const canRecord = iAmPayer || iAmReceiver || ctx.isAdmin;
  const inr = trip.baseCurrency === "INR";
  const amountText = target ? formatMoney(target.amount, ctx.currency) : "";
  const upiWithAmount = target && to?.upiId && inr ? upiLink({ upiId: to.upiId, name: to.name, amountMinor: target.amount, note: `TripSplit: ${trip.name}` }) : null;
  const upiOpen = to?.upiId ? upiLink({ upiId: to.upiId, name: to.name }) : null;

  async function submit() {
    if (!target || !from || !to) return;
    setBusy(true);
    try {
      const immediate = confirmsImmediately({ actorMemberId: meId, isAdmin: ctx.isAdmin, from: target.from, to: target.to, receiverHasAccount: !!to.uid });
      const now = Date.now();
      await recordSettlement(
        trip.id,
        ctx.actor,
        {
          from: target.from,
          to: target.to,
          amount: target.amount,
          paidAt: now,
          method,
          status: immediate ? "confirmed" : "pending",
          payerNote: iAmReceiver ? null : note.trim() || null,
          receiverNote: iAmReceiver ? note.trim() || null : null,
          confirmedAt: immediate ? now : null,
          confirmedBy: immediate ? ctx.actor.uid : null,
          billMessageId: target.billMessageId ?? null,
        },
        { from: from.name, to: to.name, amount: amountText },
      );
      toast.success(immediate ? `Recorded: ${from.name} paid ${to.name} ${amountText}` : `Sent to ${to.name} to confirm. It counts once they tap “Received”.`);
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!openTarget} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{iAmReceiver ? `Record that ${from?.name} paid you` : `Pay ${to?.name ?? ""}`}</DialogTitle>
          <DialogDescription>
            {iAmReceiver ? "Counts straight away, because you're the one receiving it." : iAmPayer ? `${to?.name} confirms when the money arrives. Until then it shows as waiting.` : canRecord ? "You're an admin, so this is recorded straight away." : `Only ${from?.name}, ${to?.name} or an admin can record this payment.`}
          </DialogDescription>
        </DialogHeader>

        {target && from && to && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-[10px] border-2 border-ink bg-muted/40 p-3">
              <Avatar name={to.name} color={to.color} size={44} />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">
                  {from.name} → {to.name}
                </p>
                <Money minor={target.amount} currency={ctx.currency} className="font-heading text-2xl font-bold" />
              </div>
            </div>

            {!iAmReceiver && (
              <section className="space-y-2" aria-label={`${to.name}'s payment details`}>
                <p className="eyebrow">Pay to {to.name}</p>
                {to.upiId ? (
                  <DetailRow icon={Smartphone} label="UPI ID" value={to.upiId} onCopy={() => copy(to.upiId!, "UPI ID")} />
                ) : (
                  <p className="text-xs text-muted-foreground">{to.name} hasn&apos;t added a UPI ID yet.</p>
                )}
                {to.phone && (
                  <DetailRow
                    icon={Phone}
                    label="Phone"
                    value={to.phone}
                    onCopy={() => copy(to.phone!, "Phone number")}
                    extra={
                      <>
                        <Button size="icon-sm" variant="ghost" nativeButton={false} render={<a href={`tel:${to.phone}`} />} aria-label={`Call ${to.name}`}>
                          <Phone />
                        </Button>
                        <Button size="icon-sm" variant="ghost" nativeButton={false} render={<a href={whatsappLink(to.phone, `Hi ${to.name}, paying you ${amountText} for ${trip.name}.`)} target="_blank" rel="noreferrer" />} aria-label={`WhatsApp ${to.name}`}>
                          <MessageCircle />
                        </Button>
                      </>
                    }
                  />
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {upiWithAmount && (
                    <Button variant="accent" nativeButton={false} render={<a href={upiWithAmount} />}>
                      <Smartphone /> Pay {amountText} in UPI app
                    </Button>
                  )}
                  {upiOpen && (
                    <Button variant="outline" nativeButton={false} render={<a href={upiOpen} />}>
                      <AppWindow /> Open payments app
                    </Button>
                  )}
                  {upiWithAmount && (
                    <Button variant="ghost" onClick={() => setShowQr((v) => !v)} aria-expanded={showQr}>
                      <QrCode /> {showQr ? "Hide QR" : "QR code"}
                    </Button>
                  )}
                </div>
                {upiWithAmount && <p className="text-[11px] text-muted-foreground">On a phone, the UPI buttons open GPay, PhonePe, Paytm or your bank app. On a computer, scan the QR code with your phone.</p>}
                {showQr && upiWithAmount && (
                  <div className="mx-auto w-fit rounded-[10px] border-2 border-ink bg-white p-3">
                    <QRCodeSVG value={upiWithAmount} size={180} />
                  </div>
                )}
              </section>
            )}

            {canRecord && (
              <section className="space-y-2 border-t-2 border-dashed pt-3" aria-label="Record the payment">
                <p className="eyebrow">{iAmPayer ? "After paying" : "Record it"}</p>
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="How was it paid">
                  {METHODS.map((m) => (
                    <button
                      key={m.v}
                      role="radio"
                      aria-checked={method === m.v}
                      onClick={() => setMethod(m.v)}
                      className={cn("h-8 rounded-full border-2 px-3 text-xs font-semibold", method === m.v ? "border-ink bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground")}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <label htmlFor="paynote" className="block text-sm font-semibold">
                  {iAmReceiver ? "Your note (why you got it)" : "Note (what it's for)"} <span className="font-normal text-muted-foreground">· optional</span>
                </label>
                <Input id="paynote" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder={iAmReceiver ? "e.g. Hotel share, received in cash" : "e.g. My share of the hotel and dinner"} />
                <Button className="w-full" disabled={busy} onClick={submit}>
                  <CheckCircle2 /> {iAmPayer ? `I paid ${amountText}` : iAmReceiver ? `${from.name} paid me ${amountText}` : `Record ${from.name} paid ${amountText}`}
                </Button>
              </section>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DetailRow({ icon: Icon, label, value, onCopy, extra }: { icon: typeof Phone; label: string; value: string; onCopy: () => void; extra?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 rounded-[8px] border-2 border-border bg-card px-2.5 py-1.5">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="text-[11px] text-muted-foreground">{label}</p>
        <p className="truncate text-sm font-semibold tabular">{value}</p>
      </div>
      {extra}
      <Button size="icon-sm" variant="ghost" onClick={onCopy} aria-label={`Copy ${label}`}>
        <Copy />
      </Button>
    </div>
  );
}

/** Confirm / decline a pending payment, with the receiver's own note. */
export function AnswerPayment({ s, compact }: { s: Settlement; compact?: boolean }) {
  const ctx = useTripCtx();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const from = ctx.memberById.get(s.from)?.name ?? "?";
  const amount = formatMoney(s.amount, ctx.currency);
  const go = async (accept: boolean) => {
    setBusy(true);
    try {
      await answerPayment(ctx.trip!.id, ctx.actor, s, accept, note, { from, amount });
      toast.success(accept ? `Confirmed. ${from}'s ${amount} now counts.` : `Marked as not received. ${from} has been told.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={cn("space-y-2", !compact && "rounded-[8px] border-2 border-warning bg-warning/10 p-2.5")}>
      <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="Your note (optional), e.g. Got it, thanks!" aria-label="Your note about this payment" className="h-9" />
      <div className="flex gap-2">
        <Button size="sm" disabled={busy} onClick={() => go(true)}>
          <CheckCircle2 /> Received
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => go(false)}>
          <XCircle /> Didn&apos;t get it
        </Button>
      </div>
    </div>
  );
}
