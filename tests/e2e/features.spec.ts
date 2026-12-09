import { expect, test } from "@playwright/test";
import { addExpense, createTrip, joinTrip, maybeShot, newUser } from "./helpers";

/**
 * Round-2 features with two real users (separate anonymous identities):
 * payment confirmation with notes on both sides.
 */
test("payment: payer says I paid → receiver confirms → balances change only then", async ({
  browser,
}) => {
  const aman = await newUser(browser);
  const riya = await newUser(browser);
  const { url, code } = await createTrip(aman, "Aman");
  await joinTrip(riya, code, "Riya");

  await aman.goto(url);
  await addExpense(aman, { amount: "1000", title: "Beach shack lunch" });

  // Riya pays Aman with a note: it is pending and does NOT change balances yet.
  await riya.goto(`${url}?tab=balances`);
  await riya.getByRole("button", { name: "Pay Aman" }).click();
  const dlg = riya.getByRole("dialog");
  await dlg.getByLabel(/Note \(what it's for\)/).fill("My half of lunch");
  await dlg.getByRole("button", { name: "I paid ₹500" }).click();
  await expect(dlg).toBeHidden();
  await expect(riya.getByText(/Riya says they paid ₹500/)).toBeVisible();
  await expect(riya.getByRole("button", { name: /^Explain balance: Riya\b/ })).toContainText(
    "−₹500",
  );

  // Aman gets it in his inbox (badge), with Riya's note, adds his own and confirms there.
  await aman.goto(`${url}?tab=balances`);
  await expect(aman.getByText("“My half of lunch”").first()).toBeVisible();
  await aman.getByRole("button", { name: /^Inbox, \d+ new/ }).click();
  const inbox = aman.getByRole("dialog");
  await expect(inbox).toContainText("Riya says they paid you ₹500. Did you get it?");
  await inbox.getByLabel("Your note about this payment").fill("Got it, thanks");
  await inbox.getByRole("button", { name: "Received" }).click();
  await expect(inbox).toContainText("You received ₹500 from Riya");
  await aman.keyboard.press("Escape");

  // Riya's inbox says it was confirmed, with Aman's note.
  await riya.getByRole("button", { name: /^Inbox/ }).click();
  await expect(riya.getByRole("dialog")).toContainText("Aman confirmed your ₹500");
  await expect(riya.getByRole("dialog")).toContainText("“Got it, thanks”");
  await riya.keyboard.press("Escape");

  // Now both see everyone settled and both notes on the payment.
  await expect(riya.getByRole("button", { name: /^Explain balance: Riya\b/ })).toContainText(
    "settled",
  );
  await expect(riya.getByRole("main").getByText("“Got it, thanks”")).toBeVisible();
  await expect(aman.getByText("Everyone is settled up.")).toBeVisible();
});

// A tiny valid PNG (1×1) for the photo upload.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("chat: group sections, replies, custom section, photo, and private messages only the two can read", async ({
  browser,
}) => {
  const aman = await newUser(browser);
  const riya = await newUser(browser);
  const karan = await newUser(browser);
  const { url, code } = await createTrip(aman, "Aman", "Chat Trip");
  await joinTrip(riya, code, "Riya");
  await joinTrip(karan, code, "Karan");

  // Aman posts in #general; Riya and Karan see it live.
  await aman.goto(`${url}?tab=chat&c=general`);
  await aman.getByLabel("Message", { exact: true }).fill("Bus leaves at 6:10, platform 4");
  await aman.getByRole("button", { name: "Send", exact: true }).click();
  await riya.goto(`${url}?tab=chat&c=general`);
  await expect(riya.getByText("Bus leaves at 6:10, platform 4")).toBeVisible();
  await karan.goto(`${url}?tab=chat&c=general`);
  await expect(karan.getByText("Bus leaves at 6:10, platform 4")).toBeVisible();

  // Riya replies to it; the reply quotes the original and Aman sees it in his inbox.
  await riya.getByRole("button", { name: "Actions for Aman's message" }).click();
  await riya.getByRole("menuitem", { name: "Reply", exact: true }).click();
  await riya.getByLabel("Message", { exact: true }).fill("I'll bring snacks");
  await riya.keyboard.press("Enter");
  await expect(aman.getByRole("main").getByText("I'll bring snacks")).toBeVisible();
  await aman.getByRole("button", { name: /^Inbox/ }).click();
  await expect(aman.getByRole("dialog")).toContainText("Riya replied to you in #general");
  await aman.keyboard.press("Escape");

  // A custom section with a photo.
  await aman.getByRole("button", { name: "Add a section" }).click();
  await aman.getByLabel("Section name").fill("Food spots");
  await aman.getByRole("button", { name: "Create section" }).click();
  await expect(aman.getByRole("heading", { name: "#food-spots" })).toBeVisible();
  await aman
    .locator('input[type="file"]')
    .setInputFiles({ name: "thali.png", mimeType: "image/png", buffer: PNG });
  await aman.getByLabel("Message", { exact: true }).fill("Best thali in town");
  await aman.getByRole("button", { name: "Send", exact: true }).click();
  await riya.getByRole("button", { name: /#food-spots/ }).click();
  await expect(riya.getByText("Best thali in town")).toBeVisible();
  await expect(riya.getByRole("button", { name: "Open photo" })).toBeVisible();

  // Riya taps Aman's name in the group to message him privately.
  await riya.getByRole("button", { name: /#general/ }).click();
  await riya.getByRole("button", { name: "Message Aman privately" }).first().click();
  await expect(riya.getByText("only you and Aman can see this")).toBeVisible();
  await riya.getByLabel("Message", { exact: true }).fill("Secret: surprise cake for Karan");
  await riya.keyboard.press("Enter");

  // Aman gets it (inbox + private chat); Karan can't see it anywhere.
  await aman.getByRole("button", { name: /^Inbox/ }).click();
  await expect(aman.getByRole("dialog")).toContainText("Riya sent you a private message");
  await aman.keyboard.press("Escape");
  await aman.goto(`${url}?tab=chat&c=${encodeURIComponent(`dm:${await memberIdOf(riya)}`)}`);
  await expect(aman.getByText("Secret: surprise cake for Karan")).toBeVisible();
  await karan.reload();
  for (const c of ["general", "payments", "travel"]) {
    await karan.goto(`${url}?tab=chat&c=${c}`);
    await expect(karan.getByText("Secret: surprise cake for Karan")).toHaveCount(0);
  }
});

/** Member id = the anonymous uid for people who joined with the app. */
async function memberIdOf(page: import("@playwright/test").Page): Promise<string> {
  return page.evaluate(async () => {
    const dbs = await indexedDB.databases();
    const name =
      dbs.find((d) => d.name?.includes("firebaseLocalStorageDb"))?.name ?? "firebaseLocalStorageDb";
    return new Promise<string>((resolve) => {
      const req = indexedDB.open(name);
      req.onsuccess = () => {
        const tx = req.result.transaction("firebaseLocalStorage", "readonly");
        const all = tx.objectStore("firebaseLocalStorage").getAll();
        all.onsuccess = () =>
          resolve(
            (all.result as { value: { uid?: string } }[]).find((r) => r.value?.uid)?.value.uid ??
              "",
          );
      };
    });
  });
}

test("chat bill: post receipt → people claim what they had → exact-split expense → pay back with ✓; polls; expense comments", async ({
  browser,
}) => {
  const aman = await newUser(browser);
  const riya = await newUser(browser);
  const karan = await newUser(browser);
  const { url, code } = await createTrip(aman, "Aman", "Bill Trip");
  await joinTrip(riya, code, "Riya");
  await joinTrip(karan, code, "Karan");

  // Aman posts a bill in #payments.
  await aman.goto(`${url}?tab=chat&c=payments`);
  await aman.getByRole("button", { name: "Post a poll or a bill" }).click();
  await aman.getByRole("menuitem", { name: /Bill/ }).click();
  const bd = aman.getByRole("dialog");
  await bd.locator("#billtitle").fill("Thali dinner");
  await bd.locator("#billamt").fill("1500");
  await bd.getByRole("button", { name: "Post bill" }).click();
  await expect(bd).toBeHidden();

  // Riya and Karan tap "I had this" with their amounts.
  for (const [p, amt, items] of [
    [riya, "600", "Paneer thali"],
    [karan, "400", "Veg thali"],
  ] as const) {
    await p.goto(`${url}?tab=chat&c=payments`);
    await p.getByRole("button", { name: "I had this" }).click();
    await p.locator("#claimamt").fill(amt);
    await p.locator("#claimitems").fill(items);
    await p.getByRole("button", { name: `I had ₹${amt}` }).click();
  }
  await expect(aman.getByText("₹1,000 of ₹1,500 claimed")).toBeVisible();
  await expect(aman.getByText("Paneer thali")).toBeVisible();

  // Aman adds it as an expense; he keeps the unclaimed ₹500.
  await aman.getByRole("button", { name: "Add as expense" }).click();
  const ad = aman.getByRole("dialog");
  await expect(ad.getByRole("listitem").filter({ hasText: "Aman" })).toContainText("₹500");
  await ad.getByRole("button", { name: "Add expense" }).click();
  await expect(ad).toBeHidden();
  await aman.goto(`${url}?tab=balances`);
  await expect(aman.getByRole("button", { name: /^Explain balance: Riya\b/ })).toContainText(
    "−₹600",
  );
  await expect(aman.getByRole("button", { name: /^Explain balance: Karan\b/ })).toContainText(
    "−₹400",
  );

  // Riya pays her part from the bill; Aman confirms; her row gets the ✓.
  await expect(riya.getByLabel("Not paid back yet").first()).toBeVisible();
  await riya.getByRole("button", { name: "Pay", exact: true }).click();
  await riya.getByRole("dialog").getByRole("button", { name: "I paid ₹600" }).click();
  await expect(riya.getByLabel("Paid, waiting for confirmation")).toBeVisible();
  await aman.getByRole("button", { name: /^Inbox/ }).click();
  await aman.getByRole("dialog").getByRole("button", { name: "Received" }).click();
  await aman.keyboard.press("Escape");
  await expect(riya.getByLabel("Paid back", { exact: true })).toBeVisible();
  await riya.goto(`${url}?tab=chat&c=payments`);
  await maybeShot(riya, "bill-desktop");
  await riya.setViewportSize({ width: 390, height: 844 });
  await maybeShot(riya, "bill-mobile");
  await riya.setViewportSize({ width: 1280, height: 860 });
  await expect(aman.getByRole("button", { name: /^Explain balance: Riya\b/ })).toContainText(
    "settled",
  );

  // Poll in #travel: Riya votes, Aman sees it.
  await karan.goto(`${url}?tab=chat&c=travel`);
  await karan.getByRole("button", { name: "Post a poll or a bill" }).click();
  await karan.getByRole("menuitem", { name: "Poll" }).click();
  await karan.locator("#pollq").fill("Beach or fort tomorrow?");
  await karan.getByLabel("Option 1").fill("Beach");
  await karan.getByLabel("Option 2").fill("Fort");
  await karan.getByRole("button", { name: "Post poll" }).click();
  await riya.goto(`${url}?tab=chat&c=travel`);
  await riya.getByRole("button", { name: /^Beach\b/ }).click();
  await aman.goto(`${url}?tab=chat&c=travel`);
  await expect(aman.getByRole("button", { name: /^Beach\b.*\b1 vote\b/ })).toBeVisible();
  await maybeShot(aman, "poll-desktop");

  // Comment on the expense; others see it with a count on the list.
  await karan.goto(`${url}?tab=expenses`);
  await karan.getByRole("button", { name: /Thali dinner/ }).click();
  await karan.getByLabel("Add a comment").fill("Was the lassi included?");
  await karan.getByRole("button", { name: "Post", exact: true }).click();
  await riya.goto(`${url}?tab=expenses`);
  await expect(riya.getByLabel("1 comment")).toBeVisible();
});

test("shared checklist, calendar export and a read-only report link for people without the app", async ({
  browser,
}) => {
  const aman = await newUser(browser);
  const riya = await newUser(browser);
  const { url, code } = await createTrip(aman, "Aman", "List Trip");
  await joinTrip(riya, code, "Riya");

  // Checklist: Aman adds a packing item for Riya; she ticks it; Aman sees it done.
  await aman.goto(url);
  await aman.getByLabel("Add to packing").fill("Power bank");
  await aman.getByLabel("Assign to").selectOption({ label: "Riya" });
  await aman.getByRole("button", { name: "Add item" }).click();
  await riya.goto(url);
  await riya.getByLabel("Tick Power bank").click();
  await expect(riya.getByLabel("Untick Power bank")).toBeChecked();
  await expect(aman.getByLabel("Untick Power bank")).toBeChecked();
  await expect(aman.getByText("1 of 1 done")).toBeVisible();
  await maybeShot(aman, "checklist");

  // Calendar export downloads a valid .ics with the trip in it.
  await aman.goto(`${url}?tab=route`);
  const [download] = await Promise.all([
    aman.waitForEvent("download"),
    aman.getByRole("button", { name: "Add to calendar" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("List-Trip.ics");
  const ics = (await (await download.createReadStream()).toArray()).join("");
  expect(ics).toContain("BEGIN:VCALENDAR");
  expect(ics).toContain("SUMMARY:🧳 List Trip");

  // Read-only link: anyone can open it without joining; removing it kills it.
  await addExpense(aman, { amount: "900", title: "Ferry tickets" });
  await aman.goto(`${url}?tab=report`);
  await aman.getByRole("button", { name: "Read-only link" }).click();
  const link = await aman.getByRole("button", { name: "Open link" }).getAttribute("href");
  expect(link).toMatch(/\/r\/[\w-]{16}$/);
  const stranger = await newUser(browser);
  await stranger.goto(link!);
  await expect(stranger.getByText("Read-only summary shared by Aman")).toBeVisible();
  await expect(stranger.getByText("₹900").first()).toBeVisible();
  await expect(stranger.getByText(/Riya/).first()).toBeVisible();
  await maybeShot(stranger, "public-report");
  await aman.getByRole("button", { name: "Remove link" }).click();
  await stranger.reload();
  await expect(stranger.getByText("This link doesn't work any more")).toBeVisible();
});

test("insights: exact numbers from this device's trips; AI only on click, mocked here (no tokens used)", async ({
  browser,
}) => {
  const aman = await newUser(browser);
  const riya = await newUser(browser);
  const { url, code } = await createTrip(aman, "Aman", "Insight Trip");
  await joinTrip(riya, code, "Riya");
  await aman.goto(url);
  await addExpense(aman, { amount: "3000", title: "Beach hut" });

  let calls = 0;
  await aman.route("**/api/ai/insights", async (route) => {
    calls++;
    const body = route.request().postDataJSON();
    expect(JSON.stringify(body)).not.toContain("Riya"); // no other people's names leave the device
    await route.fulfill({
      json: {
        source: "mock",
        data: {
          summary: "You mostly spend on food.",
          spending: ["Share platters"],
          lastTrip: "A short beach trip.",
          nextTrips: [{ place: "Gokarna", why: "Quiet beaches" }],
        },
      },
    });
  });

  await aman.goto("/insights");
  await expect(aman.getByText("Your total share")).toBeVisible();
  await expect(aman.getByText("₹1,500").first()).toBeVisible(); // his half of ₹3,000
  expect(calls).toBe(0); // nothing is sent until he asks
  await aman.getByRole("button", { name: "Show insights" }).click();
  await expect(aman.getByText("Gokarna")).toBeVisible();
  await aman.getByRole("button", { name: "Show insights" }).click();
  await expect(aman.getByText(/no new AI request/)).toBeVisible();
  expect(calls).toBe(1);
  await maybeShot(aman, "insights");
});
