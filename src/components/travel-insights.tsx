"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CalendarDays, Lightbulb, MapPinned, MessageCircle, NotebookPen, PiggyBank, Plane, Sparkles, TrendingUp, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, Money, Spinner } from "@/components/bits";
import type { Category } from "@/lib/domain";
import { CATEGORY_META } from "@/lib/labels";
import { fromMinor } from "@/lib/money";
import { aiPayload, payloadHash } from "@/lib/insights";
import { fetchInsights, type InsightsResult } from "@/lib/ai-client";
import { useTravelInsights } from "@/lib/use-travel-insights";

const SAVED = "tripsplit:insights";
interface Saved {
  hash: string;
  at: number;
  source: string;
  data: InsightsResult;
}

/** Prompts about all your trips; each one opens the AI chat with it typed in. */
export const TRAVEL_PROMPTS = [
  "Give me insights on the travels I've done so far",
  "Where am I overspending across my trips?",
  "Plan a cheaper next trip for 4 people",
  "Recap my last trip",
  "What should I budget per day next time?",
];

/**
 * Spending insights across every trip on this device: exact numbers from the app, plus AI suggestions
 * only when asked (`autoRun` asks once on open, e.g. after tapping "Give me insights…").
 * `onAsk` opens the AI chat with a prompt; without it the chat prompts are hidden.
 */
