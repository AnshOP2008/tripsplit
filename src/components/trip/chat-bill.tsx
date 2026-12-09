"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Camera, CheckCircle2, Hourglass, Plus, Receipt, ScanLine, Smartphone } from "lucide-react";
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
import { Avatar, Field, Money, NativeSelect, Spinner } from "@/components/bits";
import { CATEGORIES, isCategory, type BillMessage, type Category } from "@/lib/domain";
import { CATEGORY_META, categoryMeta } from "@/lib/labels";
import type { NewMessage } from "@/lib/db/chat-ops";
import { compressImage } from "@/lib/image";
import { scanReceipt } from "@/lib/ai-client";
import { isPositive, toMinor } from "@/lib/money";
import { paymentStatus } from "@/lib/payments";
import { useTripCtx } from "./context";
import { PayDialog, type PayTarget } from "./pay-dialog";
import { ChatImage } from "./chat-image";
import { AddBillDialog, ClaimDialog } from "./chat-bill-dialogs";

/** Longest bill title and note accepted when posting a bill. */
const BILL_TITLE_MAX = 60;
const BILL_NOTE_MAX = 200;

/* ------------------------------------------------------------------ bills */

/** A bill posted in the chat: who claimed what, progress, and pay-back status once it is an expense. */
export function BillCard({ m }: { m: BillMessage }) {
  const ctx = useTripCtx();
  const bill = m.bill;
  const uid = ctx.actor.uid;
  const meId = ctx.me?.id;
  const payer = ctx.memberById.get(bill.paidBy);
  const claims = Object.entries(m.claims ?? {}).sort((a, b) => a[1].at - b[1].at);
  const claimed = claims.reduce((s, [, c]) => s + c.amount, 0);
  const added = !!bill.expenseId;
  const expense = added ? ctx.expenses.find((e) => e.id === bill.expenseId) : undefined;
  const [claiming, setClaiming] = useState(false);
  const [adding, setAdding] = useState(false);
  const [pay, setPay] = useState<PayTarget | null>(null);
  const M = categoryMeta(bill.category);
  const canAdd =
    !added && !ctx.closed && (meId === bill.paidBy || m.authorUid === uid || ctx.isAdmin);
  const pct = Math.min(100, Math.round((claimed / bill.total) * 100));

  // What each person owes for this bill once it's an expense (their exact share).
  const shareOf = (id: string) =>
    expense?.participants.find((p) => p.memberId === id)?.value ?? m.claims?.[id]?.amount ?? 0;
  const paidBack = (id: string) => {
    const s = ctx.settlements.filter(
      (x) => x.billMessageId === m.id && x.from === id && x.to === bill.paidBy,
    );
    if (s.some((x) => paymentStatus(x) === "confirmed")) return "confirmed";
    if (s.some((x) => paymentStatus(x) === "pending")) return "pending";
    return null;
  };

  return (
    <div className="w-[min(360px,calc(100vw-180px))] space-y-2.5">
      <div className="flex items-start gap-2">
        <span
          className="grid size-9 shrink-0 place-items-center rounded-[8px] border-2 border-ink"
          style={{ background: `color-mix(in oklch, ${M.color} 25%, transparent)` }}
        >
          <M.icon className="size-4" style={{ color: M.color }} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{bill.title}</p>
          <p className="text-xs text-muted-foreground">
            {payer?.name ?? "Someone"} paid{" "}
            <Money
              minor={bill.total}
              currency={ctx.currency}
              className="font-bold text-foreground"
            />
          </p>
        </div>
        {added && (
          <span className="flex items-center gap-1 rounded-full border-2 border-positive px-2 py-0.5 text-[10px] font-bold text-positive">
            <CheckCircle2 className="size-3" /> Expense
          </span>
        )}
      </div>
      {m.image && <ChatImage src={m.image} small />}
      {m.text && <p className="text-xs break-words whitespace-pre-wrap">{m.text}</p>}

      <div>
        <div
          className="h-2 overflow-hidden rounded-full border border-ink bg-muted"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Share of the bill claimed"
        >
          <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground">
          <Money minor={claimed} currency={ctx.currency} /> of{" "}
          <Money minor={bill.total} currency={ctx.currency} /> claimed
          {claimed < bill.total && !added && (
            <>
              {" "}
              · <Money minor={bill.total - claimed} currency={ctx.currency} /> left
            </>
          )}
        </p>
      </div>

      {claims.length > 0 && (
        <ul className="space-y-1" aria-label="Who had what">
          {claims.map(([id, c]) => {
            const who = ctx.memberById.get(id);
            const st = id === bill.paidBy ? "payer" : paidBack(id);
            return (
              <li
                key={id}
                className="flex items-center gap-2 rounded-[8px] bg-background/60 px-2 py-1 text-xs"
              >
                <Avatar
                  name={who?.name ?? "?"}
                  color={who?.color ?? "var(--cat-other)"}
                  size={20}
                />
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{id === meId ? "You" : who?.name}</span>
                  {c.items && (
                    <span className="block truncate text-muted-foreground">{c.items}</span>
                  )}
                </span>
                <Money
                  minor={added ? shareOf(id) : c.amount}
                  currency={ctx.currency}
                  className="font-bold"
                />
                {added &&
                  (st === "payer" ? (
                    <span className="text-[10px] text-muted-foreground">paid</span>
                  ) : st === "confirmed" ? (
                    <CheckCircle2 className="size-4 text-positive" aria-label="Paid back" />
                  ) : st === "pending" ? (
                    <Hourglass
                      className="size-4 text-warning"
                      aria-label="Paid, waiting for confirmation"
                    />
                  ) : id === meId ? (
                    <Button
                      size="xs"
                      variant="accent"
                      onClick={() =>
                        setPay({
                          from: id,
                          to: bill.paidBy,
                          amount: shareOf(id),
                          billMessageId: m.id,
                          label: bill.title,
                        })
                      }
                    >
                      <Smartphone /> Pay
                    </Button>
                  ) : (
                    <span
                      className="size-4 rounded-full border-2 border-muted-foreground/50"
                      aria-label="Not paid back yet"
                    />
                  ))}
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap gap-1.5">
        {!added && meId && (
          <Button
            size="sm"
            variant={m.claims?.[uid] ? "outline" : "default"}
            onClick={() => setClaiming(true)}
          >
            <Plus /> {m.claims?.[uid] ? "Change what I had" : "I had this"}
          </Button>
        )}
        {canAdd && (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            <Receipt /> Add as expense
          </Button>
        )}
      </div>
      {added && expense && (
        <p className="text-[11px] text-muted-foreground">
          Added to Expenses as an exact split. Tap Pay to pay {payer?.name} back for your part.
        </p>
      )}

      {claiming && <ClaimDialog m={m} open={claiming} onOpenChange={setClaiming} />}
      <AddBillDialog m={m} open={adding} onOpenChange={setAdding} />
      <PayDialog target={pay} onOpenChange={(o) => !o && setPay(null)} />
    </div>
  );
}

/** Composer dialog for posting a bill (optionally scanned from a receipt photo) to the chat. */
export function BillDialog({
  open,
  onOpenChange,
  onSend,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSend: (m: NewMessage) => Promise<void>;
}) {
  const ctx = useTripCtx();
  const [image, setImage] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [paidBy, setPaidBy] = useState(ctx.me?.id ?? "");
  const [category, setCategory] = useState<Category>("food");
  const [note, setNote] = useState("");
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const minor = amount ? toMinor(amount, ctx.currency) : 0;
  const amountOk = isPositive(minor);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    try {
      setImage(await compressImage(f));
      setFile(f);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  const scan = async () => {
    if (!file) return;
    setScanning(true);
    try {
      const { data } = await scanReceipt(file, ctx.currency);
      if (data.amount) setAmount(String(data.amount));
      if (data.title) setTitle(data.title);
      if (isCategory(data.category)) setCategory(data.category);
      if (data.notes) setNote(data.notes);
      toast.success("Filled in from the receipt. Check it before posting.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't read the receipt");
    } finally {
      setScanning(false);
    }
  };
  const submit = async () => {
    setBusy(true);
    try {
      await onSend({
        kind: "bill",
        image,
        text: note,
        bill: {
          title: title.trim(),
          total: minor,
          paidBy,
          spentAt: Date.now(),
          category,
          expenseId: null,
          remainder: null,
        },
      });
      setImage(null);
      setFile(null);
      setTitle("");
      setAmount("");
      setNote("");
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Post a bill</DialogTitle>
          <DialogDescription>
            Share the receipt. Everyone taps “I had this” and adds what they had, then it becomes an
            exact-split expense.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[10px] border-2 border-ink bg-card px-3 text-sm font-semibold hover:bg-muted">
            <Camera className="size-4" /> {image ? "Change photo" : "Receipt photo"}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => pick(e.target.files?.[0]).finally(() => (e.target.value = ""))}
              aria-label="Receipt photo"
            />
          </label>
          {file && (
            <Button variant="ghost" onClick={scan} disabled={scanning}>
              {scanning ? <Spinner /> : <ScanLine />} Read it for me
            </Button>
          )}
        </div>
        {image && (
          // eslint-disable-next-line @next/next/no-img-element -- local preview
          <img
            src={image}
            alt="Receipt preview"
            className="max-h-40 rounded-[8px] border-2 border-ink"
          />
        )}
        <div className="grid grid-cols-1 gap-3 *:min-w-0 sm:grid-cols-2">
          <Field label="What was it" htmlFor="billtitle">
            <Input
              id="billtitle"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={BILL_TITLE_MAX}
              placeholder="e.g. Dinner at Chokhi Dhani"
            />
          </Field>
          <Field label={`Total (${ctx.currency})`} htmlFor="billamt">
            <Input
              id="billamt"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="2400"
            />
          </Field>
          <Field label="Paid by" htmlFor="billpayer">
            <NativeSelect id="billpayer" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
              {ctx.members.map((mm) => (
                <option key={mm.id} value={mm.id}>
                  {mm.name}
                  {mm.id === ctx.me?.id ? " (you)" : ""}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Category" htmlFor="billcat">
            <NativeSelect
              id="billcat"
              value={category}
              onChange={(e) => isCategory(e.target.value) && setCategory(e.target.value)}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_META[c].label}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Field label="Note (optional)" htmlFor="billnote">
          <Input
            id="billnote"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={BILL_NOTE_MAX}
            placeholder="e.g. Add what you ordered"
          />
        </Field>
        <DialogFooter>
          <Button onClick={submit} disabled={busy || !title.trim() || !amountOk || !paidBy}>
            <Receipt /> Post bill
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
