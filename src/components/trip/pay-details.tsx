"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { AppWindow, Copy, MessageCircle, Phone, QrCode, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Member, Settlement } from "@/lib/domain";
import { whatsappLink } from "@/lib/payments";
import { cn } from "@/lib/utils";

export type PayMethod = NonNullable<Settlement["method"]>;

const METHODS: { v: PayMethod; label: string }[] = [
  { v: "upi", label: "UPI" },
  { v: "cash", label: "Cash" },
  { v: "bank", label: "Bank" },
  { v: "other", label: "Other" },
];

/** Size of the UPI QR code, in pixels. */
const QR_SIZE = 180;

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error("Couldn't copy. Select and copy it by hand.");
  }
}

/**
 * Where to send the money: the payee's UPI ID and phone (copy, call, WhatsApp), buttons that open a
 * UPI app, and a QR code for paying from another phone. `upiWithAmount` is null when it can't be prefilled.
 */
export function PayeeDetails({
  to,
  amountText,
  tripName,
  upiWithAmount,
  upiOpen,
}: {
  to: Member;
  amountText: string;
  tripName: string;
  upiWithAmount: string | null;
  upiOpen: string | null;
}) {
  const [showQr, setShowQr] = useState(false);
  const { upiId, phone } = to;
  return (
    <section className="space-y-2" aria-label={`${to.name}'s payment details`}>
      <p className="eyebrow">Pay to {to.name}</p>
      {upiId ? (
        <DetailRow
          icon={Smartphone}
          label="UPI ID"
          value={upiId}
          onCopy={() => copy(upiId, "UPI ID")}
        />
      ) : (
        <p className="text-xs text-muted-foreground">{to.name} hasn&apos;t added a UPI ID yet.</p>
      )}
      {phone && (
        <DetailRow
          icon={Phone}
          label="Phone"
          value={phone}
          onCopy={() => copy(phone, "Phone number")}
          extra={
            <>
              <Button
                size="icon-sm"
                variant="ghost"
                nativeButton={false}
                render={<a href={`tel:${to.phone}`} />}
                aria-label={`Call ${to.name}`}
              >
                <Phone />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                nativeButton={false}
                render={
                  <a
                    href={whatsappLink(
                      phone,
                      `Hi ${to.name}, paying you ${amountText} for ${tripName}.`,
                    )}
                    target="_blank"
                    rel="noreferrer"
                  />
                }
                aria-label={`WhatsApp ${to.name}`}
              >
                <MessageCircle />
              </Button>
            </>
          }
        />
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        {upiWithAmount && (
          <Button variant="accent" nativeButton={false} render={<a href={upiWithAmount} />}>
            <Smartphone /> Pay {amountText} in UPI app
          </Button>
        )}
        {upiOpen && (
          <Button variant="outline" nativeButton={false} render={<a href={upiOpen} />}>
            <AppWindow /> Open payments app
          </Button>
        )}
        {upiWithAmount && (
          <Button variant="ghost" onClick={() => setShowQr((v) => !v)} aria-expanded={showQr}>
            <QrCode /> {showQr ? "Hide QR" : "QR code"}
          </Button>
        )}
      </div>
      {upiWithAmount && (
        <p className="text-[11px] text-muted-foreground">
          On a phone, the UPI buttons open GPay, PhonePe, Paytm or your bank app. On a computer,
          scan the QR code with your phone.
        </p>
      )}
      {showQr && upiWithAmount && (
        <div className="mx-auto w-fit rounded-[10px] border-2 border-ink bg-white p-3">
          <QRCodeSVG value={upiWithAmount} size={QR_SIZE} />
        </div>
      )}
    </section>
  );
}

/** One copyable detail (UPI ID or phone), with optional extra action buttons. */
function DetailRow({
  icon: Icon,
  label,
  value,
  onCopy,
  extra,
}: {
  icon: typeof Phone;
  label: string;
  value: string;
  onCopy: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 rounded-[8px] border-2 border-border bg-card px-2.5 py-1.5">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="text-[11px] text-muted-foreground">{label}</p>
        <p className="truncate text-sm font-semibold tabular">{value}</p>
      </div>
      {extra}
      <Button size="icon-sm" variant="ghost" onClick={onCopy} aria-label={`Copy ${label}`}>
        <Copy />
      </Button>
    </div>
  );
}

/** Radio chips for how the money was paid (UPI, cash, bank, other). */
export function MethodPicker({
  value,
  onChange,
}: {
  value: PayMethod;
  onChange: (m: PayMethod) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="How was it paid">
      {METHODS.map((m) => (
        <button
          key={m.v}
          role="radio"
          aria-checked={value === m.v}
          onClick={() => onChange(m.v)}
          className={cn(
            "h-8 rounded-full border-2 px-3 text-xs font-semibold",
            value === m.v
              ? "border-ink bg-primary text-primary-foreground"
              : "border-border bg-card text-muted-foreground",
          )}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
