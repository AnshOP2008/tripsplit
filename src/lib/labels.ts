import {
  Bike,
  Bus,
  Car,
  Footprints,
  Plane,
  Ship,
  TrainFront,
  TramFront,
  BedDouble,
  UtensilsCrossed,
  Ticket,
  ShoppingBag,
  CircleEllipsis,
  type LucideIcon,
} from "lucide-react";
import type { Category, TravelMode } from "@/lib/domain";

export const MODE_META: Record<TravelMode, { label: string; icon: LucideIcon; color: string; dash?: string }> = {
  car: { label: "Car / cab", icon: Car, color: "#2563eb" },
  bus: { label: "Bus", icon: Bus, color: "#16a34a" },
  train: { label: "Train", icon: TrainFront, color: "#9333ea", dash: "10 6" },
  flight: { label: "Flight", icon: Plane, color: "#0891b2", dash: "2 8" },
  bike: { label: "Bike / two-wheeler", icon: Bike, color: "#ea580c" },
  walk: { label: "Walking", icon: Footprints, color: "#64748b", dash: "1 6" },
  ferry: { label: "Ferry", icon: Ship, color: "#0284c7", dash: "6 6" },
  metro: { label: "Metro", icon: TramFront, color: "#db2777" },
};

export const CATEGORY_META: Record<Category, { label: string; icon: LucideIcon; color: string }> = {
  stay: { label: "Stay", icon: BedDouble, color: "#6366f1" },
  food: { label: "Food", icon: UtensilsCrossed, color: "#f97316" },
  transport: { label: "Transport", icon: Car, color: "#0ea5e9" },
  activities: { label: "Activities", icon: Ticket, color: "#10b981" },
  shopping: { label: "Shopping", icon: ShoppingBag, color: "#ec4899" },
  other: { label: "Other", icon: CircleEllipsis, color: "#94a3b8" },
};

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}
