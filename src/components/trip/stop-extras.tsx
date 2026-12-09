"use client";

import { doc, getDoc, setDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CloudSun, Lightbulb, MapPinned, Sparkles, UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/bits";
import { firestore } from "@/lib/firebase";
import { isRecord, isString } from "@/lib/guards";
import { aiFetch, isSuggestion } from "@/lib/ai-client";
import type { Stop } from "@/lib/domain";
import { MODE_META } from "@/lib/labels";
import type { Suggestion } from "@/lib/ai/schemas";
import { useTripCtx } from "./context";

const MS_PER_DAY = 86_400_000;
/** Open-Meteo's longest free forecast. */
const FORECAST_DAYS = 16;
/** Days shown when the stay is outside the forecast window, and the most days shown at all. */
const FALLBACK_DAYS = 3;
const MAX_DAYS_SHOWN = 5;

interface DayForecast {
  date: string;
  max: number;
  min: number;
  rain: number;
}

/** Open-Meteo's daily arrays for one place. */
interface OpenMeteoDaily {
  time: string[];
  temperature_2m_max: number[];
  temperature_2m_min: number[];
  precipitation_probability_max: (number | null)[];
}

const forecastUrl = (lat: number, lng: number) =>
  `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=${FORECAST_DAYS}`;

/** The forecast days that fall within the stay (YYYY-MM-DD in UTC), else the first few days. */
function daysForStay(
  daily: OpenMeteoDaily,
  arriveAt: Stop["arriveAt"],
  departAt: Stop["departAt"],
): DayForecast[] {
  const all = daily.time.flatMap((date, i) => {
    const max = daily.temperature_2m_max[i];
    const min = daily.temperature_2m_min[i];
    return max === undefined || min === undefined
      ? []
      : [{ date, max, min, rain: daily.precipitation_probability_max[i] ?? 0 }];
  });
  const from = arriveAt ? new Date(arriveAt).toISOString().slice(0, 10) : (all[0]?.date ?? "");
  const to = departAt ? new Date(departAt).toISOString().slice(0, 10) : from;
  const sel = all.filter((x) => x.date >= from && x.date <= to);
  return (sel.length ? sel : all.slice(0, FALLBACK_DAYS)).slice(0, MAX_DAYS_SHOWN);
}

/** Forecast from Open-Meteo (free, no key) for the days you're at this stop, if within 16 days. */
export function Weather({ stop }: { stop: Stop }) {
  const [days, setDays] = useState<DayForecast[] | null>(null);
  useEffect(() => {
    if (stop.lat == null || stop.lng == null) return;
    const ctrl = new AbortController();
    fetch(forecastUrl(stop.lat, stop.lng), { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { daily?: OpenMeteoDaily } | null) => {
        if (!d?.daily) return;
        setDays(daysForStay(d.daily, stop.arriveAt, stop.departAt));
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [stop.lat, stop.lng, stop.arriveAt, stop.departAt]);
  if (!days?.length) return null;
  return (
    <div className="rounded-xl border p-3">
      <p className="mb-2 flex items-center gap-1.5 text-sm font-medium">
        <CloudSun className="size-4" /> Weather
      </p>
      <div className="flex gap-2 overflow-x-auto text-xs">
        {days.map((d) => (
          <div key={d.date} className="min-w-16 rounded-lg bg-muted p-2 text-center">
            <p className="text-muted-foreground">
              {new Date(d.date).toLocaleDateString("en-IN", { weekday: "short", day: "numeric" })}
            </p>
            <p className="font-medium">
              {Math.round(d.max)}° / {Math.round(d.min)}°
            </p>
            <p className="text-muted-foreground">💧 {d.rain}%</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/** AI travel tips for a stop. Generated once on request and saved in the trip so nobody pays for it twice. */
export function Suggestions({ stop }: { stop: Stop }) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const [data, setData] = useState<Suggestion | null>(null);
  const [loading, setLoading] = useState(false);
  const [checked, setChecked] = useState(false);
  const idx = ctx.stops.findIndex((s) => s.id === stop.id);
  const next = ctx.stops[idx + 1];
  const leg = next ? ctx.legs.find((l) => l.fromId === stop.id && l.toId === next.id) : undefined;
  const cacheId = `${stop.id}_${next?.id ?? "end"}`;

  useEffect(() => {
    let live = true;
    getDoc(doc(firestore(), "trips", trip.id, "ai", cacheId))
      .then((s) => {
        const cached: unknown = s.exists() ? s.data()["data"] : undefined;
        if (live && isSuggestion(cached)) setData(cached);
      })
      .catch(() => {})
      .finally(() => live && setChecked(true));
    return () => {
      live = false;
    };
  }, [trip.id, cacheId]);

  async function load() {
    setLoading(true);
    try {
      const days =
        stop.arriveAt && stop.departAt
          ? Math.max(0, Math.round((stop.departAt - stop.arriveAt) / MS_PER_DAY))
          : undefined;
      const r = await aiFetch("suggest", {
        place: stop.place || stop.name,
        next: next?.name,
        mode: leg ? MODE_META[leg.mode].label : undefined,
        days,
      });
      const body: unknown = await r.json();
      const reply = isRecord(body) ? body : {};
      if (!r.ok || !isSuggestion(reply["data"])) {
        throw new Error(isString(reply["error"]) ? reply["error"] : "AI unavailable");
      }
      setData(reply["data"]);
      setDoc(doc(firestore(), "trips", trip.id, "ai", cacheId), {
        data: reply["data"],
        source: isString(reply["source"]) ? reply["source"] : "unknown",
        at: Date.now(),
      }).catch(() => {});
    } catch (e) {
      toast.error("Couldn't get suggestions right now", {
        description: e instanceof Error ? e.message : "Try again in a minute.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border bg-muted/30 p-3">
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <Sparkles className="size-4 text-primary" /> Ideas for {stop.name}
      </p>
      {!data && checked && (
        <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
          {loading ? <Spinner /> : <Sparkles />} Suggest places, food & travel tips
        </Button>
      )}
      {data && (
        <div className="space-y-3 text-sm">
          {data.summary && <p>{data.summary}</p>}
          {data.bestTime && <p className="text-xs text-muted-foreground">⏱ {data.bestTime}</p>}
          <List icon={MapPinned} title="Must see" items={data.mustSee} />
          <List icon={UtensilsCrossed} title="Local food" items={data.food} />
          {data.alongTheWay && data.alongTheWay.length > 0 && (
            <List icon={MapPinned} title={`On the way to ${next?.name}`} items={data.alongTheWay} />
          )}
          {data.tips.length > 0 && (
            <div>
              <p className="mb-1 flex items-center gap-1 text-xs font-medium">
                <Lightbulb className="size-3.5" /> Tips
              </p>
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                {data.tips.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-[10px] text-muted-foreground">
            AI suggestions. Double-check timings before you go.
          </p>
        </div>
      )}
    </div>
  );
}

/** A titled list of places or dishes, each with a short reason. */
function List({
  icon: Icon,
  title,
  items,
}: {
  icon: typeof MapPinned;
  title: string;
  items: { name: string; why: string }[];
}) {
  if (!items.length) return null;
  return (
    <div>
      <p className="mb-1 flex items-center gap-1 text-xs font-medium">
        <Icon className="size-3.5" /> {title}
      </p>
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i.name} className="text-xs">
            <span className="font-medium">{i.name}</span>
            {i.why && <span className="text-muted-foreground">: {i.why}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
