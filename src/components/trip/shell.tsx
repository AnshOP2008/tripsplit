"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
import { InboxSheet, useInbox, useInboxNotifications } from "./inbox";
import { ChatTab, useUnread } from "./chat";
import { touchPresence } from "@/lib/db/ops";
import { Tour, tourDone } from "./tour";
import { useNow } from "@/lib/use-now";
import { useSession } from "@/lib/session";
import { TRAVEL_PROMPTS, TravelInsights } from "@/components/travel-insights";
import { AiTab } from "./ai-tab";
import { messageInboxItems } from "./shell-parts";
import {
  DesktopSidebar,
  DesktopTopBar,
  MobileHeader,
  MobileTabBar,
  StatusBanners,
} from "./shell-sections";
import { MobileMenu, NAV_BY_KEY, useDelayedFlag, type TabKey } from "./shell-nav";

export type { TabKey } from "./shell-nav";

/** A member counts as online if they were seen within this long. */
const ONLINE_WINDOW_MS = 100_000;
/** Presence heartbeat interval while the tab is visible. */
const PRESENCE_BEAT_MS = 45_000;
/** The "Syncing your changes…" notice only shows after writes stay pending this long. */
const SLOW_SYNC_MS = 1500;
/** How often presence ("online now") is re-evaluated. */
const PRESENCE_TICK_MS = 30_000;
/** The sample trip the guided tour is written for. */
const TOUR_DEMO_TRIP_NAME = "Rajasthan Trip";
/** Elements where typing "n" must not open the expense sheet. */
const TYPING_TAGS = ["INPUT", "TEXTAREA", "SELECT"];

/** The trip page frame: sidebar, top bars, mobile tab bar and menu, presence, shortcuts, and the active tab. */
export function TripShell({
  tab,
  online,
  justCreated,
  query,
  ask,
  run,
}: {
  tab: TabKey;
  online: boolean;
  justCreated: boolean;
  query?: string;
  ask?: string;
  run?: boolean;
}) {
  const ctx = useTripCtx();
  const router = useRouter();
  const trip = ctx.trip;
  const [adding, setAdding] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(justCreated);
  const [search, setSearch] = useState(query ?? "");
  const go = (k: TabKey) => router.replace(`/trip/${trip.id}?tab=${k}`, { scroll: false });
  const goTo = (k: string, extra = "") =>
    router.replace(`/trip/${trip.id}?tab=${k}${extra}`, { scroll: false });
  // Suggested prompts anywhere in the trip open the AI chat with the question typed in.
  // "Give me insights on my travels" opens My travels and runs the AI insights there instead.
  const askAi = (prompt: string) =>
    router.push(
      prompt === TRAVEL_PROMPTS[0]
        ? `/trip/${trip.id}?tab=travels&run=1`
        : `/trip/${trip.id}?tab=ai&ask=${encodeURIComponent(prompt)}`,
      {
        scroll: false,
      },
    );
  const { user } = useSession();
  const [inboxOpen, setInboxOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false); // phones: the sidebar, from the top-left menu button
  const [touring, setTouring] = useState(false);
  // The demo trip opens with the guided tour (once per trip on this device; restart from "Guide").
  useEffect(() => {
    // The tour describes the Rajasthan sample; the other examples can still open it from "Guide".
    const opensTour =
      trip.isDemo && trip.name === TOUR_DEMO_TRIP_NAME && !justCreated && !tourDone(trip.id);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only available after mount
    if (opensTour) setTouring(true);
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
    const beat = () =>
      document.visibilityState === "visible" && touchPresence(trip.id, myId, viewing);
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
      if (
        e.key === "n" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !TYPING_TAGS.includes(t.tagName) &&
        !t.isContentEditable &&
        !ctx.closed
      ) {
        setAdding(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ctx.closed]);

  const pending = ctx.isAdmin ? ctx.joinRequests.length : 0;
  const badgeFor = (k: TabKey) => (k === "people" ? pending : k === "chat" ? chatUnread : 0);
  const title = tab === "overview" ? trip.name : (NAV_BY_KEY[tab]?.title ?? trip.name);
  const runSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.replace(
      `/trip/${trip.id}?tab=expenses${search.trim() ? `&q=${encodeURIComponent(search.trim())}` : ""}`,
      { scroll: false },
    );
  };

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[248px_minmax(0,1fr)]">
      <DesktopSidebar trip={trip} tab={tab} go={go} badgeFor={badgeFor} others={others} />

      <div className="flex min-w-0 flex-col pb-28 md:pb-0">
        <DesktopTopBar
          title={title}
          closed={ctx.closed}
          search={search}
          onSearchChange={setSearch}
          onSearch={runSearch}
          members={ctx.members}
          isOnline={isOnline}
          inboxUnread={inbox.unread}
          onTour={() => setTouring(true)}
          onInbox={() => setInboxOpen(true)}
          onInvite={() => setInviteOpen(true)}
          onAdd={() => setAdding(true)}
        />

        <MobileHeader
          tab={tab}
          tripName={trip.name}
          title={title}
          hasPending={pending > 0}
          members={ctx.members}
          isOnline={isOnline}
          inboxUnread={inbox.unread}
          onMenu={() => setMenuOpen(true)}
          onInbox={() => setInboxOpen(true)}
          onInvite={() => setInviteOpen(true)}
        />

        <StatusBanners online={online} slowSync={slowSync} calcError={ctx.calcError} />

        <main
          id="main"
          tabIndex={-1}
          className="w-full max-w-[1200px] flex-1 px-4 py-4 md:px-7 md:py-6"
        >
          {tab === "overview" && (
            <Overview
              onAdd={() => setAdding(true)}
              go={go}
              onInvite={() => setInviteOpen(true)}
              others={others}
              askAi={askAi}
            />
          )}
          {tab === "route" && <RoutePlanner />}
          {tab === "expenses" && <ExpensesTab onAdd={() => setAdding(true)} initialQuery={query} />}
          {tab === "balances" && <BalancesTab />}
          {tab === "report" && <ReportTab askAi={askAi} />}
          {tab === "ai" && <AiTab ask={ask} onMenu={() => setMenuOpen(true)} />}
          {tab === "travels" && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                All the trips saved on this device, not just {trip.name}. Every number is calculated
                exactly by the app; AI only adds suggestions when you ask.
              </p>
              <TravelInsights uid={user?.uid} autoRun={run} onAsk={askAi} />
            </div>
          )}
          {tab === "people" && <PeopleTab />}
          {tab === "chat" && <ChatTab onMenu={() => setMenuOpen(true)} />}
        </main>
      </div>

      {touring && <Tour tripId={trip.id} tab={tab} go={go} onClose={() => setTouring(false)} />}

      <MobileTabBar
        tab={tab}
        go={go}
        closed={ctx.closed}
        chatUnread={chatUnread}
        onAdd={() => setAdding(true)}
      />

      <ExpenseSheet open={adding} onOpenChange={setAdding} />
      <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} />
      <MobileMenu
        open={menuOpen}
        onOpenChange={setMenuOpen}
        trip={trip}
        tab={tab}
        go={go}
        badgeFor={badgeFor}
        onTour={() => setTouring(true)}
      />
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
