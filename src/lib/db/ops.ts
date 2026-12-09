"use client";

import {
  arrayUnion,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { generateKeyBetween } from "fractional-indexing";
import { customAlphabet, nanoid } from "nanoid";
import { firestore } from "@/lib/firebase";
import { isRecord } from "@/lib/guards";
import {
  MEMBER_COLORS,
  type JoinPolicy,
  type Leg,
  type Member,
  type Stop,
  type Trip,
} from "@/lib/domain";
import { type Actor, log, stripId, subDoc, tripRef } from "./ops-core";
export { ConflictError, type Actor } from "./ops-core";
export * from "./ops-route";
export * from "./ops-money";

/** The avatar colour for the member at `index` (the palette repeats once everyone has one). */
export function memberColor(index: number): string {
  return MEMBER_COLORS[index % MEMBER_COLORS.length] ?? "#6366F1";
}

/** Join codes avoid look-alike characters (0/O, 1/I/L). */
const makeCode = customAlphabet("ABCDEFGHJKMNPQRSTUVWXYZ23456789", 6);

export interface NewTrip {
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  baseCurrency: string;
  timeZone: string;
  joinPolicy: JoinPolicy;
  budget?: number | null;
  coverEmoji?: string;
  originPlace?: { lat: number; lng: number; label: string } | null;
  destinationPlace?: { lat: number; lng: number; label: string } | null;
}

/** Creates the trip, the creator as Admin, the join code and the first two stops (origin → destination). */
export async function createTrip(
  actor: Actor,
  input: NewTrip,
  opts: { isDemo?: boolean; joinedAt?: number; skipStops?: boolean } = {},
): Promise<string> {
  const db = firestore();
  const tripId = nanoid(12);
  const joinCode = makeCode();
  const now = Date.now();
  const trip: Omit<Trip, "id"> = {
    name: input.name.trim(),
    origin: input.origin.trim(),
    destination: input.destination.trim(),
    startDate: input.startDate,
    endDate: input.endDate,
    baseCurrency: input.baseCurrency,
    timeZone: input.timeZone,
    status: "planning",
    joinCode,
    joinPolicy: input.joinPolicy,
    memberUids: [actor.uid],
    adminUids: [actor.uid],
    createdBy: actor.uid,
    createdAt: now,
    closedAt: null,
    budget: input.budget ?? null,
    coverEmoji: input.coverEmoji ?? "🧳",
    isDemo: opts.isDemo ?? false,
  };
  // The trip doc must exist before sub-collection rules can check membership.
  await setDoc(tripRef(tripId), trip);
  const batch = writeBatch(db);
  batch.set(doc(db, "joinCodes", joinCode), {
    tripId,
    tripName: trip.name,
    createdBy: actor.uid,
    createdAt: now,
  });
  const member: Omit<Member, "id"> = {
    uid: actor.uid,
    name: actor.name,
    role: "admin",
    color: memberColor(0),
    periods: [
      {
        joinedAt: opts.joinedAt ?? Math.min(now, startOfDay(input.startDate, input.timeZone)),
        leftAt: null,
      },
    ],
    createdAt: now,
  };
  batch.set(subDoc(tripId, "members", actor.uid), member);
  if (opts.skipStops) {
    await batch.commit();
    return tripId;
  }
  const p1 = generateKeyBetween(null, null);
  const p2 = generateKeyBetween(p1, null);
  const s1 = nanoid(10);
  const s2 = nanoid(10);
  const stop = (
    name: string,
    position: string,
    place?: NewTrip["originPlace"],
  ): Omit<Stop, "id"> => ({
    name,
    place: place?.label ?? name,
    lat: place?.lat ?? null,
    lng: place?.lng ?? null,
    position,
    arriveAt: null,
    departAt: null,
    notes: "",
    skippedBy: [],
    version: 1,
    updatedAt: now,
    updatedBy: actor.uid,
  });
  batch.set(subDoc(tripId, "stops", s1), stop(trip.origin, p1, input.originPlace));
  batch.set(subDoc(tripId, "stops", s2), stop(trip.destination, p2, input.destinationPlace));
  const leg: Omit<Leg, "id"> = {
    fromId: s1,
    toId: s2,
    mode: "car",
    updatedAt: now,
    updatedBy: actor.uid,
  };
  batch.set(subDoc(tripId, "legs", `${s1}__${s2}`), leg);
  await batch.commit();
  await log(tripId, actor, "trip.create", `created the trip “${trip.name}”`);
  return tripId;
}

export function startOfDay(date: string, timeZone: string): number {
  // Midnight of `date` in the trip's time zone, as epoch ms.
  const guess = Date.parse(`${date}T00:00:00Z`);
  const offset = tzOffsetMs(guess, timeZone);
  return guess - offset;
}

export function tzOffsetMs(t: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(t));
  const g = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUTC = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return asUTC - Math.floor(t / 1000) * 1000;
}

