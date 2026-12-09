import { afterEach, describe, expect, it, vi } from "vitest";
import { CATEGORY_META, MODE_META, tint } from "@/lib/labels";
import { BUILTIN_SECTIONS, CATEGORIES, MEMBER_COLORS, TRAVEL_MODES } from "@/lib/domain";
import { formatDateTime, formatDay, fromLocalInput, toLocalInput, tripDayNumber } from "@/lib/time";
import { csvCell, downloadCsv, settlementText } from "@/lib/export";
import { CURRENCIES, getRate } from "@/lib/fx";
import { currencyDigits, type ExpenseInput, type MemberInfo } from "@/lib/money";
import type { TripCtx } from "@/components/trip/context";
import { at } from "../support/at";

describe("domain constants and their display metadata stay in sync", () => {
  it("every travel mode and category has a label, icon and theme colour", () => {
    expect(Object.keys(MODE_META).sort()).toEqual([...TRAVEL_MODES].sort());
    expect(Object.keys(CATEGORY_META).sort()).toEqual([...CATEGORIES].sort());
    for (const m of [...Object.values(MODE_META), ...Object.values(CATEGORY_META)]) {
      expect(m.label.length).toBeGreaterThan(0);
      expect(m.icon).toBeTruthy();
      expect(m.color).toMatch(/^var\(--/);
    }
  });

  it("member colours are distinct 6-digit hex values; chat section ids are unique", () => {
    for (const c of MEMBER_COLORS) expect(c).toMatch(/^#[0-9A-F]{6}$/);
    expect(new Set(MEMBER_COLORS).size).toBe(MEMBER_COLORS.length);
    expect(new Set(BUILTIN_SECTIONS.map((s) => s.id)).size).toBe(BUILTIN_SECTIONS.length);
  });

  it("tint mixes any colour with transparency, 13% by default", () => {
    expect(tint("#10B981")).toBe("color-mix(in oklab, #10B981 13%, transparent)");
    expect(tint("var(--cat-food)", 30)).toBe(
      "color-mix(in oklab, var(--cat-food) 30%, transparent)",
    );
  });
});

describe("time helpers in non-Indian zones", () => {
  it("round-trips datetime-local values across zones with and without DST", () => {
    for (const tz of [
      "UTC",
      "Asia/Kolkata",
      "America/New_York",
      "Asia/Kathmandu",
      "Australia/Sydney",
    ]) {
      for (const s of ["2026-01-15T08:05", "2026-07-15T23:59", "2026-12-31T00:00"]) {
        expect(toLocalInput(fromLocalInput(s, tz), tz)).toBe(s);
      }
    }
  });

  it("applies the zone offset when converting to an instant", () => {
    expect(fromLocalInput("2026-12-04T09:30", "UTC")).toBe(Date.UTC(2026, 11, 4, 9, 30));
    expect(fromLocalInput("2026-12-04T09:30", "Asia/Kathmandu")).toBe(Date.UTC(2026, 11, 4, 3, 45)); // +05:45
  });

  it("formats days and times in the trip's zone", () => {
    const t = Date.UTC(2026, 11, 1, 20, 0); // 01:30 on Wed 2 Dec in India
    expect(formatDay(t, "Asia/Kolkata")).toMatch(/Wed.*2 Dec/);
    expect(formatDay(t, "UTC")).toMatch(/Tue.*1 Dec/);
    expect(
      formatDateTime(t, "Asia/Kolkata", { hour: "2-digit", minute: "2-digit", hour12: false }),
    ).toBe("01:30");
  });

  it("days before the trip start are numbered 0 and below", () => {
    expect(tripDayNumber(Date.UTC(2026, 11, 1, 12), "2026-12-02", "UTC")).toBe(0);
    expect(tripDayNumber(Date.UTC(2026, 11, 2, 0), "2026-12-02", "UTC")).toBe(1);
  });
});

describe("csvCell (expense export)", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("Dinner, drinks")).toBe('"Dinner, drinks"');
    expect(csvCell('5" pizza')).toBe('"5"" pizza"');
    expect(csvCell("a\nb")).toBe('"a\nb"');
    expect(csvCell(null)).toBe("");
  });

  it("neutralises text a spreadsheet would run as a formula", () => {
    for (const evil of ['=HYPERLINK("http://x")', "+1+1", "-2+3", "@SUM(A1)", "\tcmd"]) {
      expect(csvCell(evil).replace(/^"/, "")).toMatch(/^'/);
    }
    expect(csvCell("=1,2")).toBe(`"'=1,2"`);
  });

  it("leaves numbers, including negatives, and plain names untouched", () => {
    expect(csvCell(-250)).toBe("-250");
    expect(csvCell(1234.5)).toBe("1234.5");
    expect(csvCell("Rahul")).toBe("Rahul");
  });
});

