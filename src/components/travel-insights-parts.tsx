"use client";

import Link from "next/link";
import type { Ref } from "react";
import {
  Lightbulb,
  MapPinned,
  NotebookPen,
  type LucideIcon,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Money, Spinner } from "@/components/bits";
import { categoryMeta } from "@/lib/labels";
import type { Insights, TripStat } from "@/lib/insights";
import type { InsightsResult } from "@/lib/ai-client";
import { AiIcon } from "@/components/ai-icon";

const GENERATED_AT_FORMAT: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
};

/** Icon, colour and label for a category id (unknown ids fall back to "Other"). */

/** A headline number with its icon and label. */
export function Stat({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="rounded-[10px] border-2 border-ink bg-card p-3 shadow-btn" title={hint}>
      <Icon className="size-4 text-muted-foreground" />
      <p className="mt-1.5 font-heading text-xl font-bold tabular">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

/** "Where your money goes": your share by category, as bars. */
export function CategoryBreakdown({
  byCategory,
  currency,
}: {
  byCategory: Insights["byCategory"];
  currency: string;
}) {
  return (
    <Card className="gap-3 px-(--card-spacing)">
      <h2 className="font-heading text-base font-bold">Where your money goes</h2>
      <ul className="space-y-2.5">
        {byCategory.map((c) => {
          const M = categoryMeta(c.category);
          return (
            <li key={c.category} className="text-sm">
              <div className="flex items-center gap-2">
                <M.icon className="size-4" style={{ color: M.color }} />
                <span className="flex-1">{M.label}</span>
                <span className="text-xs text-muted-foreground">{c.pct}%</span>
                <Money
                  minor={c.amount}
                  currency={currency}
                  className="w-24 text-right font-semibold"
                />
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${c.pct}%`, background: M.color }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** "Trip by trip": each trip's share, length and main category, linking to its report. */
export function TripList({ trips }: { trips: TripStat[] }) {
  return (
    <Card className="gap-2 px-(--card-spacing)">
      <h2 className="font-heading text-base font-bold">Trip by trip</h2>
      <ul className="divide-y">
        {trips.map((t) => (
          <li key={t.id}>
            <Link
              href={`/trip/${t.id}?tab=report`}
              className="block rounded-[8px] py-2.5 hover:bg-muted/50"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-semibold">{t.name}</span>
                <Money minor={t.myShare} currency={t.currency} className="font-bold" />
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {t.route.join(" → ")} · {t.days} day{t.days === 1 ? "" : "s"} · {t.people} people ·{" "}
                <Money minor={t.perDay} currency={t.currency} />
                /day
                {t.byCategory[0] &&
                  ` · mostly ${categoryMeta(t.byCategory[0].category).label.toLowerCase()}`}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** The notes you wrote on payments, as chips. */
export function PaymentNotes({ notes }: { notes: string[] }) {
  return (
    <Card className="gap-2 px-(--card-spacing)">
      <h2 className="flex items-center gap-2 font-heading text-base font-bold">
        <NotebookPen className="size-4" /> Your payment notes
      </h2>
      <ul className="flex flex-wrap gap-1.5">
        {notes.map((n) => (
          <li key={n} className="rounded-full border-2 border-border px-2.5 py-0.5 text-xs">
            {n}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** The AI insights card: the ask button, its status, and the last saved answer. */
export function AiInsightsCard({
  ref,
  saved,
  asking,
  aiError,
  note,
  onAsk,
}: {
  ref: Ref<HTMLDivElement>;
  saved: { at: number; data: InsightsResult } | null;
  asking: boolean;
  aiError: string | null;
  note: string | null;
  onAsk: () => void;
}) {
  return (
    <Card className="scroll-mt-24 gap-4 px-(--card-spacing)" ref={ref}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-heading text-lg font-bold">
          <AiIcon className="size-6" /> AI insights
        </h2>
        <Button onClick={onAsk} disabled={asking}>
          {asking ? <Spinner /> : <Sparkles />} Show insights
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Sends only the totals above (no names, phone numbers or chats) and asks for suggestions. It
        runs only when you ask, and only again when your trips change.
      </p>
      {note && (
        <p className="rounded-[8px] border-2 border-border bg-muted/50 p-2 text-xs">{note}</p>
      )}
      {aiError && (
        <p className="rounded-[8px] border-2 border-destructive bg-destructive/10 p-2 text-sm text-destructive">
          {aiError}. Your numbers are unaffected; try again in a minute.
        </p>
      )}
      {asking && !saved && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner /> Reading your trips…
        </p>
      )}
      {!saved && !asking && !aiError && (
        <p className="rounded-[10px] border-2 border-dashed border-ink p-4 text-sm text-muted-foreground">
          Press “Show insights” for tips on spending smarter, a recap of your last trip and ideas
          for where to go next.
        </p>
      )}
      {saved && <AiAnswer at={saved.at} data={saved.data} />}
    </Card>
  );
}

/** The AI's summary, spending tips, last-trip recap and destination ideas. */
function AiAnswer({ at, data }: { at: number; data: InsightsResult }) {
  return (
    <div className="space-y-4" aria-live="polite">
      <p className="text-sm">{data.summary}</p>
      {data.spending.length > 0 && (
        <section>
          <h3 className="mb-1.5 flex items-center gap-1.5 text-sm font-bold">
            <Lightbulb className="size-4 text-warning" /> Spend smarter
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {data.spending.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </section>
      )}
      {data.lastTrip && (
        <section>
          <h3 className="mb-1 flex items-center gap-1.5 text-sm font-bold">
            <TrendingUp className="size-4 text-positive" /> Your last trip
          </h3>
          <p className="text-sm">{data.lastTrip}</p>
        </section>
      )}
      {data.nextTrips.length > 0 && (
        <section>
          <h3 className="mb-1.5 flex items-center gap-1.5 text-sm font-bold">
            <MapPinned className="size-4 text-primary-text" /> Where to go next
          </h3>
          <ul className="grid gap-2 sm:grid-cols-3">
            {data.nextTrips.map((t) => (
              <li key={t.place} className="rounded-[10px] border-2 border-ink bg-muted/40 p-2.5">
                <p className="text-sm font-bold">{t.place}</p>
                <p className="text-xs text-muted-foreground">{t.why}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-[11px] text-muted-foreground">
        Generated {new Date(at).toLocaleString("en-IN", GENERATED_AT_FORMAT)} · suggestions only,
        not financial advice
      </p>
    </div>
  );
}
