"use client";

import type { Conversation } from "./chat";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Hash, ImagePlus, Plus, Reply, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/bits";
import { type Message } from "@/lib/domain";
import { createChannel, type NewMessage } from "@/lib/db/chat-ops";
import { compressImage } from "@/lib/image";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";
import { ComposerExtras } from "./chat-cards";

/* ------------------------------------------------------------------ conversations */

export function Composer({
  conv,
  reply,
  onCancelReply,
  onSend,
}: {
  conv: Conversation;
  reply: Message["replyTo"];
  onCancelReply: () => void;
  onSend: (m: NewMessage) => Promise<void>;
}) {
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
          <img
            src={image}
            alt="Attachment preview, not sent yet"
            className="max-h-32 rounded-[8px] border-2 border-ink"
          />
          <Button
            size="icon-xs"
            variant="outline"
            className="absolute -top-2 -right-2"
            onClick={() => setImage(null)}
            aria-label="Remove photo"
          >
            <X />
          </Button>
        </div>
      )}
      <div className="flex items-end gap-1.5">
        <ComposerExtras conv={conv} onSend={onSend} />
        <Button
          size="icon"
          variant="ghost"
          onClick={() => fileRef.current?.click()}
          aria-label="Send a photo"
        >
          <ImagePlus />
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => pick(e.target.files?.[0]).finally(() => (e.target.value = ""))}
        />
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
          placeholder={
            conv.dmWith ? `Message ${conv.dmWith.name} privately` : `Message #${conv.label}`
          }
          aria-label="Message"
          className="max-h-32 min-h-10 flex-1 resize-none rounded-[8px] border-2 border-input bg-card px-3 py-2 text-sm field-sizing-content placeholder:text-muted-foreground"
        />
        <Button
          size="icon"
          onClick={submit}
          disabled={busy || (!text.trim() && !image)}
          aria-label="Send"
        >
          {busy ? <Spinner /> : <Send />}
        </Button>
      </div>
    </div>
  );
}

export const EMOJIS = ["📌", "🍜", "🎟️", "🏨", "🚗", "📸", "🛍️", "🎉"];

export function NewSectionDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreated: (id: string) => void;
}) {
  const ctx = useTripCtx();
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState(EMOJIS[0] ?? "📌");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const id = await createChannel(ctx.trip.id, ctx.actor.uid, name, emoji);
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
          <DialogDescription>
            A space for one topic, like food spots, tickets or photos. Everyone in the trip can see
            it.
          </DialogDescription>
        </DialogHeader>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={30}
          placeholder="e.g. food-spots"
          aria-label="Section name"
          onKeyDown={(e) => e.key === "Enter" && name.trim() && submit()}
        />
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Icon">
          {EMOJIS.map((e) => (
            <button
              key={e}
              role="radio"
              aria-checked={emoji === e}
              onClick={() => setEmoji(e)}
              className={cn(
                "grid size-9 place-items-center rounded-[8px] border-2 text-lg",
                emoji === e ? "border-ink bg-primary/30" : "border-transparent hover:bg-muted",
              )}
            >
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
