"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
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
import { Field, Money, Spinner } from "@/components/bits";
import type { BillMessage } from "@/lib/domain";
import { markBillAdded, setClaim } from "@/lib/db/chat-ops";
import { addExpense } from "@/lib/db/ops";
import {
  billParticipants,
  billShares,
  formatMoney,
  fromMinor,
  isActiveAt,
  isPositive,
  toMinor,
} from "@/lib/money";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";

/** Longest "what was it?" note a claim can carry. */
const CLAIM_ITEMS_MAX = 120;

type BillDialogProps = { m: BillMessage; open: boolean; onOpenChange: (o: boolean) => void };

/** Lets the current user claim (or change / remove) what they had from a bill posted in the chat. */
export function ClaimDialog({ m, open, onOpenChange }: BillDialogProps) {
  const ctx = useTripCtx();
  const uid = ctx.actor.uid;
  const current = m.claims?.[uid];
  const [amount, setAmount] = useState(
    current ? String(fromMinor(current.amount, ctx.currency)) : "",
  );
  const [items, setItems] = useState(current?.items ?? "");
  const minor = amount ? toMinor(amount, ctx.currency) : 0;
  const claimedByOthers = Object.entries(m.claims ?? {})
    .filter(([id]) => id !== uid)
    .reduce((s, [, c]) => s + c.amount, 0);
  const tooMuch = minor + claimedByOthers > m.bill.total;
  const save = async (remove = false) => {
    try {
      await setClaim(
        ctx.trip.id,
        m.id,
        uid,
        remove
          ? null
          : { amount: minor, items: items.trim().slice(0, CLAIM_ITEMS_MAX), at: Date.now() },
      );
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>What did you have?</DialogTitle>
          <DialogDescription>
            From “{m.bill.title}” (<Money minor={m.bill.total} currency={ctx.currency} />
            ). Others claimed <Money minor={claimedByOthers} currency={ctx.currency} /> so far.
          </DialogDescription>
        </DialogHeader>
        <Field
          label={`Amount (${ctx.currency})`}
          htmlFor="claimamt"
          error={tooMuch ? "That's more than what's left on the bill." : null}
        >
          <Input
            id="claimamt"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="e.g. 450"
            autoFocus
          />
        </Field>
        <Field label="What was it? (optional)" htmlFor="claimitems">
          <Input
            id="claimitems"
            value={items}
            onChange={(e) => setItems(e.target.value)}
            maxLength={CLAIM_ITEMS_MAX}
            placeholder="e.g. Paneer tikka, lassi"
          />
        </Field>
        <DialogFooter className="gap-2">
          {current && (
            <Button variant="ghost" onClick={() => save(true)}>
              <Trash2 /> Remove mine
            </Button>
          )}
          <Button onClick={() => save()} disabled={!isPositive(minor) || tooMuch}>
            {minor > 0 ? `I had ${formatMoney(minor, ctx.currency)}` : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Turns the claims into an exact-split expense. All maths is the tested money engine (billShares). */
export function AddBillDialog({ m, open, onOpenChange }: BillDialogProps) {
  const ctx = useTripCtx();
  const bill = m.bill;
  const [remainder, setRemainder] = useState<"payer" | "equal">("payer");
  const [busy, setBusy] = useState(false);
  const claims = Object.entries(m.claims ?? {}).map(([memberId, c]) => ({
    memberId,
    amount: c.amount,
  }));
  const claimed = claims.reduce((s, c) => s + c.amount, 0);
  const unclaimed = bill.total - claimed;
  let shares: Map<string, number> | null = null;
  let error: string | null = null;
  try {
    shares = billShares(bill.total, claims, bill.paidBy, remainder);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  // Late-joiner rule (PDF §4.3.3): people not on the trip at the bill's time need an admin to include them.
  const offTrip = new Set(
    [...(shares?.keys() ?? [])].filter((id) => {
      const mem = ctx.memberById.get(id);
      return mem && !isActiveAt(mem, bill.spentAt);
    }),
  );
  if (!error && offTrip.size > 0 && !ctx.isAdmin) {
    error = `${[...offTrip].map((id) => ctx.memberById.get(id)?.name).join(", ")} wasn't on the trip at that time. Only an admin can include them.`;
  }

  const submit = async () => {
    if (!shares) return;
    setBusy(true);
    try {
      const expenseId = await addExpense(ctx.trip.id, ctx.actor, {
        title: bill.title,
        amount: bill.total,
        currency: ctx.currency,
        fxRate: 1,
        category: bill.category,
        spentAt: bill.spentAt,
        paidBy: bill.paidBy,
        splitType: "exact",
        participants: billParticipants(shares, offTrip),
        isFixed: false,
        stopId: null,
        notes: "From a bill posted in the chat",
        receiptText: null,
      });
      await markBillAdded(ctx.trip.id, m, expenseId, remainder);
      toast.success(`Added “${bill.title}” as an exact split`);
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
          <DialogTitle>Add as expense</DialogTitle>
          <DialogDescription>
            Each person&apos;s share is what they claimed. It goes into Expenses and balances as an
            exact split.
          </DialogDescription>
        </DialogHeader>
        {unclaimed > 0 && (
          <div className="space-y-1.5" role="radiogroup" aria-label="Unclaimed amount">
            <p className="text-sm">
              <Money minor={unclaimed} currency={ctx.currency} className="font-bold" /> wasn&apos;t
              claimed. Who covers it?
            </p>
            {(["payer", "equal"] as const).map((r) => (
              <button
                key={r}
                role="radio"
                aria-checked={remainder === r}
                onClick={() => setRemainder(r)}
                className={cn(
                  "w-full rounded-[8px] border-2 px-3 py-2 text-left text-sm",
                  remainder === r ? "border-ink bg-primary/20 font-semibold" : "border-border",
                )}
              >
                {r === "payer"
                  ? `${ctx.memberById.get(bill.paidBy)?.name ?? "The payer"} keeps it (their own share)`
                  : "Split it equally between the people who claimed"}
              </button>
            ))}
          </div>
        )}
        {shares && (
          <ul className="divide-y rounded-[8px] border-2 border-ink text-sm">
            {[...shares.entries()].map(([id, v]) => (
              <li key={id} className="flex items-center justify-between px-3 py-1.5">
                <span>{ctx.memberById.get(id)?.name ?? "?"}</span>
                <Money minor={v} currency={ctx.currency} className="font-semibold" />
              </li>
            ))}
            <li className="flex items-center justify-between bg-muted/50 px-3 py-1.5 font-bold">
              <span>Total</span>
              <Money minor={bill.total} currency={ctx.currency} />
            </li>
          </ul>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button onClick={submit} disabled={busy || !!error || !shares}>
            {busy && <Spinner />} Add expense
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
