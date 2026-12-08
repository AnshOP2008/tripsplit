"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { BarChart3, Copy, Download, Flag, Lock, Printer, Sparkles, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Avatar, EmptyState, Money } from "@/components/bits";
import { buildReport, formatMoney, type TripReport } from "@/lib/money";
import { CATEGORY_META } from "@/lib/labels";
import type { Category } from "@/lib/domain";
import { closeTrip } from "@/lib/db/ops";
import { downloadCsv, settlementText } from "@/lib/export";
import { useTripCtx } from "./context";
import { PromptChips } from "@/components/travel-insights";
import { AiIcon } from "@/components/ai-icon";
import { SettlePlan } from "./settle-plan";
import { CategoryCard, DayChartCard, PaidVsConsumedCard } from "./report-charts";
import { PublicLink } from "./report-public-link";

const DAY_MS = 86_400_000;
/** Someone who joined this long after the trip started counts as a late joiner in the recap. */
const LATE_JOIN_AFTER_MS = DAY_MS * 1.5;
const FALLBACK_MEMBER_COLOR = "#888";
const FALLBACK_CATEGORY_COLOR = "#94a3b8";
const REPORT_AI_PROMPTS = [
  "Who should pay whom, and why?",
  "What did we spend most on, and are we on budget?",
  "Where could we have saved money?",
  "Summarise this trip in a few lines",
];

/** 1-based trip day number of an ISO date, counted from the trip's start date. */
function dayNum(day: string, start: string) {
  return Math.round((Date.parse(day) - Date.parse(start)) / DAY_MS) + 1;
}

/** "s" unless there is exactly one. */
const plural = (n: number) => (n === 1 ? "" : "s");

