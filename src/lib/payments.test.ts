import { describe, expect, it } from "vitest";
import { computeBalances } from "@/lib/money";
import { confirmsImmediately, countsTowardBalance, normalisePhone, pendingBetween, upiLink } from "./payments";

const members = ["A", "B"].map((id) => ({ id, name: id, periods: [{ joinedAt: 0, leftAt: null }] }));
const dinner = { id: "e1", title: "Dinner", amount: 1000, currency: "INR", fxRate: 1, paidBy: "A", spentAt: 10, splitType: "equal" as const, participants: [{ memberId: "A" }, { memberId: "B" }] };

describe("payment confirmation", () => {
  it("a pending or declined payment does not change balances; a confirmed one does", () => {
    const pay = (status?: "pending" | "confirmed" | "declined") => ({ id: "s", from: "B", to: "A", amount: 500, paidAt: 20, status });
    const net = (status?: "pending" | "confirmed" | "declined") =>
      computeBalances(members, [dinner], [pay(status)].filter(countsTowardBalance)).get("B")!.net;
    expect(net("pending")).toBe(-500);
    expect(net("declined")).toBe(-500);
    expect(net("confirmed")).toBe(0);
    // Payments recorded before confirmation existed have no status and still count.
    expect(net(undefined)).toBe(0);
  });

  it("only the receiver, an admin recording for others, or an app-less receiver confirm at once", () => {
    const base = { from: "B", to: "A", isAdmin: false, receiverHasAccount: true };
    expect(confirmsImmediately({ ...base, actorMemberId: "B" })).toBe(false); // payer says "I paid"
    expect(confirmsImmediately({ ...base, actorMemberId: "A" })).toBe(true); // receiver records it
    expect(confirmsImmediately({ ...base, actorMemberId: "C", isAdmin: true })).toBe(true);
    expect(confirmsImmediately({ ...base, actorMemberId: "B", isAdmin: true })).toBe(false); // an admin paying still needs the receiver
    expect(confirmsImmediately({ ...base, actorMemberId: "B", receiverHasAccount: false })).toBe(true);
  });

  it("finds the newest pending payment for a pair", () => {
    const list = [
      { from: "B", to: "A", status: "pending" as const, paidAt: 1 },
      { from: "B", to: "A", status: "pending" as const, paidAt: 5 },
      { from: "B", to: "A", status: "confirmed" as const, paidAt: 9 },
      { from: "A", to: "B", status: "pending" as const, paidAt: 9 },
    ];
    expect(pendingBetween(list, "B", "A")?.paidAt).toBe(5);
    expect(pendingBetween(list, "C", "A")).toBeUndefined();
  });
});

describe("payment links", () => {
  it("builds a UPI link with or without an amount", () => {
    expect(upiLink({ upiId: "riya@okaxis", name: "Riya S", amountMinor: 170000 })).toBe("upi://pay?pa=riya%40okaxis&pn=Riya%20S&am=1700.00&cu=INR");
    expect(upiLink({ upiId: "riya@okaxis", name: "Riya" })).not.toContain("am=");
  });

  it("normalises phone numbers", () => {
    expect(normalisePhone("98765 43210")).toBe("+919876543210");
    expect(normalisePhone("+44 20 7946 0958")).toBe("+442079460958");
    expect(normalisePhone("919876543210")).toBe("+919876543210");
    expect(normalisePhone("call me")).toBeNull();
    expect(normalisePhone("")).toBeNull();
  });
});
