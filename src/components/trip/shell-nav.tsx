"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  BarChart3,
  CircleHelp,
  Home,
  LayoutGrid,
  MessageCircle,
  Receipt,
  Route as RouteIcon,
  Scale,
  Settings,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/bits";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { AiIcon } from "@/components/ai-icon";
import { cn } from "@/lib/utils";
import type { Member, Trip } from "@/lib/domain";

export type IconType = React.ComponentType<{ className?: string }>;

/** Every section of a trip, as used in the `?tab=` URL parameter. */
export const TAB_KEYS = [
  "overview",
  "route",
  "expenses",
  "balances",
  "chat",
  "ai",
  "report",
  "travels",
  "people",
] as const;
export type TabKey = (typeof TAB_KEYS)[number];

/** True when `value` names a section; anything else in the URL falls back to the overview. */
export function isTabKey(value: unknown): value is TabKey {
  return typeof value === "string" && (TAB_KEYS as readonly string[]).includes(value);
}

/** One section's menu entry. */
export interface NavItem {
  key: TabKey;
  label: string;
  title: string;
  icon: IconType;
}

/** Every section's menu entry; the type makes sure none is missing. */
export const NAV_BY_KEY: Record<TabKey, NavItem> = {
  overview: { key: "overview", label: "Overview", title: "Overview", icon: Home },
  route: { key: "route", label: "Route & map", title: "Route planner", icon: RouteIcon },
  expenses: { key: "expenses", label: "Expenses", title: "Expenses", icon: Receipt },
  balances: { key: "balances", label: "Balances", title: "Balances", icon: Scale },
  chat: { key: "chat", label: "Chat", title: "Group chat", icon: MessageCircle },
  ai: { key: "ai", label: "AI chat", title: "AI chat", icon: AiIcon },
  report: { key: "report", label: "Analytics", title: "Trip summary", icon: BarChart3 },
  travels: { key: "travels", label: "My travels", title: "Your travel insights", icon: TrendingUp },
  people: { key: "people", label: "People & settings", title: "Trip settings", icon: Settings },
};

/** Desktop sidebar order (design 10.1 shell): the order of `TAB_KEYS`. */
export const NAV: NavItem[] = TAB_KEYS.map((key) => NAV_BY_KEY[key]);

/** Emoji shown for a trip without a cover emoji. */
export const DEFAULT_TRIP_EMOJI = "🧳";
/** Tab-bar badges cap at this number and show "9+" above it. */
const BADGE_CAP = 9;
/** Mobile menu items fade in one after another: first delay, then this much more per item. */
const MENU_STAGGER_START_MS = 60;
const MENU_STAGGER_STEP_MS = 30;

/** What a member is doing, for presence ("Riya is viewing Expenses"). */
const DOING: Record<string, string> = {
  overview: "viewing the overview",
  route: "editing the route",
  expenses: "viewing Expenses",
  balances: "viewing Balances",
  report: "viewing Analytics",
  people: "viewing Settings",
  chat: "in the chat",
  ai: "asking the AI",
  travels: "viewing their travel insights",
  adding: "adding an expense",
};

/** Presence phrase for a member ("viewing Expenses"), or "online" when their section is unknown. */
export function presenceText(m: Member) {
  return DOING[m.viewing ?? ""] ?? "online";
}

/** True only once `flag` has stayed true for `ms` (hides blips such as sub-second Firestore writes). */
export function useDelayedFlag(flag: boolean, ms: number) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!flag) return;
    const t = setTimeout(() => setOn(true), ms);
    return () => {
      clearTimeout(t);
      setOn(false);
    };
  }, [flag, ms]);
  return flag && on;
}

/** Count badge on a sidebar / menu item; renders nothing for zero. */
export function NavCountBadge({ count }: { count: number }) {
  return count > 0 ? (
    <Badge variant="accent" className="ml-auto h-5 px-1.5 text-[10px]">
      {count}
    </Badge>
  ) : null;
}

