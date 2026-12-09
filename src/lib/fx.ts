/**
 * Exchange rates from the Frankfurter API (European Central Bank reference rates, free, no key).
 * The rate is fetched once when the expense is saved and frozen on the expense, so balances never
 * change later because a rate moved. If the API is down the user can type the rate.
 */
const cache = new Map<string, number>();

export const CURRENCIES = [
  "INR",
  "USD",
  "EUR",
  "GBP",
  "AED",
  "THB",
  "SGD",
  "JPY",
  "AUD",
  "CAD",
  "CHF",
  "LKR",
  "NPR",
  "IDR",
  "MYR",
  "VND",
  "CNY",
  "HKD",
  "NZD",
  "ZAR",
];

export async function getRate(from: string, to: string, date?: string): Promise<number | null> {
  if (from === to) return 1;
  const day = date && date < new Date().toISOString().slice(0, 10) ? date : "latest";
  const key = `${from}>${to}@${day}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const r = await fetch(`https://api.frankfurter.dev/v1/${day}?base=${from}&symbols=${to}`, {
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (!r.ok) return null;
    const d = (await r.json()) as { rates: Record<string, number> };
    const rate = d.rates[to];
    if (!rate) return null;
    cache.set(key, rate);
    return rate;
  } catch {
    return null;
  }
}
