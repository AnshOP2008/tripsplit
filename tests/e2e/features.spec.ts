import { expect, test } from "@playwright/test";
import { addExpense, createTrip, joinTrip, newUser } from "./helpers";

/**
 * Round-2 features with two real users (separate anonymous identities):
 * payment confirmation with notes on both sides.
 */
test("payment: payer says I paid → receiver confirms → balances change only then", async ({ browser }) => {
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
  await expect(riya.getByRole("button", { name: "Explain Riya's balance" })).toContainText("−₹500");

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
  await expect(riya.getByRole("button", { name: "Explain Riya's balance" })).toContainText("settled");
  await expect(riya.getByRole("main").getByText("“Got it, thanks”")).toBeVisible();
  await expect(aman.getByText("Everyone is settled up.")).toBeVisible();
});

// A tiny valid PNG (1×1) for the photo upload.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("chat: group sections, replies, custom section, photo, and private messages only the two can read", async ({ browser }) => {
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
  await expect(aman.getByText("I'll bring snacks")).toBeVisible();
  await aman.getByRole("button", { name: /^Inbox/ }).click();
  await expect(aman.getByRole("dialog")).toContainText("Riya replied to you in #general");
  await aman.keyboard.press("Escape");

  // A custom section with a photo.
  await aman.getByRole("button", { name: "Add a section" }).click();
  await aman.getByLabel("Section name").fill("Food spots");
  await aman.getByRole("button", { name: "Create section" }).click();
  await expect(aman.getByRole("heading", { name: "#food-spots" })).toBeVisible();
  await aman.locator('input[type="file"]').setInputFiles({ name: "thali.png", mimeType: "image/png", buffer: PNG });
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
    const name = dbs.find((d) => d.name?.includes("firebaseLocalStorageDb"))?.name ?? "firebaseLocalStorageDb";
    return new Promise<string>((resolve) => {
      const req = indexedDB.open(name);
      req.onsuccess = () => {
        const tx = req.result.transaction("firebaseLocalStorage", "readonly");
        const all = tx.objectStore("firebaseLocalStorage").getAll();
        all.onsuccess = () => resolve((all.result as { value: { uid?: string } }[]).find((r) => r.value?.uid)?.value.uid ?? "");
      };
    });
  });
}
