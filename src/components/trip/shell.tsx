"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Member } from "@/lib/domain";
import { useTripCtx } from "./context";
import { ExpenseSheet } from "./expense-sheet";
import { InviteDialog } from "./invite-dialog";
import { InboxSheet, useInbox, useInboxNotifications } from "./inbox";
import { Tour, tourDone } from "./tour";
import { useUnread } from "./chat";
import { ActiveTab, useExpenseShortcut, usePresenceBeat } from "./shell-tabs";
import { TRAVEL_PROMPTS } from "@/components/travel-insights";
import { useNow } from "@/lib/use-now";
import { useSession } from "@/lib/session";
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
/** The "Syncing your changes…" notice only shows after writes stay pending this long. */
const SLOW_SYNC_MS = 1500;
/** How often presence ("online now") is re-evaluated. */
const PRESENCE_TICK_MS = 30_000;
/** The sample trip the guided tour is written for. */
const TOUR_DEMO_TRIP_NAME = "Rajasthan Trip";

function tabBadge(tabKey: TabKey, pending: number, chatUnread: number): number {
  if (tabKey === "people") return pending;
  return tabKey === "chat" ? chatUnread : 0;
}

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
  const go = (tabKey: TabKey) =>
    router.replace(`/trip/${trip.id}?tab=${tabKey}`, { scroll: false });
  const goTo = (tabKey: string, extra = "") =>
    router.replace(`/trip/${trip.id}?tab=${tabKey}${extra}`, { scroll: false });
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
  const chatUnread = [...unread.counts.values()].reduce((sum, count) => sum + count, 0);
  const inbox = useInbox(messageInboxItems(ctx));
  useInboxNotifications(inbox.items, trip.name, () => setInboxOpen(true));

  const myId = ctx.me?.id;
  usePresenceBeat(trip.id, myId, adding ? "adding" : tab);
  const slowSync = useDelayedFlag(ctx.pendingWrites, SLOW_SYNC_MS);
  const now = useNow(PRESENCE_TICK_MS);
  const isOnline = (member: Member) =>
    !!member.lastSeenAt && now - member.lastSeenAt < ONLINE_WINDOW_MS;
  const others = ctx.members.filter((member) => member.id !== myId && isOnline(member));

  useExpenseShortcut(ctx.closed, () => setAdding(true));
  const pending = ctx.isAdmin ? ctx.joinRequests.length : 0;
  const badgeFor = (tabKey: TabKey) => tabBadge(tabKey, pending, chatUnread);
  const title = tab === "overview" ? trip.name : (NAV_BY_KEY[tab]?.title ?? trip.name);
  const runSearch = (event: React.FormEvent) => {
    event.preventDefault();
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
          <ActiveTab
            tab={tab}
            tripName={trip.name}
            go={go}
            askAi={askAi}
            others={others}
            uid={user?.uid}
            {...(query !== undefined && { query })}
            {...(ask !== undefined && { ask })}
            {...(run !== undefined && { run })}
            onAdd={() => setAdding(true)}
            onInvite={() => setInviteOpen(true)}
            onMenu={() => setMenuOpen(true)}
          />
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
        onOpenChange={(open) => {
          setInboxOpen(open);
          if (!open) inbox.markSeen();
        }}
        go={goTo}
        inbox={inbox}
      />
    </div>
  );
}
