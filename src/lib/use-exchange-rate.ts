"use client";

import { useEffect, useState } from "react";
import { getRate } from "@/lib/fx";

export type FxState = "idle" | "loading" | "failed" | "ok";

interface Options {
  /** Whether the form is open; nothing is fetched while closed. */
  open: boolean;
  /** Changes when the form switches to another record; the rate resets to `initialRate` then (and on open). */
  resetKey: string | undefined;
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
 * and frozen when the expense is saved.
 */
export function useExchangeRate({ open, resetKey, initialRate, currency, baseCurrency, when, frozenCurrency }: Options) {
  const [fxRate, setFxRate] = useState("1");
  const [fxState, setFxState] = useState<FxState>("idle");

  // Reset whenever the form opens or switches record.
  useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect -- reset the rate when the form opens or the record changes */
    setFxRate(String(initialRate ?? 1));
    setFxState("idle");
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the form opens or the record changes, not on every live update
  }, [open, resetKey]);

  // Exchange rate for foreign currency, frozen when saved.
  useEffect(() => {
    if (!open) return;
    if (currency === baseCurrency) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- same currency means rate 1
      setFxRate("1");
      setFxState("idle");
      return;
    }
    if (frozenCurrency === currency) return;
    let live = true;
    setFxState("loading");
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
  }, [currency, open, baseCurrency, when, frozenCurrency]);

  return { fxRate, setFxRate, fxState };
}
