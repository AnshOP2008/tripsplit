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

  return <ReportView data={data} />;
}

function formatDay(dayKey: string): string {
  return new Date(dayKey + "T00:00:00").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

function personOf(data: PublicReport, memberId: string) {
  return data.members.find((member) => member.id === memberId);
}

function ReportView({ data }: { data: PublicReport }) {
  const report = data.report;
  const cur = data.currency;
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
        <PaidPanel data={data} />
        <SettlePanel data={data} />
        <CategoryPanel data={data} />
        <DayPanel data={data} />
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

function PaidPanel({ data }: { data: PublicReport }) {
  const report = data.report;
  const cur = data.currency;
  const maxPaidOrConsumed = Math.max(
    1,
    ...report.perPerson.map((entry) => Math.max(entry.paid, entry.consumed)),
  );
  return (
    <Panel title="Who paid vs. what they consumed">
      <ul className="space-y-3">
        {report.perPerson.map((entry) => {
          const member = personOf(data, entry.memberId);
          return (
            <li key={entry.memberId} className="space-y-1">
              <div className="flex items-center gap-2 text-sm">
                <Avatar name={member?.name ?? "?"} color={member?.color ?? "#888"} size={24} />
                <span className="min-w-0 flex-1 truncate font-semibold">{member?.name}</span>
                <Money minor={entry.net} currency={cur} sign colored className="font-bold" />
              </div>
              <Bar
                label="Paid"
                value={entry.paid}
                max={maxPaidOrConsumed}
                cur={cur}
                className="bg-positive"
              />
              <Bar
                label="Consumed"
                value={entry.consumed}
                max={maxPaidOrConsumed}
                cur={cur}
                className="bg-negative"
              />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function SettlePanel({ data }: { data: PublicReport }) {
  const report = data.report;
  const cur = data.currency;
  return (
    <Panel title="Settle up (fewest payments)">
      {report.transfers.length === 0 ? (
        <p className="text-sm font-semibold text-positive">Everyone is settled up.</p>
      ) : (
        <ul className="space-y-2">
          {report.transfers.map((transfer) => (
            <li
              key={`${transfer.from}-${transfer.to}`}
              className="flex items-center gap-2 rounded-[8px] border-2 border-ink p-2.5 text-sm"
            >
              <span className="font-semibold">{personOf(data, transfer.from)?.name}</span>
              <ArrowRight className="size-4 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate font-semibold">
                {personOf(data, transfer.to)?.name}
              </span>
              <Money minor={transfer.amount} currency={cur} className="font-bold" />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        {report.transfers.length} payment{report.transfers.length === 1 ? "" : "s"} instead of{" "}
        {Math.max(report.unsimplifiedCount, report.transfers.length)}.
      </p>
    </Panel>
  );
}

function CategoryPanel({ data }: { data: PublicReport }) {
  const report = data.report;
  const cur = data.currency;
  const maxCategoryAmount = Math.max(1, ...report.byCategory.map((row) => row.amount));
  return (
    <Panel title="By category">
      <ul className="space-y-2">
        {report.byCategory.map((row) => {
          const meta = categoryMeta(row.category);
          return (
            <li key={row.category} className="text-sm">
              <div className="flex justify-between">
                <span>{meta?.label ?? row.category}</span>
                <Money minor={row.amount} currency={cur} className="font-semibold" />
              </div>
              <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${(row.amount / maxCategoryAmount) * 100}%`,
                    background: meta?.color ?? "#94a3b8",
                  }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function DayPanel({ data }: { data: PublicReport }) {
  const report = data.report;
  const cur = data.currency;
  const maxDayAmount = Math.max(1, ...report.byDay.map((day) => day.amount));
  return (
    <Panel title="Day by day">
      <div className="flex h-40 items-end gap-1.5" role="img" aria-label="Spending per day">
        {report.byDay.map((entry) => (
          <div key={entry.day} className="flex flex-1 flex-col items-center gap-1">
            <div
              className="w-full rounded-t-[4px] border-2 border-b-0 border-ink bg-primary"
              style={{ height: `${Math.max(4, (entry.amount / maxDayAmount) * 120)}px` }}
              title={`${formatDay(entry.day)}: ${entry.amount}`}
            />
            <span className="text-[10px] text-muted-foreground">{formatDay(entry.day)}</span>
          </div>
        ))}
      </div>
      <ul className="mt-2 space-y-0.5 text-xs">
        {report.byDay.map((entry) => (
          <li key={entry.day} className="flex justify-between">
            <span>{formatDay(entry.day)}</span>
            <Money minor={entry.amount} currency={cur} />
          </li>
        ))}
      </ul>
    </Panel>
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
