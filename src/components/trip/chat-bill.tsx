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
import {
  CATEGORIES,
  isCategory,
  type BillMessage,
  type Category,
  type Settlement,
} from "@/lib/domain";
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

/** The payer, the poster or an admin may turn a bill into an expense. */
function canAddAsExpense(ctx: ReturnType<typeof useTripCtx>, message: BillMessage) {
  return ctx.me?.id === message.bill.paidBy || message.authorUid === ctx.actor.uid || ctx.isAdmin;
}

/** Whether `from` has paid `to` back for a bill: confirmed, waiting for confirmation, or not yet. */
function payBackState(
  settlements: Settlement[],
  billMessageId: string,
  from: string,
  to: string,
): "confirmed" | "pending" | null {
  const payments = settlements.filter(
    (payment) =>
      payment.billMessageId === billMessageId && payment.from === from && payment.to === to,
  );
  if (payments.some((payment) => paymentStatus(payment) === "confirmed")) return "confirmed";
  if (payments.some((payment) => paymentStatus(payment) === "pending")) return "pending";
  return null;
}

/** A bill posted in the chat: who claimed what, progress, and pay-back status once it is an expense. */
export function BillCard({ m: message }: { m: BillMessage }) {
  const ctx = useTripCtx();
  const bill = message.bill;
  const uid = ctx.actor.uid;
  const meId = ctx.me?.id;
  const payer = ctx.memberById.get(bill.paidBy);
  const claims = Object.entries(message.claims ?? {}).sort((a, b) => a[1].at - b[1].at);
  const claimed = claims.reduce((sum, [, claim]) => sum + claim.amount, 0);
  const added = !!bill.expenseId;
  const expense = added ? ctx.expenses.find((item) => item.id === bill.expenseId) : undefined;
  const [claiming, setClaiming] = useState(false);
  const [adding, setAdding] = useState(false);
  const [payTarget, setPayTarget] = useState<PayTarget | null>(null);
  const hasClaimed = !!message.claims?.[uid];
  const canAdd = !added && !ctx.closed && canAddAsExpense(ctx, message);

  // What each person owes for this bill once it's an expense (their exact share).
  const shareOf = (memberId: string) =>
    expense?.participants.find((part) => part.memberId === memberId)?.value ??
    message.claims?.[memberId]?.amount ??
    0;
  const paidBack = (memberId: string) =>
    payBackState(ctx.settlements, message.id, memberId, bill.paidBy);

  return (
    <div className="w-[min(360px,calc(100vw-180px))] space-y-2.5">
      <BillHeader bill={bill} />
      {message.image && <ChatImage src={message.image} small />}
      {message.text && <p className="text-xs break-words whitespace-pre-wrap">{message.text}</p>}

      <ClaimProgress claimed={claimed} total={bill.total} showLeft={!added} />

      {claims.length > 0 && (
        <ul className="space-y-1" aria-label="Who had what">
          {claims.map(([memberId, claim]) => (
            <ClaimRow
              key={memberId}
              memberId={memberId}
              claim={claim}
              added={added}
              paymentState={memberId === bill.paidBy ? "payer" : paidBack(memberId)}
              share={shareOf(memberId)}
              onPay={() =>
                setPayTarget({
                  from: memberId,
                  to: bill.paidBy,
                  amount: shareOf(memberId),
                  billMessageId: message.id,
                  label: bill.title,
                })
              }
            />
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-1.5">
        {!added && meId && (
          <Button
            size="sm"
            variant={hasClaimed ? "outline" : "default"}
            onClick={() => setClaiming(true)}
          >
            <Plus /> {hasClaimed ? "Change what I had" : "I had this"}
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

      {claiming && <ClaimDialog m={message} open={claiming} onOpenChange={setClaiming} />}
      <AddBillDialog m={message} open={adding} onOpenChange={setAdding} />
      <PayDialog target={payTarget} onOpenChange={(open) => !open && setPayTarget(null)} />
    </div>
  );
}

/** Bill title, who paid how much, and the "Expense" badge once it was added as one. */
function BillHeader({ bill }: { bill: BillMessage["bill"] }) {
  const ctx = useTripCtx();
  const payer = ctx.memberById.get(bill.paidBy);
  const category = categoryMeta(bill.category);
  return (
    <div className="flex items-start gap-2">
      <span
        className="grid size-9 shrink-0 place-items-center rounded-[8px] border-2 border-ink"
        style={{ background: `color-mix(in oklch, ${category.color} 25%, transparent)` }}
      >
        <category.icon className="size-4" style={{ color: category.color }} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{bill.title}</p>
        <p className="text-xs text-muted-foreground">
          {payer?.name ?? "Someone"} paid{" "}
          <Money minor={bill.total} currency={ctx.currency} className="font-bold text-foreground" />
        </p>
      </div>
      {bill.expenseId && (
        <span className="flex items-center gap-1 rounded-full border-2 border-positive px-2 py-0.5 text-[10px] font-bold text-positive">
          <CheckCircle2 className="size-3" /> Expense
        </span>
      )}
    </div>
  );
}

/** Progress bar and "X of Y claimed" line. */
function ClaimProgress({
  claimed,
  total,
  showLeft,
}: {
  claimed: number;
  total: number;
  showLeft: boolean;
}) {
  const ctx = useTripCtx();
  const percentClaimed = Math.min(100, Math.round((claimed / total) * 100));
  return (
    <div>
      <div
        className="h-2 overflow-hidden rounded-full border border-ink bg-muted"
        role="progressbar"
        aria-valuenow={percentClaimed}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Share of the bill claimed"
      >
        <div className="h-full bg-primary" style={{ width: `${percentClaimed}%` }} />
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        <Money minor={claimed} currency={ctx.currency} /> of{" "}
        <Money minor={total} currency={ctx.currency} /> claimed
        {claimed < total && showLeft && (
          <>
            {" "}
            · <Money minor={total - claimed} currency={ctx.currency} /> left
          </>
        )}
      </p>
    </div>
  );
}

/** One person's line in a bill card: what they had, their amount, and (once an expense) pay-back status. */
function ClaimRow({
  memberId,
  claim,
  added,
  paymentState,
  share,
  onPay,
}: {
  memberId: string;
  claim: { amount: number; items?: string | null };
  added: boolean;
  paymentState: "payer" | "confirmed" | "pending" | null;
  share: number;
  onPay: () => void;
}) {
  const ctx = useTripCtx();
  const who = ctx.memberById.get(memberId);
  const isMe = memberId === ctx.me?.id;
  return (
    <li className="flex items-center gap-2 rounded-[8px] bg-background/60 px-2 py-1 text-xs">
      <Avatar name={who?.name ?? "?"} color={who?.color ?? "var(--cat-other)"} size={20} />
      <span className="min-w-0 flex-1">
        <span className="font-semibold">{isMe ? "You" : who?.name}</span>
        {claim.items && <span className="block truncate text-muted-foreground">{claim.items}</span>}
      </span>
      <Money minor={added ? share : claim.amount} currency={ctx.currency} className="font-bold" />
      {added && <PayBackStatus paymentState={paymentState} isMe={isMe} onPay={onPay} />}
    </li>
  );
}

/** The pay-back marker next to a claim: paid, confirmed, waiting, a Pay button for me, or not yet. */
function PayBackStatus({
  paymentState,
  isMe,
  onPay,
}: {
  paymentState: "payer" | "confirmed" | "pending" | null;
  isMe: boolean;
  onPay: () => void;
}) {
  if (paymentState === "payer") {
    return <span className="text-[10px] text-muted-foreground">paid</span>;
  }
  if (paymentState === "confirmed") {
    return <CheckCircle2 className="size-4 text-positive" aria-label="Paid back" />;
  }
  if (paymentState === "pending") {
    return (
      <Hourglass className="size-4 text-warning" aria-label="Paid, waiting for confirmation" />
    );
  }
  if (isMe) {
    return (
      <Button size="xs" variant="accent" onClick={onPay}>
        <Smartphone /> Pay
      </Button>
    );
  }
  return (
    <span
      className="size-4 rounded-full border-2 border-muted-foreground/50"
      aria-label="Not paid back yet"
    />
  );
}

interface BillFieldsProps {
  title: string;
  onTitle: (title: string) => void;
  amount: string;
  onAmount: (amount: string) => void;
  paidBy: string;
  onPaidBy: (memberId: string) => void;
  category: Category;
  onCategory: (category: Category) => void;
  note: string;
  onNote: (note: string) => void;
}

/** The text fields of the bill dialog: what, how much, who paid, category and a note. */
function BillFields(props: BillFieldsProps) {
  const { title, onTitle, amount, onAmount, paidBy, onPaidBy, category, onCategory } = props;
  const { note, onNote } = props;
  const ctx = useTripCtx();
  return (
    <>
      <div className="grid grid-cols-1 gap-3 *:min-w-0 sm:grid-cols-2">
        <Field label="What was it" htmlFor="billtitle">
          <Input
            id="billtitle"
            value={title}
            onChange={(event) => onTitle(event.target.value)}
            maxLength={BILL_TITLE_MAX}
            placeholder="e.g. Dinner at Chokhi Dhani"
          />
        </Field>
        <Field label={`Total (${ctx.currency})`} htmlFor="billamt">
          <Input
            id="billamt"
            inputMode="decimal"
            value={amount}
            onChange={(event) => onAmount(event.target.value)}
            placeholder="2400"
          />
        </Field>
        <Field label="Paid by" htmlFor="billpayer">
          <NativeSelect
            id="billpayer"
            value={paidBy}
            onChange={(event) => onPaidBy(event.target.value)}
          >
            {ctx.members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
                {member.id === ctx.me?.id ? " (you)" : ""}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Category" htmlFor="billcat">
          <NativeSelect
            id="billcat"
            value={category}
            onChange={(event) => isCategory(event.target.value) && onCategory(event.target.value)}
          >
            {CATEGORIES.map((categoryId) => (
              <option key={categoryId} value={categoryId}>
                {CATEGORY_META[categoryId].label}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <Field label="Note (optional)" htmlFor="billnote">
        <Input
          id="billnote"
          value={note}
          onChange={(event) => onNote(event.target.value)}
          maxLength={BILL_NOTE_MAX}
          placeholder="e.g. Add what you ordered"
        />
      </Field>
    </>
  );
}

/** Composer dialog for posting a bill (optionally scanned from a receipt photo) to the chat. */
export function BillDialog({
  open,
  onOpenChange,
  onSend,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSend: (message: NewMessage) => Promise<void>;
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

  const pick = async (photo: File | undefined) => {
    if (!photo) return;
    try {
      setImage(await compressImage(photo));
      setFile(photo);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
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
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't read the receipt");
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
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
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
        <BillFields
          title={title}
          onTitle={setTitle}
          amount={amount}
          onAmount={setAmount}
          paidBy={paidBy}
          onPaidBy={setPaidBy}
          category={category}
          onCategory={setCategory}
          note={note}
          onNote={setNote}
        />
        <DialogFooter>
          <Button onClick={submit} disabled={busy || !title.trim() || !amountOk || !paidBy}>
            <Receipt /> Post bill
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
