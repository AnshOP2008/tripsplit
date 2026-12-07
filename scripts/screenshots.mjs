// Captures README screenshots of the main screens in light and dark mode.
// Usage: node scripts/screenshots.mjs [baseUrl]   (default: production)
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = process.argv[2] ?? "https://tripsplit-gdg.vercel.app";
const OUT = "docs/screenshots";
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: process.env.CI ? undefined : "msedge" });

async function session(theme, viewport, isMobile = false) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: isMobile ? 2 : 1, isMobile, hasTouch: isMobile, colorScheme: theme });
  await ctx.addInitScript((t) => localStorage.setItem("theme", t), theme);
  return ctx.newPage();
}

const settle = (p, ms = 2500) => p.waitForTimeout(ms);

for (const theme of ["light", "dark"]) {
  // ---- desktop ----
  const d = await session(theme, { width: 1280, height: 800 });
  await d.goto(BASE);
  await settle(d, 1500);
  await d.screenshot({ path: `${OUT}/${theme}-landing.png` });
  await d.getByRole("button", { name: "Try the demo trip" }).click();
  await d.waitForURL(/\/trip\//, { timeout: 60_000 });
  const trip = d.url().split("?")[0];
  await settle(d, 4000);
  await d.screenshot({ path: `${OUT}/${theme}-overview.png` });
  for (const tab of ["route", "expenses", "balances", "report", "people"]) {
    await d.goto(`${trip}?tab=${tab}`);
    await settle(d, tab === "route" ? 5000 : 2500);
    await d.screenshot({ path: `${OUT}/${theme}-${tab}.png` });
  }
  await d.goto(`${trip}?tab=expenses`);
  await settle(d);
  await d.getByRole("button", { name: /Add expense \(shortcut: N\)/ }).click();
  await d.locator("#amt").fill("1200");
  await d.locator("#title").fill("Camel safari");
  await settle(d, 800);
  await d.screenshot({ path: `${OUT}/${theme}-add-expense.png` });

  // ---- mobile (same trip: copy the signed-in session) ----
  const state = await d.context().storageState({ indexedDB: true });
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme, storageState: state });
  await mctx.addInitScript((t) => localStorage.setItem("theme", t), theme);
  const m = await mctx.newPage();
  for (const tab of ["overview", "route", "expenses", "balances"]) {
    await m.goto(`${trip}?tab=${tab}`);
    await settle(m, tab === "route" ? 5000 : 3000);
    await m.screenshot({ path: `${OUT}/${theme}-mobile-${tab}.png` });
  }
  await m.getByRole("button", { name: /Add expense \(shortcut: N\)/ }).click();
  await m.locator("#amt").fill("1200");
  await settle(m, 800);
  await m.screenshot({ path: `${OUT}/${theme}-mobile-add-expense.png` });
  await mctx.close();
  await d.context().close();
}

await browser.close();
console.log("saved to", OUT);
