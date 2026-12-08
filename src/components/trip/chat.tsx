"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Hash, ImagePlus, Lock, Menu, MessageCircle, MoreVertical, Pin, PinOff, Plus, Reply, Send, Trash2, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Avatar, EmptyState, Spinner } from "@/components/bits";
import { BUILTIN_SECTIONS, type Member, type Message } from "@/lib/domain";
import { createChannel, deleteMessage, sendMessage, setPinned, type Author, type NewMessage, type Target } from "@/lib/db/chat-ops";
import { compressImage } from "@/lib/image";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useTripCtx, type TripCtx } from "./context";
import { ComposerExtras, MessageCard } from "./chat-cards";

/* ------------------------------------------------------------------ conversations */

export interface Conversation {
  key: string; // "general" | channel id | "dm:{memberId}"
  label: string;
  emoji?: string;
  hint?: string;
  dmWith?: Member;
  target: Target;
}

export function conversations(ctx: TripCtx): { sections: Conversation[]; dms: Conversation[] } {
  const sections: Conversation[] = [
    ...BUILTIN_SECTIONS.map((s) => ({ key: s.id, label: s.name, emoji: s.emoji, hint: s.hint, target: { scope: "group", section: s.id } as Target })),
    ...ctx.channels.map((c) => ({ key: c.id, label: c.name, emoji: c.emoji, target: { scope: "group", section: c.id } as Target })),
  ];
  const dms: Conversation[] = ctx.members
    .filter((m) => m.uid && m.id !== ctx.me?.id)
    .map((m) => ({ key: `dm:${m.id}`, label: m.name, dmWith: m, target: { scope: "dm", withUid: m.uid! } as Target }));
  return { sections, dms };
}

export function messagesIn(ctx: TripCtx, c: Conversation): Message[] {
  if (c.target.scope === "group") {
    const section = c.target.section;
    return ctx.messages.filter((m) => m.scope === "group" && m.section === section);
  }
  const other = c.target.withUid;
  return ctx.messages.filter((m) => m.scope === "dm" && m.dmUids?.includes(other));
}

/* ------------------------------------------------------------------ read state (per device) */

const readKey = (tripId: string, me: string) => `tripsplit:chatRead:${tripId}:${me}`;
export function readMap(tripId: string, me: string): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(readKey(tripId, me)) ?? "{}");
  } catch {
    return {};
  }
}
function markRead(tripId: string, me: string, conv: string) {
  const m = readMap(tripId, me);
  m[conv] = Date.now();
  localStorage.setItem(readKey(tripId, me), JSON.stringify(m));
  window.dispatchEvent(new Event("tripsplit:chatread"));
}

/** Unread count per conversation (messages from others after I last opened it). */
export function useUnread(ctx: TripCtx) {
  const tripId = ctx.trip!.id;
  const me = ctx.me?.id ?? "";
  const [read, setRead] = useState<Record<string, number>>({});
  useEffect(() => {
    const load = () => setRead(readMap(tripId, me));
    load();
    window.addEventListener("tripsplit:chatread", load);
    return () => window.removeEventListener("tripsplit:chatread", load);
  }, [tripId, me]);
  const { sections, dms } = conversations(ctx);
  const counts = new Map<string, number>();
  for (const c of [...sections, ...dms]) {
    const since = read[c.key] ?? 0;
    counts.set(c.key, messagesIn(ctx, c).filter((m) => m.authorId !== me && m.at > since && !m.deleted).length);
  }
  return { counts, read };
}

/* ------------------------------------------------------------------ the tab */

