"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Bar, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3, Copy, Download, Flag, Link2, Lock, Printer, Sparkles, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Avatar, EmptyState, Money } from "@/components/bits";
import { buildReport, formatMoney, type TripReport } from "@/lib/money";
import { CATEGORY_META } from "@/lib/labels";
import type { Category } from "@/lib/domain";
import { closeTrip } from "@/lib/db/ops";
import { downloadCsv, settlementText } from "@/lib/export";
import { publishReport, unpublishReport } from "@/lib/db/public-report";
import { useTripCtx } from "./context";
import { AiChat } from "@/components/ai-chat";
import { tripContextText } from "@/lib/trip-context";
import { SettlePlan } from "./balances";

export function ReportTab() {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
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
  const fmt = (v: number) => formatMoney(Math.round(v), cur, { compact: v >= 100000 * 100 });

  const aiCard = (
    <Card className="gap-3 p-4 print:hidden" data-tour="trip-ai-chat">
      <h2 className="flex items-center gap-2 font-heading text-lg font-bold">
        <Sparkles className="size-4 text-primary-text" /> Ask AI about this trip
      </h2>
      <AiChat
        storageKey={`trip:${trip.id}`}
        context={tripContextText({ trip, members: ctx.members, stops: ctx.stops, legs: ctx.legs, expenses: ctx.expenses, report, meId: ctx.me?.id ?? null })}
        starters={["Who should pay whom, and why?", "What did we spend most on?", "What should we do in our next stop?", "Are we on budget?"]}
        privacy="Sends this trip's route, people's names, expenses and balances (no phone numbers, UPI IDs or chat messages) with your recent questions."
      />
    </Card>
  );

  if (!report || report.expenseCount === 0)
    return (
      <div className="mx-auto max-w-2xl space-y-4 pt-6">
        <EmptyState icon={BarChart3} title="No spending to analyse yet">Charts and the final settlement appear once expenses are added.</EmptyState>
        {aiCard}
      </div>
    );

  const people = report.perPerson.map((p) => ({ ...p, name: name(p.memberId), color: ctx.memberById.get(p.memberId)?.color ?? "#888" }));
  const catData = report.byCategory.map((c) => ({ ...c, label: CATEGORY_META[c.category as Category]?.label ?? c.category, color: CATEGORY_META[c.category as Category]?.color ?? "#94a3b8" }));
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

  const avg = Math.round(report.total / Math.max(1, people.length));
  const maxPC = Math.max(1, ...people.map((p) => Math.max(p.paid, p.consumed)));
  const late = ctx.members.filter((m) => (m.periods[0]?.joinedAt ?? 0) >= Date.parse(trip.startDate) + 86_400_000 * 1.5);
  // Recap sentence: every number comes from the money engine, not from a language model.
  const recap = [
    report.priciestDay && `Day ${dayNum(report.priciestDay, trip.startDate)} was the priciest${report.biggestExpense ? ` (${report.biggestExpense.title}, ${formatMoney(report.biggestExpense.amount, cur)})` : ""}.`,
    topSpender && `${topSpender.name} paid the most: ${formatMoney(topSpender.paid, cur)}.`,
    late.length > 0 && `${late.map((m) => m.name).join(" and ")} joined later and only paid for what they were there for.`,
    `Settling takes ${report.transfers.length} payment${report.transfers.length === 1 ? "" : "s"} instead of ${Math.max(report.unsimplifiedCount, report.transfers.length)}.`,
  ].filter(Boolean).join(" ");
  const tooltip = { contentStyle: { borderRadius: 8, fontSize: 12, border: "2px solid var(--ink)", background: "var(--card)", color: "var(--card-foreground)" }, cursor: { fill: "var(--muted)" } };

  return (
    <div className="space-y-4 print:space-y-2">
      {!ctx.closed && (
        <div className="flex flex-wrap items-center gap-3 rounded-[10px] border-2 border-dashed border-ink bg-card p-3 print:hidden">
          <Flag className="size-5 text-primary-text" />
          <p className="min-w-52 flex-1 text-sm">
            This is a live preview. {ctx.isAdmin ? "When the trip is over, close it to lock expenses and publish the final settlement." : "An admin closes the trip at the end to lock the final settlement."}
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
                {ctx.closed ? "Trip closed" : "So far"} · {days} day{days === 1 ? "" : "s"}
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
              Total trip cost · <b><Money minor={avg} currency={cur} /></b> avg per person · <Money minor={Math.round(report.total / days)} currency={cur} /> per day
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
          <Card className="gap-2">
            <h2 className="px-(--card-spacing) font-heading text-base font-bold">By category</h2>
            <div className="flex items-center gap-4 px-(--card-spacing)">
              <div className="relative size-36 shrink-0">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={catData} dataKey="amount" nameKey="label" innerRadius="60%" outerRadius="100%" stroke="var(--card)" strokeWidth={2}>
                      {catData.map((c) => (
                        <Cell key={c.category} fill={c.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => formatMoney(Number(v), cur)} {...tooltip} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                  <div>
                    <p className="text-[9px] font-semibold text-muted-foreground uppercase">Total</p>
                    <p className="text-sm font-bold tabular"><Money minor={report.total} currency={cur} /></p>
                  </div>
                </div>
              </div>
              <ul className="min-w-0 flex-1 space-y-2">
                {catData.map((c) => {
                  const M = CATEGORY_META[c.category as Category] ?? CATEGORY_META.other;
                  return (
                    <li key={c.category} className="flex items-center gap-2 text-sm">
                      <M.icon className="size-4 shrink-0" style={{ color: M.color }} />
                      <span className="min-w-0 flex-1 truncate">{c.label}</span>
                      <span className="text-right">
                        <Money minor={c.amount} currency={cur} className="block font-bold" />
                        <span className="text-[11px] text-muted-foreground">{Math.round((c.amount / report.total) * 100)}%</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </Card>

          <Card className="gap-2">
            <h2 className="px-(--card-spacing) font-heading text-base font-bold">Day-wise spending</h2>
            <div className="h-56 px-2">
              <ResponsiveContainer>
                <ComposedChart data={dayData} margin={{ left: 0, right: 0, top: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="short" tickLine={false} axisLine={false} fontSize={11} tick={{ fill: "var(--muted-foreground)" }} />
                  <YAxis yAxisId="l" tickFormatter={fmt} tickLine={false} axisLine={false} fontSize={10} width={56} tick={{ fill: "var(--muted-foreground)" }} />
                  <YAxis yAxisId="r" orientation="right" hide />
                  <Tooltip formatter={(v) => formatMoney(Number(v), cur)} labelFormatter={(l, p) => `${p?.[0]?.payload?.label ?? l} · ${p?.[0]?.payload?.day ?? ""}`} {...tooltip} />
                  <Bar yAxisId="l" dataKey="amount" name="Spent that day" fill="var(--chart-1)" stroke="var(--ink)" strokeWidth={1.5} radius={[4, 4, 0, 0]} />
                  <Line yAxisId="r" dataKey="cumulative" name="Running total" stroke="var(--chart-3)" strokeWidth={2} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <p className="flex gap-4 px-(--card-spacing) text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm border border-ink bg-chart-1" /> Spent that day</span>
              <span className="flex items-center gap-1"><span className="h-0.5 w-3 bg-chart-3" /> Running total</span>
            </p>
          </Card>
        </div>

        {/* column 3: paid vs consumed + settle */}
        <div className="space-y-4">
          <Card className="gap-2">
            <h2 className="px-(--card-spacing) font-heading text-base font-bold">Paid vs consumed</h2>
            <ul className="space-y-2.5 px-(--card-spacing)">
              {people.map((p) => (
                <li key={p.memberId} className="flex items-center gap-2.5">
                  <Avatar name={p.name} color={p.color} size={26} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="h-2.5 rounded-full bg-chart-1" style={{ width: `${(p.paid / maxPC) * 100}%`, minWidth: p.paid ? 4 : 0 }} />
                      <Money minor={p.paid} currency={cur} className="text-[11px] text-muted-foreground" />
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="h-2.5 rounded-full bg-chart-2" style={{ width: `${(p.consumed / maxPC) * 100}%`, minWidth: p.consumed ? 4 : 0 }} />
                      <Money minor={p.consumed} currency={cur} className="text-[11px] text-muted-foreground" />
                    </div>
                  </div>
                  <Money minor={p.net} currency={cur} sign colored className="w-20 text-right text-xs font-bold" />
                </li>
              ))}
            </ul>
            <p className="flex gap-4 px-(--card-spacing) text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1"><span className="size-2.5 rounded-full bg-chart-1" /> Paid</span>
              <span className="flex items-center gap-1"><span className="size-2.5 rounded-full bg-chart-2" /> Consumed (share)</span>
            </p>
          </Card>

          <SettlePlan transfers={report.transfers} />
        </div>
      </div>

      <Card className="gap-2">
        <h2 className="flex items-center gap-2 px-(--card-spacing) font-heading text-base font-bold">
          <Trophy className="size-4 text-cat-food" /> Trip highlights
        </h2>
        <ul className="grid gap-2 px-(--card-spacing) text-sm sm:grid-cols-2 lg:grid-cols-3">
          {report.biggestExpense && (
            <li>Biggest expense: <b>{report.biggestExpense.title}</b> (<Money minor={report.biggestExpense.amount} currency={cur} />)</li>
          )}
          {report.topCategory && <li>Most spent on: <b>{CATEGORY_META[report.topCategory as Category]?.label}</b></li>}
          {report.priciestDay && <li>Priciest day: <b>Day {dayNum(report.priciestDay, trip.startDate)}</b></li>}
          {topSpender && <li>Paid the most: <b>{topSpender.name}</b> (<Money minor={topSpender.paid} currency={cur} />)</li>}
          <li>{report.expenseCount} expenses logged by the group</li>
          <li>Settling takes {report.transfers.length} payment{report.transfers.length === 1 ? "" : "s"} instead of {Math.max(report.unsimplifiedCount, report.transfers.length)}</li>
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
                  <td className="py-2 text-right tabular"><Money minor={p.paid} currency={cur} /></td>
                  <td className="py-2 text-right tabular"><Money minor={p.consumed} currency={cur} /></td>
                  <td className="py-2 text-right font-bold tabular"><Money minor={p.net} currency={cur} sign colored /></td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t font-bold">
              <tr>
                <td className="py-2">Total</td>
                <td className="py-2 text-right tabular"><Money minor={report.total} currency={cur} /></td>
                <td className="py-2 text-right tabular"><Money minor={people.reduce((s, p) => s + p.consumed, 0)} currency={cur} /></td>
                <td className="py-2 text-right text-muted-foreground tabular"><Money minor={people.reduce((s, p) => s + p.net, 0)} currency={cur} /></td>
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
              <div className={report.total > trip.budget ? "h-full bg-negative" : "h-full bg-primary"} style={{ width: `${Math.min(100, (report.total / trip.budget) * 100)}%` }} />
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
            <DialogDescription>Expenses get locked and everyone sees the final settlement. You can reopen the trip later from People &amp; settings.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              onClick={async () => {
                try {
                  await closeTrip(trip, ctx.actor);
                  toast.success("Trip closed. Here's the final settlement.");
                  setConfirm(false);
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              Close trip
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function dayNum(day: string, start: string) {
  return Math.round((Date.parse(day) - Date.parse(start)) / 86_400_000) + 1;
}

/** Admin publishes a read-only snapshot of this summary at /r/{id} for people without the app. */
function PublicLink({ report }: { report: TripReport }) {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
  const [busy, setBusy] = useState(false);
  const url = trip.publicReportId && typeof window !== "undefined" ? `${window.location.origin}/r/${trip.publicReportId}` : null;
  const publish = async () => {
    setBusy(true);
    try {
      const id = await publishReport(trip, {
        tripName: trip.name,
        emoji: trip.coverEmoji ?? "🧳",
        startDate: trip.startDate,
        endDate: trip.endDate,
        route: ctx.stops.map((s) => s.name),
        currency: ctx.currency,
        closed: ctx.closed,
        members: ctx.members.map((m) => ({ id: m.id, name: m.name, color: m.color })),
        report: JSON.parse(JSON.stringify(report)),
        publishedBy: ctx.actor.name,
      });
      const link = `${window.location.origin}/r/${id}`;
      await navigator.clipboard.writeText(link).catch(() => {});
      toast.success(trip.publicReportId ? "Read-only link updated with the latest numbers (copied)" : "Read-only link created and copied");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant="outline" onClick={publish} disabled={busy}>
        <Link2 /> {url ? "Update read-only link" : "Read-only link"}
      </Button>
      {url && (
        <>
          <Button variant="ghost" nativeButton={false} render={<a href={url} target="_blank" rel="noreferrer" />}>
            Open link
          </Button>
          <Button variant="ghost" onClick={() => unpublishReport(trip).then(() => toast.success("Link removed. It no longer opens."), (e) => toast.error(String(e?.message ?? e)))}>
            Remove link
          </Button>
        </>
      )}
    </>
  );
}
