"use client";

import { toast } from "sonner";
import { MoreVertical, Pin, PinOff, Reply, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar } from "@/components/bits";
import type { Message } from "@/lib/domain";
import { deleteMessage, setPinned } from "@/lib/db/chat-ops";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";
import { MessageCard } from "./chat-cards";
import { replyRef, scrollToMessage, type Conversation } from "./chat-model";

/** Messages from the same person this close together share one name and avatar. */
const GROUP_WINDOW_MS = 5 * 60_000;
const TIME_FORMAT: Intl.DateTimeFormatOptions = {
  hour: "numeric",
  minute: "2-digit",
  day: "numeric",
  month: "short",
};

/** One chat message: avatar, name and time (unless grouped with the previous one), bubble and actions menu. */
export function MessageRow({
  m: message,
  prev,
  conv,
  onReply,
  onOpen,
}: {
  m: Message;
  prev?: Message;
  conv: Conversation;
  onReply: () => void;
  onOpen: (k: string, reply?: Message["replyTo"]) => void;
}) {
  const ctx = useTripCtx();
  const mine = message.authorId === ctx.me?.id;
  const author = ctx.memberById.get(message.authorId);
  const grouped =
    prev &&
    prev.authorId === message.authorId &&
    message.at - prev.at < GROUP_WINDOW_MS &&
    !message.replyTo;
  const canDm = !mine && conv.target.scope === "group" && !!author?.uid;
  const openPrivateChat = () => onOpen(`dm:${message.authorId}`);

  return (
    <li id={`msg-${message.id}`} className={cn("group flex gap-2", mine && "flex-row-reverse")}>
      <div className="w-8 shrink-0">
        {!grouped && !mine && (
          <button
            onClick={() => canDm && openPrivateChat()}
            disabled={!canDm}
            aria-label={canDm ? `Message ${message.authorName} privately` : message.authorName}
          >
            <Avatar
              name={message.authorName}
              color={author?.color ?? "var(--cat-other)"}
              size={32}
            />
          </button>
        )}
      </div>
      <div
        className={cn(
          "flex max-w-[85%] min-w-0 flex-col gap-1 sm:max-w-[75%]",
          mine && "items-end",
        )}
      >
        {!grouped && (
          <MessageByline
            message={message}
            mine={mine}
            canDm={canDm}
            onOpenPrivateChat={openPrivateChat}
          />
        )}
        <div className={cn("flex items-start gap-1", mine && "flex-row-reverse")}>
          <MessageBubble message={message} mine={mine} conv={conv} />
          {!message.deleted && (
            <MessageMenu
              m={message}
              mine={mine}
              canDm={canDm}
              onReply={onReply}
              onReplyPrivately={() => onOpen(`dm:${message.authorId}`, replyRef(message, conv))}
              group={conv.target.scope === "group"}
            />
          )}
        </div>
      </div>
    </li>
  );
}

/** The message body in its bubble, with the quoted reply on top; deleted messages show a placeholder. */
function MessageBubble({
  message,
  mine,
  conv,
}: {
  message: Message;
  mine: boolean;
  conv: Conversation;
}) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-[12px] border-2 border-ink px-3 py-2 text-sm",
        mine ? "rounded-tr-[4px] bg-primary/20" : "rounded-tl-[4px] bg-muted/50",
        message.deleted && "border-dashed bg-transparent text-muted-foreground italic",
      )}
    >
      {message.replyTo && !message.deleted && (
        <QuotedReply
          reply={message.replyTo}
          fromGroup={message.replyTo.scope === "group" && conv.target.scope === "dm"}
        />
      )}
      {message.deleted ? "This message was deleted" : <MessageCard m={message} />}
    </div>
  );
}

/** Author name, time and pin marker above a message bubble. */
function MessageByline({
  message,
  mine,
  canDm,
  onOpenPrivateChat,
}: {
  message: Message;
  mine: boolean;
  canDm: boolean;
  onOpenPrivateChat: () => void;
}) {
  const ctx = useTripCtx();
  return (
    <p
      className={cn(
        "flex items-baseline gap-1.5 px-1 text-[11px] text-muted-foreground",
        mine && "flex-row-reverse",
      )}
    >
      {canDm ? (
        <button
          className="font-semibold text-foreground hover:underline"
          onClick={onOpenPrivateChat}
          title={`Message ${message.authorName} privately`}
        >
          {message.authorName}
        </button>
      ) : (
        <span className="font-semibold text-foreground">{mine ? "You" : message.authorName}</span>
      )}
      <time dateTime={new Date(message.at).toISOString()}>
        {formatDateTime(message.at, ctx.trip.timeZone, TIME_FORMAT)}
      </time>
      {message.pinned && <Pin className="size-3 text-primary-text" aria-label="Pinned" />}
    </p>
  );
}

/** The quoted message at the top of a reply; tapping it scrolls to the original. */
function QuotedReply({
  reply,
  fromGroup,
}: {
  reply: NonNullable<Message["replyTo"]>;
  fromGroup: boolean;
}) {
  return (
    <button
      className="mb-1.5 block w-full rounded-[6px] border-l-4 border-primary bg-background/60 px-2 py-1 text-left text-xs"
      onClick={() => scrollToMessage(reply.id)}
    >
      <span className="font-semibold">{reply.authorName}</span>
      {fromGroup && <span className="text-muted-foreground"> · from the group</span>}
      <span className="block truncate text-muted-foreground">{reply.snippet}</span>
    </button>
  );
}

/** Per-message actions: reply, reply privately, pin and delete (who can do what depends on authorship and admin rights). */
function MessageMenu({
  m,
  mine,
  canDm,
  group,
  onReply,
  onReplyPrivately,
}: {
  m: Message;
  mine: boolean;
  canDm: boolean;
  group: boolean;
  onReply: () => void;
  onReplyPrivately: () => void;
}) {
  const ctx = useTripCtx();
  const tripId = ctx.trip.id;
  const run = (action: Promise<unknown>) =>
    action.catch((error) => toast.error(error instanceof Error ? error.message : String(error)));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            size="icon-xs"
            variant="ghost"
            className="mt-1 opacity-60 group-hover:opacity-100 focus-visible:opacity-100"
            aria-label={`Actions for ${m.authorName}'s message`}
          >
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
            <DropdownMenuItem
              variant="destructive"
              onClick={() => run(deleteMessage(tripId, m.id))}
            >
              <Trash2 /> Delete
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
