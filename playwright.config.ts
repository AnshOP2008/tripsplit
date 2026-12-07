import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests run against a running app (local dev server by default, or the live site with
 * E2E_BASE_URL=https://tripsplit-gdg.vercel.app). They use the real Firebase backend.
 * Locally they use the installed Microsoft Edge (channel "msedge"); in CI, Playwright's Chromium.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    channel: process.env.CI ? undefined : "msedge",
    viewport: { width: 1280, height: 860 },
    trace: "retain-on-failure",
  },
});
