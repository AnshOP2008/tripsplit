"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import type { Category, Expense } from "@/lib/domain";
import { CATEGORY_META } from "@/lib/labels";
import { addExpense, ConflictError, deleteExpense, updateExpense } from "@/lib/db/ops";
import { findDuplicate, formatMoney, isActiveAt, toMinor, type SplitType } from "@/lib/money";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import { buildParticipants, defaultSelection, type RowState } from "@/lib/expense-form";
import { useExchangeRate } from "@/lib/use-exchange-rate";
import { useTripCtx } from "./context";
import { parseExpenseText, scanReceipt, type ParsedExpense } from "@/lib/ai-client";
import { ExpenseLeftColumn, ExpenseRightColumn } from "./expense-sheet-columns";
import {
  applyParsedExpense,
  errorMessage,
  initialExpenseFields,
  onlyRowsOn,
  toggledRows,
  valuedRows,
} from "./expense-sheet-actions";
import {
  ExpenseSheetFooter,
  ExpenseSheetHeader,
  previewSplit,
  splitHint,
} from "./expense-sheet-parts";

const SHEET_CLASS =
  "gap-0 overflow-x-hidden overflow-y-auto p-0 md:data-[side=bottom]:inset-x-auto md:data-[side=bottom]:bottom-auto md:data-[side=bottom]:top-1/2 md:data-[side=bottom]:left-1/2 md:data-[side=bottom]:max-h-[90dvh] md:data-[side=bottom]:border-b-2 md:w-[min(860px,calc(100vw-3rem))] md:data-[side=bottom]:-translate-x-1/2 md:data-[side=bottom]:-translate-y-1/2 md:rounded-[14px] md:border-2 md:shadow-card";

/**
 * Add/edit expense. Designed for 3 taps: amount → category → save
 * (payer defaults to you, split defaults to everyone on the trip at that moment).
 *
 * The sheet's content mounts each time it opens, so the form starts from the expense (or blank)
 * through its initial state: there is nothing to reset by hand.
 */
