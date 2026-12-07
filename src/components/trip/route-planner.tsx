"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronUp, Clock, GripVertical, MapPin, Pencil, Plus, Route as RouteIcon, Trash2, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { NativeSelect } from "@/components/bits";
import { TRAVEL_MODES, type Leg, type Stop, type TravelMode } from "@/lib/domain";
import { MODE_META } from "@/lib/labels";
import { ConflictError, deleteStop, moveStop, setLeg } from "@/lib/db/ops";
import { formatDistance, formatDuration, routeBetween } from "@/lib/geo";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";
import { StopSheet } from "./stop-sheet";

const RouteMap = dynamic(() => import("./route-map"), { ssr: false, loading: () => <Skeleton className="h-full min-h-72 w-full" /> });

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

  const totalDist = stops.slice(0, -1).reduce((s, a, i) => s + (legFor(a, stops[i + 1])?.distanceM ?? 0), 0);
  const totalTime = stops.slice(0, -1).reduce((s, a, i) => s + (legFor(a, stops[i + 1])?.durationS ?? 0), 0);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2 font-medium">
              <RouteIcon className="size-4" /> {stops.length} stops
            </h2>
            {totalDist > 0 && (
              <p className="text-xs text-muted-foreground">
                ≈ {formatDistance(totalDist)} · {formatDuration(totalTime)} of travel
              </p>
            )}
          </div>
          {!ctx.closed && (
            <Button size="sm" onClick={() => setEditing({ stop: null, afterIndex: stops.length - 2 })}>
              <Plus /> Add stop
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Drag to reorder (or use the arrows). Everyone in the trip sees changes instantly.</p>

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={stops.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            <ol className="space-y-0">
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
      </div>

      <Card className="sticky top-28 h-[60vh] min-h-80 overflow-hidden p-0 lg:h-[calc(100dvh-9rem)]">
        <RouteMap stops={stops} legs={legs} />
      </Card>

      <StopSheet state={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function StopCard({ stop, index, count, onEdit, onDelete, onMove }: { stop: Stop; index: number; count: number; onEdit: () => void; onDelete: () => void; onMove: (d: number) => void }) {
  const ctx = useTripCtx();
  const tz = ctx.trip!.timeZone;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stop.id, disabled: ctx.closed });
  const stay = stop.arriveAt && stop.departAt ? stop.departAt - stop.arriveAt : null;
  const role = index === 0 ? "Start" : index === count - 1 ? "End" : `Stop ${index}`;
  const skippers = (stop.skippedBy ?? []).map((id) => ctx.memberById.get(id)?.name).filter(Boolean);
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("relative", isDragging && "z-10 opacity-80")}>
      <Card className="flex-row items-start gap-2 p-3">
        {!ctx.closed && (
          <button className="mt-1 cursor-grab touch-none text-muted-foreground active:cursor-grabbing" aria-label={`Drag ${stop.name}`} {...attributes} {...listeners}>
            <GripVertical className="size-4" />
          </button>
        )}
        <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold text-white", index === 0 ? "bg-green-600" : index === count - 1 ? "bg-red-600" : "bg-indigo-600")}>{index + 1}</span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 font-medium">
            {stop.name}
            <span className="text-[10px] font-normal tracking-wide text-muted-foreground uppercase">{role}</span>
          </p>
          {stop.place && stop.place !== stop.name && <p className="truncate text-xs text-muted-foreground">{stop.place}</p>}
          {stop.lat == null && <p className="flex items-center gap-1 text-[11px] text-amber-600"><MapPin className="size-3" /> Pick a place to show it on the map</p>}
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            {stop.arriveAt && <span>Arrive {formatDateTime(stop.arriveAt, tz)}</span>}
            {stop.departAt && <span>Leave {formatDateTime(stop.departAt, tz)}</span>}
            {stay !== null && stay > 0 && (
              <span className="flex items-center gap-1">
                <Clock className="size-3" /> {formatDuration(stay / 1000)} stay
              </span>
            )}
          </div>
          {stop.notes && <p className="mt-1 line-clamp-2 text-xs">{stop.notes}</p>}
          {skippers.length > 0 && (
            <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
              <UserX className="size-3" /> Skipping: {skippers.join(", ")}
            </p>
          )}
        </div>
        <div className="flex flex-col items-end gap-0.5">
          <div className="flex">
            <Button size="icon-sm" variant="ghost" onClick={onEdit} aria-label={`Edit ${stop.name}`}>
              <Pencil />
            </Button>
            {!ctx.closed && (
              <Button size="icon-sm" variant="ghost" onClick={onDelete} aria-label={`Remove ${stop.name}`}>
                <Trash2 />
              </Button>
            )}
          </div>
          {!ctx.closed && (
            <div className="flex">
              <Button size="icon-xs" variant="ghost" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Move up">
                <ChevronUp />
              </Button>
              <Button size="icon-xs" variant="ghost" disabled={index === count - 1} onClick={() => onMove(1)} aria-label="Move down">
                <ChevronDown />
              </Button>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

function LegRow({ from, to, leg, onMode, onInsert }: { from: Stop; to: Stop; leg?: Leg; onMode: (m: TravelMode) => void; onInsert: () => void }) {
  const ctx = useTripCtx();
  const mode = leg?.mode ?? "car";
  const M = MODE_META[mode];
  return (
    <div className="flex items-center gap-2 py-1.5 pl-6">
      <div className="flex w-7 justify-center self-stretch">
        <span className="w-0.5 rounded-full" style={{ background: M.color, opacity: 0.7 }} />
      </div>
      <M.icon className="size-4 shrink-0" style={{ color: M.color }} aria-hidden />
      <NativeSelect
        className="h-8 w-auto text-xs"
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
      </NativeSelect>
      <span className="text-[11px] text-muted-foreground">
        {leg?.distanceM ? `${leg.estimated ? "≈ " : ""}${formatDistance(leg.distanceM)} · ${formatDuration(leg.durationS ?? 0)}` : from.lat != null && to.lat != null ? "calculating…" : ""}
      </span>
      {!ctx.closed && (
        <Button size="xs" variant="ghost" className="ml-auto text-muted-foreground" onClick={onInsert} aria-label={`Add a stop between ${from.name} and ${to.name}`}>
          <Plus /> Stop here
        </Button>
      )}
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
