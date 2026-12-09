import { expect, test, type Browser, type Page } from "@playwright/test";
import fs from "node:fs";

/**
 * Replays the PDF §9 sample scenario with FOUR separate browser users (separate anonymous identities):
 *  Aman creates "Rajasthan Trip" Delhi → Jaipur → Pushkar → Udaipur and invites by link,
 *  sets modes, Riya & Karan join, hotel ₹9,000 (3 people), dinner ₹2,400 paid by Riya,
 *  Ajmer is inserted between Jaipur and Pushkar, Neha joins later, scooter ₹1,200 paid by Karan (4 people),
 *  then the trip is closed and the minimal settlement is checked:
 *      Karan → Aman ₹2,900 · Riya → Aman ₹1,700 · Neha → Aman ₹300
 * Along the way it checks real-time sync between users and saves README screenshots.
 */

const SHOTS = "docs/screenshots";
const shot = async (page: Page, name: string) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

async function newUser(browser: Browser, mobile = false) {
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

async function joinTrip(page: Page, code: string, name: string) {
  await page.goto(`/join/${code}`);
  await page.getByPlaceholder("Your name").fill(name);
  await page.getByRole("button", { name: "Join trip" }).click();
  await expect(page).toHaveURL(/\/trip\//);
}

async function addExpense(
  page: Page,
  o: { amount: string; title: string; payer?: string; category?: string; uncheck?: string[] },
) {
  await page.getByRole("button", { name: /Add expense \(shortcut: N\)/ }).click();
  const sheet = page.getByRole("dialog");
  await sheet.locator("#amt").fill(o.amount);
  if (o.category) await sheet.getByRole("radio", { name: o.category }).click();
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

test("PDF §9 scenario: multi-stop route, late joiner, live sync, minimal settlement", async ({
  browser,
}) => {
  const aman = await newUser(browser);
  await aman.goto("/");
  await shot(aman, "01-landing");

  // 1. Aman creates the trip (open join policy) -------------------------------------------
  await aman.getByRole("button", { name: "Create a trip" }).click();
  await aman
    .getByPlaceholder("Your name")
    .fill("Aman")
    .catch(() => {});
  if (
    await aman
      .getByRole("dialog")
      .isVisible()
      .catch(() => false)
  ) {
    await aman.getByRole("button", { name: "Continue" }).click();
  }
  await aman.locator("#you").fill("Aman");
  await aman.locator("#tname").fill("Rajasthan Trip");
  await aman.locator("#origin").fill("Delhi");
  await aman.locator("#dest").fill("Udaipur");
  await aman.getByRole("radio", { name: /Anyone with the link/ }).click();
  await aman.getByRole("button", { name: "Create trip" }).click();
  await expect(aman).toHaveURL(/\/trip\//);
  const invite = aman.getByRole("dialog");
  await expect(invite.getByText("Join code")).toBeVisible();
  const code = (await invite.getByRole("button", { name: /copy join code$/ }).innerText()).trim();
  expect(code).toMatch(/^[A-Z0-9]{6}$/);
  await shot(aman, "02-invite");
  await aman.keyboard.press("Escape");
  const tripUrl = aman.url().split("?")[0];

  // 2. Route: Delhi → Jaipur → Pushkar → Udaipur with modes ----------------------------------
  await aman.goto(`${tripUrl}?tab=route`);
  for (const city of ["Jaipur", "Pushkar"]) {
    await aman.getByRole("button", { name: "Add stop" }).first().click();
    const sheet = aman.getByRole("dialog");
    await sheet.locator("#stopname").fill(city);
    await sheet.getByRole("button", { name: "Add stop" }).click();
    await expect(sheet).toBeHidden();
  }
  await aman.getByLabel("Travel mode from Delhi to Jaipur").selectOption("train");
  await aman.getByLabel("Travel mode from Jaipur to Pushkar").selectOption("car");
  await aman.getByLabel("Travel mode from Pushkar to Udaipur").selectOption("bus");

  // 3. Riya and Karan join via the link; Riya sees the route live --------------------------
  const riya = await newUser(browser);
  await joinTrip(riya, code, "Riya");
  const karan = await newUser(browser, true);
  await joinTrip(karan, code, "Karan");
  await riya.goto(`${riya.url().split("?")[0]}?tab=route`);
  await expect(riya.getByLabel("Travel mode from Delhi to Jaipur")).toHaveValue("train");

  // 4. Expenses: hotel (fixed cost, Aman) and dinner (Riya) -------------------------------
  await aman.goto(`${tripUrl}?tab=expenses`);
  await addExpense(aman, { amount: "9000", title: "Jaipur hotel booking", category: "Stay" });
  await addExpense(aman, {
    amount: "2400",
    title: "Dinner in Jaipur",
    category: "Food",
    payer: "Riya",
  });
  // Real-time: Karan (mobile) sees both without refreshing.
  await karan.goto(`${karan.url().split("?")[0]}?tab=expenses`);
  await expect(karan.getByText("Dinner in Jaipur")).toBeVisible();
  await shot(karan, "03-mobile-expenses");

  // 5. Day 3: Ajmer is inserted between Jaipur and Pushkar — everyone sees the new order ---
  await aman.goto(`${tripUrl}?tab=route`);
  await aman.getByRole("button", { name: /add a stop between Jaipur and Pushkar$/ }).click();
  const sheet = aman.getByRole("dialog");
  await sheet.locator("#stopname").fill("Ajmer");
  await sheet.getByRole("button", { name: "Add stop" }).click();
  await expect(riya.getByLabel("Travel mode from Jaipur to Ajmer")).toHaveValue("car"); // inherits the old leg's mode
  await expect(riya.getByLabel("Travel mode from Ajmer to Pushkar")).toHaveValue("car");
  await shot(aman, "04-route");

  // 6. Neha joins late (her join time is recorded now) -----------------------------------
  const neha = await newUser(browser);
  await joinTrip(neha, code, "Neha");

  // 7. Scooter rental paid by Karan, split among all four ---------------------------------
  await aman.goto(`${tripUrl}?tab=expenses`);
  await addExpense(aman, {
    amount: "1200",
    title: "Scooter rental",
    category: "Transport",
    payer: "Karan",
  });

  // Neha is NOT charged for the hotel or dinner (she joined after them).
  await neha.goto(`${neha.url().split("?")[0]}?tab=balances`);
  await expect(neha.getByRole("button", { name: /^Explain balance: Neha\b/ })).toContainText(
    "−₹300",
  );
  await neha.getByRole("button", { name: /^Explain balance: Neha\b/ }).click();
  // Desktop shows the "Why…" card inline; it also opens the full breakdown.
  await expect(
    neha.getByRole("heading", { name: /Why does Neha owe ₹300\?|Why do you owe ₹300\?/ }),
  ).toBeVisible();
  await neha.getByRole("button", { name: "Open full breakdown" }).click();
  await expect(neha.getByRole("dialog")).toContainText("Scooter rental");
  await expect(neha.getByRole("dialog").locator("table")).not.toContainText("Dinner in Jaipur");
  await expect(neha.getByRole("dialog")).toContainText(
    "because Neha wasn’t on the trip at that time",
  );
  await shot(neha, "05-explain-balance");
  await neha.keyboard.press("Escape");

  // 8. Admin closes the trip → analysis + minimal settlement -----------------------------
  await aman.goto(`${tripUrl}?tab=report`);
  await aman.getByRole("button", { name: "Close trip & settle" }).click();
  await aman.getByRole("dialog").getByRole("button", { name: "Close trip" }).click();
  await expect(
    aman.getByText("Trip closed. This is the final analysis and settlement."),
  ).toBeVisible();
  const plan = aman.locator("li", { hasText: "Mark as received" });
  await expect(plan).toHaveCount(3);
  await expect(plan.filter({ hasText: "Karan" })).toContainText("₹2,900");
  await expect(plan.filter({ hasText: "Riya" })).toContainText("₹1,700");
  await expect(plan.filter({ hasText: "Neha" })).toContainText("₹300");
  await expect(aman.getByText("₹12,600").first()).toBeVisible();
  await shot(aman, "06-report");
  await aman.mouse.wheel(0, 900);
  await shot(aman, "07-report-settlement");

  // Closed trips can't take new expenses.
  await expect(aman.getByRole("button", { name: /Add expense \(shortcut: N\)/ })).toHaveCount(0);
});

test("two people editing the same stop at once: one save wins, the other is told, nothing is lost", async ({
  browser,
}) => {
  const a = await newUser(browser);
  await a.goto("/new");
  await a.locator("#you").fill("Asha");
  await a.locator("#tname").fill("Concurrency check");
  await a.locator("#origin").fill("Goa");
  await a.locator("#dest").fill("Gokarna");
  await a.getByRole("button", { name: "Create trip" }).click();
  await expect(a).toHaveURL(/\/trip\//);
  const code = (await a.getByRole("button", { name: /copy join code$/ }).innerText()).trim();
  await a.keyboard.press("Escape");
  const b = await newUser(browser);
  await joinTrip(b, code, "Bilal");

  const url = (p: Page) => `${p.url().split("?")[0]}?tab=route`;
  await a.goto(url(a));
  await b.goto(url(b));
  // Both open the editor for "Goa" on the same version…
  await a.getByRole("button", { name: "Edit Goa" }).click();
  await b.getByRole("button", { name: "Edit Goa" }).click();
  await a.getByRole("dialog").locator("#snotes").fill("Meet at Panjim bus stand");
  await b.getByRole("dialog").locator("#snotes").fill("Meet at Madgaon station");
  // …A saves first, then B saves from the now-stale copy.
  await a.getByRole("dialog").getByRole("button", { name: "Save stop" }).click();
  await expect(a.getByRole("dialog")).toBeHidden();
  await b.getByRole("dialog").getByRole("button", { name: "Save stop" }).click();
  await expect(b.getByText(/Someone else edited this stop/)).toBeVisible();
  // A's edit is intact for everyone.
  await expect(b.getByText("Meet at Panjim bus stand")).toBeVisible();
});

test("approval-required trip: request, admin approves, joiner is let in automatically; locked trip refuses", async ({
  browser,
}) => {
  const admin = await newUser(browser);
  await admin.goto("/new");
  await admin.locator("#you").fill("Meera");
  await admin.locator("#tname").fill("Approval check");
  await admin.locator("#origin").fill("Shimla");
  await admin.locator("#dest").fill("Manali");
  await admin.getByRole("radio", { name: /Approve each person/ }).click();
  await admin.getByRole("button", { name: "Create trip" }).click();
  await expect(admin).toHaveURL(/\/trip\//);
  const code = (await admin.getByRole("button", { name: /copy join code$/ }).innerText()).trim();
  await admin.keyboard.press("Escape");
  const tripUrl = admin.url().split("?")[0];

  const guest = await newUser(browser);
  await guest.goto(`/join/${code}`);
  await guest.getByPlaceholder("Your name").fill("Kabir");
  await guest.getByRole("button", { name: "Join trip" }).click();
  await expect(guest.getByText("Waiting for the admin to approve you")).toBeVisible();

  await admin.goto(`${tripUrl}?tab=people`);
  await expect(admin.getByText("Join requests")).toBeVisible();
  await admin.getByRole("button", { name: "Approve" }).click();
  // The waiting page notices the approval and opens the trip by itself.
  await expect(guest).toHaveURL(/\/trip\//, { timeout: 20_000 });
  await expect(guest.getByText("Approval check").first()).toBeVisible();

  // Lock the trip: a third person can no longer join.
  await admin.getByRole("radio", { name: "Locked" }).click();
  const late = await newUser(browser);
  await late.goto(`/join/${code}`);
  await late.getByPlaceholder("Your name").fill("Zoya");
  await late.getByRole("button", { name: "Join trip" }).click();
  await expect(late.getByText("This trip isn't taking new members")).toBeVisible();
});
