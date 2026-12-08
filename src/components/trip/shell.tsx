"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BarChart3, ChevronDown, CircleHelp, CloudOff, Home, LayoutGrid, MessageCircle, Plus, Receipt, Route as RouteIcon, Scale, Search, Settings, Share2, Sparkles, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Avatar, Logo, ThemeToggle } from "@/components/bits";
import { cn } from "@/lib/utils";
import type { Member, Trip } from "@/lib/domain";
import { distinctTrips, recentTrips } from "@/lib/session";
import { tripDayNumber } from "@/lib/time";
import { useTripCtx } from "./context";
import { Overview } from "./overview";
import { RoutePlanner } from "./route-planner";
import { ExpensesTab } from "./expenses";
import { BalancesTab } from "./balances";
import { ReportTab } from "./report";
import { PeopleTab } from "./people";
import { ExpenseSheet } from "./expense-sheet";
import { InviteDialog } from "./invite-dialog";
import { InboxButton, InboxSheet, useInbox, useInboxNotifications, type InboxItem } from "./inbox";
import { ChatTab, conversations, messagesIn, snippet, useUnread } from "./chat";
import { touchPresence } from "@/lib/db/ops";
import { Tour, tourDone } from "./tour";
import { useNow } from "@/lib/use-now";
import { useSession } from "@/lib/session";
import { TRAVEL_PROMPTS, TravelInsights } from "@/components/travel-insights";
import { AiTab } from "./ai-tab";
import { AiIcon } from "@/components/ai-icon";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

type IconType = React.ComponentType<{ className?: string }>;

export type TabKey = "overview" | "route" | "expenses" | "balances" | "chat" | "ai" | "report" | "travels" | "people";

/** Desktop sidebar order (design 10.1 shell). */
const NAV: { key: TabKey; label: string; title: string; icon: IconType }[] = [
  { key: "overview", label: "Overview", title: "Overview", icon: Home },
  { key: "route", label: "Route & map", title: "Route planner", icon: RouteIcon },
  { key: "expenses", label: "Expenses", title: "Expenses", icon: Receipt },
  { key: "balances", label: "Balances", title: "Balances", icon: Scale },
  { key: "chat", label: "Chat", title: "Group chat", icon: MessageCircle },
  { key: "ai", label: "AI chat", title: "AI chat", icon: AiIcon },
  { key: "report", label: "Analytics", title: "Trip summary", icon: BarChart3 },
  { key: "travels", label: "My travels", title: "Your travel insights", icon: TrendingUp },
  { key: "people", label: "People & settings", title: "Trip settings", icon: Settings },
];
const NAV_BY_KEY = Object.fromEntries(NAV.map((n) => [n.key, n])) as Record<TabKey, (typeof NAV)[number]>;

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

export function presenceText(m: Member) {
  return DOING[m.viewing ?? ""] ?? "online";
}

/** "Day 4 of 6", or a before/after hint. */
export function dayLabel(trip: Trip, now: number) {
  const total = Math.max(1, Math.round((Date.parse(trip.endDate) - Date.parse(trip.startDate)) / 86_400_000) + 1);
  const d = tripDayNumber(now, trip.startDate, trip.timeZone);
  if (d < 1) return `Starts in ${1 - d} day${1 - d === 1 ? "" : "s"}`;
  if (d > total) return `${total} days · ended`;
  return `Day ${d} of ${total}`;
}

/** True only once `flag` has stayed true for `ms` (hides blips such as sub-second Firestore writes). */
function useDelayedFlag(flag: boolean, ms: number) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!flag) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset as soon as the flag drops
      setOn(false);
      return;
    }
    const t = setTimeout(() => setOn(true), ms);
    return () => clearTimeout(t);
  }, [flag, ms]);
  return on;
}

