import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Expense, Leg, Member, Stop, Trip } from "@/lib/domain";
import { at } from "../support/at";
import { aiPayload, buildInsights, payloadHash, tripStat, type TripInput } from "@/lib/insights";
import {
  emptyStore,
  loadStore,
  MAX_TURNS,
  saveStore,
  titleFrom,
  withNewChat,
  withoutChat,
  withTurn,
} from "@/lib/ai-chats";
import { tripContextText } from "@/lib/trip-context";

const P = [{ joinedAt: 0, leftAt: null }];
const exp = (
  id: string,
  amount: number,
  o: Partial<TripInput["expenses"][number]> = {},
): TripInput["expenses"][number] => ({
  id,
  title: id,
  amount,
  currency: "INR",
  fxRate: 1,
  paidBy: "me",
  spentAt: 10,
  splitType: "equal",
  participants: [{ memberId: "me" }, { memberId: "x" }],
  category: "food",
  ...o,
});
const trip = (
  id: string,
  start: string,
  end: string,
  expenses: TripInput["expenses"],
  o: Partial<TripInput> = {},
): TripInput => ({
  id,
  name: `Trip ${id}`,
  startDate: start,
  endDate: end,
  currency: "INR",
  route: ["A", "B"],
  me: "me",
  members: [
    { id: "me", name: "Me", periods: P },
    { id: "x", name: "X", periods: P },
  ],
  expenses,
  settlements: [],
  ...o,
});

describe("insights: per-trip numbers", () => {
  it("a one-day trip counts as one day, and an end date before the start never gives zero or negative days", () => {
    expect(tripStat(trip("1", "2026-01-05", "2026-01-05", [])).days).toBe(1);
    expect(tripStat(trip("2", "2026-01-05", "2026-01-01", [])).days).toBe(1);
    expect(tripStat(trip("3", "2026-01-01", "2026-01-10", [])).days).toBe(10);
  });

  it("a trip with no expenses has zeros, no biggest expense, and is left out of the insights", () => {
    const s = tripStat(trip("1", "2026-01-01", "2026-01-02", []));
    expect(s).toMatchObject({
      total: 0,
      myShare: 0,
      myPaid: 0,
      biggest: null,
      byCategory: [],
      perDay: 0,
    });
    expect(buildInsights([trip("1", "2026-01-01", "2026-01-02", [])]).trips).toEqual([]);
  });

  it("files an expense with no category under 'other' and ignores expenses I was not part of", () => {
    const s = tripStat(
      trip("1", "2026-01-01", "2026-01-01", [
        exp("cab", 1000, { category: undefined }),
        exp("x-only", 5000, { participants: [{ memberId: "x" }] }),
      ]),
    );
    expect(s.byCategory).toEqual([{ category: "other", amount: 500 }]);
    expect(s.biggest).toEqual({ title: "cab", amount: 500 });
    expect(s.total).toBe(6000);
    expect(s.myPaid).toBe(6000);
    expect(s.groupAvg).toBe(3000);
  });

  it("converts foreign expenses into the trip currency before adding them up", () => {
    const s = tripStat(
      trip("1", "2026-01-01", "2026-01-01", [exp("usd", 1000, { currency: "USD", fxRate: 83 })]),
    );
    expect(s.total).toBe(83_000);
    expect(s.myShare).toBe(41_500);
  });
});

