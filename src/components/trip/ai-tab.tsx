"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { History, Menu, MessageSquarePlus } from "lucide-react";
import { AiIcon } from "@/components/ai-icon";
import { Button } from "@/components/ui/button";
import { askTripAI, type ChatTurn } from "@/lib/ai-client";
import {
  emptyStore,
  HISTORY_SENT,
  loadStore,
  saveStore,
  withNewChat,
  withoutChat,
  withTurn,
  type AiStore,
} from "@/lib/ai-chats";
import { buildReport, fromMinor } from "@/lib/money";
import { aiPayload } from "@/lib/insights";
import { tripContextText } from "@/lib/trip-context";
import { useTravelInsights } from "@/lib/use-travel-insights";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/session";
import { useTripCtx } from "./context";
import {
  AiComposer,
  ChatBubble,
  ChatList,
  EmptyChat,
  MAX_QUESTION_CHARS,
  ThinkingBubble,
} from "./ai-chat-parts";

/** How much of the cross-trip insights JSON goes into the AI context. */
const OTHER_TRIPS_CONTEXT_CHARS = 2800;
/** Delay before focusing the composer, so it happens after the view has switched. */
const FOCUS_AFTER_ASK_MS = 60;
const FOCUS_AFTER_NEW_CHAT_MS = 30;

/** Suggested questions shown in an empty chat (and as shortcuts elsewhere in the trip). */
export const TRIP_PROMPTS = [
  "Give me ideas for each stop on our route",
  "Places we can visit at each stop, with Google Maps links",
  "What should we do at our next stop?",
  "Best local food to try at each stop",
  "Who should pay whom, and why?",
  "What did we spend most on, and are we on budget?",
  "How does this trip compare with my other trips?",
  "Make a packing list for this trip",
];

function ChatHeader({
  tripName,
  onMenu,
  onHistory,
  onNewChat,
}: {
  tripName: string;
  onMenu?: () => void;
  onHistory: () => void;
  onNewChat: () => void;
}) {
  return (
    <div className="flex items-center gap-2.5 border-b-2 border-ink px-3 py-2.5">
      {onMenu && (
        <Button
          variant="outline"
          size="icon"
          className="md:hidden"
          onClick={onMenu}
          aria-label="Trip menu"
        >
          <Menu />
        </Button>
      )}
      <span
        className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-ink bg-card"
        title="AI chat"
      >
        <AiIcon className="size-6" />
      </span>
      <span className="sr-only">AI chat for {tripName}</span>
      <span className="flex-1" />
      <Button
        variant="outline"
        size="sm"
        className="md:hidden"
        onClick={onHistory}
        aria-label="Chat history"
      >
        <History /> History
      </Button>
      <Button variant="outline" size="sm" onClick={onNewChat} aria-label="New chat">
        <MessageSquarePlus /> New chat
      </Button>
    </div>
  );
}

function ChatMessages({
  turns,
  busy,
  error,
  tripName,
  endRef,
  onPick,
}: {
  turns: ChatTurn[];
  busy: boolean;
  error: string | null;
  tripName: string;
  endRef: RefObject<HTMLDivElement | null>;
  onPick: (prompt: string) => void;
}) {
  return (
    <div
      className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-background/50 px-3 py-4"
      aria-live="polite"
      aria-label="AI chat messages"
    >
      {turns.length === 0 && !busy && (
        <EmptyChat tripName={tripName} prompts={TRIP_PROMPTS} onPick={onPick} />
      )}
      {turns.map((turn, index) => (
        <ChatBubble key={index} turn={turn} />
      ))}
      {busy && <ThinkingBubble />}
      {error && (
        <p className="text-center text-sm text-destructive">{error}. Try again in a minute.</p>
      )}
      <div ref={endRef} />
    </div>
  );
}

/**
 * The trip's AI chat, laid out like a phone messenger. Each trip has its own chats (kept on this
 * device); every question sends this trip's summary, a few totals from your other trips and the
 * last HISTORY_SENT messages of the open chat. One AI call per question, nothing in the background.
 */
