"use client";

import { Input } from "@/components/ui/input";
import { NativeSelect, Spinner } from "@/components/bits";
import { CATEGORIES, type Category } from "@/lib/domain";
import { CATEGORY_META } from "@/lib/labels";
import { CURRENCIES } from "@/lib/fx";
import { currencyDigits, formatMoney } from "@/lib/money";
import type { FxState } from "@/lib/use-exchange-rate";
import { cn } from "@/lib/utils";

interface AmountProps {
  amount: string;
  onAmount: (v: string) => void;
  currency: string;
  onCurrency: (c: string) => void;
  autoFocus: boolean;
  /** Line under the amount (per-person estimate or who to pick). */
  hint: string;
}

/** Big amount input with its currency picker. */
export function ExpenseAmountField({
  amount,
  onAmount,
  currency,
  onCurrency,
  autoFocus,
  hint,
}: AmountProps) {
  const step = 1 / 10 ** currencyDigits(currency);
  return (
    <div className="rounded-[10px] border-2 border-ink bg-muted/60 p-3">
      <label htmlFor="amt" className="eyebrow">
        Amount
      </label>
      <div className="mt-1 flex items-center gap-2">
        <NativeSelect
          aria-label="Currency"
          className="h-12 w-[5.5rem] text-base font-semibold"
          value={currency}
          onChange={(e) => onCurrency(e.target.value)}
        >
          {CURRENCIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </NativeSelect>
        <input
          id="amt"
          inputMode="decimal"
          type="number"
          min={0}
          step={step}
          value={amount}
          onChange={(e) => onAmount(e.target.value)}
          placeholder="0"
          className="money-big h-12 min-w-0 flex-1 bg-transparent text-[40px] caret-primary-text placeholder:text-muted-foreground/50 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          autoFocus={autoFocus}
        />
      </div>
      <p className="mt-1 text-xs text-muted-foreground tabular">{hint}</p>
    </div>
  );
}

interface FxProps {
  currency: string;
  baseCurrency: string;
  fxRate: string;
  onFxRate: (v: string) => void;
  fxState: FxState;
  amountMinor: number;
}

/** "1 USD = [rate] INR" row shown for a foreign-currency expense, with the converted total. */
export function ExpenseFxRow({
  currency,
  baseCurrency,
  fxRate,
  onFxRate,
  fxState,
  amountMinor,
}: FxProps) {
  const rate = Number(fxRate);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">1 {currency} =</span>
      <Input
        className="h-10 w-28"
        inputMode="decimal"
        value={fxRate}
        onChange={(e) => onFxRate(e.target.value)}
        aria-label="Exchange rate"
      />
      <span className="text-muted-foreground">{baseCurrency}</span>
      {fxState === "loading" && <Spinner />}
      {fxState === "failed" && (
        <span className="text-xs text-warning">Live rate unavailable, enter it</span>
      )}
      {amountMinor > 0 && rate > 0 && (
        <span className="ml-auto text-xs text-muted-foreground">
          ≈{" "}
          {formatMoney(
            Math.round(
              amountMinor * rate * 10 ** (currencyDigits(baseCurrency) - currencyDigits(currency)),
            ),
            baseCurrency,
          )}
        </span>
      )}
    </div>
  );
}

/** Category radio buttons. */
export function CategoryPicker({
  value,
  onChange,
}: {
  value: Category;
  onChange: (c: Category) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="eyebrow">Category</p>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Category">
        {CATEGORIES.map((c) => {
          const M = CATEGORY_META[c];
          const on = value === c;
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(c)}
              className={cn(
                "inline-flex h-10 items-center gap-1.5 rounded-[8px] border-2 px-3 text-sm font-semibold transition-colors",
                on
                  ? "border-ink bg-secondary text-secondary-foreground"
                  : "border-border bg-card hover:border-ink",
              )}
            >
              <M.icon className="size-4" style={{ color: M.color }} /> {M.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
