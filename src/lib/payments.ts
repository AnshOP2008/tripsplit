import type { Settlement } from "@/lib/domain";
import { fromMinor } from "@/lib/money";

/**
 * Payment confirmation rules (pure, unit-tested).
 *
 * A payment is created by the payer ("I paid") as `pending`. It only changes balances once the
 * receiver confirms it ("Received"). Payments recorded before this feature have no status and
 * count as confirmed, so old trips keep their balances.
 */
export type PaymentStatus = "pending" | "confirmed" | "declined";

export function paymentStatus(s: Pick<Settlement, "status">): PaymentStatus {
  return s.status ?? "confirmed";
}

/** Only confirmed payments move balances. */
export function countsTowardBalance(s: Pick<Settlement, "status">): boolean {
  return paymentStatus(s) === "confirmed";
}

/**
 * Should a new payment be confirmed straight away?
 * - the receiver records it themselves ("Riya paid me"),
 * - the receiver has no app account (added by the admin), so nobody could ever confirm,
 * - an admin records a payment between two other people.
 * Otherwise the receiver has to confirm it.
 */
export function confirmsImmediately(opts: {
  actorMemberId: string | null;
  isAdmin: boolean;
  from: string;
  to: string;
  receiverHasAccount: boolean;
}): boolean {
  if (opts.actorMemberId === opts.to) return true;
  if (!opts.receiverHasAccount) return true;
  if (opts.isAdmin && opts.actorMemberId !== opts.from) return true;
  return false;
}

/** Pending payment between this pair, if any (newest first). */
export function pendingBetween<T extends Pick<Settlement, "from" | "to" | "status" | "paidAt">>(
  list: T[],
  from: string,
  to: string,
): T | undefined {
  return list
    .filter((s) => s.from === from && s.to === to && paymentStatus(s) === "pending")
    .sort((a, b) => b.paidAt - a.paidAt)[0];
}

/** UPI deep link. With an amount it opens a filled-in payment; without one it just opens the payee in a UPI app. */
export function upiLink(opts: {
  upiId: string;
  name: string;
  amountMinor?: number | undefined;
  note?: string;
}): string {
  const p = new URLSearchParams({ pa: opts.upiId, pn: opts.name });
  if (opts.amountMinor && opts.amountMinor > 0) {
    p.set("am", fromMinor(opts.amountMinor, "INR").toFixed(2));
  }
  p.set("cu", "INR");
  if (opts.note) p.set("tn", opts.note.slice(0, 50));
  return `upi://pay?${p.toString().replace(/\+/g, "%20")}`;
}

export const UPI_RE = /^[\w.-]{2,}@[a-z]{2,}$/i;

/** Keep digits and a leading +. Indian 10-digit numbers get +91 for WhatsApp/call links. */
export function normalisePhone(raw: string): string | null {
  const t = raw.trim().replace(/[\s()-]/g, "");
  if (!t) return null;
  if (!/^\+?\d{7,15}$/.test(t)) return null;
  if (t.startsWith("+")) return t;
  if (t.length === 11 && t.startsWith("0")) return `+91${t.slice(1)}`; // trunk 0 + 10-digit number
  if (t.startsWith("0")) return null; // other trunk-0 numbers can't be placed internationally
  if (t.length === 10) return `+91${t}`;
  if (t.length === 12 && t.startsWith("91")) return `+${t}`;
  return `+${t}`;
}

export function whatsappLink(phone: string | null, text: string): string {
  const digits = phone ? phone.replace(/\D/g, "") : "";
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
