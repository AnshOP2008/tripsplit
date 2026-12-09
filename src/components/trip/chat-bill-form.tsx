"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Camera, Receipt, ScanLine } from "lucide-react";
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
import { Field, NativeSelect, Spinner } from "@/components/bits";
import { CATEGORIES, isCategory, type Category } from "@/lib/domain";
import { CATEGORY_META } from "@/lib/labels";
import type { NewMessage } from "@/lib/db/chat-ops";
import { compressImage } from "@/lib/image";
import { scanReceipt } from "@/lib/ai-client";
import { isPositive, toMinor } from "@/lib/money";
import { useTripCtx } from "./context";

/** Longest bill title and note accepted when posting a bill. */
const BILL_TITLE_MAX = 60;
const BILL_NOTE_MAX = 200;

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
