"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { Message } from "@/lib/domain";
import type { NewMessage } from "@/lib/db/chat-ops";
import type { Conversation } from "./chat";

/** The body of a chat message: text, photo, poll or bill. */
export function MessageCard({ m }: { m: Message }) {
  return (
    <div className="space-y-1.5">
      {m.image && <ChatImage src={m.image} />}
      {m.text && <p className="break-words whitespace-pre-wrap">{m.text}</p>}
    </div>
  );
}

function ChatImage({ src }: { src: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className="block overflow-hidden rounded-[8px] border-2 border-ink" aria-label="Open photo">
        {/* eslint-disable-next-line @next/next/no-img-element -- small data URL stored in the message */}
        <img src={src} alt="Photo" className="max-h-64 w-auto object-cover" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="p-2 sm:max-w-3xl">
          <DialogTitle className="sr-only">Photo</DialogTitle>
          {/* eslint-disable-next-line @next/next/no-img-element -- small data URL stored in the message */}
          <img src={src} alt="Photo, full size" className="max-h-[80dvh] w-full rounded-[8px] object-contain" />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** "+" menu in the composer (polls and bills). */
export function ComposerExtras(_props: { conv: Conversation; onSend: (m: NewMessage) => Promise<void> }) {
  return null;
}
