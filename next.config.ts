import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
const useEmulators = process.env.NEXT_PUBLIC_USE_EMULATORS === "1";

/**
 * Content Security Policy. Pages are prerendered (static), so per-request nonces aren't possible;
 * inline scripts stay allowed for Next's bootstrap and the theme script, but every network
 * destination is an explicit allow-list, plugins/<base>/framing are blocked, and forms post only here.
 * Each host below is used by a feature: Firebase (auth + Firestore), OSM tiles/search/routing,
 * exchange rates, weather, and tesseract.js (in-browser receipt OCR fallback, loaded on demand).
 */
const csp = [
  "default-src 'self'",
  // apis.google.com: Firebase Auth's helper script (documented requirement of the Firebase JS SDK).
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://apis.google.com https://cdn.jsdelivr.net${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Images: our own, in-browser photos (data:/blob:) and OpenStreetMap tiles only.
  "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org",
  "font-src 'self' data:",
  [
    "connect-src 'self'",
    "https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebaseapp.com",
    "https://photon.komoot.io https://nominatim.openstreetmap.org https://routing.openstreetmap.de https://router.project-osrm.org",
    "https://api.frankfurter.dev https://api.frankfurter.app https://api.open-meteo.com",
    "https://cdn.jsdelivr.net https://tessdata.projectnaptha.com",
    "data: blob:",
    useEmulators || isDev
      ? "http://127.0.0.1:* ws://127.0.0.1:* http://localhost:* ws://localhost:*"
      : "",
  ]
    .filter(Boolean)
    .join(" "),
  "worker-src 'self' blob:",
  "frame-src https://*.firebaseapp.com https://apis.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  isDev ? "" : "upgrade-insecure-requests",
]
  .filter(Boolean)
  .join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Camera only for this site (receipt photos); nothing else is ever requested.
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  // Other sites can't load our responses as scripts, images or frames.
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  { key: "Origin-Agent-Cluster", value: "?1" },
];

/**
 * API responses are JSON, never pages: they may load nothing, be framed by no one, and are never
 * cached by the browser or a proxy (AI answers carry trip data).
 */
const apiHeaders = [
  {
    key: "Content-Security-Policy",
    value: "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  },
  { key: "Cache-Control", value: "no-store, max-age=0" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Listed second so its Content-Security-Policy replaces the page policy on /api/*.
      { source: "/api/:path*", headers: apiHeaders },
    ];
  },
  // A separate build folder lets the emulator-backed dev server run next to a normal one.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The idle dev badge sits on the sidebar's dark-mode button; errors still show without it.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
