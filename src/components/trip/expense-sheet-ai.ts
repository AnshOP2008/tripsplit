import { useState } from "react";
import { toast } from "sonner";
import { parseExpenseText, scanReceipt, type ParsedExpense } from "@/lib/ai-client";
import type { RowState } from "@/lib/expense-form";
import { applyParsedExpense, errorMessage, onlyRowsOn } from "./expense-sheet-actions";
import type { useExpenseFields } from "./expense-sheet-fields";

type ExpenseFields = ReturnType<typeof useExpenseFields>;
import type { TripCtx } from "./context";

/** The "fill it in for me" box of the expense sheet: typed text or a receipt photo. */
export function useExpenseAi(
  ctx: TripCtx,
  fields: ExpenseFields,
  editRows: (update: (current: Record<string, RowState>) => Record<string, RowState>) => void,
) {
  const { setNotes } = fields;
  function applyParsed(parsed: ParsedExpense) {
    applyParsedExpense(parsed, ctx.members, ctx.me, {
      setAmount: fields.setAmount,
      setCurrency: fields.setCurrency,
      setTitle: fields.setTitle,
      setCategory: fields.setCategory,
      setPaidBy: fields.setPaidBy,
      setWhenFromDate: fields.setDate,
      selectOnly: (ids) => editRows((current) => onlyRowsOn(current, ids)),
    });
  }

  const baseCurrency = ctx.trip.baseCurrency;
  const [aiOpen, setAiOpen] = useState(false);
  const [aiText, setAiText] = useState("");
  const [aiBusy, setAiBusy] = useState<null | "text" | "scan">(null);

  async function runText() {
    if (!aiText.trim()) return;
    setAiBusy("text");
    try {
      const result = await parseExpenseText(
        aiText,
        ctx.members.map((member) => member.name),
        baseCurrency,
        ctx.me?.name ?? "",
      );
      applyParsed(result.data);
      toast.success(
        result.source === "rules"
          ? "Filled in from your text"
          : `Filled in by AI (${result.source}). Check it before saving.`,
      );
    } catch (error) {
      toast.error("Couldn't understand that", { description: errorMessage(error) });
    } finally {
      setAiBusy(null);
    }
  }

  async function runScan(file: File) {
    setAiBusy("scan");
    try {
      const result = await scanReceipt(file, baseCurrency);
      applyParsed(result.data);
      if (result.data.notes) setNotes(result.data.notes);
      toast.success(
        `Receipt read${result.source === "ocr" ? " on your device" : ` by AI (${result.source})`}. Check the amount before saving.`,
      );
    } catch (error) {
      toast.error("Couldn't read that receipt", {
        description: errorMessage(error, "Try a clearer photo, or type the amount."),
      });
    } finally {
      setAiBusy(null);
    }
  }

  return {
    open: aiOpen,
    onToggleOpen: () => setAiOpen((isOpen) => !isOpen),
    text: aiText,
    onText: setAiText,
    busy: aiBusy,
    onSubmitText: runText,
    onScan: runScan,
  };
}
