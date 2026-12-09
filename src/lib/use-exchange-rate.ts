"use client";

import { useEffect, useState } from "react";
import { getRate } from "@/lib/fx";

export type FxState = "idle" | "loading" | "failed" | "ok";

interface Options {
  /** Rate to start from (a saved expense's frozen rate); defaults to 1. */
  initialRate: number | undefined;
  currency: string;
  baseCurrency: string;
  /** `YYYY-MM-DDTHH:mm` local input; the date part picks the historical rate. */
  when: string;
  /** Currency whose saved rate must not be refetched (the edited expense's own currency). */
  frozenCurrency: string | undefined;
}

/**
 * Exchange rate (as typed text) from `currency` into `baseCurrency`, fetched for the expense date
 * and frozen when the expense is saved. The form that uses it mounts afresh for each record,
 * so the starting rate is plain initial state.
 */
export function useExchangeRate({
  initialRate,
  currency,
  baseCurrency,
  when,
  frozenCurrency,
}: Options) {
  const [fetched, setFxRate] = useState(() => String(initialRate ?? 1));
  const [fetchState, setFxState] = useState<FxState>("idle");
  const sameCurrency = currency === baseCurrency;

  // Show the spinner as soon as a new request is due (adjusted during render, not in the effect).
  const needsFetch = !sameCurrency && frozenCurrency !== currency;
  const requestKey = needsFetch ? `${currency}|${baseCurrency}|${when}` : null;
  const [shownKey, setShownKey] = useState<string | null>(null);
  if (requestKey !== shownKey) {
    setShownKey(requestKey);
    if (requestKey !== null) setFxState("loading");
  }

  // Exchange rate for foreign currency, frozen when saved.
  useEffect(() => {
    if (sameCurrency || frozenCurrency === currency) return;
    let live = true;
    getRate(currency, baseCurrency, when.slice(0, 10)).then((r) => {
      if (!live) return;
      if (r) {
        setFxRate(String(r));
        setFxState("ok");
      } else setFxState("failed");
    });
    return () => {
      live = false;
    };
  }, [sameCurrency, currency, baseCurrency, when, frozenCurrency]);

  // The same currency always converts at 1.
  return {
    fxRate: sameCurrency ? "1" : fetched,
    setFxRate,
    fxState: sameCurrency ? "idle" : fetchState,
  };
}
