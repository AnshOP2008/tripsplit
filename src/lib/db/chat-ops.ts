"use client";

import { addDoc, collection, deleteField, doc, updateDoc } from "firebase/firestore";
import { nanoid } from "nanoid";
import { firestore } from "@/lib/firebase";
import type { Channel, Claim, Message } from "@/lib/domain";

/** Chat writes. Security rules: group messages are visible to all members, dm messages only to their two people. */

export interface Author {
  uid: string;
  memberId: string;
  name: string;
}

const msgs = (tripId: string) => collection(firestore(), "trips", tripId, "messages");
const msgDoc = (tripId: string, id: string) => doc(firestore(), "trips", tripId, "messages", id);

/** Where a message goes: a group section, or a private chat with one person. */
export type Target = { scope: "group"; section: string } | { scope: "dm"; withUid: string };

export const dmUidsFor = (a: string, b: string) => [a, b].sort();

export type NewMessage = Pick<Message, "kind"> &
  Partial<Pick<Message, "text" | "image" | "replyTo" | "poll" | "bill">>;

export async function sendMessage(tripId: string, author: Author, target: Target, m: NewMessage) {
  const base = {
    authorUid: author.uid,
    authorId: author.memberId,
    authorName: author.name,
    at: Date.now(),
    kind: m.kind,
    text: (m.text ?? "").trim().slice(0, 2000),
    image: m.image ?? null,
    replyTo: m.replyTo ?? null,
    poll: m.poll ?? null,
    bill: m.bill ?? null,
    pinned: false,
    deleted: false,
  };
  const where =
    target.scope === "group"
      ? { scope: "group", section: target.section, dmUids: null }
      : { scope: "dm", section: null, dmUids: dmUidsFor(author.uid, target.withUid) };
  const ref = await addDoc(msgs(tripId), { ...base, ...where });
  return ref.id;
}

export async function createChannel(
  tripId: string,
  uid: string,
  name: string,
  emoji: string,
): Promise<string> {
  const clean = name
    .trim()
    .toLowerCase()
    .replace(/^#/, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-")
    .slice(0, 30);
  if (!clean) throw new Error("Give the section a name");
  const c: Omit<Channel, "id"> = {
    name: clean,
    emoji: emoji || "📌",
    createdBy: uid,
    createdAt: Date.now(),
  };
  const ref = await addDoc(collection(firestore(), "trips", tripId, "channels"), c);
  return ref.id;
}

/** One vote per person; voting again moves it, voting the same option again removes it. */
export async function vote(tripId: string, m: Message, uid: string, optionId: string) {
  const current = m.votes?.[uid];
  await updateDoc(msgDoc(tripId, m.id), {
    [`votes.${uid}`]: current === optionId ? deleteField() : optionId,
  });
}

export async function setClaim(
  tripId: string,
  messageId: string,
  uid: string,
  claim: Claim | null,
) {
  await updateDoc(msgDoc(tripId, messageId), { [`claims.${uid}`]: claim ?? deleteField() });
}

export async function setPinned(tripId: string, messageId: string, pinned: boolean) {
  await updateDoc(msgDoc(tripId, messageId), { pinned });
}

export async function deleteMessage(tripId: string, messageId: string) {
  await updateDoc(msgDoc(tripId, messageId), {
    deleted: true,
    text: "",
    image: null,
    pinned: false,
  });
}

export const newOptionId = () => nanoid(6);

/** Record on the bill message that it became an expense (only the payer, the poster or an admin). */
export async function markBillAdded(
  tripId: string,
  m: Message,
  expenseId: string,
  remainder: "payer" | "equal",
) {
  await updateDoc(msgDoc(tripId, m.id), { bill: { ...m.bill, expenseId, remainder } });
}
