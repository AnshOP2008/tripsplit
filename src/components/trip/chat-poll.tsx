"use client";

import { useState } from "react";
import { toast } from "sonner";
import { BarChart3, CheckCircle2, Plus, X } from "lucide-react";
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
import { Avatar, Field } from "@/components/bits";
import { type PollMessage } from "@/lib/domain";
import { newOptionId, vote, type NewMessage } from "@/lib/db/chat-ops";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";

const run = (p: Promise<unknown>) =>
  p.catch((e) => toast.error(e instanceof Error ? e.message : String(e)));

/* ------------------------------------------------------------------ polls */

export function PollCard({ m }: { m: PollMessage }) {
  const ctx = useTripCtx();
  const uid = ctx.actor.uid;
  const votes = m.votes ?? {};
  const total = Object.keys(votes).length;
  const mine = votes[uid];
  const top = Math.max(
    0,
    ...m.poll.options.map(
      (option) => Object.values(votes).filter((choice) => choice === option.id).length,
    ),
  );
  return (
    <div className="w-[min(320px,calc(100vw-180px))] space-y-2">
      <p className="flex items-start gap-1.5 font-semibold">
        <BarChart3 className="mt-0.5 size-4 shrink-0 text-primary-text" /> {m.poll.question}
      </p>
      <ul className="space-y-1.5" aria-label={`Poll: ${m.poll.question}`}>
        {m.poll.options.map((o) => {
          const voters = Object.entries(votes)
            .filter(([, v]) => v === o.id)
            .flatMap(([u]) => ctx.memberById.get(u) ?? []);
          const pct = total ? Math.round((voters.length / total) * 100) : 0;
          return (
            <li key={o.id}>
              <button
                onClick={() => run(vote(ctx.trip.id, m, uid, o.id))}
                aria-pressed={mine === o.id}
                className={cn(
                  "relative w-full overflow-hidden rounded-[8px] border-2 px-2.5 py-1.5 text-left text-sm",
                  mine === o.id ? "border-ink" : "border-border",
                )}
              >
                <span
                  className={cn(
                    "absolute bottom-0 left-0 h-1",
                    voters.length === top && top > 0 ? "bg-primary" : "bg-muted-foreground/40",
                  )}
                  style={{ width: `${pct}%` }}
                  aria-hidden
                />
                <span className="relative flex items-center gap-2">
                  {mine === o.id && <CheckCircle2 className="size-3.5 shrink-0" />}
                  <span className="min-w-0 flex-1 truncate">{o.text}</span>
                  <span className="flex -space-x-1.5">
                    {voters.slice(0, 3).map((v) => (
                      <Avatar key={v.id} name={v.name} color={v.color} size={18} />
                    ))}
                  </span>
                  <span className="text-xs font-semibold tabular">{voters.length}</span>
                  <span className="sr-only">
                    {voters.length === 1 ? " vote" : " votes"}. Tap to vote.
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-muted-foreground">
        {total} vote{total === 1 ? "" : "s"} · tap to vote, tap again to remove
      </p>
    </div>
  );
}

export function PollDialog({
  open,
  onOpenChange,
  onSend,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSend: (m: NewMessage) => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState(["", ""]);
  const [busy, setBusy] = useState(false);
  const clean = opts.map((o) => o.trim()).filter(Boolean);
  const submit = async () => {
    setBusy(true);
    try {
      await onSend({
        kind: "poll",
        poll: { question: q.trim(), options: clean.map((text) => ({ id: newOptionId(), text })) },
      });
      setQ("");
      setOpts(["", ""]);
      onOpenChange(false);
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
          <DialogTitle>New poll</DialogTitle>
          <DialogDescription>
            Everyone in this chat can vote once and change their vote.
          </DialogDescription>
        </DialogHeader>
        <Field label="Question" htmlFor="pollq">
          <Input
            id="pollq"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            maxLength={120}
            placeholder="e.g. Ajmer or Kishangarh on the way?"
          />
        </Field>
        <div className="space-y-2">
          {opts.map((optionText, i) => (
            <div key={i} className="flex gap-2">
              <Input
                value={optionText}
                onChange={(e) =>
                  setOpts(opts.map((existing, j) => (j === i ? e.target.value : existing)))
                }
                maxLength={60}
                placeholder={`Option ${i + 1}`}
                aria-label={`Option ${i + 1}`}
              />
              {opts.length > 2 && (
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => setOpts(opts.filter((_, j) => j !== i))}
                  aria-label={`Remove option ${i + 1}`}
                >
                  <X />
                </Button>
              )}
            </div>
          ))}
          {opts.length < 6 && (
            <Button size="sm" variant="ghost" onClick={() => setOpts([...opts, ""])}>
              <Plus /> Add option
            </Button>
          )}
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={busy || !q.trim() || clean.length < 2}>
            Post poll
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
