"use client";

import { deleteDoc, doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { nanoid } from "nanoid";
import { firestore } from "@/lib/firebase";
import type { Trip } from "@/lib/domain";
import type { TripReport } from "@/lib/money";

/**
 * A read-only snapshot of the trip summary for people without the app (parents, a friend who
 * left early). It holds names and totals only, no chat, phone numbers or UPI IDs. All numbers
 * come from the money engine at the moment it's published.
 */
export interface PublicReport {
  tripId: string;
  tripName: string;
  emoji: string;
  startDate: string;
  endDate: string;
  route: string[];
  currency: string;
  closed: boolean;
  members: { id: string; name: string; color: string }[];
  report: TripReport;
  publishedAt: number;
  publishedBy: string;
}

const ref = (id: string) => doc(firestore(), "publicReports", id);

export async function publishReport(
  trip: Trip,
  snapshot: Omit<PublicReport, "tripId" | "publishedAt">,
): Promise<string> {
  const id = trip.publicReportId || nanoid(16);
  await setDoc(ref(id), { ...snapshot, tripId: trip.id, publishedAt: Date.now() });
  if (trip.publicReportId !== id) {
    await updateDoc(doc(firestore(), "trips", trip.id), { publicReportId: id });
  }
  return id;
}

export async function unpublishReport(trip: Trip) {
  if (!trip.publicReportId) return;
  await deleteDoc(ref(trip.publicReportId));
  await updateDoc(doc(firestore(), "trips", trip.id), { publicReportId: null });
}

export async function loadPublicReport(id: string): Promise<PublicReport | null> {
  const s = await getDoc(ref(id));
  return s.exists() ? (s.data() as PublicReport) : null;
}
