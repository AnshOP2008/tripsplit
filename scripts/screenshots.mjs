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
  // The demo opens with the guided tour: capture one step, then skip it for the other shots.
  const tour = d.getByTestId("tour-card");
  await tour.getByRole("button", { name: "Start the tour" }).click();
  await tour.getByLabel("Jump to section").selectOption("Balances");
  await tour.getByRole("button", { name: "Next" }).click();
  await settle(d, 2500);
  await d.screenshot({ path: `${OUT}/${theme}-tour.png` });
  await tour.getByRole("button", { name: "End tour" }).click();
  await d.goto(`${trip}?tab=overview`);
  await settle(d, 4000);
  await d.screenshot({ path: `${OUT}/${theme}-overview.png` });
  for (const tab of ["route", "expenses", "balances", "report", "people"]) {
    await d.goto(`${trip}?tab=${tab}`);
    await settle(d, tab === "route" ? 5000 : 2500);
    await d.screenshot({ path: `${OUT}/${theme}-${tab}.png` });
  }
  // Chat: a note and a poll in #travel of this screenshot session's own demo copy.
  await d.goto(`${trip}?tab=chat&c=travel`);
  await settle(d);
  await d.getByLabel("Message", { exact: true }).fill("Train to Jaipur leaves 6:10 from platform 4. Be there by 5:45!");
  await d.getByRole("button", { name: "Send", exact: true }).click();
  await d.getByRole("button", { name: "Post a poll or a bill" }).click();
  await d.getByRole("menuitem", { name: "Poll" }).click();
  await d.locator("#pollq").fill("Ajmer or Kishangarh on the way to Pushkar?");
  await d.getByLabel("Option 1").fill("Ajmer Sharif");
  await d.getByLabel("Option 2").fill("Kishangarh marble dump yard");
  await d.getByRole("button", { name: "Post poll" }).click();
  await d.getByRole("button", { name: /^Vote Ajmer Sharif/ }).click();
  await settle(d, 1500);
  await d.screenshot({ path: `${OUT}/${theme}-chat.png` });
  await d.goto(`${BASE}/insights`);
  await settle(d, 4000);
  await d.screenshot({ path: `${OUT}/${theme}-insights.png` });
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
  for (const tab of ["overview", "route", "expenses", "balances", "chat"]) {
    await m.goto(`${trip}?tab=${tab}${tab === "chat" ? "&c=travel" : ""}`);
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
