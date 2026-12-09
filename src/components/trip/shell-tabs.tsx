"use client";

import { useEffect } from "react";
import type { Member } from "@/lib/domain";
import { touchPresence } from "@/lib/db/ops";
import { TravelInsights } from "@/components/travel-insights";
import { Overview } from "./overview";
import { RoutePlanner } from "./route-planner";
import { ExpensesTab } from "./expenses";
import { BalancesTab } from "./balances";
import { ReportTab } from "./report";
import { PeopleTab } from "./people";
import { ChatTab } from "./chat";
import { AiTab } from "./ai-tab";
import type { TabKey } from "./shell-nav";

/** Presence heartbeat interval while the tab is visible. */
const PRESENCE_BEAT_MS = 45_000;
/** Elements where typing "n" must not open the expense sheet. */
const TYPING_TAGS = ["INPUT", "TEXTAREA", "SELECT"];

/** Presence: tell others we're here (and which section we have open) while the tab is visible. */
export function usePresenceBeat(tripId: string, memberId: string | undefined, viewing: string) {
  useEffect(() => {
    if (!memberId) return;
    const beat = () =>
      document.visibilityState === "visible" && touchPresence(tripId, memberId, viewing);
    beat();
    const timer = setInterval(beat, PRESENCE_BEAT_MS);
    document.addEventListener("visibilitychange", beat);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", beat);
    };
  }, [tripId, memberId, viewing]);
}

/** Keyboard shortcut: "n" adds an expense. */
export function useExpenseShortcut(closed: boolean, onAdd: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (
        event.key === "n" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !TYPING_TAGS.includes(target.tagName) &&
        !target.isContentEditable &&
        !closed
      ) {
        onAdd();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closed, onAdd]);
}

type ActiveTabProps = {
  tab: TabKey;
  tripName: string;
  go: (tab: TabKey) => void;
  askAi: (prompt: string) => void;
  others: Member[];
  uid: string | null | undefined;
  query?: string;
  ask?: string;
  run?: boolean;
  onAdd: () => void;
  onInvite: () => void;
  onMenu: () => void;
};

/** The content of the open tab. */
export function ActiveTab({
  tab,
  tripName,
  go,
  askAi,
  others,
  uid,
  query,
  ask,
  run,
  onAdd,
  onInvite,
  onMenu,
}: ActiveTabProps) {
  switch (tab) {
    case "overview":
      return <Overview onAdd={onAdd} go={go} onInvite={onInvite} others={others} askAi={askAi} />;
    case "route":
      return <RoutePlanner />;
    case "expenses":
      return <ExpensesTab onAdd={onAdd} {...(query !== undefined && { initialQuery: query })} />;
    case "balances":
      return <BalancesTab />;
    case "report":
      return <ReportTab askAi={askAi} />;
    case "ai":
      return <AiTab {...(ask !== undefined && { ask })} onMenu={onMenu} />;
    case "travels":
      return (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            All the trips saved on this device, not just {tripName}. Every number is calculated
            exactly by the app; AI only adds suggestions when you ask.
          </p>
          <TravelInsights uid={uid} {...(run !== undefined && { autoRun: run })} onAsk={askAi} />
        </div>
      );
    case "people":
      return <PeopleTab />;
    case "chat":
      return <ChatTab onMenu={onMenu} />;
  }
}
