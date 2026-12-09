const digitsCache = new Map<string, number>();

/** Number of minor-unit digits for a currency (INR 2, JPY 0, KWD 3…). */
export function currencyDigits(currency: string): number {
  let d = digitsCache.get(currency);
  if (d === undefined) {
    try {
      d =
        new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
          .maximumFractionDigits ?? 2;
    } catch {
      d = 2;
    }
    digitsCache.set(currency, d);
  }
  return d;
}

/** Major units string/number typed by a user → integer minor units. "1,234.5" INR → 123450. */
export function toMinor(input: string | number, currency: string): number {
  const d = currencyDigits(currency);
  const s = typeof input === "number" ? input.toFixed(d) : input.replace(/[,\s₹$€£¥]/g, "");
  if (!/^-?\d*(\.\d*)?$/.test(s) || s === "" || s === "." || s === "-") return NaN;
  const [whole, frac = ""] = s.replace("-", "").split(".");
  const fracPadded = (frac + "0".repeat(d)).slice(0, d);
  // Round on the next digit (half up).
  const next = frac.length > d ? Number(frac[d]) : 0;
  let minor = Number(whole || "0") * 10 ** d + Number(fracPadded || "0");
  if (next >= 5) minor += 1;
  return s.startsWith("-") ? -minor : minor;
}

export function fromMinor(minor: number, currency: string): number {
  return minor / 10 ** currencyDigits(currency);
}

const fmtCache = new Map<string, Intl.NumberFormat>();

/** Format minor units for display: 290000 INR → "₹2,900". Drops ".00" when whole. */
export function formatMoney(
  minor: number,
  currency: string,
  opts: { sign?: boolean; compact?: boolean } = {},
): string {
  const d = currencyDigits(currency);
  const whole = minor % 10 ** d === 0;
  const key = `${currency}|${whole}|${opts.compact}`;
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en", {
      style: "currency",
      currency,
      minimumFractionDigits: whole ? 0 : d,
      maximumFractionDigits: d,
      notation: opts.compact ? "compact" : "standard",
    });
    fmtCache.set(key, f);
  }
  const s = f.format(Math.abs(minor) / 10 ** d);
  if (minor < 0) return `−${s}`;
  return opts.sign && minor > 0 ? `+${s}` : s;
}
