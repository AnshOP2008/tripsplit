import type { ChatTurn } from "./ai-client";
import { isArrayOf, isFiniteNumber, isRecord, isString, parseJson } from "./guards";

/** One AI conversation. Kept on this device only (localStorage), per trip. */
export interface AiThread {
  id: string;
  title: string;
  at: number;
  turns: ChatTurn[];
}
export interface AiStore {
  current: string | null;
  chats: AiThread[];
}

export const MAX_CHATS = 20;
export const MAX_TURNS = 60;
/** How many recent messages of a chat go to the AI with each question (older ones stay on screen only). */
export const HISTORY_SENT = 10;

const key = (tripId: string) => `tripsplit:aichats:${tripId}`;
const legacyKey = (tripId: string) => `tripsplit:aichat:trip:${tripId}`;

export const emptyStore = (): AiStore => ({ current: null, chats: [] });

export function titleFrom(text: string) {
  const cleaned = text.replace(/\s+/g, " ").trim();
  return cleaned.length > 48 ? cleaned.slice(0, 47) + "…" : cleaned || "New chat";
}

/** Adds an empty chat and makes it current, unless the current chat is already empty. */
export function withNewChat(
  store: AiStore,
  now = Date.now(),
  id = `c${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
): AiStore {
  const cur = store.chats.find((chat) => chat.id === store.current);
  if (cur && cur.turns.length === 0) return store;
  const chats = [
    { id, title: "New chat", at: now, turns: [] },
    ...store.chats.filter((chat) => chat.turns.length > 0),
  ].slice(0, MAX_CHATS);
  return { current: id, chats };
}

/** Appends a message to a chat, names the chat after its first question and moves it to the top. */
export function withTurn(
  store: AiStore,
  chatId: string,
  turn: ChatTurn,
  now = Date.now(),
): AiStore {
  const chat = store.chats.find((other) => other.id === chatId);
  if (!chat) return store;
  const next: AiThread = {
    ...chat,
    at: now,
    title: chat.turns.length === 0 && turn.role === "user" ? titleFrom(turn.content) : chat.title,
    turns: [...chat.turns, turn].slice(-MAX_TURNS),
  };
  return { ...store, chats: [next, ...store.chats.filter((other) => other.id !== chatId)] };
}

export function withoutChat(store: AiStore, chatId: string): AiStore {
  const chats = store.chats.filter((chat) => chat.id !== chatId);
  return { chats, current: store.current === chatId ? (chats[0]?.id ?? null) : store.current };
}

export function isChatTurn(value: unknown): value is ChatTurn {
  return (
    isRecord(value) &&
    (value["role"] === "user" || value["role"] === "assistant") &&
    isString(value["content"])
  );
}

function isAiThread(value: unknown): value is AiThread {
  return (
    isRecord(value) &&
    isString(value["id"]) &&
    isString(value["title"]) &&
    isFiniteNumber(value["at"]) &&
    isArrayOf(value["turns"], isChatTurn)
  );
}

/** A stored chat list, checked field by field; anything else reads as no saved chats. */
export function isAiStore(value: unknown): value is AiStore {
  return (
    isRecord(value) &&
    (value["current"] === null || isString(value["current"])) &&
    isArrayOf(value["chats"], isAiThread)
  );
}

export function loadStore(tripId: string): AiStore {
  try {
    const store = parseJson(localStorage.getItem(key(tripId)));
    if (isAiStore(store)) return store;
    // The earlier single chat on the Analytics tab becomes the first chat.
    const old = parseJson(localStorage.getItem(legacyKey(tripId)));
    if (isArrayOf(old, isChatTurn) && old.length) {
      const first = old.find((entry) => entry.role === "user");
      return {
        current: "c_legacy",
        chats: [
          {
            id: "c_legacy",
            title: titleFrom(first?.content ?? "Earlier chat"),
            at: Date.now(),
            turns: old,
          },
        ],
      };
    }
  } catch {
    /* corrupted or unavailable: start fresh */
  }
  return emptyStore();
}

export function saveStore(tripId: string, store: AiStore) {
  try {
    localStorage.setItem(key(tripId), JSON.stringify(store));
  } catch {
    /* storage full or blocked: keep it in memory */
  }
}
