"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, Field, Spinner } from "@/components/bits";
import { PlaceInput } from "@/components/place-input";
import { addStop, ConflictError, updateStop } from "@/lib/db/ops";
import type { Member, Stop } from "@/lib/domain";
import type { Place } from "@/lib/geo";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import { useTripCtx } from "./context";
import { Suggestions, Weather } from "./stop-extras";

/** The stop's saved map pin, if it has coordinates. */
const placeOf = (stop: Stop | null): Place | null =>
  stop?.lat != null ? { name: stop.name, label: stop.place ?? stop.name, lat: stop.lat, lng: stop.lng! } : null;

/** Add a stop (after `afterIndex`) or edit one: place, arrive/leave times, notes, who skips it, plus weather and AI ideas. */
export function StopSheet({ state, onClose }: { state: { stop: Stop | null; afterIndex: number } | null; onClose: () => void }) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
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
    setPlace(placeOf(stop));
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
        await addStop(trip.id, ctx.actor, ctx.stops, ctx.legs, data, state!.afterIndex);
        toast.success(before && after ? `Added ${data.name} between ${before.name} and ${after.name}` : `Added ${data.name}`);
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
    <Sheet open={!!state} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        <SheetHeader className="border-b p-4">
          <SheetTitle>{stop ? `Edit ${stop.name}` : "Add a stop"}</SheetTitle>
          <SheetDescription>
            {!stop && before && after ? `Between ${before.name} and ${after.name}` : stop ? "Changes are visible to everyone right away." : "New stop"}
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
            <SkipperPicker
              members={ctx.members}
              skipped={skipped}
              onToggle={(id) => setSkipped((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))}
            />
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

/** Toggle chips for the members skipping this stop (left out of expenses tagged to it by default). */
function SkipperPicker({ members, skipped, onToggle }: { members: Member[]; skipped: string[]; onToggle: (memberId: string) => void }) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">Who’s skipping this stop?</p>
      <p className="text-xs text-muted-foreground">They’re left out by default when someone adds an expense tagged to this stop.</p>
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