export function TripShell({ tab, online, justCreated, query, ask, run }: { tab: TabKey; online: boolean; justCreated: boolean; query?: string; ask?: string; run?: boolean }) {
  const ctx = useTripCtx();
  const router = useRouter();
  const trip = ctx.trip!;
  const [adding, setAdding] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(justCreated);
  const [search, setSearch] = useState(query ?? "");
  const go = (k: TabKey) => router.replace(`/trip/${trip.id}?tab=${k}`, { scroll: false });
  const goTo = (k: string, extra = "") => router.replace(`/trip/${trip.id}?tab=${k}${extra}`, { scroll: false });
  // Suggested prompts anywhere in the trip open the AI chat with the question typed in.
  // "Give me insights on my travels" opens My travels and runs the AI insights there instead.
  const askAi = (prompt: string) =>
    router.push(prompt === TRAVEL_PROMPTS[0] ? `/trip/${trip.id}?tab=travels&run=1` : `/trip/${trip.id}?tab=ai&ask=${encodeURIComponent(prompt)}`, { scroll: false });
  const { user } = useSession();
  const [inboxOpen, setInboxOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false); // phones: section list for the full-screen AI chat
  const [touring, setTouring] = useState(false);
  // The demo trip opens with the guided tour (once per trip on this device; restart from "Guide").
  useEffect(() => {
    // The tour describes the Rajasthan sample; the other examples can still open it from "Guide".
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only available after mount
    if (trip.isDemo && trip.name === "Rajasthan Trip" && !justCreated && !tourDone(trip.id)) setTouring(true);
  }, [trip.id, trip.isDemo, trip.name, justCreated]);
  const unread = useUnread(ctx);
  const chatUnread = [...unread.counts.values()].reduce((a, b) => a + b, 0);
  const inbox = useInbox(messageInboxItems(ctx));
  useInboxNotifications(inbox.items, trip.name, () => setInboxOpen(true));

  // Presence: tell others we're here (and which section we have open) every 45 s while the tab is visible.
  const myId = ctx.me?.id;
  const viewing = adding ? "adding" : tab;
  useEffect(() => {
    if (!myId) return;
    const beat = () => document.visibilityState === "visible" && touchPresence(trip.id, myId, viewing);
    beat();
    const t = setInterval(beat, 45_000);
    document.addEventListener("visibilitychange", beat);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", beat);
    };
  }, [trip.id, myId, viewing]);
  const slowSync = useDelayedFlag(ctx.pendingWrites, 1500);
  const now = useNow(30_000);
  const isOnline = (m: Member) => !!m.lastSeenAt && now - m.lastSeenAt < 100_000;
  const others = ctx.members.filter((m) => m.id !== myId && isOnline(m));

  // Keyboard shortcut: "n" adds an expense.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "n" && !e.metaKey && !e.ctrlKey && !["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) && !t.isContentEditable && !ctx.closed) setAdding(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ctx.closed]);

  const pending = ctx.isAdmin ? ctx.joinRequests.length : 0;
  const title = tab === "overview" ? trip.name : NAV_BY_KEY[tab]?.title ?? trip.name;
  const runSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.replace(`/trip/${trip.id}?tab=expenses${search.trim() ? `&q=${encodeURIComponent(search.trim())}` : ""}`, { scroll: false });
  };

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[248px_minmax(0,1fr)]">
      {/* ---------------- desktop sidebar ---------------- */}
      <aside className="sticky top-0 hidden h-dvh flex-col gap-5 border-r-2 border-ink bg-sidebar/90 p-4 backdrop-blur md:flex" aria-label="Trip navigation">
        <Logo size={30} className="px-1 pt-1" />
        <TripSwitcher trip={trip} />
        <nav className="flex flex-col gap-1" aria-label="Trip sections">
          {NAV.map((t) => (
            <button
              key={t.key}
              onClick={() => go(t.key)}
              aria-current={tab === t.key ? "page" : undefined}
              className={cn(
                "flex h-10 items-center gap-2.5 rounded-[8px] border-2 px-2.5 text-sm transition-colors",
                tab === t.key ? "border-ink bg-sidebar-accent font-semibold text-sidebar-accent-foreground" : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <t.icon className="size-[18px]" /> {t.label}
              {t.key === "people" && pending > 0 && <Badge variant="accent" className="ml-auto h-5 px-1.5 text-[10px]">{pending}</Badge>}
              {t.key === "chat" && chatUnread > 0 && <Badge variant="accent" className="ml-auto h-5 px-1.5 text-[10px]">{chatUnread}</Badge>}
            </button>
          ))}
        </nav>
        <div className="mt-auto space-y-2">
          <p className="eyebrow">Online now</p>
          {others.length === 0 ? (
            <p className="text-xs text-muted-foreground">Only you right now.</p>
          ) : (
            <ul className="space-y-2">
              {others.slice(0, 5).map((m) => (
                <li key={m.id} className="flex items-center gap-2 text-xs">
                  <Avatar name={m.name} color={m.color} size={24} online />
                  <span className="min-w-0 truncate">
                    <b className="font-semibold">{m.name}</b> <span className="text-muted-foreground">{presenceText(m)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-2 pt-2">
            <ThemeToggle />
            <Button variant="outline" className="flex-1" nativeButton={false} render={<Link href="/" />}>
              <LayoutGrid /> All trips
            </Button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col pb-28 md:pb-0">
        {/* ---------------- desktop top bar ---------------- */}
        <header className="sticky top-0 z-30 hidden h-16 items-center gap-3 border-b-2 border-ink bg-background/85 px-7 backdrop-blur md:flex">
          <h1 className="page-title min-w-0 flex-1 truncate text-2xl">{title}</h1>
          {ctx.closed && <Badge variant="secondary">Closed</Badge>}
          <form onSubmit={runSearch} role="search" className="relative w-60 lg:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search expenses, stops…"
              aria-label="Search expenses"
              className="h-10 w-full rounded-[8px] border-2 border-ink bg-card pr-3 pl-9 text-sm placeholder:text-muted-foreground"
            />
          </form>
          <AvatarStack members={ctx.members} isOnline={isOnline} />
          <Button variant="outline" onClick={() => setTouring(true)} aria-label="Guide: take the guided tour">
            <CircleHelp /> <span className="hidden lg:inline">Guide</span>
          </Button>
          <InboxButton onOpen={() => setInboxOpen(true)} unread={inbox.unread} />
          <Button variant="outline" size="icon" onClick={() => setInviteOpen(true)} aria-label="Invite people">
            <Share2 />
          </Button>
          {!ctx.closed && (
            <Button onClick={() => setAdding(true)} aria-label="Add expense (shortcut: N)">
              <Plus /> Add expense
            </Button>
          )}
        </header>

        {/* ---------------- mobile header ---------------- */}
        <header className="px-4 pt-[max(env(safe-area-inset-top),14px)] md:hidden">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="eyebrow truncate">
                {trip.name} · {dayLabel(trip, now)}
                {trip.isDemo && " · demo"}
              </p>
              <h1 className="page-title mt-0.5 line-clamp-2 text-[24px] break-words">{title}</h1>
            </div>
            <span className="hidden min-[440px]:block"><AvatarStack members={ctx.members} isOnline={isOnline} max={3} size={30} /></span>
            <InboxButton onOpen={() => setInboxOpen(true)} unread={inbox.unread} />
            <Button variant="outline" size="icon" onClick={() => setInviteOpen(true)} aria-label="Invite people">
              <Share2 />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="More sections" className="relative" />}>
                <Settings />
                {pending > 0 && <span className="absolute -top-1 -right-1 size-3 rounded-full border-2 border-card bg-accent" />}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-52">
                <DropdownMenuItem onClick={() => go("report")}>
                  <BarChart3 /> Analytics & close trip
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => go("people")}>
                  <Settings /> People & settings {pending > 0 && <Badge variant="accent" className="ml-auto h-5 px-1.5 text-[10px]">{pending}</Badge>}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => go("ai")}>
                  <AiIcon /> AI chat
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => go("travels")}>
                  <TrendingUp /> My travels (all trips)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTouring(true)}>
                  <CircleHelp /> Guided tour
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => router.push("/")}>
                  <LayoutGrid /> All trips
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {!online && (
          <div className="mx-4 mt-3 flex items-center gap-2 rounded-[10px] border-2 border-ink bg-foreground px-3 py-2 text-xs text-background md:mx-7" role="status">
            <CloudOff className="size-4 shrink-0" />
            <span><b>You&apos;re offline.</b> Changes are saved on this device and will sync when you&apos;re back online.</span>
          </div>
        )}
        {/* Quick saves (e.g. the presence ping on every section change) finish in well under a second, so the
            notice only shows for slow syncs, and it floats instead of pushing the page down. */}
        {online && slowSync && (
          <div className="pointer-events-none fixed bottom-24 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border-2 border-ink bg-foreground px-3 py-1.5 text-xs text-background shadow-card md:bottom-6" role="status">
            <CloudOff className="size-4 shrink-0" />
            <b>Syncing your changes…</b>
          </div>
        )}
        {ctx.calcError && <div className="mx-4 mt-3 rounded-[10px] border-2 border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive md:mx-7">Couldn’t calculate balances: {ctx.calcError}</div>}

        <main className="w-full max-w-[1200px] flex-1 px-4 py-4 md:px-7 md:py-6">
          {tab === "overview" && <Overview onAdd={() => setAdding(true)} go={go} onInvite={() => setInviteOpen(true)} others={others} askAi={askAi} />}
          {tab === "route" && <RoutePlanner />}
          {tab === "expenses" && <ExpensesTab onAdd={() => setAdding(true)} initialQuery={query} />}
          {tab === "balances" && <BalancesTab />}
          {tab === "report" && <ReportTab askAi={askAi} />}
          {tab === "ai" && <AiTab ask={ask} onMenu={() => setMenuOpen(true)} />}
          {tab === "travels" && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">All the trips saved on this device, not just {trip.name}. Every number is calculated exactly by the app; AI only adds suggestions when you ask.</p>
              <TravelInsights uid={user?.uid} autoRun={run} onAsk={askAi} />
            </div>
          )}
          {tab === "people" && <PeopleTab />}
          {tab === "chat" && <ChatTab />}
        </main>
      </div>

      {touring && <Tour tripId={trip.id} tab={tab} go={go} onClose={() => setTouring(false)} />}

      {/* ---------------- mobile tab bar: Trip / Route / + / Expenses / Balances ---------------- */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-ink bg-card pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Trip sections">
        <div className="grid h-16 grid-cols-6 items-center">
          <TabBtn k="overview" label="Trip" icon={Home} tab={tab} go={go} />
          <TabBtn k="route" label="Route" icon={RouteIcon} tab={tab} go={go} />
          <TabBtn k="chat" label="Chat" icon={MessageCircle} tab={tab} go={go} badge={chatUnread} />
          <div className="grid place-items-center">
            {!ctx.closed ? (
              <button
                onClick={() => setAdding(true)}
                aria-label="Add expense (shortcut: N)"
                className="-mt-7 grid size-14 place-items-center rounded-[14px] border-2 border-ink bg-primary text-primary-foreground shadow-btn transition-transform duration-100 active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
              >
                <Plus className="size-7" strokeWidth={2.5} />
              </button>
            ) : (
              <TabBtn k="report" label="Summary" icon={BarChart3} tab={tab} go={go} />
            )}
          </div>
          <TabBtn k="expenses" label="Expenses" icon={Receipt} tab={tab} go={go} />
          <TabBtn k="balances" label="Balances" icon={Scale} tab={tab} go={go} />
        </div>
      </nav>

      <ExpenseSheet open={adding} onOpenChange={setAdding} />
      <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} />
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-72 gap-0 p-0">
          <SheetHeader className="border-b-2 border-ink">
            <SheetTitle className="flex items-center gap-2 font-heading text-lg font-bold">
              <span aria-hidden>{trip.coverEmoji ?? "🧳"}</span> <span className="truncate">{trip.name}</span>
            </SheetTitle>
            <SheetDescription>Go to another part of the trip.</SheetDescription>
          </SheetHeader>
          <nav className="flex flex-col gap-1 overflow-y-auto p-3" aria-label="Trip menu">
            {NAV.map((t) => (
              <button
                key={t.key}
                onClick={() => {
                  setMenuOpen(false);
                  go(t.key);
                }}
                aria-current={tab === t.key ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center gap-2.5 rounded-[8px] border-2 px-2.5 text-sm",
                  tab === t.key ? "border-ink bg-sidebar-accent font-semibold text-sidebar-accent-foreground" : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <t.icon className="size-[18px]" /> {t.label}
                {t.key === "chat" && chatUnread > 0 && <Badge variant="accent" className="ml-auto h-5 px-1.5 text-[10px]">{chatUnread}</Badge>}
              </button>
            ))}
            <div className="mt-2 flex items-center gap-2 border-t-2 border-border pt-3">
              <ThemeToggle />
              <Button variant="outline" className="flex-1" nativeButton={false} render={<Link href="/" />}>
                <LayoutGrid /> All trips
              </Button>
            </div>
          </nav>
        </SheetContent>
      </Sheet>
      <InboxSheet
        open={inboxOpen}
        onOpenChange={(o) => {
          setInboxOpen(o);
          if (!o) inbox.markSeen();
        }}
        go={goTo}
        inbox={inbox}
      />
    </div>
  );
}

