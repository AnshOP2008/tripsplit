"use client";

import { useEffect, useState } from "react";
import { BUILTIN_SECTIONS, type Member, type Message } from "@/lib/domain";
import type { Target } from "@/lib/db/chat-ops";
import type { TripCtx } from "./context";

/* ------------------------------------------------------------------ conversations */

/** One chat: a group section, a custom channel or a private chat with one member. */
export interface Conversation {
  key: string; // "general" | channel id | "dm:{memberId}"
  label: string;
  emoji?: string;
  hint?: string;
  dmWith?: Member;
  target: Target;
}

/** The trip's group sections (built-in, then custom) and a private chat with every other member who has the app. */
export function conversations(ctx: TripCtx): { sections: Conversation[]; dms: Conversation[] } {
  const sections: Conversation[] = [
    ...BUILTIN_SECTIONS.map((s) => ({
      key: s.id,
      label: s.name,
      emoji: s.emoji,
      hint: s.hint,
      target: { scope: "group", section: s.id } satisfies Target,
    })),
    ...ctx.channels.map((c) => ({
      key: c.id,
      label: c.name,
      emoji: c.emoji,
      target: { scope: "group", section: c.id } satisfies Target,
    })),
  ];
  const dms: Conversation[] = ctx.members.flatMap((m): Conversation[] =>
    m.uid && m.id !== ctx.me?.id
      ? [{ key: `dm:${m.id}`, label: m.name, dmWith: m, target: { scope: "dm", withUid: m.uid } }]
      : [],
  );
  return { sections, dms };
}

/** Messages that belong to a conversation, oldest first. */
export function messagesIn(ctx: TripCtx, c: Conversation): Message[] {
  if (c.target.scope === "group") {
    const section = c.target.section;
    return ctx.messages.filter((m) => m.scope === "group" && m.section === section);
  }
  const other = c.target.withUid;
  return ctx.messages.filter((m) => m.scope === "dm" && m.dmUids?.includes(other));
}

/** How much of a text message a preview keeps. */
const SNIPPET_CHARS = 80;

/** One-line preview of a message, for the pinned bar, replies and notifications. */
export function snippet(m: Message): string {
  if (m.deleted) return "Message deleted";
  if (m.kind === "poll") return `📊 ${m.poll?.question ?? "Poll"}`;
  if (m.kind === "bill") return `🧾 ${m.bill?.title ?? "Bill"}`;
  if (m.kind === "image") return m.text ? `📷 ${m.text}` : "📷 Photo";
  return (m.text ?? "").slice(0, SNIPPET_CHARS);
}

/** The quoted part of a reply to `m`. */
export const replyRef = (m: Message, conv: Conversation): Message["replyTo"] => ({
  id: m.id,
  authorName: m.authorName,
  snippet: snippet(m),
  scope: conv.target.scope,
});

/** Smoothly scrolls the chat to a message by id. */
export function scrollToMessage(id: string) {
  document.getElementById(`msg-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
}

/* ------------------------------------------------------------------ read state (per device) */

/** Fired on `window` whenever a conversation is marked read, so unread badges refresh. */
const CHAT_READ_EVENT = "tripsplit:chatread";
const readKey = (tripId: string, me: string) => `tripsplit:chatRead:${tripId}:${me}`;

/** When I last opened each conversation of a trip on this device (conversation key → ms). */
export function readMap(tripId: string, me: string): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(readKey(tripId, me)) ?? "{}");
  } catch {
    return {};
  }
}

/** Records that I just read a conversation. */
export function markRead(tripId: string, me: string, conv: string) {
  const m = readMap(tripId, me);
  m[conv] = Date.now();
  localStorage.setItem(readKey(tripId, me), JSON.stringify(m));
  window.dispatchEvent(new Event(CHAT_READ_EVENT));
}

/** Unread count per conversation (messages from others after I last opened it). */
export function useUnread(ctx: TripCtx) {
  const tripId = ctx.trip.id;
  const me = ctx.me?.id ?? "";
  const [read, setRead] = useState<Record<string, number>>({});
  useEffect(() => {
    const load = () => setRead(readMap(tripId, me));
    load();
    window.addEventListener(CHAT_READ_EVENT, load);
    return () => window.removeEventListener(CHAT_READ_EVENT, load);
  }, [tripId, me]);
  const { sections, dms } = conversations(ctx);
  const counts = new Map<string, number>();
  for (const c of [...sections, ...dms]) {
    const since = read[c.key] ?? 0;
    counts.set(
      c.key,
      messagesIn(ctx, c).filter((m) => m.authorId !== me && m.at > since && !m.deleted).length,
    );
  }
  return { counts, read };
}