export function AiTab({ ask, onMenu }: { ask?: string; onMenu?: () => void }) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const router = useRouter();
  const [store, setStore] = useState<AiStore>(emptyStore);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false); // phones: the chat list replaces the conversation
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const { user } = useSession();
  const { ins } = useTravelInsights(user?.uid);

  const update = (change: (current: AiStore) => AiStore) =>
    setStore((previous) => {
      const next = change(previous);
      saveStore(trip.id, next);
      return next;
    });

  // Load this trip's chats; a prompt from elsewhere (?ask=…) opens a fresh chat with it typed in.
  useEffect(() => {
    let loaded = loadStore(trip.id);
    if (ask) {
      loaded = withNewChat(loaded);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- prompt handed over in the URL
      setText(ask);
      router.replace(`/trip/${trip.id}?tab=ai`, { scroll: false });
      setTimeout(() => inputRef.current?.focus(), FOCUS_AFTER_ASK_MS);
    } else if (!loaded.current || !loaded.chats.some((c) => c.id === loaded.current)) {
      loaded = withNewChat(loaded);
    }
    saveStore(trip.id, loaded);
    setStore(loaded);
  }, [trip.id, ask, router]);

  const chat = store.chats.find((c) => c.id === store.current) ?? null;
  const turns = chat?.turns ?? [];
  const currentId = store.current;

  useEffect(() => {
    // Keep the newest message in view (an empty chat stays at the top, with its suggestions).
    if (turns.length || busy) endRef.current?.scrollIntoView({ block: "end" });
  }, [turns.length, busy, currentId]);

  const report = useMemo(() => {
    try {
      return buildReport(ctx.infos, ctx.inputs, ctx.settleInputs, trip.timeZone);
    } catch {
      return null;
    }
  }, [ctx.infos, ctx.inputs, ctx.settleInputs, trip.timeZone]);
  const context = useMemo(() => {
    const here = tripContextText({
      trip,
      members: ctx.members,
      stops: ctx.stops,
      legs: ctx.legs,
      expenses: ctx.expenses,
      report,
      meId: ctx.me?.id ?? null,
    });
    const all =
      ins && ins.trips.length > 0
        ? `\n\nMY TRIPS ON THIS DEVICE (my own share, exact totals):\n${JSON.stringify(aiPayload(ins, fromMinor)).slice(0, OTHER_TRIPS_CONTEXT_CHARS)}`
        : "";
    return here + all;
  }, [trip, ctx.members, ctx.stops, ctx.legs, ctx.expenses, ctx.me, report, ins]);

  async function send(prompt: string) {
    const question = prompt.trim().slice(0, MAX_QUESTION_CHARS);
    if (!question || busy || !chat) return;
    const id = chat.id;
    const history = [...chat.turns, { role: "user" as const, content: question }];
    update((current) => withTurn(current, id, { role: "user", content: question }));
    setText("");
    setBusy(true);
    setError(null);
    try {
      const answer = await askTripAI(context, history.slice(-HISTORY_SENT));
      update((current) => withTurn(current, id, { role: "assistant", content: answer.data.reply }));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "AI is busy right now");
    } finally {
      setBusy(false);
    }
  }

  const newChat = () => {
    update((current) => withNewChat(current));
    setListOpen(false);
    setError(null);
    setTimeout(() => inputRef.current?.focus(), FOCUS_AFTER_NEW_CHAT_MS);
  };
  const open = (id: string) => {
    update((current) => ({ ...current, current: id }));
    setListOpen(false);
    setError(null);
  };
  const past = store.chats.filter((c) => c.turns.length > 0);

  return (
    <div
      // Phones: the chat fills the whole screen (over the tab bar), like a messenger app; the trip's
      // sections are one tap away in the top-left menu. Larger screens: a panel inside the page.
      className="fixed inset-0 z-40 grid h-dvh grid-cols-1 overflow-hidden bg-card pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] md:static md:z-auto md:h-[calc(100dvh-112px)] md:min-h-[440px] md:grid-cols-[250px_minmax(0,1fr)] md:rounded-[12px] md:border-2 md:border-ink md:p-0 md:shadow-card"
      data-testid="ai-chat"
      data-tour="ai-chat"
    >
      <aside
        className={cn(
          "min-h-0 flex-col border-r-2 border-ink bg-sidebar/60",
          listOpen ? "flex" : "hidden md:flex",
        )}
        aria-label="AI chats"
      >
        <ChatList
          chats={past}
          currentId={store.current}
          onBack={() => setListOpen(false)}
          onNew={newChat}
          onOpen={open}
          onDelete={(id) => update((current) => withoutChat(current, id))}
        />
      </aside>

      <section
        className={cn("min-h-0 flex-col", listOpen ? "hidden md:flex" : "flex")}
        aria-label="AI chat"
      >
        <ChatHeader
          tripName={trip.name}
          {...(onMenu && { onMenu })}
          onHistory={() => setListOpen(true)}
          onNewChat={newChat}
        />
        <ChatMessages
          turns={turns}
          busy={busy}
          error={error}
          tripName={trip.name}
          endRef={endRef}
          onPick={send}
        />

        <AiComposer text={text} onText={setText} busy={busy} inputRef={inputRef} onSend={send} />
      </section>
    </div>
  );
}