describe("insights: across trips", () => {
  it("lists trips newest first and with mixed currencies totals only the newest trip's currency", () => {
    const i = buildInsights([
      trip("old", "2025-01-01", "2025-01-01", [exp("a", 2000)]),
      trip("eur", "2026-06-01", "2026-06-01", [exp("b", 4000)], { currency: "EUR" }),
      trip("mid", "2025-06-01", "2025-06-01", [exp("c", 6000)]),
    ]);
    expect(i.trips.map((t) => t.id)).toEqual(["eur", "mid", "old"]);
    expect(i.currency).toBe("EUR");
    expect(i.totalShare).toBe(2000);
  });

  it("category percentages add up to about 100 and vsGroup is 1 when I consume the group average", () => {
    const i = buildInsights([
      trip("1", "2026-01-01", "2026-01-02", [
        exp("a", 3000),
        exp("b", 3000, { category: "stay" }),
        exp("c", 3000, { category: "fun" }),
      ]),
    ]);
    expect(i.byCategory.reduce((s, c) => s + c.pct, 0)).toBeGreaterThanOrEqual(99);
    expect(i.byCategory.reduce((s, c) => s + c.pct, 0)).toBeLessThanOrEqual(101);
    expect(i.vsGroup).toBe(1);
    expect(i.avgPerDay).toBe(2250);
  });

  it("with no trips at all the summary is neutral", () => {
    expect(buildInsights([])).toEqual({
      currency: null,
      trips: [],
      totalShare: 0,
      avgPerDay: 0,
      byCategory: [],
      vsGroup: 1,
      notes: [],
    });
  });

  it("notes: skips bill notes, other people's payments and expenses I was not in; trims, cuts to 60, dedupes and keeps 8", () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      exp(`e${i}`, 100, { notes: `note ${i % 10}` }),
    );
    const t = trip(
      "1",
      "2026-01-01",
      "2026-01-01",
      [
        exp("bill", 100, { notes: "From a bill photo" }),
        exp("theirs", 100, { notes: "not mine", participants: [{ memberId: "x" }] }),
        ...many,
      ],
      {
        settlements: [
          { id: "s1", from: "x", to: "y", amount: 1, paidAt: 1, payerNote: "secret" },
          {
            id: "s2",
            from: "x",
            to: "me",
            amount: 1,
            paidAt: 1,
            receiverNote: `  ${"z".repeat(100)}  `,
          },
        ],
      },
    );
    const notes = buildInsights([t]).notes;
    expect(notes).toHaveLength(8);
    expect(notes[0]).toBe("z".repeat(60));
    expect(notes.join()).not.toMatch(/secret|not mine|From a bill/);
    expect(new Set(notes).size).toBe(notes.length);
  });

  it("AI payload keeps at most 5 trips and 6 categories, defaults the currency, and truncates long text", () => {
    const cats = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const trips = Array.from({ length: 7 }, (_, n) =>
      trip(
        `t${n}`,
        `2026-0${n + 1}-01`,
        `2026-0${n + 1}-02`,
        cats.map((c, k) => exp(`${c}${k}`, 1000 * (k + 1), { category: c, title: "T".repeat(50) })),
        { name: "N".repeat(60) },
      ),
    );
    const p = aiPayload(buildInsights(trips), (m) => m / 100);
    expect(p.trips).toHaveLength(5);
    expect(Object.keys(p.categoriesPct)).toHaveLength(6);
    expect(at(p.trips, 0).name).toHaveLength(40);
    expect(at(p.trips, 0).biggest).toBe(`${"T".repeat(30)} 40`);
    expect(aiPayload({ ...buildInsights([]), currency: null }, (m) => m).currency).toBe("INR");
  });

  it("payloadHash is stable, short base-36, and changes with any value", () => {
    const a = payloadHash({ x: 1, y: [1, 2] });
    expect(a).toBe(payloadHash({ x: 1, y: [1, 2] }));
    expect(a).toMatch(/^[0-9a-z]{1,7}$/);
    expect(payloadHash({ x: 1, y: [2, 1] })).not.toBe(a);
    expect(payloadHash("")).not.toBe(payloadHash(" "));
  });
});

describe("AI chat threads: more state rules", () => {
  it("titles: blank becomes 'New chat', 48 characters fit, 49 are cut to 47 plus an ellipsis", () => {
    expect(titleFrom(" \n\t ")).toBe("New chat");
    expect(titleFrom("a".repeat(48))).toBe("a".repeat(48));
    const t = titleFrom("a".repeat(49));
    expect(t).toHaveLength(48);
    expect(t.endsWith("…")).toBe(true);
  });

  it("adding a message to a chat that does not exist changes nothing", () => {
    const s = withNewChat(emptyStore(), 1, "a");
    expect(withTurn(s, "nope", { role: "user", content: "hi" })).toBe(s);
  });

  it("an assistant message first does not rename the chat; a later question does not either", () => {
    let s = withNewChat(emptyStore(), 1, "a");
    s = withTurn(s, "a", { role: "assistant", content: "Welcome" }, 2);
    s = withTurn(s, "a", { role: "user", content: "Where to eat?" }, 3);
    expect(at(s.chats, 0).title).toBe("New chat");
    expect(at(s.chats, 0).at).toBe(3);
  });

  it("keeps only the last MAX_TURNS messages of a long chat", () => {
    let s = withNewChat(emptyStore(), 1, "a");
    for (let i = 0; i < MAX_TURNS + 5; i++) {
      s = withTurn(s, "a", { role: "user", content: `q${i}` }, i);
    }
    expect(at(s.chats, 0).turns).toHaveLength(MAX_TURNS);
    expect(at(at(s.chats, 0).turns, 0).content).toBe("q5");
    expect(at(s.chats, 0).title).toBe("q0");
  });

  it("a new chat drops other empty chats; deleting a non-current chat keeps the current one; deleting the last leaves none", () => {
    const s0 = {
      current: "full",
      chats: [
        { id: "empty", title: "New chat", at: 0, turns: [] },
        { id: "full", title: "x", at: 0, turns: [{ role: "user" as const, content: "x" }] },
      ],
    };
    const s1 = withNewChat(s0, 5, "n");
    expect(s1.chats.map((c) => c.id)).toEqual(["n", "full"]);
    expect(withoutChat(s1, "full").current).toBe("n");
    expect(withoutChat(withoutChat(s1, "full"), "n")).toEqual({ current: null, chats: [] });
  });
});

