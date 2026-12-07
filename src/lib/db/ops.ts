"use client";

import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentReference,
} from "firebase/firestore";
import { generateKeyBetween } from "fractional-indexing";
import { customAlphabet, nanoid } from "nanoid";
import { firestore } from "@/lib/firebase";
import {
  MEMBER_COLORS,
  type Activity,
  type Expense,
  type JoinPolicy,
  type Leg,
  type Member,
  type Settlement,
  type Stop,
  type TravelMode,
  type Trip,
} from "@/lib/domain";

/** Join codes avoid look-alike characters (0/O, 1/I/L). */
const makeCode = customAlphabet("ABCDEFGHJKMNPQRSTUVWXYZ23456789", 6);

const tripRef = (tripId: string) => doc(firestore(), "trips", tripId);
const sub = (tripId: string, name: string) => collection(firestore(), "trips", tripId, name);
const subDoc = (tripId: string, name: string, id: string) => doc(firestore(), "trips", tripId, name, id);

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

async function log(tripId: string, actor: Actor, type: string, summary: string, undo: Activity["undo"] = null) {
  const a: Omit<Activity, "id"> = { actorUid: actor.uid, actorName: actor.name, type, summary, at: Date.now(), undo };
  // Activity is best effort; never block the real action on it.
  try {
    await addDoc(sub(tripId, "activity"), a);
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------- trips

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
export async function createTrip(actor: Actor, input: NewTrip, opts: { isDemo?: boolean; joinedAt?: number; skipStops?: boolean } = {}): Promise<string> {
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
  batch.set(doc(db, "joinCodes", joinCode), { tripId, tripName: trip.name, createdBy: actor.uid, createdAt: now });
  const member: Omit<Member, "id"> = {
    uid: actor.uid,
    name: actor.name,
    role: "admin",
    color: MEMBER_COLORS[0],
    periods: [{ joinedAt: opts.joinedAt ?? Math.min(now, startOfDay(input.startDate, input.timeZone)), leftAt: null }],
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
  const stop = (id: string, name: string, position: string, place?: NewTrip["originPlace"]): Omit<Stop, "id"> => ({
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
  batch.set(subDoc(tripId, "stops", s1), stop(s1, trip.origin, p1, input.originPlace));
  batch.set(subDoc(tripId, "stops", s2), stop(s2, trip.destination, p2, input.destinationPlace));
  const leg: Omit<Leg, "id"> = { fromId: s1, toId: s2, mode: "car", updatedAt: now, updatedBy: actor.uid };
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
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(t));
  const g = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const asUTC = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return asUTC - Math.floor(t / 1000) * 1000;
}

export async function updateTrip(tripId: string, actor: Actor, patch: Partial<Omit<Trip, "id">>, summary = "updated trip settings") {
  await updateDoc(tripRef(tripId), patch);
  await log(tripId, actor, "trip.update", summary);
}

export async function regenerateJoinCode(trip: Trip, actor: Actor) {
  const code = makeCode();
  const batch = writeBatch(firestore());
  batch.set(doc(firestore(), "joinCodes", code), { tripId: trip.id, tripName: trip.name, createdBy: actor.uid, createdAt: Date.now() });
  batch.delete(doc(firestore(), "joinCodes", trip.joinCode));
  batch.update(tripRef(trip.id), { joinCode: code });
  await batch.commit();
  await log(trip.id, actor, "trip.code", "reset the invite link (old link no longer works)");
  return code;
}

export async function closeTrip(trip: Trip, actor: Actor, reopen = false) {
  await updateDoc(tripRef(trip.id), { status: reopen ? "active" : "closed", closedAt: reopen ? null : Date.now() });
  await log(trip.id, actor, reopen ? "trip.reopen" : "trip.close", reopen ? "reopened the trip" : "closed the trip and generated the settlement");
}

// ---------------------------------------------------------------- joining

export async function lookupJoinCode(code: string): Promise<{ tripId: string; tripName: string } | null> {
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
    color: MEMBER_COLORS[memberCount % MEMBER_COLORS.length],
    periods: [{ joinedAt: Date.now(), leftAt: null }],
    createdAt: Date.now(),
  };
  await setDoc(subDoc(tripId, "members", actor.uid), m);
  await log(tripId, actor, "member.join", "joined the trip");
}

export async function requestToJoin(tripId: string, actor: Actor) {
  await setDoc(subDoc(tripId, "joinRequests", actor.uid), { uid: actor.uid, name: actor.name, at: Date.now() });
}

export async function cancelJoinRequest(tripId: string, uid: string) {
  await deleteDoc(subDoc(tripId, "joinRequests", uid));
}

/** Admin approves a request. Join time = approval time (when they actually became part of the trip). */
export async function approveJoin(trip: Trip, admin: Actor, req: { uid: string; name: string }, memberCount: number, joinedAt = Date.now()) {
  const batch = writeBatch(firestore());
  batch.update(tripRef(trip.id), { memberUids: arrayUnion(req.uid) });
  const m: Omit<Member, "id"> = {
    uid: req.uid,
    name: req.name,
    role: "member",
    color: MEMBER_COLORS[memberCount % MEMBER_COLORS.length],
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
export async function addOfflineMember(trip: Trip, admin: Actor, name: string, joinedAt: number, memberCount: number) {
  const id = `m_${nanoid(8)}`;
  const m: Omit<Member, "id"> = { uid: null, name: name.trim(), role: "member", color: MEMBER_COLORS[memberCount % MEMBER_COLORS.length], periods: [{ joinedAt, leftAt: null }], createdAt: Date.now() };
  await setDoc(subDoc(trip.id, "members", id), m);
  await log(trip.id, admin, "member.add", `added ${m.name} to the trip`);
  return id;
}

export async function updateMember(tripId: string, actor: Actor, member: Member, patch: Partial<Omit<Member, "id">>, summary: string) {
  await updateDoc(subDoc(tripId, "members", member.id), patch);
  await log(tripId, actor, "member.update", summary, { collection: "members", docId: member.id, before: stripId(member) });
}

export async function setRole(trip: Trip, actor: Actor, member: Member, role: "admin" | "member") {
  if (!member.uid) throw new Error("Only people using the app can be admins.");
  if (role === "member" && trip.adminUids.length <= 1 && trip.adminUids.includes(member.uid)) throw new Error("A trip needs at least one admin.");
  const batch = writeBatch(firestore());
  batch.update(subDoc(trip.id, "members", member.id), { role });
  batch.update(tripRef(trip.id), { adminUids: role === "admin" ? [...new Set([...trip.adminUids, member.uid])] : trip.adminUids.filter((u) => u !== member.uid) });
  await batch.commit();
  await log(trip.id, actor, "member.role", `made ${member.name} ${role === "admin" ? "an admin" : "a member"}`);
}

/** Mark a member as left from a given time (PDF §4.1.4). Not charged for later expenses. */
export async function markLeft(tripId: string, actor: Actor, member: Member, leftAt: number | null) {
  const periods = member.periods.map((p, i) => (i === member.periods.length - 1 ? { ...p, leftAt } : p));
  await updateMember(tripId, actor, member, { periods }, leftAt ? `marked ${member.name} as left` : `marked ${member.name} as back on the trip`);
}

export async function rejoin(tripId: string, actor: Actor, member: Member, at = Date.now()) {
  await updateMember(tripId, actor, member, { periods: [...member.periods, { joinedAt: at, leftAt: null }] }, `${member.name} re-joined the trip`);
}

/** Presence heartbeat (no activity log entry). */
export async function touchPresence(tripId: string, memberId: string, viewing?: string) {
  try {
    await updateDoc(subDoc(tripId, "members", memberId), { lastSeenAt: Date.now(), viewing: viewing ?? null });
  } catch {
    /* offline or closed: ignore */
  }
}

// ---------------------------------------------------------------- stops & legs

export async function addStop(
  tripId: string,
  actor: Actor,
  stops: Stop[],
  legs: Leg[],
  input: { name: string; place?: string; lat?: number | null; lng?: number | null; arriveAt?: number | null; departAt?: number | null; notes?: string },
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
  // The old leg before→after is split in two; both inherit its travel mode.
  const oldLeg = before && after ? legs.find((l) => l.fromId === before.id && l.toId === after.id) : undefined;
  const mode: TravelMode = oldLeg?.mode ?? "car";
  if (before) batch.set(subDoc(tripId, "legs", `${before.id}__${id}`), { fromId: before.id, toId: id, mode, updatedAt: now, updatedBy: actor.uid });
  if (after) batch.set(subDoc(tripId, "legs", `${id}__${after.id}`), { fromId: id, toId: after.id, mode, updatedAt: now, updatedBy: actor.uid });
  await batch.commit();
  await log(tripId, actor, "stop.add", before && after ? `added ${input.name} between ${before.name} and ${after.name}` : `added stop ${input.name}`);
  return id;
}

/**
 * Optimistic-concurrency update: succeeds only if nobody changed the stop since `stop.version`.
 * Firestore rules also enforce version+1, so even a buggy client can't overwrite blindly.
 */
export async function updateStop(tripId: string, actor: Actor, stop: Stop, patch: Partial<Omit<Stop, "id" | "version">>) {
  const ref = subDoc(tripId, "stops", stop.id);
  await versionedUpdate(ref, stop.version, { ...patch, updatedAt: Date.now(), updatedBy: actor.uid });
  await log(tripId, actor, "stop.edit", `edited stop ${patch.name ?? stop.name}`, { collection: "stops", docId: stop.id, before: stripId(stop) });
}

/** Moves a stop to a new index. Only the moved stop's position changes. */
export async function moveStop(tripId: string, actor: Actor, stops: Stop[], from: number, to: number) {
  if (from === to) return;
  const rest = stops.filter((_, i) => i !== from);
  const prev = rest[to - 1] ?? null;
  const next = rest[to] ?? null;
  const position = generateKeyBetween(prev?.position ?? null, next?.position ?? null);
  const s = stops[from];
  await versionedUpdate(subDoc(tripId, "stops", s.id), s.version, { position, updatedAt: Date.now(), updatedBy: actor.uid });
  await log(tripId, actor, "stop.move", `moved ${s.name} in the route`);
}

export async function deleteStop(tripId: string, actor: Actor, stops: Stop[], legs: Leg[], index: number) {
  const s = stops[index];
  const prev = stops[index - 1];
  const next = stops[index + 1];
  const batch = writeBatch(firestore());
  batch.delete(subDoc(tripId, "stops", s.id));
  for (const l of legs) if (l.fromId === s.id || l.toId === s.id) batch.delete(subDoc(tripId, "legs", l.id));
  if (prev && next) {
    const keep = legs.find((l) => l.fromId === prev.id && l.toId === s.id);
    batch.set(subDoc(tripId, "legs", `${prev.id}__${next.id}`), { fromId: prev.id, toId: next.id, mode: keep?.mode ?? "car", updatedAt: Date.now(), updatedBy: actor.uid });
  }
  await batch.commit();
  await log(tripId, actor, "stop.delete", `removed stop ${s.name}`, { collection: "stops", docId: s.id, before: stripId(s) });
}

/** Set/replace the leg between two consecutive stops (creates it if the route changed). */
export async function setLeg(tripId: string, actor: Actor, fromId: string, toId: string, patch: Partial<Omit<Leg, "id" | "fromId" | "toId">>, label?: string) {
  await setDoc(subDoc(tripId, "legs", `${fromId}__${toId}`), { fromId, toId, ...patch, updatedAt: Date.now(), updatedBy: actor.uid }, { merge: true });
  if (label) await log(tripId, actor, "leg.mode", label);
}

// ---------------------------------------------------------------- expenses

export type ExpenseDraft = Omit<Expense, "id" | "createdBy" | "createdAt" | "updatedAt" | "updatedBy" | "version" | "deletedAt">;

export async function addExpense(tripId: string, actor: Actor, draft: ExpenseDraft): Promise<string> {
  const now = Date.now();
  const ref = await addDoc(sub(tripId, "expenses"), { ...draft, createdBy: actor.uid, createdAt: now, updatedAt: now, updatedBy: actor.uid, version: 1, deletedAt: null });
  await log(tripId, actor, "expense.add", `added “${draft.title}”`, { collection: "expenses", docId: ref.id, before: null });
  return ref.id;
}

export async function updateExpense(tripId: string, actor: Actor, current: Expense, draft: Partial<ExpenseDraft>) {
  await versionedUpdate(subDoc(tripId, "expenses", current.id), current.version, { ...draft, updatedAt: Date.now(), updatedBy: actor.uid });
  await log(tripId, actor, "expense.edit", `edited “${draft.title ?? current.title}”`, { collection: "expenses", docId: current.id, before: stripId(current) });
}

/** Soft delete so it can be undone from the activity feed. */
export async function deleteExpense(tripId: string, actor: Actor, current: Expense) {
  await versionedUpdate(subDoc(tripId, "expenses", current.id), current.version, { deletedAt: Date.now(), updatedAt: Date.now(), updatedBy: actor.uid });
  await log(tripId, actor, "expense.delete", `deleted “${current.title}”`, { collection: "expenses", docId: current.id, before: stripId(current) });
}

export async function restoreExpense(tripId: string, actor: Actor, current: Expense) {
  await versionedUpdate(subDoc(tripId, "expenses", current.id), current.version, { deletedAt: null, updatedAt: Date.now(), updatedBy: actor.uid });
  await log(tripId, actor, "expense.restore", `restored “${current.title}”`);
}

// ---------------------------------------------------------------- settlements

export async function recordSettlement(tripId: string, actor: Actor, s: Omit<Settlement, "id" | "createdBy">, labels?: { from: string; to: string; amount: string }) {
  const ref = await addDoc(sub(tripId, "settlements"), { ...s, createdBy: actor.uid });
  const what = labels ? `${labels.from} → ${labels.to} ${labels.amount}` : "a payment";
  await log(tripId, actor, "settle.add", s.status === "pending" ? `said they paid ${what}, waiting for confirmation` : `recorded ${what}`);
  return ref.id;
}

/** The receiver confirms ("Received") or declines ("I didn't get this") a pending payment. */
export async function answerPayment(tripId: string, actor: Actor, s: Settlement, accept: boolean, receiverNote: string, labels: { from: string; amount: string }) {
  await updateDoc(subDoc(tripId, "settlements", s.id), {
    status: accept ? "confirmed" : "declined",
    receiverNote: receiverNote.trim() || null,
    confirmedAt: Date.now(),
    confirmedBy: actor.uid,
  });
  await log(tripId, actor, accept ? "settle.confirm" : "settle.decline", accept ? `confirmed receiving ${labels.amount} from ${labels.from}` : `said they did not receive ${labels.amount} from ${labels.from}`);
}

/** Private per-person profile (only readable by its owner): phone kept hidden, insight cache, trip list. */
export interface PrivateProfile {
  phone?: string | null;
  phonePublic?: boolean;
  trips?: { id: string; name: string; emoji?: string; at: number }[];
  insights?: { hash: string; at: number; data: unknown } | null;
}
export const userRef = (uid: string) => doc(firestore(), "users", uid);
export async function getPrivateProfile(uid: string): Promise<PrivateProfile> {
  try {
    const s = await getDoc(userRef(uid));
    return (s.data() as PrivateProfile) ?? {};
  } catch {
    return {};
  }
}
export async function savePrivateProfile(uid: string, patch: Partial<PrivateProfile>) {
  await setDoc(userRef(uid), patch, { merge: true });
}

export async function deleteSettlement(tripId: string, actor: Actor, id: string) {
  await deleteDoc(subDoc(tripId, "settlements", id));
  await log(tripId, actor, "settle.delete", `removed a recorded payment`);
}

// ---------------------------------------------------------------- helpers

async function versionedUpdate(ref: DocumentReference, expectedVersion: number, patch: Record<string, unknown>) {
  await runTransaction(firestore(), async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new ConflictError(null);
    const cur = snap.data() as { version: number };
    if (cur.version !== expectedVersion) throw new ConflictError({ id: snap.id, ...cur });
    tx.update(ref, { ...patch, version: expectedVersion + 1 });
  });
}

function stripId<T extends { id: string }>(x: T): Record<string, unknown> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, ...rest } = x;
  return rest as Record<string, unknown>;
}

/** The receiver asks the payer to pay. Stored so the payer sees it in their inbox on any device. */
export async function sendReminder(tripId: string, actor: Actor, r: { from: string; to: string; amount: number }) {
  await addDoc(collection(firestore(), "trips", tripId, "reminders"), { ...r, at: Date.now(), createdBy: actor.uid });
}