export async function updateTrip(
  tripId: string,
  actor: Actor,
  patch: Partial<Omit<Trip, "id">>,
  summary = "updated trip settings",
) {
  await updateDoc(tripRef(tripId), patch);
  await log(tripId, actor, "trip.update", summary);
}

export async function regenerateJoinCode(trip: Trip, actor: Actor) {
  const code = makeCode();
  const batch = writeBatch(firestore());
  batch.set(doc(firestore(), "joinCodes", code), {
    tripId: trip.id,
    tripName: trip.name,
    createdBy: actor.uid,
    createdAt: Date.now(),
  });
  batch.delete(doc(firestore(), "joinCodes", trip.joinCode));
  batch.update(tripRef(trip.id), { joinCode: code });
  await batch.commit();
  await log(trip.id, actor, "trip.code", "reset the invite link (old link no longer works)");
  return code;
}

export async function closeTrip(trip: Trip, actor: Actor, reopen = false) {
  await updateDoc(tripRef(trip.id), {
    status: reopen ? "active" : "closed",
    closedAt: reopen ? null : Date.now(),
  });
  await log(
    trip.id,
    actor,
    reopen ? "trip.reopen" : "trip.close",
    reopen ? "reopened the trip" : "closed the trip and generated the settlement",
  );
}

// ---------------------------------------------------------------- joining

export async function lookupJoinCode(
  code: string,
): Promise<{ tripId: string; tripName: string } | null> {
  const snap = await getDoc(doc(firestore(), "joinCodes", code.trim().toUpperCase()));
  return snap.exists() ? (snap.data() as { tripId: string; tripName: string }) : null;
}

/** Join an OPEN trip directly. The join time is recorded now (PDF §4.1.3). */
export async function joinOpenTrip(tripId: string, actor: Actor, memberCount: number) {
  await updateDoc(tripRef(tripId), { memberUids: arrayUnion(actor.uid) });
  const m: Omit<Member, "id"> = {
    uid: actor.uid,
    name: actor.name,
    role: "member",
    color: memberColor(memberCount),
    periods: [{ joinedAt: Date.now(), leftAt: null }],
    createdAt: Date.now(),
  };
  await setDoc(subDoc(tripId, "members", actor.uid), m);
  await log(tripId, actor, "member.join", "joined the trip");
}

export async function requestToJoin(tripId: string, actor: Actor) {
  await setDoc(subDoc(tripId, "joinRequests", actor.uid), {
    uid: actor.uid,
    name: actor.name,
    at: Date.now(),
  });
}

export async function cancelJoinRequest(tripId: string, uid: string) {
  await deleteDoc(subDoc(tripId, "joinRequests", uid));
}

/** Admin approves a request. Join time = approval time (when they actually became part of the trip). */
export async function approveJoin(
  trip: Trip,
  admin: Actor,
  req: { uid: string; name: string },
  memberCount: number,
  joinedAt = Date.now(),
) {
  const batch = writeBatch(firestore());
  batch.update(tripRef(trip.id), { memberUids: arrayUnion(req.uid) });
  const m: Omit<Member, "id"> = {
    uid: req.uid,
    name: req.name,
    role: "member",
    color: memberColor(memberCount),
    periods: [{ joinedAt, leftAt: null }],
    createdAt: Date.now(),
  };
  batch.set(subDoc(trip.id, "members", req.uid), m);
  batch.delete(subDoc(trip.id, "joinRequests", req.uid));
  await batch.commit();
  await log(trip.id, admin, "member.approve", `approved ${req.name}'s request to join`);
}

export async function rejectJoin(trip: Trip, admin: Actor, req: { uid: string; name: string }) {
  await deleteDoc(subDoc(trip.id, "joinRequests", req.uid));
  await log(trip.id, admin, "member.reject", `declined ${req.name}'s request to join`);
}

