"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ExpenseComments } from "./chat-cards";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/bits";
import { CATEGORIES, type Category, type Expense } from "@/lib/domain";
import { CURRENCIES } from "@/lib/fx";
import { CATEGORY_META } from "@/lib/labels";
import { addExpense, ConflictError, deleteExpense, updateExpense } from "@/lib/db/ops";
import { computeShares, findDuplicate, formatMoney, fromMinor, isActiveAt, isPositive, toMinor, type SplitType } from "@/lib/money";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import { cn } from "@/lib/utils";
import { buildParticipants, initialRows, memberByName, type RowState } from "@/lib/expense-form";
import { useExchangeRate } from "@/lib/use-exchange-rate";
import { useTripCtx } from "./context";
import { parseExpenseText, scanReceipt, type ParsedExpense } from "@/lib/ai-client";
import { ExpenseAiFill } from "./expense-ai-fill";
import { CategoryPicker, ExpenseAmountField, ExpenseFxRow } from "./expense-form-parts";
import { DuplicateWarning, StopFixedNotesFields, TitleWhenFields } from "./expense-detail-fields";
import { ExpenseSplitPicker } from "./expense-split-picker";

/**
 * Add/edit expense. Designed for 3 taps: amount → category → save
 * (payer defaults to you, split defaults to everyone on the trip at that moment).
 */
