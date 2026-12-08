"use client";

import { addDoc, collection, doc, runTransaction, type DocumentReference } from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { type Activity } from "@/lib/domain";

export const tripRef = (tripId: string) => doc(firestore(), "trips", tripId);
export const sub = (tripId: string, name: string) => collection(firestore(), "trips", tripId, name);
export const subDoc = (tripId: string, name: string, id: string) => doc(firestore(), "trips", tripId, name, id);

export class ConflictError extends Error {
  constructor(public current: unknown) {
    super("Someone else changed this while you were editing. Review their change and try again.");
    this.name = "ConflictError";
  }
}

export interface Actor {
  uid: string;
  name: string;
}

export async function log(tripId: string, actor: Actor, type: string, summary: string, undo: Activity["undo"] = null) {
  const a: Omit<Activity, "id"> = { actorUid: actor.uid, actorName: actor.name, type, summary, at: Date.now(), undo };
  // Activity is best effort; never block the real action on it.
  try {
    await addDoc(sub(tripId, "activity"), a);
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------- versioned writes

/** Writes `patch` only if the stored version is still `expectedVersion`, bumping it by one (rules enforce the same). */
export async function versionedUpdate(ref: DocumentReference, expectedVersion: number, patch: Record<string, unknown>) {
  await runTransaction(firestore(), async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new ConflictError(null);
    const cur = snap.data() as { version: number };
    if (cur.version !== expectedVersion) throw new ConflictError({ id: snap.id, ...cur });
    tx.update(ref, { ...patch, version: expectedVersion + 1 });
  });
}

export function stripId<T extends { id: string }>(x: T): Record<string, unknown> {
  const rest: Record<string, unknown> = { ...x };
  delete rest.id; // the id is the document key, not a field
  return rest;
}
