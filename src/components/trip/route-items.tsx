"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  GripVertical,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  UserX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  isTravelMode,
  pinOf,
  TRAVEL_MODES,
  type Leg,
  type Stop,
  type TravelMode,
} from "@/lib/domain";
import { MODE_META, tint } from "@/lib/labels";
import { estimateRoute, formatDistance, formatDuration } from "@/lib/geo";
import { googleFlights, googleMapsDirections, suggestMode } from "@/lib/route-suggest";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";
import { useNow } from "@/lib/use-now";

function stopRole(index: number, count: number): "Start" | "End" | null {
  if (index === 0) return "Start";
  return index === count - 1 ? "End" : null;
}

function legText(leg: Leg | undefined, hasCoordinates: boolean): string {
  if (leg?.distanceM) {
    return `${formatDuration(leg.durationS ?? 0)} · ${leg.estimated ? "≈ " : ""}${formatDistance(leg.distanceM)}`;
  }
  return hasCoordinates ? "calculating…" : "";
}

export function StopCard({
  stop,
  index,
  count,
  onEdit,
  onDelete,
  onMove,
}: {
  stop: Stop;
  index: number;
  count: number;
  onEdit: () => void;
  onDelete: () => void;
  onMove: (direction: number) => void;
}) {
  const ctx = useTripCtx();
  const now = useNow(60_000);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: stop.id,
    disabled: ctx.closed,
  });
  const isEnd = index === 0 || index === count - 1;
  const role = stopRole(index, count);
  const skippers = (stop.skippedBy ?? []).map((id) => ctx.memberById.get(id)?.name).filter(Boolean);
  const fresh =
    stop.version === 1 && now - stop.updatedAt < 15 * 60_000 && stop.updatedBy !== ctx.actor.uid;
  const addedBy = fresh ? ctx.members.find((m) => m.uid === stop.updatedBy)?.name : null;
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("relative flex gap-3", isDragging && "z-10 opacity-90")}
    >
      <div className="flex w-8 shrink-0 justify-center pt-3">
        <span
          className={cn(
            "grid size-8 place-items-center rounded-full border-2 text-[13px] font-bold",
            isEnd ? "border-ink bg-primary text-primary-foreground" : "border-primary-text bg-card",
          )}
        >
          {index + 1}
        </span>
      </div>
      <div
        className={cn(
          "min-w-0 flex-1 rounded-[10px] border-2 border-ink bg-card p-3 shadow-btn",
          fresh && "outline-2 outline-offset-2 outline-primary",
        )}
      >
        <div className="flex items-start gap-2">
          <StopCardDetails
            stop={stop}
            role={role}
            addedBy={addedBy}
            skippers={skippers}
            timeZone={ctx.trip.timeZone}
          />
          {!ctx.closed && (
            <button
              className="grid size-10 shrink-0 cursor-grab touch-none place-items-center rounded-[8px] text-muted-foreground hover:bg-muted active:cursor-grabbing"
              aria-label={`Drag ${stop.name}`}
              {...attributes}
              {...listeners}
            >
              <GripVertical className="size-5" />
            </button>
          )}
        </div>
        <StopCardActions
          stop={stop}
          index={index}
          count={count}
          closed={ctx.closed}
          onEdit={onEdit}
          onDelete={onDelete}
          onMove={onMove}
        />
      </div>
    </div>
  );
}

/** Name, place, times, notes and who skips the stop. */
function StopCardDetails({
  stop,
  role,
  addedBy,
  skippers,
  timeZone,
}: {
  stop: Stop;
  role: string | null;
  addedBy: string | null | undefined;
  skippers: (string | undefined)[];
  timeZone: string;
}) {
  const stay = stop.arriveAt && stop.departAt ? stop.departAt - stop.arriveAt : null;
  const time = (timestamp: number) =>
    formatDateTime(timestamp, timeZone, { weekday: "short", hour: "numeric", minute: "2-digit" });
  return (
    <div className="min-w-0 flex-1">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-heading text-[15px] font-bold">
        {stop.name}
        {role && <span className="eyebrow">{role}</span>}
        {addedBy && (
          <Badge variant="default" className="h-5 text-[10px]">
            New · added by {addedBy}
          </Badge>
        )}
      </p>
      {stop.place && stop.place !== stop.name && (
        <p className="truncate text-xs text-muted-foreground">{stop.place}</p>
      )}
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
  );
}

