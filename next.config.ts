import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
