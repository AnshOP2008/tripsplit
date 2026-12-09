import type { Category, ChecklistItem, TravelMode } from "@/lib/domain";
import type { SplitType } from "@/lib/money";

/** [day of the trip (1 = first), hour, minute] in the trip's time zone. */
export type When = [number, number, number?];
/** Stands for the visitor (Aman) in the data below; replaced by their member id. */
export const ME = "me";

/** One example trip, written compactly: times are trip days, people are referred to by id. */
export interface ExampleSpec {
  key: string;
  name: string;
  emoji: string;
  tagline: string;
  highlights: string[];
  currency: string;
  timeZone: string;
  /** The trip started this many days ago (0 = today). */
  startedDaysAgo: number;
  days: number;
  budget: number;
  people: { id: string; name: string; join?: When; leave?: When }[];
  stops: {
    id: string;
    name: string;
    place: string;
    lat: number;
    lng: number;
    arrive?: When;
    depart?: When;
    notes: string;
  }[];
  modes: TravelMode[];
  expenses: {
    id: string;
    title: string;
    amount: number;
    currency?: string;
    fxRate?: number;
    category: Category;
    at: When;
    paidBy: string;
    split?: SplitType;
    parts: (string | [string, number])[];
    stop?: string;
    fixed?: boolean;
    notes?: string;
  }[];
  messages: {
    by: string;
    at: When;
    section?: string;
    text?: string;
    pinned?: boolean;
    reply?: number; // index of an earlier message
    poll?: { question: string; options: string[]; votes: Record<string, number> };
    bill?: {
      title: string;
      total: number;
      paidBy: string;
      at: When;
      claims: Record<string, [number, string]>;
    };
  }[];
  pending?: { from: string; amount: number; at: When; note: string };
  checklist: [string, ChecklistItem["kind"], boolean, string | null][];
  activity: string;
}