/** One item in the phone tab bar, with an optional unread badge. */
export function TabBtn({
  k,
  label,
  icon: Icon,
  tab,
  go,
  badge,
}: {
  k: TabKey;
  label: string;
  icon: IconType;
  tab: TabKey;
  go: (k: TabKey) => void;
  badge?: number;
}) {
  const active = tab === k;
  return (
    <button
      onClick={() => go(k)}
      aria-current={active ? "page" : undefined}
      className="flex h-full min-w-0 flex-col items-center justify-center gap-1 text-[10px] font-semibold"
    >
      <span
        className={cn(
          "relative grid h-7 w-10 place-items-center rounded-full transition-colors",
          active ? "bg-primary text-primary-foreground" : "text-muted-foreground",
        )}
      >
        <Icon className="size-[18px]" />
        {!!badge && (
          <span
            className="absolute -top-1 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[9px] font-bold text-accent-foreground tabular"
            aria-hidden="true"
          >
            {badge > BADGE_CAP ? `${BADGE_CAP}+` : badge}
          </span>
        )}
      </span>
      <span className={active ? "text-foreground" : "text-muted-foreground"}>{label}</span>
      {!!badge && <span className="sr-only">, {badge} unread</span>}
    </button>
  );
}

/** Phone side menu (opened from the top-left button): every section, the guided tour, theme and all trips. */
export function MobileMenu({
  open,
  onOpenChange,
  trip,
  tab,
  go,
  badgeFor,
  onTour,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  trip: Trip;
  tab: TabKey;
  go: (k: TabKey) => void;
  badgeFor: (k: TabKey) => number;
  onTour: () => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="w-72 gap-0 p-0 duration-300 ease-[cubic-bezier(.2,.9,.25,1)] data-[side=left]:data-starting-style:-translate-x-full data-[side=left]:data-ending-style:-translate-x-full data-starting-style:opacity-100 data-ending-style:opacity-100 motion-reduce:duration-0"
      >
        <SheetHeader className="border-b-2 border-ink">
          <SheetTitle className="flex items-center gap-2 font-heading text-lg font-bold">
            <span aria-hidden>{trip.coverEmoji ?? DEFAULT_TRIP_EMOJI}</span>{" "}
            <span className="truncate">{trip.name}</span>
          </SheetTitle>
          <SheetDescription>Go to another part of the trip.</SheetDescription>
        </SheetHeader>
        <nav className="flex flex-col gap-1 overflow-y-auto p-3" aria-label="Trip menu">
          {NAV.map((t, i) => (
            <button
              key={t.key}
              onClick={() => {
                onOpenChange(false);
                go(t.key);
              }}
              aria-current={tab === t.key ? "page" : undefined}
              // Items glide in one after another as the panel opens.
              style={{ animationDelay: `${MENU_STAGGER_START_MS + i * MENU_STAGGER_STEP_MS}ms` }}
              className={cn(
                "flex h-11 items-center gap-2.5 rounded-[8px] border-2 px-2.5 text-sm transition-colors animate-in fill-mode-both fade-in-0 slide-in-from-left-6 duration-300 motion-reduce:animate-none",
                tab === t.key
                  ? "border-ink bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                  : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <t.icon className="size-[18px]" /> {t.label}
              <NavCountBadge count={badgeFor(t.key)} />
            </button>
          ))}
          <button
            onClick={() => {
              onOpenChange(false);
              onTour();
            }}
            className="flex h-11 items-center gap-2.5 rounded-[8px] border-2 border-transparent px-2.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <CircleHelp className="size-[18px]" /> Guided tour
          </button>
          <div className="mt-2 flex items-center gap-2 border-t-2 border-border pt-3">
            <ThemeToggle />
            <Button
              variant="outline"
              className="flex-1"
              nativeButton={false}
              render={<Link href="/" />}
            >
              <LayoutGrid /> All trips
            </Button>
          </div>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
