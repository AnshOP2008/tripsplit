import type { Participant, Period, SplitType } from "@/lib/money";

/** Firestore document shapes. Times are epoch ms numbers (simple, sortable, timezone-free). */

export type Role = "admin" | "member";
export type JoinPolicy = "open" | "approval" | "locked";
export type TripStatus = "planning" | "active" | "closed";

export interface Trip {
  id: string;
  name: string;
  origin: string;
  destination: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  baseCurrency: string;
  timeZone: string;
  status: TripStatus;
  joinCode: string;
  joinPolicy: JoinPolicy;
  memberUids: string[];
  adminUids: string[];
  createdBy: string;
  createdAt: number;
  closedAt?: number | null;
  budget?: number | null; // minor units, base currency
  coverEmoji?: string;
  isDemo?: boolean;
}

export interface Member {
  id: string;
  uid: string | null; // null = added by admin, not using the app (can be claimed later)
  name: string;
  role: Role;
  color: string;
  periods: Period[];
  createdAt: number;
  upiId?: string | null;
  /** Phone number, only present when the member chose to make it public. */
  phone?: string | null;
  /** Heartbeat for the "online now" dot. */
  lastSeenAt?: number | null;
  /** Which section of the trip this member has open right now (presence). */
  viewing?: string | null;
}

export interface JoinRequest {
  id: string; // = uid
  uid: string;
  name: string;
  at: number;
  claimMemberId?: string | null;
}

export const TRAVEL_MODES = ["car", "bus", "train", "flight", "bike", "walk", "ferry", "metro"] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];

export interface Stop {
  id: string;
  name: string;
  /** Short place label from geocoder, e.g. "Jaipur, Rajasthan, India". */
  place?: string;
  lat?: number | null;
  lng?: number | null;
  /** Fractional index: sorting by this string gives route order. Inserting between two stops writes only one doc. */
  position: string;
  arriveAt?: number | null;
  departAt?: number | null;
  notes?: string;
  /** Members who skip this stop (excluded by default from expenses tagged to it). */
  skippedBy?: string[];
  version: number;
  updatedAt: number;
  updatedBy: string;
}

/** Journey between two consecutive stops. Doc id = `${fromId}__${toId}`. */
export interface Leg {
  id: string;
  fromId: string;
  toId: string;
  mode: TravelMode;
  distanceM?: number | null;
  durationS?: number | null;
  estimated?: boolean; // true when straight-line estimate instead of real routing
  geometry?: string | null; // JSON array of [lat,lng] for the map
  /** Coordinates + mode the distance was computed for; recomputed when a stop moves or the mode changes. */
  geoKey?: string | null;
  notes?: string;
  updatedAt: number;
  updatedBy: string;
}

export const CATEGORIES = ["stay", "food", "transport", "activities", "shopping", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Expense {
  id: string;
  title: string;
  amount: number; // minor units of currency
  currency: string;
  fxRate: number; // to base currency
  category: Category;
  spentAt: number;
  paidBy: string; // member id
  splitType: SplitType;
  participants: Participant[];
  /** Pre-booked / fixed cost entered up front (PDF §4.3.4). */
  isFixed?: boolean;
  stopId?: string | null;
  notes?: string;
  receiptText?: string | null;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  updatedBy: string;
  version: number;
  deletedAt?: number | null;
}

export interface Settlement {
  id: string;
  from: string;
  to: string;
  amount: number; // minor units, base currency
  paidAt: number;
  method?: "upi" | "cash" | "bank" | "other";
  /** Legacy single note (older payments). */
  note?: string;
  /** "I paid": the payer says so and waits for the receiver. Missing = confirmed (older payments). */
  status?: "pending" | "confirmed" | "declined";
  /** Why the payer sent it. */
  payerNote?: string | null;
  /** Why the receiver got it / their reply when confirming or declining. */
  receiverNote?: string | null;
  confirmedAt?: number | null;
  confirmedBy?: string | null;
  /** When the payment pays back a bill posted in the chat. */
  billMessageId?: string | null;
  createdBy: string;
}

export interface Activity {
  id: string;
  actorUid: string;
  actorName: string;
  type: string;
  summary: string;
  at: number;
  /** Data needed to undo (previous version of a doc). */
  undo?: { collection: string; docId: string; before: Record<string, unknown> | null } | null;
}

export const MEMBER_COLORS = ["#6366F1", "#EC4899", "#F59E0B", "#10B981", "#0EA5E9", "#8B5CF6", "#EF4444", "#14B8A6", "#F97316", "#84CC16"];
