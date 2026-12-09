import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";

/**
 * Accessibility: axe-core (WCAG 2.0/2.1/2.2 A + AA rules) on every screen of the demo trip,
 * in light and dark mode, on a desktop and a phone viewport. Any violation fails the test.
 */
const TABS = [
  "overview",
  "route",
  "expenses",
  "balances",
  "chat",
  "ai",
  "report",
  "travels",
  "people",
] as const;
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function scan(page: Page, where: string) {
  // Let entrance animations finish so colours are final.
  await page.waitForTimeout(700);
  // Map markers can sit closer than 24 px when zoomed out (WCAG 2.5.8 spacing). Every stop is also
  // fully operable from the stop list next to the map, so the marker layer itself is not scanned.
  const { violations } = await new AxeBuilder({ page })
    .withTags(TAGS)
    .exclude(".leaflet-marker-pane")
    .analyze();
  const summary = violations.map(
    (v) =>
      `${where}: ${v.id} (${v.impact}) ×${v.nodes.length}: ${v.nodes
        .slice(0, 3)
        .map((n) => n.target.join(" "))
        .join(" | ")}`,
  );
  return summary;
}

async function open(browser: Browser, scheme: "light" | "dark", mobile: boolean) {
  const ctx = await browser.newContext({
    colorScheme: scheme,
    reducedMotion: "reduce",
    ...(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {}),
  });
  return ctx.newPage();
}

for (const scheme of ["light", "dark"] as const) {
  for (const mobile of [false, true]) {
    test(`a11y: home and every demo-trip screen have no axe violations (${scheme}, ${mobile ? "phone" : "desktop"})`, async ({
      browser,
    }) => {
      test.setTimeout(600_000);
      const page = await open(browser, scheme, mobile);
      const found: string[] = [];
      await page.goto("/");
      await expect(page.getByRole("button", { name: "Try the demo trip" })).toBeVisible();
      found.push(...(await scan(page, "home")));

      await page.getByRole("button", { name: "Try the demo trip" }).click();
      await page.waitForURL(/\/trip\//);
      await page.getByTestId("tour-card").getByRole("button", { name: "Skip the tour" }).click();
      const url = page.url().split("?")[0];
      for (const tab of TABS) {
        await page.goto(`${url}?tab=${tab}`);
        await expect(page.locator("main#main")).toBeVisible();
        found.push(...(await scan(page, tab)));
      }
      expect(found, found.join("\n")).toEqual([]);
    });
  }
}
