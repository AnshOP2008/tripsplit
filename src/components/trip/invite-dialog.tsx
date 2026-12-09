"use client";

import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { Copy, Link2, Lock, MessageCircle, Share2, ShieldCheck, Users } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Trip } from "@/lib/domain";
import { useTripCtx } from "./context";

export function inviteUrl(code: string) {
  return typeof window === "undefined" ? `/join/${code}` : `${window.location.origin}/join/${code}`;
}

async function copy(v: string, what: string) {
  try {
    await navigator.clipboard.writeText(v);
    toast.success(`${what} copied`);
  } catch {
    toast.error("Couldn't copy. Select and copy it manually.");
  }
}

const POLICY = {
  open: { icon: Users, text: "Anyone with the link can join right away." },
  approval: { icon: ShieldCheck, text: "People can request to join; an admin approves each one." },
  locked: { icon: Lock, text: "Joining is locked. An admin can unlock it in People & settings." },
};

/** The invite block: QR code + link + copy/share + join code. Used everywhere the link is shared. */
export function InviteBlock({ trip, layout = "row" }: { trip: Trip; layout?: "row" | "stack" }) {
  const url = inviteUrl(trip.joinCode);
  const text = `Join our trip “${trip.name}” on TripSplit: ${url} (code ${trip.joinCode})`;
  const shortUrl = url.replace(/^https?:\/\//, "");
  return (
    <div
      className={cn(
        "flex gap-4",
        layout === "stack"
          ? "flex-col items-center"
          : "flex-col items-center sm:flex-row sm:items-start",
      )}
    >
      <div className="shrink-0 rounded-[10px] border-2 border-ink bg-white p-2">
        <QRCodeSVG
          value={url}
          size={layout === "stack" ? 168 : 116}
          level="M"
          marginSize={0}
          role="img"
          aria-label="QR code with the invite link"
        />
      </div>
      <div className="w-full min-w-0 flex-1 space-y-2.5">
        <label className="flex h-[42px] items-center gap-2 rounded-[8px] border-2 border-ink bg-card px-3">
          <Link2 className="size-4 shrink-0 text-muted-foreground" />
          <input
            readOnly
            value={shortUrl}
            onFocus={(e) => e.target.select()}
            aria-label="Invite link"
            className="min-w-0 flex-1 bg-transparent text-sm"
          />
        </label>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => copy(url, "Link")} aria-label="Copy link">
            <Copy /> Copy link
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Share on WhatsApp"
            nativeButton={false}
            render={
              <a
                href={`https://wa.me/?text=${encodeURIComponent(text)}`}
                target="_blank"
                rel="noreferrer"
              />
            }
          >
            <MessageCircle />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Share invite"
            onClick={() =>
              navigator.share
                ? navigator.share({ title: trip.name, text, url }).catch(() => {})
                : copy(text, "Invite")
            }
          >
            <Share2 />
          </Button>
        </div>
        <p
          className={cn(
            "flex items-center gap-2 text-xs text-muted-foreground",
            layout === "stack" && "justify-center",
          )}
        >
          Join code
          <button
            className="font-mono text-lg font-bold tracking-[0.25em] text-foreground"
            onClick={() => copy(trip.joinCode, "Code")}
            aria-label={`${trip.joinCode}: copy join code`}
          >
            {trip.joinCode}
          </button>
        </p>
      </div>
    </div>
  );
}

export function InviteDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { trip } = useTripCtx();
  if (!trip) return null;
  const policy = POLICY[trip.joinPolicy];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl font-bold">Invite friends</DialogTitle>
          <DialogDescription className="flex items-center gap-1.5">
            <policy.icon className="size-4" /> {policy.text}
          </DialogDescription>
        </DialogHeader>
        <InviteBlock trip={trip} layout="stack" />
      </DialogContent>
    </Dialog>
  );
}

export { POLICY as INVITE_POLICY };
