import { expect, test, type Locator, type Page } from "@playwright/test";
import { newUser } from "./helpers";

/**
 * Keyboard-only journey (no mouse at all): skip link → demo trip → close the tour → add an expense
 * with the "n" shortcut → it appears in the list. Proves the main flow works for keyboard and
 * switch users, not just that controls have labels.
 */

/** Presses Tab until `target` has focus (fails after `max` presses). */
async function tabTo(page: Page, target: Locator, max = 60) {
  for (let i = 0; i < max; i++) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

test("keyboard only: skip link, open the demo, end the tour, add an expense with N", async ({
  browser,
}) => {
  const page = await newUser(browser);
  await page.goto("/");

  // 1. The first Tab reaches the skip link, and it moves focus to the main content.
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main#main")).toBeFocused();

  // 2. Open the demo trip with Enter.
  await tabTo(page, page.getByRole("button", { name: "Try the demo trip" }));
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/trip\//);

  // 3. The guided tour is a dialog that keyboard users can leave: reach its "Skip the tour" button and press Enter.
  const tour = page.getByTestId("tour-card");
  await expect(tour).toBeVisible();
  await tabTo(page, tour.getByRole("button", { name: "Skip the tour" }));
  await page.keyboard.press("Enter");
  await expect(tour).toBeHidden();

  // 4. "n" opens Add expense with the amount field focused; type, then Tab to the save button.
  await page.locator("body").press("n");
  const sheet = page.getByRole("dialog", { name: "Add expense" });
  await expect(sheet).toBeVisible();
  await page.keyboard.type("777");
  const save = sheet.getByRole("button", { name: /^Add ₹777/ });
  await tabTo(page, save);
  await page.keyboard.press("Enter");

  // 5. The sheet closes and the new expense is announced and listed.
  await expect(sheet).toBeHidden();
  await expect(page.getByText(/Added ₹777/).first()).toBeVisible();
  await page.close();
});
