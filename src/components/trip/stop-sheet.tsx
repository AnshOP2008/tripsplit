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
    <Sheet open={!!state} onOpenChange={(isOpen) => !isOpen && onClose()}>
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

/** Why a stop could not be saved, in words for the toast. */
function saveErrorText(error: unknown) {
  if (error instanceof ConflictError) {
    return "Someone else edited this stop just now. Their version is shown; re-open to edit.";
  }
  return error instanceof Error ? error.message : String(error);
}

/** The line under the sheet title: where the new stop goes, or what editing does. */
function sheetDescription(stop: Stop | null, before: Stop | undefined, after: Stop | undefined) {
  if (stop) return "Changes are visible to everyone right away.";
  return before && after ? `Between ${before.name} and ${after.name}` : "New stop";
}

/** The stop fields as saved: trimmed text, the picked place's coordinates (or none). */
function stopData({
  name,
  place,
  arriveAt,
  departAt,
  notes,
}: {
  name: string;
  place: Place | null;
  arriveAt: number | null;
  departAt: number | null;
  notes: string;
}) {
  return {
    name: name.trim(),
    place: place?.label ?? name.trim(),
    lat: place?.lat ?? null,
    lng: place?.lng ?? null,
    arriveAt,
    departAt,
    notes: notes.trim(),
  };
}

/** Toast text after adding a stop, mentioning its neighbours when it went between two. */
function addedMessage(name: string, before: Stop | undefined, after: Stop | undefined) {
  if (before && after) return `Added ${name} between ${before.name} and ${after.name}`;
  return `Added ${name}`;
}

const DEPART_BEFORE_ARRIVE = "Departure is before arrival";

/** The form's starting values: the stop being edited, or blanks for a new one. */
function initialStopFields(stop: Stop | null, timeZone: string) {
  return {
    name: stop?.name ?? "",
    place: placeOf(stop),
    arrive: localTimeOrBlank(stop?.arriveAt, timeZone),
    depart: localTimeOrBlank(stop?.departAt, timeZone),
    notes: stop?.notes ?? "",
    skipped: stop?.skippedBy ?? [],
  };
}

function StopForm({ stop, afterIndex, onClose }: StopSheetState & { onClose: () => void }) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const tz = trip.timeZone;
  const [initial] = useState(() => initialStopFields(stop, tz));
  const [name, setName] = useState(initial.name);
  const [place, setPlace] = useState<Place | null>(initial.place);
  const [arrive, setArrive] = useState(initial.arrive);
  const [depart, setDepart] = useState(initial.depart);
  const [notes, setNotes] = useState(initial.notes);
  const [skipped, setSkipped] = useState<string[]>(initial.skipped);
  const [saving, setSaving] = useState(false);

  const before = ctx.stops[afterIndex];
  const after = stop ? undefined : ctx.stops[afterIndex + 1];
  const arriveAt = arrive ? fromLocalInput(arrive, tz) : null;
  const departAt = depart ? fromLocalInput(depart, tz) : null;
  const timeError = arriveAt && departAt && departAt < arriveAt ? DEPART_BEFORE_ARRIVE : null;

  async function save() {
    if (!name.trim() || timeError) return;
    setSaving(true);
    const data = stopData({ name, place, arriveAt, departAt, notes });
    try {
      if (stop) {
        await updateStop(trip.id, ctx.actor, stop, { ...data, skippedBy: skipped });
        toast.success(`${data.name} updated`);
      } else {
        await addStop(trip.id, ctx.actor, ctx.stops, ctx.legs, data, afterIndex);
        toast.success(addedMessage(data.name, before, after));
      }
      onClose();
    } catch (error) {
      toast.error(saveErrorText(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <SheetHeader className="border-b p-4">
        <SheetTitle>{stop ? `Edit ${stop.name}` : "Add a stop"}</SheetTitle>
        <SheetDescription>{sheetDescription(stop, before, after)}</SheetDescription>
      </SheetHeader>
      <div className="space-y-4 p-4">
        <StopFormFields
          autoFocus={!stop}
          name={name}
          onName={(value) => {
            setName(value);
            setPlace(null);
          }}
          onPickPlace={(picked) => {
            setName(picked.name);
            setPlace(picked);
          }}
          arrive={arrive}
          onArrive={setArrive}
          depart={depart}
          onDepart={setDepart}
          timeError={timeError}
          notes={notes}
          onNotes={setNotes}
        />
        {stop && (
          <SkipperPicker
            members={ctx.members}
            skipped={skipped}
            onToggle={(id) =>
              setSkipped((current) =>
                current.includes(id)
                  ? current.filter((skippedId) => skippedId !== id)
                  : [...current, id],
              )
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

/** A saved time as the value of a datetime-local input, or blank when there is none. */
function localTimeOrBlank(timestamp: number | null | undefined, timeZone: string) {
  return timestamp ? toLocalInput(timestamp, timeZone) : "";
}

/** Place search, arrive/leave times and notes. */
function StopFormFields({
  autoFocus,
  name,
  onName,
  onPickPlace,
  arrive,
  onArrive,
  depart,
  onDepart,
  timeError,
  notes,
  onNotes,
}: {
  autoFocus: boolean;
  name: string;
  onName: (value: string) => void;
  onPickPlace: (picked: Place) => void;
  arrive: string;
  onArrive: (value: string) => void;
  depart: string;
  onDepart: (value: string) => void;
  timeError: string | null;
  notes: string;
  onNotes: (value: string) => void;
}) {
  return (
    <>
      <Field label="Place" htmlFor="stopname">
        <PlaceInput
          id="stopname"
          value={name}
          onChange={onName}
          onPick={onPickPlace}
          placeholder="Search a city or place"
          autoFocus={autoFocus}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Arrive" htmlFor="arr">
          <Input
            id="arr"
            type="datetime-local"
            value={arrive}
            onChange={(e) => onArrive(e.target.value)}
          />
        </Field>
        <Field label="Leave" htmlFor="dep" error={timeError}>
          <Input
            id="dep"
            type="datetime-local"
            value={depart}
            onChange={(e) => onDepart(e.target.value)}
          />
        </Field>
      </div>
      <Field label="Notes" htmlFor="snotes">
        <Textarea
          id="snotes"
          value={notes}
          onChange={(e) => onNotes(e.target.value)}
          maxLength={500}
          placeholder="Hotel, meeting point, plans…"
        />
      </Field>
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
        {members.map((member) => {
          const on = skipped.includes(member.id);
          return (
            <button
              key={member.id}
              type="button"
              onClick={() => onToggle(member.id)}
              aria-pressed={on}
              className={`flex items-center gap-1.5 rounded-full border py-1 pr-2.5 pl-1 text-xs ${on ? "border-destructive bg-destructive/10 line-through" : ""}`}
            >
              <Avatar name={member.name} color={member.color} size={20} /> {member.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
