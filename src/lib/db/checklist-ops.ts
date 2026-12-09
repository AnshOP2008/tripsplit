"use client";

import { addDoc, collection, deleteDoc, doc, updateDoc } from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import type { ChecklistItem } from "@/lib/domain";

const col = (tripId: string) => collection(firestore(), "trips", tripId, "checklist");

export async function addItem(
  tripId: string,
  uid: string,
  text: string,
  kind: ChecklistItem["kind"],
  assignee: string | null,
) {
  const t = text.trim().slice(0, 120);
  if (!t) return;
  await addDoc(col(tripId), {
    text: t,
    kind,
    done: false,
    doneBy: null,
    assignee,
    createdBy: uid,
    createdAt: Date.now(),
  });
}
export async function toggleItem(tripId: string, item: ChecklistItem, memberId: string) {
  await updateDoc(doc(col(tripId), item.id), {
    done: !item.done,
    doneBy: item.done ? null : memberId,
  });
}
export async function assignItem(tripId: string, item: ChecklistItem, assignee: string | null) {
  await updateDoc(doc(col(tripId), item.id), { assignee });
}
export async function removeItem(tripId: string, item: ChecklistItem) {
  await deleteDoc(doc(col(tripId), item.id));
}
