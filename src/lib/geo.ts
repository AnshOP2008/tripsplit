import type { TravelMode } from "@/lib/domain";

/**
 * Free, key-less map services (OpenStreetMap ecosystem). Every call has a timeout and a
 * fallback so the route planner keeps working if a service is slow or down (PDF §7).
 */

export interface Place {
  label: string;
  name: string;
  lat: number;
  lng: number;
}

async function fetchJson<T>(url: string, timeoutMs = 6000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`${response.status}`);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** Place search: Photon (komoot) first, Nominatim as fallback. */
export async function searchPlaces(q: string): Promise<Place[]> {
  const query = q.trim();
  if (query.length < 2) return [];
  try {
    type Photon = {
      features: {
        geometry: { coordinates: [number, number] };
        properties: { name?: string; city?: string; state?: string; country?: string };
      }[];
    };
    const photon = await fetchJson<Photon>(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=6&lang=en`,
    );
    const places = photon.features.map((feature) => {
      const props = feature.properties;
      const name = props.name ?? props.city ?? query;
      const label = [
        name,
        props.city && props.city !== name ? props.city : null,
        props.state,
        props.country,
      ]
        .filter(Boolean)
        .join(", ");
      return {
        name,
        label,
        lat: feature.geometry.coordinates[1],
        lng: feature.geometry.coordinates[0],
      };
    });
    if (places.length) return dedupe(places);
  } catch {
    /* fall through */
  }
  try {
    type Nom = { display_name: string; name?: string; lat: string; lon: string }[];
    const results = await fetchJson<Nom>(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=${encodeURIComponent(query)}`,
    );
    return results.map((result) => ({
      name: result.name || result.display_name.split(",")[0] || "",
      label: result.display_name.split(",").slice(0, 3).join(","),
      lat: +result.lat,
      lng: +result.lon,
    }));
  } catch {
    return [];
  }
}

function dedupe(list: Place[]) {
  const seen = new Set<string>();
  return list.filter((place) => (seen.has(place.label) ? false : (seen.add(place.label), true)));
}

/** Great-circle distance in metres. */
export function haversine(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371e3;
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Typical door-to-door speeds (km/h) and road-winding factors used when real routing isn't available. */
const MODE_PROFILE: Record<TravelMode, { kmh: number; detour: number; overheadMin: number }> = {
  car: { kmh: 55, detour: 1.3, overheadMin: 0 },
  bus: { kmh: 40, detour: 1.35, overheadMin: 15 },
  train: { kmh: 60, detour: 1.2, overheadMin: 30 },
  flight: { kmh: 700, detour: 1.05, overheadMin: 150 },
  bike: { kmh: 40, detour: 1.3, overheadMin: 0 },
  walk: { kmh: 4.8, detour: 1.25, overheadMin: 0 },
  ferry: { kmh: 25, detour: 1.15, overheadMin: 30 },
  metro: { kmh: 32, detour: 1.2, overheadMin: 10 },
};

export interface RouteResult {
  distanceM: number;
  durationS: number;
  estimated: boolean;
  /** [lat, lng] pairs for drawing. */
  path: [number, number][];
}

/**
 * Real road routing for car / bike (two-wheeler) / walk via the public OSRM servers,
 * straight-line estimate with typical speeds for train / bus / flight / ferry, and as fallback.
 */
export async function routeBetween(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
  mode: TravelMode,
): Promise<RouteResult> {
  const profile = OSRM_PROFILE[mode];
  if (profile) {
    try {
      const road = await roadRoute(a, b, mode, profile);
      if (road) return road;
    } catch {
      /* fall back to estimate */
    }
  }
  return estimateRoute(a, b, mode);
}

/** Modes that follow roads or footpaths, and the OSRM profile that routes them. */
const OSRM_PROFILE: Partial<Record<TravelMode, string>> = {
  car: "routed-car",
  bus: "routed-car",
  bike: "routed-car",
  walk: "routed-foot",
};

async function roadRoute(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
  mode: TravelMode,
  profile: string,
): Promise<RouteResult | null> {
  type Osrm = {
    routes: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[];
  };
  const url = `https://routing.openstreetmap.de/${profile}/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=simplified&geometries=geojson`;
  const route = (await fetchJson<Osrm>(url, 8000)).routes[0];
  if (!route) return null;
  return {
    distanceM: route.distance,
    durationS: roadDuration(mode, route.distance, route.duration),
    estimated: false,
    path: thin(route.geometry.coordinates.map(([lng, lat]) => [lat, lng] as [number, number])),
  };
}

/** Bus and two-wheeler use the road network but at their own pace; car and walk keep OSRM's time. */
function roadDuration(mode: TravelMode, distanceM: number, osrmSeconds: number): number {
  const profile = MODE_PROFILE[mode];
  const atOwnPace = (distanceM / 1000 / profile.kmh) * 3600;
  if (mode === "bus") return atOwnPace + profile.overheadMin * 60;
  if (mode === "bike") return atOwnPace;
  return osrmSeconds;
}

export function estimateRoute(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
  mode: TravelMode,
): RouteResult {
  const profile = MODE_PROFILE[mode];
  const distanceM = haversine(a, b) * profile.detour;
  return {
    distanceM,
    durationS: (distanceM / 1000 / profile.kmh) * 3600 + profile.overheadMin * 60,
    estimated: true,
    path:
      mode === "flight"
        ? arc(a, b)
        : [
            [a.lat, a.lng],
            [b.lat, b.lng],
          ],
  };
}

/** Curved line for flights so they look different from roads. */
function arc(a: { lat: number; lng: number }, b: { lat: number; lng: number }): [number, number][] {
  const pts: [number, number][] = [];
  const dx = b.lng - a.lng;
  const dy = b.lat - a.lat;
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const bulge = Math.sin(Math.PI * t) * 0.15;
    pts.push([a.lat + dy * t + dx * bulge, a.lng + dx * t - dy * bulge]);
  }
  return pts;
}

/** Keep stored geometry small (Firestore doc limit, faster sync). */
function thin(path: [number, number][], max = 150): [number, number][] {
  if (path.length <= max) return path.map(([a, b]) => [round5(a), round5(b)]);
  const step = path.length / max;
  const out: [number, number][] = [];
  for (let i = 0; i < max; i++) {
    const p = path[Math.floor(i * step)];
    if (p) out.push(p);
  }
  const last = path.at(-1);
  if (last) out.push(last);
  return out.map(([a, b]) => [round5(a), round5(b)]);
}
const round5 = (x: number) => Math.round(x * 1e5) / 1e5;

export function formatDistance(m: number) {
  if (m >= 10_000) return `${Math.round(m / 1000)} km`;
  if (m >= 1000) return `${(m / 1000).toFixed(1)} km`;
  return `${Math.round(m)} m`;
}
export function formatDuration(seconds: number) {
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
}
