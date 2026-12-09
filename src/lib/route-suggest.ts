import type { Stop, TravelMode } from "./domain";
import { estimateRoute, haversine } from "./geo";

type LatLng = { lat: number; lng: number };

/**
 * The quickest sensible way to travel between two points, from typical door-to-door speeds
 * (including getting to the station or airport). Deterministic: no network, no AI.
 */
export function suggestMode(
  a: LatLng,
  b: LatLng,
): { mode: TravelMode; durationS: number; reason: string } {
  const km = haversine(a, b) / 1000;
  if (km < 2) {
    return {
      mode: "walk",
      durationS: estimateRoute(a, b, "walk").durationS,
      reason: "Close enough to walk",
    };
  }
  const candidates: TravelMode[] = ["car"];
  let best: TravelMode = "car";
  if (km >= 80) candidates.push("train");
  if (km >= 450) candidates.push("flight");
  let bestS = estimateRoute(a, b, best).durationS;
  for (const m of candidates.slice(1)) {
    const s = estimateRoute(a, b, m).durationS;
    if (s < bestS) {
      best = m;
      bestS = s;
    }
  }
  return { mode: best, durationS: bestS, reason: bestReason(best, km) };
}

function bestReason(best: TravelMode, km: number): string {
  if (best === "flight") return "Fastest for this distance, even with airport time";
  if (best === "train") return "Faster than the road for a long leg, and the group can rest";
  return km < 25 ? "Short hop: a cab or auto is quickest" : "Quickest door to door";
}

const QUARTER = 15 * 60_000;
const roundUp = (t: number) => Math.ceil(t / QUARTER) * QUARTER;

export interface TimeSuggestion {
  id: string;
  arriveAt: number | null;
  departAt: number | null;
}

/**
 * Suggested arrive/leave times for every stop: start from the first stop's leave time, add each
 * leg's travel time (rounded up to 15 minutes), keep the stay you already planned at a stop, or
 * use `defaultStayH` hours where none is set. The last stop gets no leave time.
 */
export function suggestTimes(
  stops: Pick<Stop, "id" | "arriveAt" | "departAt">[],
  legSeconds: (number | null)[],
  startAt: number,
  defaultStayH = 3,
): TimeSuggestion[] {
  const [first] = stops;
  if (!first) return [];
  const out: TimeSuggestion[] = [
    { id: first.id, arriveAt: first.arriveAt ?? null, departAt: startAt },
  ];
  let t = startAt;
  for (const [i, s] of stops.entries()) {
    if (i === 0) continue;
    const arrive = roundUp(t + Math.max(0, legSeconds[i - 1] ?? 0) * 1000);
    if (i === stops.length - 1) {
      out.push({ id: s.id, arriveAt: arrive, departAt: null });
      break;
    }
    const planned =
      s.arriveAt && s.departAt && s.departAt > s.arriveAt ? s.departAt - s.arriveAt : null;
    const depart = arrive + (planned ?? defaultStayH * 3_600_000);
    out.push({ id: s.id, arriveAt: arrive, departAt: depart });
    t = depart;
  }
  return out;
}

const TRANSIT_MODES: TravelMode[] = ["bus", "train", "metro", "ferry"];
const gmMode = (m: TravelMode) => {
  if (m === "walk") return "walking";
  return TRANSIT_MODES.includes(m) ? "transit" : "driving";
};

/** Free Google Maps directions link (no API key): opens the Maps app on phones. */
export function googleMapsDirections(points: LatLng[], mode: TravelMode = "car"): string {
  const ll = (p: LatLng) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) throw new Error("googleMapsDirections needs at least one point");
  const u = new URL("https://www.google.com/maps/dir/");
  u.searchParams.set("api", "1");
  u.searchParams.set("origin", ll(first));
  u.searchParams.set("destination", ll(last));
  if (points.length > 2) u.searchParams.set("waypoints", points.slice(1, -1).map(ll).join("|"));
  u.searchParams.set("travelmode", gmMode(mode));
  return u.toString();
}

/** Flights have no Maps directions: search Google Flights instead. */
export function googleFlights(from: string, to: string) {
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from ${from} to ${to}`)}`;
}
