"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Camera, Info, Lock, Sparkles, Trash2, Wand2 } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Avatar, Field, NativeSelect, Spinner } from "@/components/bits";
import { CATEGORIES, type Category, type Expense } from "@/lib/domain";
import { CATEGORY_META } from "@/lib/labels";
import { CURRENCIES, getRate } from "@/lib/fx";
import { addExpense, ConflictError, deleteExpense, updateExpense } from "@/lib/db/ops";
import {
  computeShares,
  currencyDigits,
  findDuplicate,
  formatMoney,
  fromMinor,
  isActiveAt,
  toMinor,
  type Participant,
  type SplitType,
} from "@/lib/money";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";
import { parseExpenseText, scanReceipt, type ParsedExpense } from "@/lib/ai-client";

const SPLITS: { value: SplitType; label: string }[] = [
  { value: "equal", label: "Equally" },
  { value: "exact", label: "Exact amounts" },
  { value: "shares", label: "Shares" },
  { value: "percent", label: "Percent" },
];

interface RowState {
  on: boolean;
  value: string; // exact amount (major units) / shares / percent as typed
  explicit: boolean;
}

/**
 * Add/edit expense. Designed for 3 taps: amount → category → save
 * (payer defaults to you, split defaults to everyone on the trip at that moment).
 */