export function ExpenseSheet({
  open,
  onOpenChange,
  expense,
}: {
  open: boolean;
  onOpenChange: (isOpen: boolean) => void;
  expense?: Expense | null;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className={SHEET_CLASS}>
        <ExpenseForm expense={expense ?? null} onDone={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}

function ExpenseForm({ expense, onDone }: { expense: Expense | null; onDone: () => void }) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const tz = trip.timeZone;
  const editing = expense !== null;
  const [openedAt] = useState(() => expense?.spentAt ?? Date.now());
  const [initial] = useState(() =>
    initialExpenseFields(expense, trip, ctx.members, ctx.me, openedAt),
  );

  const [amount, setAmount] = useState(initial.amount);
  const [aiOpen, setAiOpen] = useState(false);
  const [currency, setCurrency] = useState(initial.currency);
  const [title, setTitle] = useState(initial.title);
  const [category, setCategory] = useState<Category>(initial.category);
  const [when, setWhen] = useState(() => toLocalInput(openedAt, tz));
  const [paidBy, setPaidBy] = useState(initial.paidBy);
  const [splitType, setSplitType] = useState<SplitType>(initial.splitType);
  const [savedRows, setRows] = useState<Record<string, RowState>>(initial.rows);
  const [stopId, setStopId] = useState(initial.stopId);
  const [isFixed, setIsFixed] = useState(initial.isFixed);
  const [notes, setNotes] = useState(initial.notes);
  const [saving, setSaving] = useState(false);
  const [touchedSplit, setTouchedSplit] = useState(editing);
  const [aiText, setAiText] = useState("");
  const [aiBusy, setAiBusy] = useState<null | "text" | "scan">(null);

  // Exact time of the expense. The datetime field only has minute precision, so unless the user edits
  // the time we keep the exact millisecond (matters for someone who joined a few seconds ago).
  const [exactAt, setExactAt] = useState<number | null>(openedAt);
  const spentAt = useMemo(
    () => exactAt ?? (when ? fromLocalInput(when, tz) : 0),
    [exactAt, when, tz],
  );

  // Late-joiner rule: until the user changes the split by hand, who shares it follows the date and the tagged stop.
  const skippedAtStop = ctx.stops.find((stop) => stop.id === stopId)?.skippedBy;
  const rows = useMemo(
    () =>
      touchedSplit ? savedRows : defaultSelection(ctx.members, savedRows, spentAt, skippedAtStop),
    [touchedSplit, savedRows, ctx.members, spentAt, skippedAtStop],
  );
  /** Applies a hand edit to the split; from then on the selection no longer follows the date. */
  function editRows(update: (current: Record<string, RowState>) => Record<string, RowState>) {
    setTouchedSplit(true);
    setRows(update(rows));
  }

  // Exchange rate for foreign currency, frozen when saved.
  const { fxRate, setFxRate, fxState } = useExchangeRate({
    initialRate: expense?.fxRate,
    currency,
    baseCurrency: trip.baseCurrency,
    when,
    frozenCurrency: editing ? expense?.currency : undefined,
  });

  const amountMinor = toMinor(amount || "0", currency);
  const participants = useMemo(
    () => buildParticipants(ctx.members, rows, splitType, currency, spentAt),
    [ctx.members, rows, splitType, currency, spentAt],
  );
  /** A blank title falls back to the category name, so amount → category → save is enough. */
  const finalTitle = title.trim() || CATEGORY_META[category].label;

  const ineligibleOn = ctx.members.filter((m) => rows[m.id]?.on && !isActiveAt(m, spentAt));
  const preview = useMemo(
    () => previewSplit({ amountMinor, participants, title, currency, paidBy, spentAt, splitType }),
    [amountMinor, participants, title, currency, paidBy, spentAt, splitType],
  );

  const duplicate =
    !editing && !saving && amountMinor > 0
      ? findDuplicate({ title, amount: amountMinor, currency, paidBy, spentAt }, ctx.expenses)
      : null;
  const rate = Number(fxRate);
  const isBaseCurrency = currency === trip.baseCurrency;
  const canSave =
    amountMinor > 0 &&
    !!paidBy &&
    !preview.error &&
    (isBaseCurrency || rate > 0) &&
    (ineligibleOn.length === 0 || ctx.isAdmin);

  function applyParsed(parsed: ParsedExpense) {
    applyParsedExpense(parsed, ctx.members, ctx.me, {
      setAmount,
      setCurrency,
      setTitle,
      setCategory,
      setPaidBy,
      setWhenFromDate: (date) => {
        setWhen(`${date}T${when.slice(11, 16) || "12:00"}`);
        setExactAt(null);
      },
      selectOnly: (ids) => editRows((current) => onlyRowsOn(current, ids)),
    });
  }

  async function runText() {
    if (!aiText.trim()) return;
    setAiBusy("text");
    try {
      const result = await parseExpenseText(
        aiText,
        ctx.members.map((m) => m.name),
        trip.baseCurrency,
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
      const result = await scanReceipt(file, trip.baseCurrency);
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

  async function save() {
    if (!canSave) return;
    setSaving(true);
    const draft = {
      title: finalTitle,
      amount: amountMinor,
      currency,
      fxRate: isBaseCurrency ? 1 : rate,
      category,
      spentAt,
      paidBy,
      splitType,
      participants,
      isFixed,
      stopId: stopId || null,
      notes: notes.trim(),
      receiptText: null,
    };
    try {
      if (editing && expense) await updateExpense(trip.id, ctx.actor, expense, draft);
      else await addExpense(trip.id, ctx.actor, draft);
      toast.success(
        editing
          ? "Expense updated"
          : `Added ${formatMoney(amountMinor, currency)} · ${draft.title}`,
      );
      onDone();
    } catch (error) {
      if (error instanceof ConflictError) {
        toast.error("Someone edited this expense at the same time", {
          description: "Their change is shown now. Re-open it to apply yours.",
        });
      } else {
        toast.error("Couldn't save", { description: errorMessage(error) });
      }
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!expense) return;
    try {
      await deleteExpense(trip.id, ctx.actor, expense);
      toast.success("Expense deleted", {
        description: "You can restore it from the Expenses tab.",
      });
      onDone();
    } catch (error) {
      toast.error("Couldn't delete", { description: errorMessage(error) });
    }
  }

  const steps = [
    amountMinor > 0,
    !!paidBy,
    amountMinor > 0 && !preview.error && participants.length > 0,
  ];
  return (
    <>
      <ExpenseSheetHeader editing={editing} steps={steps} />

      <div className="grid grid-cols-1 gap-5 px-4 pb-4 *:min-w-0 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:gap-7 md:px-6">
        <ExpenseLeftColumn
          editing={editing}
          amount={amount}
          onAmount={setAmount}
          currency={currency}
          onCurrency={setCurrency}
          baseCurrency={trip.baseCurrency}
          amountHint={splitHint({
            splitType,
            participantCount: participants.length,
            amountMinor,
            currency,
          })}
          amountMinor={amountMinor}
          fxRate={fxRate}
          onFxRate={setFxRate}
          fxState={fxState}
          ai={{
            open: aiOpen,
            onToggleOpen: () => setAiOpen((isOpen) => !isOpen),
            text: aiText,
            onText: setAiText,
            busy: aiBusy,
            onSubmitText: runText,
            onScan: runScan,
          }}
          category={category}
          onCategory={setCategory}
          title={title}
          onTitle={setTitle}
          when={when}
          onWhen={(value) => {
            setWhen(value);
            setExactAt(null);
          }}
        />

        <ExpenseRightColumn
          members={ctx.members}
          meId={ctx.me?.id}
          isAdmin={ctx.isAdmin}
          stops={ctx.stops}
          expense={expense}
          duplicateTitle={duplicate ? duplicate.title : null}
          paidBy={paidBy}
          onPaidBy={setPaidBy}
          splitType={splitType}
          onSplitType={(type) => {
            setSplitType(type);
            editRows((current) => current);
          }}
          rows={rows}
          onToggle={(id) => editRows((current) => toggledRows(current, id))}
          onValue={(id, value) => editRows((current) => valuedRows(current, id, value))}
          participants={participants}
          spentAt={spentAt}
          currency={currency}
          amountMinor={amountMinor}
          preview={preview}
          hasIneligible={ineligibleOn.length > 0}
          stopId={stopId}
          onStopId={setStopId}
          isFixed={isFixed}
          onFixed={setIsFixed}
          notes={notes}
          onNotes={setNotes}
        />
      </div>

      <ExpenseSheetFooter
        editing={editing}
        canDelete={ctx.isAdmin}
        onDelete={remove}
        onSave={save}
        saveDisabled={!canSave}
        saving={saving}
        amountMinor={amountMinor}
        currency={currency}
      />
    </>
  );
}
