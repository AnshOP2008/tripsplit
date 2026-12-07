import { expect, test } from "@playwright/test";
import { addExpense, createTrip, joinTrip, maybeShot, newUser } from "./helpers";

/** Round 3: reminders, the demo + guided tour, suggested times and the AI trip chat (AI mocked). */

test("reminder: receiver taps Remind → payer gets a toast and an inbox item that clears once they pay", async ({ browser }) => {
  const aman = await newUser(browser);
  const riya = await newUser(browser);
  const { url, code } = await createTrip(aman, "Aman", "Reminder Trip");
  await joinTrip(riya, code, "Riya");
  await aman.goto(url);
  await addExpense(aman, { amount: "1000", title: "Cab to the fort" });

  // Riya has the trip open in the background.
  await riya.goto(`${url}?tab=overview`);
  await expect(riya.getByRole("heading", { name: "Reminder Trip" }).first()).toBeVisible();

  await aman.goto(`${url}?tab=balances`);
  await aman.getByRole("button", { name: "Remind", exact: true }).click();
  await expect(aman.getByText("Reminder sent. Riya will see it in their inbox.")).toBeVisible();
  // A second tap right away doesn't spam her.
  await aman.getByRole("button", { name: "Remind", exact: true }).click();
  await expect(aman.getByText(/You already reminded Riya/)).toBeVisible();

  // Riya sees a live toast and the reminder in her inbox.
  await expect(riya.getByText("Aman reminded you to pay ₹500").first()).toBeVisible();
  await riya.getByRole("button", { name: /^Inbox, \d+ new/ }).click();
  await expect(riya.getByRole("dialog")).toContainText("Aman reminded you to pay ₹500");
  await maybeShot(riya, "reminder-inbox");
  await riya.keyboard.press("Escape");

  // Once she says she paid, the reminder leaves her inbox.
  await riya.goto(`${url}?tab=balances`);
  await riya.getByRole("button", { name: "Pay Aman" }).click();
  await riya.getByRole("dialog").getByRole("button", { name: "I paid ₹500" }).click();
  await expect(riya.getByRole("dialog")).toBeHidden();
  await riya.getByRole("button", { name: /^Inbox/ }).click();
  await expect(riya.getByRole("dialog")).toContainText("You sent ₹500 to Aman");
  await expect(riya.getByRole("dialog")).not.toContainText("reminded you");
});

