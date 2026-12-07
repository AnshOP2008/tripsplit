"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CalendarPlus, ChevronDown, ChevronUp, Clock, GripVertical, MapPin, Pencil, Plus, Route as RouteIcon, Trash2, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { TRAVEL_MODES, type Leg, type Stop, type TravelMode } from "@/lib/domain";
import { MODE_META, tint } from "@/lib/labels";
import { ConflictError, deleteStop, moveStop, setLeg } from "@/lib/db/ops";
import { formatDistance, formatDuration, routeBetween } from "@/lib/geo";
import { formatDateTime } from "@/lib/time";
import { buildIcs } from "@/lib/ics";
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
        </div>
        <p className="text-xs text-muted-foreground">Drag the handle (or use the arrows) to reorder. Tap a travel chip to change how you get there. Everyone sees changes instantly.</p>

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={stops.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            <ol>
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
        <div className="h-[200px] overflow-hidden rounded-[10px] border-2 border-ink bg-card shadow-card sm:h-[300px] lg:sticky lg:top-24 lg:h-[calc(100dvh-8.5rem)]">
          <RouteMap stops={stops} legs={legs} />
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
        {!ctx.closed && (
          <Button size="xs" variant="ghost" className="ml-auto text-primary-text" onClick={onInsert} aria-label={`Add a stop between ${from.name} and ${to.name}`}>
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
