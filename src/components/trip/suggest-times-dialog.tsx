"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ConflictError, startOfDay, updateStop } from "@/lib/db/ops";
import { estimateRoute, formatDuration } from "@/lib/geo";
import { suggestTimes } from "@/lib/route-suggest";
import { formatDateTime, fromLocalInput, toLocalInput } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";

/** Proposes arrive/leave times for every stop from the travel times; nothing changes until you apply. */
function saveErrorMessage(error: unknown): string {
  if (error instanceof ConflictError) {
    return "Someone else just edited a stop. Check the new times and try again.";
  }
  return error instanceof Error ? error.message : String(error);
}

export function SuggestTimesDialog({ onClose }: { onClose: () => void }) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const { stops, legs } = ctx;
  const tz = trip.timeZone;
  const [startText, setStartText] = useState(() =>
    toLocalInputSafe(stops[0]?.departAt ?? startOfDay(trip.startDate, tz) + 8 * 3_600_000, tz),
  );
  const [stayH, setStayH] = useState(3);
  const [saving, setSaving] = useState(false);
  const startAt = fromLocalInputSafe(startText, tz);
  const legSecs = stops.slice(0, -1).map((a, i) => {
    const b = stops[i + 1];
    if (!b) return null;
    const leg = legs.find((l) => l.fromId === a.id && l.toId === b.id);
    if (leg?.durationS) return leg.durationS;
    if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return null;
    return estimateRoute({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }, leg?.mode ?? "car")
      .durationS;
  });
  const plan = startAt ? suggestTimes(stops, legSecs, startAt, stayH) : [];
  const changed = plan.filter((p, i) => {
    const s = stops[i];
    return !s || p.arriveAt !== (s.arriveAt ?? null) || p.departAt !== (s.departAt ?? null);
  });
  const t = (v: number | null) =>
    v
      ? formatDateTime(v, tz, {
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "numeric",
          minute: "2-digit",
        })
      : "—";

  async function apply() {
    setSaving(true);
    try {
      for (const p of changed) {
        const s = stops.find((x) => x.id === p.id);
        if (s) {
          await updateStop(trip.id, ctx.actor, s, { arriveAt: p.arriveAt, departAt: p.departAt });
        }
      }
      toast.success(`Updated times for ${changed.length} stop${changed.length === 1 ? "" : "s"}`);
      onClose();
    } catch (e) {
      toast.error(saveErrorMessage(e));
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Suggested times</DialogTitle>
          <DialogDescription>
            From when you leave the first stop, plus the travel time of each leg (rounded up to 15
            min). Stays you already planned are kept.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-semibold">
            Leave {stops[0]?.name}
            <input
              type="datetime-local"
              value={startText}
              onChange={(e) => setStartText(e.target.value)}
              className="h-10 w-full rounded-[8px] border-2 border-ink bg-card px-2 text-sm font-normal"
            />
          </label>
          <label className="space-y-1 text-sm font-semibold">
            Stay at new stops (hours)
            <input
              type="number"
              min={0}
              max={72}
              value={stayH}
              onChange={(e) => setStayH(Math.min(72, Math.max(0, Number(e.target.value) || 0)))}
              className="h-10 w-full rounded-[8px] border-2 border-ink bg-card px-2 text-sm font-normal"
            />
          </label>
        </div>
        {!startAt ? (
          <p className="text-sm text-destructive">Pick a valid start time.</p>
        ) : (
          <ol
            className="max-h-[45dvh] space-y-1.5 overflow-y-auto text-sm"
            aria-label="Suggested schedule"
          >
            {plan.map((p, i) => {
              const s = stops[i];
              if (!s) return null;
              const diff =
                p.arriveAt !== (s.arriveAt ?? null) || p.departAt !== (s.departAt ?? null);
              return (
                <li
                  key={p.id}
                  className={cn(
                    "rounded-[8px] border-2 px-2.5 py-1.5",
                    diff ? "border-primary bg-primary/10" : "border-border",
                  )}
                >
                  <p className="font-semibold">
                    {i + 1}. {s.name}
                  </p>
                  <p className="text-xs text-muted-foreground tabular">
                    {i > 0 && <>Arrive {t(p.arriveAt)}</>}
                    {i > 0 && p.departAt && " · "}
                    {p.departAt && <>Leave {t(p.departAt)}</>}
                  </p>
                  {i < plan.length - 1 && legSecs[i] && (
                    <p className="text-[11px] text-muted-foreground">
                      then {formatDuration(legSecs[i] ?? 0)} to {stops[i + 1]?.name}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={apply} disabled={saving || !startAt || changed.length === 0}>
            {changed.length
              ? `Apply to ${changed.length} stop${changed.length === 1 ? "" : "s"}`
              : "Already up to date"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function toLocalInputSafe(t: number, tz: string) {
  try {
    return toLocalInput(t, tz);
  } catch {
    return "";
  }
}
export function fromLocalInputSafe(v: string, tz: string): number | null {
  if (!v) return null;
  const t = fromLocalInput(v, tz);
  return Number.isFinite(t) ? t : null;
}
