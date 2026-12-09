"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** A photo in a chat message; tap to see it full size. */
export function ChatImage({ src, small }: { src: string; small?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="block overflow-hidden rounded-[8px] border-2 border-ink"
        aria-label="Open photo"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- small data URL stored in the message */}
        <img
          src={src}
          alt="Shared in chat"
          className={cn("w-auto object-cover", small ? "max-h-28" : "max-h-64")}
        />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="p-2 sm:max-w-3xl">
          <DialogTitle className="sr-only">Photo</DialogTitle>
          {/* eslint-disable-next-line @next/next/no-img-element -- small data URL stored in the message */}
          <img
            src={src}
            alt="Photo, full size"
            className="max-h-[80dvh] w-full rounded-[8px] object-contain"
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
