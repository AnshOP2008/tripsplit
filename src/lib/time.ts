import { tzOffsetMs } from "@/lib/db/ops";

/** epoch ms → "YYYY-MM-DDTHH:mm" in the trip's time zone (for <input type="datetime-local">). */
export function toLocalInput(t: number, timeZone: string): string {
  const d = new Date(t + tzOffsetMs(t, timeZone));
  return d.toISOString().slice(0, 16);
}

/** "YYYY-MM-DDTHH:mm" in the trip's time zone → epoch ms. */
export function fromLocalInput(s: string, timeZone: string): number {
  const guess = Date.parse(`${s}:00Z`);
  return guess - tzOffsetMs(guess, timeZone);
}

export function formatDateTime(
  t: number,
  timeZone: string,
  opts: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  },
) {
  return new Intl.DateTimeFormat("en-IN", { timeZone, ...opts }).format(new Date(t));
}

export function formatDay(t: number, timeZone: string) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(t));
}

/** "Day 3" relative to the trip start date. */
export function tripDayNumber(t: number, startDate: string, timeZone: string): number {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(t));
  return Math.round((Date.parse(day) - Date.parse(startDate)) / 86_400_000) + 1;
}

export function timeAgo(t: number) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}