describe("settlementText (WhatsApp summary)", () => {
  const infos: MemberInfo[] = [
    { id: "a", name: "Aman", periods: [{ joinedAt: 0, leftAt: null }] },
    { id: "b", name: "Riya", periods: [{ joinedAt: 0, leftAt: null }] },
  ];
  const input: ExpenseInput = {
    id: "h",
    title: "Hotel",
    amount: 300000,
    currency: "INR",
    fxRate: 1,
    paidBy: "a",
    spentAt: 1000,
    splitType: "equal",
    participants: [{ memberId: "a" }, { memberId: "b" }],
  };
  const ctx = (settleInputs: TripCtx["settleInputs"] = []) =>
    ({
      trip: { name: "Goa", baseCurrency: "INR", timeZone: "Asia/Kolkata" },
      infos,
      inputs: [input],
      settleInputs,
      memberById: new Map(infos.map((m) => [m.id, m])),
    }) as unknown as TripCtx;

  it("lists totals, each person's paid and share, and who pays whom", () => {
    const text = settlementText(ctx());
    expect(text).toContain("Goa: settlement");
    expect(text).toContain("Total spent: ₹3,000 across 1 expenses");
    expect(text).toContain("Aman: paid ₹3,000, share ₹1,500");
    expect(text).toContain("Riya: paid ₹0, share ₹1,500");
    expect(text).toContain("Riya pays Aman ₹1,500");
    expect(text.endsWith("Made with TripSplit")).toBe(true);
  });

  it("downloadCsv writes one row per expense with each share, and a hostile name stays text", async () => {
    const hostile = { id: "b", name: "=HYPERLINK(1)", periods: [{ joinedAt: 0, leftAt: null }] };
    let blob: Blob | undefined;
    const link = { href: "", download: "", click: vi.fn() };
    vi.stubGlobal("document", { createElement: () => link });
    vi.stubGlobal("URL", {
      createObjectURL: (b: Blob) => ((blob = b), "blob:x"),
      revokeObjectURL: vi.fn(),
    });
    const c = {
      ...ctx(),
      members: [infos[0], hostile],
      infos: [infos[0], hostile],
      memberById: new Map([at(infos, 0), hostile].map((m) => [m.id, m])),
      expenses: [{ ...input, category: "stay" }],
    } as unknown as TripCtx;
    downloadCsv(c);
    vi.unstubAllGlobals();
    expect(link.click).toHaveBeenCalledOnce();
    expect(link.download).toBe("Goa-expenses.csv");
    const [header, row] = (await blob!.text()).split("\n");
    expect(header).toBe(
      "Date,Title,Category,Paid by,Amount,Currency,Amount (INR),Split,Aman share,'=HYPERLINK(1) share",
    );
    expect(row).toContain(",Hotel,stay,Aman,3000,INR,3000,equal,1500,1500");
  });

  it("says everyone is settled once the payment is recorded", () => {
    const text = settlementText(
      ctx([{ id: "s", from: "b", to: "a", amount: 150000, paidAt: 2000 }]),
    );
    expect(text).toContain("Everyone is settled up");
    expect(text).not.toContain("pays");
  });
});

describe("exchange rates (fetch is stubbed, no network)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const ok = (rates: Record<string, number>) =>
    vi.fn(async () => new Response(JSON.stringify({ rates }), { status: 200 }));

  it("every supported currency is a unique ISO code that Intl knows", () => {
    expect(new Set(CURRENCIES).size).toBe(CURRENCIES.length);
    for (const c of CURRENCIES) {
      expect(c).toMatch(/^[A-Z]{3}$/);
      expect(() => currencyDigits(c)).not.toThrow();
    }
  });

  it("same currency is rate 1 with no request", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect(await getRate("INR", "INR")).toBe(1);
    expect(f).not.toHaveBeenCalled();
  });

  it("uses the historical date for past days, 'latest' for future ones, and caches the result", async () => {
    const f = ok({ INR: 83.5 });
    vi.stubGlobal("fetch", f);
    expect(await getRate("USD", "INR", "2020-01-02")).toBe(83.5);
    expect(await getRate("USD", "INR", "2020-01-02")).toBe(83.5);
    expect(f).toHaveBeenCalledTimes(1);
    expect(String((f.mock.calls[0] as unknown[])[0])).toContain(
      "/v1/2020-01-02?base=USD&symbols=INR",
    );
    await getRate("USD", "INR", "2999-01-01");
    expect(String((f.mock.calls[1] as unknown[])[0])).toContain("/v1/latest?");
  });

  it("returns null on HTTP errors, missing rates and network failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 500 })),
    );
    expect(await getRate("EUR", "THB", "2021-03-03")).toBeNull();
    vi.stubGlobal("fetch", ok({}));
    expect(await getRate("EUR", "THB", "2021-03-04")).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new Error("offline"))),
    );
    expect(await getRate("EUR", "THB", "2021-03-05")).toBeNull();
  });
});