export function ExpenseSheet({ open, onOpenChange, expense }: { open: boolean; onOpenChange: (o: boolean) => void; expense?: Expense | null }) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const tz = trip.timeZone;
  const editing = !!expense;

  const [amount, setAmount] = useState("");
  const [aiOpen, setAiOpen] = useState(false);
  const [currency, setCurrency] = useState(trip.baseCurrency);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<Category>("food");
  const [when, setWhen] = useState(() => toLocalInput(Date.now(), tz));
  const [paidBy, setPaidBy] = useState<string>(ctx.me?.id ?? "");
  const [splitType, setSplitType] = useState<SplitType>("equal");
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [stopId, setStopId] = useState<string>("");
  const [isFixed, setIsFixed] = useState(false);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [touchedSplit, setTouchedSplit] = useState(false);
  const [aiText, setAiText] = useState("");
  const [aiBusy, setAiBusy] = useState<null | "text" | "scan">(null);

  // Exact time of the expense. The datetime field only has minute precision, so unless the user edits
  // the time we keep the exact millisecond (matters for someone who joined a few seconds ago).
  const [exactAt, setExactAt] = useState<number | null>(null);
  const spentAt = useMemo(() => exactAt ?? (when ? fromLocalInput(when, tz) : 0), [exactAt, when, tz]);

  // Reset the form whenever the sheet opens.
  useEffect(() => {
    if (!open) return;
    const e = expense;
    /* eslint-disable react-hooks/set-state-in-effect -- initialise form fields when the sheet opens */
    setAmount(e ? String(fromMinor(e.amount, e.currency)) : "");
    setCurrency(e?.currency ?? trip.baseCurrency);
    setTitle(e?.title ?? "");
    setCategory(e?.category ?? "food");
    const at = e?.spentAt ?? Date.now();
    setWhen(toLocalInput(at, tz));
    setExactAt(at);
    setPaidBy(e?.paidBy ?? ctx.me?.id ?? ctx.members[0]?.id ?? "");
    setSplitType(e?.splitType ?? "equal");
    setStopId(e?.stopId ?? "");
    setIsFixed(e?.isFixed ?? false);
    setNotes(e?.notes ?? "");
    setTouchedSplit(!!e);
    setAiText("");
    setRows(initialRows(ctx.members, e, at));
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset the form only when the sheet opens or switches expense, not on every live update
  }, [open, expense?.id]);

  // Late-joiner rule: when the date or tagged stop changes, re-pick the default participants
  // (only until the user customises the split by hand).
  useEffect(() => {
    if (!open || touchedSplit) return;
    const stop = ctx.stops.find((s) => s.id === stopId);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- derived default selection
    setRows((prev) => {
      const next = { ...prev };
      for (const m of ctx.members) next[m.id] = { ...next[m.id], on: isActiveAt(m, spentAt) && !stop?.skippedBy?.includes(m.id), explicit: false };
      return next;
    });
  }, [spentAt, stopId, open, touchedSplit, ctx.members, ctx.stops]);

  // Exchange rate for foreign currency (resets when the sheet opens), frozen when saved.
  const { fxRate, setFxRate, fxState } = useExchangeRate({
    open,
    resetKey: expense?.id,
    initialRate: expense?.fxRate,
    currency,
    baseCurrency: trip.baseCurrency,
    when,
    frozenCurrency: editing ? expense?.currency : undefined,
  });

  const amountMinor = toMinor(amount || "0", currency);
  const participants = useMemo(() => buildParticipants(ctx.members, rows, splitType, currency, spentAt), [ctx.members, rows, splitType, currency, spentAt]);
  /** A blank title falls back to the category name, so amount → category → save is enough. */
  const finalTitle = title.trim() || CATEGORY_META[category].label;

  const ineligibleOn = ctx.members.filter((m) => rows[m.id]?.on && !isActiveAt(m, spentAt));
  const preview = useMemo(() => {
    if (!isPositive(amountMinor) || participants.length === 0)
      return { shares: null as Map<string, number> | null, error: participants.length === 0 ? "Pick at least one person to split with" : null };
    try {
      return {
        shares: computeShares({ id: "x", title: title || "Expense", amount: amountMinor, currency, fxRate: 1, paidBy, spentAt, splitType, participants }),
        error: null,
      };
    } catch (e) {
      return { shares: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [amountMinor, participants, title, currency, paidBy, spentAt, splitType]);

  const duplicate = !editing && !saving && amountMinor > 0 ? findDuplicate({ title, amount: amountMinor, currency, paidBy, spentAt }, ctx.expenses) : null;
  const rate = Number(fxRate);
  const canSave = amountMinor > 0 && !!paidBy && !preview.error && (currency === trip.baseCurrency || rate > 0) && (ineligibleOn.length === 0 || ctx.isAdmin);

  function toggle(id: string) {
    setTouchedSplit(true);
    setRows((r) => ({ ...r, [id]: { ...r[id], on: !r[id].on } }));
  }
  function setVal(id: string, v: string) {
    setTouchedSplit(true);
    setRows((r) => ({ ...r, [id]: { ...r[id], value: v, on: true } }));
  }

  function applyParsed(p: ParsedExpense) {
    if (p.amount) setAmount(String(p.amount));
    if (p.currency && CURRENCIES.includes(p.currency)) setCurrency(p.currency);
    if (p.title) setTitle(p.title);
    if (p.category && (CATEGORIES as readonly string[]).includes(p.category)) setCategory(p.category as Category);
    if (p.date) {
      setWhen(`${p.date}T${when.slice(11, 16) || "12:00"}`);
      setExactAt(null);
    }
    if (p.paidBy) {
      const m = memberByName(ctx.members, ctx.me, p.paidBy);
      if (m) setPaidBy(m.id);
    }
    if (p.splitWith && p.splitWith.length && !p.splitWith.includes("all")) {
      const ids = new Set(p.splitWith.map((n) => memberByName(ctx.members, ctx.me, n)?.id).filter(Boolean) as string[]);
      if (ids.size) {
        setTouchedSplit(true);
        setRows((r) => Object.fromEntries(Object.entries(r).map(([id, v]) => [id, { ...v, on: ids.has(id) }])));
      }
    }
  }

  async function runText() {
    if (!aiText.trim()) return;
    setAiBusy("text");
    try {
      const r = await parseExpenseText(
        aiText,
        ctx.members.map((m) => m.name),
        trip.baseCurrency,
        ctx.me?.name ?? "",
      );
      applyParsed(r.data);
      toast.success(r.source === "rules" ? "Filled in from your text" : `Filled in by AI (${r.source}). Check it before saving.`);
    } catch (e) {
      toast.error("Couldn't understand that", { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setAiBusy(null);
    }
  }

  async function runScan(file: File) {
    setAiBusy("scan");
    try {
      const r = await scanReceipt(file, trip.baseCurrency);
      applyParsed(r.data);
      if (r.data.notes) setNotes(r.data.notes);
      toast.success(`Receipt read${r.source === "ocr" ? " on your device" : ` by AI (${r.source})`}. Check the amount before saving.`);
    } catch (e) {
      toast.error("Couldn't read that receipt", { description: e instanceof Error ? e.message : "Try a clearer photo, or type the amount." });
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
      fxRate: currency === trip.baseCurrency ? 1 : rate,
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
      toast.success(editing ? "Expense updated" : `Added ${formatMoney(amountMinor, currency)} · ${draft.title}`);
      onOpenChange(false);
    } catch (e) {
      if (e instanceof ConflictError)
        toast.error("Someone edited this expense at the same time", { description: "Their change is shown now. Re-open it to apply yours." });
      else toast.error("Couldn't save", { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!expense) return;
    try {
      await deleteExpense(trip.id, ctx.actor, expense);
      toast.success("Expense deleted", { description: "You can restore it from the Expenses tab." });
      onOpenChange(false);
    } catch (e) {
      toast.error("Couldn't delete", { description: e instanceof Error ? e.message : String(e) });
    }
  }

  const steps = [amountMinor > 0, !!paidBy, amountMinor > 0 && !preview.error && participants.length > 0];
  const each = splitType === "equal" && participants.length > 0 && amountMinor > 0 ? Math.floor(amountMinor / participants.length) : 0;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="gap-0 overflow-x-hidden overflow-y-auto p-0 md:data-[side=bottom]:inset-x-auto md:data-[side=bottom]:bottom-auto md:data-[side=bottom]:top-1/2 md:data-[side=bottom]:left-1/2 md:data-[side=bottom]:max-h-[90dvh] md:data-[side=bottom]:border-b-2 md:w-[min(860px,calc(100vw-3rem))] md:data-[side=bottom]:-translate-x-1/2 md:data-[side=bottom]:-translate-y-1/2 md:rounded-[14px] md:border-2 md:shadow-card"
      >
        <SheetHeader className="gap-2 px-4 pt-2 pb-3 md:px-6 md:pt-5">
          <SheetTitle className="font-heading text-xl font-bold">{editing ? "Edit expense" : "Add expense"}</SheetTitle>
          <div className="flex gap-1.5" aria-hidden>
            {steps.map((done, i) => (
              <span key={i} className={cn("h-1.5 flex-1 rounded-full border border-ink transition-colors", done ? "bg-primary" : "bg-muted")} />
            ))}
          </div>
          <SheetDescription className="text-xs">Splits are calculated exactly and always add up to the total.</SheetDescription>
        </SheetHeader>

        <div className="grid grid-cols-1 gap-5 px-4 pb-4 *:min-w-0 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:gap-7 md:px-6">
          {/* ---- left: amount, AI fill, category ---- */}
          <div className="space-y-4">
            <ExpenseAmountField
              amount={amount}
              onAmount={setAmount}
              currency={currency}
              onCurrency={setCurrency}
              autoFocus={!editing}
              hint={
                each > 0
                  ? `≈ ${formatMoney(each, currency)} each · ${participants.length} people`
                  : participants.length > 0
                    ? `${participants.length} people in the split`
                    : "Pick who shares it below"
              }
            />
            {currency !== trip.baseCurrency && (
              <ExpenseFxRow
                currency={currency}
                baseCurrency={trip.baseCurrency}
                fxRate={fxRate}
                onFxRate={setFxRate}
                fxState={fxState}
                amountMinor={amountMinor}
              />
            )}

            {!editing && (
              <ExpenseAiFill
                open={aiOpen}
                onToggleOpen={() => setAiOpen((v) => !v)}
                text={aiText}
                onText={setAiText}
                busy={aiBusy}
                onSubmitText={runText}
                onScan={runScan}
              />
            )}

            <CategoryPicker value={category} onChange={setCategory} />

            <TitleWhenFields
              title={title}
              onTitle={setTitle}
              category={category}
              when={when}
              onWhen={(v) => {
                setWhen(v);
                setExactAt(null);
              }}
            />
          </div>

          {/* ---- right: paid by, split ---- */}
          <div className="space-y-4">
            <ExpenseSplitPicker
              members={ctx.members}
              meId={ctx.me?.id}
              isAdmin={ctx.isAdmin}
              paidBy={paidBy}
              onPaidBy={setPaidBy}
              splitType={splitType}
              onSplitType={(s) => {
                setSplitType(s);
                setTouchedSplit(true);
              }}
              rows={rows}
              onToggle={toggle}
              onValue={setVal}
              participants={participants}
              spentAt={spentAt}
              currency={currency}
              amountMinor={amountMinor}
              preview={preview}
              hasIneligible={ineligibleOn.length > 0}
            />

            <StopFixedNotesFields
              stops={ctx.stops}
              stopId={stopId}
              onStopId={setStopId}
              isFixed={isFixed}
              onFixed={setIsFixed}
              notes={notes}
              onNotes={setNotes}
            />

            {expense && <ExpenseComments expenseId={expense.id} />}

            {duplicate && <DuplicateWarning title={duplicate.title} />}
          </div>
        </div>

        <div className="sticky bottom-0 mt-auto flex gap-2 border-t-2 border-ink bg-card px-4 py-3 pb-[max(env(safe-area-inset-bottom),12px)] md:px-6">
          {editing && ctx.isAdmin && (
            <Button variant="destructive" size="icon" className="size-12" onClick={remove} aria-label="Delete expense">
              <Trash2 />
            </Button>
          )}
          <Button size="lg" className="flex-1" onClick={save} disabled={!canSave || saving}>
            {saving && <Spinner />}
            {editing ? "Save changes" : amountMinor > 0 ? `Add ${formatMoney(amountMinor, currency)}` : "Save expense"}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
