"use client";

import { addDoc, collection, deleteDoc, updateDoc } from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { type Expense, type Settlement } from "@/lib/domain";
import { type Actor, log, stripId, sub, subDoc, versionedUpdate } from "./ops-core";
export type ExpenseDraft = Omit<
  Expense,
  "id" | "createdBy" | "createdAt" | "updatedAt" | "updatedBy" | "version" | "deletedAt"
>;

export async function addExpense(
  tripId: string,
  actor: Actor,
  draft: ExpenseDraft,
): Promise<string> {
  const now = Date.now();
  const ref = await addDoc(sub(tripId, "expenses"), {
    ...draft,
    createdBy: actor.uid,
    createdAt: now,
    updatedAt: now,
    updatedBy: actor.uid,
    version: 1,
    deletedAt: null,
  });
  await log(tripId, actor, "expense.add", `added “${draft.title}”`, {
    collection: "expenses",
    docId: ref.id,
    before: null,
  });
  return ref.id;
}

export async function updateExpense(
  tripId: string,
  actor: Actor,
  current: Expense,
  draft: Partial<ExpenseDraft>,
) {
  await versionedUpdate(subDoc(tripId, "expenses", current.id), current.version, {
    ...draft,
    updatedAt: Date.now(),
    updatedBy: actor.uid,
  });
  await log(tripId, actor, "expense.edit", `edited “${draft.title ?? current.title}”`, {
    collection: "expenses",
    docId: current.id,
    before: stripId(current),
  });
}

/** Soft delete so it can be undone from the activity feed. */
export async function deleteExpense(tripId: string, actor: Actor, current: Expense) {
  await versionedUpdate(subDoc(tripId, "expenses", current.id), current.version, {
    deletedAt: Date.now(),
    updatedAt: Date.now(),
    updatedBy: actor.uid,
  });
  await log(tripId, actor, "expense.delete", `deleted “${current.title}”`, {
    collection: "expenses",
    docId: current.id,
    before: stripId(current),
  });
}

export async function restoreExpense(tripId: string, actor: Actor, current: Expense) {
  await versionedUpdate(subDoc(tripId, "expenses", current.id), current.version, {
    deletedAt: null,
    updatedAt: Date.now(),
    updatedBy: actor.uid,
  });
  await log(tripId, actor, "expense.restore", `restored “${current.title}”`);
}

// ---------------------------------------------------------------- settlements

export async function recordSettlement(
  tripId: string,
  actor: Actor,
  s: Omit<Settlement, "id" | "createdBy">,
  labels?: { from: string; to: string; amount: string },
) {
  const ref = await addDoc(sub(tripId, "settlements"), { ...s, createdBy: actor.uid });
  const what = labels ? `${labels.from} → ${labels.to} ${labels.amount}` : "a payment";
  await log(
    tripId,
    actor,
    "settle.add",
    s.status === "pending"
      ? `said they paid ${what}, waiting for confirmation`
      : `recorded ${what}`,
  );
  return ref.id;
}

/** The receiver confirms ("Received") or declines ("I didn't get this") a pending payment. */
export async function answerPayment(
  tripId: string,
  actor: Actor,
  s: Settlement,
  accept: boolean,
  receiverNote: string,
  labels: { from: string; amount: string },
) {
  await updateDoc(subDoc(tripId, "settlements", s.id), {
    status: accept ? "confirmed" : "declined",
    receiverNote: receiverNote.trim() || null,
    confirmedAt: Date.now(),
    confirmedBy: actor.uid,
  });
  await log(
    tripId,
    actor,
    accept ? "settle.confirm" : "settle.decline",
    accept
      ? `confirmed receiving ${labels.amount} from ${labels.from}`
      : `said they did not receive ${labels.amount} from ${labels.from}`,
  );
}

export async function deleteSettlement(tripId: string, actor: Actor, id: string) {
  await deleteDoc(subDoc(tripId, "settlements", id));
  await log(tripId, actor, "settle.delete", `removed a recorded payment`);
}

// ---------------------------------------------------------------- helpers

/** The receiver asks the payer to pay. Stored so the payer sees it in their inbox on any device. */
export async function sendReminder(
  tripId: string,
  actor: Actor,
  r: { from: string; to: string; amount: number },
) {
  await addDoc(collection(firestore(), "trips", tripId, "reminders"), {
    ...r,
    at: Date.now(),
    createdBy: actor.uid,
  });
}
