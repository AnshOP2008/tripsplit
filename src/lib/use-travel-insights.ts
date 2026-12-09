"use client";

import { useEffect, useState } from "react";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { record } from "@/lib/db/records";
import { distinctTrips, recentTrips } from "@/lib/session";
import type { Expense, Member, Settlement, Stop, Trip } from "@/lib/domain";
import { countsTowardBalance } from "@/lib/payments";
import { toExpenseInput } from "@/lib/db/useTrip";
import { buildInsights, type Insights, type TripInput } from "@/lib/insights";

/** Reads the trips saved on this device (that this person is still a member of) once, no live listeners. */
async function loadTrips(uid: string): Promise<TripInput[]> {
  const db = firestore();
  const out: TripInput[] = [];
  // One copy per example trip: several copies of the same demo would count the same spending again.
  for (const r of distinctTrips(recentTrips()).slice(0, 12)) {
    try {
      const t = await getDoc(doc(db, "trips", r.id));
      if (!t.exists()) continue;
      const trip = record<Trip>(t);
      const get = async <T extends { id: string }>(name: string) =>
        (await getDocs(collection(db, "trips", r.id, name))).docs.map((d) => record<T>(d));
      const [members, expenses, settlements, stops] = await Promise.all([
        get<Member>("members"),
        get<Expense>("expenses"),
        get<Settlement>("settlements"),
        get<Stop>("stops"),
      ]);
      const me = members.find((m) => m.uid === uid);
      if (!me) continue;
      out.push({
        id: trip.id,
        name: trip.name,
        startDate: trip.startDate,
        endDate: trip.endDate,
        currency: trip.baseCurrency,
        route: stops.sort((a, b) => (a.position < b.position ? -1 : 1)).map((s) => s.name),
        me: me.id,
        members: members.map((m) => ({ id: m.id, name: m.name, periods: m.periods })),
        expenses: expenses
          .filter((e) => !e.deletedAt)
          .map((e) => ({ ...toExpenseInput(e), notes: e.notes })),
        settlements: settlements.filter(countsTowardBalance).map((s) => ({
          id: s.id,
          from: s.from,
          to: s.to,
          amount: s.amount,
          paidAt: s.paidAt,
          payerNote: s.payerNote ?? s.note,
          receiverNote: s.receiverNote,
        })),
      });
    } catch {
      /* not a member any more, or offline: skip this trip */
    }
  }
  return out;
}

// One read per minute at most, shared by the insights section and the AI chat's context.
let cache: { uid: string; at: number; p: Promise<Insights> } | null = null;

export function travelInsights(uid: string): Promise<Insights> {
  if (cache && cache.uid === uid && Date.now() - cache.at < 60_000) return cache.p;
  const p = loadTrips(uid).then(buildInsights);
  cache = { uid, at: Date.now(), p };
  p.catch(() => {
    cache = null;
  });
  return p;
}

/** Spending insights across every trip on this device. */
export function useTravelInsights(uid: string | null | undefined) {
  const [ins, setIns] = useState<Insights | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!uid) return;
    let live = true;
    travelInsights(uid).then(
      (i) => {
        if (live) setIns(i);
      },
      () => {
        if (live) setError("Couldn't load your trips.");
      },
    );
    return () => {
      live = false;
    };
  }, [uid]);
  return { ins, error };
}
