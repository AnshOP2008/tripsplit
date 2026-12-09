"use client";

import { useState } from "react";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import type { Expense } from "@/lib/domain";
import { CATEGORY_META } from "@/lib/labels";
import { findDuplicate, toMinor } from "@/lib/money";
import { useExchangeRate } from "@/lib/use-exchange-rate";
import { useTripCtx } from "./context";
import { useExpenseFields } from "./expense-sheet-fields";
import { useExpenseSplit } from "./expense-sheet-split";
import { useExpenseAi } from "./expense-sheet-ai";
import { removeExpense, saveExpense } from "./expense-sheet-save";
import { ExpenseLeftColumn, ExpenseRightColumn } from "./expense-sheet-columns";
import { initialExpenseFields, toggledRows, valuedRows } from "./expense-sheet-actions";
import { ExpenseSheetFooter, ExpenseSheetHeader, splitHint } from "./expense-sheet-parts";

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

  const [saving, setSaving] = useState(false);
  const fields = useExpenseFields(initial, openedAt, tz);
  const { amount, currency, title, category, when, paidBy, splitType, spentAt } = fields;
  const { stopId, isFixed, notes } = fields;
  const { setAmount, setCurrency, setTitle, setCategory, setPaidBy } = fields;

  // Exchange rate for foreign currency, frozen when saved.
  const { fxRate, setFxRate, fxState } = useExchangeRate({
    initialRate: expense?.fxRate,
    currency,
    baseCurrency: trip.baseCurrency,
    when,
    frozenCurrency: editing ? expense?.currency : undefined,
  });

  const amountMinor = toMinor(amount || "0", currency);
  const { rows, editRows, participants, hasIneligible, preview } = useExpenseSplit(ctx, {
    initialRows: initial.rows,
    editing,
    spentAt,
    stopId,
    splitType,
    currency,
    amountMinor,
    title,
    paidBy,
  });
  /** A blank title falls back to the category name, so amount → category → save is enough. */
  const finalTitle = title.trim() || CATEGORY_META[category].label;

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
    (!hasIneligible || ctx.isAdmin);

  const ai = useExpenseAi(ctx, fields, (update) => editRows((current) => update(current)));

  async function save() {
    if (!canSave) return;
    setSaving(true);
    const saved = await saveExpense(ctx, expense, {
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
    });
    setSaving(false);
    if (saved) onDone();
  }

  async function remove() {
    if (expense && (await removeExpense(ctx, expense))) onDone();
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
          ai={ai}
          category={category}
          onCategory={setCategory}
          title={title}
          onTitle={setTitle}
          when={when}
          onWhen={fields.editWhen}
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
            fields.setSplitType(type);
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
          hasIneligible={hasIneligible}
          stopId={stopId}
          onStopId={fields.setStopId}
          isFixed={isFixed}
          onFixed={fields.setIsFixed}
          notes={notes}
          onNotes={fields.setNotes}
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
