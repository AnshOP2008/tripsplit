"use client";

import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { Copy, Lock, MessageCircle, Share2, ShieldCheck, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTripCtx } from "./context";

export function inviteUrl(code: string) {
  return typeof window === "undefined" ? `/join/${code}` : `${window.location.origin}/join/${code}`;
}

export function InviteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { trip } = useTripCtx();
  if (!trip) return null;
  const url = inviteUrl(trip.joinCode);
  const text = `Join our trip “${trip.name}” on TripSplit: ${url} (code ${trip.joinCode})`;
  const policy = {
    open: { icon: Users, text: "Anyone with the link can join right away." },
    approval: { icon: ShieldCheck, text: "People can request to join; an admin approves each one." },
    locked: { icon: Lock, text: "Joining is locked. An admin can unlock it in People → Settings." },
  }[trip.joinPolicy];

  const copy = async (v: string, what: string) => {
    try {
      await navigator.clipboard.writeText(v);
      toast.success(`${what} copied`);
    } catch {
      toast.error("Couldn't copy. Select and copy it manually.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Invite friends</DialogTitle>
          <DialogDescription className="flex items-center gap-1.5">
            <policy.icon className="size-4" /> {policy.text}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-4">
          <div className="rounded-2xl bg-white p-3">
            <QRCodeSVG value={url} size={168} level="M" aria-label="QR code with the invite link" />
          </div>
          <div className="text-center">
            <p className="text-xs text-muted-foreground">Join code</p>
            <button className="font-mono text-3xl font-semibold tracking-[0.3em]" onClick={() => copy(trip.joinCode, "Code")} aria-label="Copy join code">
              {trip.joinCode}
            </button>
          </div>
          <div className="flex w-full gap-2">
            <Input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Invite link" />
            <Button variant="outline" onClick={() => copy(url, "Link")} aria-label="Copy link">
              <Copy />
            </Button>
          </div>
          <div className="grid w-full grid-cols-2 gap-2">
            <Button variant="secondary" nativeButton={false} render={<a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" />}>
              <MessageCircle /> WhatsApp
            </Button>
            <Button
              variant="secondary"
              onClick={() => (navigator.share ? navigator.share({ title: trip.name, text, url }).catch(() => {}) : copy(text, "Invite"))}
            >
              <Share2 /> Share…
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
