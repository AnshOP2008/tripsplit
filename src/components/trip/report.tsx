"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3, Copy, Download, Flag, Lock, Printer, Sparkles, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, Money } from "@/components/bits";
import { buildReport, formatMoney, type TripReport } from "@/lib/money";
import { CATEGORY_META } from "@/lib/labels";
import type { Category } from "@/lib/domain";
import { closeTrip } from "@/lib/db/ops";
import { downloadCsv, settlementText } from "@/lib/export";
import { useTripCtx } from "./context";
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

  if (!report || report.expenseCount === 0)
    return <EmptyState icon={BarChart3} title="No spending to analyse yet">Charts and the final settlement appear once expenses are added.</EmptyState>;

  const people = report.perPerson.map((p) => ({ ...p, name: name(p.memberId), color: ctx.memberById.get(p.memberId)?.color ?? "#888" }));
  const catData = report.byCategory.map((c) => ({ ...c, label: CATEGORY_META[c.category as Category]?.label ?? c.category, color: CATEGORY_META[c.category as Category]?.color ?? "#94a3b8" }));
  const dayData = report.byDay.map((d, i) => ({ ...d, label: `Day ${dayNum(d.day, trip.startDate)}`, idx: i }));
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

  return (
    <div className="space-y-4 print:space-y-2">
      {!ctx.closed ? (
        <Card className="flex-row flex-wrap items-center gap-3 border-dashed p-4 print:hidden">
          <Flag className="size-5 text-primary" />
          <p className="flex-1 text-sm">
            This is a live preview. {ctx.isAdmin ? "When the trip is over, close it to lock expenses and publish the final settlement." : "An admin closes the trip at the end to lock the final settlement."}
          </p>
          {ctx.isAdmin && <Button onClick={() => setConfirm(true)}>Close trip & settle</Button>}
        </Card>
      ) : (
        <Card className="flex-row items-center gap-3 bg-primary/5 p-4">
          <Lock className="size-5 text-primary" />
          <p className="text-sm">Trip closed. This is the final analysis and settlement.</p>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Total trip cost" value={<Money minor={report.total} currency={cur} />} />
        <Stat label="Per person (avg)" value={<Money minor={Math.round(report.total / Math.max(1, people.length))} currency={cur} />} />
        <Stat label="Per day (avg)" value={<Money minor={Math.round(report.total / days)} currency={cur} />} />
        <Stat label="Payments to settle" value={<span>{report.transfers.length} <span className="text-sm font-normal text-muted-foreground">instead of {Math.max(report.unsimplifiedCount, report.transfers.length)}</span></span>} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-2 p-4">
          <h2 className="font-medium">Paid vs. actually consumed</h2>
          <p className="text-xs text-muted-foreground">Green above blue = paid for others. Blue above green = others covered them.</p>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={people} margin={{ left: 8, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickFormatter={fmt} tickLine={false} axisLine={false} fontSize={11} width={70} />
                <Tooltip formatter={(v) => formatMoney(Number(v), cur)} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="paid" name="Paid" fill="var(--positive)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="consumed" name="Consumed (share)" fill="var(--primary)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="gap-2 p-4">
          <h2 className="font-medium">By category</h2>
          <div className="flex flex-col items-center gap-4 sm:flex-row">
            <div className="h-56 w-full sm:w-1/2">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={catData} dataKey="amount" nameKey="label" innerRadius="55%" outerRadius="90%" paddingAngle={2}>
                    {catData.map((c) => (
                      <Cell key={c.category} fill={c.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => formatMoney(Number(v), cur)} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="w-full space-y-1.5 sm:w-1/2">
              {catData.map((c) => (
                <li key={c.category} className="flex items-center gap-2 text-sm">
                  <span className="size-2.5 rounded-full" style={{ background: c.color }} />
                  <span className="flex-1">{c.label}</span>
                  <Money minor={c.amount} currency={cur} className="font-medium" />
                  <span className="w-10 text-right text-xs text-muted-foreground">{Math.round((c.amount / report.total) * 100)}%</span>
                </li>
              ))}
            </ul>
          </div>
        </Card>

        <Card className="gap-2 p-4 lg:col-span-2">
          <h2 className="font-medium">Day-wise spending</h2>
          <div className="h-64">
            <ResponsiveContainer>
              <ComposedChart data={dayData} margin={{ left: 8, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis yAxisId="l" tickFormatter={fmt} tickLine={false} axisLine={false} fontSize={11} width={70} />
                <YAxis yAxisId="r" orientation="right" tickFormatter={fmt} tickLine={false} axisLine={false} fontSize={11} width={70} />
                <Tooltip formatter={(v) => formatMoney(Number(v), cur)} labelFormatter={(l, p) => `${l} · ${p?.[0]?.payload?.day ?? ""}`} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="l" dataKey="amount" name="Spent that day" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                <Line yAxisId="r" dataKey="cumulative" name="Running total" stroke="var(--negative)" strokeWidth={2} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-2 p-4">
          <h2 className="font-medium">Per person</h2>
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1 text-left font-normal">Person</th>
                <th className="py-1 text-right font-normal">Paid</th>
                <th className="py-1 text-right font-normal">Consumed</th>
                <th className="py-1 text-right font-normal">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {people.map((p) => (
                <tr key={p.memberId}>
                  <td className="py-2">{p.name}</td>
                  <td className="py-2 text-right tabular"><Money minor={p.paid} currency={cur} /></td>
                  <td className="py-2 text-right tabular"><Money minor={p.consumed} currency={cur} /></td>
                  <td className="py-2 text-right font-medium tabular"><Money minor={p.net} currency={cur} sign colored /></td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t font-medium">
              <tr>
                <td className="py-2">Total</td>
                <td className="py-2 text-right tabular"><Money minor={report.total} currency={cur} /></td>
                <td className="py-2 text-right tabular"><Money minor={people.reduce((s, p) => s + p.consumed, 0)} currency={cur} /></td>
                <td className="py-2 text-right tabular text-muted-foreground"><Money minor={people.reduce((s, p) => s + p.net, 0)} currency={cur} /></td>
              </tr>
            </tfoot>
          </table>
          {trip.budget ? (
            <div className="mt-2 space-y-1">
              <div className="flex justify-between text-xs">
                <span>Budget used</span>
                <span>
                  <Money minor={report.total} currency={cur} /> / <Money minor={trip.budget} currency={cur} />
                </span>
              </div>
              <div className="h-2 rounded-full bg-muted">
                <div className={report.total > trip.budget ? "h-full rounded-full bg-negative" : "h-full rounded-full bg-primary"} style={{ width: `${Math.min(100, (report.total / trip.budget) * 100)}%` }} />
              </div>
            </div>
          ) : null}
        </Card>

        <SettlePlan transfers={report.transfers} />
      </div>

      <Card className="gap-2 p-4">
        <h2 className="flex items-center gap-2 font-medium">
          <Sparkles className="size-4 text-primary" /> Trip highlights
        </h2>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {report.biggestExpense && (
            <li>💸 Biggest expense: <b>{report.biggestExpense.title}</b> (<Money minor={report.biggestExpense.amount} currency={cur} />)</li>
          )}
          {report.topCategory && <li>🏷️ Most spent on: <b>{CATEGORY_META[report.topCategory as Category]?.label}</b></li>}
          {report.priciestDay && <li>📅 Priciest day: <b>Day {dayNum(report.priciestDay, trip.startDate)}</b></li>}
          {topSpender && (
            <li>
              <Trophy className="mr-1 inline size-4 text-amber-500" />Paid the most: <b>{topSpender.name}</b> (<Money minor={topSpender.paid} currency={cur} />)
            </li>
          )}
          <li>🧾 {report.expenseCount} expenses logged by the group</li>
          <li>🤝 Settling takes {report.transfers.length} payment{report.transfers.length === 1 ? "" : "s"}</li>
        </ul>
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
      </div>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Close “{trip.name}”?</DialogTitle>
            <DialogDescription>Expenses get locked and everyone sees the final settlement. You can reopen the trip later from People → Trip settings.</DialogDescription>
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

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Card className="gap-1 p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular">{value}</p>
    </Card>
  );
}

function dayNum(day: string, start: string) {
  return Math.round((Date.parse(day) - Date.parse(start)) / 86_400_000) + 1;
}
