import { Trash2 } from "lucide-react";
import { SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/bits";
import { computeShares, formatMoney, isPositive, type SplitType } from "@/lib/money";
import { cn } from "@/lib/utils";

type ShareInput = Parameters<typeof computeShares>[0];

/** What the split would look like right now: per-person shares, or the reason there are none. */
export type SplitPreview = { shares: Map<string, number> | null; error: string | null };

/** Dry-runs the split so the form can show each share (or the error) before anything is saved. */
export function previewSplit({
  amountMinor,
  participants,
  title,
  currency,
  paidBy,
  spentAt,
  splitType,
}: {
  amountMinor: number;
  participants: ShareInput["participants"];
  title: string;
  currency: string;
  paidBy: string;
  spentAt: number;
  splitType: SplitType;
}): SplitPreview {
  if (!isPositive(amountMinor) || participants.length === 0) {
    return {
      shares: null,
      error: participants.length === 0 ? "Pick at least one person to split with" : null,
    };
  }
  try {
    return {
      shares: computeShares({
        id: "x",
        title: title || "Expense",
        amount: amountMinor,
        currency,
        fxRate: 1,
        paidBy,
        spentAt,
        splitType,
        participants,
      }),
      error: null,
    };
  } catch (e) {
    return { shares: null, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Hint under the amount field: the equal share when it is known, otherwise how many share it. */
export function splitHint({
  splitType,
  participantCount,
  amountMinor,
  currency,
}: {
  splitType: SplitType;
  participantCount: number;
  amountMinor: number;
  currency: string;
}) {
  const each =
    splitType === "equal" && participantCount > 0 && amountMinor > 0
      ? Math.floor(amountMinor / participantCount)
      : 0;
  if (each > 0) return `≈ ${formatMoney(each, currency)} each · ${participantCount} people`;
  if (participantCount > 0) return `${participantCount} people in the split`;
  return "Pick who shares it below";
}

/** Title plus the three progress bars (amount, payer, split). */
export function ExpenseSheetHeader({ editing, steps }: { editing: boolean; steps: boolean[] }) {
  return (
    <SheetHeader className="gap-2 px-4 pt-2 pb-3 md:px-6 md:pt-5">
      <SheetTitle className="font-heading text-xl font-bold">
        {editing ? "Edit expense" : "Add expense"}
      </SheetTitle>
      <div className="flex gap-1.5" aria-hidden>
        {steps.map((done, i) => (
          <span
            key={i}
            className={cn(
              "h-1.5 flex-1 rounded-full border border-ink transition-colors",
              done ? "bg-primary" : "bg-muted",
            )}
          />
        ))}
      </div>
      <SheetDescription className="text-xs">
        Splits are calculated exactly and always add up to the total.
      </SheetDescription>
    </SheetHeader>
  );
}

/** The save button's text: changes, the amount being added, or a plain save. */
function saveLabel(editing: boolean, amountMinor: number, currency: string) {
  if (editing) return "Save changes";
  return amountMinor > 0 ? `Add ${formatMoney(amountMinor, currency)}` : "Save expense";
}

/** Sticky save bar; admins editing an existing expense also get the delete button. */
export function ExpenseSheetFooter({
  editing,
  canDelete,
  onDelete,
  onSave,
  saveDisabled,
  saving,
  amountMinor,
  currency,
}: {
  editing: boolean;
  canDelete: boolean;
  onDelete: () => void;
  onSave: () => void;
  saveDisabled: boolean;
  saving: boolean;
  amountMinor: number;
  currency: string;
}) {
  return (
    <div className="sticky bottom-0 mt-auto flex gap-2 border-t-2 border-ink bg-card px-4 py-3 pb-[max(env(safe-area-inset-bottom),12px)] md:px-6">
      {editing && canDelete && (
        <Button
          variant="destructive"
          size="icon"
          className="size-12"
          onClick={onDelete}
          aria-label="Delete expense"
        >
          <Trash2 />
        </Button>
      )}
      <Button size="lg" className="flex-1" onClick={onSave} disabled={saveDisabled || saving}>
        {saving && <Spinner />}
        {saveLabel(editing, amountMinor, currency)}
      </Button>
    </div>
  );
}
