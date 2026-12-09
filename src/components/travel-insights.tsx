"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useStoredString, writeStored } from "@/lib/use-stored";
import { CalendarDays, PiggyBank, Plane, TrendingUp, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, Money } from "@/components/bits";
import { fromMinor } from "@/lib/money";
import { aiPayload, payloadHash } from "@/lib/insights";
import { fetchInsights, isInsightsResult, type InsightsResult } from "@/lib/ai-client";
import { isFiniteNumber, isRecord, isString, parseJson } from "@/lib/guards";
import { useTravelInsights } from "@/lib/use-travel-insights";
import { AiIcon } from "@/components/ai-icon";
import {
  AiInsightsCard,
  CategoryBreakdown,
  PaymentNotes,
  Stat,
  TripList,
} from "./travel-insights-parts";

/** localStorage key for the last AI answer on this device. */
const SAVED = "tripsplit:insights";
/** Currency shown when the trips use different currencies. */
const FALLBACK_CURRENCY = "INR";
/** Placeholder cards while the numbers load. */
const SKELETON_STATS = [0, 1, 2, 3];

/** The last AI answer, with the hash of the numbers it was asked about. */
interface Saved {
  hash: string;
  at: number;
  source: string;
  data: InsightsResult;
}

/** The saved AI answer, or null if there is none (or it can't be read). */
function parseSaved(raw: string | null): Saved | null {
  const saved = parseJson(raw);
  if (
    isRecord(saved) &&
    isString(saved["hash"]) &&
    isFiniteNumber(saved["at"]) &&
    isString(saved["source"]) &&
    isInsightsResult(saved["data"])
  ) {
    return { hash: saved["hash"], at: saved["at"], source: saved["source"], data: saved["data"] };
  }
  return null;
}

/** "12% above", "5% below" or "Average": my share compared with the average member. */
function vsGroupLabel(vsGroup: number): string {
  const pct = Math.round((vsGroup - 1) * 100);
  return pct === 0 ? "Average" : `${Math.abs(pct)}% ${pct > 0 ? "above" : "below"}`;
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
export function TravelInsights({
  uid,
  autoRun = false,
  onAsk,
}: {
  uid: string | null | undefined;
  autoRun?: boolean;
  onAsk?: (prompt: string) => void;
}) {
  const { ins, error } = useTravelInsights(uid);
  const savedRaw = useStoredString(SAVED);
  const saved = useMemo(() => parseSaved(savedRaw), [savedRaw]);
  const [asking, setAsking] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const ran = useRef(false);
  const aiRef = useRef<HTMLDivElement>(null);

  const ask = async () => {
    if (!ins) return;
    const payload = aiPayload(ins, fromMinor);
    const hash = payloadHash(payload);
    setAiError(null);
    setNote(null);
    // Same numbers as last time: show the saved answer instead of spending AI tokens again.
    if (saved?.hash === hash) {
      setNote(
        "Nothing changed since your last insights, so these are the same (no new AI request).",
      );
      return;
    }
    setAsking(true);
    try {
      const r = await fetchInsights(hash, payload);
      const s: Saved = { hash, at: Date.now(), source: r.source, data: r.data };
      writeStored(SAVED, JSON.stringify(s));
    } catch (e) {
      setAiError(e instanceof Error ? e.message : "AI is busy right now");
    } finally {
      setAsking(false);
    }
  };

  const askOnLoad = useEffectEvent(() => void ask());

  // Opened from a "Give me insights…" prompt: ask once the numbers are loaded.
  useEffect(() => {
    if (!autoRun || ran.current || !ins || ins.trips.length === 0) return;
    ran.current = true;
    aiRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    askOnLoad();
  }, [autoRun, ins]);

  const cur = ins?.currency ?? FALLBACK_CURRENCY;

  if (error) {
    return (
      <EmptyState icon={TrendingUp} title="Couldn't load insights">
        {error}
      </EmptyState>
    );
  }
  if (!ins) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading insights">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {SKELETON_STATS.map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-56" />
      </div>
    );
  }
  if (ins.trips.length === 0) {
    return (
      <EmptyState
        icon={Plane}
        title="No spending to analyse yet"
        action={
          <Button nativeButton={false} render={<Link href="/" />}>
            Go to your trips
          </Button>
        }
      >
        Insights appear once a trip on this device has expenses you were part of.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon={Plane} label="Trips" value={String(ins.trips.length)} />
        <Stat
          icon={PiggyBank}
          label="Your total share"
          value={<Money minor={ins.totalShare} currency={cur} />}
        />
        <Stat
          icon={CalendarDays}
          label="You spend per day"
          value={<Money minor={ins.avgPerDay} currency={cur} />}
        />
        <Stat
          icon={Users}
          label="vs. your groups"
          value={vsGroupLabel(ins.vsGroup)}
          hint="Your share compared with the average member"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 *:min-w-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="space-y-4">
          <CategoryBreakdown byCategory={ins.byCategory} currency={cur} />
          <TripList trips={ins.trips} />
          {ins.notes.length > 0 && <PaymentNotes notes={ins.notes} />}
        </div>

        <AiInsightsCard
          ref={aiRef}
          saved={saved}
          asking={asking}
          aiError={aiError}
          note={note}
          onAsk={ask}
        />
      </div>

      {onAsk && (
        <Card className="gap-3 p-4">
          <h2 className="flex items-center gap-2 font-heading text-lg font-bold">
            <AiIcon className="size-5" /> Chat with AI about your trips
          </h2>
          <p className="text-xs text-muted-foreground">
            Pick a question to open it in the AI chat.
          </p>
          <PromptChips prompts={TRAVEL_PROMPTS.slice(1)} onPick={onAsk} />
        </Card>
      )}
    </div>
  );
}

/** Suggested AI prompts as tappable chips. */
export function PromptChips({
  prompts,
  onPick,
}: {
  prompts: string[];
  onPick: (p: string) => void;
}) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Suggested questions for the AI">
      {prompts.map((p) => (
        <li key={p}>
          <button
            onClick={() => onPick(p)}
            className="rounded-full border-2 border-ink bg-card px-3 py-1.5 text-left text-xs font-semibold shadow-btn transition-transform duration-100 hover:-translate-y-px hover:bg-muted active:translate-y-0"
          >
            {p}
          </button>
        </li>
      ))}
    </ul>
  );
}
