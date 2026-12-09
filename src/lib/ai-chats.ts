import type { ChatTurn } from "./ai-client";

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
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > 48 ? t.slice(0, 47) + "…" : t || "New chat";
}

/** Adds an empty chat and makes it current, unless the current chat is already empty. */
export function withNewChat(
  s: AiStore,
  now = Date.now(),
  id = `c${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
): AiStore {
  const cur = s.chats.find((c) => c.id === s.current);
  if (cur && cur.turns.length === 0) return s;
  const chats = [
    { id, title: "New chat", at: now, turns: [] },
    ...s.chats.filter((c) => c.turns.length > 0),
  ].slice(0, MAX_CHATS);
  return { current: id, chats };
}

/** Appends a message to a chat, names the chat after its first question and moves it to the top. */
export function withTurn(s: AiStore, chatId: string, turn: ChatTurn, now = Date.now()): AiStore {
  const c = s.chats.find((x) => x.id === chatId);
  if (!c) return s;
  const next: AiThread = {
    ...c,
    at: now,
    title: c.turns.length === 0 && turn.role === "user" ? titleFrom(turn.content) : c.title,
    turns: [...c.turns, turn].slice(-MAX_TURNS),
  };
  return { ...s, chats: [next, ...s.chats.filter((x) => x.id !== chatId)] };
}

export function withoutChat(s: AiStore, chatId: string): AiStore {
  const chats = s.chats.filter((c) => c.id !== chatId);
  return { chats, current: s.current === chatId ? (chats[0]?.id ?? null) : s.current };
}

export function loadStore(tripId: string): AiStore {
  try {
    const raw = localStorage.getItem(key(tripId));
    if (raw) {
      const s = JSON.parse(raw) as AiStore;
      if (Array.isArray(s.chats)) return s;
    }
    // The earlier single chat on the Analytics tab becomes the first chat.
    const old = JSON.parse(localStorage.getItem(legacyKey(tripId)) ?? "[]") as ChatTurn[];
    if (Array.isArray(old) && old.length) {
      const first = old.find((t) => t.role === "user");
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

export function saveStore(tripId: string, s: AiStore) {
  try {
    localStorage.setItem(key(tripId), JSON.stringify(s));
  } catch {
    /* storage full or blocked: keep it in memory */
  }
}
