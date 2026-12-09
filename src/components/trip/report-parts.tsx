import { Flag, Lock, Sparkles, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Avatar, Money } from "@/components/bits";
import { formatMoney, type TripReport } from "@/lib/money";
import { categoryMeta } from "@/lib/labels";
import { PromptChips } from "@/components/travel-insights";
import { AiIcon } from "@/components/ai-icon";

export const DAY_MS = 86_400_000;

const REPORT_AI_PROMPTS = [
  "Who should pay whom, and why?",
  "What did we spend most on, and are we on budget?",
  "Where could we have saved money?",
  "Summarise this trip in a few lines",
];

/** One row of the report's per-person data, with the member's display name and colour. */
export type ReportPerson = TripReport["perPerson"][number] & { name: string; color: string };

/** 1-based trip day number of an ISO date, counted from the trip's start date. */
export function dayNum(day: string, start: string) {
  return Math.round((Date.parse(day) - Date.parse(start)) / DAY_MS) + 1;
}

/** "s" unless there is exactly one. */
export const plural = (n: number) => (n === 1 ? "" : "s");

/**
 * Recap sentence: every number comes from the money engine, not from a language model.
 * `topSpender` is the person who paid the most, if anyone.
 */
export function buildRecap({
  report,
  startDate,
  cur,
  topSpender,
  lateJoinerNames,
  paymentCount,
  unsimplifiedCount,
}: {
  report: TripReport;
  startDate: string;
  cur: string;
  topSpender: ReportPerson | undefined;
  lateJoinerNames: string[];
  paymentCount: number;
  unsimplifiedCount: number;
}) {
  return [
    report.priciestDay &&
      `Day ${dayNum(report.priciestDay, startDate)} was the priciest${report.biggestExpense ? ` (${report.biggestExpense.title}, ${formatMoney(report.biggestExpense.amount, cur)})` : ""}.`,
    topSpender && `${topSpender.name} paid the most: ${formatMoney(topSpender.paid, cur)}.`,
    lateJoinerNames.length > 0 &&
      `${lateJoinerNames.join(" and ")} joined later and only paid for what they were there for.`,
    `Settling takes ${paymentCount} payment${plural(paymentCount)} instead of ${unsimplifiedCount}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

export function AskAiCard({ onAsk }: { onAsk: (prompt: string) => void }) {
  return (
    <Card className="gap-3 p-4 print:hidden" data-tour="trip-ai-chat">
      <h2 className="flex items-center gap-2 font-heading text-lg font-bold">
        <AiIcon className="size-5" /> Ask AI about this trip
      </h2>
      <p className="text-xs text-muted-foreground">
        Pick a question to open it in the AI chat, which knows this trip&apos;s route, people,
        expenses and balances.
      </p>
      <PromptChips prompts={REPORT_AI_PROMPTS} onPick={onAsk} />
    </Card>
  );
}

/** "Live preview" banner shown until the trip is closed. */
export function LivePreviewBanner({ isAdmin, onClose }: { isAdmin: boolean; onClose: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-[10px] border-2 border-dashed border-ink bg-card p-3 print:hidden">
      <Flag className="size-5 text-primary-text" />
      <p className="min-w-52 flex-1 text-sm">
        This is a live preview.{" "}
        {isAdmin
          ? "When the trip is over, close it to lock expenses and publish the final settlement."
          : "An admin closes the trip at the end to lock the final settlement."}
      </p>
      {isAdmin && (
        <Button variant="destructive" onClick={onClose}>
          <Lock /> Close trip & settle
        </Button>
      )}
    </div>
  );
}

export function TotalHero({
  closed,
  days,
  total,
  avgPerPerson,
  cur,
}: {
  closed: boolean;
  days: number;
  total: number;
  avgPerPerson: number;
  cur: string;
}) {
  return (
    <section className="rounded-[10px] border-2 border-ink bg-primary p-4 text-primary-foreground shadow-card md:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-semibold tracking-[0.04em] uppercase">
          {closed ? "Trip closed" : "So far"} · {days} day{plural(days)}
        </p>
        {closed && (
          <span className="inline-flex h-6 items-center gap-1 rounded-full border-[1.5px] border-[#0B0B0B] bg-[#FFFFFF]/50 px-2 text-[11px] font-semibold">
            <Lock className="size-3" /> Final
          </span>
        )}
      </div>
      <p className="money-big mt-2 text-[40px] md:text-[44px]">
        <Money minor={total} currency={cur} />
      </p>
      <p className="mt-2 text-[13px]">
        Total trip cost ·{" "}
        <b>
          <Money minor={avgPerPerson} currency={cur} />
        </b>{" "}
        avg per person · <Money minor={Math.round(total / days)} currency={cur} /> per day
      </p>
    </section>
  );
}

export function ClosedNotice() {
  return (
    <p className="flex items-center gap-2 rounded-[10px] border-2 border-ink bg-card p-3 text-sm font-semibold">
      <Lock className="size-4 text-primary-text" /> Trip closed. This is the final analysis and
      settlement.
    </p>
  );
}

export function ConsumedGrid({ people, cur }: { people: ReportPerson[]; cur: string }) {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-2">
      {people.map((p) => (
        <div
          key={p.memberId}
          className="flex flex-col items-center gap-1 rounded-[10px] border-2 border-ink bg-card p-2.5 text-center shadow-btn"
        >
          <Avatar name={p.name} color={p.color} size={30} />
          <p className="w-full truncate text-xs font-semibold">{p.name}</p>
          <Money minor={p.consumed} currency={cur} className="text-sm font-bold" />
          <p className="text-[10px] text-muted-foreground">consumed</p>
        </div>
      ))}
    </div>
  );
}

export function RecapBox({ recap }: { recap: string }) {
  return (
    <div className="flex gap-2.5 rounded-[10px] border-2 border-ink bg-secondary p-3 text-sm text-secondary-foreground">
      <Sparkles className="mt-0.5 size-4 shrink-0" />
      <p>
        <b>Recap:</b> {recap}
      </p>
    </div>
  );
}

export function HighlightsCard({
  report,
  startDate,
  cur,
  topSpender,
  paymentCount,
  unsimplifiedCount,
}: {
  report: TripReport;
  startDate: string;
  cur: string;
  topSpender: ReportPerson | undefined;
  paymentCount: number;
  unsimplifiedCount: number;
}) {
  return (
    <Card className="gap-2">
      <h2 className="flex items-center gap-2 px-(--card-spacing) font-heading text-base font-bold">
        <Trophy className="size-4 text-cat-food" /> Trip highlights
      </h2>
      <ul className="grid gap-2 px-(--card-spacing) text-sm sm:grid-cols-2 lg:grid-cols-3">
        {report.biggestExpense && (
          <li>
            Biggest expense: <b>{report.biggestExpense.title}</b> (
            <Money minor={report.biggestExpense.amount} currency={cur} />)
          </li>
        )}
        {report.topCategory && (
          <li>
            Most spent on: <b>{categoryMeta(report.topCategory).label}</b>
          </li>
        )}
        {report.priciestDay && (
          <li>
            Priciest day: <b>Day {dayNum(report.priciestDay, startDate)}</b>
          </li>
        )}
        {topSpender && (
          <li>
            Paid the most: <b>{topSpender.name}</b> (
            <Money minor={topSpender.paid} currency={cur} />)
          </li>
        )}
        <li>{report.expenseCount} expenses logged by the group</li>
        <li>
          Settling takes {paymentCount} payment{plural(paymentCount)} instead of {unsimplifiedCount}
        </li>
      </ul>
    </Card>
  );
}

export function PerPersonCard({
  people,
  total,
  budget,
  cur,
}: {
  people: ReportPerson[];
  total: number;
  budget: number | null | undefined;
  cur: string;
}) {
  return (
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
                <Money minor={total} currency={cur} />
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
      {budget ? <BudgetBar total={total} budget={budget} cur={cur} /> : null}
    </Card>
  );
}

function BudgetBar({ total, budget, cur }: { total: number; budget: number; cur: string }) {
  return (
    <div className="space-y-1 px-(--card-spacing)">
      <div className="flex justify-between text-xs">
        <span>Budget used</span>
        <span className="tabular">
          <Money minor={total} currency={cur} /> / <Money minor={budget} currency={cur} />
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full border-[1.5px] border-ink bg-muted">
        <div
          className={total > budget ? "h-full bg-negative" : "h-full bg-primary"}
          style={{ width: `${Math.min(100, (total / budget) * 100)}%` }}
        />
      </div>
    </div>
  );
}

export function CloseTripDialog({
  open,
  onOpenChange,
  tripName,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  tripName: string;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Close “{tripName}”?</DialogTitle>
          <DialogDescription>
            Expenses get locked and everyone sees the final settlement. You can reopen the trip
            later from People &amp; settings.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={onConfirm}>Close trip</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
