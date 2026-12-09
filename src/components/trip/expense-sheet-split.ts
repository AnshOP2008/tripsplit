import { useMemo, useState } from "react";
import { isActiveAt, type SplitType } from "@/lib/money";
import { buildParticipants, defaultSelection, type RowState } from "@/lib/expense-form";
import type { TripCtx } from "./context";
import { previewSplit } from "./expense-sheet-parts";

type Rows = Record<string, RowState>;

interface SplitInputs {
  initialRows: Rows;
  editing: boolean;
  spentAt: number;
  stopId: string;
  splitType: SplitType;
  currency: string;
  amountMinor: number;
  title: string;
  paidBy: string;
}

/** Who shares an expense, their amounts, the live preview and whether anyone ineligible is ticked. */
export function useExpenseSplit(ctx: TripCtx, inputs: SplitInputs) {
  const { initialRows, editing, spentAt, stopId, splitType, currency, amountMinor } = inputs;
  const { title, paidBy } = inputs;
  const [savedRows, setRows] = useState<Rows>(initialRows);
  const [touchedSplit, setTouchedSplit] = useState(editing);

  // Late-joiner rule: until the user changes the split by hand, who shares it follows the date and the tagged stop.
  const skippedAtStop = ctx.stops.find((stop) => stop.id === stopId)?.skippedBy;
  const rows = useMemo(
    () =>
      touchedSplit ? savedRows : defaultSelection(ctx.members, savedRows, spentAt, skippedAtStop),
    [touchedSplit, savedRows, ctx.members, spentAt, skippedAtStop],
  );
  /** Applies a hand edit to the split; from then on the selection no longer follows the date. */
  function editRows(update: (current: Rows) => Rows) {
    setTouchedSplit(true);
    setRows(update(rows));
  }

  const participants = useMemo(
    () => buildParticipants(ctx.members, rows, splitType, currency, spentAt),
    [ctx.members, rows, splitType, currency, spentAt],
  );
  const hasIneligible = ctx.members.some(
    (member) => rows[member.id]?.on && !isActiveAt(member, spentAt),
  );
  const preview = useMemo(
    () => previewSplit({ amountMinor, participants, title, currency, paidBy, spentAt, splitType }),
    [amountMinor, participants, title, currency, paidBy, spentAt, splitType],
  );
  return { rows, editRows, participants, hasIneligible, preview };
}
