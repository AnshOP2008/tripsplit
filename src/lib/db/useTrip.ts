"use client";

import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type CollectionReference,
  type Query,
} from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import { firestore } from "@/lib/firebase";
import { record } from "./records";
import type {
  Activity,
  Channel,
  ChecklistItem,
  Reminder,
  Expense,
  JoinRequest,
  Leg,
  Member,
  Message,
  Settlement,
  Stop,
  Trip,
} from "@/lib/domain";
import type { ExpenseInput, MemberInfo, SettlementInput } from "@/lib/money";

export interface TripData {
  trip: Trip | null;
  members: Member[];
  stops: Stop[];
  legs: Leg[];
  expenses: Expense[]; // excludes soft-deleted
  deletedExpenses: Expense[];
  settlements: Settlement[];
  activity: Activity[];
  joinRequests: JoinRequest[];
  /** Custom chat sections. */
  channels: Channel[];
  /** Group messages and my private messages, oldest first. */
  messages: Message[];
  /** Shared packing list and to-dos. */
  checklist: ChecklistItem[];
  reminders: Reminder[];
  /** "loading" until the trip doc arrives; "denied" if this device is not a member. */
  status: "loading" | "ready" | "denied" | "missing" | "error";
  error: string | null;
  /** True while any write is still waiting for the server (offline queue). */
  pendingWrites: boolean;
}

/**
 * Real-time subscription to everything in a trip. Every change by any member
 * (expense, stop, mode, member) arrives here within ~1 second, no refresh needed.
 */
export function useTrip(tripId: string | null, uid: string | null, isAdmin: boolean): TripData {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [stops, setStops] = useState<Stop[]>([]);
  const [legs, setLegs] = useState<Leg[]>([]);
  const [allExpenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [groupMsgs, setGroupMsgs] = useState<Message[]>([]);
  const [dmMsgs, setDmMsgs] = useState<Message[]>([]);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [status, setStatus] = useState<TripData["status"]>("loading");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!tripId || !uid) return;
    const db = firestore();
    const mark = (k: string) => (hasPending: boolean) =>
      setPending((p) => (p[k] === hasPending ? p : { ...p, [k]: hasPending }));
    const onErr = (e: Error & { code?: string }) => {
      if (e.code === "permission-denied") setStatus("denied");
      else {
        setStatus("error");
        setError(e.message);
      }
    };
    const unsubs: (() => void)[] = [];
    unsubs.push(
      onSnapshot(
        doc(db, "trips", tripId),
        { includeMetadataChanges: true },
        (s) => {
          if (!s.exists()) {
            setStatus("missing");
            return;
          }
          setTrip(record<Trip>(s));
          setStatus("ready");
          mark("trip")(s.metadata.hasPendingWrites);
        },
        onErr,
      ),
    );
    const subscribe = <T extends { id: string }>(
      name: string,
      set: (rows: T[]) => void,
      q?: (c: CollectionReference) => Query,
    ) => {
      const c = collection(db, "trips", tripId, name);
      unsubs.push(
        onSnapshot(
          q ? q(c) : c,
          { includeMetadataChanges: true },
          (snap) => {
            set(snap.docs.map((d) => record<T>(d)));
            mark(name)(snap.metadata.hasPendingWrites);
          },
          onErr,
        ),
      );
    };
    subscribe<Member>("members", setMembers);
    subscribe<Stop>("stops", setStops);
    subscribe<Leg>("legs", setLegs);
    subscribe<Expense>("expenses", setExpenses);
    subscribe<Settlement>("settlements", setSettlements);
    subscribe<Activity>("activity", setActivity, (c) =>
      query(c, orderBy("at", "desc"), limit(100)),
    );
    // Chat: group messages are readable by every member; private ones only by their two people,
    // so they're a separate query the security rules can check.
    const listen = <T extends { id: string }>(set: (rows: T[]) => void, q: Query) =>
      unsubs.push(
        onSnapshot(
          q,
          (snap) => set(snap.docs.map((d) => record<T>(d))),
          () => set([]),
        ),
      );
    const msgs = collection(db, "trips", tripId, "messages");
    listen<Channel>(setChannels, query(collection(db, "trips", tripId, "channels")));
    listen<Message>(setGroupMsgs, query(msgs, where("scope", "==", "group")));
    listen<Message>(setDmMsgs, query(msgs, where("dmUids", "array-contains", uid)));
    listen<ChecklistItem>(setChecklist, query(collection(db, "trips", tripId, "checklist")));
    listen<Reminder>(
      setReminders,
      query(collection(db, "trips", tripId, "reminders"), orderBy("at", "desc"), limit(50)),
    );
    return () => unsubs.forEach((u) => u());
  }, [tripId, uid]);

  // Join requests are only readable by admins.
  useEffect(() => {
    if (!tripId || !uid || !isAdmin) return;
    return onSnapshot(
      collection(firestore(), "trips", tripId, "joinRequests"),
      (snap) => setJoinRequests(snap.docs.map((d) => record<JoinRequest>(d))),
      () => setJoinRequests([]),
    );
  }, [tripId, uid, isAdmin]);

  return useMemo(() => {
    const sortedStops = [...stops].sort(
      (a, b) => comparePosition(a.position, b.position) || a.id.localeCompare(b.id),
    );
    const sortedMembers = [...members].sort(
      (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
    );
    const live = allExpenses
      .filter((e) => !e.deletedAt)
      .sort((a, b) => b.spentAt - a.spentAt || b.createdAt - a.createdAt);
    return {
      trip,
      members: sortedMembers,
      stops: sortedStops,
      legs,
      expenses: live,
      deletedExpenses: allExpenses.filter((e) => e.deletedAt),
      settlements: [...settlements].sort((a, b) => b.paidAt - a.paidAt),
      activity,
      joinRequests: [...joinRequests].sort((a, b) => a.at - b.at),
      channels: [...channels].sort((a, b) => a.createdAt - b.createdAt),
      messages: [...groupMsgs, ...dmMsgs].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id)),
      checklist: [...checklist].sort((a, b) => a.createdAt - b.createdAt),
      reminders,
      status,
      error,
      pendingWrites: Object.values(pending).some(Boolean),
    };
  }, [
    trip,
    members,
    stops,
    legs,
    allExpenses,
    settlements,
    activity,
    joinRequests,
    channels,
    groupMsgs,
    dmMsgs,
    checklist,
    reminders,
    status,
    error,
    pending,
  ]);
}

function comparePosition(left: string, right: string): number {
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

/** Adapters from Firestore docs to the pure money engine's inputs. */
export function toMemberInfo(m: Member): MemberInfo {
  return { id: m.id, name: m.name, periods: m.periods };
}
export function toExpenseInput(e: Expense): ExpenseInput {
  return {
    id: e.id,
    title: e.title,
    amount: e.amount,
    currency: e.currency,
    fxRate: e.fxRate,
    paidBy: e.paidBy,
    spentAt: e.spentAt,
    splitType: e.splitType,
    participants: e.participants,
    category: e.category,
    stopId: e.stopId,
  };
}
export function toSettlementInput(s: Settlement): SettlementInput {
  return { id: s.id, from: s.from, to: s.to, amount: s.amount, paidAt: s.paidAt };
}