/** Analytics tab: totals, charts, recap and the final settlement, with close / share / export actions. */
export function ReportTab({ askAi }: { askAi: (prompt: string) => void }) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const [confirm, setConfirm] = useState(false);
  const report = useMemo<TripReport | null>(() => {
    try {
      return buildReport(ctx.infos, ctx.inputs, ctx.settleInputs, trip.timeZone);
    } catch {
      return null;
    }
  }, [ctx.infos, ctx.inputs, ctx.settleInputs, trip.timeZone]);
  const name = (id: string) => ctx.memberById.get(id)?.name ?? "?";
  const cur = ctx.currency;

  const aiCard = (
    <Card className="gap-3 p-4 print:hidden" data-tour="trip-ai-chat">
      <h2 className="flex items-center gap-2 font-heading text-lg font-bold">
        <AiIcon className="size-5" /> Ask AI about this trip
      </h2>
      <p className="text-xs text-muted-foreground">
        Pick a question to open it in the AI chat, which knows this trip&apos;s route, people, expenses and balances.
      </p>
      <PromptChips prompts={REPORT_AI_PROMPTS} onPick={askAi} />
    </Card>
  );

  if (!report || report.expenseCount === 0)
    return (
      <div className="mx-auto max-w-2xl space-y-4 pt-6">
        <EmptyState icon={BarChart3} title="No spending to analyse yet">
          Charts and the final settlement appear once expenses are added.
        </EmptyState>
        {aiCard}
      </div>
    );

  const people = report.perPerson.map((p) => ({ ...p, name: name(p.memberId), color: ctx.memberById.get(p.memberId)?.color ?? FALLBACK_MEMBER_COLOR }));
  const catData = report.byCategory.map((c) => ({
    ...c,
    label: CATEGORY_META[c.category as Category]?.label ?? c.category,
    color: CATEGORY_META[c.category as Category]?.color ?? FALLBACK_CATEGORY_COLOR,
  }));
  const dayData = report.byDay.map((d, i) => ({ ...d, label: `Day ${dayNum(d.day, trip.startDate)}`, short: `D${dayNum(d.day, trip.startDate)}`, idx: i }));
  const topSpender = [...people].sort((a, b) => b.paid - a.paid)[0];
  const days = Math.max(1, dayNum(trip.endDate, trip.startDate));
  const share = async () => {
    const text = settlementText(ctx);
    try {
      if (navigator.share) await navigator.share({ title: trip.name, text });
      else {
        await navigator.clipboard.writeText(text);
        toast.success("Summary copied. Paste it in your group chat.");
      }
    } catch {
      /* cancelled */
    }
  };

  const avgPerPerson = Math.round(report.total / Math.max(1, people.length));
  const lateJoiners = ctx.members.filter((m) => (m.periods[0]?.joinedAt ?? 0) >= Date.parse(trip.startDate) + LATE_JOIN_AFTER_MS);
  const paymentCount = report.transfers.length;
  const unsimplifiedCount = Math.max(report.unsimplifiedCount, paymentCount);
  // Recap sentence: every number comes from the money engine, not from a language model.
  const recap = [
    report.priciestDay &&
      `Day ${dayNum(report.priciestDay, trip.startDate)} was the priciest${report.biggestExpense ? ` (${report.biggestExpense.title}, ${formatMoney(report.biggestExpense.amount, cur)})` : ""}.`,
    topSpender && `${topSpender.name} paid the most: ${formatMoney(topSpender.paid, cur)}.`,
    lateJoiners.length > 0 && `${lateJoiners.map((m) => m.name).join(" and ")} joined later and only paid for what they were there for.`,
    `Settling takes ${paymentCount} payment${plural(paymentCount)} instead of ${unsimplifiedCount}.`,
  ]
    .filter(Boolean)
    .join(" ");

  const closeAndSettle = async () => {
    try {
      await closeTrip(trip, ctx.actor);
      toast.success("Trip closed. Here's the final settlement.");
      setConfirm(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="space-y-4 print:space-y-2">
      {!ctx.closed && (
        <div className="flex flex-wrap items-center gap-3 rounded-[10px] border-2 border-dashed border-ink bg-card p-3 print:hidden">
          <Flag className="size-5 text-primary-text" />
          <p className="min-w-52 flex-1 text-sm">
            This is a live preview.{" "}
            {ctx.isAdmin
              ? "When the trip is over, close it to lock expenses and publish the final settlement."
              : "An admin closes the trip at the end to lock the final settlement."}
          </p>
          {ctx.isAdmin && (
            <Button variant="destructive" onClick={() => setConfirm(true)}>
              <Lock /> Close trip & settle
            </Button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 *:min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1.1fr)]">
        {/* column 1: hero, per-person, recap */}
        <div className="space-y-4">
          <section className="rounded-[10px] border-2 border-ink bg-primary p-4 text-primary-foreground shadow-card md:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12px] font-semibold tracking-[0.04em] uppercase">
                {ctx.closed ? "Trip closed" : "So far"} · {days} day{plural(days)}
              </p>
              {ctx.closed && (
                <span className="inline-flex h-6 items-center gap-1 rounded-full border-[1.5px] border-[#0B0B0B] bg-[#FFFFFF]/50 px-2 text-[11px] font-semibold">
                  <Lock className="size-3" /> Final
                </span>
              )}
            </div>
            <p className="money-big mt-2 text-[40px] md:text-[44px]">
              <Money minor={report.total} currency={cur} />
            </p>
            <p className="mt-2 text-[13px]">
              Total trip cost ·{" "}
              <b>
                <Money minor={avgPerPerson} currency={cur} />
              </b>{" "}
              avg per person · <Money minor={Math.round(report.total / days)} currency={cur} /> per day
            </p>
          </section>
          {ctx.closed && (
            <p className="flex items-center gap-2 rounded-[10px] border-2 border-ink bg-card p-3 text-sm font-semibold">
              <Lock className="size-4 text-primary-text" /> Trip closed. This is the final analysis and settlement.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-2">
            {people.map((p) => (
              <div key={p.memberId} className="flex flex-col items-center gap-1 rounded-[10px] border-2 border-ink bg-card p-2.5 text-center shadow-btn">
                <Avatar name={p.name} color={p.color} size={30} />
                <p className="w-full truncate text-xs font-semibold">{p.name}</p>
                <Money minor={p.consumed} currency={cur} className="text-sm font-bold" />
                <p className="text-[10px] text-muted-foreground">consumed</p>
              </div>
            ))}
          </div>
          <div className="flex gap-2.5 rounded-[10px] border-2 border-ink bg-secondary p-3 text-sm text-secondary-foreground">
            <Sparkles className="mt-0.5 size-4 shrink-0" />
            <p>
              <b>Recap:</b> {recap}
            </p>
          </div>
        </div>

        {/* column 2: categories + days */}
        <div className="space-y-4">
          <CategoryCard catData={catData} total={report.total} cur={cur} />
          <DayChartCard dayData={dayData} cur={cur} />
        </div>

        {/* column 3: paid vs consumed + settle */}
        <div className="space-y-4">
          <PaidVsConsumedCard people={people} cur={cur} />
          <SettlePlan transfers={report.transfers} />
        </div>
      </div>

      <Card className="gap-2">
        <h2 className="flex items-center gap-2 px-(--card-spacing) font-heading text-base font-bold">
          <Trophy className="size-4 text-cat-food" /> Trip highlights
        </h2>
        <ul className="grid gap-2 px-(--card-spacing) text-sm sm:grid-cols-2 lg:grid-cols-3">
          {report.biggestExpense && (
            <li>
              Biggest expense: <b>{report.biggestExpense.title}</b> (<Money minor={report.biggestExpense.amount} currency={cur} />)
            </li>
          )}
          {report.topCategory && (
            <li>
              Most spent on: <b>{CATEGORY_META[report.topCategory as Category]?.label}</b>
            </li>
          )}
          {report.priciestDay && (
            <li>
              Priciest day: <b>Day {dayNum(report.priciestDay, trip.startDate)}</b>
            </li>
          )}
          {topSpender && (
            <li>
              Paid the most: <b>{topSpender.name}</b> (<Money minor={topSpender.paid} currency={cur} />)
            </li>
          )}
          <li>{report.expenseCount} expenses logged by the group</li>
          <li>
            Settling takes {paymentCount} payment{plural(paymentCount)} instead of {unsimplifiedCount}
          </li>
        </ul>
      </Card>

      <Card className="gap-2">
        <h2 className="px-(--card-spacing) font-heading text-base font-bold">Per person</h2>
        <div className="overflow-x-auto px-(--card-spacing)">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1 text-left font-semibold">Person</th>
                <th className="py-1 text-right font-semibold">Paid</th>
                <th className="py-1 text-right font-semibold">Consumed</th>
                <th className="py-1 text-right font-semibold">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {people.map((p) => (
                <tr key={p.memberId}>
                  <td className="py-2">{p.name}</td>
                  <td className="py-2 text-right tabular">
                    <Money minor={p.paid} currency={cur} />
                  </td>
                  <td className="py-2 text-right tabular">
                    <Money minor={p.consumed} currency={cur} />
                  </td>
                  <td className="py-2 text-right font-bold tabular">
                    <Money minor={p.net} currency={cur} sign colored />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t font-bold">
              <tr>
                <td className="py-2">Total</td>
                <td className="py-2 text-right tabular">
                  <Money minor={report.total} currency={cur} />
                </td>
                <td className="py-2 text-right tabular">
                  <Money minor={people.reduce((s, p) => s + p.consumed, 0)} currency={cur} />
                </td>
                <td className="py-2 text-right text-muted-foreground tabular">
                  <Money minor={people.reduce((s, p) => s + p.net, 0)} currency={cur} />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        {trip.budget ? (
          <div className="space-y-1 px-(--card-spacing)">
            <div className="flex justify-between text-xs">
              <span>Budget used</span>
              <span className="tabular">
                <Money minor={report.total} currency={cur} /> / <Money minor={trip.budget} currency={cur} />
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full border-[1.5px] border-ink bg-muted">
              <div
                className={report.total > trip.budget ? "h-full bg-negative" : "h-full bg-primary"}
                style={{ width: `${Math.min(100, (report.total / trip.budget) * 100)}%` }}
              />
            </div>
          </div>
        ) : null}
      </Card>

      <div className="flex flex-wrap gap-2 print:hidden">
        <Button variant="outline" onClick={share}>
          <Copy /> Share summary
        </Button>
        <Button variant="outline" onClick={() => downloadCsv(ctx)}>
          <Download /> Export CSV
        </Button>
        <Button variant="outline" onClick={() => window.print()}>
          <Printer /> Print / save as PDF
        </Button>
        {ctx.isAdmin && <PublicLink report={report} />}
      </div>

      {aiCard}

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Close “{trip.name}”?</DialogTitle>
            <DialogDescription>
              Expenses get locked and everyone sees the final settlement. You can reopen the trip later from People &amp; settings.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button onClick={closeAndSettle}>Close trip</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
