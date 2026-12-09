import type { Category, Expense, Member, Stop } from "@/lib/domain";
import type { RowState } from "@/lib/expense-form";
import type { Participant, SplitType } from "@/lib/money";
import type { FxState } from "@/lib/use-exchange-rate";
import { ExpenseComments } from "./chat-cards";
import { ExpenseAiFill } from "./expense-ai-fill";
import { CategoryPicker, ExpenseAmountField, ExpenseFxRow } from "./expense-form-parts";
import { DuplicateWarning, StopFixedNotesFields, TitleWhenFields } from "./expense-detail-fields";
import { ExpenseSplitPicker } from "./expense-split-picker";
import type { SplitPreview } from "./expense-sheet-parts";

type AiFillProps = Parameters<typeof ExpenseAiFill>[0];

/** Left column of the expense sheet: amount, exchange rate, AI fill, category, title and date. */
export function ExpenseLeftColumn({
  editing,
  amount,
  onAmount,
  currency,
  onCurrency,
  baseCurrency,
  amountHint,
  amountMinor,
  fxRate,
  onFxRate,
  fxState,
  ai,
  category,
  onCategory,
  title,
  onTitle,
  when,
  onWhen,
}: {
  editing: boolean;
  amount: string;
  onAmount: (value: string) => void;
  currency: string;
  onCurrency: (value: string) => void;
  baseCurrency: string;
  amountHint: string;
  amountMinor: number;
  fxRate: string;
  onFxRate: (value: string) => void;
  fxState: FxState;
  ai: AiFillProps;
  category: Category;
  onCategory: (value: Category) => void;
  title: string;
  onTitle: (value: string) => void;
  when: string;
  onWhen: (value: string) => void;
}) {
  return (
    <div className="space-y-4">
      <ExpenseAmountField
        amount={amount}
        onAmount={onAmount}
        currency={currency}
        onCurrency={onCurrency}
        autoFocus={!editing}
        hint={amountHint}
      />
      {currency !== baseCurrency && (
        <ExpenseFxRow
          currency={currency}
          baseCurrency={baseCurrency}
          fxRate={fxRate}
          onFxRate={onFxRate}
          fxState={fxState}
          amountMinor={amountMinor}
        />
      )}

      {!editing && <ExpenseAiFill {...ai} />}

      <CategoryPicker value={category} onChange={onCategory} />

      <TitleWhenFields
        title={title}
        onTitle={onTitle}
        category={category}
        when={when}
        onWhen={onWhen}
      />
    </div>
  );
}

/** Right column of the expense sheet: paid by, split, stop, notes, comments, duplicate warning. */
export function ExpenseRightColumn({
  members,
  meId,
  isAdmin,
  stops,
  expense,
  duplicateTitle,
  paidBy,
  onPaidBy,
  splitType,
  onSplitType,
  rows,
  onToggle,
  onValue,
  participants,
  spentAt,
  currency,
  amountMinor,
  preview,
  hasIneligible,
  stopId,
  onStopId,
  isFixed,
  onFixed,
  notes,
  onNotes,
}: {
  members: Member[];
  meId: string | undefined;
  isAdmin: boolean;
  stops: Stop[];
  expense: Expense | null;
  duplicateTitle: string | null;
  paidBy: string;
  onPaidBy: (id: string) => void;
  splitType: SplitType;
  onSplitType: (type: SplitType) => void;
  rows: Record<string, RowState>;
  onToggle: (id: string) => void;
  onValue: (id: string, value: string) => void;
  participants: Participant[];
  spentAt: number;
  currency: string;
  amountMinor: number;
  preview: SplitPreview;
  hasIneligible: boolean;
  stopId: string;
  onStopId: (id: string) => void;
  isFixed: boolean;
  onFixed: (value: boolean) => void;
  notes: string;
  onNotes: (value: string) => void;
}) {
  return (
    <div className="space-y-4">
      <ExpenseSplitPicker
        members={members}
        meId={meId}
        isAdmin={isAdmin}
        paidBy={paidBy}
        onPaidBy={onPaidBy}
        splitType={splitType}
        onSplitType={onSplitType}
        rows={rows}
        onToggle={onToggle}
        onValue={onValue}
        participants={participants}
        spentAt={spentAt}
        currency={currency}
        amountMinor={amountMinor}
        preview={preview}
        hasIneligible={hasIneligible}
      />

      <StopFixedNotesFields
        stops={stops}
        stopId={stopId}
        onStopId={onStopId}
        isFixed={isFixed}
        onFixed={onFixed}
        notes={notes}
        onNotes={onNotes}
      />

      {expense && <ExpenseComments expenseId={expense.id} />}

      {duplicateTitle !== null && <DuplicateWarning title={duplicateTitle} />}
    </div>
  );
}
