import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isArrayOf,
  isFiniteNumber,
  isNamedReason,
  isOptionalString,
  isPlaceReason,
  isRecord,
  isString,
  parseJson,
} from "@/lib/guards";
import { isAiStore, isChatTurn, loadStore } from "@/lib/ai-chats";
import { isInsightsResult, isSuggestion } from "@/lib/ai-client";
import { readPrivateProfile } from "@/lib/db/ops";
import { parseRecentTrips } from "@/lib/session";

/** Data read from storage, Firestore or our API is checked; a bad shape never reaches the screen. */

describe("basic checks", () => {
  it("tells plain objects from arrays and null", () => {
    expect(isRecord({})).toBe(true);
    expect(isRecord([])).toBe(false);
    expect(isRecord(null)).toBe(false);
    expect(isRecord("x")).toBe(false);
  });
  it("checks every item of a list", () => {
    expect(isArrayOf(["a", "b"], isString)).toBe(true);
    expect(isArrayOf(["a", 1], isString)).toBe(false);
    expect(isArrayOf("ab", isString)).toBe(false);
  });
  it("accepts only finite numbers", () => {
    expect(isFiniteNumber(3)).toBe(true);
    expect(isFiniteNumber(Number.NaN)).toBe(false);
    expect(isFiniteNumber(Infinity)).toBe(false);
    expect(isFiniteNumber("3")).toBe(false);
  });
  it("treats a missing optional string as fine and other types as not", () => {
    expect(isOptionalString(undefined)).toBe(true);
    expect(isOptionalString("x")).toBe(true);
    expect(isOptionalString(null)).toBe(false);
  });
  it("checks named and place reasons", () => {
    expect(isNamedReason({ name: "Fort", why: "views" })).toBe(true);
    expect(isNamedReason({ name: "Fort" })).toBe(false);
    expect(isPlaceReason({ place: "Goa", why: "beaches" })).toBe(true);
    expect(isPlaceReason({ place: 1, why: "" })).toBe(false);
  });
  it("parses JSON, or gives undefined for missing or broken text", () => {
    expect(parseJson('{"a":1}')).toEqual({ a: 1 });
    expect(parseJson(null)).toBeUndefined();
    expect(parseJson("{broken")).toBeUndefined();
  });
});

describe("AI chat store from localStorage", () => {
  const thread = { id: "c1", title: "Hi", at: 1, turns: [{ role: "user", content: "Hi" }] };
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  afterEach(() => stored.clear());

  it("checks turns and whole stores", () => {
    expect(isChatTurn({ role: "assistant", content: "ok" })).toBe(true);
    expect(isChatTurn({ role: "system", content: "ok" })).toBe(false);
    expect(isAiStore({ current: "c1", chats: [thread] })).toBe(true);
    expect(isAiStore({ current: null, chats: [] })).toBe(true);
    expect(isAiStore({ current: 3, chats: [] })).toBe(false);
    expect(isAiStore({ current: null, chats: [{ ...thread, turns: "nope" }] })).toBe(false);
  });
  it("loads a valid stored store", () => {
    stored.set("tripsplit:aichats:t1", JSON.stringify({ current: "c1", chats: [thread] }));
    expect(loadStore("t1")).toEqual({ current: "c1", chats: [thread] });
  });
  it("turns a valid old single chat into the first chat, and ignores a malformed one", () => {
    stored.set("tripsplit:aichat:trip:t1", JSON.stringify([{ role: "user", content: "Hi" }]));
    expect(loadStore("t1").chats[0]?.turns).toEqual([{ role: "user", content: "Hi" }]);
    stored.set("tripsplit:aichat:trip:t1", JSON.stringify([{ role: "user" }]));
    expect(loadStore("t1")).toEqual({ current: null, chats: [] });
  });
  it.each(["{broken", '{"chats":"x"}', '{"current":null,"chats":[{"id":1}]}', "[]"])(
    "starts fresh when the stored store is malformed: %s",
    (raw) => {
      stored.set("tripsplit:aichats:t1", raw);
      expect(loadStore("t1")).toEqual({ current: null, chats: [] });
    },
  );
});

describe("AI answers", () => {
  const insights = {
    summary: "s",
    spending: ["a"],
    lastTrip: "l",
    nextTrips: [{ place: "p", why: "w" }],
  };
  const suggestion = {
    summary: "s",
    mustSee: [],
    food: [{ name: "Dal", why: "local" }],
    tips: ["t"],
  };

  it("accepts a full insights answer and rejects a partial one", () => {
    expect(isInsightsResult(insights)).toBe(true);
    expect(isInsightsResult({ ...insights, spending: [1] })).toBe(false);
    expect(isInsightsResult({ summary: "s" })).toBe(false);
  });
  it("accepts a stop suggestion with or without the optional parts", () => {
    expect(isSuggestion(suggestion)).toBe(true);
    expect(isSuggestion({ ...suggestion, bestTime: "Oct", alongTheWay: [] })).toBe(true);
    expect(isSuggestion({ ...suggestion, alongTheWay: "x" })).toBe(false);
    expect(isSuggestion({ ...suggestion, bestTime: 5 })).toBe(false);
    expect(isSuggestion({ ...suggestion, tips: undefined })).toBe(false);
    expect(isSuggestion(null)).toBe(false);
  });
});

describe("private profile document", () => {
  it("keeps the phone fields that have the right type", () => {
    expect(readPrivateProfile({ phone: "98", phonePublic: false })).toEqual({
      phone: "98",
      phonePublic: false,
    });
    expect(readPrivateProfile({ phone: null })).toEqual({ phone: null });
  });
  it("drops fields of the wrong type, and reads a missing document as empty", () => {
    expect(readPrivateProfile({ phone: 98, phonePublic: "yes" })).toEqual({});
    expect(readPrivateProfile(undefined)).toEqual({});
  });
});

describe("recent trips list", () => {
  it("drops malformed entries but keeps the good ones", () => {
    const good = { id: "a", name: "Goa", at: 1, emoji: "🏖️" };
    const raw = JSON.stringify([good, { id: "b" }, null, { ...good, id: "c", example: 4 }]);
    expect(parseRecentTrips(raw)).toEqual([good]);
  });
});