export function TravelInsights({ uid, autoRun = false, onAsk }: { uid: string | null | undefined; autoRun?: boolean; onAsk?: (prompt: string) => void }) {
  const { ins, error } = useTravelInsights(uid);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [asking, setAsking] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const ran = useRef(false);
  const aiRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only available after mount
      setSaved(JSON.parse(localStorage.getItem(SAVED) ?? "null"));
    } catch {
      /* ignore */
    }
  }, []);

  const ask = async () => {
    if (!ins) return;
    const payload = aiPayload(ins, fromMinor);
    const hash = payloadHash(payload);
    setAiError(null);
    setNote(null);
    // Same numbers as last time: show the saved answer instead of spending AI tokens again.
    const prev = (() => {
      try {
        return JSON.parse(localStorage.getItem(SAVED) ?? "null") as Saved | null;
      } catch {
        return null;
      }
    })();
    if (prev?.hash === hash) {
      setSaved(prev);
      setNote("Nothing changed since your last insights, so these are the same (no new AI request).");
      return;
    }
    setAsking(true);
    try {
      const r = await fetchInsights(hash, payload);
      const s: Saved = { hash, at: Date.now(), source: r.source, data: r.data };
      localStorage.setItem(SAVED, JSON.stringify(s));
      setSaved(s);
    } catch (e) {
      setAiError(e instanceof Error ? e.message : "AI is busy right now");
    } finally {
      setAsking(false);
    }
  };

  // Opened from a "Give me insights…" prompt: ask once the numbers are loaded.
  useEffect(() => {
    if (!autoRun || ran.current || !ins || ins.trips.length === 0) return;
    ran.current = true;
    aiRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    void ask();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once when the data arrives
  }, [autoRun, ins]);

  const cur = ins?.currency ?? "INR";
  const pctVs = ins ? Math.round((ins.vsGroup - 1) * 100) : 0;

  if (error) return <EmptyState icon={TrendingUp} title="Couldn't load insights">{error}</EmptyState>;
  if (!ins)
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading insights">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-56" />
      </div>
    );
  if (ins.trips.length === 0)
    return (
      <EmptyState icon={Plane} title="No spending to analyse yet" action={<Button nativeButton={false} render={<Link href="/" />}>Go to your trips</Button>}>
        Insights appear once a trip on this device has expenses you were part of.
      </EmptyState>
    );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon={Plane} label="Trips" value={String(ins.trips.length)} />
        <Stat icon={PiggyBank} label="Your total share" value={<Money minor={ins.totalShare} currency={cur} />} />
        <Stat icon={CalendarDays} label="You spend per day" value={<Money minor={ins.avgPerDay} currency={cur} />} />
        <Stat icon={Users} label="vs. your groups" value={pctVs === 0 ? "Average" : `${Math.abs(pctVs)}% ${pctVs > 0 ? "above" : "below"}`} hint="Your share compared with the average member" />
      </div>

      <div className="grid grid-cols-1 gap-4 *:min-w-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="space-y-4">
          <Card className="gap-3 px-(--card-spacing)">
            <h2 className="font-heading text-base font-bold">Where your money goes</h2>
            <ul className="space-y-2.5">
              {ins.byCategory.map((c) => {
                const M = CATEGORY_META[c.category as Category] ?? CATEGORY_META.other;
                return (
                  <li key={c.category} className="text-sm">
                    <div className="flex items-center gap-2">
                      <M.icon className="size-4" style={{ color: M.color }} />
                      <span className="flex-1">{M.label}</span>
                      <span className="text-xs text-muted-foreground">{c.pct}%</span>
                      <Money minor={c.amount} currency={cur} className="w-24 text-right font-semibold" />
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full" style={{ width: `${c.pct}%`, background: M.color }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card className="gap-2 px-(--card-spacing)">
            <h2 className="font-heading text-base font-bold">Trip by trip</h2>
            <ul className="divide-y">
              {ins.trips.map((t) => (
                <li key={t.id}>
                  <Link href={`/trip/${t.id}?tab=report`} className="block rounded-[8px] py-2.5 hover:bg-muted/50">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{t.name}</span>
                      <Money minor={t.myShare} currency={t.currency} className="font-bold" />
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {t.route.join(" → ")} · {t.days} day{t.days === 1 ? "" : "s"} · {t.people} people · <Money minor={t.perDay} currency={t.currency} />/day
                      {t.byCategory[0] && ` · mostly ${CATEGORY_META[t.byCategory[0].category as Category]?.label.toLowerCase() ?? t.byCategory[0].category}`}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>

          {ins.notes.length > 0 && (
            <Card className="gap-2 px-(--card-spacing)">
              <h2 className="flex items-center gap-2 font-heading text-base font-bold">
                <NotebookPen className="size-4" /> Your payment notes
              </h2>
              <ul className="flex flex-wrap gap-1.5">
                {ins.notes.map((n) => (
                  <li key={n} className="rounded-full border-2 border-border px-2.5 py-0.5 text-xs">
                    {n}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <Card className="scroll-mt-24 gap-4 px-(--card-spacing)" ref={aiRef}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-heading text-lg font-bold">
              <Sparkles className="size-5 text-primary-text" /> AI insights
            </h2>
            <Button onClick={ask} disabled={asking}>
              {asking ? <Spinner /> : <Sparkles />} Show insights
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Sends only the totals above (no names, phone numbers or chats) and asks for suggestions. It runs only when you ask, and only again when your trips change.</p>
          {note && <p className="rounded-[8px] border-2 border-border bg-muted/50 p-2 text-xs">{note}</p>}
          {aiError && <p className="rounded-[8px] border-2 border-destructive bg-destructive/10 p-2 text-sm text-destructive">{aiError}. Your numbers are unaffected; try again in a minute.</p>}
          {asking && !saved && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner /> Reading your trips…
            </p>
          )}
          {!saved && !asking && !aiError && <p className="rounded-[10px] border-2 border-dashed border-ink p-4 text-sm text-muted-foreground">Press “Show insights” for tips on spending smarter, a recap of your last trip and ideas for where to go next.</p>}
          {saved && (
            <div className="space-y-4" aria-live="polite">
              <p className="text-sm">{saved.data.summary}</p>
              {saved.data.spending.length > 0 && (
                <section>
                  <h3 className="mb-1.5 flex items-center gap-1.5 text-sm font-bold">
                    <Lightbulb className="size-4 text-warning" /> Spend smarter
                  </h3>
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {saved.data.spending.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </section>
              )}
              {saved.data.lastTrip && (
                <section>
                  <h3 className="mb-1 flex items-center gap-1.5 text-sm font-bold">
                    <TrendingUp className="size-4 text-positive" /> Your last trip
                  </h3>
                  <p className="text-sm">{saved.data.lastTrip}</p>
                </section>
              )}
              {saved.data.nextTrips.length > 0 && (
                <section>
                  <h3 className="mb-1.5 flex items-center gap-1.5 text-sm font-bold">
                    <MapPinned className="size-4 text-primary-text" /> Where to go next
                  </h3>
                  <ul className="grid gap-2 sm:grid-cols-3">
                    {saved.data.nextTrips.map((t) => (
                      <li key={t.place} className="rounded-[10px] border-2 border-ink bg-muted/40 p-2.5">
                        <p className="text-sm font-bold">{t.place}</p>
                        <p className="text-xs text-muted-foreground">{t.why}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <p className="text-[11px] text-muted-foreground">
                Generated {new Date(saved.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · suggestions only, not financial advice
              </p>
            </div>
          )}
        </Card>
      </div>

      {onAsk && (
        <Card className="gap-3 p-4">
          <h2 className="flex items-center gap-2 font-heading text-lg font-bold">
            <MessageCircle className="size-4 text-primary-text" /> Chat with AI about your trips
          </h2>
          <p className="text-xs text-muted-foreground">Pick a question to open it in the AI chat.</p>
          <PromptChips prompts={TRAVEL_PROMPTS.slice(1)} onPick={onAsk} />
        </Card>
      )}
    </div>
  );
}

/** Suggested AI prompts as tappable chips. */
export function PromptChips({ prompts, onPick }: { prompts: string[]; onPick: (p: string) => void }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Suggested questions for the AI">
      {prompts.map((p) => (
        <li key={p}>
          <button onClick={() => onPick(p)} className="rounded-full border-2 border-ink bg-card px-3 py-1.5 text-left text-xs font-semibold shadow-btn transition-transform duration-100 hover:-translate-y-px hover:bg-muted active:translate-y-0">
            {p}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Stat({ icon: Icon, label, value, hint }: { icon: typeof Plane; label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-[10px] border-2 border-ink bg-card p-3 shadow-btn" title={hint}>
      <Icon className="size-4 text-muted-foreground" />
      <p className="mt-1.5 font-heading text-xl font-bold tabular">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
