"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, ChevronLeft, History, Info, Menu, MessageSquarePlus, Trash2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AiIcon } from "@/components/ai-icon";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/bits";
import { Markdown } from "@/components/markdown";
import { askTripAI } from "@/lib/ai-client";
import { emptyStore, HISTORY_SENT, loadStore, saveStore, withNewChat, withoutChat, withTurn, type AiStore } from "@/lib/ai-chats";
import { buildReport, fromMinor } from "@/lib/money";
import { aiPayload } from "@/lib/insights";
import { tripContextText } from "@/lib/trip-context";
import { useTravelInsights } from "@/lib/use-travel-insights";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/session";
import { useTripCtx } from "./context";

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

/**
 * The trip's AI chat, laid out like a phone messenger. Each trip has its own chats (kept on this
 * device); every question sends this trip's summary, a few totals from your other trips and the
 * last HISTORY_SENT messages of the open chat. One AI call per question, nothing in the background.
 */
export function AiTab({ ask, onMenu }: { ask?: string; onMenu?: () => void }) {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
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

  const update = (fn: (s: AiStore) => AiStore) =>
    setStore((s) => {
      const n = fn(s);
      saveStore(trip.id, n);
      return n;
    });

  // Load this trip's chats; a prompt from elsewhere (?ask=…) opens a fresh chat with it typed in.
  useEffect(() => {
    let s = loadStore(trip.id);
    if (ask) {
      s = withNewChat(s);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- prompt handed over in the URL
      setText(ask);
      router.replace(`/trip/${trip.id}?tab=ai`, { scroll: false });
      setTimeout(() => inputRef.current?.focus(), 60);
    } else if (!s.current || !s.chats.some((c) => c.id === s.current)) s = withNewChat(s);
    saveStore(trip.id, s);
    setStore(s);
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
    const here = tripContextText({ trip, members: ctx.members, stops: ctx.stops, legs: ctx.legs, expenses: ctx.expenses, report, meId: ctx.me?.id ?? null });
    const all = ins && ins.trips.length > 0 ? `\n\nMY TRIPS ON THIS DEVICE (my own share, exact totals):\n${JSON.stringify(aiPayload(ins, fromMinor)).slice(0, 2800)}` : "";
    return here + all;
  }, [trip, ctx.members, ctx.stops, ctx.legs, ctx.expenses, ctx.me, report, ins]);

  async function send(q: string) {
    const question = q.trim().slice(0, 800);
    if (!question || busy || !chat) return;
    const id = chat.id;
    const history = [...chat.turns, { role: "user" as const, content: question }];
    update((s) => withTurn(s, id, { role: "user", content: question }));
    setText("");
    setBusy(true);
    setError(null);
    try {
      const r = await askTripAI(context, history.slice(-HISTORY_SENT));
      update((s) => withTurn(s, id, { role: "assistant", content: r.data.reply }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI is busy right now");
    } finally {
      setBusy(false);
    }
  }

  const newChat = () => {
    update((s) => withNewChat(s));
    setListOpen(false);
    setError(null);
    setTimeout(() => inputRef.current?.focus(), 30);
  };
  const open = (id: string) => {
    update((s) => ({ ...s, current: id }));
    setListOpen(false);
    setError(null);
  };
  const past = store.chats.filter((c) => c.turns.length > 0);

  const list = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b-2 border-ink p-3">
        <Button variant="ghost" size="icon-sm" className="md:hidden" onClick={() => setListOpen(false)} aria-label="Back to the chat">
          <ChevronLeft />
        </Button>
        <p className="flex-1 font-heading text-sm font-bold">Chats about this trip</p>
        <Button size="sm" onClick={newChat}>
          <MessageSquarePlus /> New chat
        </Button>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto p-2" aria-label="Chat history">
        {past.length === 0 && <li className="p-2 text-xs text-muted-foreground">Your chats appear here. Each one is saved on this device.</li>}
        {past.map((c) => (
          <li key={c.id} className="group flex items-center gap-1">
            <button
              onClick={() => open(c.id)}
              aria-current={c.id === store.current ? "true" : undefined}
              className={cn("min-w-0 flex-1 rounded-[8px] border-2 px-2.5 py-2 text-left", c.id === store.current ? "border-ink bg-sidebar-accent" : "border-transparent hover:bg-muted")}
            >
              <span className="block truncate text-sm font-semibold">{c.title}</span>
              <span className="block text-[11px] text-muted-foreground">
                {c.turns.length} message{c.turns.length === 1 ? "" : "s"} · {new Date(c.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
              </span>
            </button>
            <Button variant="ghost" size="icon-sm" onClick={() => update((s) => withoutChat(s, c.id))} aria-label={`Delete chat: ${c.title}`}>
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div
      // Phones: the chat fills the whole screen (over the tab bar), like a messenger app; the trip's
      // sections are one tap away in the top-left menu. Larger screens: a panel inside the page.
      className="fixed inset-0 z-40 grid h-dvh grid-cols-1 overflow-hidden bg-card pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] md:static md:z-auto md:h-[calc(100dvh-112px)] md:min-h-[440px] md:grid-cols-[250px_minmax(0,1fr)] md:rounded-[12px] md:border-2 md:border-ink md:p-0 md:shadow-card"
      data-testid="ai-chat"
      data-tour="ai-chat"
    >
      <aside className={cn("min-h-0 flex-col border-r-2 border-ink bg-sidebar/60", listOpen ? "flex" : "hidden md:flex")} aria-label="AI chats">
        {list}
      </aside>

      <section className={cn("min-h-0 flex-col", listOpen ? "hidden md:flex" : "flex")} aria-label="AI chat">
        {/* header, like a messenger */}
        <div className="flex items-center gap-2.5 border-b-2 border-ink px-3 py-2.5">
          {onMenu && (
            <Button variant="outline" size="icon" className="md:hidden" onClick={onMenu} aria-label="Trip menu">
              <Menu />
            </Button>
          )}
          <span className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-ink bg-card" title="AI chat">
            <AiIcon className="size-6" />
          </span>
          <span className="sr-only">AI chat for {trip.name}</span>
          <span className="flex-1" />
          <Button variant="outline" size="sm" className="md:hidden" onClick={() => setListOpen(true)} aria-label="Chat history">
            <History /> History
          </Button>
          <Button variant="outline" size="sm" onClick={newChat} aria-label="New chat">
            <MessageSquarePlus /> New chat
          </Button>
        </div>

        {/* messages */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-background/50 px-3 py-4" aria-live="polite" aria-label="AI chat messages">
          {turns.length === 0 && !busy && (
            <div className="mx-auto flex max-w-lg flex-col items-center gap-3 pt-4 text-center">
              <span className="grid size-14 place-items-center rounded-full border-2 border-ink bg-card shadow-btn">
                <AiIcon className="size-8" />
              </span>
              <div>
                <p className="font-heading text-lg font-bold">Ask anything about {trip.name}</p>
                <p className="text-xs text-muted-foreground">Places and food at each stop, who owes what, budget, packing… Tap a suggestion or type below.</p>
              </div>
              <ul className="grid w-full gap-2 sm:grid-cols-2" aria-label="Suggested questions">
                {TRIP_PROMPTS.map((s) => (
                  <li key={s}>
                    <button onClick={() => send(s)} className="h-full w-full rounded-[10px] border-2 border-ink bg-card px-3 py-2 text-left text-xs font-semibold shadow-btn transition-transform duration-100 hover:-translate-y-px hover:bg-muted">
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {turns.map((t, k) => (
            <div key={k} className={cn("flex items-end gap-2", t.role === "user" ? "justify-end" : "justify-start")}>
              {t.role === "assistant" && (
                <span className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-ink bg-card" aria-label="AI">
                  <AiIcon className="size-[18px]" />
                </span>
              )}
              <div
                className={cn(
                  "max-w-[85%] border-2 border-ink px-3 py-2 text-sm break-words",
                  t.role === "user" ? "rounded-[16px] rounded-br-[4px] bg-primary whitespace-pre-wrap text-primary-foreground" : "rounded-[16px] rounded-bl-[4px] bg-card",
                )}
              >
                {t.role === "assistant" ? <Markdown text={t.content} /> : t.content}
              </div>
            </div>
          ))}
          {busy && (
            <div className="flex items-end gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-ink bg-card">
                <AiIcon className="size-[18px]" />
              </span>
              <p className="flex items-center gap-2 rounded-[16px] rounded-bl-[4px] border-2 border-ink bg-card px-3 py-2 text-xs text-muted-foreground">
                <Spinner /> Thinking…
              </p>
            </div>
          )}
          {error && <p className="text-center text-sm text-destructive">{error}. Try again in a minute.</p>}
          <div ref={endRef} />
        </div>

        {/* composer */}
        <form
          className="border-t-2 border-ink p-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
        >
          <div className="flex items-end gap-2">
            <Popover>
              <PopoverTrigger render={<Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 rounded-full" aria-label="What the AI sees" />}>
                <Info />
              </PopoverTrigger>
              <PopoverContent side="top" align="start" className="text-xs leading-relaxed">
                Each question sends this trip&apos;s route, names, expenses and balances, your totals from other trips and the last {HISTORY_SENT} messages of this chat. No phone numbers, UPI IDs or group chat. Amounts come from the app, not the AI.
              </PopoverContent>
            </Popover>
            <label htmlFor="ai-q" className="sr-only">Ask the AI</label>
            <textarea
              id="ai-q"
              ref={inputRef}
              value={text}
              rows={1}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(text);
                }
              }}
              maxLength={800}
              placeholder="Ask about your trip…"
              className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-[22px] border-2 border-ink bg-card px-4 py-2.5 text-sm [field-sizing:content] placeholder:text-muted-foreground"
            />
            <Button type="submit" size="icon" className="size-11 shrink-0 rounded-full" disabled={!text.trim() || busy} aria-label="Send question">
              <ArrowUp />
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
