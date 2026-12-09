import type { ChecklistItem, TravelMode } from "@/lib/domain";
import { memberColor } from "./ops";

/** Maps a (day, hour, minute) of the demo trip to epoch milliseconds. */
type AtFn = (day: number, hour: number, min?: number) => number;

/** Travel mode of each leg on the Delhi → Jaipur → Ajmer → Pushkar → Udaipur route, in order. */
export const DEMO_LEG_MODES: TravelMode[] = ["train", "car", "car", "bus"];

export interface DemoPerson {
  id: string;
  name: string;
  joinedAt: number;
  color: string;
}

export interface DemoStop {
  id: string;
  name: string;
  place: string;
  lat: number;
  lng: number;
  arrive: number | null;
  depart: number | null;
  notes: string;
}

/** Members who are not using the app in the demo (they could claim their spot via the invite link). */
export function demoPeople(at: AtFn): DemoPerson[] {
  return [
    { id: "m_riya", name: "Riya", joinedAt: at(1, 6), color: memberColor(1) },
    { id: "m_karan", name: "Karan", joinedAt: at(1, 6), color: memberColor(2) },
    { id: "m_neha", name: "Neha", joinedAt: at(4, 9, 30), color: memberColor(3) }, // joins on Day 4
  ];
}

/**
 * Delhi → Jaipur → Ajmer → Pushkar → Udaipur, replacing the default 2-stop route.
 * (Ajmer was "added on Day 3 between Jaipur and Pushkar".)
 */
export function demoStops(at: AtFn): DemoStop[] {
  return [
    {
      id: "s_delhi",
      name: "Delhi",
      place: "Delhi, India",
      lat: 28.6139,
      lng: 77.209,
      arrive: null,
      depart: at(1, 6),
      notes: "Meet at New Delhi station, 5:45 AM. Shatabdi to Jaipur.",
    },
    {
      id: "s_jaipur",
      name: "Jaipur",
      place: "Jaipur, Rajasthan, India",
      lat: 26.9124,
      lng: 75.7873,
      arrive: at(1, 10, 30),
      depart: at(3, 9),
      notes: "Hotel near Hawa Mahal. Amber Fort on Day 2 morning.",
    },
    {
      id: "s_ajmer",
      name: "Ajmer",
      place: "Ajmer, Rajasthan, India",
      lat: 26.4499,
      lng: 74.6399,
      arrive: at(3, 11, 30),
      depart: at(3, 16),
      notes: "Added on Day 3. Ajmer Sharif Dargah.",
    },
    {
      id: "s_pushkar",
      name: "Pushkar",
      place: "Pushkar, Rajasthan, India",
      lat: 26.4897,
      lng: 74.5511,
      arrive: at(3, 17),
      depart: at(5, 8),
      notes: "Sunset at Savitri Temple. Neha joins here on Day 4.",
    },
    {
      id: "s_udaipur",
      name: "Udaipur",
      place: "Udaipur, Rajasthan, India",
      lat: 24.5854,
      lng: 73.7125,
      arrive: at(5, 15),
      depart: null,
      notes: "Lake Pichola boat ride.",
    },
  ];
}

/** The shared packing and to-do list: text, kind, done, assignee. */
export function demoChecklist(
  me: string,
): [string, ChecklistItem["kind"], boolean, string | null][] {
  return [
    ["Power bank and chargers", "packing", true, me],
    ["Sunscreen and caps", "packing", false, "m_riya"],
    ["Book the Lake Pichola boat ride", "todo", false, "m_karan"],
    ["Print hotel vouchers", "todo", true, me],
  ];
}