function TabBtn({ k, label, icon: Icon, tab, go, badge }: { k: TabKey; label: string; icon: IconType; tab: TabKey; go: (k: TabKey) => void; badge?: number }) {
  const active = tab === k;
  return (
    <button onClick={() => go(k)} aria-current={active ? "page" : undefined} aria-label={badge ? `${label}, ${badge} unread` : undefined} className="flex h-full flex-col items-center justify-center gap-1 text-[11px] font-semibold">
      <span className={cn("relative grid h-7 w-11 place-items-center rounded-full transition-colors", active ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
        <Icon className="size-[18px]" />
        {!!badge && <span className="absolute -top-1 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[9px] font-bold text-accent-foreground tabular">{badge > 9 ? "9+" : badge}</span>}
      </span>
      <span className={active ? "text-foreground" : "text-muted-foreground"}>{label}</span>
    </button>
  );
}

function AvatarStack({ members, isOnline, max = 5, size = 32 }: { members: Member[]; isOnline: (m: Member) => boolean; max?: number; size?: number }) {
  const shown = members.slice(0, max);
  return (
    <div className="flex shrink-0 -space-x-2" aria-label={`${members.length} members, ${members.filter(isOnline).length} online`} role="img">
      {shown.map((m) => (
        <span key={m.id} title={`${m.name}${isOnline(m) ? " · online now" : ""}`}>
          <Avatar name={m.name} color={m.color} size={size} ring online={isOnline(m)} />
        </span>
      ))}
      {members.length > max && (
        <span className="grid place-items-center rounded-full bg-muted text-[11px] font-semibold ring-2 ring-card" style={{ width: size, height: size }}>
          +{members.length - max}
        </span>
      )}
    </div>
  );
}

function TripSwitcher({ trip }: { trip: Trip }) {
  const router = useRouter();
  const [list] = useState(() => (typeof window === "undefined" ? [] : distinctTrips(recentTrips().filter((t) => t.id !== trip.id)).slice(0, 6)));
  const fmt = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button className="flex w-full items-center gap-2 rounded-[10px] border-2 border-ink bg-card p-2.5 text-left shadow-btn">
            <span className="text-xl" aria-hidden>{trip.coverEmoji ?? "🧳"}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">{trip.name}</span>
              <span className="block truncate text-[11px] text-muted-foreground">
                {fmt(trip.startDate)} – {fmt(trip.endDate)} · {trip.baseCurrency}
              </span>
            </span>
            <ChevronDown className="size-4 text-muted-foreground" />
          </button>
        }
      />
      <DropdownMenuContent align="start" className="w-56">
        {list.map((t) => (
          <DropdownMenuItem key={t.id} onClick={() => router.push(`/trip/${t.id}`)}>
            <span aria-hidden>{t.emoji ?? "🧳"}</span> <span className="truncate">{t.name}</span>
          </DropdownMenuItem>
        ))}
        {list.length > 0 && <DropdownMenuSeparator />}
        <DropdownMenuItem onClick={() => router.push("/new")}>
          <Plus /> Plan a new trip
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push(`/trip/${trip.id}?tab=travels`)}>
          <Sparkles /> My spending insights
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push("/")}>
          <LayoutGrid /> All trips
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Private messages to me and replies to my messages, for the inbox. */
function messageInboxItems(ctx: ReturnType<typeof useTripCtx>): InboxItem[] {
  const me = ctx.me?.id;
  if (!me) return [];
  const out: InboxItem[] = [];
  const { sections, dms } = conversations(ctx);
  for (const c of dms)
    for (const m of messagesIn(ctx, c).filter((x) => x.authorId !== me && !x.deleted).slice(-5))
      out.push({ id: `m-${m.id}`, at: m.at, kind: "message", title: <><b>{m.authorName}</b> sent you a private message</>, plain: `${m.authorName}: ${snippet(m)}`, note: snippet(m), go: { tab: "chat", extra: `&c=${encodeURIComponent(c.key)}` } });
  const byId = new Map(ctx.messages.map((m) => [m.id, m]));
  for (const c of sections)
    for (const m of messagesIn(ctx, c))
      if (m.authorId !== me && m.replyTo && byId.get(m.replyTo.id)?.authorId === me && !m.deleted)
        out.push({ id: `m-${m.id}`, at: m.at, kind: "message", title: <><b>{m.authorName}</b> replied to you in #{c.label}</>, plain: `${m.authorName} replied to you in #${c.label}: ${snippet(m)}`, note: snippet(m), go: { tab: "chat", extra: `&c=${encodeURIComponent(c.key)}` } });
  return out;
}
