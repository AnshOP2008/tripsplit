"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  CalendarPlus,
  ExternalLink,
  Navigation,
  Plus,
  Route as RouteIcon,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { pinOf, type LatLng, type Leg, type Trip, type Stop, type TravelMode } from "@/lib/domain";
import { MODE_META } from "@/lib/labels";
import { ConflictError, deleteStop, moveStop, setLeg } from "@/lib/db/ops";
import { formatDistance, formatDuration, routeBetween } from "@/lib/geo";
import { googleMapsDirections } from "@/lib/route-suggest";
import { buildIcs, googleCalendarUrl } from "@/lib/ics";
import { useTripCtx } from "./context";
import { StopSheet } from "./stop-sheet";
import { SuggestTimesDialog } from "./suggest-times-dialog";
import { LegRow, StopCard } from "./route-items";
import { RouteOrderHint } from "./route-order-hint";

const RouteMap = dynamic(() => import("./route-map"), {
  ssr: false,
  loading: () => <Skeleton className="h-full min-h-56 w-full rounded-none" />,
});

function exportCalendar(trip: Trip, stops: Stop[], legs: Leg[]) {
  const ics = buildIcs(trip, stops, legs);
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${trip.name.replace(/[^\w-]+/g, "-")}.ics`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast.success(
    "Calendar file downloaded. Open it to add the stops and journeys to your calendar.",
  );
}

function RouteSummaryBar({
  totalDist,
  totalTime,
  stopCount,
  onExport,
  calendarUrl,
}: {
  totalDist: number;
  totalTime: number;
  stopCount: number;
  onExport: () => void;
  calendarUrl: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {totalDist > 0 && (
        <Badge variant="outline" className="h-7 px-2.5 text-[13px]">
          ≈ {formatDistance(totalDist)}
        </Badge>
      )}
      {totalTime > 0 && (
        <Badge variant="outline" className="h-7 px-2.5 text-[13px]">
          {formatDuration(totalTime)} travel
        </Badge>
      )}
      <Badge variant="secondary" className="h-7 px-2.5 text-[13px]">
        <RouteIcon /> {stopCount} stops
      </Badge>
      <Button size="sm" variant="outline" className="ml-auto" onClick={onExport}>
        <CalendarPlus /> Add to calendar
      </Button>
      <a
        href={calendarUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border-2 border-foreground bg-background px-2.5 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <ExternalLink className="size-4" aria-hidden="true" /> Google Calendar
      </a>
    </div>
  );
}

function RouteActions({
  canSuggest,
  located,
  onSuggest,
}: {
  canSuggest: boolean;
  located: LatLng[];
  onSuggest: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2" data-tour="route-suggest">
      {canSuggest && (
        <Button size="sm" variant="accent" onClick={onSuggest}>
          <Wand2 /> Suggest times
        </Button>
      )}
      {located.length > 1 && (
        <Button
          size="sm"
          variant="outline"
          nativeButton={false}
          render={
            <a
              href={googleMapsDirections(located.slice(0, 11))}
              target="_blank"
              rel="noopener noreferrer"
            />
          }
        >
          <Navigation /> Whole route in Google Maps
        </Button>
      )}
    </div>
  );
}

function MapLegend({ modes }: { modes: TravelMode[] }) {
  return (
    <ul className="mt-3 hidden flex-wrap gap-x-4 gap-y-1 text-xs lg:flex" aria-label="Map legend">
      {modes.map((mode) => {
        const meta = MODE_META[mode];
        return (
          <li key={mode} className="flex items-center gap-1.5">
            <svg width="26" height="6" aria-hidden>
              <line
                x1="2"
                y1="3"
                x2="24"
                y2="3"
                stroke={meta.color}
                strokeWidth="4"
                strokeDasharray={meta.dash}
                strokeLinecap="round"
              />
            </svg>
            {meta.label}
          </li>
        );
      })}
    </ul>
  );
}

export function RoutePlanner() {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const { stops, legs } = ctx;
  const [editing, setEditing] = useState<{ stop: Stop | null; afterIndex: number } | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const legFor = (a: Stop, b: Stop) =>
    legs.find((candidate) => candidate.fromId === a.id && candidate.toId === b.id);
  useLegGeometry(stops, legs);

  async function move(from: number, to: number) {
    if (to < 0 || to >= stops.length || from === to) return;
    try {
      await moveStop(trip.id, ctx.actor, stops, from, to);
    } catch (e) {
      toast.error(
        e instanceof ConflictError
          ? "Someone else just moved this stop. The route has been refreshed."
          : String(e instanceof Error ? e.message : e),
      );
    }
  }
  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    move(
      stops.findIndex((stop) => stop.id === active.id),
      stops.findIndex((stop) => stop.id === over.id),
    );
  }
  async function remove(i: number) {
    if (stops.length <= 2) {
      toast.error("A route needs at least a start and an end.");
      return;
    }
    try {
      await deleteStop(trip.id, ctx.actor, stops, legs, i);
      toast.success(`Removed ${stops[i]?.name}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }
  async function changeMode(a: Stop, b: Stop, mode: TravelMode) {
    try {
      await setLeg(
        trip.id,
        ctx.actor,
        a.id,
        b.id,
        { mode, geoKey: null },
        `set ${a.name} → ${b.name} to ${MODE_META[mode].label.toLowerCase()}`,
      );
      toast.success(`${a.name} → ${b.name}: ${MODE_META[mode].label}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  const journeys = stops.flatMap((a, i) => {
    const b = stops[i + 1];
    return b ? [legFor(a, b)] : [];
  });
  const totalDist = journeys.reduce((sum, leg) => sum + (leg?.distanceM ?? 0), 0);
  const totalTime = journeys.reduce((sum, leg) => sum + (leg?.durationS ?? 0), 0);
  const located = stops.flatMap((stop) => pinOf(stop) ?? []);
  const usedModes = [...new Set(journeys.map((leg) => leg?.mode ?? "car"))];

  return (
    <div className="grid grid-cols-1 *:min-w-0 gap-4 lg:grid-cols-[440px_minmax(0,1fr)] lg:gap-6">
      <div className="order-2 space-y-3 lg:order-1">
        <RouteSummaryBar
          totalDist={totalDist}
          totalTime={totalTime}
          stopCount={stops.length}
          onExport={() => exportCalendar(trip, stops, legs)}
          calendarUrl={googleCalendarUrl(trip, stops)}
        />
        <RouteActions
          canSuggest={!ctx.closed && stops.length > 1}
          located={located}
          onSuggest={() => setSuggesting(true)}
        />
        <p className="text-xs text-muted-foreground">
          Drag the handle (or use the arrows) to reorder. Tap a travel chip to change how you get
          there. Everyone sees changes instantly.
        </p>
        <RouteOrderHint stops={stops} />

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
                    {next && (
                      <LegRow
                        from={s}
                        to={next}
                        {...(leg !== undefined && { leg })}
                        onMode={(m) => changeMode(s, next, m)}
                        onInsert={() => setEditing({ stop: null, afterIndex: i })}
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          </SortableContext>
        </DndContext>
        {!ctx.closed && (
          <Button
            className="w-full"
            onClick={() => setEditing({ stop: null, afterIndex: stops.length - 2 })}
          >
            <Plus /> Add stop
          </Button>
        )}
      </div>

      <div className="order-1 lg:order-2">
        <div
          data-tour="route-map"
          className="h-[200px] overflow-hidden rounded-[10px] border-2 border-ink bg-card shadow-card sm:h-[300px] lg:sticky lg:top-24 lg:h-[calc(100dvh-8.5rem)]"
        >
          <RouteMap stops={stops} legs={legs} timeZone={trip.timeZone} />
        </div>
        <MapLegend modes={usedModes} />
      </div>

      <StopSheet state={editing} onClose={() => setEditing(null)} />
      {suggesting && <SuggestTimesDialog onClose={() => setSuggesting(false)} />}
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
        if (!a || !b) continue;
        if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) continue;
        const leg = legs.find((candidate) => candidate.fromId === a.id && candidate.toId === b.id);
        const mode = leg?.mode ?? "car";
        const key = `${a.lat},${a.lng}>${b.lat},${b.lng}|${mode}`;
        if (leg?.geoKey === key || busy.current.has(key)) continue;
        busy.current.add(key);
        const route = await routeBetween(
          { lat: a.lat, lng: a.lng },
          { lat: b.lat, lng: b.lng },
          mode,
        );
        if (cancelled) return;
        try {
          await setLeg(ctx.trip.id, ctx.actor, a.id, b.id, {
            mode,
            distanceM: Math.round(route.distanceM),
            durationS: Math.round(route.durationS),
            estimated: route.estimated,
            geometry: JSON.stringify(route.path),
            geoKey: key,
          });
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
