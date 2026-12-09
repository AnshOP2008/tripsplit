/**
 * Shape checks for data that enters the app from outside the type system: this device's
 * localStorage, Firestore documents and JSON from our own API. TypeScript cannot see what is
 * stored there (an older app version, a manual edit or a half-written value may have put
 * anything in it), so each reader checks the shape here and falls back safely instead of
 * trusting a cast. Plain functions on purpose: no schema library is shipped to the browser.
 */

/** A plain object whose fields can be read and checked one by one. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A list in which every item passes the check. */
export function isArrayOf<T>(value: unknown, check: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.every(check);
}

export function isString(value: unknown): value is string {
  return typeof value === "string";
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Missing, or a string (for optional text fields). */
export function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === "string";
}

/** `{ name, why }` and `{ place, why }` items, as the AI suggestions and insights use them. */
export function isNamedReason(value: unknown): value is { name: string; why: string } {
  return isRecord(value) && isString(value["name"]) && isString(value["why"]);
}
export function isPlaceReason(value: unknown): value is { place: string; why: string } {
  return isRecord(value) && isString(value["place"]) && isString(value["why"]);
}

/** Parses JSON, or gives `undefined` when the text is missing or not valid JSON. */
export function parseJson(raw: string | null): unknown {
  if (raw === null) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed;
  } catch {
    return undefined;
  }
}
