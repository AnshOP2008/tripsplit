import { describe, expect, it } from "vitest";
import { buildIcs, googleCalendarUrl, type IcsStop, type IcsTrip } from "@/lib/ics";
import {
  confirmsImmediately,
  countsTowardBalance,
  normalisePhone,
  paymentStatus,
  pendingBetween,
  UPI_RE,
  upiLink,
  whatsappLink,
} from "@/lib/payments";

describe("payments: status rules", () => {
  it("a payment with no status (recorded before confirmations existed) counts; declined never does", () => {
    expect(paymentStatus({})).toBe("confirmed");
    expect(countsTowardBalance({})).toBe(true);
    expect(countsTowardBalance({ status: "declined" })).toBe(false);
    expect(countsTowardBalance({ status: "pending" })).toBe(false);
  });

  it("an admin recording their own payment to someone with an account still needs the receiver to confirm", () => {
    expect(
      confirmsImmediately({
        actorMemberId: "a",
        isAdmin: true,
        from: "a",
        to: "b",
        receiverHasAccount: true,
      }),
    ).toBe(false);
  });

  it("a signed-out actor confirms only as an admin; a plain member with no id never does", () => {
    expect(
      confirmsImmediately({
        actorMemberId: null,
        isAdmin: false,
        from: "a",
        to: "b",
        receiverHasAccount: true,
      }),
    ).toBe(false);
    expect(
      confirmsImmediately({
        actorMemberId: null,
        isAdmin: true,
        from: "a",
        to: "b",
        receiverHasAccount: true,
      }),
    ).toBe(true);
  });

  it("pendingBetween ignores the reverse direction and confirmed or declined payments", () => {
    const list = [
      { from: "b", to: "a", status: "pending" as const, paidAt: 9 },
      { from: "a", to: "b", status: "confirmed" as const, paidAt: 8 },
      { from: "a", to: "b", status: "declined" as const, paidAt: 7 },
      { from: "a", to: "b", paidAt: 6 },
    ];
    expect(pendingBetween(list, "a", "b")).toBeUndefined();
    expect(pendingBetween(list, "b", "a")?.paidAt).toBe(9);
  });
});

describe("payments: UPI, phone and WhatsApp links", () => {
  it("leaves out the amount when it is zero or negative and always uses INR", () => {
    for (const amountMinor of [0, -500, undefined]) {
      const q = new URLSearchParams(
        upiLink({ upiId: "riya@okhdfc", name: "Riya", amountMinor }).split("?")[1],
      );
      expect(q.has("am")).toBe(false);
      expect(q.get("cu")).toBe("INR");
    }
  });

  it("formats paise as rupees with two decimals, encodes spaces as %20 and cuts the note at 50 characters", () => {
    const link = upiLink({
      upiId: "riya@okhdfc",
      name: "Riya & Co",
      amountMinor: 12345,
      note: "x".repeat(80),
    });
    expect(link.startsWith("upi://pay?")).toBe(true);
    expect(link).not.toContain("+");
    expect(link).toContain("pn=Riya%20%26%20Co");
    const q = new URLSearchParams(link.split("?")[1]);
    expect(q.get("am")).toBe("123.45");
    expect(q.get("tn")).toHaveLength(50);
  });

  it("accepts real-looking UPI IDs and rejects malformed ones", () => {
    for (const ok of ["riya@okhdfc", "riya.k-99@ybl", "9876543210@paytm", "AB@SBI"]) {
      expect(UPI_RE.test(ok)).toBe(true);
    }
    for (const bad of [
      "r@ok",
      "riya@",
      "@okhdfc",
      "riya@ok1",
      "riya ok@hdfc",
      "riya@@hdfc",
      "riya@h",
    ]) {
      expect(UPI_RE.test(bad)).toBe(false);
    }
  });

  it("normalises formatted numbers and rejects junk", () => {
    expect(normalisePhone(" 98765-43210 ")).toBe("+919876543210");
    expect(normalisePhone("(987) 654 3210")).toBe("+919876543210");
    expect(normalisePhone("919876543210")).toBe("+919876543210");
    expect(normalisePhone("+1 (555) 123-4567")).toBe("+15551234567");
    for (const bad of [
      "",
      "   ",
      "12345",
      "98765abc10",
      "1234567890123456",
      "++919876543210",
      "+",
    ]) {
      expect(normalisePhone(bad)).toBeNull();
    }
  });

  it("builds a WhatsApp link with digits only and an encoded message, or a picker link with no phone", () => {
    expect(whatsappLink("+91 98765 43210", "Pay ₹500 & settle\nthanks")).toBe(
      `https://wa.me/919876543210?text=${encodeURIComponent("Pay ₹500 & settle\nthanks")}`,
    );
    expect(whatsappLink(null, "hi")).toBe("https://wa.me/?text=hi");
  });
});

const trip: IcsTrip = {
  id: "t1",
  name: "Goa, Gokarna; and \\ more",
  startDate: "2028-02-26",
  endDate: "2028-02-28",
  origin: "Pune",
  destination: "Goa",
};
const H = 3_600_000;
const T0 = Date.UTC(2028, 1, 26, 4, 30);
const unfold = (ics: string) => ics.replace(/\r\n /g, "");
const events = (ics: string) => unfold(ics).split("BEGIN:VEVENT").slice(1);

