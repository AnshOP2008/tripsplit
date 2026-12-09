"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Eye, SearchX, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, EmptyState, Logo, Money, ThemeToggle } from "@/components/bits";
import { loadPublicReport, type PublicReport } from "@/lib/db/public-report";
import { categoryMeta } from "@/lib/labels";

/** Read-only trip summary anyone with the link can open (no account, no app). */
export default function PublicReportClient() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<PublicReport | null | undefined>(undefined);
  const [error, setError] = useState(false);

  useEffect(() => {
    loadPublicReport(id).then(setData, () => setError(true));
  }, [id]);

  if (error) {
    return (
      <Centered>
        <EmptyState icon={WifiOff} title="Couldn't load this summary">
          Check your connection and try again.
        </EmptyState>
      </Centered>
    );
  }
  if (data === undefined) {
    return (
      <div
        className="mx-auto max-w-3xl space-y-4 p-4"
        aria-busy="true"
        aria-label="Loading summary"
      >
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-36" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (data === null) {
    return (
      <Centered>
        <EmptyState
          icon={SearchX}
          title="This link doesn't work any more"
          action={
            <Button nativeButton={false} render={<Link href="/" />}>
              Open TripSplit
            </Button>
          }
        >
          The trip admin removed it, or it was never published.
        </EmptyState>
      </Centered>
    );
  }

  const report = data.report;
  const cur = data.currency;
  const person = (mid: string) => data.members.find((m) => m.id === mid);
  const maxCategoryAmount = Math.max(1, ...report.byCategory.map((row) => row.amount));
  const maxDayAmount = Math.max(1, ...report.byDay.map((day) => day.amount));
  const maxPaidOrConsumed = Math.max(
    1,
    ...report.perPerson.map((entry) => Math.max(entry.paid, entry.consumed)),
  );
  const formatDay = (dayKey: string) =>
    new Date(dayKey + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });

  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-5 md:py-8">
      <header className="flex items-center justify-between gap-2">
        <Logo size={28} />
        <ThemeToggle />
      </header>
      <p className="flex items-center gap-2 rounded-[10px] border-2 border-dashed border-ink bg-card px-3 py-2 text-xs">
        <Eye className="size-4 shrink-0" /> Read-only summary shared by {data.publishedBy} · updated{" "}
        {new Date(data.publishedAt).toLocaleString("en-IN", {
          day: "numeric",
          month: "short",
          hour: "numeric",
          minute: "2-digit",
        })}
        {data.closed ? " · final" : " · trip still going"}
      </p>

      <section className="rounded-[12px] border-2 border-ink bg-primary p-5 text-primary-foreground shadow-card">
        <p className="text-sm font-semibold">
          {data.emoji} {data.tripName} · {formatDay(data.startDate)} – {formatDay(data.endDate)}
        </p>
        <p className="money-big mt-2 text-[40px]">
          <Money minor={report.total} currency={cur} />
        </p>
        <p className="mt-1 text-[13px]">
          Total trip cost · {report.expenseCount} expenses · {data.members.length} people
        </p>
        {data.route.length > 0 && (
          <p className="mt-2 text-[13px] font-semibold">{data.route.join(" → ")}</p>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 *:min-w-0 md:grid-cols-2">
        <Panel title="Who paid vs. what they consumed">
          <ul className="space-y-3">
            {report.perPerson.map((p) => {
              const m = person(p.memberId);
              return (
                <li key={p.memberId} className="space-y-1">
                  <div className="flex items-center gap-2 text-sm">
                    <Avatar name={m?.name ?? "?"} color={m?.color ?? "#888"} size={24} />
                    <span className="min-w-0 flex-1 truncate font-semibold">{m?.name}</span>
                    <Money minor={p.net} currency={cur} sign colored className="font-bold" />
                  </div>
                  <Bar
                    label="Paid"
                    value={p.paid}
                    max={maxPaidOrConsumed}
                    cur={cur}
                    className="bg-positive"
                  />
                  <Bar
                    label="Consumed"
                    value={p.consumed}
                    max={maxPaidOrConsumed}
                    cur={cur}
                    className="bg-negative"
                  />
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title="Settle up (fewest payments)">
          {report.transfers.length === 0 ? (
            <p className="text-sm font-semibold text-positive">Everyone is settled up.</p>
          ) : (
            <ul className="space-y-2">
              {report.transfers.map((t) => (
                <li
                  key={`${t.from}-${t.to}`}
                  className="flex items-center gap-2 rounded-[8px] border-2 border-ink p-2.5 text-sm"
                >
                  <span className="font-semibold">{person(t.from)?.name}</span>
                  <ArrowRight className="size-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate font-semibold">
                    {person(t.to)?.name}
                  </span>
                  <Money minor={t.amount} currency={cur} className="font-bold" />
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            {report.transfers.length} payment{report.transfers.length === 1 ? "" : "s"} instead of{" "}
            {Math.max(report.unsimplifiedCount, report.transfers.length)}.
          </p>
        </Panel>

        <Panel title="By category">
          <ul className="space-y-2">
            {report.byCategory.map((c) => {
              const meta = categoryMeta(c.category);
              return (
                <li key={c.category} className="text-sm">
                  <div className="flex justify-between">
                    <span>{meta?.label ?? c.category}</span>
                    <Money minor={c.amount} currency={cur} className="font-semibold" />
                  </div>
                  <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${(c.amount / maxCategoryAmount) * 100}%`,
                        background: meta?.color ?? "#94a3b8",
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title="Day by day">
          <div className="flex h-40 items-end gap-1.5" role="img" aria-label="Spending per day">
            {report.byDay.map((d) => (
              <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
                <div
                  className="w-full rounded-t-[4px] border-2 border-b-0 border-ink bg-primary"
                  style={{ height: `${Math.max(4, (d.amount / maxDayAmount) * 120)}px` }}
                  title={`${formatDay(d.day)}: ${d.amount}`}
                />
                <span className="text-[10px] text-muted-foreground">{formatDay(d.day)}</span>
              </div>
            ))}
          </div>
          <ul className="mt-2 space-y-0.5 text-xs">
            {report.byDay.map((d) => (
              <li key={d.day} className="flex justify-between">
                <span>{formatDay(d.day)}</span>
                <Money minor={d.amount} currency={cur} />
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <p className="text-center text-xs text-muted-foreground">
        Made with TripSplit: plan a multi-stop trip, split costs fairly, settle with the fewest
        payments.{" "}
        <Link href="/" className="font-semibold underline">
          Plan your own trip
        </Link>
      </p>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[12px] border-2 border-ink bg-card p-4 shadow-card">
      <h2 className="mb-3 font-heading text-base font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Bar({
  label,
  value,
  max,
  cur,
  className,
}: {
  label: string;
  value: number;
  max: number;
  cur: string;
  className: string;
}) {
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <span className="w-16 text-muted-foreground">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
        <div
          className={`h-full rounded-full ${className}`}
          style={{ width: `${(value / max) * 100}%` }}
        />
      </div>
      <Money minor={value} currency={cur} className="w-20 text-right" />
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex min-h-dvh max-w-md items-center px-4">{children}</div>;
}
