import { describe, expect, it } from "vitest";
import { isCategory, isTravelMode, CATEGORIES, TRAVEL_MODES } from "@/lib/domain";
import { CATEGORY_META, categoryMeta } from "@/lib/labels";
import { isTabKey, TAB_KEYS } from "@/components/trip/shell-nav";
import { record } from "@/lib/db/records";
import { defaultSelection, type RowState } from "@/lib/expense-form";
import type { DocumentSnapshot } from "firebase/firestore";
import type { Member } from "@/lib/domain";

describe("type guards for values from URLs, forms, AI and stored data", () => {
  it("accept every known value and nothing else", () => {
    for (const c of CATEGORIES) expect(isCategory(c)).toBe(true);
    for (const m of TRAVEL_MODES) expect(isTravelMode(m)).toBe(true);
    for (const t of TAB_KEYS) expect(isTabKey(t)).toBe(true);
    for (const bad of ["", "FOOD", "toString", "__proto__", null, undefined, 3, {}]) {
      expect(isCategory(bad)).toBe(false);
      expect(isTravelMode(bad)).toBe(false);
      expect(isTabKey(bad)).toBe(false);
    }
  });

  it("show an unknown stored category as Other instead of failing", () => {
    expect(categoryMeta("stay")).toBe(CATEGORY_META.stay);
    expect(categoryMeta("souvenirs")).toBe(CATEGORY_META.other);
  });
});

describe("record", () => {
  it("joins the document id to its data", () => {
    const snap = {
      id: "e1",
      data: () => ({ title: "Dinner", amount: 1200 }),
    } as unknown as DocumentSnapshot;
    expect(record<{ id: string; title: string; amount: number }>(snap)).toEqual({
      id: "e1",
      title: "Dinner",
      amount: 1200,
    });
  });
});

describe("defaultSelection", () => {
  const T0 = Date.UTC(2026, 11, 1);
  const DAY = 86_400_000;
  const member = (id: string, joinedAt: number, leftAt: number | null = null): Member => ({
    id,
    uid: null,
    name: id,
    role: "member",
    color: "#6366F1",
    periods: [{ joinedAt, leftAt }],
    createdAt: T0,
  });
  const members = [member("a", T0), member("late", T0 + 3 * DAY), member("gone", T0, T0 + DAY)];
  const rows: Record<string, RowState> = { a: { on: false, value: "2", explicit: true } };

  it("ticks everyone on the trip at that moment and keeps typed values", () => {
    const sel = defaultSelection(members, rows, T0 + 2 * DAY, undefined);
    expect(sel.a).toEqual({ on: true, value: "2", explicit: false });
    expect(sel.late?.on).toBe(false);
    expect(sel.gone?.on).toBe(false);
  });

  it("leaves out people skipping the tagged stop", () => {
    expect(defaultSelection(members, rows, T0 + 4 * DAY, ["late"]).late?.on).toBe(false);
    expect(defaultSelection(members, rows, T0 + 4 * DAY, undefined).late?.on).toBe(true);
  });
});
