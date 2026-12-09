"use client";

import { useState } from "react";
import { toast } from "sonner";
import { BarChart3, Plus, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar } from "@/components/bits";
import { isBillMessage, isPollMessage, type Message } from "@/lib/domain";
import { sendMessage, type NewMessage } from "@/lib/db/chat-ops";
import { timeAgo } from "@/lib/time";
import { useTripCtx } from "./context";
import type { Conversation } from "./chat";
import { ChatImage } from "./chat-image";
import { PollCard, PollDialog } from "./chat-poll";
import { BillCard } from "./chat-bill";
import { BillDialog } from "./chat-bill-form";

/** The body of a chat message: text, photo, poll or bill. */
export function MessageCard({ m }: { m: Message }) {
  if (isPollMessage(m)) return <PollCard m={m} />;
  if (isBillMessage(m)) return <BillCard m={m} />;
  return (
    <div className="space-y-1.5">
      {m.image && <ChatImage src={m.image} />}
      {m.text && <p className="break-words whitespace-pre-wrap">{m.text}</p>}
    </div>
  );
}

/** "+" menu in the composer: polls anywhere, bills in group sections. */
export function ComposerExtras({
  conv,
  onSend,
}: {
  conv: Conversation;
  onSend: (m: NewMessage) => Promise<void>;
}) {
  const ctx = useTripCtx();
  const [poll, setPoll] = useState(false);
  const [bill, setBill] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button size="icon" variant="outline" aria-label="Post a poll or a bill" />}
        >
          <Plus />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className="min-w-48">
          <DropdownMenuItem onClick={() => setPoll(true)}>
            <BarChart3 /> Poll
          </DropdownMenuItem>
          {conv.target.scope === "group" && !ctx.closed && (
            <DropdownMenuItem onClick={() => setBill(true)}>
              <Receipt /> Bill: who had what
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <PollDialog open={poll} onOpenChange={setPoll} onSend={onSend} />
      <BillDialog open={bill} onOpenChange={setBill} onSend={onSend} />
    </>
  );
}

/* ------------------------------------------------------------------ comments on an expense */

/** A small comment thread under an expense ("was this the dinner with the extra dessert?"). Same chat system, section `exp:{id}`. */
export function ExpenseComments({ expenseId }: { expenseId: string }) {
  const ctx = useTripCtx();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const section = `exp:${expenseId}`;
  const list = ctx.messages.filter(
    (m) => m.scope === "group" && m.section === section && !m.deleted,
  );
  if (!ctx.me) return null;
  const me = ctx.me;
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await sendMessage(
        ctx.trip.id,
        { uid: ctx.actor.uid, memberId: me.id, name: me.name },
        { scope: "group", section },
        { kind: "text", text },
      );
      setText("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="space-y-2 rounded-[10px] border-2 border-ink p-3" aria-label="Comments">
      <p className="text-sm font-semibold">
        Comments {list.length > 0 && <span className="text-muted-foreground">({list.length})</span>}
      </p>
      {list.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Ask or note something about this expense. Everyone in the trip sees it.
        </p>
      )}
      <ul className="space-y-2">
        {list.map((m) => {
          const who = ctx.memberById.get(m.authorId);
          return (
            <li key={m.id} className="flex gap-2 text-sm">
              <Avatar name={m.authorName} color={who?.color ?? "var(--cat-other)"} size={24} />
              <div className="min-w-0 flex-1">
                <p className="text-xs">
                  <b>{m.authorName}</b>{" "}
                  <span className="text-muted-foreground">{timeAgo(m.at)}</span>
                </p>
                <p className="break-words whitespace-pre-wrap">{m.text}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          maxLength={500}
          placeholder="Add a comment"
          aria-label="Add a comment"
        />
        <Button onClick={send} disabled={busy || !text.trim()}>
          Post
        </Button>
      </div>
    </section>
  );
}
