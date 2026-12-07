"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, BarChart3, CloudOff, Home, Plus, Receipt, Route as RouteIcon, Scale, Share2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, ThemeToggle } from "@/components/bits";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";
import { Overview } from "./overview";
import { RoutePlanner } from "./route-planner";
import { ExpensesTab } from "./expenses";
import { BalancesTab } from "./balances";
import { ReportTab } from "./report";
import { PeopleTab } from "./people";
import { ExpenseSheet } from "./expense-sheet";
import { InviteDialog } from "./invite-dialog";
import { touchPresence } from "@/lib/db/ops";
import { useNow } from "@/lib/use-now";

export type TabKey = "overview" | "route" | "expenses" | "balances" | "report" | "people";

const TABS: { key: TabKey; label: string; icon: typeof Home }[] = [
  { key: "overview", label: "Overview", icon: Home },
  { key: "route", label: "Route", icon: RouteIcon },
  { key: "expenses", label: "Expenses", icon: Receipt },
  { key: "balances", label: "Balances", icon: Scale },
  { key: "report", label: "Report", icon: BarChart3 },
  { key: "people", label: "People", icon: Users },
];

export function TripShell({ tab, online, justCreated }: { tab: TabKey; online: boolean; justCreated: boolean }) {
  const ctx = useTripCtx();
  const router = useRouter();
  const trip = ctx.trip!;
  const [adding, setAdding] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(justCreated);
  const go = (k: TabKey) => router.replace(`/trip/${trip.id}?tab=${k}`, { scroll: false });

  // Presence: tell others we're here every 45 s while the tab is visible.
  const myId = ctx.me?.id;
  useEffect(() => {
    if (!myId) return;
    const beat = () => document.visibilityState === "visible" && touchPresence(trip.id, myId);
    beat();
    const t = setInterval(beat, 45_000);
    document.addEventListener("visibilitychange", beat);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", beat);
    };
  }, [trip.id, myId]);
  const now = useNow(30_000);
  const isOnline = (m: { lastSeenAt?: number | null }) => !!m.lastSeenAt && now - m.lastSeenAt < 100_000;

  // Keyboard shortcut: "n" adds an expense.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "n" && !e.metaKey && !e.ctrlKey && !["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) && !t.isContentEditable && !ctx.closed) setAdding(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ctx.closed]);

  return (
    <div className="flex min-h-dvh flex-col pb-20 md:pb-0">
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-3">
          <Button variant="ghost" size="icon" nativeButton={false} render={<Link href="/" aria-label="All trips" />}>
            <ArrowLeft />
          </Button>
          <span className="text-xl" aria-hidden>
            {trip.coverEmoji ?? "🧳"}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate leading-tight font-semibold">{trip.name}</h1>
            <p className="truncate text-xs text-muted-foreground">
              {trip.origin} → {trip.destination}
              {trip.isDemo && " · demo copy"}
            </p>
          </div>
          {ctx.closed ? <Badge variant="secondary">Closed</Badge> : null}
          <div className="hidden -space-x-2 sm:flex" aria-label={`${ctx.members.length} members`}>
            {ctx.members.slice(0, 5).map((m) => (
              <span key={m.id} className="relative" title={`${m.name}${isOnline(m) ? " · online now" : ""}`}>
                <Avatar name={m.name} color={m.color} size={28} ring />
                {isOnline(m) && <span className="absolute right-0 bottom-0 size-2.5 rounded-full bg-green-500 ring-2 ring-background" aria-label={`${m.name} is online`} />}
              </span>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={() => setInviteOpen(true)}>
            <Share2 /> <span className="hidden sm:inline">Invite</span>
          </Button>
          <ThemeToggle />
        </div>
        <nav className="mx-auto hidden max-w-5xl gap-1 px-3 md:flex" aria-label="Trip sections">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => go(t.key)}
              aria-current={tab === t.key ? "page" : undefined}
              className={cn(
                "flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm transition-colors",
                tab === t.key ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <t.icon className="size-4" /> {t.label}
              {t.key === "people" && ctx.isAdmin && ctx.joinRequests.length > 0 && <Badge className="h-4 px-1.5 text-[10px]">{ctx.joinRequests.length}</Badge>}
            </button>
          ))}
        </nav>
      </header>

      {(!online || ctx.pendingWrites) && (
        <div className="border-b bg-amber-500/10 px-4 py-1.5 text-center text-xs text-amber-700 dark:text-amber-300" role="status">
          <CloudOff className="mr-1 inline size-3.5" />
          {online ? "Syncing your changes…" : "You're offline. Changes are saved on this device and will sync when you're back online."}
        </div>
      )}
      {ctx.calcError && <div className="bg-destructive/10 px-4 py-2 text-center text-sm text-destructive">Couldn’t calculate balances: {ctx.calcError}</div>}

      <main className="mx-auto w-full max-w-5xl flex-1 px-3 py-4 md:px-4 md:py-6">
        {tab === "overview" && <Overview onAdd={() => setAdding(true)} go={go} onInvite={() => setInviteOpen(true)} />}
        {tab === "route" && <RoutePlanner />}
        {tab === "expenses" && <ExpensesTab onAdd={() => setAdding(true)} />}
        {tab === "balances" && <BalancesTab />}
        {tab === "report" && <ReportTab />}
        {tab === "people" && <PeopleTab />}
      </main>

      {!ctx.closed && (
        <Button
          size="lg"
          onClick={() => setAdding(true)}
          className="fixed right-4 bottom-20 z-30 h-14 rounded-full px-5 shadow-lg md:bottom-6"
          aria-label="Add expense (shortcut: N)"
        >
          <Plus className="size-5" /> Expense
        </Button>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Trip sections">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => go(t.key)}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn("relative flex flex-col items-center gap-0.5 py-2 text-[10px]", tab === t.key ? "text-primary" : "text-muted-foreground")}
          >
            <t.icon className="size-5" />
            {t.label}
            {t.key === "people" && ctx.isAdmin && ctx.joinRequests.length > 0 && <span className="absolute top-1.5 right-1/4 size-2 rounded-full bg-destructive" />}
          </button>
        ))}
      </nav>

      <ExpenseSheet open={adding} onOpenChange={setAdding} />
      <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} />
    </div>
  );
}
