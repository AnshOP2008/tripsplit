"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useSession } from "@/lib/session";

/** "What should we call you?" — the only identity step. No email, no password. */
export function NameDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: (name: string) => void;
}) {
  const { name, setName } = useSession();
  const [value, setValue] = useState(name);
  const clean = value.trim();
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!clean) return;
            setName(clean);
            onDone(clean);
          }}
          className="space-y-4"
        >
          <DialogHeader>
            <DialogTitle>What should your friends call you?</DialogTitle>
            <DialogDescription>Just a name. No account or password needed.</DialogDescription>
          </DialogHeader>
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Your name"
            maxLength={40}
            autoFocus
            aria-label="Your name"
          />
          <DialogFooter>
            <Button type="submit" disabled={!clean}>
              Continue
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
