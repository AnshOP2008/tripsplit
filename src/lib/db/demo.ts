"use client";

import { doc, writeBatch } from "firebase/firestore";
import { generateKeyBetween } from "fractional-indexing";
import { nanoid } from "nanoid";
import { firestore } from "@/lib/firebase";
import { MEMBER_COLORS, type Expense, type Leg, type Member, type Stop, type TravelMode } from "@/lib/domain";
import { createTrip, startOfDay, type Actor } from "./ops";

/**
 * One-click demo = the exact sample scenario from the problem statement (PDF §9).
 * Every visitor gets their own private copy, so evaluators can edit freely.
 * The visitor plays Aman (the admin who created the trip).
 *
 * Expected result (verified by unit tests): Karan → Aman ₹2,900 · Riya → Aman ₹1,700 · Neha → Aman ₹300.
 */
export async function createDemoTrip(actor: Actor): Promise<string> {
  const tz = "Asia/Kolkata";
  const today = new Date();
  const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: tz });
  const start = new Date(today.getTime() - 5 * 86_400_000);
  const startDate = ymd(start);
  const endDate = ymd(today);
  const day0 = startOfDay(startDate, tz);
  const at = (day: number, hour: number, min = 0) => day0 + (day - 1) * 86_400_000 + hour * 3_600_000 + min * 60_000;

  const tripId = await createTrip(
    { uid: actor.uid, name: "Aman" },
    {
      name: "Rajasthan Trip",
      origin: "Delhi",
      destination: "Udaipur",
      startDate,
      endDate,
      baseCurrency: "INR",
      timeZone: tz,
      joinPolicy: "approval",
      budget: 3000000,
      coverEmoji: "🐪",
      originPlace: { lat: 28.6139, lng: 77.209, label: "Delhi, India" },
      destinationPlace: { lat: 24.5854, lng: 73.7125, label: "Udaipur, Rajasthan, India" },
    },
    { isDemo: true, joinedAt: at(1, 6), skipStops: true },
  );

  const db = firestore();
  const batch = writeBatch(db);
  const now = Date.now();
  const ref = (c: string, id: string) => doc(db, "trips", tripId, c, id);

  // Members who are not using the app in the demo (they could claim their spot via the invite link).
  const people: { id: string; name: string; joinedAt: number; color: string }[] = [
    { id: "m_riya", name: "Riya", joinedAt: at(1, 6), color: MEMBER_COLORS[1] },
    { id: "m_karan", name: "Karan", joinedAt: at(1, 6), color: MEMBER_COLORS[2] },
    { id: "m_neha", name: "Neha", joinedAt: at(4, 9, 30), color: MEMBER_COLORS[3] }, // joins on Day 4
  ];
  for (const p of people) {
    const m: Omit<Member, "id"> = { uid: null, name: p.name, role: "member", color: p.color, periods: [{ joinedAt: p.joinedAt, leftAt: null }], createdAt: now + people.indexOf(p) + 1 };
    batch.set(ref("members", p.id), m);
  }

  // Replace the default 2-stop route with Delhi → Jaipur → Ajmer → Pushkar → Udaipur.
  // (Ajmer was "added on Day 3 between Jaipur and Pushkar".)
  const stops: { id: string; name: string; place: string; lat: number; lng: number; arrive: number | null; depart: number | null; notes: string }[] = [
    { id: "s_delhi", name: "Delhi", place: "Delhi, India", lat: 28.6139, lng: 77.209, arrive: null, depart: at(1, 6), notes: "Meet at New Delhi station, 5:45 AM. Shatabdi to Jaipur." },
    { id: "s_jaipur", name: "Jaipur", place: "Jaipur, Rajasthan, India", lat: 26.9124, lng: 75.7873, arrive: at(1, 10, 30), depart: at(3, 9), notes: "Hotel near Hawa Mahal. Amber Fort on Day 2 morning." },
    { id: "s_ajmer", name: "Ajmer", place: "Ajmer, Rajasthan, India", lat: 26.4499, lng: 74.6399, arrive: at(3, 11, 30), depart: at(3, 16), notes: "Added on Day 3. Ajmer Sharif Dargah." },
    { id: "s_pushkar", name: "Pushkar", place: "Pushkar, Rajasthan, India", lat: 26.4897, lng: 74.5511, arrive: at(3, 17), depart: at(5, 8), notes: "Sunset at Savitri Temple. Neha joins here on Day 4." },
    { id: "s_udaipur", name: "Udaipur", place: "Udaipur, Rajasthan, India", lat: 24.5854, lng: 73.7125, arrive: at(5, 15), depart: null, notes: "Lake Pichola boat ride." },
  ];
  let pos: string | null = null;
  for (const s of stops) {
    pos = generateKeyBetween(pos, null);
    const st: Omit<Stop, "id"> = { name: s.name, place: s.place, lat: s.lat, lng: s.lng, position: pos, arriveAt: s.arrive, departAt: s.depart, notes: s.notes, skippedBy: [], version: 1, updatedAt: now, updatedBy: actor.uid };
    batch.set(ref("stops", s.id), st);
  }
  const modes: TravelMode[] = ["train", "car", "car", "bus"];
  for (let i = 0; i < stops.length - 1; i++) {
    const l: Omit<Leg, "id"> = { fromId: stops[i].id, toId: stops[i + 1].id, mode: modes[i], updatedAt: now, updatedBy: actor.uid };
    batch.set(ref("legs", `${stops[i].id}__${stops[i + 1].id}`), l);
  }

  const exp = (id: string, e: Partial<Expense> & Pick<Expense, "title" | "amount" | "category" | "spentAt" | "paidBy" | "participants">): [string, Omit<Expense, "id">] => [
    id,
    { currency: "INR", fxRate: 1, splitType: "equal", isFixed: false, stopId: null, notes: "", createdBy: actor.uid, createdAt: now, updatedAt: now, updatedBy: actor.uid, version: 1, deletedAt: null, ...e },
  ];
  const everyoneThen = (ids: string[]) => ids.map((memberId) => ({ memberId }));
  const expenses = [
    exp("e_hotel", { title: "Jaipur hotel booking (2 nights)", amount: 900000, category: "stay", spentAt: at(1, 12), paidBy: actor.uid, participants: everyoneThen([actor.uid, "m_riya", "m_karan"]), isFixed: true, stopId: "s_jaipur", notes: "Pre-booked fixed cost" }),
    exp("e_dinner", { title: "Dinner at Chokhi Dhani", amount: 240000, category: "food", spentAt: at(2, 20, 30), paidBy: "m_riya", participants: everyoneThen([actor.uid, "m_riya", "m_karan"]), stopId: "s_jaipur" }),
    exp("e_scooter", { title: "Scooter rental", amount: 120000, category: "transport", spentAt: at(4, 11), paidBy: "m_karan", participants: everyoneThen([actor.uid, "m_riya", "m_karan", "m_neha"]), stopId: "s_pushkar" }),
  ];
  for (const [id, e] of expenses) batch.set(ref("expenses", id), e);
  batch.update(doc(db, "trips", tripId), { status: "active" });
  batch.set(doc(db, "trips", tripId, "activity", nanoid(12)), {
    actorUid: actor.uid,
    actorName: "TripSplit",
    type: "demo",
    summary: "set up this demo from the sample scenario: Delhi → Jaipur → Ajmer → Pushkar → Udaipur, Neha joins on Day 4",
    at: now + 10,
  });
  await batch.commit();
  return tripId;
}