/** Admin adds someone who isn't using the app (e.g. a parent). They can still be split with. */
export async function addOfflineMember(
  trip: Trip,
  admin: Actor,
  name: string,
  joinedAt: number,
  memberCount: number,
) {
  const id = `m_${nanoid(8)}`;
  const m: Omit<Member, "id"> = {
    uid: null,
    name: name.trim(),
    role: "member",
    color: memberColor(memberCount),
    periods: [{ joinedAt, leftAt: null }],
    createdAt: Date.now(),
  };
  await setDoc(subDoc(trip.id, "members", id), m);
  await log(trip.id, admin, "member.add", `added ${m.name} to the trip`);
  return id;
}

export async function updateMember(
  tripId: string,
  actor: Actor,
  member: Member,
  patch: Partial<Omit<Member, "id">>,
  summary: string,
) {
  await updateDoc(subDoc(tripId, "members", member.id), patch);
  await log(tripId, actor, "member.update", summary, {
    collection: "members",
    docId: member.id,
    before: stripId(member),
  });
}

export async function setRole(trip: Trip, actor: Actor, member: Member, role: "admin" | "member") {
  if (!member.uid) throw new Error("Only people using the app can be admins.");
  if (role === "member" && trip.adminUids.length <= 1 && trip.adminUids.includes(member.uid)) {
    throw new Error("A trip needs at least one admin.");
  }
  const batch = writeBatch(firestore());
  batch.update(subDoc(trip.id, "members", member.id), { role });
  batch.update(tripRef(trip.id), {
    adminUids:
      role === "admin"
        ? [...new Set([...trip.adminUids, member.uid])]
        : trip.adminUids.filter((u) => u !== member.uid),
  });
  await batch.commit();
  await log(
    trip.id,
    actor,
    "member.role",
    `made ${member.name} ${role === "admin" ? "an admin" : "a member"}`,
  );
}

/** Mark a member as left from a given time (PDF §4.1.4). Not charged for later expenses. */
export async function markLeft(
  tripId: string,
  actor: Actor,
  member: Member,
  leftAt: number | null,
) {
  const periods = member.periods.map((p, i) =>
    i === member.periods.length - 1 ? { ...p, leftAt } : p,
  );
  await updateMember(
    tripId,
    actor,
    member,
    { periods },
    leftAt ? `marked ${member.name} as left` : `marked ${member.name} as back on the trip`,
  );
}

export async function rejoin(tripId: string, actor: Actor, member: Member, at = Date.now()) {
  await updateMember(
    tripId,
    actor,
    member,
    { periods: [...member.periods, { joinedAt: at, leftAt: null }] },
    `${member.name} re-joined the trip`,
  );
}

/** Presence heartbeat (no activity log entry). */
export async function touchPresence(tripId: string, memberId: string, viewing?: string) {
  try {
    await updateDoc(subDoc(tripId, "members", memberId), {
      lastSeenAt: Date.now(),
      viewing: viewing ?? null,
    });
  } catch {
    /* offline or closed: ignore */
  }
}

// ---------------------------------------------------------------- private profile

/** Private per-person profile (only readable by its owner): phone kept hidden, insight cache, trip list. */
export interface PrivateProfile {
  phone?: string | null;
  phonePublic?: boolean;
  trips?: { id: string; name: string; emoji?: string; at: number }[];
  insights?: { hash: string; at: number; data: unknown } | null;
}
export const userRef = (uid: string) => doc(firestore(), "users", uid);
/** The phone fields of a users/{uid} document, each kept only if it has the right type. */
export function readPrivateProfile(data: unknown): PrivateProfile {
  if (!isRecord(data)) return {};
  const { phone, phonePublic } = data;
  return {
    ...(typeof phone === "string" || phone === null ? { phone } : {}),
    ...(typeof phonePublic === "boolean" ? { phonePublic } : {}),
  };
}
export async function getPrivateProfile(uid: string): Promise<PrivateProfile> {
  try {
    const s = await getDoc(userRef(uid));
    return readPrivateProfile(s.data());
  } catch {
    return {};
  }
}
export async function savePrivateProfile(uid: string, patch: Partial<PrivateProfile>) {
  await setDoc(userRef(uid), patch, { merge: true });
}
