"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import { MapPinOff, RotateCw } from "lucide-react";
import type { Leg, Stop } from "@/lib/domain";
import { MODE_META } from "@/lib/labels";
import { estimateRoute, formatDistance, formatDuration } from "@/lib/geo";
import { formatDateTime } from "@/lib/time";
import { Button } from "@/components/ui/button";

/** Numbered stop marker: lime fill for origin/destination, white fill + lime border in between (design §7). */
function numberedIcon(n: number, end: boolean) {
  const bg = end ? "var(--primary)" : "var(--card)";
  const border = end ? "var(--ink)" : "var(--primary-text)";
  const fg = end ? "var(--primary-foreground)" : "var(--foreground)";
  return L.divIcon({
    className: "",
    html: `<div style="background:${bg};color:${fg};width:30px;height:30px;border-radius:9999px;display:grid;place-items:center;font:700 13px var(--font-inter),system-ui;border:2.5px solid ${border};box-shadow:2px 2px 0 var(--ink)">${n}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

/** A gentle great-circle-ish arc for flights, so they read differently from roads. */
function arc(a: [number, number], b: [number, number], steps = 32): [number, number][] {
  const [x1, y1] = a;
  const [x2, y2] = b;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const k = 0.18; // bulge
  const cx = mx - dy * k;
  const cy = my + dx * k;
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push([(1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t * t * x2, (1 - t) ** 2 * y1 + 2 * (1 - t) * t * cy + t * t * y2]);
  }
  return out;
}

function Fit({ points }: { points: [number, number][] }) {
  const map = useMap();
  // Keep tiles aligned when the container changes size (sticky panels, sidebar, rotation).
  useEffect(() => {
    const el = map.getContainer();
    const ro = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [map]);
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 10);
    else if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [34, 34] });
  }, [map, points]);
  return null;
}

/** OpenStreetMap route map. Each leg is drawn in its travel mode's colour and dash style. */
export default function RouteMap({ stops, legs, showLabels = true, timeZone }: { stops: Stop[]; legs: Leg[]; showLabels?: boolean; timeZone?: string }) {
  const located = stops.filter((s) => s.lat != null && s.lng != null);
  const points = useMemo(() => located.map((s) => [s.lat!, s.lng!] as [number, number]), [located]);
  const [failures, setFailures] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const lines = useMemo(() => {
    const out: { id: string; path: [number, number][]; color: string; dash?: string; label: string; detail: string[] }[] = [];
    const when = (t: number) => formatDateTime(t, timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, { weekday: "short", hour: "numeric", minute: "2-digit" });
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (a.lat == null || b.lat == null) continue;
      const leg = legs.find((l) => l.fromId === a.id && l.toId === b.id);
      const mode = leg?.mode ?? "car";
      const meta = MODE_META[mode];
      let path: [number, number][] = mode === "flight" ? arc([a.lat, a.lng!], [b.lat, b.lng!]) : [[a.lat, a.lng!], [b.lat, b.lng!]];
      try {
        if (leg?.geometry && mode !== "flight") path = JSON.parse(leg.geometry);
      } catch {
        /* straight line */
      }
      // Tap a leg to see its timing: travel time and distance, and when you leave and arrive.
      const detail = [
        leg?.durationS
          ? `${leg.estimated ? "≈ " : ""}${formatDuration(leg.durationS)} · ${formatDistance(leg.distanceM ?? 0)}`
          : (() => {
              const e = estimateRoute({ lat: a.lat, lng: a.lng! }, { lat: b.lat, lng: b.lng! }, mode);
              return `≈ ${formatDuration(e.durationS)} · ${formatDistance(e.distanceM)} (estimate)`;
            })(),
        a.departAt ? `Leave ${a.name}: ${when(a.departAt)}` : "",
        b.arriveAt ? `Arrive ${b.name}: ${when(b.arriveAt)}` : "",
      ].filter(Boolean);
      out.push({ id: `${a.id}-${b.id}`, path, color: meta.color, dash: meta.dash, label: `${a.name} → ${b.name}: ${meta.label}`, detail });
    }
    return out;
  }, [stops, legs, timeZone]);

  if (failures > 6)
    return (
      <div className="grid h-full min-h-56 place-items-center bg-muted/60 p-6 text-center" role="status">
        <div className="space-y-2">
          <MapPinOff className="mx-auto size-7 text-accent" />
          <p className="font-heading font-bold">Map couldn&apos;t load</p>
          <p className="text-sm text-muted-foreground">Your route is safe. The list view still works.</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setFailures(0);
              setAttempt((n) => n + 1);
            }}
          >
            <RotateCw /> Retry
          </Button>
        </div>
      </div>
    );

  return (
    <MapContainer key={attempt} center={points[0] ?? [22.5, 79]} zoom={points.length ? 6 : 4} scrollWheelZoom className="h-full min-h-56 w-full" aria-label="Route map">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        eventHandlers={{ tileerror: () => setFailures((n) => n + 1) }}
      />
      {lines.map((l) => (
        <Polyline key={l.id} positions={l.path} pathOptions={{ color: l.color, weight: 5, opacity: 0.95, dashArray: l.dash, lineCap: "round" }}>
          <Popup>
            <b>{l.label}</b>
            {l.detail.map((d) => (
              <span key={d} className="block">{d}</span>
            ))}
          </Popup>
        </Polyline>
      ))}
      {stops.map((s, i) =>
        s.lat != null && s.lng != null ? (
          <Marker key={s.id} position={[s.lat, s.lng]} icon={numberedIcon(i + 1, i === 0 || i === stops.length - 1)}>
            {showLabels && (
              <Tooltip permanent direction="right" offset={[16, 0]} className="ts-pill">
                {s.name}
              </Tooltip>
            )}
            <Popup>
              <b>{s.name}</b>
              {s.notes ? <br /> : null}
              {s.notes}
            </Popup>
          </Marker>
        ) : null,
      )}
      <Fit points={points} />
    </MapContainer>
  );
}
