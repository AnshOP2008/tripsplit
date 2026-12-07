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

  // Aman sees it live with Riya's note, adds his own and confirms.
  await aman.goto(`${url}?tab=balances`);
  await expect(aman.getByText("“My half of lunch”").first()).toBeVisible();
  await aman.getByLabel("Your note about this payment").first().fill("Got it, thanks");
  await aman.getByRole("button", { name: "Received" }).first().click();

  // Now both see everyone settled and both notes on the payment.
  await expect(riya.getByRole("button", { name: "Explain Riya's balance" })).toContainText("settled");
  await expect(riya.getByText("“Got it, thanks”")).toBeVisible();
  await expect(aman.getByText("Everyone is settled up.")).toBeVisible();
});
