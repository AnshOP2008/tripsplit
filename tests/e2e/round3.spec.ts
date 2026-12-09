import { expect, test } from "@playwright/test";
import { at } from "../support/at";
import { addExpense, createTrip, joinTrip, maybeShot, newUser } from "./helpers";

/** Round 3: reminders, the demo + guided tour, suggested times and the AI trip chat (AI mocked). */

test("reminder: receiver taps Remind → payer gets a toast and an inbox item that clears once they pay", async ({
  browser,
}) => {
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

test("demo: seeded data, guided tour with skip / jump / end, restart from Guide", async ({
  browser,
}) => {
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
  await page
    .getByRole("navigation", { name: "Trip sections" })
    .first()
    .getByRole("button", { name: /Expenses/ })
    .click();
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
  await expect(page.getByRole("dialog")).toContainText(
    "Neha says they paid you ₹300. Did you get it?",
  );
});

test("route: suggested times fill every stop; Google Maps links; AI trip chat sends context and history", async ({
  browser,
}) => {
  const page = await newUser(browser);
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo trip" }).click();
  await page.waitForURL(/\/trip\//);
  await page.getByTestId("tour-card").getByRole("button", { name: "Skip the tour" }).click();
  const url = page.url().split("?")[0];

  await page.goto(`${url}?tab=route`);
  await expect(page.getByRole("button", { name: /Whole route in Google Maps/ })).toHaveAttribute(
    "href",
    /google\.com\/maps\/dir\/\?api=1.*waypoints=/,
  );
  await expect(
    page.getByRole("button", { name: "Directions from Delhi to Jaipur in Google Maps" }),
  ).toHaveAttribute("href", /travelmode=transit/);
  await page.getByRole("button", { name: "Suggest times" }).click();
  const dlg = page.getByRole("dialog");
  await expect(
    dlg.getByRole("list", { name: "Suggested schedule" }).getByRole("listitem"),
  ).toHaveCount(5);
  await dlg.getByLabel(/Leave Delhi/).fill("2026-12-02T07:00");
  await dlg.getByRole("button", { name: /Apply to \d stops?/ }).click();
  await expect(page.getByText(/Updated times for \d stops?/)).toBeVisible();
  await expect(page.getByRole("main").getByText(/→ Wed, 7:00 am/)).toBeVisible();

  // AI chat section (AI mocked: we check what is sent and how replies render).
  const sent: { context: string; messages: { role: string; content: string }[] }[] = [];
  await page.route("**/api/ai/chat", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({
      json: {
        data: {
          reply: `Answer ${sent.length}: visit **Ajmer Sharif** ([map](https://www.google.com/maps/search/?api=1&query=Ajmer+Sharif))\n\n- Ana Sagar Lake`,
        },
        source: "mock",
      },
    });
  });
  // A suggested prompt on the Analytics tab opens the AI chat with it typed in, nothing sent yet.
  await page.goto(`${url}?tab=report`);
  await page.getByRole("button", { name: "Who should pay whom, and why?" }).click();
  await page.waitForURL(/tab=ai$/);
  const chat = page.getByTestId("ai-chat");
  await expect(chat.getByLabel("Ask the AI")).toHaveValue("Who should pay whom, and why?");
  expect(sent).toHaveLength(0);
  await chat.getByLabel("Ask the AI").press("Enter");
  await expect(chat).toContainText("Answer 1");
  // Markdown: bold text, a list and a clickable link that opens in a new tab.
  await expect(chat.locator("strong", { hasText: "Ajmer Sharif" })).toBeVisible();
  await expect(chat.getByRole("link", { name: "map" })).toHaveAttribute("target", "_blank");
  await expect(chat.getByRole("listitem").filter({ hasText: "Ana Sagar Lake" })).toBeVisible();
  await chat.getByLabel("Ask the AI").fill("And what about Neha?");
  await chat.getByRole("button", { name: "Send question" }).click();
  await expect(chat).toContainText("Answer 2");
  expect(at(sent, 0).context).toContain("To settle up: Karan pays Aman (me) ₹2,900");
  expect(at(sent, 0).context).not.toMatch(/\+91|@upi/);
  expect(at(sent, 1).messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);

  // New chat: suggestions come back; sending one hides them. The first chat stays in the history.
  await chat.getByRole("button", { name: "New chat" }).first().click();
  await expect(chat.getByRole("list", { name: "Suggested questions" })).toBeVisible();
  await chat.getByRole("button", { name: "Make a packing list for this trip" }).click();
  await expect(chat).toContainText("Answer 3");
  await expect(chat.getByRole("list", { name: "Suggested questions" })).toHaveCount(0);
  expect(at(sent, 2).messages).toHaveLength(1); // a new chat sends no old messages
  await page.reload();
  const history = page.getByRole("list", { name: "Chat history" });
  await expect(history.getByRole("listitem")).toHaveCount(2);
  await history.getByRole("button", { name: /^Who should pay whom/ }).click();
  await expect(page.getByTestId("ai-chat")).toContainText("Answer 2");
});

test("examples: home lists 4 example trips; a copy is reused, not duplicated; Overview prompts open the AI", async ({
  browser,
}) => {
  const page = await newUser(browser);
  await page.goto("/");
  await expect(
    page
      .getByRole("region", { name: "Example trips" })
      .getByRole("listitem")
      .filter({ has: page.getByRole("button") }),
  ).toHaveCount(4);
  await page.getByRole("button", { name: /: Goa Beach Week$/ }).click();
  await page.waitForURL(/\/trip\//);
  const goa = at(page.url().split("?"), 0);
  await expect(page.getByTestId("tour-card")).toHaveCount(0); // the tour only starts on the Rajasthan sample
  await expect(page.getByRole("main")).toContainText("Goa");
  await page.goto(`${goa}?tab=chat`);
  await expect(
    page
      .getByRole("main")
      .getByText(/Goa week is ON/)
      .first(),
  ).toBeVisible();
  await page.goto(`${goa}?tab=people`);
  await expect(page.getByRole("main")).toContainText("Kabir");
  await expect(page.getByRole("main")).not.toContainText("not on app");

  // Back home, the card opens the same copy.
  await page.goto("/");
  await page.getByRole("button", { name: /: Goa Beach Week$/ }).click();
  await page.waitForURL(/\/trip\//);
  expect(page.url().split("?")[0]).toBe(goa);

  // Overview: AI help is a list of prompts; one opens the AI chat with the question typed in.
  await page.getByRole("button", { name: "Give me ideas for each stop on our route" }).click();
  await page.waitForURL(/tab=ai$/);
  await expect(page.getByLabel("Ask the AI")).toHaveValue(
    "Give me ideas for each stop on our route",
  );
  // "Start over" makes a second copy, but lists and insights count each example once.
  await page.goto("/");
  await page.getByRole("button", { name: "Start over" }).click();
  await page.waitForURL((u) => u.pathname.startsWith("/trip/") && !u.href.startsWith(goa));
  await expect(page.getByRole("main")).toContainText("Goa");
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Goa Beach Week \(demo\)/ })).toHaveCount(1);

  // "My travels" is a section of the trip now, with the same insights as before.
  await page.goto(goa);
  await page
    .getByRole("navigation", { name: "Trip sections" })
    .first()
    .getByRole("button", { name: "My travels" })
    .click();
  await expect(page.getByText("Your total share")).toBeVisible();
  await expect(page.getByRole("link", { name: /Goa Beach Week/ })).toHaveCount(1);
});

test("phone: the AI chat fills the screen; menu (top left), history, new chat and the info button work", async ({
  browser,
}) => {
  const page = await newUser(browser, true);
  await page.goto("/");
  await page.getByRole("button", { name: /: Europe by Rail$/ }).click();
  await page.waitForURL(/\/trip\//);
  // Header: menu (top left) instead of a settings button, a theme switch, and only the trip's name.
  await expect(page.getByRole("button", { name: "More sections" })).toHaveCount(0);
  await expect(page.getByRole("banner").or(page.locator("header")).first()).not.toContainText(
    "demo",
  );
  await page.getByRole("button", { name: "Open menu" }).click();
  const menu = page.getByRole("navigation", { name: "Trip menu" });
  await expect(menu.getByRole("button", { name: "People & settings" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Guided tour" })).toBeVisible();
  await page.keyboard.press("Escape");
  // Bottom bar: Trip, Route, Chat | + | Expenses, Balances, AI.
  const bar = page.locator("nav.fixed[aria-label='Trip sections']");
  await expect(bar.getByRole("button")).toHaveCount(7);
  await bar.getByRole("button", { name: "AI" }).click();
  await page.waitForURL(/tab=ai/);
  const chat = page.getByTestId("ai-chat");
  const box = await chat.boundingBox();
  expect(box && Math.round(box.width)).toBe(390);
  expect(box && Math.round(box.height)).toBe(844);
  await expect(chat.getByRole("button", { name: "New chat" })).toBeVisible();
  await expect(chat.getByRole("button", { name: "Chat history" })).toBeVisible();
  // The privacy note lives behind the info button.
  await expect(chat.getByText(/No phone numbers, UPI IDs/)).toHaveCount(0);
  await chat.getByRole("button", { name: "What the AI sees" }).click();
  await expect(page.getByText(/No phone numbers, UPI IDs or group chat/)).toBeVisible();
  await page.keyboard.press("Escape");
  // History opens the chat list; the menu reaches every section.
  await chat.getByRole("button", { name: "Chat history" }).click();
  await expect(chat.getByRole("list", { name: "Chat history" })).toBeVisible();
  await chat.getByRole("button", { name: "Back to the chat" }).click();
  await chat.getByRole("button", { name: "Trip menu" }).click();
  await page
    .getByRole("navigation", { name: "Trip menu" })
    .getByRole("button", { name: "Balances" })
    .click();
  await page.waitForURL(/tab=balances/);
  await expect(page.getByTestId("ai-chat")).toHaveCount(0);
  // The group chat fills the screen too, with the same menu.
  await bar.getByRole("button", { name: /^Chat/ }).click();
  const group = page.getByTestId("group-chat");
  const g = await group.boundingBox();
  expect(g && Math.round(g.height)).toBe(844);
  await group.getByRole("button", { name: "Trip menu" }).click();
  await expect(page.getByRole("navigation", { name: "Trip menu" })).toBeVisible();
});

test("route: a detour triggers the shortest-order hint; one tap puts the stops back in the shortest order", async ({
  browser,
}) => {
  const page = await newUser(browser);
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo trip" }).click();
  await page.waitForURL(/\/trip\//);
  await page.getByTestId("tour-card").getByRole("button", { name: "Skip the tour" }).click();
  await page.goto(`${page.url().split("?")[0]}?tab=route`);
  const stops = page.locator('[data-tour="route-stops"]').getByRole("button", { name: /^Edit / });
  for (const [i, n] of ["Delhi", "Jaipur", "Ajmer", "Pushkar", "Udaipur"].entries()) {
    await expect(stops.nth(i)).toHaveAccessibleName(`Edit ${n}`);
  }
  // The sample route is already sensible, so no hint.
  await expect(page.getByTestId("route-order-hint")).toHaveCount(0);

  // Push Jaipur past Pushkar: a ~224 km detour.
  await page.getByRole("button", { name: "Move Jaipur down" }).click();
  await expect(stops.nth(2)).toHaveAccessibleName("Edit Jaipur");
  await page.getByRole("button", { name: "Move Jaipur down" }).click();
  await expect(stops.nth(3)).toHaveAccessibleName("Edit Jaipur");

  const hint = page.getByTestId("route-order-hint");
  await expect(hint).toContainText("Delhi → Jaipur → Ajmer → Pushkar → Udaipur saves about");
  await hint.getByRole("button", { name: "Use this order" }).click();
  await expect(page.getByText(/Route reordered\. About .* shorter\./)).toBeVisible();
  await expect(stops.nth(1)).toHaveAccessibleName("Edit Jaipur");
  await expect(stops.nth(3)).toHaveAccessibleName("Edit Pushkar");
  await expect(hint).toHaveCount(0);
  await page.close();
});

test("demo → home → demo again, three times: the trip and its map reopen without an error", async ({
  browser,
}) => {
  const page = await newUser(browser);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  for (let visit = 0; visit < 3; visit++) {
    await page.getByRole("button", { name: "Try the demo trip" }).click();
    await page.waitForURL(/\/trip\//);
    await expect(page.locator(".leaflet-container")).toHaveCount(1);
    await expect(page.getByText("Something went wrong on this screen")).toHaveCount(0);
    await page.getByRole("link", { name: "TripSplit home" }).first().click();
    await page.waitForURL((url) => url.pathname === "/");
  }
  expect(errors).toEqual([]);
  await page.close();
});
