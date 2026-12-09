import {
  Bike,
  Bus,
  Car,
  CarTaxiFront,
  Footprints,
  Plane,
  Ship,
  TrainFront,
  TramFront,
  BedDouble,
  Utensils,
  Ticket,
  ShoppingBag,
  CircleEllipsis,
  type LucideIcon,
} from "lucide-react";
import { isCategory, type Category, type TravelMode } from "@/lib/domain";

/** Travel modes (design 6.1 icons, 7.1 colours). Colours are CSS variables so they switch with the theme.
 *  `dash` is the Leaflet/SVG dash pattern for the map line: solid for road and rail, dotted for flight and walk. */
export const MODE_META: Record<
  TravelMode,
  { label: string; icon: LucideIcon; color: string; dash?: string }
> = {
  car: { label: "Car / cab", icon: CarTaxiFront, color: "var(--mode-car)" },
  bus: { label: "Bus", icon: Bus, color: "var(--mode-bus)" },
  train: { label: "Train", icon: TrainFront, color: "var(--mode-train)" },
  flight: { label: "Flight", icon: Plane, color: "var(--mode-flight)", dash: "2 6" },
  bike: { label: "Bike / two-wheeler", icon: Bike, color: "var(--mode-bike)", dash: "6 5" },
  walk: { label: "Walking", icon: Footprints, color: "var(--mode-walk)", dash: "1 5" },
  ferry: { label: "Ferry", icon: Ship, color: "var(--mode-ferry)", dash: "8 6" },
  metro: { label: "Metro", icon: TramFront, color: "var(--mode-metro)" },
};

/** Expense categories (design 6.1 icons, 7.1 colours). */
export const CATEGORY_META: Record<Category, { label: string; icon: LucideIcon; color: string }> = {
  stay: { label: "Stay", icon: BedDouble, color: "var(--cat-stay)" },
  food: { label: "Food", icon: Utensils, color: "var(--cat-food)" },
  transport: { label: "Transport", icon: Car, color: "var(--cat-transport)" },
  activities: { label: "Activities", icon: Ticket, color: "var(--cat-activities)" },
  shopping: { label: "Shopping", icon: ShoppingBag, color: "var(--cat-shopping)" },
  other: { label: "Other", icon: CircleEllipsis, color: "var(--cat-other)" },
};

/** Display data for a stored category; anything unknown shows as "Other" rather than failing. */
export function categoryMeta(category: string) {
  return CATEGORY_META[isCategory(category) ? category : "other"];
}

/** A soft tint of any colour (hex or CSS variable), e.g. for chip backgrounds. */
export function tint(color: string, pct = 13) {
  return `color-mix(in oklab, ${color} ${pct}%, transparent)`;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");
}
