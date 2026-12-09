"use client";

import { setDoc, writeBatch, type WriteBatch } from "firebase/firestore";
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";
import { nanoid } from "nanoid";
import { firestore } from "@/lib/firebase";
import { type Leg, type Stop, type TravelMode } from "@/lib/domain";
import { type Actor, log, stripId, subDoc, versionedUpdate } from "./ops-core";

/** The old leg before→after is split in two; both inherit its travel mode. */
function setSplitLegs(
  batch: WriteBatch,
  split: {
    tripId: string;
    actor: Actor;
    legs: Leg[];
    before: Stop | null;
    after: Stop | null;
    id: string;
    now: number;
  },
) {
  const { tripId, actor, legs, before, after, id, now } = split;
  const oldLeg =
    before && after
      ? legs.find((leg) => leg.fromId === before.id && leg.toId === after.id)
      : undefined;
  const mode: TravelMode = oldLeg?.mode ?? "car";
  const base = { mode, updatedAt: now, updatedBy: actor.uid };
  if (before) {
    batch.set(subDoc(tripId, "legs", `${before.id}__${id}`), {
      fromId: before.id,
      toId: id,
      ...base,
    });
  }
  if (after) {
    batch.set(subDoc(tripId, "legs", `${id}__${after.id}`), {
      fromId: id,
      toId: after.id,
      ...base,
    });
  }
  if (oldLeg) batch.delete(subDoc(tripId, "legs", oldLeg.id)); // replaced by the two legs above
}

export async function addStop(
  tripId: string,
  actor: Actor,
  stops: Stop[],
  legs: Leg[],
  input: {
    name: string;
    place?: string;
    lat?: number | null;
    lng?: number | null;
    arriveAt?: number | null;
    departAt?: number | null;
    notes?: string;
  },
  /** Insert after this index (−1 = at the start). Defaults to before the destination. */
  afterIndex = stops.length - 2,
): Promise<string> {
  const before = stops[afterIndex] ?? null;
  const after = stops[afterIndex + 1] ?? null;
  const position = generateKeyBetween(before?.position ?? null, after?.position ?? null);
  const id = nanoid(10);
  const now = Date.now();
  const batch = writeBatch(firestore());
  batch.set(subDoc(tripId, "stops", id), {
    name: input.name.trim(),
    place: input.place ?? input.name,
    lat: input.lat ?? null,
    lng: input.lng ?? null,
    position,
    arriveAt: input.arriveAt ?? null,
    departAt: input.departAt ?? null,
    notes: input.notes ?? "",
    skippedBy: [],
    version: 1,
    updatedAt: now,
    updatedBy: actor.uid,
  } satisfies Omit<Stop, "id">);
  setSplitLegs(batch, { tripId, actor, legs, before, after, id, now });
  await batch.commit();
  await log(
    tripId,
    actor,
    "stop.add",
    before && after
      ? `added ${input.name} between ${before.name} and ${after.name}`
      : `added stop ${input.name}`,
  );
  return id;
}

/**
 * Optimistic-concurrency update: succeeds only if nobody changed the stop since `stop.version`.
 * Firestore rules also enforce version+1, so even a buggy client can't overwrite blindly.
 */
export async function updateStop(
  tripId: string,
  actor: Actor,
  stop: Stop,
  patch: Partial<Omit<Stop, "id" | "version">>,
) {
  const ref = subDoc(tripId, "stops", stop.id);
  await versionedUpdate(ref, stop.version, {
    ...patch,
    updatedAt: Date.now(),
    updatedBy: actor.uid,
  });
  await log(tripId, actor, "stop.edit", `edited stop ${patch.name ?? stop.name}`, {
    collection: "stops",
    docId: stop.id,
    before: stripId(stop),
  });
}

/** Moves a stop to a new index. Only the moved stop's position changes. */
export async function moveStop(
  tripId: string,
  actor: Actor,
  stops: Stop[],
  from: number,
  to: number,
) {
  if (from === to) return;
  const rest = stops.filter((_, i) => i !== from);
  const prev = rest[to - 1] ?? null;
  const next = rest[to] ?? null;
  const position = generateKeyBetween(prev?.position ?? null, next?.position ?? null);
  const s = stops[from];
  if (!s) throw new Error("That stop no longer exists. Try again.");
  await versionedUpdate(subDoc(tripId, "stops", s.id), s.version, {
    position,
    updatedAt: Date.now(),
    updatedBy: actor.uid,
  });
  await log(tripId, actor, "stop.move", `moved ${s.name} in the route`);
}

/**
 * Puts the whole route in a new order (e.g. the suggested shortest order) in one atomic batch.
 * Every stop gets a fresh position and version+1, so the rules reject it if anyone changed a stop meanwhile.
 */
export async function reorderStops(
  tripId: string,
  actor: Actor,
  stops: Stop[],
  orderedIds: string[],
) {
  const byId = new Map(stops.map((s) => [s.id, s]));
  if (orderedIds.length !== stops.length || orderedIds.some((id) => !byId.has(id))) {
    throw new Error("The route changed. Try again.");
  }
  const positions = generateNKeysBetween(null, null, orderedIds.length);
  const batch = writeBatch(firestore());
  const now = Date.now();
  orderedIds.forEach((id, i) => {
    const s = byId.get(id);
    if (!s) return;
    batch.update(subDoc(tripId, "stops", id), {
      position: positions[i],
      version: s.version + 1,
      updatedAt: now,
      updatedBy: actor.uid,
    });
  });
  await batch.commit();
  await log(tripId, actor, "stop.move", "put the route in the shortest order");
}

export async function deleteStop(
  tripId: string,
  actor: Actor,
  stops: Stop[],
  legs: Leg[],
  index: number,
) {
  const s = stops[index];
  if (!s) throw new Error("That stop no longer exists. Try again.");
  const prev = stops[index - 1];
  const next = stops[index + 1];
  const batch = writeBatch(firestore());
  batch.delete(subDoc(tripId, "stops", s.id));
  for (const l of legs) {
    if (l.fromId === s.id || l.toId === s.id) batch.delete(subDoc(tripId, "legs", l.id));
  }
  if (prev && next) {
    const keep = legs.find((l) => l.fromId === prev.id && l.toId === s.id);
    batch.set(subDoc(tripId, "legs", `${prev.id}__${next.id}`), {
      fromId: prev.id,
      toId: next.id,
      mode: keep?.mode ?? "car",
      updatedAt: Date.now(),
      updatedBy: actor.uid,
    });
  }
  await batch.commit();
  await log(tripId, actor, "stop.delete", `removed stop ${s.name}`, {
    collection: "stops",
    docId: s.id,
    before: stripId(s),
  });
}

/** Set/replace the leg between two consecutive stops (creates it if the route changed). */
export async function setLeg(
  tripId: string,
  actor: Actor,
  fromId: string,
  toId: string,
  patch: Partial<Omit<Leg, "id" | "fromId" | "toId">>,
  label?: string,
) {
  await setDoc(
    subDoc(tripId, "legs", `${fromId}__${toId}`),
    { fromId, toId, ...patch, updatedAt: Date.now(), updatedBy: actor.uid },
    { merge: true },
  );
  if (label) await log(tripId, actor, "leg.mode", label);
}
