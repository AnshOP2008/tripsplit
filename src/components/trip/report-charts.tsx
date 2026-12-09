"use client";

import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "@/components/ui/card";
import { Avatar, Money } from "@/components/bits";
import { formatMoney, type TripReport } from "@/lib/money";
import { categoryMeta } from "@/lib/labels";

/** One person's row in the report, with the display name and avatar colour attached. */
export type ReportPerson = TripReport["perPerson"][number] & { name: string; color: string };
/** One category slice, labelled and coloured for the charts. */
export type ReportCategory = TripReport["byCategory"][number] & { label: string; color: string };
/** One trip day, with the long ("Day 3") and short ("D3") axis labels. */
export type ReportDay = TripReport["byDay"][number] & { label: string; short: string; idx: number };

/** Axis ticks switch to compact money ("₹1.2L") from this amount, in minor units. */
const COMPACT_AXIS_FROM_MINOR = 100000 * 100;
/** Bars this thin (px) still show for a non-zero amount. */
const MIN_BAR_WIDTH_PX = 4;

/** Shared Recharts tooltip styling that follows the app theme. */
const CHART_TOOLTIP = {
  contentStyle: {
    borderRadius: 8,
    fontSize: 12,
    border: "2px solid var(--ink)",
    background: "var(--card)",
    color: "var(--card-foreground)",
  },
  cursor: { fill: "var(--muted)" },
};

/** Donut of spending per category, with a legend showing each amount and share. */
export function CategoryCard({
  catData,
  total,
  cur,
}: {
  catData: ReportCategory[];
  total: number;
  cur: string;
}) {
  return (
    <Card className="gap-2">
      <h2 className="px-(--card-spacing) font-heading text-base font-bold">By category</h2>
      <div className="flex items-center gap-4 px-(--card-spacing)">
        <div className="relative size-36 shrink-0">
          <ResponsiveContainer>
            <PieChart>
              <Pie
                data={catData}
                dataKey="amount"
                nameKey="label"
                innerRadius="60%"
                outerRadius="100%"
                stroke="var(--card)"
                strokeWidth={2}
              >
                {catData.map((c) => (
                  <Cell key={c.category} fill={c.color} />
                ))}
              </Pie>
              <Tooltip formatter={(v) => formatMoney(Number(v), cur)} {...CHART_TOOLTIP} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
            <div>
              <p className="text-[9px] font-semibold text-muted-foreground uppercase">Total</p>
              <p className="text-sm font-bold tabular">
                <Money minor={total} currency={cur} />
              </p>
            </div>
          </div>
        </div>
        <ul className="min-w-0 flex-1 space-y-2">
          {catData.map((c) => {
            const M = categoryMeta(c.category);
            return (
              <li key={c.category} className="flex items-center gap-2 text-sm">
                <M.icon className="size-4 shrink-0" style={{ color: M.color }} />
                <span className="min-w-0 flex-1 truncate">{c.label}</span>
                <span className="text-right">
                  <Money minor={c.amount} currency={cur} className="block font-bold" />
                  <span className="text-[11px] text-muted-foreground">
                    {Math.round((c.amount / total) * 100)}%
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}

/** Bars for each day's spending with a running-total line on top. */
export function DayChartCard({ dayData, cur }: { dayData: ReportDay[]; cur: string }) {
  const axisMoney = (v: number) =>
    formatMoney(Math.round(v), cur, { compact: v >= COMPACT_AXIS_FROM_MINOR });
  return (
    <Card className="gap-2">
      <h2 className="px-(--card-spacing) font-heading text-base font-bold">Day-wise spending</h2>
      <div className="h-56 px-2">
        <ResponsiveContainer>
          <ComposedChart data={dayData} margin={{ left: 0, right: 0, top: 8 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="short"
              tickLine={false}
              axisLine={false}
              fontSize={11}
              tick={{ fill: "var(--muted-foreground)" }}
            />
            <YAxis
              yAxisId="l"
              tickFormatter={axisMoney}
              tickLine={false}
              axisLine={false}
              fontSize={10}
              width={56}
              tick={{ fill: "var(--muted-foreground)" }}
            />
            <YAxis yAxisId="r" orientation="right" hide />
            <Tooltip
              formatter={(v) => formatMoney(Number(v), cur)}
              labelFormatter={(l, p) =>
                `${p?.[0]?.payload?.label ?? l} · ${p?.[0]?.payload?.day ?? ""}`
              }
              {...CHART_TOOLTIP}
            />
            <Bar
              yAxisId="l"
              dataKey="amount"
              name="Spent that day"
              fill="var(--chart-1)"
              stroke="var(--ink)"
              strokeWidth={1.5}
              radius={[4, 4, 0, 0]}
            />
            <Line
              yAxisId="r"
              dataKey="cumulative"
              name="Running total"
              stroke="var(--chart-3)"
              strokeWidth={2}
              dot={{ r: 3 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="flex gap-4 px-(--card-spacing) text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="size-2.5 rounded-sm border border-ink bg-chart-1" /> Spent that day
        </span>
        <span className="flex items-center gap-1">
          <span className="h-0.5 w-3 bg-chart-3" /> Running total
        </span>
      </p>
    </Card>
  );
}

/** Per person: what they paid against what they consumed, scaled to the largest amount, plus their net. */
export function PaidVsConsumedCard({ people, cur }: { people: ReportPerson[]; cur: string }) {
  const largest = Math.max(1, ...people.map((p) => Math.max(p.paid, p.consumed)));
  const bar = (amount: number) => ({
    width: `${(amount / largest) * 100}%`,
    minWidth: amount ? MIN_BAR_WIDTH_PX : 0,
  });
  return (
    <Card className="gap-2">
      <h2 className="px-(--card-spacing) font-heading text-base font-bold">Paid vs consumed</h2>
      <ul className="space-y-2.5 px-(--card-spacing)">
        {people.map((p) => (
          <li key={p.memberId} className="flex items-center gap-2.5">
            <Avatar name={p.name} color={p.color} size={26} />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <div className="h-2.5 rounded-full bg-chart-1" style={bar(p.paid)} />
                <Money
                  minor={p.paid}
                  currency={cur}
                  className="text-[11px] text-muted-foreground"
                />
              </div>
              <div className="flex items-center gap-2">
                <div className="h-2.5 rounded-full bg-chart-2" style={bar(p.consumed)} />
                <Money
                  minor={p.consumed}
                  currency={cur}
                  className="text-[11px] text-muted-foreground"
                />
              </div>
            </div>
            <Money
              minor={p.net}
              currency={cur}
              sign
              colored
              className="w-20 text-right text-xs font-bold"
            />
          </li>
        ))}
      </ul>
      <p className="flex gap-4 px-(--card-spacing) text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="size-2.5 rounded-full bg-chart-1" /> Paid
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2.5 rounded-full bg-chart-2" /> Consumed (share)
        </span>
      </p>
    </Card>
  );
}