export function ExpenseSheet({ open, onOpenChange, expense }: { open: boolean; onOpenChange: (o: boolean) => void; expense?: Expense | null }) {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
  const tz = trip.timeZone;
  const editing = !!expense;

  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(trip.baseCurrency);
  const [fxRate, setFxRate] = useState("1");
  const [fxState, setFxState] = useState<"idle" | "loading" | "failed" | "ok">("idle");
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
  const fileRef = useRef<HTMLInputElement>(null);

  const spentAt = useMemo(() => (when ? fromLocalInput(when, tz) : 0), [when, tz]);

  // Reset the form whenever the sheet opens.
  useEffect(() => {
    if (!open) return;
    const e = expense;
    /* eslint-disable react-hooks/set-state-in-effect -- initialise form fields when the sheet opens */
    setAmount(e ? String(fromMinor(e.amount, e.currency)) : "");
    setCurrency(e?.currency ?? trip.baseCurrency);
    setFxRate(String(e?.fxRate ?? 1));
    setFxState("idle");
    setTitle(e?.title ?? "");
    setCategory(e?.category ?? "food");
    setWhen(toLocalInput(e?.spentAt ?? Date.now(), tz));
    setPaidBy(e?.paidBy ?? ctx.me?.id ?? ctx.members[0]?.id ?? "");
    setSplitType(e?.splitType ?? "equal");
    setStopId(e?.stopId ?? "");
    setIsFixed(e?.isFixed ?? false);
    setNotes(e?.notes ?? "");
    setTouchedSplit(!!e);
    setAiText("");
    const r: Record<string, RowState> = {};
    for (const m of ctx.members) {
      const p = e?.participants.find((x) => x.memberId === m.id);
      r[m.id] = {
        on: e ? !!p : isActiveAt(m, Date.now()),
        value: p?.value !== undefined ? (e!.splitType === "exact" ? String(fromMinor(p.value, e!.currency)) : String(p.value)) : "",
        explicit: !!p?.explicit,
      };
    }
    setRows(r);
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // Exchange rate for foreign currency, frozen when saved.
  useEffect(() => {
    if (!open) return;
    if (currency === trip.baseCurrency) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- same currency means rate 1
      setFxRate("1");
      setFxState("idle");
      return;
    }
    if (editing && expense?.currency === currency) return;
    let live = true;
    setFxState("loading");
    getRate(currency, trip.baseCurrency, when.slice(0, 10)).then((r) => {
      if (!live) return;
      if (r) {
        setFxRate(String(r));
        setFxState("ok");
      } else setFxState("failed");
    });
    return () => {
      live = false;
    };
  }, [currency, open, trip.baseCurrency, when, editing, expense?.currency]);

  const amountMinor = toMinor(amount || "0", currency);
  const participants: Participant[] = ctx.members
    .filter((m) => rows[m.id]?.on)
    .map((m) => {
      const r = rows[m.id];
      const value =
        splitType === "exact" ? toMinor(r.value || "0", currency) : splitType === "shares" ? Number(r.value || "1") : splitType === "percent" ? Number(r.value || "0") : undefined;
      const explicit = !isActiveAt(m, spentAt) || r.explicit ? true : undefined;
      return { memberId: m.id, ...(value !== undefined ? { value } : {}), ...(explicit ? { explicit } : {}) };
    });

  const ineligibleOn = ctx.members.filter((m) => rows[m.id]?.on && !isActiveAt(m, spentAt));
  const preview = useMemo(() => {
    if (!(amountMinor > 0) || participants.length === 0) return { shares: null as Map<string, number> | null, error: participants.length === 0 ? "Pick at least one person to split with" : null };
    try {
      return { shares: computeShares({ id: "x", title: title || "Expense", amount: amountMinor, currency, fxRate: 1, paidBy, spentAt, splitType, participants }), error: null };
    } catch (e) {
      return { shares: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [amountMinor, participants, title, currency, paidBy, spentAt, splitType]);

  const exactSum = splitType === "exact" ? participants.reduce((s, p) => s + (p.value ?? 0), 0) : 0;
  const pctSum = splitType === "percent" ? participants.reduce((s, p) => s + (p.value ?? 0), 0) : 0;
  const duplicate = !editing && !saving && amountMinor > 0 ? findDuplicate({ title, amount: amountMinor, currency, paidBy, spentAt }, ctx.expenses) : null;
  const rate = Number(fxRate);
  const canSave = amountMinor > 0 && !!title.trim() && !!paidBy && !preview.error && (currency === trip.baseCurrency || rate > 0) && (ineligibleOn.length === 0 || ctx.isAdmin);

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
    if (p.date) setWhen(`${p.date}T${when.slice(11, 16) || "12:00"}`);
    const byName = (n: string) => ctx.members.find((m) => m.name.toLowerCase() === n.toLowerCase() || m.name.toLowerCase().startsWith(n.toLowerCase()));
    if (p.paidBy) {
      const m = p.paidBy.toLowerCase() === "me" ? ctx.me : byName(p.paidBy);
      if (m) setPaidBy(m.id);
    }
    if (p.splitWith && p.splitWith.length && !p.splitWith.includes("all")) {
      const ids = new Set(p.splitWith.map((n) => (n.toLowerCase() === "me" ? ctx.me?.id : byName(n)?.id)).filter(Boolean) as string[]);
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
      const r = await parseExpenseText(aiText, ctx.members.map((m) => m.name), trip.baseCurrency, ctx.me?.name ?? "");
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
      title: title.trim(),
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
      if (e instanceof ConflictError) toast.error("Someone edited this expense at the same time", { description: "Their change is shown now. Re-open it to apply yours." });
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

  const step = 1 / 10 ** currencyDigits(currency);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-lg">
        <SheetHeader className="border-b p-4">
          <SheetTitle>{editing ? "Edit expense" : "Add expense"}</SheetTitle>
          <SheetDescription>Splits are calculated exactly and always add up to the total.</SheetDescription>
        </SheetHeader>

        <div className="space-y-5 p-4">
          {!editing && (
            <div className="space-y-2 rounded-xl border bg-muted/40 p-3">
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  runText();
                }}
              >
                <Input value={aiText} onChange={(e) => setAiText(e.target.value)} placeholder="Type it: “Riya paid 2400 for dinner, split all”" aria-label="Describe the expense in words" />
                <Button type="submit" variant="secondary" disabled={!aiText.trim() || !!aiBusy} aria-label="Fill the form from text">
                  {aiBusy === "text" ? <Spinner /> : <Wand2 />}
                </Button>
                <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()} disabled={!!aiBusy} aria-label="Scan a receipt">
                  {aiBusy === "scan" ? <Spinner /> : <Camera />}
                </Button>
              </form>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) runScan(f);
                  e.target.value = "";
                }}
              />
              <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Sparkles className="size-3" /> AI only fills the form. You confirm, and the split maths is done by TripSplit’s own code.
              </p>
            </div>
          )}

          <div className="flex items-end gap-2">
            <Field label="Amount" htmlFor="amt">
              <Input
                id="amt"
                inputMode="decimal"
                type="number"
                min={0}
                step={step}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="h-12 text-2xl font-semibold tabular"
                autoFocus={!editing}
              />
            </Field>
            <NativeSelect aria-label="Currency" className="h-12 w-24" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </NativeSelect>
          </div>
          {currency !== trip.baseCurrency && (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">1 {currency} =</span>
              <Input className="h-8 w-28" inputMode="decimal" value={fxRate} onChange={(e) => setFxRate(e.target.value)} aria-label="Exchange rate" />
              <span className="text-muted-foreground">{trip.baseCurrency}</span>
              {fxState === "loading" && <Spinner />}
              {fxState === "failed" && <span className="text-xs text-amber-600">Live rate unavailable, enter it</span>}
              {amountMinor > 0 && rate > 0 && <span className="ml-auto text-xs text-muted-foreground">≈ {formatMoney(Math.round(amountMinor * rate * 10 ** (currencyDigits(trip.baseCurrency) - currencyDigits(currency))), trip.baseCurrency)}</span>}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Category">
            {CATEGORIES.map((c) => {
              const M = CATEGORY_META[c];
              return (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={category === c}
                  onClick={() => setCategory(c)}
                  className={cn("flex items-center gap-2 rounded-xl border px-2.5 py-2 text-sm transition-colors", category === c ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted")}
                >
                  <M.icon className="size-4" style={{ color: M.color }} /> {M.label}
                </button>
              );
            })}
          </div>

          <Field label="What was it?" htmlFor="title">
            <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`e.g. ${CATEGORY_META[category].label === "Food" ? "Dinner" : CATEGORY_META[category].label}`} maxLength={80} />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Paid by" htmlFor="payer">
              <NativeSelect id="payer" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
                {ctx.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.id === ctx.me?.id ? " (you)" : ""}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="When" htmlFor="when">
              <Input id="when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            </Field>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Split</span>
              <div className="flex rounded-lg bg-muted p-0.5 text-xs" role="tablist" aria-label="Split type">
                {SPLITS.map((s) => (
                  <button
                    key={s.value}
                    role="tab"
                    aria-selected={splitType === s.value}
                    onClick={() => {
                      setSplitType(s.value);
                      setTouchedSplit(true);
                    }}
                    className={cn("rounded-md px-2 py-1", splitType === s.value ? "bg-background font-medium shadow-sm" : "text-muted-foreground")}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
            <ul className="divide-y rounded-xl border">
              {ctx.members.map((m) => {
                const r = rows[m.id];
                if (!r) return null;
                const active = isActiveAt(m, spentAt);
                const share = preview.shares?.get(m.id);
                return (
                  <li key={m.id} className={cn("flex items-center gap-3 px-3 py-2", !active && !r.on && "opacity-60")}>
                    <input
                      type="checkbox"
                      checked={r.on}
                      onChange={() => toggle(m.id)}
                      disabled={!active && !ctx.isAdmin && !r.on}
                      aria-label={`Include ${m.name}`}
                      className="size-4 accent-[var(--primary)]"
                    />
                    <Avatar name={m.name} color={m.color} size={26} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{m.name}</p>
                      {!active && (
                        <p className="flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                          <Lock className="size-3" />
                          {spentAt < Math.min(...m.periods.map((p) => p.joinedAt)) ? "Hadn't joined yet" : "Had left the trip"}
                          {r.on ? " · included by admin" : ctx.isAdmin ? " · tick to include anyway" : ""}
                        </p>
                      )}
                    </div>
                    {splitType !== "equal" && r.on && (
                      <Input
                        className="h-8 w-24 text-right tabular"
                        inputMode="decimal"
                        value={r.value}
                        placeholder={splitType === "shares" ? "1" : splitType === "percent" ? "%" : "0"}
                        onChange={(e) => setVal(m.id, e.target.value)}
                        aria-label={`${m.name} ${splitType}`}
                      />
                    )}
                    <span className="w-20 text-right text-sm tabular text-muted-foreground">{share !== undefined ? formatMoney(share, currency) : "—"}</span>
                  </li>
                );
              })}
            </ul>
            {splitType === "exact" && amountMinor > 0 && (
              <p className={cn("text-xs", exactSum === amountMinor ? "text-positive" : "text-muted-foreground")}>
                {formatMoney(exactSum, currency)} of {formatMoney(amountMinor, currency)} assigned
                {exactSum !== amountMinor && ` · ${formatMoney(amountMinor - exactSum, currency)} left`}
              </p>
            )}
            {splitType === "percent" && <p className={cn("text-xs", Math.abs(pctSum - 100) < 0.01 ? "text-positive" : "text-muted-foreground")}>{Math.round(pctSum * 100) / 100}% of 100%</p>}
            {preview.error && amountMinor > 0 && <p className="text-xs text-destructive">{preview.error}</p>}
            {ineligibleOn.length > 0 && !ctx.isAdmin && <p className="text-xs text-destructive">Only an admin can charge someone for a time they weren’t on the trip.</p>}
            {paidBy && preview.shares?.has(paidBy) && <p className="flex items-center gap-1 text-[11px] text-muted-foreground"><Info className="size-3" /> The payer’s own share isn’t owed to anyone.</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="At stop (optional)" htmlFor="stop">
              <NativeSelect
                id="stop"
                value={stopId}
                onChange={(e) => setStopId(e.target.value)}
              >
                <option value="">—</option>
                {ctx.stops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <label className="flex items-center justify-between gap-2 self-end rounded-lg border px-3 py-2 text-sm">
              <span>Pre-booked / fixed cost</span>
              <Switch checked={isFixed} onCheckedChange={(v) => setIsFixed(!!v)} aria-label="Fixed cost" />
            </label>
          </div>
          <Field label="Notes (optional)" htmlFor="notes">
            <Input id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200} />
          </Field>

          {duplicate && (
            <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-300" role="alert">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              Looks like “{duplicate.title}” for the same amount was already added by the same person around this time. Save anyway if it’s a different expense.
            </p>
          )}
        </div>

        <div className="sticky bottom-0 mt-auto flex gap-2 border-t bg-background p-4">
          {editing && ctx.isAdmin && (
            <Button variant="destructive" onClick={remove} aria-label="Delete expense">
              <Trash2 />
            </Button>
          )}
          <Button className="h-11 flex-1" onClick={save} disabled={!canSave || saving}>
            {saving && <Spinner />}
            {editing ? "Save changes" : amountMinor > 0 ? `Add ${formatMoney(amountMinor, currency)}` : "Add expense"}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
