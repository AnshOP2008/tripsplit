import { useMemo, useState } from "react";
import type { Category } from "@/lib/domain";
import type { SplitType } from "@/lib/money";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import type { InitialExpenseFields } from "./expense-sheet-actions";

/** The plain form fields of the expense sheet, with the exact time of the expense. */
export function useExpenseFields(initial: InitialExpenseFields, openedAt: number, tz: string) {
  const [amount, setAmount] = useState(initial.amount);
  const [currency, setCurrency] = useState(initial.currency);
  const [title, setTitle] = useState(initial.title);
  const [category, setCategory] = useState<Category>(initial.category);
  const [when, setWhen] = useState(() => toLocalInput(openedAt, tz));
  const [paidBy, setPaidBy] = useState(initial.paidBy);
  const [splitType, setSplitType] = useState<SplitType>(initial.splitType);
  const [stopId, setStopId] = useState(initial.stopId);
  const [isFixed, setIsFixed] = useState(initial.isFixed);
  const [notes, setNotes] = useState(initial.notes);

  // Exact time of the expense. The datetime field only has minute precision, so unless the user edits
  // the time we keep the exact millisecond (matters for someone who joined a few seconds ago).
  const [exactAt, setExactAt] = useState<number | null>(openedAt);
  const spentAt = useMemo(
    () => exactAt ?? (when ? fromLocalInput(when, tz) : 0),
    [exactAt, when, tz],
  );
  /** The user typed a new time: from then on the exact millisecond no longer applies. */
  const editWhen = (value: string) => {
    setWhen(value);
    setExactAt(null);
  };
  /** A scanned or typed date keeps the time of day already in the field. */
  const setDate = (date: string) => editWhen(`${date}T${when.slice(11, 16) || "12:00"}`);

  return {
    ...{ amount, setAmount, currency, setCurrency, title, setTitle, category, setCategory },
    ...{ when, editWhen, setDate, paidBy, setPaidBy, splitType, setSplitType, spentAt },
    ...{ stopId, setStopId, isFixed, setIsFixed, notes, setNotes },
  };
}
