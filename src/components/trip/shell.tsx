"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BarChart3, CircleHelp, CloudOff, Home, LayoutGrid, Menu, MessageCircle, Plus, Receipt, Route as RouteIcon, Scale, Search, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, Logo, ThemeToggle } from "@/components/bits";
import { cn } from "@/lib/utils";
import type { Member } from "@/lib/domain";
import { useTripCtx } from "./context";
import { Overview } from "./overview";
import { RoutePlanner } from "./route-planner";
import { ExpensesTab } from "./expenses";
import { BalancesTab } from "./balances";
import { ReportTab } from "./report";
import { PeopleTab } from "./people";
import { ExpenseSheet } from "./expense-sheet";
import { InviteDialog } from "./invite-dialog";
import { InboxButton, InboxSheet, useInbox, useInboxNotifications } from "./inbox";
import { ChatTab, useUnread } from "./chat";
import { touchPresence } from "@/lib/db/ops";
import { Tour, tourDone } from "./tour";
import { useNow } from "@/lib/use-now";
import { useSession } from "@/lib/session";
import { TRAVEL_PROMPTS, TravelInsights } from "@/components/travel-insights";
import { AiTab } from "./ai-tab";
import { AiIcon } from "@/components/ai-icon";
import { AvatarStack, TripSwitcher, messageInboxItems } from "./shell-parts";
import { MobileMenu, NAV, NAV_BY_KEY, NavCountBadge, TabBtn, presenceText, useDelayedFlag, type TabKey } from "./shell-nav";

export type { TabKey } from "./shell-nav";

/** A member counts as online if they were seen within this long. */
const ONLINE_WINDOW_MS = 100_000;
/** Presence heartbeat interval while the tab is visible. */
const PRESENCE_BEAT_MS = 45_000;
/** The "Syncing your changes…" notice only shows after writes stay pending this long. */
const SLOW_SYNC_MS = 1500;
/** How often presence ("online now") is re-evaluated. */
const PRESENCE_TICK_MS = 30_000;
/** Most people listed under "Online now" in the sidebar. */
const ONLINE_LIST_LIMIT = 5;
/** The sample trip the guided tour is written for. */
const TOUR_DEMO_TRIP_NAME = "Rajasthan Trip";
/** Elements where typing "n" must not open the expense sheet. */
const TYPING_TAGS = ["INPUT", "TEXTAREA", "SELECT"];

/** The trip page frame: sidebar, top bars, mobile tab bar and menu, presence, shortcuts, and the active tab. */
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
  const [menuOpen, setMenuOpen] = useState(false); // phones: the sidebar, from the top-left menu button
  const [touring, setTouring] = useState(false);
  // The demo trip opens with the guided tour (once per trip on this device; restart from "Guide").
  useEffect(() => {
    // The tour describes the Rajasthan sample; the other examples can still open it from "Guide".
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only available after mount
    if (trip.isDemo && trip.name === TOUR_DEMO_TRIP_NAME && !justCreated && !tourDone(trip.id)) setTouring(true);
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
    const t = setInterval(beat, PRESENCE_BEAT_MS);
    document.addEventListener("visibilitychange", beat);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", beat);
    };
  }, [trip.id, myId, viewing]);
  const slowSync = useDelayedFlag(ctx.pendingWrites, SLOW_SYNC_MS);
  const now = useNow(PRESENCE_TICK_MS);
  const isOnline = (m: Member) => !!m.lastSeenAt && now - m.lastSeenAt < ONLINE_WINDOW_MS;
  const others = ctx.members.filter((m) => m.id !== myId && isOnline(m));

  // Keyboard shortcut: "n" adds an expense.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "n" && !e.metaKey && !e.ctrlKey && !TYPING_TAGS.includes(t.tagName) && !t.isContentEditable && !ctx.closed) setAdding(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ctx.closed]);

  const pending = ctx.isAdmin ? ctx.joinRequests.length : 0;
  const badgeFor = (k: TabKey) => (k === "people" ? pending : k === "chat" ? chatUnread : 0);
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
              <NavCountBadge count={badgeFor(t.key)} />
            </button>
          ))}
        </nav>
        <div className="mt-auto space-y-2">
          <p className="eyebrow">Online now</p>
          {others.length === 0 ? (
            <p className="text-xs text-muted-foreground">Only you right now.</p>
          ) : (
            <ul className="space-y-2">
              {others.slice(0, ONLINE_LIST_LIMIT).map((m) => (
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
            <Button variant="outline" size="icon" onClick={() => setMenuOpen(true)} aria-label="Open menu" className="relative shrink-0">
              <Menu />
              {pending > 0 && <span className="absolute -top-1 -right-1 size-3 rounded-full border-2 border-card bg-accent" />}
            </Button>
            <div className="min-w-0 flex-1">
              {tab !== "overview" && <p className="eyebrow truncate">{trip.name}</p>}
              <h1 className="page-title mt-0.5 line-clamp-2 text-[24px] break-words">{title}</h1>
            </div>
            <span className="hidden min-[440px]:block"><AvatarStack members={ctx.members} isOnline={isOnline} max={3} size={30} /></span>
            <ThemeToggle />
            <InboxButton onOpen={() => setInboxOpen(true)} unread={inbox.unread} />
            <Button variant="outline" size="icon" onClick={() => setInviteOpen(true)} aria-label="Invite people">
              <Share2 />
            </Button>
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

        <main id="main" tabIndex={-1} className="w-full max-w-[1200px] flex-1 px-4 py-4 md:px-7 md:py-6">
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
          {tab === "chat" && <ChatTab onMenu={() => setMenuOpen(true)} />}
        </main>
      </div>

      {touring && <Tour tripId={trip.id} tab={tab} go={go} onClose={() => setTouring(false)} />}

      {/* ---------------- mobile tab bar: Trip / Route / Chat / + / Expenses / Balances / AI ---------------- */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-ink bg-card pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Trip sections">
        <div className="grid h-16 grid-cols-7 items-center">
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
          <TabBtn k="ai" label="AI" icon={AiIcon} tab={tab} go={go} />
        </div>
      </nav>

      <ExpenseSheet open={adding} onOpenChange={setAdding} />
      <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} />
      <MobileMenu open={menuOpen} onOpenChange={setMenuOpen} trip={trip} tab={tab} go={go} badgeFor={badgeFor} onTour={() => setTouring(true)} />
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
