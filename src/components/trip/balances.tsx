"use client";

import { useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { ArrowRight, BellRing, CheckCircle2, CircleHelp, HandCoins, Hourglass, Lock, QrCode, Scale, Smartphone, Trash2, Wallet, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CATEGORY_META } from "@/lib/labels";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AnswerPayment, PayDialog, type PayTarget } from "./pay-dialog";
import { paymentStatus, pendingBetween, upiLink, whatsappLink } from "@/lib/payments";
import { Avatar, BalanceChip, EmptyState, Money } from "@/components/bits";
import { computeBalances, explainBalance, formatMoney, isActiveAt, simplifyDebts, whoPaysNext, type Transfer } from "@/lib/money";
import { deleteSettlement, sendReminder, startOfDay } from "@/lib/db/ops";
import { formatDateTime, timeAgo, tripDayNumber } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";
import { useNow } from "@/lib/use-now";

export function BalancesTab() {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
  const nowTs = useNow();
  const start = startOfDay(trip.startDate, trip.timeZone);
  const end = Math.max(nowTs, startOfDay(trip.endDate, trip.timeZone) + 86_399_000, ...ctx.expenses.map((e) => e.spentAt));
  const [asOf, setAsOf] = useState<number | null>(null);
  const [explain, setExplain] = useState<string | null>(null);

  const balances = useMemo(() => (asOf === null ? ctx.balances : computeBalances(ctx.infos, ctx.inputs, ctx.settleInputs, asOf)), [asOf, ctx.balances, ctx.infos, ctx.inputs, ctx.settleInputs]);
  const transfers = useMemo(() => {
    try {
      return simplifyDebts(new Map([...ctx.balances.values()].map((b) => [b.memberId, b.net])));
    } catch {
      return [] as Transfer[];
    }
  }, [ctx.balances]);
  const max = Math.max(1, ...[...balances.values()].map((b) => Math.abs(b.net)));
  const next = whoPaysNext(ctx.balances, new Set(ctx.members.filter((m) => m.periods.some((p) => p.leftAt === null)).map((m) => m.id)));

  // Inline "Why does X owe?" card (desktop): defaults to whoever owes the most.
  const [why, setWhy] = useState<string | null>(null);
  const whyId = why ?? next ?? ctx.members[0]?.id ?? null;
  const days = Math.max(1, Math.round((startOfDay(trip.endDate, trip.timeZone) - start) / 86_400_000) + 1);
  const dayNow = asOf === null ? null : tripDayNumber(asOf, trip.startDate, trip.timeZone);

  if (ctx.expenses.length === 0 && ctx.settlements.length === 0)
    return (
      <div className="mx-auto max-w-md pt-6">
        <EmptyState icon={Scale} title="Everyone's even">Balances appear as soon as the first expense is added.</EmptyState>
      </div>
    );

  return (
    <div className="grid grid-cols-1 *:min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="space-y-4">
        <Card className="gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-(--card-spacing)">
            <p className="eyebrow">Balances as of</p>
            <Badge variant={asOf === null ? "default" : "secondary"} className="tabular">
              {asOf === null ? "Now · live" : `Day ${dayNow} · ${formatDateTime(asOf, trip.timeZone)}`}
            </Badge>
          </div>
          <div className="space-y-2 px-(--card-spacing)">
            <Slider
              min={start}
              max={end}
              step={3_600_000}
              value={[asOf ?? end]}
              onValueChange={(v) => {
                const x = Array.isArray(v) ? v[0] : v;
                setAsOf(x >= end ? null : x);
              }}
              aria-label="See balances at any point in the trip"
            />
            <div className="flex justify-between text-[11px] font-semibold text-muted-foreground tabular" aria-hidden>
              {Array.from({ length: Math.min(days, 10) }, (_, i) => (
                <span key={i}>D{Math.round((i * (days - 1)) / Math.max(1, Math.min(days, 10) - 1)) + 1}</span>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Drag to replay balances at any point in the trip.</p>
          </div>
        </Card>

        <Card className="gap-1">
          <ul className="divide-y px-(--card-spacing)">
            {ctx.members.map((m) => {
              const b = balances.get(m.id);
              if (!b) return null;
              const pct = Math.max(2, (Math.abs(b.net) / max) * 100);
              return (
                <li key={m.id}>
                  <button
                    className={cn("w-full rounded-[8px] py-2.5 text-left", whyId === m.id && "lg:bg-muted/50")}
                    onClick={() => {
                      setWhy(m.id);
                      if (!window.matchMedia("(min-width: 1024px)").matches) setExplain(m.id);
                    }}
                  >
                    <span className="sr-only">Explain balance: </span>
                    <div className="flex items-center gap-3">
                      <Avatar name={m.name} color={m.color} size={36} />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
                          {m.name}
                          {m.id === ctx.me?.id && <span className="font-normal text-muted-foreground">(you)</span>}
                          {m.role === "admin" && <Badge variant="secondary" className="h-5 text-[10px]">Admin</Badge>}
                        </p>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                          <div className={cn("h-full rounded-full", b.net >= 0 ? "bg-positive" : "bg-negative")} style={{ width: `${b.net === 0 ? 0 : pct}%` }} />
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {b.net > 0 ? "gets back" : b.net < 0 ? "owes" : "settled"} · paid <Money minor={b.paid} currency={ctx.currency} /> · share <Money minor={b.consumed} currency={ctx.currency} />
                        </p>
                      </div>
                      <BalanceChip minor={b.net} currency={ctx.currency} />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        {next && !ctx.closed && (
          <div className="flex items-center gap-3 rounded-[10px] border-2 border-ink bg-card p-3 text-sm shadow-btn">
            <HandCoins className="size-5 shrink-0 text-primary-text" />
            <p>
              <b>{ctx.memberById.get(next)?.name}</b> should pick up the next bill. They owe the most right now.
            </p>
          </div>
        )}

        <PaymentsCard />
      </div>

      <div className="space-y-4">
        {whyId && <WhyCard memberId={whyId} className="hidden lg:flex" onMore={() => setExplain(whyId)} />}
        <SettlePlan transfers={transfers} />
      </div>

      <ExplainDialog memberId={explain} onClose={() => setExplain(null)} />
    </div>
  );
}

/** "Why does Karan owe ₹2,900?": each expense or payment with its category icon and signed effect, then Net. */
function WhyCard({ memberId, className, onMore }: { memberId: string; className?: string; onMore: () => void }) {
  const ctx = useTripCtx();
  const m = ctx.memberById.get(memberId);
  const lines = useMemo(() => explainBalance(memberId, ctx.infos, ctx.inputs, ctx.settleInputs), [memberId, ctx.infos, ctx.inputs, ctx.settleInputs]);
  const net = lines.at(-1)?.running ?? 0;
  if (!m) return null;
  const verb = net < 0 ? "owe" : net > 0 ? "get back" : "stand at";
  const subject = m.id === ctx.me?.id ? "do you" : `does ${m.name}`;
  return (
    <Card className={cn("gap-2", className)}>
      <div className="flex items-start gap-2 px-(--card-spacing)">
        <h2 className="min-w-0 flex-1 font-heading text-base font-bold">
          Why {subject} {verb} <Money minor={Math.abs(net)} currency={ctx.currency} />?
        </h2>
        <Button size="icon-sm" variant="ghost" onClick={onMore} aria-label="Open full breakdown">
          <CircleHelp />
        </Button>
      </div>
      <ul className="space-y-1.5 px-(--card-spacing) text-sm">
        {lines.slice(-8).map((l) => {
          const e = l.kind === "expense" ? ctx.expenses.find((x) => x.id === l.id) : null;
          const M = e ? CATEGORY_META[e.category] : null;
          return (
            <li key={l.kind + l.id} className="flex items-center gap-2">
              {M ? <M.icon className="size-4 shrink-0" style={{ color: M.color }} /> : <CheckCircle2 className="size-4 shrink-0 text-positive" />}
              <span className="min-w-0 flex-1 truncate">
                {l.title}
                {e && e.paidBy !== memberId && <span className="text-muted-foreground"> ÷{e.participants.length}</span>}
                {e && e.paidBy === memberId && <span className="text-muted-foreground"> (paid)</span>}
              </span>
              <Money minor={l.delta} currency={ctx.currency} sign colored className="font-semibold" />
            </li>
          );
        })}
      </ul>
      <div className="mx-(--card-spacing) flex items-center justify-between border-t pt-2 text-sm font-bold">
        <span>Net</span>
        <Money minor={net} currency={ctx.currency} sign colored />
      </div>
    </Card>
  );
}

export function SettlePlan({ transfers, compact }: { transfers: Transfer[]; compact?: boolean }) {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
  const [pay, setPay] = useState<PayTarget | null>(null);
  const name = (id: string) => ctx.memberById.get(id)?.name ?? "?";
  const meId = ctx.me?.id;

  const remindLink = (t: Transfer) => {
    const from = ctx.memberById.get(t.from);
    const to = ctx.memberById.get(t.to);
    const amount = formatMoney(t.amount, ctx.currency);
    const url = typeof window === "undefined" ? "" : `${window.location.origin}/trip/${trip.id}?tab=balances`;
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
    const recent = ctx.reminders.find((r) => r.from === t.from && r.to === t.to && Date.now() - r.at < 6 * 3_600_000);
    if (recent) {
      toast(`You already reminded ${payer.name} ${timeAgo(recent.at)}.`, { action: { label: "WhatsApp", onClick: () => window.open(wa, "_blank", "noopener,noreferrer") } });
      return;
    }
    try {
      await sendReminder(trip.id, ctx.actor, { from: t.from, to: t.to, amount: t.amount });
      toast.success(`Reminder sent. ${payer.name} will see it in their inbox.`, { action: { label: "Also WhatsApp", onClick: () => window.open(wa, "_blank", "noopener,noreferrer") } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <section className="space-y-2.5" aria-label="Settle up" data-tour="settle-plan">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-heading text-base font-bold">
          <Wallet className="size-4 text-primary-text" /> {compact ? "Settle up" : "Suggested settlement"}
        </h2>
        {transfers.length > 0 && (
          <Badge variant="positive">
            {transfers.length} payment{transfers.length === 1 ? "" : "s"} · minimum
          </Badge>
        )}
      </div>
      {!compact && <p className="text-xs text-muted-foreground">The fewest possible payments to make everyone even. Circular debts cancel out. A payment counts once the receiver confirms it.</p>}
      {transfers.length === 0 ? (
        <p className="flex items-center gap-2 rounded-[10px] border-2 border-positive bg-positive/10 p-3 text-sm font-semibold text-positive">
          <CheckCircle2 className="size-4" /> Everyone is settled up.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {transfers.map((t, i) => {
            const from = ctx.memberById.get(t.from);
            const to = ctx.memberById.get(t.to);
            const upi = to?.upiId && trip.baseCurrency === "INR" ? upiLink({ upiId: to.upiId, name: to.name, amountMinor: t.amount, note: `TripSplit: ${trip.name}` }) : null;
            const pending = pendingBetween(ctx.settlements, t.from, t.to);
            const iPay = meId === t.from;
            const iGet = meId === t.to;
            return (
              <li key={`${t.from}-${t.to}`} className="rounded-[10px] border-2 border-ink bg-card p-3 shadow-btn">
                <div className="flex flex-wrap items-center gap-3">
                  {!compact && upi && i === 0 && (
                    <button onClick={() => setPay({ from: t.from, to: t.to, amount: t.amount })} className="shrink-0 rounded-[6px] border-[1.5px] border-ink bg-white p-1" aria-label={`Show how to pay ${name(t.to)}`}>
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
                    <Money minor={t.amount} currency={ctx.currency} className="mt-1 block text-xl font-bold" />
                  </div>
                  {pending && (
                    <div className="w-full space-y-2 rounded-[8px] border-[1.5px] border-warning bg-warning/10 p-2 text-xs">
                      <p className="flex items-center gap-1.5 font-semibold">
                        <Hourglass className="size-3.5 text-warning" /> {name(t.from)} says they paid <Money minor={pending.amount} currency={ctx.currency} /> · waiting for {iGet ? "you" : name(t.to)} to confirm
                      </p>
                      {pending.payerNote && <p className="text-muted-foreground">“{pending.payerNote}”</p>}
                      {!compact && iGet && <AnswerPayment s={pending} compact />}
                    </div>
                  )}
                  {!compact && (
                    <div className="flex w-full flex-wrap items-center gap-2 border-t pt-2.5">
                      {iPay && !pending && (
                        <Button size="sm" variant="accent" onClick={() => setPay({ from: t.from, to: t.to, amount: t.amount })}>
                          <Smartphone /> Pay {name(t.to)}
                        </Button>
                      )}
                      {iGet && !pending && (
                        <Button size="sm" variant="ghost" onClick={() => remind(t)}>
                          <BellRing /> Remind
                        </Button>
                      )}
                      {!iPay && !iGet && (
                        <Button size="sm" variant="ghost" onClick={() => setPay({ from: t.from, to: t.to, amount: t.amount })}>
                          <QrCode /> How to pay
                        </Button>
                      )}
                      {iGet && !pending && (
                        <Button size="sm" variant="outline" className="ml-auto" onClick={() => setPay({ from: t.from, to: t.to, amount: t.amount })}>
                          <CheckCircle2 /> Mark as received
                        </Button>
                      )}
                      {!iPay && !iGet && ctx.isAdmin && !pending && (
                        <Button size="sm" variant="outline" className="ml-auto" onClick={() => setPay({ from: t.from, to: t.to, amount: t.amount })}>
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
      {!compact && transfers.some((t) => !ctx.memberById.get(t.to)?.upiId) && trip.baseCurrency === "INR" && (
        <p className="text-[11px] text-muted-foreground">Add a UPI ID in People &amp; settings → Your profile to get one-tap “Pay” buttons and QR codes.</p>
      )}
      <PayDialog target={pay} onOpenChange={(o) => !o && setPay(null)} />
    </section>
  );
}

/** Every payment with its status and both people's notes. The receiver confirms pending ones here. */
function PaymentsCard() {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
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
                  <Hourglass className="size-4 shrink-0 text-warning" aria-label="Waiting for confirmation" />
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
                <Money minor={s.amount} currency={ctx.currency} className={cn("font-bold", st !== "confirmed" && "text-muted-foreground line-through decoration-1")} />
                {(s.createdBy === ctx.actor.uid || ctx.isAdmin) && (
                  <Button size="icon-xs" variant="ghost" aria-label="Remove payment" onClick={() => deleteSettlement(trip.id, ctx.actor, s.id).catch((e) => toast.error(String(e?.message ?? e)))}>
                    <Trash2 />
                  </Button>
                )}
              </div>
              {(payerNote || s.receiverNote) && (
                <div className="ml-6 space-y-0.5 text-xs">
                  {payerNote && (
                    <p>
                      <span className="font-semibold">{from}:</span> <span className="text-muted-foreground">“{payerNote}”</span>
                    </p>
                  )}
                  {s.receiverNote && (
                    <p>
                      <span className="font-semibold">{to}:</span> <span className="text-muted-foreground">“{s.receiverNote}”</span>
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

function ExplainDialog({ memberId, onClose }: { memberId: string | null; onClose: () => void }) {
  const ctx = useTripCtx();
  const m = memberId ? ctx.memberById.get(memberId) : null;
  const lines = useMemo(() => (memberId ? explainBalance(memberId, ctx.infos, ctx.inputs, ctx.settleInputs) : []), [memberId, ctx.infos, ctx.inputs, ctx.settleInputs]);
  const excluded = useMemo(
    () => {
      const info = ctx.infos.find((x) => x.id === memberId);
      return info ? ctx.expenses.filter((e) => !lines.some((l) => l.id === e.id) && !isActiveAt(info, e.spentAt)) : [];
    },
    [memberId, ctx.expenses, ctx.infos, lines],
  );
  const net = lines.at(-1)?.running ?? 0;
  return (
    <Dialog open={!!m} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            Why {m?.id === ctx.me?.id ? "your" : `${m?.name}'s`} balance is <Money minor={net} currency={ctx.currency} sign colored />
          </DialogTitle>
          <DialogDescription>Every expense and payment that changed it, oldest first. Paid minus share = effect.</DialogDescription>
        </DialogHeader>
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1 text-left font-normal">Item</th>
              <th className="py-1 text-right font-normal">Paid</th>
              <th className="py-1 text-right font-normal">Share</th>
              <th className="py-1 text-right font-normal">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {lines.map((l) => (
              <tr key={l.kind + l.id}>
                <td className="py-1.5 pr-2">
                  <span className="flex items-center gap-1">
                    {l.title}
                    {l.explicit && <Lock className="size-3 text-warning" aria-label="Included by admin" />}
                  </span>
                  <span className="text-[11px] text-muted-foreground">{formatDateTime(l.at, ctx.trip!.timeZone)}</span>
                </td>
                <td className="py-1.5 text-right tabular">{l.paid ? <Money minor={l.paid} currency={ctx.currency} /> : "—"}</td>
                <td className="py-1.5 text-right tabular">{l.share ? <Money minor={l.share} currency={ctx.currency} /> : "—"}</td>
                <td className="py-1.5 text-right font-medium tabular">
                  <Money minor={l.running} currency={ctx.currency} sign colored />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {lines.length === 0 && <p className="text-sm text-muted-foreground">Nothing affects this balance yet.</p>}
        {excluded.length > 0 && (
          <p className="rounded-[8px] border-[1.5px] border-warning bg-warning/10 p-2.5 text-xs">
            Not charged for {excluded.map((e) => `“${e.title}”`).join(", ")} because {m?.name} wasn’t on the trip at that time.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
