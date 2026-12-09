"use client";

import {
  ArrowRight,
  Calculator,
  Clock,
  MapPinned,
  Route,
  ScanLine,
  Users,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Avatar, Spinner } from "@/components/bits";
import { MODE_META } from "@/lib/labels";
import type { TravelMode } from "@/lib/domain";
import { EXAMPLES } from "@/lib/db/examples";

/** The PDF's sample trip, created by `createDemoTrip`; the other examples come from `EXAMPLES`. */
export const DEMO_KEY = "rajasthan";

const FEATURES = [
  {
    icon: Route,
    color: "var(--mode-train)",
    title: "Multi-stop routes",
    text: "Any number of stops, drag to reorder, insert in the middle. Car, bus, train, flight, bike or walking for every leg, on a live map.",
  },
  {
    icon: Users,
    color: "var(--cat-shopping)",
    title: "Join any time",
    text: "Share a link, QR or 6-letter code. No sign-up, just a name. Admins can lock the trip or approve each request.",
  },
  {
    icon: Clock,
    color: "var(--warning)",
    title: "Fair to late joiners",
    text: "Joined on Day 4? You're never charged for Days 1–3 by default. Leave early and later costs skip you too.",
  },
  {
    icon: Calculator,
    color: "var(--cat-stay)",
    title: "Exact maths",
    text: "Integer paise and largest-remainder rounding: splits always add up to the total. Equal, exact, shares or %.",
  },
  {
    icon: Zap,
    color: "var(--primary-text)",
    title: "Fewest payments",
    text: "The provably minimum number of transfers. Circular debts disappear. Pay instantly with UPI.",
  },
  {
    icon: ScanLine,
    color: "var(--accent)",
    title: "AI helpers",
    text: "Scan a receipt, or type “Riya paid 2400 for dinner, split all”. AI suggests, you confirm. Money is never calculated by AI.",
  },
];

/** One card in the "Example trips" list. */
export interface Showcase {
  key: string;
  name: string;
  emoji: string;
  tagline: string;
  highlights: string[];
}

/** The PDF's sample trip plus the other examples, for the "Example trips" cards. */
export const SHOWCASE: Showcase[] = [
  {
    key: DEMO_KEY,
    name: "Rajasthan Trip",
    emoji: "🐪",
    tagline: "4 friends · Delhi → Jaipur → Ajmer → Pushkar → Udaipur",
    highlights: [
      "Neha joins on Day 4",
      "Ajmer added mid-trip",
      "Settled in 3 payments",
      "Guided tour",
    ],
  },
  ...EXAMPLES.map((e) => ({
    key: e.key,
    name: e.name,
    emoji: e.emoji,
    tagline: e.tagline,
    highlights: e.highlights,
  })),
];

/** The sample group shown as overlapping avatars under the hero buttons. */
export const HERO_FRIENDS: [name: string, color: string][] = [
  ["Aman", "#6366F1"],
  ["Riya", "#EC4899"],
  ["Karan", "#F59E0B"],
  ["Neha", "#10B981"],
];
const friendColor = (name: string) =>
  HERO_FRIENDS.find(([n]) => n === name)?.[1] ?? "var(--primary)";

const HERO_STOPS: [string, TravelMode | null][] = [
  ["Delhi", "train"],
  ["Jaipur", "car"],
  ["Ajmer", "car"],
  ["Pushkar", "bus"],
  ["Udaipur", null],
];

