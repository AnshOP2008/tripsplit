import { expect, type Browser, type Page } from "@playwright/test";
import { at } from "../support/at";

export async function newUser(browser: Browser, mobile = false) {
  const ctx = await browser.newContext(
    mobile
      ? {
          viewport: { width: 390, height: 844 },
          deviceScaleFactor: 2,
          isMobile: true,
          hasTouch: true,
        }
      : {},
  );
  return ctx.newPage();
}

/** Creates an open trip and returns its URL and join code. */
export async function createTrip(page: Page, you: string, name = "Goa Trip") {
  await page.goto("/new");
  await page.locator("#you").fill(you);
  await page.locator("#tname").fill(name);
  await page.locator("#origin").fill("Mumbai");
  await page.locator("#dest").fill("Goa");
  await page.getByRole("radio", { name: /Anyone with the link/ }).click();
  await page.getByRole("button", { name: "Create trip" }).click();
  await expect(page).toHaveURL(/\/trip\//);
  const invite = page.getByRole("dialog");
  const code = (await invite.getByRole("button", { name: /copy join code$/ }).innerText()).trim();
  await page.keyboard.press("Escape");
  return { url: at(page.url().split("?"), 0), code };
}

export async function joinTrip(page: Page, code: string, name: string) {
  await page.goto(`/join/${code}`);
  await page.getByPlaceholder("Your name").fill(name);
  await page.getByRole("button", { name: "Join trip" }).click();
  await expect(page).toHaveURL(/\/trip\//);
}

export async function addExpense(
  page: Page,
  o: { amount: string; title: string; payer?: string; uncheck?: string[] },
) {
  await page.getByRole("button", { name: /Add expense \(shortcut: N\)/ }).click();
  const sheet = page.getByRole("dialog");
  await sheet.locator("#amt").fill(o.amount);
  await sheet.locator("#title").fill(o.title);
  if (o.payer) {
    await sheet
      .getByRole("radiogroup", { name: "Paid by" })
      .getByRole("radio", { name: o.payer })
      .click();
  }
  for (const n of o.uncheck ?? []) await sheet.getByLabel(`Include ${n}`).uncheck();
  await sheet.getByRole("button", { name: /^Add ₹/ }).click();
  await expect(sheet).toBeHidden();
}

/** Saves a screenshot when E2E_SHOTS is set (used to review new screens). */
export async function maybeShot(page: Page, name: string) {
  const dir = process.env.E2E_SHOTS;
  if (!dir) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/${name}.png` });
}
