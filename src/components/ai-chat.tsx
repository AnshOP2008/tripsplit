"use client";

import { Bot, Send, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/bits";
import { askTripAI, type ChatTurn } from "@/lib/ai-client";
import { cn } from "@/lib/utils";

/**
 * Chat with the AI about your trip(s). Each question sends `context` (a compact summary the app
 * builds, with exact amounts) plus the last few messages: one AI call per question, nothing in the
 * background. The conversation is kept on this device.
 */
export function AiChat({ storageKey, context, starters, privacy }: { storageKey: string; context: string | null; starters: string[]; privacy: string }) {
  const key = `tripsplit:aichat:${storageKey}`;
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only available after mount
      setTurns(JSON.parse(localStorage.getItem(key) ?? "[]"));
    } catch {
      setTurns([]);
    }
  }, [key]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [turns, busy]);

  const save = (t: ChatTurn[]) => {
    setTurns(t);
    try {
      localStorage.setItem(key, JSON.stringify(t.slice(-20)));
    } catch {}
  };

  async function send(q: string) {
    const question = q.trim().slice(0, 800);
    if (!question || busy || !context) return;
    const next = [...turns, { role: "user" as const, content: question }];
    save(next);
    setText("");
    setBusy(true);
    setError(null);
    try {
      const r = await askTripAI(context, next);
      save([...next, { role: "assistant", content: r.data.reply }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI is busy right now");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2.5" data-testid="ai-chat">
      <div className="max-h-[420px] space-y-2 overflow-y-auto rounded-[10px] border-2 border-ink bg-background/60 p-2.5" aria-live="polite" aria-label="AI chat messages">
        {turns.length === 0 && !busy && (
          <div className="space-y-2 p-1">
            <p className="text-sm text-muted-foreground">Ask anything about your trip: who spent what, what to do at a stop, how to save, what to pack…</p>
            <div className="flex flex-wrap gap-1.5">
              {starters.map((s) => (
                <button key={s} onClick={() => send(s)} disabled={!context} className="rounded-full border-2 border-ink bg-card px-2.5 py-1 text-xs font-semibold hover:bg-muted disabled:opacity-50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, k) => (
          <div key={k} className={cn("flex", t.role === "user" ? "justify-end" : "justify-start")}>
            <div className={cn("max-w-[85%] rounded-[12px] border-2 border-ink px-3 py-2 text-sm break-words whitespace-pre-wrap", t.role === "user" ? "bg-primary text-primary-foreground" : "bg-card")}>
              {t.role === "assistant" && <Bot className="mr-1 inline size-3.5 align-[-2px] text-primary-text" aria-label="AI" />}
              {t.content}
            </div>
          </div>
        ))}
        {busy && (
          <p className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
            <Spinner /> Thinking…
          </p>
        )}
        <div ref={endRef} />
      </div>
      {error && <p className="text-sm text-destructive">{error}. Try again in a minute.</p>}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <label htmlFor={`ai-q-${storageKey}`} className="sr-only">Ask the AI</label>
        <input
          id={`ai-q-${storageKey}`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={800}
          placeholder={context ? "Ask about your trip…" : "Loading your trip…"}
          disabled={!context}
          className="h-10 min-w-0 flex-1 rounded-[8px] border-2 border-ink bg-card px-3 text-sm placeholder:text-muted-foreground"
        />
        <Button type="submit" disabled={!text.trim() || busy || !context} aria-label="Send question">
          <Send />
        </Button>
        {turns.length > 0 && (
          <Button type="button" variant="outline" size="icon" onClick={() => save([])} aria-label="Clear chat">
            <Trash2 />
          </Button>
        )}
      </form>
      <p className="text-[11px] text-muted-foreground">{privacy} One AI request per question; amounts come from the app, not the AI.</p>
    </div>
  );
}
