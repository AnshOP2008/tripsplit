import { toast } from "sonner";
import type { Expense } from "@/lib/domain";
import { addExpense, ConflictError, deleteExpense, updateExpense } from "@/lib/db/ops";
import { formatMoney } from "@/lib/money";
import { errorMessage } from "./expense-sheet-actions";
import type { TripCtx } from "./context";

export type ExpenseDraft = Parameters<typeof addExpense>[2];

/** Saves a new or edited expense and tells the user how it went; true when it was saved. */
export async function saveExpense(
  ctx: TripCtx,
  expense: Expense | null,
  draft: ExpenseDraft,
): Promise<boolean> {
  try {
    if (expense) await updateExpense(ctx.trip.id, ctx.actor, expense, draft);
    else await addExpense(ctx.trip.id, ctx.actor, draft);
    toast.success(
      expense
        ? "Expense updated"
        : `Added ${formatMoney(draft.amount, draft.currency)} · ${draft.title}`,
    );
    return true;
  } catch (error) {
    if (error instanceof ConflictError) {
      toast.error("Someone edited this expense at the same time", {
        description: "Their change is shown now. Re-open it to apply yours.",
      });
    } else {
      toast.error("Couldn't save", { description: errorMessage(error) });
    }
    return false;
  }
}

/** Deletes an expense (it can be restored from the Expenses tab); true when it was deleted. */
export async function removeExpense(ctx: TripCtx, expense: Expense): Promise<boolean> {
  try {
    await deleteExpense(ctx.trip.id, ctx.actor, expense);
    toast.success("Expense deleted", {
      description: "You can restore it from the Expenses tab.",
    });
    return true;
  } catch (error) {
    toast.error("Couldn't delete", { description: errorMessage(error) });
    return false;
  }
}
