"use client";

import { doc, getDoc, setDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CloudSun, Lightbulb, MapPinned, Sparkles, UtensilsCrossed } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, Field, Spinner } from "@/components/bits";
import { PlaceInput } from "@/components/place-input";
import { addStop, ConflictError, updateStop } from "@/lib/db/ops";
import { firestore } from "@/lib/firebase";
import type { Stop } from "@/lib/domain";
import type { Place } from "@/lib/geo";
import { MODE_META } from "@/lib/labels";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import type { Suggestion } from "@/lib/ai/schemas";
import { useTripCtx } from "./context";

export function StopSheet({ state, onClose }: { state: { stop: Stop | null; afterIndex: number } | null; onClose: () => void }) {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
  const tz = trip.timeZone;
  const stop = state?.stop ?? null;
  const [name, setName] = useState("");
  const [place, setPlace] = useState<Place | null>(null);
  const [arrive, setArrive] = useState("");
  const [depart, setDepart] = useState("");
  const [notes, setNotes] = useState("");
  const [skipped, setSkipped] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!state) return;
    /* eslint-disable react-hooks/set-state-in-effect -- initialise form when the sheet opens */
    setName(stop?.name ?? "");
    setPlace(stop?.lat != null ? { name: stop.name, label: stop.place ?? stop.name, lat: stop.lat, lng: stop.lng! } : null);
    setArrive(stop?.arriveAt ? toLocalInput(stop.arriveAt, tz) : "");
    setDepart(stop?.departAt ? toLocalInput(stop.departAt, tz) : "");
    setNotes(stop?.notes ?? "");
    setSkipped(stop?.skippedBy ?? []);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [state, stop, tz]);

  const before = state ? ctx.stops[state.afterIndex] : undefined;
  const after = state && !stop ? ctx.stops[state.afterIndex + 1] : undefined;
  const arriveAt = arrive ? fromLocalInput(arrive, tz) : null;
  const departAt = depart ? fromLocalInput(depart, tz) : null;
  const timeError = arriveAt && departAt && departAt < arriveAt ? "Departure is before arrival" : null;

  async function save() {
    if (!name.trim() || timeError) return;
    setSaving(true);
    const data = { name: name.trim(), place: place?.label ?? name.trim(), lat: place?.lat ?? null, lng: place?.lng ?? null, arriveAt, departAt, notes: notes.trim() };
    try {
      if (stop) {
        await updateStop(trip.id, ctx.actor, stop, { ...data, skippedBy: skipped });
        toast.success(`${data.name} updated`);
      } else {
        await addStop(trip.id, ctx.actor, ctx.stops, ctx.legs, data, state!.afterIndex);
        toast.success(before && after ? `Added ${data.name} between ${before.name} and ${after.name}` : `Added ${data.name}`);
      }
      onClose();
    } catch (e) {
      toast.error(e instanceof ConflictError ? "Someone else edited this stop just now. Their version is shown; re-open to edit." : e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={!!state} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        <SheetHeader className="border-b p-4">
          <SheetTitle>{stop ? `Edit ${stop.name}` : "Add a stop"}</SheetTitle>
          <SheetDescription>{!stop && before && after ? `Between ${before.name} and ${after.name}` : stop ? "Changes are visible to everyone right away." : "New stop"}</SheetDescription>
        </SheetHeader>
        <div className="space-y-4 p-4">
          <Field label="Place" htmlFor="stopname">
            <PlaceInput
              id="stopname"
              value={name}
              onChange={(v) => {
                setName(v);
                setPlace(null);
              }}
              onPick={(p) => {
                setName(p.name);
                setPlace(p);
              }}
              placeholder="Search a city or place"
              autoFocus={!stop}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Arrive" htmlFor="arr">
              <Input id="arr" type="datetime-local" value={arrive} onChange={(e) => setArrive(e.target.value)} />
            </Field>
            <Field label="Leave" htmlFor="dep" error={timeError}>
              <Input id="dep" type="datetime-local" value={depart} onChange={(e) => setDepart(e.target.value)} />
            </Field>
          </div>
          <Field label="Notes" htmlFor="snotes">
            <Textarea id="snotes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="Hotel, meeting point, plans…" />
          </Field>
          {stop && (
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Who’s skipping this stop?</p>
              <p className="text-xs text-muted-foreground">They’re left out by default when someone adds an expense tagged to this stop.</p>
              <div className="flex flex-wrap gap-2">
                {ctx.members.map((m) => {
                  const on = skipped.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSkipped((s) => (on ? s.filter((x) => x !== m.id) : [...s, m.id]))}
                      aria-pressed={on}
                      className={`flex items-center gap-1.5 rounded-full border py-1 pr-2.5 pl-1 text-xs ${on ? "border-destructive bg-destructive/10 line-through" : ""}`}
                    >
                      <Avatar name={m.name} color={m.color} size={20} /> {m.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {!ctx.closed && (
            <Button className="h-10 w-full" onClick={save} disabled={!name.trim() || !!timeError || saving}>
              {saving && <Spinner />} {stop ? "Save stop" : "Add stop"}
            </Button>
          )}
          {stop && <Weather stop={stop} />}
          {stop && <Suggestions stop={stop} />}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Forecast from Open-Meteo (free, no key) for the days you're at this stop, if within 16 days. */
function Weather({ stop }: { stop: Stop }) {
  const [days, setDays] = useState<{ date: string; max: number; min: number; rain: number }[] | null>(null);
  useEffect(() => {
    if (stop.lat == null || stop.lng == null) return;
    const ctrl = new AbortController();
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${stop.lat}&longitude=${stop.lng}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=16`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.daily) return;
        const all = d.daily.time.map((date: string, i: number) => ({ date, max: d.daily.temperature_2m_max[i], min: d.daily.temperature_2m_min[i], rain: d.daily.precipitation_probability_max[i] ?? 0 }));
        const from = stop.arriveAt ? new Date(stop.arriveAt).toISOString().slice(0, 10) : all[0].date;
        const to = stop.departAt ? new Date(stop.departAt).toISOString().slice(0, 10) : from;
        const sel = all.filter((x: { date: string }) => x.date >= from && x.date <= to);
        setDays((sel.length ? sel : all.slice(0, 3)).slice(0, 5));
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
            <p className="text-muted-foreground">{new Date(d.date).toLocaleDateString("en-IN", { weekday: "short", day: "numeric" })}</p>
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
function Suggestions({ stop }: { stop: Stop }) {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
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
        if (live && s.exists()) setData(s.data().data as Suggestion);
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
      const days = stop.arriveAt && stop.departAt ? Math.max(0, Math.round((stop.departAt - stop.arriveAt) / 86_400_000)) : undefined;
      const r = await fetch("/api/ai/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ place: stop.place || stop.name, next: next?.name, mode: leg ? MODE_META[leg.mode].label : undefined, days }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "AI unavailable");
      setData(j.data);
      setDoc(doc(firestore(), "trips", trip.id, "ai", cacheId), { data: j.data, source: j.source, at: Date.now() }).catch(() => {});
    } catch (e) {
      toast.error("Couldn't get suggestions right now", { description: e instanceof Error ? e.message : "Try again in a minute." });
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
          {data.alongTheWay && data.alongTheWay.length > 0 && <List icon={MapPinned} title={`On the way to ${next?.name}`} items={data.alongTheWay} />}
          {data.tips.length > 0 && (
            <div>
              <p className="mb-1 flex items-center gap-1 text-xs font-medium"><Lightbulb className="size-3.5" /> Tips</p>
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                {data.tips.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-[10px] text-muted-foreground">AI suggestions. Double-check timings before you go.</p>
        </div>
      )}
    </div>
  );
}

function List({ icon: Icon, title, items }: { icon: typeof MapPinned; title: string; items: { name: string; why: string }[] }) {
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
