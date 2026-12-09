import { describe, expect, it } from "vitest";
import { buildParticipants, initialRows, memberByName, type RowState } from "@/lib/expense-form";
import type { Expense, Member } from "@/lib/domain";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1, 4, 30);

const member = (id: string, name: string, joinedAt = T0, leftAt: number | null = null): Member => ({
  id,
  uid: null,
  name,
  role: "member",
  color: "#6366F1",
  periods: [{ joinedAt, leftAt }],
  createdAt: T0,
});

const aman = member("a", "Aman");
const neha = member("n", "Neha", T0 + 3 * DAY); // joins on day 4
const karan = member("k", "Karan", T0, T0 + 2 * DAY); // leaves after day 2
const members = [aman, neha, karan];

const expense = (p: Partial<Expense>): Expense => ({
  id: "e1",
  title: "Hotel",
  amount: 300000,
  currency: "INR",
  fxRate: 1,
  category: "stay",
  spentAt: T0,
  paidBy: "a",
  splitType: "equal",
  participants: [],
  createdBy: "u",
  createdAt: T0,
  updatedAt: T0,
  updatedBy: "u",
  version: 1,
  ...p,
});

describe("initialRows", () => {
  it("for a new expense, ticks only the people on the trip at that time", () => {
    const rows = initialRows(members, null, T0 + DAY);
    expect(rows).toEqual({
      a: { on: true, value: "", explicit: false },
      n: { on: false, value: "", explicit: false },
      k: { on: true, value: "", explicit: false },
    });
    expect(initialRows(members, undefined, T0 + 4 * DAY).k?.on).toBe(false);
  });

  it("for a saved exact split, shows amounts in major units of the expense currency", () => {
    const e = expense({
      splitType: "exact",
      amount: 12345,
      participants: [
        { memberId: "a", value: 10000 },
        { memberId: "n", value: 2345, explicit: true },
      ],
    });
    const rows = initialRows(members, e, T0);
    expect(rows.a).toEqual({ on: true, value: "100", explicit: false });
    expect(rows.n).toEqual({ on: true, value: "23.45", explicit: true });
    expect(rows.k).toEqual({ on: false, value: "", explicit: false });
  });

  it("uses the expense currency's decimals (JPY has none)", () => {
    const e = expense({
      splitType: "exact",
      currency: "JPY",
      amount: 500,
      participants: [{ memberId: "a", value: 500 }],
    });
    expect(initialRows(members, e, T0).a?.value).toBe("500");
  });

  it("shows shares and percents as typed, not converted", () => {
    const e = expense({
      splitType: "shares",
      participants: [
        { memberId: "a", value: 2 },
        { memberId: "k", value: 1 },
      ],
    });
    const rows = initialRows(members, e, T0);
    expect(rows.a?.value).toBe("2");
    expect(rows.k?.value).toBe("1");
  });

  it("a saved expense ignores the time rule: only saved participants are ticked", () => {
    const e = expense({ participants: [{ memberId: "n", explicit: true }] });
    const rows = initialRows(members, e, T0);
    expect(rows.a?.on).toBe(false);
    expect(rows.n?.on).toBe(true);
  });
});

describe("buildParticipants", () => {
  const row = (on: boolean, value = "", explicit = false): RowState => ({ on, value, explicit });

  it("keeps only ticked people and omits the value for equal splits", () => {
    const p = buildParticipants(
      members,
      { a: row(true), n: row(false), k: row(true) },
      "equal",
      "INR",
      T0,
    );
    expect(p).toEqual([{ memberId: "a" }, { memberId: "k" }]);
  });

  it("parses exact amounts into minor units, blank meaning zero", () => {
    const p = buildParticipants(
      members,
      { a: row(true, "1,250.5"), k: row(true, "") },
      "exact",
      "INR",
      T0,
    );
    expect(p).toEqual([
      { memberId: "a", value: 125050 },
      { memberId: "k", value: 0 },
    ]);
  });

  it("blank shares default to 1 and blank percent to 0", () => {
    expect(buildParticipants(members, { a: row(true, "") }, "shares", "INR", T0)).toEqual([
      { memberId: "a", value: 1 },
    ]);
    expect(buildParticipants(members, { a: row(true, "") }, "percent", "INR", T0)).toEqual([
      { memberId: "a", value: 0 },
    ]);
    expect(buildParticipants(members, { a: row(true, "33.5") }, "percent", "INR", T0)).toEqual([
      { memberId: "a", value: 33.5 },
    ]);
  });

  it("marks someone off the trip at spend time as explicitly included", () => {
    const p = buildParticipants(members, { a: row(true), n: row(true) }, "equal", "INR", T0);
    expect(p).toEqual([{ memberId: "a" }, { memberId: "n", explicit: true }]);
  });

  it("keeps a row's explicit flag even when the person was on the trip", () => {
    expect(buildParticipants(members, { a: row(true, "", true) }, "equal", "INR", T0)).toEqual([
      { memberId: "a", explicit: true },
    ]);
  });

  it("ignores rows for people no longer in the member list", () => {
    expect(
      buildParticipants([aman], { a: row(true), ghost: row(true) }, "equal", "INR", T0),
    ).toEqual([{ memberId: "a" }]);
  });

  it("round-trips a saved exact split through the form unchanged", () => {
    const participants = [
      { memberId: "a", value: 200001 },
      { memberId: "k", value: 99999 },
    ];
    const e = expense({ splitType: "exact", participants });
    expect(buildParticipants(members, initialRows(members, e, T0), "exact", "INR", T0)).toEqual(
      participants,
    );
  });
});

describe("memberByName", () => {
  it("prefers an exact name over a longer name that starts with it", () => {
    const ankita = member("x", "Ankita");
    const ankit = member("y", "Ankit");
    expect(memberByName([ankita, ankit], null, "Ankit")).toBe(ankit);
    expect(memberByName([ankita, ankit], null, "Anki")).toBe(ankita);
  });

  it("matches nobody for a blank name and ignores surrounding spaces", () => {
    expect(memberByName(members, karan, "")).toBeUndefined();
    expect(memberByName(members, karan, "   ")).toBeUndefined();
    expect(memberByName(members, karan, "  neha ")).toBe(neha);
  });

  it("'me' (any case) means the signed-in member", () => {
    expect(memberByName(members, karan, "me")).toBe(karan);
    expect(memberByName(members, karan, "ME")).toBe(karan);
    expect(memberByName(members, null, "me")).toBeNull();
  });

  it("matches a full name or a prefix, case-insensitively", () => {
    expect(memberByName(members, null, "NEHA")).toBe(neha);
    expect(memberByName(members, null, "kar")).toBe(karan);
  });

  it("returns undefined for an unknown name", () => {
    expect(memberByName(members, null, "Riya")).toBeUndefined();
  });
});
