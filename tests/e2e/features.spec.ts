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
