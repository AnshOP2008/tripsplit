/**
 * Calendar export (.ics, RFC 5545) for the trip itinerary: one all-day event for the whole trip,
 * one event per stay (arrival → departure) and one per journey (departure → next arrival).
 * Pure function, no dependencies, unit-tested.
 */
export interface IcsStop {
  id: string;
  name: string;
  place?: string;
  arriveAt?: number | null;
  departAt?: number | null;
  notes?: string;
}
export interface IcsTrip {
  id: string;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  origin: string;
  destination: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const utc = (t: number) => {
  const d = new Date(t);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
};
const date = (ymd: string) => ymd.replace(/-/g, "");
const nextDay = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10).replace(/-/g, "");
};
/** Escape text values and fold long lines (75 octets) as the spec requires. */
const esc = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const utf8 = new TextEncoder();
/** Fold at 75 UTF-8 bytes per line (RFC 5545), never splitting a character or emoji. */
const fold = (line: string) => {
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = utf8.encode(ch).length;
    if (bytes + size > 75) {
      out.push(current);
      current = " ";
      bytes = 1;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join("\r\n");
};

export function buildIcs(
  trip: IcsTrip,
  stops: IcsStop[],
  legs: { fromId: string; toId: string; mode: string }[],
  now = Date.now(),
): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TripSplit//Itinerary//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(trip.name)}`,
  ];
  const event = (
    uid: string,
    start: string[],
    end: string[],
    summary: string,
    extra: string[] = [],
  ) =>
    lines.push(
      "BEGIN:VEVENT",
      `UID:${uid}@tripsplit`,
      `DTSTAMP:${utc(now)}`,
      ...start,
      ...end,
      `SUMMARY:${esc(summary)}`,
      ...extra,
      "END:VEVENT",
    );

  event(
    `trip-${trip.id}`,
    [`DTSTART;VALUE=DATE:${date(trip.startDate)}`],
    [`DTEND;VALUE=DATE:${nextDay(trip.endDate)}`],
    `🧳 ${trip.name}`,
    [
      `DESCRIPTION:${esc(`${trip.origin} → ${trip.destination}: ${stops.map((s) => s.name).join(" → ")}`)}`,
    ],
  );
  stops.forEach((s, i) => {
    if (s.arriveAt) {
      const end = s.departAt && s.departAt > s.arriveAt ? s.departAt : s.arriveAt + 3_600_000;
      event(`stop-${s.id}`, [`DTSTART:${utc(s.arriveAt)}`], [`DTEND:${utc(end)}`], `📍 ${s.name}`, [
        ...(s.place ? [`LOCATION:${esc(s.place)}`] : []),
        ...(s.notes ? [`DESCRIPTION:${esc(s.notes)}`] : []),
      ]);
    }
    const next = stops[i + 1];
    if (next && s.departAt) {
      const mode = legs.find((l) => l.fromId === s.id && l.toId === next.id)?.mode ?? "car";
      const end =
        next.arriveAt && next.arriveAt > s.departAt ? next.arriveAt : s.departAt + 3_600_000;
      event(
        `leg-${s.id}-${next.id}`,
        [`DTSTART:${utc(s.departAt)}`],
        [`DTEND:${utc(end)}`],
        `${s.name} → ${next.name} (${mode})`,
      );
    }
  });
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/**
 * "Add to Google Calendar" link for the whole trip (Google Calendar's public event template URL,
 * no API key or sign-in needed): an all-day event over the trip dates with the route in the details.
 */
export function googleCalendarUrl(trip: IcsTrip, stops: IcsStop[]): string {
  const route = stops.map((s) => s.name).join(" → ") || `${trip.origin} → ${trip.destination}`;
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `🧳 ${trip.name}`,
    dates: `${date(trip.startDate)}/${nextDay(trip.endDate)}`,
    details: `Route: ${route}\nPlanned with TripSplit.`,
    location: trip.destination,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
