"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo } from "react";
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import type { Leg, Stop } from "@/lib/domain";
import { MODE_META } from "@/lib/labels";

function numberedIcon(n: number, color: string) {
  return L.divIcon({
    className: "",
    html: `<div style="background:${color};color:#fff;width:28px;height:28px;border-radius:9999px;display:grid;place-items:center;font:600 13px system-ui;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)">${n}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

function Fit({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 10);
    else if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [30, 30] });
  }, [map, points]);
  return null;
}

/** OpenStreetMap route map. Each leg is drawn in its travel mode's colour and dash style. */
export default function RouteMap({ stops, legs }: { stops: Stop[]; legs: Leg[] }) {
  const located = stops.filter((s) => s.lat != null && s.lng != null);
  const points = useMemo(() => located.map((s) => [s.lat!, s.lng!] as [number, number]), [located]);
  const lines = useMemo(() => {
    const out: { id: string; path: [number, number][]; color: string; dash?: string; label: string }[] = [];
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (a.lat == null || b.lat == null) continue;
      const leg = legs.find((l) => l.fromId === a.id && l.toId === b.id);
      const meta = MODE_META[leg?.mode ?? "car"];
      let path: [number, number][] = [
        [a.lat, a.lng!],
        [b.lat, b.lng!],
      ];
      try {
        if (leg?.geometry) path = JSON.parse(leg.geometry);
      } catch {
        /* straight line */
      }
      out.push({ id: `${a.id}-${b.id}`, path, color: meta.color, dash: meta.dash, label: `${a.name} → ${b.name}: ${meta.label}` });
    }
    return out;
  }, [stops, legs]);

  return (
    <MapContainer center={points[0] ?? [22.5, 79]} zoom={points.length ? 6 : 4} scrollWheelZoom className="h-full min-h-72 w-full" aria-label="Route map">
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
      {lines.map((l) => (
        <Polyline key={l.id} positions={l.path} pathOptions={{ color: l.color, weight: 5, opacity: 0.85, dashArray: l.dash }}>
          <Popup>{l.label}</Popup>
        </Polyline>
      ))}
      {stops.map((s, i) =>
        s.lat != null && s.lng != null ? (
          <Marker key={s.id} position={[s.lat, s.lng]} icon={numberedIcon(i + 1, i === 0 ? "#16a34a" : i === stops.length - 1 ? "#dc2626" : "#4f46e5")}>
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