describe("AI chat threads: device storage", () => {
  let mem: Map<string, string>;
  beforeEach(() => {
    mem = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("saves and loads a store per trip", () => {
    const s = withTurn(withNewChat(emptyStore(), 1, "a"), "a", { role: "user", content: "hi" }, 2);
    saveStore("t1", s);
    expect(loadStore("t1")).toEqual(s);
    expect(loadStore("t2")).toEqual(emptyStore());
  });

  it("turns the old single Analytics chat into the first chat, titled after its first question", () => {
    mem.set(
      "tripsplit:aichat:trip:t1",
      JSON.stringify([
        { role: "assistant", content: "Hello" },
        { role: "user", content: "Best beach?" },
      ]),
    );
    const s = loadStore("t1");
    expect(s.current).toBe("c_legacy");
    expect(at(s.chats, 0)).toMatchObject({ id: "c_legacy", title: "Best beach?" });
    expect(at(s.chats, 0).turns).toHaveLength(2);
  });

  it("starts fresh on corrupted data and never throws when storage is full or blocked", () => {
    mem.set("tripsplit:aichats:t1", "{not json");
    expect(loadStore("t1")).toEqual(emptyStore());
    mem.set("tripsplit:aichats:t1", JSON.stringify({ current: "x", chats: "oops" }));
    expect(loadStore("t1")).toEqual(emptyStore());
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    });
    expect(loadStore("t1")).toEqual(emptyStore());
    expect(() => saveStore("t1", emptyStore())).not.toThrow();
  });
});

describe("tripContextText: more cases", () => {
  const T = {
    id: "t",
    name: "Goa",
    startDate: "2026-12-01",
    endDate: "2026-12-04",
    baseCurrency: "INR",
    timeZone: "Asia/Kolkata",
    status: "active",
  } as Trip;
  const mem = (id: string, name: string, o: Partial<Member> = {}) =>
    ({
      id,
      uid: id,
      name,
      role: "member",
      color: "#000",
      periods: [{ joinedAt: Date.UTC(2026, 11, 1), leftAt: null }],
      createdAt: 0,
      ...o,
    }) as Member;
  const members = [
    mem("a", "Asha", { role: "admin" }),
    mem("b", "Bo", {
      periods: [{ joinedAt: Date.UTC(2026, 11, 1), leftAt: Date.UTC(2026, 11, 2) }],
    }),
  ];
  const stops = [
    { id: "s1", name: "Mumbai", notes: "n".repeat(120) },
    { id: "s2", name: "Goa" },
  ] as unknown as Stop[];
  const legs = [
    { id: "l", fromId: "s1", toId: "s2", mode: "train", durationS: 36_000, distanceM: 590_400 },
  ] as unknown as Leg[];
  const e = (id: string, o: Partial<Expense> = {}) =>
    ({
      id,
      title: id,
      amount: 5000,
      currency: "INR",
      category: "food",
      spentAt: Date.UTC(2026, 11, 2),
      paidBy: "a",
      splitType: "equal",
      participants: [{ memberId: "a" }],
      deletedAt: null,
      ...o,
    }) as unknown as Expense;

  it("marks the admin and anyone who left, describes each leg, and cuts long stop notes to 80 characters", () => {
    const t = tripContextText({
      trip: T,
      members,
      stops,
      legs,
      expenses: [],
      report: null,
      meId: null,
    });
    expect(t).toContain("Asha [admin]");
    expect(t).toContain("Bo joined 2026-12-01 (left at some point)");
    expect(t).toContain("→ Goa by train (~600 min, 590 km)");
    expect(t).toContain(`Notes: ${"n".repeat(80)} →`);
    expect(t).not.toContain("n".repeat(81));
    expect(t).not.toContain("budget");
  });

  it("without a report there are no totals; deleted expenses are left out; unknown payers show as 'someone'", () => {
    const t = tripContextText({
      trip: T,
      members,
      stops: [],
      legs: [],
      expenses: [e("Kept", { paidBy: "zz" }), e("Gone", { deletedAt: 5 } as Partial<Expense>)],
      report: null,
      meId: "a",
    });
    expect(t).not.toContain("Total spent");
    expect(t).toContain("Kept ₹50 (food), paid by someone, split equal among Asha (me)");
    expect(t).not.toContain("Gone");
  });

  it("says everyone is settled when the plan has no payments", () => {
    const report = {
      total: 0,
      expenseCount: 0,
      perPerson: [],
      byCategory: [],
      byDay: [],
      transfers: [],
      unsimplifiedCount: 0,
      biggestExpense: null,
      topCategory: null,
      priciestDay: null,
    };
    const t = tripContextText({
      trip: T,
      members,
      stops: [],
      legs: [],
      expenses: [],
      report,
      meId: null,
    });
    expect(t).toContain("Everyone is settled up.");
    expect(t).toContain("Top category: none");
  });
});
