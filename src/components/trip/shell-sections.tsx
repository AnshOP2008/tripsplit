"use client";

import Link from "next/link";
import type { FormEvent } from "react";
import {
  BarChart3,
  CircleHelp,
  CloudOff,
  Home,
  LayoutGrid,
  Menu,
  MessageCircle,
  Plus,
  Receipt,
  Route as RouteIcon,
  Scale,
  Search,
  Share2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, Logo, ThemeToggle } from "@/components/bits";
import { AiIcon } from "@/components/ai-icon";
import { cn } from "@/lib/utils";
import type { Member, Trip } from "@/lib/domain";
import { InboxButton } from "./inbox";
import { AvatarStack, TripSwitcher } from "./shell-parts";
import { NAV, NavCountBadge, TabBtn, presenceText, type TabKey } from "./shell-nav";

/** Most people listed under "Online now" in the sidebar. */
const ONLINE_LIST_LIMIT = 5;

/** The desktop sidebar: logo, trip switcher, section buttons, who is online, theme and "All trips". */
export function DesktopSidebar({
  trip,
  tab,
  go,
  badgeFor,
  others,
}: {
  trip: Trip;
  tab: TabKey;
  go: (k: TabKey) => void;
  badgeFor: (k: TabKey) => number;
  others: Member[];
}) {
  return (
    <aside
      className="sticky top-0 hidden h-dvh flex-col gap-5 border-r-2 border-ink bg-sidebar/90 p-4 backdrop-blur md:flex"
      aria-label="Trip navigation"
    >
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
              tab === t.key
                ? "border-ink bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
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
                  <b className="font-semibold">{m.name}</b>{" "}
                  <span className="text-muted-foreground">{presenceText(m)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center gap-2 pt-2">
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
      </div>
    </aside>
  );
}

/** The desktop top bar: title, search, who is here, guide, inbox, invite and add expense. */
export function DesktopTopBar({
  title,
  closed,
  search,
  onSearchChange,
  onSearch,
  members,
  isOnline,
  inboxUnread,
  onTour,
  onInbox,
  onInvite,
  onAdd,
}: {
  title: string;
  closed: boolean;
  search: string;
  onSearchChange: (value: string) => void;
  onSearch: (e: FormEvent) => void;
  members: Member[];
  isOnline: (m: Member) => boolean;
  inboxUnread: number;
  onTour: () => void;
  onInbox: () => void;
  onInvite: () => void;
  onAdd: () => void;
}) {
  return (
    <header className="sticky top-0 z-30 hidden h-16 items-center gap-3 border-b-2 border-ink bg-background/85 px-7 backdrop-blur md:flex">
      <h1 className="page-title min-w-0 flex-1 truncate text-2xl">{title}</h1>
      {closed && <Badge variant="secondary">Closed</Badge>}
      <form onSubmit={onSearch} role="search" className="relative w-60 lg:w-72">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search expenses, stops…"
          aria-label="Search expenses"
          className="h-10 w-full rounded-[8px] border-2 border-ink bg-card pr-3 pl-9 text-sm placeholder:text-muted-foreground"
        />
      </form>
      <AvatarStack members={members} isOnline={isOnline} />
      <Button variant="outline" onClick={onTour} aria-label="Guide: take the guided tour">
        <CircleHelp /> <span className="hidden lg:inline">Guide</span>
      </Button>
      <InboxButton onOpen={onInbox} unread={inboxUnread} />
      <Button variant="outline" size="icon" onClick={onInvite} aria-label="Invite people">
        <Share2 />
      </Button>
      {!closed && (
        <Button onClick={onAdd} aria-label="Add expense (shortcut: N)">
          <Plus /> Add expense
        </Button>
      )}
    </header>
  );
}

/** The phone header: menu button (dotted when join requests wait), title, avatars, theme, inbox, invite. */
export function MobileHeader({
  tab,
  tripName,
  title,
  hasPending,
  members,
  isOnline,
  inboxUnread,
  onMenu,
  onInbox,
  onInvite,
}: {
  tab: TabKey;
  tripName: string;
  title: string;
  hasPending: boolean;
  members: Member[];
  isOnline: (m: Member) => boolean;
  inboxUnread: number;
  onMenu: () => void;
  onInbox: () => void;
  onInvite: () => void;
}) {
  return (
    <header className="px-4 pt-[max(env(safe-area-inset-top),14px)] md:hidden">
      <div className="flex items-start gap-2">
        <Button
          variant="outline"
          size="icon"
          onClick={onMenu}
          aria-label="Open menu"
          className="relative shrink-0"
        >
          <Menu />
          {hasPending && (
            <span className="absolute -top-1 -right-1 size-3 rounded-full border-2 border-card bg-accent" />
          )}
        </Button>
        <div className="min-w-0 flex-1">
          {tab !== "overview" && <p className="eyebrow truncate">{tripName}</p>}
          <h1 className="page-title mt-0.5 line-clamp-2 text-[24px] break-words">{title}</h1>
        </div>
        <span className="hidden min-[440px]:block">
          <AvatarStack members={members} isOnline={isOnline} max={3} size={30} />
        </span>
        <ThemeToggle />
        <InboxButton onOpen={onInbox} unread={inboxUnread} />
        <Button variant="outline" size="icon" onClick={onInvite} aria-label="Invite people">
          <Share2 />
        </Button>
      </div>
    </header>
  );
}

/** Offline, slow-sync and balance-calculation notices shown under the headers. */
export function StatusBanners({
  online,
  slowSync,
  calcError,
}: {
  online: boolean;
  slowSync: boolean;
  calcError: string | null | undefined;
}) {
  return (
    <>
      {!online && (
        <div
          className="mx-4 mt-3 flex items-center gap-2 rounded-[10px] border-2 border-ink bg-foreground px-3 py-2 text-xs text-background md:mx-7"
          role="status"
        >
          <CloudOff className="size-4 shrink-0" />
          <span>
            <b>You&apos;re offline.</b> Changes are saved on this device and will sync when
            you&apos;re back online.
          </span>
        </div>
      )}
      {/* Quick saves (e.g. the presence ping on every section change) finish in well under a second, so the
          notice only shows for slow syncs, and it floats instead of pushing the page down. */}
      {online && slowSync && (
        <div
          className="pointer-events-none fixed bottom-24 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border-2 border-ink bg-foreground px-3 py-1.5 text-xs text-background shadow-card md:bottom-6"
          role="status"
        >
          <CloudOff className="size-4 shrink-0" />
          <b>Syncing your changes…</b>
        </div>
      )}
      {calcError && (
        <div className="mx-4 mt-3 rounded-[10px] border-2 border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive md:mx-7">
          Couldn’t calculate balances: {calcError}
        </div>
      )}
    </>
  );
}

/** Mobile tab bar: Trip / Route / Chat / + / Expenses / Balances / AI (Summary replaces + once closed). */
export function MobileTabBar({
  tab,
  go,
  closed,
  chatUnread,
  onAdd,
}: {
  tab: TabKey;
  go: (k: TabKey) => void;
  closed: boolean;
  chatUnread: number;
  onAdd: () => void;
}) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-ink bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      aria-label="Trip sections"
    >
      <div className="grid h-16 grid-cols-7 items-center">
        <TabBtn k="overview" label="Trip" icon={Home} tab={tab} go={go} />
        <TabBtn k="route" label="Route" icon={RouteIcon} tab={tab} go={go} />
        <TabBtn k="chat" label="Chat" icon={MessageCircle} tab={tab} go={go} badge={chatUnread} />
        <div className="grid place-items-center">
          {!closed ? (
            <button
              onClick={onAdd}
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
  );
}
