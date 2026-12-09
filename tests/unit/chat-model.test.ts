import { describe, expect, it } from "vitest";
import { conversations, messagesIn, replyRef, snippet } from "@/components/trip/chat-model";
import type { TripCtx } from "@/components/trip/context";
import type { Member, Message } from "@/lib/domain";
import { at } from "../support/at";

const member = (id: string, uid: string | null): Member =>
  ({
    id,
    uid,
    name: id.toUpperCase(),
    role: "member",
    color: "#000",
    periods: [{ joinedAt: 0, leftAt: null }],
    createdAt: 0,
  }) as Member;
const msg = (p: Partial<Message> & Pick<Message, "id">): Message => ({
  scope: "group",
  section: "general",
  authorUid: "u1",
  authorId: "a",
  authorName: "A",
  at: 1,
  kind: "text",
  text: "hi",
  ...p,
});

const a = member("a", "u1");
const b = member("b", "u2");
const c = member("c", null); // added by the admin, no app
const ctx = (over: Partial<TripCtx> = {}): TripCtx =>
  ({
    me: a,
    members: [a, b, c],
    channels: [{ id: "food", name: "food", emoji: "🍜" }],
    messages: [],
    ...over,
  }) as unknown as TripCtx;

describe("conversations", () => {
  it("lists the three built-in sections first, then custom channels", () => {
    const { sections } = conversations(ctx());
    expect(sections.map((s) => s.key)).toEqual(["general", "payments", "travel", "food"]);
    expect(sections[3]).toMatchObject({
      label: "food",
      emoji: "🍜",
      target: { scope: "group", section: "food" },
    });
  });

  it("offers a private chat only with other members who have the app", () => {
    const { dms } = conversations(ctx());
    expect(dms).toHaveLength(1);
    expect(at(dms, 0)).toMatchObject({
      key: "dm:b",
      label: "B",
      target: { scope: "dm", withUid: "u2" },
    });
  });

  it("a viewer who is not a member sees private chats with everyone on the app", () => {
    expect(conversations(ctx({ me: null })).dms.map((d) => d.key)).toEqual(["dm:a", "dm:b"]);
  });
});

describe("messagesIn", () => {
  const messages = [
    msg({ id: "1", section: "general" }),
    msg({ id: "2", section: "payments" }),
    msg({ id: "3", scope: "dm", section: null, dmUids: ["u1", "u2"] }),
    msg({ id: "4", section: "exp:e1" }),
    msg({ id: "5", scope: "dm", section: null, dmUids: ["u1", "u9"] }),
  ];

  it("keeps a section's group messages only", () => {
    const { sections } = conversations(ctx({ messages }));
    expect(messagesIn(ctx({ messages }), at(sections, 0)).map((m) => m.id)).toEqual(["1"]);
    expect(messagesIn(ctx({ messages }), at(sections, 1)).map((m) => m.id)).toEqual(["2"]);
  });

  it("keeps only the private messages with that person", () => {
    const { dms } = conversations(ctx({ messages }));
    expect(messagesIn(ctx({ messages }), at(dms, 0)).map((m) => m.id)).toEqual(["3"]);
  });

  it("expense comments never leak into a chat section", () => {
    const { sections } = conversations(ctx({ messages }));
    for (const s of sections) {
      expect(messagesIn(ctx({ messages }), s).some((m) => m.id === "4")).toBe(false);
    }
  });
});

describe("snippet and replyRef", () => {
  it("says a deleted message was deleted, whatever it held", () => {
    expect(snippet(msg({ id: "x", text: "secret", deleted: true }))).toBe("Message deleted");
  });

  it("labels polls, bills and photos", () => {
    expect(
      snippet(msg({ id: "p", kind: "poll", poll: { question: "Where next?", options: [] } })),
    ).toBe("📊 Where next?");
    expect(snippet(msg({ id: "p2", kind: "poll", poll: null }))).toBe("📊 Poll");
    expect(snippet(msg({ id: "b", kind: "bill", bill: null }))).toBe("🧾 Bill");
    expect(snippet(msg({ id: "i", kind: "image", text: "" }))).toBe("📷 Photo");
    expect(snippet(msg({ id: "i2", kind: "image", text: "sunset" }))).toBe("📷 sunset");
  });

  it("cuts long text to 80 characters and copes with no text", () => {
    expect(snippet(msg({ id: "t", text: "x".repeat(200) }))).toHaveLength(80);
    expect(snippet(msg({ id: "t2", text: undefined }))).toBe("");
  });

  it("a reply quotes the author, a snippet and the chat's scope", () => {
    const dm = at(conversations(ctx()).dms, 0);
    expect(replyRef(msg({ id: "m1", authorName: "Riya", text: "on my way" }), dm)).toEqual({
      id: "m1",
      authorName: "Riya",
      snippet: "on my way",
      scope: "dm",
    });
  });
});