test("demo: seeded data, guided tour with skip / jump / end, restart from Guide", async ({ browser }) => {
  const page = await newUser(browser);
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo trip" }).click();
  await page.waitForURL(/\/trip\//);
  const card = page.getByTestId("tour-card");
  await expect(card).toContainText("Welcome to the demo trip");
  await card.getByRole("button", { name: "Start the tour" }).click();
  await expect(card).toContainText("Your trip at a glance");
  await card.getByRole("button", { name: "Next" }).click();
  await expect(card).toContainText("Add an expense");
  await card.getByRole("button", { name: "Back" }).click();
  await expect(card).toContainText("Your trip at a glance");
  // Skip the rest of Overview → Route opens.
  await card.getByRole("button", { name: "Skip section" }).click();
  await expect(card).toContainText("Route and map");
  await expect(page).toHaveURL(/tab=route/);
  // The page stays usable while a part is highlighted: toggle dark mode and open another tab.
  await expect(page.getByTestId("tour-highlight")).toBeVisible();
  const dark = () => page.evaluate(() => document.documentElement.classList.contains("dark"));
  const before = await dark();
  await page.getByRole("button", { name: "Toggle dark mode" }).first().click();
  expect(await dark()).toBe(!before);
  await page.getByRole("navigation", { name: "Trip sections" }).first().getByRole("button", { name: /Expenses/ }).click();
  await expect(page).toHaveURL(/tab=expenses/);
  await expect(card).toContainText("Route and map"); // the tour stays where it was and doesn't pull you back
  await page.waitForTimeout(600);
  await expect(page).toHaveURL(/tab=expenses/);

  // The box can be dragged out of the way and stays there for the next step.
  const grip = card.getByRole("button", { name: /Move this box/ });
  const g = (await grip.boundingBox())!;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2 - 150, g.y + g.height / 2 - 120, { steps: 5 });
  await page.mouse.up();
  const moved = (await card.boundingBox())!;
  const g2 = (await grip.boundingBox())!;
  expect(Math.round(g2.x - g.x)).toBe(-150);
  await card.getByRole("button", { name: "Next" }).click();
  await expect(card).toContainText("Plan the stops");
  expect(Math.round((await card.boundingBox())!.y)).toBe(Math.round(moved.y));

  // Jump straight to Chat.
  await card.getByLabel("Jump to section").selectOption("Chat");
  await expect(card).toContainText("Group chat");
  await expect(page).toHaveURL(/tab=chat/);
  await maybeShot(page, "tour-chat");
  // Seeded chat is there behind the tour.
  await expect(page.getByText("Lassi & snacks, Pushkar")).toBeVisible();
  await card.getByRole("button", { name: "End tour" }).click();
  await expect(card).toBeHidden();

  // It doesn't come back by itself after a reload…
  await page.reload();
  await expect(page.getByText("Lassi & snacks, Pushkar")).toBeVisible();
  await expect(card).toBeHidden();
  // …but the Guide button restarts it.
  await page.getByRole("button", { name: "Guide: take the guided tour" }).click();
  await expect(card).toContainText("Welcome to the demo trip");
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();

  // Neha's pending ₹300 waits for me in the inbox.
  await page.getByRole("button", { name: /^Inbox, \d+ new/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Neha says they paid you ₹300. Did you get it?");
});

test("route: suggested times fill every stop; Google Maps links; AI trip chat sends context and history", async ({ browser }) => {
  const page = await newUser(browser);
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo trip" }).click();
  await page.waitForURL(/\/trip\//);
  await page.getByTestId("tour-card").getByRole("button", { name: "Skip the tour" }).click();
  const url = page.url().split("?")[0];

  await page.goto(`${url}?tab=route`);
  await expect(page.getByRole("button", { name: /Whole route in Google Maps/ })).toHaveAttribute("href", /google\.com\/maps\/dir\/\?api=1.*waypoints=/);
  await expect(page.getByRole("button", { name: "Directions from Delhi to Jaipur in Google Maps" })).toHaveAttribute("href", /travelmode=transit/);
  await page.getByRole("button", { name: "Suggest times" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByRole("list", { name: "Suggested schedule" }).getByRole("listitem")).toHaveCount(5);
  await dlg.getByLabel(/Leave Delhi/).fill("2026-12-02T07:00");
  await dlg.getByRole("button", { name: /Apply to \d stops?/ }).click();
  await expect(page.getByText(/Updated times for \d stops?/)).toBeVisible();
  await expect(page.getByRole("main").getByText(/→ Wed, 7:00 am/)).toBeVisible();

  // AI chat on the Analytics tab (AI mocked: we check what is sent).
  const sent: { context: string; messages: { role: string; content: string }[] }[] = [];
  await page.route("**/api/ai/chat", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ json: { data: { reply: `Answer ${sent.length}` }, source: "mock" } });
  });
  await page.goto(`${url}?tab=report`);
  const chat = page.getByTestId("ai-chat");
  await chat.getByRole("button", { name: "Who should pay whom, and why?" }).click();
  await expect(chat).toContainText("Answer 1");
  await chat.getByLabel("Ask the AI").fill("And what about Neha?");
  await chat.getByRole("button", { name: "Send question" }).click();
  await expect(chat).toContainText("Answer 2");
  expect(sent[0].context).toContain("To settle up: Karan pays Aman (me) ₹2,900");
  expect(sent[0].context).not.toMatch(/\+91|@upi/);
  expect(sent[1].messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
  // History is kept on the device.
  await page.reload();
  await expect(page.getByTestId("ai-chat")).toContainText("Answer 2");
});
