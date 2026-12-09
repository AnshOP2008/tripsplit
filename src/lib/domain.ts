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
  /** Read-only public report link (`/r/{id}`), if an admin published one. */
  publicReportId?: string | null;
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

export const TRAVEL_MODES = [
  "car",
  "bus",
  "train",
  "flight",
  "bike",
  "walk",
  "ferry",
  "metro",
] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];

/** True when `value` is one of the known travel modes. */
export function isTravelMode(value: unknown): value is TravelMode {
  return typeof value === "string" && (TRAVEL_MODES as readonly string[]).includes(value);
}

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

/** A point on the map. */
export interface LatLng {
  lat: number;
  lng: number;
}

/** A stop's map pin, or null while it has no coordinates (typed by hand, not picked from search). */
export function pinOf(s: { lat?: number | null; lng?: number | null }): LatLng | null {
  return s.lat != null && s.lng != null ? { lat: s.lat, lng: s.lng } : null;
}

export const CATEGORIES = ["stay", "food", "transport", "activities", "shopping", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

/** True when `value` is one of the known categories (data from AI, old records or a form can be anything). */
export function isCategory(value: unknown): value is Category {
  return typeof value === "string" && (CATEGORIES as readonly string[]).includes(value);
}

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
  status?: "pending" | "confirmed" | "declined" | undefined;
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

export const MEMBER_COLORS = [
  "#6366F1",
  "#EC4899",
  "#F59E0B",
  "#10B981",
  "#0EA5E9",
  "#8B5CF6",
  "#EF4444",
  "#14B8A6",
  "#F97316",
  "#84CC16",
];

// ---------------------------------------------------------------- chat

/** Built-in chat sections. Custom ones are docs in `channels`. */
export const BUILTIN_SECTIONS = [
  { id: "general", name: "general", emoji: "💬", hint: "Anything for the whole group" },
  { id: "payments", name: "payments", emoji: "💸", hint: "Bills, who had what, paying back" },
  { id: "travel", name: "travel", emoji: "🧭", hint: "Plans, timings, polls on where to go" },
] as const;

export interface Channel {
  id: string;
  name: string;
  emoji: string;
  createdBy: string;
  createdAt: number;
}

export interface PollOption {
  id: string;
  text: string;
}

/** A bill posted in the chat: people claim what they had, then it becomes an exact-split expense. */
export interface Bill {
  title: string;
  /** Minor units, trip base currency. */
  total: number;
  paidBy: string; // member id
  spentAt: number;
  category: Category;
  /** Set once it has been added as an expense. */
  expenseId?: string | null;
  /** How any unclaimed remainder was handled when it became an expense. */
  remainder?: "payer" | "equal" | null;
}

export interface Claim {
  /** Minor units, base currency. */
  amount: number;
  items?: string;
  at: number;
}

export interface Message {
  id: string;
  /** "group": everyone in the trip can read it. "dm": only the two people in `dmUids`. */
  scope: "group" | "dm";
  /** Group only: section id ("general", a custom channel id, or `exp:{expenseId}` for expense comments). */
  section?: string | null;
  /** DM only: the two uids, sorted. */
  dmUids?: string[] | null;
  authorUid: string;
  authorId: string; // member id
  authorName: string;
  at: number;
  kind: "text" | "image" | "poll" | "bill";
  text?: string | undefined;
  /** Small JPEG data URL (compressed in the browser). */
  image?: string | null;
  replyTo?: { id: string; authorName: string; snippet: string; scope?: "group" | "dm" } | null;
  poll?: { question: string; options: PollOption[] } | null;
  /** member uid → option id. */
  votes?: Record<string, string>;
  bill?: Bill | null;
  /** member uid → what they had. */
  claims?: Record<string, Claim>;
  pinned?: boolean;
  deleted?: boolean;
}

/** "Please pay me": the receiver nudges the payer; it shows in the payer's inbox (and as a browser notification). */
export interface Reminder {
  id: string;
  from: string; // member who owes (payer)
  to: string; // member who is owed (sender of the reminder)
  amount: number; // minor units, base currency, at the time of the reminder
  at: number;
  createdBy: string; // uid
}

// ---------------------------------------------------------------- checklist

export interface ChecklistItem {
  id: string;
  text: string;
  kind: "packing" | "todo";
  done: boolean;
  doneBy?: string | null; // member id
  assignee?: string | null; // member id
  createdBy: string; // uid
  createdAt: number;
}

/** A chat message that carries a bill. */
export type BillMessage = Message & { bill: NonNullable<Message["bill"]> };
/** A chat message that carries a poll. */
export type PollMessage = Message & { poll: NonNullable<Message["poll"]> };

export function isBillMessage(m: Message): m is BillMessage {
  return m.kind === "bill" && m.bill != null;
}
export function isPollMessage(m: Message): m is PollMessage {
  return m.kind === "poll" && m.poll != null;
}
