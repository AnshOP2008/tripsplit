"use client";

import { useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { ArrowRight, CheckCircle2, CircleHelp, HandCoins, Lock, QrCode, Scale, Trash2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Avatar, EmptyState, Money } from "@/components/bits";
import { computeBalances, explainBalance, formatMoney, fromMinor, isActiveAt, simplifyDebts, whoPaysNext, type Transfer } from "@/lib/money";
import { deleteSettlement, recordSettlement, startOfDay } from "@/lib/db/ops";
import { formatDateTime, formatDay, tripDayNumber } from "@/lib/time";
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

  if (ctx.expenses.length === 0 && ctx.settlements.length === 0)
    return <EmptyState icon={Scale} title="Everyone's even">Balances appear as soon as the first expense is added.</EmptyState>;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
      <div className="space-y-4">
        <Card className="gap-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-medium">Running balances</h2>
            <span className="text-xs text-muted-foreground">{asOf === null ? "Now" : `As of Day ${tripDayNumber(asOf, trip.startDate, trip.timeZone)}, ${formatDateTime(asOf, trip.timeZone)}`}</span>
          </div>
          <div className="space-y-1.5">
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
            <div className="flex justify-between text-[11px] text-muted-foreground">
              <span>{formatDay(start, trip.timeZone)}</span>
              <span>Drag to see balances at any point in the trip</span>
              <span>Now</span>
            </div>
          </div>
          <ul className="space-y-3">
            {ctx.members.map((m) => {
              const b = balances.get(m.id);
              if (!b) return null;
              const pct = (Math.abs(b.net) / max) * 50;
              return (
                <li key={m.id}>
                  <button className="w-full rounded-lg p-1.5 text-left hover:bg-muted/60" onClick={() => setExplain(m.id)} aria-label={`Explain ${m.name}'s balance`}>
                    <div className="flex items-center gap-2.5">
                      <Avatar name={m.name} color={m.color} size={30} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {m.name}
                          {m.id === ctx.me?.id && <span className="font-normal text-muted-foreground"> (you)</span>}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          paid <Money minor={b.paid} currency={ctx.currency} /> · share <Money minor={b.consumed} currency={ctx.currency} />
                        </p>
                      </div>
                      <div className="text-right">
                        <Money minor={b.net} currency={ctx.currency} sign colored className="text-sm font-semibold" />
                        <p className="text-[11px] text-muted-foreground">{b.net > 0 ? "gets back" : b.net < 0 ? "owes" : "settled"}</p>
                      </div>
                      <CircleHelp className="size-4 text-muted-foreground" />
                    </div>
                    <div className="relative mt-1.5 h-1.5 rounded-full bg-muted">
                      <span className="absolute top-0 left-1/2 h-full w-px bg-border" />
                      <span
                        className={cn("absolute top-0 h-full rounded-full", b.net >= 0 ? "bg-positive" : "bg-negative")}
                        style={b.net >= 0 ? { left: "50%", width: `${pct}%` } : { right: "50%", width: `${pct}%` }}
                      />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        {ctx.settlements.length > 0 && (
          <Card className="gap-2 p-4">
            <h2 className="font-medium">Recorded payments</h2>
            <ul className="divide-y">
              {ctx.settlements.map((s) => (
                <li key={s.id} className="flex items-center gap-2 py-2 text-sm">
                  <CheckCircle2 className="size-4 text-positive" />
                  <span className="flex-1">
                    {ctx.memberById.get(s.from)?.name} paid {ctx.memberById.get(s.to)?.name}
                    <span className="ml-1 text-xs text-muted-foreground">{formatDateTime(s.paidAt, trip.timeZone)}</span>
                  </span>
                  <Money minor={s.amount} currency={ctx.currency} className="font-medium" />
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
        {next && !ctx.closed && (
          <Card className="flex-row items-center gap-3 p-4">
            <HandCoins className="size-5 text-primary" />
            <p className="text-sm">
              <span className="font-medium">{ctx.memberById.get(next)?.name}</span> should pick up the next bill. They owe the most right now.
            </p>
          </Card>
        )}
        <SettlePlan transfers={transfers} />
      </div>

      <ExplainDialog memberId={explain} onClose={() => setExplain(null)} />
    </div>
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
    <Card className="gap-3 p-4">
      <div>
        <h2 className="flex items-center gap-2 font-medium">
          <Wallet className="size-4 text-primary" /> Settle up
        </h2>
        <p className="text-xs text-muted-foreground">The fewest possible payments to make everyone even. Circular debts cancel out.</p>
      </div>
      {transfers.length === 0 ? (
        <p className="flex items-center gap-2 rounded-lg bg-positive/10 p-3 text-sm text-positive">
          <CheckCircle2 className="size-4" /> Everyone is settled up.
        </p>
      ) : (
        <ul className="space-y-2">
          {transfers.map((t) => {
            const from = ctx.memberById.get(t.from);
            const to = ctx.memberById.get(t.to);
            const upi = upiFor(t);
            return (
              <li key={`${t.from}-${t.to}`} className="rounded-xl border p-3">
                <div className="flex items-center gap-2">
                  {from && <Avatar name={from.name} color={from.color} size={28} />}
                  <span className="truncate text-sm font-medium">{name(t.from)}</span>
                  <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                  {to && <Avatar name={to.name} color={to.color} size={28} />}
                  <span className="truncate text-sm font-medium">{name(t.to)}</span>
                  <Money minor={t.amount} currency={ctx.currency} className="ml-auto font-semibold" />
                </div>
                {!compact && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {upi && (
                      <>
                        <Button size="sm" nativeButton={false} render={<a href={upi} />}>Pay with UPI</Button>
                        <Button size="sm" variant="outline" onClick={() => setQr(t)} aria-label="Show UPI QR code">
                          <QrCode />
                        </Button>
                      </>
                    )}
                    <Button size="sm" variant={upi ? "ghost" : "outline"} onClick={() => markPaid(t)}>
                      <CheckCircle2 /> Mark as paid
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!compact && transfers.some((t) => !upiFor(t)) && trip.baseCurrency === "INR" && (
        <p className="text-[11px] text-muted-foreground">Add your UPI ID in People → Your profile to get one-tap “Pay with UPI” buttons.</p>
      )}
      <Dialog open={!!qr} onOpenChange={(o) => !o && setQr(null)}>
        <DialogContent className="sm:max-w-xs">
          <DialogHeader>
            <DialogTitle>Scan to pay {qr && name(qr.to)}</DialogTitle>
            <DialogDescription>{qr && formatMoney(qr.amount, ctx.currency)} with any UPI app</DialogDescription>
          </DialogHeader>
          {qr && upiFor(qr) && (
            <div className="mx-auto rounded-2xl bg-white p-3">
              <QRCodeSVG value={upiFor(qr)!} size={200} />
            </div>
          )}
        </DialogContent>
      </Dialog>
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
                    {l.explicit && <Lock className="size-3 text-amber-500" aria-label="Included by admin" />}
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
          <p className="rounded-lg bg-muted p-2.5 text-xs text-muted-foreground">
            Not charged for {excluded.map((e) => `“${e.title}”`).join(", ")} because {m?.name} wasn’t on the trip at that time.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