describe("ics: calendar export details", () => {
  it("escapes commas, semicolons, backslashes and new lines in text values", () => {
    const ics = buildIcs(
      trip,
      [{ id: "a", name: "A", arriveAt: T0, notes: "line1\nline2, ok" }],
      [],
      T0,
    );
    expect(ics).toContain("X-WR-CALNAME:Goa\\, Gokarna\\; and \\\\ more");
    expect(unfold(ics)).toContain("DESCRIPTION:line1\\nline2\\, ok");
  });

  it("ends the all-day event the day after the trip, across a leap day and a year end", () => {
    expect(buildIcs(trip, [], [], T0)).toContain("DTEND;VALUE=DATE:20280229");
    expect(buildIcs({ ...trip, endDate: "2028-02-29" }, [], [], T0)).toContain(
      "DTEND;VALUE=DATE:20280301",
    );
    expect(buildIcs({ ...trip, endDate: "2026-12-31" }, [], [], T0)).toContain(
      "DTEND;VALUE=DATE:20270101",
    );
  });

  it("skips stays with no arrival time and gives a stay with no leave time one hour", () => {
    const stops: IcsStop[] = [
      { id: "a", name: "A" },
      { id: "b", name: "B", arriveAt: T0 },
    ];
    const ev = events(buildIcs(trip, stops, [], T0));
    expect(ev).toHaveLength(2); // trip + stay at B, no journey (A has no leave time)
    expect(ev[1]).toContain("DTSTART:20280226T043000Z");
    expect(ev[1]).toContain("DTEND:20280226T053000Z");
  });

  it("defaults a journey to car and gives it one hour when the next arrival is not after leaving", () => {
    const stops: IcsStop[] = [
      { id: "a", name: "A", departAt: T0 },
      { id: "b", name: "B", arriveAt: T0 - H },
    ];
    const leg = events(buildIcs(trip, stops, [], T0)).find((e) =>
      e.includes("UID:leg-a-b@tripsplit"),
    )!;
    expect(leg).toContain("SUMMARY:A → B (car)");
    expect(leg).toContain("DTEND:20280226T053000Z");
  });

  it("uses the mode of the matching leg only, not a leg in the other direction", () => {
    const stops: IcsStop[] = [
      { id: "a", name: "A", departAt: T0 },
      { id: "b", name: "B", arriveAt: T0 + 2 * H },
    ];
    const ics = buildIcs(
      trip,
      stops,
      [
        { fromId: "b", toId: "a", mode: "flight" },
        { fromId: "a", toId: "b", mode: "train" },
      ],
      T0,
    );
    expect(ics).toContain("(train)");
    expect(ics).not.toContain("(flight)");
  });

  it("is a well-formed CRLF calendar: balanced blocks, stamped with `now`, unique UIDs", () => {
    const stops: IcsStop[] = [
      { id: "a", name: "A", arriveAt: T0, departAt: T0 + H },
      { id: "b", name: "B", arriveAt: T0 + 3 * H, departAt: T0 + 5 * H },
      { id: "c", name: "C", arriveAt: T0 + 7 * H },
    ];
    const ics = buildIcs(trip, stops, [], T0);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    const begins = ics.match(/^BEGIN:VEVENT$/gm)!.length;
    expect(begins).toBe(ics.match(/^END:VEVENT\r?$/gm)!.length);
    expect(begins).toBe(1 + 3 + 2);
    const uids = unfold(ics).match(/^UID:.*$/gm)!;
    expect(new Set(uids).size).toBe(uids.length);
    expect(ics.match(/DTSTAMP:20280226T043000Z/g)).toHaveLength(begins);
  });

  it("folding is reversible: unfolding restores a long description exactly", () => {
    const names = Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, name: `Stop${i}` }));
    const ics = buildIcs(trip, names, [], T0);
    const desc = unfold(ics)
      .split("\r\n")
      .find((l) => l.startsWith("DESCRIPTION:"))!;
    expect(desc).toBe(`DESCRIPTION:Pune → Goa: ${names.map((s) => s.name).join(" → ")}`);
    expect(ics.split("\r\n").filter((l) => l.startsWith(" ")).length).toBeGreaterThan(1);
  });

  it("Google Calendar link falls back to origin → destination when there are no stops", () => {
    const q = new URL(googleCalendarUrl(trip, [])).searchParams;
    expect(q.get("details")).toContain("Route: Pune → Goa");
    expect(q.get("dates")).toBe("20280226/20280229");
    expect(q.get("location")).toBe("Goa");
    expect(q.get("action")).toBe("TEMPLATE");
  });
});

describe("regressions found by these tests", () => {
  it("folds calendar lines by UTF-8 bytes and never splits an emoji", () => {
    const name = "🧳 जयपुर से पुष्कर तक की लंबी यात्रा ".repeat(4);
    const ics = buildIcs({ ...trip, name }, [], []);
    const enc = new TextEncoder();
    for (const line of ics.split("\r\n")) {
      expect(enc.encode(line).length).toBeLessThanOrEqual(75);
      expect(line).not.toMatch(
        /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/,
      );
    }
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("जयपुर");
  });

  it("turns a trunk-0 Indian number into +91 and rejects other trunk-0 numbers", () => {
    expect(normalisePhone("09876543210")).toBe("+919876543210");
    expect(normalisePhone("0441234567")).toBeNull();
  });
});
