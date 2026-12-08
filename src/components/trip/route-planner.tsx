"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CalendarPlus, ChevronDown, ChevronUp, Clock, ExternalLink, GripVertical, MapPin, Navigation, Pencil, Plus, Route as RouteIcon, Sparkles, Trash2, UserX, Wand2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { TRAVEL_MODES, type Leg, type Stop, type TravelMode } from "@/lib/domain";
import { MODE_META, tint } from "@/lib/labels";
import { ConflictError, deleteStop, moveStop, setLeg, startOfDay, updateStop } from "@/lib/db/ops";
import { estimateRoute, formatDistance, formatDuration, routeBetween } from "@/lib/geo";
import { googleFlights, googleMapsDirections, suggestMode, suggestTimes } from "@/lib/route-suggest";
import { formatDateTime, fromLocalInput, toLocalInput } from "@/lib/time";
import { buildIcs, googleCalendarUrl } from "@/lib/ics";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";
import { useNow } from "@/lib/use-now";
import { StopSheet } from "./stop-sheet";

const RouteMap = dynamic(() => import("./route-map"), { ssr: false, loading: () => <Skeleton className="h-full min-h-56 w-full rounded-none" /> });

export function RoutePlanner() {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
  const { stops, legs } = ctx;
  const [editing, setEditing] = useState<{ stop: Stop | null; afterIndex: number } | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const legFor = (a: Stop, b: Stop) => legs.find((l) => l.fromId === a.id && l.toId === b.id);
  useLegGeometry(stops, legs);

  async function move(from: number, to: number) {
    if (to < 0 || to >= stops.length || from === to) return;
    try {
      await moveStop(trip.id, ctx.actor, stops, from, to);
    } catch (e) {
      toast.error(e instanceof ConflictError ? "Someone else just moved this stop. The route has been refreshed." : String(e instanceof Error ? e.message : e));
    }
  }
  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    move(
      stops.findIndex((s) => s.id === e.active.id),
      stops.findIndex((s) => s.id === e.over!.id),
    );
  }
  async function remove(i: number) {
    if (stops.length <= 2) return toast.error("A route needs at least a start and an end.");
    try {
      await deleteStop(trip.id, ctx.actor, stops, legs, i);
      toast.success(`Removed ${stops[i].name}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }
  async function changeMode(a: Stop, b: Stop, mode: TravelMode) {
    try {
      await setLeg(trip.id, ctx.actor, a.id, b.id, { mode, geoKey: null }, `set ${a.name} → ${b.name} to ${MODE_META[mode].label.toLowerCase()}`);
      toast.success(`${a.name} → ${b.name}: ${MODE_META[mode].label}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  function exportCalendar() {
    const ics = buildIcs(trip, stops, legs);
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${trip.name.replace(/[^\w-]+/g, "-")}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("Calendar file downloaded. Open it to add the stops and journeys to your calendar.");
  }

  const totalDist = stops.slice(0, -1).reduce((s, a, i) => s + (legFor(a, stops[i + 1])?.distanceM ?? 0), 0);
  const totalTime = stops.slice(0, -1).reduce((s, a, i) => s + (legFor(a, stops[i + 1])?.durationS ?? 0), 0);
  const located = stops.filter((s) => s.lat != null && s.lng != null).map((s) => ({ lat: s.lat!, lng: s.lng! }));
  const usedModes = [...new Set(stops.slice(0, -1).map((a, i) => legFor(a, stops[i + 1])?.mode ?? "car"))];

  return (
    <div className="grid grid-cols-1 *:min-w-0 gap-4 lg:grid-cols-[440px_minmax(0,1fr)] lg:gap-6">
      <div className="order-2 space-y-3 lg:order-1">
        <div className="flex flex-wrap items-center gap-2">
          {totalDist > 0 && <Badge variant="outline" className="h-7 px-2.5 text-[13px]">≈ {formatDistance(totalDist)}</Badge>}
          {totalTime > 0 && <Badge variant="outline" className="h-7 px-2.5 text-[13px]">{formatDuration(totalTime)} travel</Badge>}
          <Badge variant="secondary" className="h-7 px-2.5 text-[13px]">
            <RouteIcon /> {stops.length} stops
          </Badge>
          <Button size="sm" variant="outline" className="ml-auto" onClick={exportCalendar}>
            <CalendarPlus /> Add to calendar
          </Button>
          <a
            href={googleCalendarUrl(trip, stops)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border-2 border-foreground bg-background px-2.5 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <ExternalLink className="size-4" aria-hidden="true" /> Google Calendar
          </a>
        </div>
        <div className="flex flex-wrap gap-2" data-tour="route-suggest">
          {!ctx.closed && stops.length > 1 && (
            <Button size="sm" variant="accent" onClick={() => setSuggesting(true)}>
              <Wand2 /> Suggest times
            </Button>
          )}
          {located.length > 1 && (
            <Button size="sm" variant="outline" nativeButton={false} render={<a href={googleMapsDirections(located.slice(0, 11))} target="_blank" rel="noopener noreferrer" />}>
              <Navigation /> Whole route in Google Maps
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Drag the handle (or use the arrows) to reorder. Tap a travel chip to change how you get there. Everyone sees changes instantly.</p>

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={stops.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            <ol data-tour="route-stops">
              {stops.map((s, i) => {
                const next = stops[i + 1];
                const leg = next ? legFor(s, next) : undefined;
                return (
                  <li key={s.id}>
                    <StopCard
                      stop={s}
                      index={i}
                      count={stops.length}
                      onEdit={() => setEditing({ stop: s, afterIndex: i })}
                      onDelete={() => remove(i)}
                      onMove={(d) => move(i, i + d)}
                    />
                    {next && <LegRow from={s} to={next} leg={leg} onMode={(m) => changeMode(s, next, m)} onInsert={() => setEditing({ stop: null, afterIndex: i })} />}
                  </li>
                );
              })}
            </ol>
          </SortableContext>
        </DndContext>
        {!ctx.closed && (
          <Button className="w-full" onClick={() => setEditing({ stop: null, afterIndex: stops.length - 2 })}>
            <Plus /> Add stop
          </Button>
        )}
      </div>

      <div className="order-1 lg:order-2">
        <div data-tour="route-map" className="h-[200px] overflow-hidden rounded-[10px] border-2 border-ink bg-card shadow-card sm:h-[300px] lg:sticky lg:top-24 lg:h-[calc(100dvh-8.5rem)]">
          <RouteMap stops={stops} legs={legs} timeZone={trip.timeZone} />
        </div>
        <ul className="mt-3 hidden flex-wrap gap-x-4 gap-y-1 text-xs lg:flex" aria-label="Map legend">
          {usedModes.map((m) => {
            const M = MODE_META[m];
            return (
              <li key={m} className="flex items-center gap-1.5">
                <svg width="26" height="6" aria-hidden>
                  <line x1="2" y1="3" x2="24" y2="3" stroke={M.color} strokeWidth="4" strokeDasharray={M.dash} strokeLinecap="round" />
                </svg>
                {M.label}
              </li>
            );
          })}
        </ul>
      </div>

      <StopSheet state={editing} onClose={() => setEditing(null)} />
      {suggesting && <SuggestTimesDialog onClose={() => setSuggesting(false)} />}
    </div>
  );
}

function StopCard({ stop, index, count, onEdit, onDelete, onMove }: { stop: Stop; index: number; count: number; onEdit: () => void; onDelete: () => void; onMove: (d: number) => void }) {
  const ctx = useTripCtx();
  const tz = ctx.trip!.timeZone;
  const now = useNow(60_000);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stop.id, disabled: ctx.closed });
  const stay = stop.arriveAt && stop.departAt ? stop.departAt - stop.arriveAt : null;
  const end = index === 0 || index === count - 1;
  const role = index === 0 ? "Start" : index === count - 1 ? "End" : null;
  const skippers = (stop.skippedBy ?? []).map((id) => ctx.memberById.get(id)?.name).filter(Boolean);
  const fresh = stop.version === 1 && now - stop.updatedAt < 15 * 60_000 && stop.updatedBy !== ctx.actor.uid;
  const addedBy = fresh ? ctx.members.find((m) => m.uid === stop.updatedBy)?.name : null;
  const time = (t: number) => formatDateTime(t, tz, { weekday: "short", hour: "numeric", minute: "2-digit" });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("relative flex gap-3", isDragging && "z-10 opacity-90")}>
      <div className="flex w-8 shrink-0 justify-center pt-3">
        <span className={cn("grid size-8 place-items-center rounded-full border-2 text-[13px] font-bold", end ? "border-ink bg-primary text-primary-foreground" : "border-primary-text bg-card")}>{index + 1}</span>
      </div>
      <div className={cn("min-w-0 flex-1 rounded-[10px] border-2 border-ink bg-card p-3 shadow-btn", fresh && "outline-2 outline-offset-2 outline-primary")}>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-heading text-[15px] font-bold">
              {stop.name}
              {role && <span className="eyebrow">{role}</span>}
              {addedBy && <Badge variant="default" className="h-5 text-[10px]">New · added by {addedBy}</Badge>}
            </p>
            {stop.place && stop.place !== stop.name && <p className="truncate text-xs text-muted-foreground">{stop.place}</p>}
            {stop.lat == null && (
              <p className="flex items-center gap-1 text-[11px] text-warning">
                <MapPin className="size-3" /> Pick a place to show it on the map
              </p>
            )}
            {(stop.arriveAt || stop.departAt) && (
              <p className="mt-1 text-xs text-muted-foreground tabular">
                {stop.arriveAt ? time(stop.arriveAt) : "—"} → {stop.departAt ? time(stop.departAt) : "—"}
                {stay !== null && stay > 0 && (
                  <span className="ml-2 inline-flex items-center gap-1 font-semibold text-foreground">
                    <Clock className="size-3" /> {formatDuration(stay / 1000)} stay
                  </span>
                )}
              </p>
            )}
            {stop.notes && <p className="mt-1 line-clamp-2 text-xs">{stop.notes}</p>}
            {skippers.length > 0 && (
              <p className="mt-1 flex items-center gap-1 text-[11px] text-warning">
                <UserX className="size-3" /> Skipping: {skippers.join(", ")}
              </p>
            )}
          </div>
          {!ctx.closed && (
            <button className="grid size-10 shrink-0 cursor-grab touch-none place-items-center rounded-[8px] text-muted-foreground hover:bg-muted active:cursor-grabbing" aria-label={`Drag ${stop.name}`} {...attributes} {...listeners}>
              <GripVertical className="size-5" />
            </button>
          )}
        </div>
        <div className="mt-1.5 -mb-1 flex items-center gap-0.5 border-t pt-1.5">
          <Button size="xs" variant="ghost" onClick={onEdit} aria-label={`Edit ${stop.name}`}>
            <Pencil /> Edit
          </Button>
          {!ctx.closed && (
            <>
              <Button size="icon-xs" variant="ghost" onClick={onDelete} aria-label={`Remove ${stop.name}`}>
                <Trash2 />
              </Button>
              <span className="ml-auto" />
              <Button size="icon-xs" variant="ghost" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Move up">
                <ChevronUp />
              </Button>
              <Button size="icon-xs" variant="ghost" disabled={index === count - 1} onClick={() => onMove(1)} aria-label="Move down">
                <ChevronDown />
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function LegRow({ from, to, leg, onMode, onInsert }: { from: Stop; to: Stop; leg?: Leg; onMode: (m: TravelMode) => void; onInsert: () => void }) {
  const ctx = useTripCtx();
  const mode = leg?.mode ?? "car";
  const M = MODE_META[mode];
  return (
    <div className="flex items-stretch gap-3">
      <div className="flex w-8 shrink-0 justify-center" aria-hidden>
        <span className="w-0 border-l-[3px] border-dashed" style={{ borderColor: M.color }} />
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 py-2.5">
        <label className="relative inline-flex h-9 items-center rounded-[8px] border-2 border-ink bg-card pr-7 pl-2 text-[13px] font-semibold" style={{ color: M.color, background: tint(M.color, 12) }}>
          <M.icon className="pointer-events-none size-4 shrink-0" aria-hidden />
          <select
            className="absolute inset-0 cursor-pointer appearance-none bg-transparent pr-7 pl-7 text-[13px] font-semibold text-foreground disabled:cursor-default"
            value={mode}
            onChange={(e) => onMode(e.target.value as TravelMode)}
            disabled={ctx.closed}
            aria-label={`Travel mode from ${from.name} to ${to.name}`}
          >
            {TRAVEL_MODES.map((m) => (
              <option key={m} value={m}>
                {MODE_META[m].label}
              </option>
            ))}
          </select>
          <span className="invisible pl-1.5 text-foreground" aria-hidden>{M.label}</span>
          <ChevronDown className="pointer-events-none absolute right-1.5 size-4 text-foreground" aria-hidden />
        </label>
        <span className="text-xs text-muted-foreground tabular">
          {leg?.distanceM ? `${formatDuration(leg.durationS ?? 0)} · ${leg.estimated ? "≈ " : ""}${formatDistance(leg.distanceM)}` : from.lat != null && to.lat != null ? "calculating…" : ""}
        </span>
        {from.lat != null && to.lat != null && (
          <LegHelp from={from} to={to} mode={mode} onMode={onMode} />
        )}
        {!ctx.closed && (
          <Button size="xs" variant="ghost" className="ml-auto text-primary-text" onClick={onInsert} aria-label={`Stop here: add a stop between ${from.name} and ${to.name}`}>
            <Plus /> Stop here
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Keeps each leg's distance / time / map line up to date. Any member's browser can do it; the result
 * is stored on the leg so others don't repeat the request. Runs one leg at a time to be gentle on the free servers.
 */
function useLegGeometry(stops: Stop[], legs: Leg[]) {
  const ctx = useTripCtx();
  const busy = useRef(new Set<string>());
  useEffect(() => {
    if (ctx.closed) return;
    let cancelled = false;
    (async () => {
      for (let i = 0; i < stops.length - 1; i++) {
        const a = stops[i];
        const b = stops[i + 1];
        if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) continue;
        const leg = legs.find((l) => l.fromId === a.id && l.toId === b.id);
        const mode = leg?.mode ?? "car";
        const key = `${a.lat},${a.lng}>${b.lat},${b.lng}|${mode}`;
        if (leg?.geoKey === key || busy.current.has(key)) continue;
        busy.current.add(key);
        const r = await routeBetween({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }, mode);
        if (cancelled) return;
        try {
          await setLeg(ctx.trip!.id, ctx.actor, a.id, b.id, { mode, distanceM: Math.round(r.distanceM), durationS: Math.round(r.durationS), estimated: r.estimated, geometry: JSON.stringify(r.path), geoKey: key });
        } catch {
          /* another member may have done it */
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [stops, legs, ctx.closed, ctx.trip, ctx.actor]);
}

/** Directions in Google Maps (free link, no API key) and a hint when another way of travelling is clearly faster. */
function LegHelp({ from, to, mode, onMode }: { from: Stop; to: Stop; mode: TravelMode; onMode: (m: TravelMode) => void }) {
  const ctx = useTripCtx();
  const a = { lat: from.lat!, lng: from.lng! };
  const b = { lat: to.lat!, lng: to.lng! };
  const best = suggestMode(a, b);
  const current = estimateRoute(a, b, mode).durationS;
  const faster = best.mode !== mode && best.durationS < current * 0.8;
  const href = mode === "flight" ? googleFlights(from.name, to.name) : googleMapsDirections([a, b], mode);
  return (
    <>
      <Button size="xs" variant="ghost" nativeButton={false} render={<a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Directions from ${from.name} to ${to.name} in Google Maps`} />}>
        <ExternalLink /> Directions
      </Button>
      {faster && !ctx.closed && (
        <button
          onClick={() => onMode(best.mode)}
          className="inline-flex items-center gap-1 rounded-full border-2 border-dashed border-primary-text px-2 py-0.5 text-[11px] font-semibold text-primary-text hover:bg-primary/10"
          title={best.reason}
          aria-label={`${MODE_META[best.mode].label} ≈ ${formatDuration(best.durationS)}: suggested. ${best.reason}. Tap to use it.`}
        >
          <Sparkles className="size-3" /> {MODE_META[best.mode].label} ≈ {formatDuration(best.durationS)}
        </button>
      )}
    </>
  );
}

/** Proposes arrive/leave times for every stop from the travel times; nothing changes until you apply. */
function SuggestTimesDialog({ onClose }: { onClose: () => void }) {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
  const { stops, legs } = ctx;
  const tz = trip.timeZone;
  const [startText, setStartText] = useState(() => toLocalInputSafe(stops[0]?.departAt ?? startOfDay(trip.startDate, tz) + 8 * 3_600_000, tz));
  const [stayH, setStayH] = useState(3);
  const [saving, setSaving] = useState(false);
  const startAt = fromLocalInputSafe(startText, tz);
  const legSecs = stops.slice(0, -1).map((a, i) => {
    const b = stops[i + 1];
    const leg = legs.find((l) => l.fromId === a.id && l.toId === b.id);
    if (leg?.durationS) return leg.durationS;
    if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return null;
    return estimateRoute({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }, leg?.mode ?? "car").durationS;
  });
  const plan = startAt ? suggestTimes(stops, legSecs, startAt, stayH) : [];
  const changed = plan.filter((p, i) => p.arriveAt !== (stops[i].arriveAt ?? null) || p.departAt !== (stops[i].departAt ?? null));
  const t = (v: number | null) => (v ? formatDateTime(v, tz, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—");

  async function apply() {
    setSaving(true);
    try {
      for (const p of changed) {
        const s = stops.find((x) => x.id === p.id)!;
        await updateStop(trip.id, ctx.actor, s, { arriveAt: p.arriveAt, departAt: p.departAt });
      }
      toast.success(`Updated times for ${changed.length} stop${changed.length === 1 ? "" : "s"}`);
      onClose();
    } catch (e) {
      toast.error(e instanceof ConflictError ? "Someone else just edited a stop. Check the new times and try again." : e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Suggested times</DialogTitle>
          <DialogDescription>From when you leave the first stop, plus the travel time of each leg (rounded up to 15 min). Stays you already planned are kept.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-semibold">
            Leave {stops[0]?.name}
            <input type="datetime-local" value={startText} onChange={(e) => setStartText(e.target.value)} className="h-10 w-full rounded-[8px] border-2 border-ink bg-card px-2 text-sm font-normal" />
          </label>
          <label className="space-y-1 text-sm font-semibold">
            Stay at new stops (hours)
            <input type="number" min={0} max={72} value={stayH} onChange={(e) => setStayH(Math.min(72, Math.max(0, Number(e.target.value) || 0)))} className="h-10 w-full rounded-[8px] border-2 border-ink bg-card px-2 text-sm font-normal" />
          </label>
        </div>
        {!startAt ? (
          <p className="text-sm text-destructive">Pick a valid start time.</p>
        ) : (
          <ol className="max-h-[45dvh] space-y-1.5 overflow-y-auto text-sm" aria-label="Suggested schedule">
            {plan.map((p, i) => {
              const s = stops[i];
              const diff = p.arriveAt !== (s.arriveAt ?? null) || p.departAt !== (s.departAt ?? null);
              return (
                <li key={p.id} className={cn("rounded-[8px] border-2 px-2.5 py-1.5", diff ? "border-primary bg-primary/10" : "border-border")}>
                  <p className="font-semibold">{i + 1}. {s.name}</p>
                  <p className="text-xs text-muted-foreground tabular">
                    {i > 0 && <>Arrive {t(p.arriveAt)}</>}
                    {i > 0 && p.departAt && " · "}
                    {p.departAt && <>Leave {t(p.departAt)}</>}
                  </p>
                  {i < plan.length - 1 && legSecs[i] && <p className="text-[11px] text-muted-foreground">then {formatDuration(legSecs[i]!)} to {stops[i + 1].name}</p>}
                </li>
              );
            })}
          </ol>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={apply} disabled={saving || !startAt || changed.length === 0}>
            {changed.length ? `Apply to ${changed.length} stop${changed.length === 1 ? "" : "s"}` : "Already up to date"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function toLocalInputSafe(t: number, tz: string) {
  try {
    return toLocalInput(t, tz);
  } catch {
    return "";
  }
}
function fromLocalInputSafe(v: string, tz: string): number | null {
  if (!v) return null;
  const t = fromLocalInput(v, tz);
  return Number.isFinite(t) ? t : null;
}