/** Decorative hero: a route card, an overlapping settle-up card and a late-joiner note (design 10.1.1). */
export function HeroArt() {
  return (
    <div
      className="relative mx-auto w-full max-w-md pb-16 md:pb-20"
      role="img"
      aria-label="Example: a 5-stop Rajasthan route, settled in 3 payments"
    >
      <div className="rounded-[10px] border-2 border-ink bg-card p-4 shadow-card">
        <div className="mb-3 flex items-center justify-between">
          <p className="font-heading font-bold">Rajasthan Trip</p>
          <span className="rounded-full border-[1.5px] border-ink bg-secondary px-2 py-0.5 text-[11px] font-semibold text-secondary-foreground">
            5 stops · 709 km
          </span>
        </div>
        <ol className="space-y-0">
          {HERO_STOPS.map(([n, mode], i) => (
            <HeroStop
              key={n}
              name={n}
              mode={mode}
              index={i}
              end={i === 0 || i === HERO_STOPS.length - 1}
            />
          ))}
        </ol>
      </div>
      <div className="absolute right-0 bottom-0 w-[62%] -rotate-1 rounded-[10px] border-2 border-ink bg-card p-3 shadow-card md:-right-6">
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold">Settle up</p>
          <span className="rounded-full border-[1.5px] border-positive bg-positive/13 px-1.5 text-[10px] font-semibold text-positive">
            3 payments
          </span>
        </div>
        <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold">
          <Avatar name="Karan" color={friendColor("Karan")} size={20} /> Karan{" "}
          <ArrowRight className="size-3" />{" "}
          <Avatar name="Aman" color={friendColor("Aman")} size={20} /> Aman
        </div>
        <p className="mt-1 text-xl font-bold tabular">₹2,900</p>
        <span className="mt-2 flex h-8 items-center justify-center gap-1 rounded-[8px] border-2 border-ink bg-accent text-xs font-semibold text-accent-foreground shadow-[2px_2px_0_var(--ink)]">
          Pay via UPI
        </span>
      </div>
      <div className="absolute -top-5 right-0 w-[46%] rotate-2 rounded-[10px] border-2 border-ink bg-card p-2.5 text-[11px] shadow-btn md:-right-6">
        <p className="flex items-center gap-1.5 font-semibold">
          <Avatar name="Neha" color={friendColor("Neha")} size={18} /> Neha joined Day 4
        </p>
        <p className="mt-0.5 text-muted-foreground">Not charged for Days 1–3.</p>
      </div>
    </div>
  );
}

/** One numbered stop on the hero route, with the travel mode to the next stop. */
function HeroStop({
  name,
  mode,
  index,
  end,
}: {
  name: string;
  mode: TravelMode | null;
  index: number;
  end: boolean;
}) {
  const M = mode ? MODE_META[mode] : null;
  return (
    <li>
      <div className="flex items-center gap-3">
        <span
          className={`grid size-7 shrink-0 place-items-center rounded-full border-2 text-xs font-bold ${end ? "border-ink bg-primary text-primary-foreground" : "border-primary-text bg-card"}`}
        >
          {index + 1}
        </span>
        <span className="text-sm font-semibold">{name}</span>
      </div>
      {M && (
        <div className="flex items-center gap-3">
          <span className="flex w-7 justify-center">
            <span className="h-6 border-l-[3px] border-dashed" style={{ borderColor: M.color }} />
          </span>
          <span
            className="inline-flex items-center gap-1 rounded-[6px] border-[1.5px] px-1.5 text-[11px] font-semibold text-foreground"
            style={{ borderColor: M.color }}
          >
            <M.icon className="size-3" /> {M.label.split(" /")[0]}
          </span>
        </div>
      )}
    </li>
  );
}

/** An "Example trips" card: open (or reopen) your copy, or start over with a fresh one. */
export function ExampleCard({
  x,
  hasCopy,
  loading,
  busy,
  onStart,
}: {
  x: Showcase;
  hasCopy: boolean;
  loading: boolean;
  busy: boolean;
  onStart: (fresh: boolean) => void;
}) {
  return (
    <li>
      <Card className="h-full gap-2 px-(--card-spacing)">
        <p className="flex items-center gap-2 font-heading text-base font-bold">
          <span className="text-2xl" aria-hidden>
            {x.emoji}
          </span>{" "}
          {x.name}
        </p>
        <p className="text-xs text-muted-foreground">{x.tagline}</p>
        <ul className="flex flex-1 flex-wrap content-start gap-1">
          {x.highlights.map((h) => (
            <li
              key={h}
              className="rounded-full border-2 border-border px-2 py-0.5 text-[11px] font-semibold"
            >
              {h}
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2 pt-1">
          <Button
            size="sm"
            onClick={() => onStart(false)}
            disabled={busy}
            aria-label={`${hasCopy ? "Open your copy" : "Open example"}: ${x.name}`}
          >
            {loading ? <Spinner /> : <MapPinned />} {hasCopy ? "Open your copy" : "Open example"}
          </Button>
          {hasCopy && (
            <button
              onClick={() => onStart(true)}
              disabled={busy}
              className="text-xs font-semibold text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              Start over
            </button>
          )}
        </div>
      </Card>
    </li>
  );
}

/** The "What it handles" feature grid. */
export function FeatureGrid() {
  return (
    <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-3">
      {FEATURES.map((f) => (
        <Card key={f.title} className="gap-2 px-(--card-spacing)">
          <f.icon className="size-5" style={{ color: f.color }} />
          <h3 className="font-heading text-[15px] font-bold md:text-base">{f.title}</h3>
          <p className="text-xs text-muted-foreground md:text-sm">{f.text}</p>
        </Card>
      ))}
    </div>
  );
}
