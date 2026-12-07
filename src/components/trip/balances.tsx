"use client";

import { useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { ArrowRight, CheckCircle2, CircleHelp, HandCoins, Lock, QrCode, Scale, Smartphone, Trash2, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CATEGORY_META } from "@/lib/labels";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Avatar, BalanceChip, EmptyState, Money } from "@/components/bits";
import { computeBalances, explainBalance, formatMoney, fromMinor, isActiveAt, simplifyDebts, whoPaysNext, type Transfer } from "@/lib/money";
import { deleteSettlement, recordSettlement, startOfDay } from "@/lib/db/ops";
import { formatDateTime, tripDayNumber } from "@/lib/time";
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
                    aria-label={`Explain ${m.name}'s balance`}
                  >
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

        {ctx.settlements.length > 0 && (
          <Card className="gap-2">
            <h2 className="px-(--card-spacing) font-heading text-base font-bold">Recorded payments</h2>
            <ul className="divide-y px-(--card-spacing)">
              {ctx.settlements.map((s) => (
                <li key={s.id} className="flex items-center gap-2 py-2 text-sm">
                  <CheckCircle2 className="size-4 text-positive" />
                  <span className="flex-1">
                    {ctx.memberById.get(s.from)?.name} paid {ctx.memberById.get(s.to)?.name}
                    <span className="ml-1 text-xs text-muted-foreground">{formatDateTime(s.paidAt, trip.timeZone)}</span>
                  </span>
                  <Money minor={s.amount} currency={ctx.currency} className="font-bold" />
                  <Button size="icon-xs" variant="ghost" aria-label="Remove payment" onClick={() => deleteSettlement(trip.id, ctx.actor, s.id).catch((e) => toast.error(String(e?.message ?? e)))}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        )}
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
  const nowTs = useNow();
  const [qr, setQr] = useState<Transfer | null>(null);
  const name = (id: string) => ctx.memberById.get(id)?.name ?? "?";
  const upiFor = (t: Transfer) => {
    const payee = ctx.memberById.get(t.to);
    if (!payee?.upiId || trip.baseCurrency !== "INR") return null;
    return `upi://pay?pa=${encodeURIComponent(payee.upiId)}&pn=${encodeURIComponent(payee.name)}&am=${fromMinor(t.amount, "INR").toFixed(2)}&cu=INR&tn=${encodeURIComponent(`TripSplit: ${trip.name}`)}`;
  };

  async function markPaid(t: Transfer) {
    try {
      await recordSettlement(trip.id, ctx.actor, { from: t.from, to: t.to, amount: t.amount, paidAt: nowTs, method: "upi" });
      toast.success(`Recorded: ${name(t.from)} paid ${name(t.to)} ${formatMoney(t.amount, ctx.currency)}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <section className="space-y-2.5" aria-label="Settle up">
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
      {!compact && <p className="text-xs text-muted-foreground">The fewest possible payments to make everyone even. Circular debts cancel out.</p>}
      {transfers.length === 0 ? (
        <p className="flex items-center gap-2 rounded-[10px] border-2 border-positive bg-positive/10 p-3 text-sm font-semibold text-positive">
          <CheckCircle2 className="size-4" /> Everyone is settled up.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {transfers.map((t, i) => {
            const from = ctx.memberById.get(t.from);
            const to = ctx.memberById.get(t.to);
            const upi = upiFor(t);
            return (
              <li key={`${t.from}-${t.to}`} className="rounded-[10px] border-2 border-ink bg-card p-3 shadow-btn">
                <div className="flex flex-wrap items-center gap-3">
                  {!compact && upi && i === 0 && (
                    <button onClick={() => setQr(t)} className="shrink-0 rounded-[6px] border-[1.5px] border-ink bg-white p-1" aria-label={`Show UPI QR code to pay ${name(t.to)}`}>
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
                  {!compact && (
                    <div className="flex w-full flex-wrap items-center gap-2 border-t pt-2.5">
                      {upi && (
                        <Button size="sm" variant="accent" nativeButton={false} render={<a href={upi} />}>
                          <Smartphone /> Pay UPI
                        </Button>
                      )}
                      {upi && i > 0 && (
                        <Button size="sm" variant="ghost" onClick={() => setQr(t)} aria-label={`Show UPI QR code to pay ${name(t.to)}`}>
                          <QrCode /> QR
                        </Button>
                      )}
                      <Button size="sm" variant="outline" className="ml-auto" onClick={() => markPaid(t)}>
                        <CheckCircle2 /> Mark as paid
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!compact && transfers.some((t) => !upiFor(t)) && trip.baseCurrency === "INR" && (
        <p className="text-[11px] text-muted-foreground">Add a UPI ID in People &amp; settings → Your profile to get one-tap “Pay UPI” buttons and QR codes.</p>
      )}
      <Dialog open={!!qr} onOpenChange={(o) => !o && setQr(null)}>
        <DialogContent className="sm:max-w-xs">
          <DialogHeader>
            <DialogTitle>Scan to pay {qr && name(qr.to)}</DialogTitle>
            <DialogDescription>{qr && formatMoney(qr.amount, ctx.currency)} with any UPI app</DialogDescription>
          </DialogHeader>
          {qr && upiFor(qr) && (
            <div className="mx-auto rounded-[10px] border-2 border-ink bg-white p-3">
              <QRCodeSVG value={upiFor(qr)!} size={200} />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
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
