"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, Field, Spinner } from "@/components/bits";
import { PlaceInput } from "@/components/place-input";
import { addStop, ConflictError, updateStop } from "@/lib/db/ops";
import { pinOf, type Member, type Stop } from "@/lib/domain";
import type { Place } from "@/lib/geo";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import { useTripCtx } from "./context";
import { Suggestions, Weather } from "./stop-extras";

/** The stop's saved map pin, if it has coordinates. */
function placeOf(stop: Stop | null): Place | null {
  const pin = stop && pinOf(stop);
  return stop && pin ? { name: stop.name, label: stop.place ?? stop.name, ...pin } : null;
}

interface StopSheetState {
  stop: Stop | null;
  afterIndex: number;
}

/** Add a stop (after `afterIndex`) or edit one: place, arrive/leave times, notes, who skips it, plus weather and AI ideas. */
export function StopSheet({
  state,
  onClose,
}: {
  state: StopSheetState | null;
  onClose: () => void;
}) {
  // Keep showing the last stop while the sheet slides shut, and start a fresh form for each opening.
  const [shown, setShown] = useState({ state, opening: 0 });
  if (state && state !== shown.state) setShown({ state, opening: shown.opening + 1 });

  return (
    <Sheet open={!!state} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        {shown.state && (
          <StopForm
            key={shown.opening}
            stop={shown.state.stop}
            afterIndex={shown.state.afterIndex}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function StopForm({ stop, afterIndex, onClose }: StopSheetState & { onClose: () => void }) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const tz = trip.timeZone;
  const [name, setName] = useState(stop?.name ?? "");
  const [place, setPlace] = useState<Place | null>(() => placeOf(stop));
  const [arrive, setArrive] = useState(() =>
    stop?.arriveAt ? toLocalInput(stop.arriveAt, tz) : "",
  );
  const [depart, setDepart] = useState(() =>
    stop?.departAt ? toLocalInput(stop.departAt, tz) : "",
  );
  const [notes, setNotes] = useState(stop?.notes ?? "");
  const [skipped, setSkipped] = useState<string[]>(stop?.skippedBy ?? []);
  const [saving, setSaving] = useState(false);

  const before = ctx.stops[afterIndex];
  const after = stop ? undefined : ctx.stops[afterIndex + 1];
  const arriveAt = arrive ? fromLocalInput(arrive, tz) : null;
  const departAt = depart ? fromLocalInput(depart, tz) : null;
  const timeError =
    arriveAt && departAt && departAt < arriveAt ? "Departure is before arrival" : null;

  async function save() {
    if (!name.trim() || timeError) return;
    setSaving(true);
    const data = {
      name: name.trim(),
      place: place?.label ?? name.trim(),
      lat: place?.lat ?? null,
      lng: place?.lng ?? null,
      arriveAt,
      departAt,
      notes: notes.trim(),
    };
    try {
      if (stop) {
        await updateStop(trip.id, ctx.actor, stop, { ...data, skippedBy: skipped });
        toast.success(`${data.name} updated`);
      } else {
        await addStop(trip.id, ctx.actor, ctx.stops, ctx.legs, data, afterIndex);
        toast.success(
          before && after
            ? `Added ${data.name} between ${before.name} and ${after.name}`
            : `Added ${data.name}`,
        );
      }
      onClose();
    } catch (e) {
      toast.error(
        e instanceof ConflictError
          ? "Someone else edited this stop just now. Their version is shown; re-open to edit."
          : e instanceof Error
            ? e.message
            : String(e),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <SheetHeader className="border-b p-4">
        <SheetTitle>{stop ? `Edit ${stop.name}` : "Add a stop"}</SheetTitle>
        <SheetDescription>
          {!stop && before && after
            ? `Between ${before.name} and ${after.name}`
            : stop
              ? "Changes are visible to everyone right away."
              : "New stop"}
        </SheetDescription>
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
            <Input
              id="arr"
              type="datetime-local"
              value={arrive}
              onChange={(e) => setArrive(e.target.value)}
            />
          </Field>
          <Field label="Leave" htmlFor="dep" error={timeError}>
            <Input
              id="dep"
              type="datetime-local"
              value={depart}
              onChange={(e) => setDepart(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Notes" htmlFor="snotes">
          <Textarea
            id="snotes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={500}
            placeholder="Hotel, meeting point, plans…"
          />
        </Field>
        {stop && (
          <SkipperPicker
            members={ctx.members}
            skipped={skipped}
            onToggle={(id) =>
              setSkipped((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
            }
          />
        )}
        {!ctx.closed && (
          <Button
            className="h-10 w-full"
            onClick={save}
            disabled={!name.trim() || !!timeError || saving}
          >
            {saving && <Spinner />} {stop ? "Save stop" : "Add stop"}
          </Button>
        )}
        {stop && <Weather stop={stop} />}
        {stop && <Suggestions stop={stop} />}
      </div>
    </>
  );
}

/** Toggle chips for the members skipping this stop (left out of expenses tagged to it by default). */
function SkipperPicker({
  members,
  skipped,
  onToggle,
}: {
  members: Member[];
  skipped: string[];
  onToggle: (memberId: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">Who’s skipping this stop?</p>
      <p className="text-xs text-muted-foreground">
        They’re left out by default when someone adds an expense tagged to this stop.
      </p>
      <div className="flex flex-wrap gap-2">
        {members.map((m) => {
          const on = skipped.includes(m.id);
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onToggle(m.id)}
              aria-pressed={on}
              className={`flex items-center gap-1.5 rounded-full border py-1 pr-2.5 pl-1 text-xs ${on ? "border-destructive bg-destructive/10 line-through" : ""}`}
            >
              <Avatar name={m.name} color={m.color} size={20} /> {m.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
