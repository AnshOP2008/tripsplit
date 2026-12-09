"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Lock, Menu, MessageCircle, Pin, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, EmptyState } from "@/components/bits";
import type { Member, Message } from "@/lib/domain";
import { sendMessage, type Author, type NewMessage } from "@/lib/db/chat-ops";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";
import { Composer, NewSectionDialog } from "./chat-composer";
import { MessageRow } from "./chat-message";
import {
  conversations,
  markRead,
  messagesIn,
  replyRef,
  scrollToMessage,
  snippet,
  useUnread,
  type Conversation,
} from "./chat-model";

export {
  conversations,
  messagesIn,
  readMap,
  snippet,
  useUnread,
  type Conversation,
} from "./chat-model";

type OpenConversation = (key: string, reply?: Message["replyTo"]) => void;

/** Size of the avatar or emoji next to a conversation in the list. */
const LIST_ICON_SIZE = 26;
/** Size of the avatar in a conversation's header. */
const HEADER_AVATAR_SIZE = 32;

/* ------------------------------------------------------------------ the tab */

/** The trip's group chat: the conversation list and the open conversation (full screen on phones). */
export function ChatTab({ onMenu }: { onMenu?: () => void } = {}) {
  const ctx = useTripCtx();
  const router = useRouter();
  const params = useSearchParams();
  const trip = ctx.trip;
  const { sections, dms } = conversations(ctx);
  const all = [...sections, ...dms];
  const requested = params.get("c");
  const active = all.find((c) => c.key === requested) ?? null;
  const { counts } = useUnread(ctx);
  const [newSection, setNewSection] = useState(false);
  const [pendingReply, setPendingReply] = useState<Message["replyTo"]>(null);

  const open = (key: string | null, reply: Message["replyTo"] = null) => {
    setPendingReply(reply);
    router.replace(`/trip/${trip.id}?tab=chat${key ? `&c=${encodeURIComponent(key)}` : ""}`, {
      scroll: false,
    });
  };
  // Desktop shows #general when nothing is picked; phones show the list first.
  const desktopActive = active ?? sections[0];

  if (!ctx.me) {
    return (
      <EmptyState icon={MessageCircle} title="Join the trip to chat">
        Only trip members can read and send messages.
      </EmptyState>
    );
  }

  return (
    // Phones: the chat fills the whole screen like a messenger app (the trip's sections are behind the
    // top-left menu on the list, and Back on a conversation). Larger screens: a panel inside the page.
    <div
      className="fixed inset-0 z-40 grid h-dvh grid-cols-1 overflow-hidden bg-card pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] md:static md:z-auto md:h-[calc(100dvh-112px)] md:min-h-[420px] md:grid-cols-[250px_minmax(0,1fr)] md:rounded-[12px] md:border-2 md:border-ink md:p-0 md:shadow-card"
      data-testid="group-chat"
    >
      <aside
        className={cn("flex min-h-0 flex-col border-ink md:border-r-2", active && "hidden md:flex")}
        aria-label="Chats"
      >
        {onMenu && (
          <div className="flex items-center gap-2.5 border-b-2 border-ink px-3 py-2.5 md:hidden">
            <Button variant="outline" size="icon" onClick={onMenu} aria-label="Trip menu">
              <Menu />
            </Button>
            <p className="min-w-0 flex-1 truncate font-heading text-lg font-bold">Group chat</p>
          </div>
        )}
        <ConversationList
          sections={sections}
          dms={dms}
          activeKey={desktopActive?.key ?? ""}
          counts={counts}
          onOpen={(k) => open(k)}
          onNewSection={() => setNewSection(true)}
        />
      </aside>
      <section
        className={cn("min-h-0 flex-col", active ? "flex" : "hidden md:flex")}
        aria-label="Conversation"
      >
        {ctx.me && desktopActive && (
          <ConversationView
            key={desktopActive.key}
            me={ctx.me}
            conv={desktopActive}
            onBack={() => open(null)}
            onOpen={open}
            initialReply={pendingReply}
          />
        )}
      </section>
      <NewSectionDialog
        open={newSection}
        onOpenChange={setNewSection}
        onCreated={(id) => open(id)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ conversation list */

function ConversationList({
  sections,
  dms,
  activeKey,
  counts,
  onOpen,
  onNewSection,
}: {
  sections: Conversation[];
  dms: Conversation[];
  activeKey: string;
  counts: Map<string, number>;
  onOpen: (k: string) => void;
  onNewSection: () => void;
}) {
  const row = (c: Conversation) => (
    <ConversationRow
      key={c.key}
      c={c}
      unread={counts.get(c.key) ?? 0}
      active={activeKey === c.key}
      onOpen={onOpen}
    />
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
      <div className="flex items-center justify-between px-1 pb-1">
        <p className="eyebrow">Group sections</p>
        <Button size="icon-sm" variant="ghost" onClick={onNewSection} aria-label="Add a section">
          <Plus />
        </Button>
      </div>
      <ul className="space-y-0.5">{sections.map(row)}</ul>
      <p className="eyebrow mt-4 flex items-center gap-1.5 px-1 pb-1">
        <Lock className="size-3" /> Private chats
      </p>
      {dms.length === 0 ? (
        <p className="px-1 text-xs text-muted-foreground">
          Private chats appear when others join with the app.
        </p>
      ) : (
        <ul className="space-y-0.5">{dms.map(row)}</ul>
      )}
    </div>
  );
}

/** One conversation in the list, with its unread badge. */
function ConversationRow({
  c,
  unread: n,
  active,
  onOpen,
}: {
  c: Conversation;
  unread: number;
  active: boolean;
  onOpen: (k: string) => void;
}) {
  return (
    <li>
      <button
        onClick={() => onOpen(c.key)}
        aria-current={active ? "true" : undefined}
        className={cn(
          "flex h-11 w-full items-center gap-2.5 rounded-[8px] px-2.5 text-left text-sm",
          active
            ? "md:bg-sidebar-accent md:font-semibold md:text-sidebar-accent-foreground"
            : "hover:bg-muted",
        )}
      >
        {c.dmWith ? (
          <Avatar name={c.dmWith.name} color={c.dmWith.color} size={LIST_ICON_SIZE} />
        ) : (
          <span className="grid size-[26px] place-items-center text-base" aria-hidden>
            {c.emoji}
          </span>
        )}
        <span className={cn("min-w-0 flex-1 truncate", n > 0 && "font-bold")}>
          {c.dmWith ? c.label : `#${c.label}`}
        </span>
        {n > 0 && (
          <span
            className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-foreground tabular"
            aria-label={`${n} unread`}
          >
            {n}
          </span>
        )}
      </button>
    </li>
  );
}

/* ------------------------------------------------------------------ open conversation */

function ConversationView({
  me,
  conv,
  onBack,
  onOpen,
  initialReply,
}: {
  /** The signed-in member; only members see the chat. */
  me: Member;
  conv: Conversation;
  onBack: () => void;
  onOpen: OpenConversation;
  initialReply: Message["replyTo"];
}) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const list = messagesIn(ctx, conv);
  const pinned = list.filter((m) => m.pinned && !m.deleted).at(-1);
  const [reply, setReply] = useState<Message["replyTo"]>(initialReply);
  const endRef = useRef<HTMLLIElement>(null);
  const author: Author = { uid: ctx.actor.uid, memberId: me.id, name: me.name };

  // Mark as read while it's open, and keep the newest message in view.
  const last = list.at(-1)?.id;
  useEffect(() => {
    markRead(trip.id, me.id, conv.key);
    endRef.current?.scrollIntoView({ block: "end" });
  }, [trip.id, me.id, conv.key, last]);

  const send = async (m: NewMessage) => {
    await sendMessage(trip.id, author, conv.target, {
      ...m,
      ...(reply !== undefined && { replyTo: reply }),
    });
    setReply(null);
  };

  return (
    <>
      <ConversationHeader conv={conv} onBack={onBack} />
      {pinned && (
        <button
          className="flex items-center gap-2 border-b-2 border-ink bg-primary/15 px-3 py-2 text-left text-xs"
          onClick={() => scrollToMessage(pinned.id)}
        >
          <Pin className="size-3.5 shrink-0 text-primary-text" />
          <span className="min-w-0 flex-1 truncate">
            <b>{pinned.authorName}:</b> {snippet(pinned)}
          </span>
        </button>
      )}
      <ol
        className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-4"
        aria-label="Messages"
        aria-live="polite"
      >
        {list.length === 0 && (
          <li className="py-10 text-center text-sm text-muted-foreground">
            {conv.dmWith
              ? `Say hi to ${conv.dmWith.name}. Only the two of you can read this.`
              : "No messages yet. Post a note, a photo, a poll or a bill."}
          </li>
        )}
        {list.map((message, index) => {
          const previous = list[index - 1];
          return (
            <MessageRow
              key={message.id}
              m={message}
              {...(previous !== undefined && { prev: previous })}
              conv={conv}
              onReply={() => setReply(replyRef(message, conv))}
              onOpen={onOpen}
            />
          );
        })}
        <li ref={endRef} aria-hidden="true" />
      </ol>
      <Composer conv={conv} reply={reply} onCancelReply={() => setReply(null)} onSend={send} />
    </>
  );
}

/** Title bar of the open conversation, with Back on phones. */
function ConversationHeader({ conv, onBack }: { conv: Conversation; onBack: () => void }) {
  return (
    <header className="flex items-center gap-2 border-b-2 border-ink px-3 py-2.5">
      <Button
        size="icon-sm"
        variant="ghost"
        className="md:hidden"
        onClick={onBack}
        aria-label="Back to chats"
      >
        <ArrowLeft />
      </Button>
      {conv.dmWith ? (
        <Avatar name={conv.dmWith.name} color={conv.dmWith.color} size={HEADER_AVATAR_SIZE} />
      ) : (
        <span className="text-xl" aria-hidden>
          {conv.emoji}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-heading text-base font-bold">
          {conv.dmWith ? conv.label : `#${conv.label}`}
        </h2>
        <p className="truncate text-[11px] text-muted-foreground">
          {conv.dmWith
            ? `Private · only you and ${conv.dmWith.name} can see this`
            : (conv.hint ?? "Group section · everyone in the trip")}
        </p>
      </div>
    </header>
  );
}