/** Edit, remove and move up/down buttons under a stop. */
function StopCardActions({
  stop,
  index,
  count,
  closed,
  onEdit,
  onDelete,
  onMove,
}: {
  stop: Stop;
  index: number;
  count: number;
  closed: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onMove: (direction: number) => void;
}) {
  return (
    <div className="mt-1.5 -mb-1 flex items-center gap-0.5 border-t pt-1.5">
      <Button size="xs" variant="ghost" onClick={onEdit} aria-label={`Edit ${stop.name}`}>
        <Pencil /> Edit
      </Button>
      {!closed && (
        <>
          <Button
            size="icon-xs"
            variant="ghost"
            onClick={onDelete}
            aria-label={`Remove ${stop.name}`}
          >
            <Trash2 />
          </Button>
          <span className="ml-auto" />
          <Button
            size="icon-xs"
            variant="ghost"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            aria-label={`Move ${stop.name} up`}
          >
            <ChevronUp />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            disabled={index === count - 1}
            onClick={() => onMove(1)}
            aria-label={`Move ${stop.name} down`}
          >
            <ChevronDown />
          </Button>
        </>
      )}
    </div>
  );
}

export function LegRow({
  from,
  to,
  leg,
  onMode,
  onInsert,
}: {
  from: Stop;
  to: Stop;
  leg?: Leg | undefined;
  onMode: (mode: TravelMode) => void;
  onInsert: () => void;
}) {
  const ctx = useTripCtx();
  const mode = leg?.mode ?? "car";
  const modeMeta = MODE_META[mode];
  return (
    <div className="flex items-stretch gap-3">
      <div className="flex w-8 shrink-0 justify-center" aria-hidden>
        <span
          className="w-0 border-l-[3px] border-dashed"
          style={{ borderColor: modeMeta.color }}
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 py-2.5">
        <label
          className="relative inline-flex h-9 items-center rounded-[8px] border-2 border-ink bg-card pr-7 pl-2 text-[13px] font-semibold"
          style={{ color: modeMeta.color, background: tint(modeMeta.color, 12) }}
        >
          <modeMeta.icon className="pointer-events-none size-4 shrink-0" aria-hidden />
          <select
            className="absolute inset-0 cursor-pointer appearance-none bg-transparent pr-7 pl-7 text-[13px] font-semibold text-foreground disabled:cursor-default"
            value={mode}
            onChange={(e) => isTravelMode(e.target.value) && onMode(e.target.value)}
            disabled={ctx.closed}
            aria-label={`Travel mode from ${from.name} to ${to.name}`}
          >
            {TRAVEL_MODES.map((option) => (
              <option key={option} value={option}>
                {MODE_META[option].label}
              </option>
            ))}
          </select>
          <span className="invisible pl-1.5 text-foreground" aria-hidden>
            {modeMeta.label}
          </span>
          <ChevronDown
            className="pointer-events-none absolute right-1.5 size-4 text-foreground"
            aria-hidden
          />
        </label>
        <span className="text-xs text-muted-foreground tabular">
          {legText(leg, from.lat != null && to.lat != null)}
        </span>
        {from.lat != null && to.lat != null && (
          <LegHelp from={from} to={to} mode={mode} onMode={onMode} />
        )}
        {!ctx.closed && (
          <Button
            size="xs"
            variant="ghost"
            className="ml-auto text-primary-text"
            onClick={onInsert}
            aria-label={`Stop here: add a stop between ${from.name} and ${to.name}`}
          >
            <Plus /> Stop here
          </Button>
        )}
      </div>
    </div>
  );
}

/** Directions in Google Maps (free link, no API key) and a hint when another way of travelling is clearly faster. */
export function LegHelp({
  from,
  to,
  mode,
  onMode,
}: {
  from: Stop;
  to: Stop;
  mode: TravelMode;
  onMode: (mode: TravelMode) => void;
}) {
  const ctx = useTripCtx();
  const fromPin = pinOf(from);
  const toPin = pinOf(to);
  if (!fromPin || !toPin) return null;
  const best = suggestMode(fromPin, toPin);
  const current = estimateRoute(fromPin, toPin, mode).durationS;
  const faster = best.mode !== mode && best.durationS < current * 0.8;
  const href =
    mode === "flight"
      ? googleFlights(from.name, to.name)
      : googleMapsDirections([fromPin, toPin], mode);
  return (
    <>
      <Button
        size="xs"
        variant="ghost"
        nativeButton={false}
        render={
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Directions from ${from.name} to ${to.name} in Google Maps`}
          />
        }
      >
        <ExternalLink /> Directions
      </Button>
      {faster && !ctx.closed && (
        <button
          onClick={() => onMode(best.mode)}
          className="inline-flex items-center gap-1 rounded-full border-2 border-dashed border-primary-text px-2 py-0.5 text-[11px] font-semibold text-primary-text hover:bg-primary/10"
          title={best.reason}
          aria-label={`${MODE_META[best.mode].label} ≈ ${formatDuration(best.durationS)}: suggested. ${best.reason}. Tap to use it.`}
        >
          <Sparkles className="size-3" /> {MODE_META[best.mode].label} ≈{" "}
          {formatDuration(best.durationS)}
        </button>
      )}
    </>
  );
}
