"use client";

import { AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Field, NativeSelect } from "@/components/bits";
import type { Category, Stop } from "@/lib/domain";
import { CATEGORY_META } from "@/lib/labels";

/** "What was it?" title and "When" date-time inputs. */
export function TitleWhenFields({
  title,
  onTitle,
  category,
  when,
  onWhen,
}: {
  title: string;
  onTitle: (v: string) => void;
  category: Category;
  when: string;
  onWhen: (v: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="What was it?" htmlFor="title">
        <Input
          id="title"
          value={title}
          onChange={(e) => onTitle(e.target.value)}
          placeholder={`e.g. ${category === "food" ? "Dinner" : CATEGORY_META[category].label}`}
          maxLength={80}
        />
      </Field>
      <Field label="When" htmlFor="when">
        <Input
          id="when"
          type="datetime-local"
          value={when}
          onChange={(e) => onWhen(e.target.value)}
        />
      </Field>
    </div>
  );
}

interface StopFixedNotesProps {
  stops: Stop[];
  stopId: string;
  onStopId: (id: string) => void;
  isFixed: boolean;
  onFixed: (v: boolean) => void;
  notes: string;
  onNotes: (v: string) => void;
}

/** Optional stop tag, fixed-cost switch and notes. */
export function StopFixedNotesFields({
  stops,
  stopId,
  onStopId,
  isFixed,
  onFixed,
  notes,
  onNotes,
}: StopFixedNotesProps) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label="At stop (optional)" htmlFor="stop">
          <NativeSelect id="stop" value={stopId} onChange={(e) => onStopId(e.target.value)}>
            <option value="">—</option>
            {stops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <label className="flex h-[42px] items-center justify-between gap-2 self-end rounded-[8px] border-2 border-ink px-3 text-sm">
          <span className="font-medium">Fixed cost</span>
          <Switch
            checked={isFixed}
            onCheckedChange={(v) => onFixed(!!v)}
            aria-label="Pre-booked / fixed cost"
          />
        </label>
      </div>
      <Field label="Notes (optional)" htmlFor="notes">
        <Input id="notes" value={notes} onChange={(e) => onNotes(e.target.value)} maxLength={200} />
      </Field>
    </>
  );
}

/** Warning that a matching expense was already added. */
export function DuplicateWarning({ title }: { title: string }) {
  return (
    <p
      className="flex items-start gap-2 rounded-[8px] border-2 border-warning bg-warning/10 p-2.5 text-xs"
      role="alert"
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
      Looks like “{title}” for the same amount was already added by the same person around this
      time. Save anyway if it’s a different expense.
    </p>
  );
}
