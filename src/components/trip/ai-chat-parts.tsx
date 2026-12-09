"use client";

import type { RefObject } from "react";
import { ArrowUp, ChevronLeft, Info, MessageSquarePlus, Trash2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AiIcon } from "@/components/ai-icon";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/bits";
import { Markdown } from "@/components/markdown";
import type { ChatTurn } from "@/lib/ai-client";
import { HISTORY_SENT, type AiThread } from "@/lib/ai-chats";
import { cn } from "@/lib/utils";

/** Longest question the composer accepts (the same cap is applied before sending). */
export const MAX_QUESTION_CHARS = 800;

const CHAT_DATE_FORMAT: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
};

/** The saved chats of this trip, with a "New chat" button and a delete button per chat. */
export function ChatList({
  chats,
  currentId,
  onBack,
  onNew,
  onOpen,
  onDelete,
}: {
  chats: AiThread[];
  currentId: string | null;
  onBack: () => void;
  onNew: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b-2 border-ink p-3">
        <Button
          variant="ghost"
          size="icon-sm"
          className="md:hidden"
          onClick={onBack}
          aria-label="Back to the chat"
        >
          <ChevronLeft />
        </Button>
        <p className="flex-1 font-heading text-sm font-bold">Chats about this trip</p>
        <Button size="sm" onClick={onNew}>
          <MessageSquarePlus /> New chat
        </Button>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto p-2" aria-label="Chat history">
        {chats.length === 0 && (
          <li className="p-2 text-xs text-muted-foreground">
            Your chats appear here. Each one is saved on this device.
          </li>
        )}
        {chats.map((c) => (
          <li key={c.id} className="group flex items-center gap-1">
            <button
              onClick={() => onOpen(c.id)}
              aria-current={c.id === currentId ? "true" : undefined}
              className={cn(
                "min-w-0 flex-1 rounded-[8px] border-2 px-2.5 py-2 text-left",
                c.id === currentId
                  ? "border-ink bg-sidebar-accent"
                  : "border-transparent hover:bg-muted",
              )}
            >
              <span className="block truncate text-sm font-semibold">{c.title}</span>
              <span className="block text-[11px] text-muted-foreground">
                {c.turns.length} message{c.turns.length === 1 ? "" : "s"} ·{" "}
                {new Date(c.at).toLocaleString("en-IN", CHAT_DATE_FORMAT)}
              </span>
            </button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => onDelete(c.id)}
              aria-label={`Delete chat: ${c.title}`}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What an empty chat shows: a greeting and tappable suggested questions. */
export function EmptyChat({
  tripName,
  prompts,
  onPick,
}: {
  tripName: string;
  prompts: readonly string[];
  onPick: (prompt: string) => void;
}) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-3 pt-4 text-center">
      <span className="grid size-14 place-items-center rounded-full border-2 border-ink bg-card shadow-btn">
        <AiIcon className="size-8" />
      </span>
      <div>
        <p className="font-heading text-lg font-bold">Ask anything about {tripName}</p>
        <p className="text-xs text-muted-foreground">
          Places and food at each stop, who owes what, budget, packing… Tap a suggestion or type
          below.
        </p>
      </div>
      <ul className="grid w-full gap-2 sm:grid-cols-2" aria-label="Suggested questions">
        {prompts.map((s) => (
          <li key={s}>
            <button
              onClick={() => onPick(s)}
              className="h-full w-full rounded-[10px] border-2 border-ink bg-card px-3 py-2 text-left text-xs font-semibold shadow-btn transition-transform duration-100 hover:-translate-y-px hover:bg-muted"
            >
              {s}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One message: the user's on the right as plain text, the AI's on the left rendered as Markdown. */
export function ChatBubble({ turn }: { turn: ChatTurn }) {
  const fromUser = turn.role === "user";
  return (
    <div className={cn("flex items-end gap-2", fromUser ? "justify-end" : "justify-start")}>
      {turn.role === "assistant" && (
        <span
          className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-ink bg-card"
          aria-label="AI"
        >
          <AiIcon className="size-[18px]" />
        </span>
      )}
      <div
        className={cn(
          "max-w-[85%] border-2 border-ink px-3 py-2 text-sm break-words",
          fromUser
            ? "rounded-[16px] rounded-br-[4px] bg-primary whitespace-pre-wrap text-primary-foreground"
            : "rounded-[16px] rounded-bl-[4px] bg-card",
        )}
      >
        {turn.role === "assistant" ? <Markdown text={turn.content} /> : turn.content}
      </div>
    </div>
  );
}

/** Placeholder bubble shown while the AI is answering. */
export function ThinkingBubble() {
  return (
    <div className="flex items-end gap-2">
      <span className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-ink bg-card">
        <AiIcon className="size-[18px]" />
      </span>
      <p className="flex items-center gap-2 rounded-[16px] rounded-bl-[4px] border-2 border-ink bg-card px-3 py-2 text-xs text-muted-foreground">
        <Spinner /> Thinking…
      </p>
    </div>
  );
}

/** The message box: "what the AI sees" info, a growing textarea (Enter sends, Shift+Enter breaks a line) and Send. */
export function AiComposer({
  text,
  onText,
  busy,
  inputRef,
  onSend,
}: {
  text: string;
  onText: (text: string) => void;
  busy: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onSend: (text: string) => void;
}) {
  return (
    <form
      className="border-t-2 border-ink p-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        onSend(text);
      }}
    >
      <div className="flex items-end gap-2">
        <Popover>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 shrink-0 rounded-full"
                aria-label="What the AI sees"
              />
            }
          >
            <Info />
          </PopoverTrigger>
          <PopoverContent side="top" align="start" className="text-xs leading-relaxed">
            Each question sends this trip&apos;s route, names, expenses and balances, your totals
            from other trips and the last {HISTORY_SENT} messages of this chat. No phone numbers,
            UPI IDs or group chat. Amounts come from the app, not the AI.
          </PopoverContent>
        </Popover>
        <label htmlFor="ai-q" className="sr-only">
          Ask the AI
        </label>
        <textarea
          id="ai-q"
          ref={inputRef}
          value={text}
          rows={1}
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onSend(text);
            }
          }}
          maxLength={MAX_QUESTION_CHARS}
          placeholder="Ask about your trip…"
          className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-[22px] border-2 border-ink bg-card px-4 py-2.5 text-sm [field-sizing:content] placeholder:text-muted-foreground"
        />
        <Button
          type="submit"
          size="icon"
          className="size-11 shrink-0 rounded-full"
          disabled={!text.trim() || busy}
          aria-label="Send question"
        >
          <ArrowUp />
        </Button>
      </div>
    </form>
  );
}
