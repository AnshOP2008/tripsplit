"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, CircleHelp, HandCoins, Lock, Scale } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CATEGORY_META } from "@/lib/labels";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Avatar, BalanceChip, EmptyState, Money } from "@/components/bits";
import {
  computeBalances,
  explainBalance,
  isActiveAt,
  settlementPlan,
  whoPaysNext,
  type MemberBalance,
  type Transfer,
} from "@/lib/money";
import { startOfDay } from "@/lib/db/ops";
import { formatDateTime, tripDayNumber } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { Member } from "@/lib/domain";
import { useTripCtx } from "./context";
import { useNow } from "@/lib/use-now";
import { PaymentsCard, SettlePlan } from "./settle-plan";

function balanceVerb(net: number): string {
  if (net < 0) return "owe";
  if (net > 0) return "get back";
  return "stand at";
}

function netLabel(net: number): string {
  if (net > 0) return "gets back";
  if (net < 0) return "owes";
  return "settled";
}

function AsOfCard({
  asOf,
  start,
  end,
  days,
  onChange,
}: {
  asOf: number | null;
  start: number;
  end: number;
  days: number;
  onChange: (value: number | null) => void;
}) {
  const trip = useTripCtx().trip;
  const dayNow = asOf === null ? null : tripDayNumber(asOf, trip.startDate, trip.timeZone);
  return (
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
          onValueChange={(value) => {
            const picked = Array.isArray(value) ? value[0] : value;
            if (picked !== undefined) onChange(picked >= end ? null : picked);
          }}
          aria-label="See balances at any point in the trip"
        />
        <div
          className="flex justify-between text-[11px] font-semibold text-muted-foreground tabular"
          aria-hidden
        >
          {Array.from({ length: Math.min(days, 10) }, (_, i) => (
            <span key={i}>
              D{Math.round((i * (days - 1)) / Math.max(1, Math.min(days, 10) - 1)) + 1}
            </span>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Drag to replay balances at any point in the trip.
        </p>
      </div>
    </Card>
  );
}

function BalanceRow({
  member,
  balance,
  max,
  highlighted,
  onSelect,
}: {
  member: Member;
  balance: MemberBalance;
  max: number;
  highlighted: boolean;
  onSelect: () => void;
}) {
  const ctx = useTripCtx();
  const pct = Math.max(2, (Math.abs(balance.net) / max) * 100);
  return (
    <li>
      <button
        className={cn("w-full rounded-[8px] py-2.5 text-left", highlighted && "lg:bg-muted/50")}
        onClick={onSelect}
      >
        <span className="sr-only">Explain balance: </span>
        <div className="flex items-center gap-3">
          <Avatar name={member.name} color={member.color} size={36} />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
              {member.name}
              {member.id === ctx.me?.id && (
                <span className="font-normal text-muted-foreground">(you)</span>
              )}
              {member.role === "admin" && (
                <Badge variant="secondary" className="h-5 text-[10px]">
                  Admin
                </Badge>
              )}
            </p>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full",
                  balance.net >= 0 ? "bg-positive" : "bg-negative",
                )}
                style={{ width: `${balance.net === 0 ? 0 : pct}%` }}
              />
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {netLabel(balance.net)} · paid <Money minor={balance.paid} currency={ctx.currency} />{" "}
              · share <Money minor={balance.consumed} currency={ctx.currency} />
            </p>
          </div>
          <BalanceChip minor={balance.net} currency={ctx.currency} />
        </div>
      </button>
    </li>
  );
}

export function BalancesTab() {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const nowTs = useNow();
  const start = startOfDay(trip.startDate, trip.timeZone);
  const end = Math.max(
    nowTs,
    startOfDay(trip.endDate, trip.timeZone) + 86_399_000,
    ...ctx.expenses.map((e) => e.spentAt),
  );
  const [asOf, setAsOf] = useState<number | null>(null);
  const [explain, setExplain] = useState<string | null>(null);

  const balances = useMemo(
    () =>
      asOf === null ? ctx.balances : computeBalances(ctx.infos, ctx.inputs, ctx.settleInputs, asOf),
    [asOf, ctx.balances, ctx.infos, ctx.inputs, ctx.settleInputs],
  );
  const transfers = useMemo(() => {
    try {
      return settlementPlan(new Map([...ctx.balances.values()].map((b) => [b.memberId, b.net])));
    } catch {
      const none: Transfer[] = [];
      return none;
    }
  }, [ctx.balances]);
  const max = Math.max(1, ...[...balances.values()].map((b) => Math.abs(b.net)));
  const next = whoPaysNext(
    ctx.balances,
    new Set(
      ctx.members
        .filter((member) => member.periods.some((period) => period.leftAt === null))
        .map((member) => member.id),
    ),
  );

  // Inline "Why does X owe?" card (desktop): defaults to whoever owes the most.
  const [why, setWhy] = useState<string | null>(null);
  const whyId = why ?? next ?? ctx.members[0]?.id ?? null;
  const days = Math.max(
    1,
    Math.round((startOfDay(trip.endDate, trip.timeZone) - start) / 86_400_000) + 1,
  );

  if (ctx.expenses.length === 0 && ctx.settlements.length === 0) {
    return (
      <div className="mx-auto max-w-md pt-6">
        <EmptyState icon={Scale} title="Everyone's even">
          Balances appear as soon as the first expense is added.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 *:min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="space-y-4">
        <AsOfCard asOf={asOf} start={start} end={end} days={days} onChange={setAsOf} />

        <Card className="gap-1">
          <ul className="divide-y px-(--card-spacing)">
            {ctx.members.map((member) => {
              const balance = balances.get(member.id);
              if (!balance) return null;
              return (
                <BalanceRow
                  key={member.id}
                  member={member}
                  balance={balance}
                  max={max}
                  highlighted={whyId === member.id}
                  onSelect={() => {
                    setWhy(member.id);
                    if (!window.matchMedia("(min-width: 1024px)").matches) setExplain(member.id);
                  }}
                />
              );
            })}
          </ul>
        </Card>

        {next && !ctx.closed && (
          <div className="flex items-center gap-3 rounded-[10px] border-2 border-ink bg-card p-3 text-sm shadow-btn">
            <HandCoins className="size-5 shrink-0 text-primary-text" />
            <p>
              <b>{ctx.memberById.get(next)?.name}</b> should pick up the next bill. They owe the
              most right now.
            </p>
          </div>
        )}

        <PaymentsCard />
      </div>

      <div className="space-y-4">
        {whyId && (
          <WhyCard memberId={whyId} className="hidden lg:flex" onMore={() => setExplain(whyId)} />
        )}
        <SettlePlan transfers={transfers} />
      </div>

      <ExplainDialog memberId={explain} onClose={() => setExplain(null)} />
    </div>
  );
}

/** "Why does Karan owe ₹2,900?": each expense or payment with its category icon and signed effect, then Net. */
function WhyCard({
  memberId,
  className,
  onMore,
}: {
  memberId: string;
  className?: string;
  onMore: () => void;
}) {
  const ctx = useTripCtx();
  const member = ctx.memberById.get(memberId);
  const lines = useMemo(
    () => explainBalance(memberId, ctx.infos, ctx.inputs, ctx.settleInputs),
    [memberId, ctx.infos, ctx.inputs, ctx.settleInputs],
  );
  const net = lines.at(-1)?.running ?? 0;
  if (!member) return null;
  const verb = balanceVerb(net);
  const subject = member.id === ctx.me?.id ? "do you" : `does ${member.name}`;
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
              {M ? (
                <M.icon className="size-4 shrink-0" style={{ color: M.color }} />
              ) : (
                <CheckCircle2 className="size-4 shrink-0 text-positive" />
              )}
              <span className="min-w-0 flex-1 truncate">
                {l.title}
                {e && e.paidBy !== memberId && (
                  <span className="text-muted-foreground"> ÷{e.participants.length}</span>
                )}
                {e && e.paidBy === memberId && (
                  <span className="text-muted-foreground"> (paid)</span>
                )}
              </span>
              <Money
                minor={l.delta}
                currency={ctx.currency}
                sign
                colored
                className="font-semibold"
              />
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

function ExplainDialog({ memberId, onClose }: { memberId: string | null; onClose: () => void }) {
  const ctx = useTripCtx();
  const m = memberId ? ctx.memberById.get(memberId) : null;
  const lines = useMemo(
    () => (memberId ? explainBalance(memberId, ctx.infos, ctx.inputs, ctx.settleInputs) : []),
    [memberId, ctx.infos, ctx.inputs, ctx.settleInputs],
  );
  const excluded = useMemo(() => {
    const info = ctx.infos.find((x) => x.id === memberId);
    return info
      ? ctx.expenses.filter(
          (e) => !lines.some((l) => l.id === e.id) && !isActiveAt(info, e.spentAt),
        )
      : [];
  }, [memberId, ctx.expenses, ctx.infos, lines]);
  const net = lines.at(-1)?.running ?? 0;
  return (
    <Dialog open={!!m} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            Why {m?.id === ctx.me?.id ? "your" : `${m?.name}'s`} balance is{" "}
            <Money minor={net} currency={ctx.currency} sign colored />
          </DialogTitle>
          <DialogDescription>
            Every expense and payment that changed it, oldest first. Paid minus share = effect.
          </DialogDescription>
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
                    {l.explicit && (
                      <Lock className="size-3 text-warning" aria-label="Included by admin" />
                    )}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {formatDateTime(l.at, ctx.trip.timeZone)}
                  </span>
                </td>
                <td className="py-1.5 text-right tabular">
                  {l.paid ? <Money minor={l.paid} currency={ctx.currency} /> : "—"}
                </td>
                <td className="py-1.5 text-right tabular">
                  {l.share ? <Money minor={l.share} currency={ctx.currency} /> : "—"}
                </td>
                <td className="py-1.5 text-right font-medium tabular">
                  <Money minor={l.running} currency={ctx.currency} sign colored />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {lines.length === 0 && (
          <p className="text-sm text-muted-foreground">Nothing affects this balance yet.</p>
        )}
        {excluded.length > 0 && (
          <p className="rounded-[8px] border-[1.5px] border-warning bg-warning/10 p-2.5 text-xs">
            Not charged for {excluded.map((e) => `“${e.title}”`).join(", ")} because {m?.name}{" "}
            wasn’t on the trip at that time.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
