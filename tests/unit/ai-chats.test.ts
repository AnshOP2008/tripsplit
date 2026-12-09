import { describe, expect, it } from "vitest";
import {
  emptyStore,
  titleFrom,
  withNewChat,
  withoutChat,
  withTurn,
  MAX_CHATS,
} from "@/lib/ai-chats";

describe("AI chat threads", () => {
  it("names a chat after its first question and moves it to the top", () => {
    let s = withNewChat(emptyStore(), 1, "a");
    s = withNewChat(withTurn(s, "a", { role: "user", content: "hi" }, 2), 3, "b");
    s = withTurn(s, "b", { role: "user", content: "  Places   to visit in Ajmer  " }, 4);
    s = withTurn(s, "b", { role: "assistant", content: "**Ajmer Sharif**" }, 5);
    expect(s.chats.map((c) => c.id)).toEqual(["b", "a"]);
    expect(s.chats[0]?.title).toBe("Places to visit in Ajmer");
    expect(s.chats[0]?.turns).toHaveLength(2);
  });

  it("reuses an empty current chat instead of piling up empty ones", () => {
    const s = withNewChat(emptyStore(), 1, "a");
    expect(withNewChat(s, 2, "b")).toBe(s);
  });

  it("keeps at most MAX_CHATS chats and picks another when the current one is deleted", () => {
    let s = emptyStore();
    for (let i = 0; i < MAX_CHATS + 5; i++) {
      s = withTurn(withNewChat(s, i, `c${i}`), `c${i}`, { role: "user", content: `q${i}` }, i);
    }
    expect(s.chats).toHaveLength(MAX_CHATS);
    const d = withoutChat(s, s.current!);
    expect(d.current).toBe(d.chats[0]?.id);
  });

  it("shortens long titles", () => {
    expect(titleFrom("x".repeat(80))).toHaveLength(48);
    expect(titleFrom("   ")).toBe("New chat");
  });
});
