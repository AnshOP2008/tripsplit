"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { BarChart3, Copy, Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/bits";
import { buildReport, type TripReport } from "@/lib/money";
import { categoryMeta } from "@/lib/labels";
import { closeTrip } from "@/lib/db/ops";
import { downloadCsv, settlementText } from "@/lib/export";
import { useTripCtx } from "./context";
import { SettlePlan } from "./settle-plan";
import { CategoryCard, DayChartCard, PaidVsConsumedCard } from "./report-charts";
import { PublicLink } from "./report-public-link";
import {
  AskAiCard,
  buildRecap,
  ClosedNotice,
  CloseTripDialog,
  ConsumedGrid,
  DAY_MS,
  dayNum,
  HighlightsCard,
  LivePreviewBanner,
  PerPersonCard,
  RecapBox,
  TotalHero,
} from "./report-parts";

/** Someone who joined this long after the trip started counts as a late joiner in the recap. */
const LATE_JOIN_AFTER_MS = DAY_MS * 1.5;
const FALLBACK_MEMBER_COLOR = "#888";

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

  if (!report || report.expenseCount === 0) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 pt-6">
        <EmptyState icon={BarChart3} title="No spending to analyse yet">
          Charts and the final settlement appear once expenses are added.
        </EmptyState>
        <AskAiCard onAsk={askAi} />
      </div>
    );
  }

  const people = report.perPerson.map((p) => ({
    ...p,
    name: name(p.memberId),
    color: ctx.memberById.get(p.memberId)?.color ?? FALLBACK_MEMBER_COLOR,
  }));
  const catData = report.byCategory.map((c) => ({
    ...c,
    label: categoryMeta(c.category).label,
    color: categoryMeta(c.category).color,
  }));
  const dayData = report.byDay.map((d, i) => ({
    ...d,
    label: `Day ${dayNum(d.day, trip.startDate)}`,
    short: `D${dayNum(d.day, trip.startDate)}`,
    idx: i,
  }));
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
  const lateJoiners = ctx.members.filter(
    (m) => (m.periods[0]?.joinedAt ?? 0) >= Date.parse(trip.startDate) + LATE_JOIN_AFTER_MS,
  );
  const paymentCount = report.transfers.length;
  const unsimplifiedCount = Math.max(report.unsimplifiedCount, paymentCount);
  const recap = buildRecap({
    report,
    startDate: trip.startDate,
    cur,
    topSpender,
    lateJoinerNames: lateJoiners.map((m) => m.name),
    paymentCount,
    unsimplifiedCount,
  });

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
      {!ctx.closed && <LivePreviewBanner isAdmin={ctx.isAdmin} onClose={() => setConfirm(true)} />}

      <div className="grid grid-cols-1 *:min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1.1fr)]">
        {/* column 1: hero, per-person, recap */}
        <div className="space-y-4">
          <TotalHero
            closed={ctx.closed}
            days={days}
            total={report.total}
            avgPerPerson={avgPerPerson}
            cur={cur}
          />
          {ctx.closed && <ClosedNotice />}
          <ConsumedGrid people={people} cur={cur} />
          <RecapBox recap={recap} />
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

      <HighlightsCard
        report={report}
        startDate={trip.startDate}
        cur={cur}
        topSpender={topSpender}
        paymentCount={paymentCount}
        unsimplifiedCount={unsimplifiedCount}
      />

      <PerPersonCard people={people} total={report.total} budget={trip.budget} cur={cur} />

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

      <AskAiCard onAsk={askAi} />

      <CloseTripDialog
        open={confirm}
        onOpenChange={setConfirm}
        tripName={trip.name}
        onConfirm={closeAndSettle}
      />
    </div>
  );
}