export function ChatTab({ onMenu }: { onMenu?: () => void } = {}) {
  const ctx = useTripCtx();
  const router = useRouter();
  const params = useSearchParams();
  const trip = ctx.trip!;
  const { sections, dms } = conversations(ctx);
  const all = [...sections, ...dms];
  const requested = params.get("c");
  const active = all.find((c) => c.key === requested) ?? null;
  const { counts } = useUnread(ctx);
  const [newSection, setNewSection] = useState(false);
  const [pendingReply, setPendingReply] = useState<Message["replyTo"]>(null);

  const open = (key: string | null, reply: Message["replyTo"] = null) => {
    setPendingReply(reply);
    router.replace(`/trip/${trip.id}?tab=chat${key ? `&c=${encodeURIComponent(key)}` : ""}`, { scroll: false });
  };
  // Desktop shows #general when nothing is picked; phones show the list first.
  const desktopActive = active ?? sections[0];

  if (!ctx.me) return <EmptyState icon={MessageCircle} title="Join the trip to chat">Only trip members can read and send messages.</EmptyState>;

  return (
    // Phones: the chat fills the whole screen like a messenger app (the trip's sections are behind the
    // top-left menu on the list, and Back on a conversation). Larger screens: a panel inside the page.
    <div
      className="fixed inset-0 z-40 grid h-dvh grid-cols-1 overflow-hidden bg-card pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] md:static md:z-auto md:h-[calc(100dvh-112px)] md:min-h-[420px] md:grid-cols-[250px_minmax(0,1fr)] md:rounded-[12px] md:border-2 md:border-ink md:p-0 md:shadow-card"
      data-testid="group-chat"
    >
      <aside className={cn("flex min-h-0 flex-col border-ink md:border-r-2", active && "hidden md:flex")} aria-label="Chats">
        {onMenu && (
          <div className="flex items-center gap-2.5 border-b-2 border-ink px-3 py-2.5 md:hidden">
            <Button variant="outline" size="icon" onClick={onMenu} aria-label="Trip menu">
              <Menu />
            </Button>
            <p className="min-w-0 flex-1 truncate font-heading text-lg font-bold">Group chat</p>
          </div>
        )}
        <ConversationList sections={sections} dms={dms} activeKey={desktopActive.key} counts={counts} onOpen={(k) => open(k)} onNewSection={() => setNewSection(true)} />
      </aside>
      <section className={cn("min-h-0 flex-col", active ? "flex" : "hidden md:flex")} aria-label="Conversation">
        <ConversationView key={desktopActive.key} conv={desktopActive} onBack={() => open(null)} onOpen={open} initialReply={pendingReply} />
      </section>
      <NewSectionDialog open={newSection} onOpenChange={setNewSection} onCreated={(id) => open(id)} />
    </div>
  );
}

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
  const Row = ({ c }: { c: Conversation }) => {
    const n = counts.get(c.key) ?? 0;
    return (
      <li>
        <button
          onClick={() => onOpen(c.key)}
          aria-current={activeKey === c.key ? "true" : undefined}
          className={cn("flex h-11 w-full items-center gap-2.5 rounded-[8px] px-2.5 text-left text-sm", activeKey === c.key ? "md:bg-sidebar-accent md:font-semibold md:text-sidebar-accent-foreground" : "hover:bg-muted")}
        >
          {c.dmWith ? <Avatar name={c.dmWith.name} color={c.dmWith.color} size={26} /> : <span className="grid size-[26px] place-items-center text-base" aria-hidden>{c.emoji}</span>}
          <span className={cn("min-w-0 flex-1 truncate", n > 0 && "font-bold")}>{c.dmWith ? c.label : `#${c.label}`}</span>
          {n > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-foreground tabular" aria-label={`${n} unread`}>{n}</span>}
        </button>
      </li>
    );
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
      <div className="flex items-center justify-between px-1 pb-1">
        <p className="eyebrow">Group sections</p>
        <Button size="icon-sm" variant="ghost" onClick={onNewSection} aria-label="Add a section">
          <Plus />
        </Button>
      </div>
      <ul className="space-y-0.5">
        {sections.map((c) => (
          <Row key={c.key} c={c} />
        ))}
      </ul>
      <p className="eyebrow mt-4 flex items-center gap-1.5 px-1 pb-1">
        <Lock className="size-3" /> Private chats
      </p>
      {dms.length === 0 ? (
        <p className="px-1 text-xs text-muted-foreground">Private chats appear when others join with the app.</p>
      ) : (
        <ul className="space-y-0.5">
          {dms.map((c) => (
            <Row key={c.key} c={c} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ConversationView({ conv, onBack, onOpen, initialReply }: { conv: Conversation; onBack: () => void; onOpen: (k: string, reply?: Message["replyTo"]) => void; initialReply: Message["replyTo"] }) {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
  const me = ctx.me!;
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
    await sendMessage(trip.id, author, conv.target, { ...m, replyTo: reply });
    setReply(null);
  };

  return (
    <>
      <header className="flex items-center gap-2 border-b-2 border-ink px-3 py-2.5">
        <Button size="icon-sm" variant="ghost" className="md:hidden" onClick={onBack} aria-label="Back to chats">
          <ArrowLeft />
        </Button>
        {conv.dmWith ? <Avatar name={conv.dmWith.name} color={conv.dmWith.color} size={32} /> : <span className="text-xl" aria-hidden>{conv.emoji}</span>}
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-heading text-base font-bold">{conv.dmWith ? conv.label : `#${conv.label}`}</h2>
          <p className="truncate text-[11px] text-muted-foreground">{conv.dmWith ? `Private · only you and ${conv.dmWith.name} can see this` : (conv.hint ?? "Group section · everyone in the trip")}</p>
        </div>
      </header>
      {pinned && (
        <button
          className="flex items-center gap-2 border-b-2 border-ink bg-primary/15 px-3 py-2 text-left text-xs"
          onClick={() => document.getElementById(`msg-${pinned.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" })}
        >
          <Pin className="size-3.5 shrink-0 text-primary-text" />
          <span className="min-w-0 flex-1 truncate">
            <b>{pinned.authorName}:</b> {snippet(pinned)}
          </span>
        </button>
      )}
      <ol className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-4" aria-label="Messages" aria-live="polite">
        {list.length === 0 && (
          <li className="py-10 text-center text-sm text-muted-foreground">
            {conv.dmWith ? `Say hi to ${conv.dmWith.name}. Only the two of you can read this.` : "No messages yet. Post a note, a photo, a poll or a bill."}
          </li>
        )}
        {list.map((m, i) => (
          <MessageRow key={m.id} m={m} prev={list[i - 1]} conv={conv} onReply={() => setReply(replyRef(m, conv))} onOpen={onOpen} />
        ))}
        <li ref={endRef} aria-hidden="true" />
      </ol>
      <Composer conv={conv} reply={reply} onCancelReply={() => setReply(null)} onSend={send} />
    </>
  );
}

export function snippet(m: Message): string {
  if (m.deleted) return "Message deleted";
  if (m.kind === "poll") return `📊 ${m.poll?.question ?? "Poll"}`;
  if (m.kind === "bill") return `🧾 ${m.bill?.title ?? "Bill"}`;
  if (m.kind === "image") return m.text ? `📷 ${m.text}` : "📷 Photo";
  return (m.text ?? "").slice(0, 80);
}

const replyRef = (m: Message, conv: Conversation): Message["replyTo"] => ({ id: m.id, authorName: m.authorName, snippet: snippet(m), scope: conv.target.scope });

function MessageRow({ m, prev, conv, onReply, onOpen }: { m: Message; prev?: Message; conv: Conversation; onReply: () => void; onOpen: (k: string, reply?: Message["replyTo"]) => void }) {
  const ctx = useTripCtx();
  const mine = m.authorId === ctx.me?.id;
  const author = ctx.memberById.get(m.authorId);
  const grouped = prev && prev.authorId === m.authorId && m.at - prev.at < 5 * 60_000 && !m.replyTo;
  const canDm = !mine && conv.target.scope === "group" && !!author?.uid;
  const tz = ctx.trip!.timeZone;

  return (
    <li id={`msg-${m.id}`} className={cn("group flex gap-2", mine && "flex-row-reverse")}>
      <div className="w-8 shrink-0">
        {!grouped && !mine && (
          <button onClick={() => canDm && onOpen(`dm:${m.authorId}`)} disabled={!canDm} aria-label={canDm ? `Message ${m.authorName} privately` : m.authorName}>
            <Avatar name={m.authorName} color={author?.color ?? "var(--cat-other)"} size={32} />
          </button>
        )}
      </div>
      <div className={cn("flex max-w-[85%] min-w-0 flex-col gap-1 sm:max-w-[75%]", mine && "items-end")}>
        {!grouped && (
          <p className={cn("flex items-baseline gap-1.5 px-1 text-[11px] text-muted-foreground", mine && "flex-row-reverse")}>
            {canDm ? (
              <button className="font-semibold text-foreground hover:underline" onClick={() => onOpen(`dm:${m.authorId}`)} title={`Message ${m.authorName} privately`}>
                {m.authorName}
              </button>
            ) : (
              <span className="font-semibold text-foreground">{mine ? "You" : m.authorName}</span>
            )}
            <time dateTime={new Date(m.at).toISOString()}>{formatDateTime(m.at, tz, { hour: "numeric", minute: "2-digit", day: "numeric", month: "short" })}</time>
            {m.pinned && <Pin className="size-3 text-primary-text" aria-label="Pinned" />}
          </p>
        )}
        <div className={cn("flex items-start gap-1", mine && "flex-row-reverse")}>
          <div className={cn("min-w-0 rounded-[12px] border-2 border-ink px-3 py-2 text-sm", mine ? "rounded-tr-[4px] bg-primary/20" : "rounded-tl-[4px] bg-muted/50", m.deleted && "border-dashed bg-transparent text-muted-foreground italic")}>
            {m.replyTo && !m.deleted && (
              <button
                className="mb-1.5 block w-full rounded-[6px] border-l-4 border-primary bg-background/60 px-2 py-1 text-left text-xs"
                onClick={() => document.getElementById(`msg-${m.replyTo!.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" })}
              >
                <span className="font-semibold">{m.replyTo.authorName}</span>
                {m.replyTo.scope === "group" && conv.target.scope === "dm" && <span className="text-muted-foreground"> · from the group</span>}
                <span className="block truncate text-muted-foreground">{m.replyTo.snippet}</span>
              </button>
            )}
            {m.deleted ? "This message was deleted" : <MessageCard m={m} />}
          </div>
          {!m.deleted && <MessageMenu m={m} mine={mine} canDm={canDm} onReply={onReply} onReplyPrivately={() => onOpen(`dm:${m.authorId}`, replyRef(m, conv))} group={conv.target.scope === "group"} />}
        </div>
      </div>
    </li>
  );
}

function MessageMenu({ m, mine, canDm, group, onReply, onReplyPrivately }: { m: Message; mine: boolean; canDm: boolean; group: boolean; onReply: () => void; onReplyPrivately: () => void }) {
  const ctx = useTripCtx();
  const tripId = ctx.trip!.id;
  const run = (p: Promise<unknown>) => p.catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button size="icon-xs" variant="ghost" className="mt-1 opacity-60 group-hover:opacity-100 focus-visible:opacity-100" aria-label={`Actions for ${m.authorName}'s message`}>
            <MoreVertical />
          </Button>
        }
      />
      <DropdownMenuContent align={mine ? "end" : "start"} className="min-w-44">
        <DropdownMenuItem onClick={onReply}>
          <Reply /> Reply
        </DropdownMenuItem>
        {canDm && (
          <DropdownMenuItem onClick={onReplyPrivately}>
            <UserRound /> Reply privately
          </DropdownMenuItem>
        )}
        {group && (mine || ctx.isAdmin) && (
          <DropdownMenuItem onClick={() => run(setPinned(tripId, m.id, !m.pinned))}>
            {m.pinned ? <PinOff /> : <Pin />} {m.pinned ? "Unpin" : "Pin to top"}
          </DropdownMenuItem>
        )}
        {(mine || (ctx.isAdmin && group)) && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => run(deleteMessage(tripId, m.id))}>
              <Trash2 /> Delete
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Composer({ conv, reply, onCancelReply, onSend }: { conv: Conversation; reply: Message["replyTo"]; onCancelReply: () => void; onSend: (m: NewMessage) => Promise<void> }) {
  const [text, setText] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (reply) inputRef.current?.focus();
  }, [reply]);

  const submit = async () => {
    if (!text.trim() && !image) return;
    setBusy(true);
    try {
      await onSend(image ? { kind: "image", image, text } : { kind: "text", text });
      setText("");
      setImage(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const pick = async (f: File | undefined) => {
    if (!f) return;
    try {
      setImage(await compressImage(f));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="space-y-2 border-t-2 border-ink p-2.5">
      {reply && (
        <div className="flex items-center gap-2 rounded-[8px] border-l-4 border-primary bg-muted/60 px-2.5 py-1.5 text-xs">
          <Reply className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate">
            Replying to <b>{reply.authorName}</b>: {reply.snippet}
          </span>
          <Button size="icon-xs" variant="ghost" onClick={onCancelReply} aria-label="Cancel reply">
            <X />
          </Button>
        </div>
      )}
      {image && (
        <div className="relative w-fit">
          {/* eslint-disable-next-line @next/next/no-img-element -- data URL preview */}
          <img src={image} alt="Photo to send" className="max-h-32 rounded-[8px] border-2 border-ink" />
          <Button size="icon-xs" variant="outline" className="absolute -top-2 -right-2" onClick={() => setImage(null)} aria-label="Remove photo">
            <X />
          </Button>
        </div>
      )}
      <div className="flex items-end gap-1.5">
        <ComposerExtras conv={conv} onSend={onSend} />
        <Button size="icon" variant="ghost" onClick={() => fileRef.current?.click()} aria-label="Send a photo">
          <ImagePlus />
        </Button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0]).finally(() => (e.target.value = ""))} />
        <textarea
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={1}
          maxLength={2000}
          placeholder={conv.dmWith ? `Message ${conv.dmWith.name} privately` : `Message #${conv.label}`}
          aria-label="Message"
          className="max-h-32 min-h-10 flex-1 resize-none rounded-[8px] border-2 border-input bg-card px-3 py-2 text-sm field-sizing-content placeholder:text-muted-foreground"
        />
        <Button size="icon" onClick={submit} disabled={busy || (!text.trim() && !image)} aria-label="Send">
          {busy ? <Spinner /> : <Send />}
        </Button>
      </div>
    </div>
  );
}

const EMOJIS = ["📌", "🍜", "🎟️", "🏨", "🚗", "📸", "🛍️", "🎉"];

function NewSectionDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (id: string) => void }) {
  const ctx = useTripCtx();
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState(EMOJIS[0]);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const id = await createChannel(ctx.trip!.id, ctx.actor.uid, name, emoji);
      toast.success(`#${name.trim().toLowerCase().replace(/\s+/g, "-")} created`);
      setName("");
      onOpenChange(false);
      onCreated(id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Hash className="size-5" /> New section
          </DialogTitle>
          <DialogDescription>A space for one topic, like food spots, tickets or photos. Everyone in the trip can see it.</DialogDescription>
        </DialogHeader>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder="e.g. food-spots" aria-label="Section name" onKeyDown={(e) => e.key === "Enter" && name.trim() && submit()} />
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Icon">
          {EMOJIS.map((e) => (
            <button key={e} role="radio" aria-checked={emoji === e} onClick={() => setEmoji(e)} className={cn("grid size-9 place-items-center rounded-[8px] border-2 text-lg", emoji === e ? "border-ink bg-primary/30" : "border-transparent hover:bg-muted")}>
              {e}
            </button>
          ))}
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={busy || !name.trim()}>
            <Plus /> Create section
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
