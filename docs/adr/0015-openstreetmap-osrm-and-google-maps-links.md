# ADR 0015: OpenStreetMap and OSRM for the map, Google Maps deep links for directions

**Status:** Accepted

## Context

The route screens need a map, real road distance and time, and place search, and the project should run without a billing account.

## Decision

The map is Leaflet on OpenStreetMap tiles, loaded lazily with `next/dynamic`. Road routing for car, bus and bike uses the public OSRM servers, and walking uses the foot profile (`src/lib/geo.ts`); place search uses Photon and Nominatim. Each leg also opens in Google Maps through a link. These hosts are allow-listed in the CSP. We rejected the Google Maps JavaScript API.

## Consequences

- No API key or billing for the core app, and Google Maps is one tap away for navigation.
- Free public services have no guarantee: when they are down, the app falls back to estimates or manual entry (a README Known limitation).
- Each external host adds an entry to the CSP allow-list.

**Where in the code:** `src/lib/geo.ts`, `src/components/trip/route-map.tsx`, `next.config.ts`

[All decisions](../DECISIONS.md)
