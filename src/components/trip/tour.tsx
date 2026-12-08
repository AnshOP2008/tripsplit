"use client";

import { ChevronLeft, ChevronRight, GripHorizontal, SkipForward, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { TabKey } from "./shell";

/**
 * Guided tour: a highlight box over the real UI plus a card that explains it.
 * Steps are grouped in sections; you can go back, skip a section, jump to any section or end it.
 * Targets are CSS selectors; the first *visible* match is used (desktop and mobile have different
 * copies of some buttons). If nothing matches, the card is shown in the middle of the screen.
 */
interface Step {
  section: string;
  tab?: TabKey;
  target?: string;
  title: string;
  body: string;
}

const STEPS: Step[] = [
  { section: "Welcome", title: "Welcome to the demo trip 👋", body: "This is your own copy of the sample Rajasthan trip: 4 friends, Delhi → Jaipur → Ajmer → Pushkar → Udaipur. You are Aman, the admin. Change anything you like; nobody else sees it. Use Next, skip a section, or jump straight to the part you care about." },

  { section: "Overview", tab: "overview", target: "nav[aria-label='Trip sections'] [aria-current='page']", title: "Your trip at a glance", body: "Today’s stop, what the group spent against the budget, your own balance, and the shared checklist (packing list and to-dos you can tick and assign)." },
  { section: "Overview", tab: "overview", target: "[aria-label='Add expense (shortcut: N)']", title: "Add an expense", body: "Anyone can add what they paid: amount, who paid, who shared it, and how to split it (equally, exact amounts, percentages or shares). On a computer, press N." },
  { section: "Overview", tab: "overview", target: "[aria-label^='Inbox']", title: "Inbox", body: "Things that need you: payments waiting for your OK, join requests and replies. Neha says she sent you ₹300. Open the inbox to confirm it; it only counts once you do." },
  { section: "Overview", tab: "overview", target: "[aria-label='Invite people']", title: "Invite friends", body: "Share a link, a 6-letter code or a QR. No sign-up: friends just type their name. You choose whether anyone can join or you approve each one." },

  { section: "Route", tab: "route", target: "[data-tour='route-map']", title: "Route and map", body: "Every stop on a free OpenStreetMap map, with road distance and driving time for each leg." },
  { section: "Route", tab: "route", target: "[data-tour='route-stops']", title: "Plan the stops", body: "Add a stop between two others, drag to reorder, skip a stop for yourself, and set arrive/leave times. Pick train, car, bus or flight for each leg." },
  { section: "Route", tab: "route", target: "[data-tour='route-suggest']", title: "Suggested times and directions", body: "TripSplit suggests arrival times from the leave time plus the travel time for each leg, and the quickest way to travel. Open any leg in Google Maps for turn-by-turn directions." },

  { section: "Expenses", tab: "expenses", target: "nav[aria-label='Trip sections'] [aria-current='page']", title: "Every rupee, searchable", body: "Filter by person, category or stop. Each expense has comments. Fixed costs (like the pre-booked hotel) and late joiners are handled: Neha joined on Day 4, so she isn’t charged for the Jaipur hotel." },

  { section: "Balances", tab: "balances", target: "nav[aria-label='Trip sections'] [aria-current='page']", title: "Who owes whom", body: "Balances are exact to the paisa and settled in the fewest payments. Tap a name to see why they owe that amount." },
  { section: "Balances", tab: "balances", target: "[data-tour='settle-plan']", title: "Pay and confirm", body: "Pay opens your UPI app with the amount filled in, or shows a QR. The payer taps “I paid” with a note, the receiver confirms “Received”, and only then it counts. Receivers can send a reminder that lands in the payer’s inbox (and WhatsApp)." },

  { section: "Chat", tab: "chat", target: "nav[aria-label='Trip sections'] [aria-current='page']", title: "Group chat", body: "#general, #payments and #travel, plus any section you add with ＋. Reply to a message, reply privately, pin it, send photos and polls, or message one person privately." },
  { section: "Chat", tab: "chat", target: "nav[aria-label='Trip sections'] [aria-current='page']", title: "Bills in the chat", body: "Post a bill (a photo works, AI can read it). Everyone taps “I had this” and types their part. One tap turns it into an exact-split expense, and each person gets a Pay button and a ✓ when paid back. Try claiming the lassi bill!" },

  { section: "Analytics", tab: "report", target: "nav[aria-label='Trip sections'] [aria-current='page']", title: "Trip report", body: "Spending by category, person, day and stop. Export to CSV or a calendar file, share a read-only link, and close the trip when everyone is settled. At the bottom, tap a question to ask the AI about this trip." },

  { section: "People", tab: "people", target: "nav[aria-label='Trip sections'] [aria-current='page']", title: "People and settings", body: "Who is on the trip and when they joined or left (that decides what they share). Add your UPI ID and phone number, and choose whether the group sees your number." },

  { section: "AI", tab: "overview", target: "[data-tour='ai']", title: "AI help", body: "Tap a question, like ideas for each stop, and it opens in the AI chat ready to send. “Insights on my travels” opens My travels with spending insights across all your trips. AI only runs when you send, and it never does the maths: every amount is calculated by the app." },
  { section: "AI", tab: "ai", target: "[data-tour='ai-chat']", title: "AI chat", body: "A chat that knows this trip: route, people, expenses and balances. Replies come with bold text, lists and Google Maps links. Start a new chat any time; older chats stay in the list. Each question sends only the last 10 messages of the chat." },

  { section: "Done", title: "You’re all set 🎉", body: "Restart this guide any time with the Guide button at the top. Create your own trip from the home page when you’re ready." },
];

const SECTIONS = [...new Set(STEPS.map((s) => s.section))];
const doneKey = (tripId: string) => `tripsplit:tour:${tripId}`;

export function tourDone(tripId: string) {
  try {
    return localStorage.getItem(doneKey(tripId)) === "done";
  } catch {
    return true;
  }
}

function visibleTarget(sel?: string): HTMLElement | null {
  if (!sel) return null;
  for (const el of document.querySelectorAll<HTMLElement>(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden") return el;
  }
  return null;
}

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function Tour({ tripId, tab, go, onClose }: { tripId: string; tab: TabKey; go: (k: TabKey) => void; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const step = STEPS[i];
  const sectionIdx = SECTIONS.indexOf(step.section);
  const inSection = STEPS.filter((s) => s.section === step.section);
  const posInSection = inSection.indexOf(step);

  const end = useCallback(() => {
    try {
      localStorage.setItem(doneKey(tripId), "done");
    } catch {}
    onClose();
  }, [tripId, onClose]);

  // Open the right tab when the step changes (only then: you can still switch tabs yourself mid-step).
  const shownStep = useRef<Step | null>(null);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    if (step.tab && step.tab !== tab) go(step.tab);
  }, [step, tab, go]);

  // The card can be dragged anywhere; it stays where you put it for the next steps.
  const [drag, setDrag] = useState<{ left: number; top: number } | null>(null);
  const dragFrom = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const clamp = (left: number, top: number) => {
    const r = cardRef.current?.getBoundingClientRect();
    const w = r?.width ?? 300;
    return { left: Math.min(Math.max(4 - w + 80, left), window.innerWidth - 80), top: Math.min(Math.max(4, top), window.innerHeight - 48) };
  };
  const onGripDown = (e: React.PointerEvent) => {
    const r = cardRef.current!.getBoundingClientRect();
    dragFrom.current = { x: e.clientX, y: e.clientY, left: r.left, top: r.top };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const onGripMove = (e: React.PointerEvent) => {
    const f = dragFrom.current;
    if (!f) return;
    setDrag(clamp(f.left + e.clientX - f.x, f.top + e.clientY - f.y));
  };
  const onGripUp = () => {
    dragFrom.current = null;
  };
  const onGripKey = (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const r = cardRef.current!.getBoundingClientRect();
    setDrag(clamp(r.left + d[0], r.top + d[1]));
  };

  // Find the target and keep the highlight on it while the page scrolls, resizes or loads.
  useLayoutEffect(() => {
    let scrolled = false;
    const measure = () => {
      const el = visibleTarget(step.target);
      if (!el) return setBox(null);
      if (!scrolled) {
        scrolled = true;
        const r0 = el.getBoundingClientRect();
        if (r0.top < 60 || r0.top > window.innerHeight * 0.6) el.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
      }
      const r = el.getBoundingClientRect();
      const top = Math.max(r.top, 4);
      const bottom = Math.min(r.bottom, window.innerHeight - 4);
      setBox({ top: top - 6, left: Math.max(r.left - 6, 2), width: Math.min(r.width + 12, window.innerWidth - 4), height: Math.max(bottom - top, 24) + 12 });
    };
    measure();
    const t = setInterval(measure, 250);
    window.addEventListener("resize", measure);
    return () => {
      clearInterval(t);
      window.removeEventListener("resize", measure);
    };
  }, [step]);

  const next = useCallback(() => (i < STEPS.length - 1 ? setI(i + 1) : end()), [i, end]);
  const back = useCallback(() => setI((v) => Math.max(0, v - 1)), []);
  const jump = (section: string) => setI(STEPS.findIndex((s) => s.section === section));
  const skipSection = () => {
    const nextIdx = STEPS.findIndex((s, k) => k > i && s.section !== step.section);
    if (nextIdx < 0) end();
    else setI(nextIdx);
  };

  // Keys only steer the tour while the card has focus, so typing or using the page is never hijacked.
  const onCardKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === "SELECT") return;
    if (e.key === "Escape") end();
    else if (e.key === "ArrowRight") next();
    else if (e.key === "ArrowLeft") back();
  };

  useEffect(() => {
    cardRef.current?.focus();
  }, [i]);

  // Put the card below the highlight if it fits, otherwise above, otherwise in the middle.
  const vw = typeof window === "undefined" ? 1024 : window.innerWidth;
  const vh = typeof window === "undefined" ? 768 : window.innerHeight;
  const cardW = Math.min(380, vw - 24);
  const est = 300;
  let pos: React.CSSProperties = { left: (vw - cardW) / 2, top: Math.max(12, (vh - est) / 2) };
  if (box) {
    const left = Math.min(Math.max(12, box.left), vw - cardW - 12);
    if (box.top + box.height + est + 12 < vh) pos = { left, top: box.top + box.height + 10 };
    else if (box.top - est - 12 > 0) pos = { left, top: box.top - est - 10 };
    else pos = { left: (vw - cardW) / 2, bottom: 12 };
  }

  return (
    <>
      {/* Highlight + light dimming. Click-through: the whole page stays usable during the tour.
          It sits under dialogs and sheets (z-50), so anything you open is never dimmed. */}
      {box ? (
        <div
          className="pointer-events-none fixed z-40 rounded-[12px] border-[3px] border-primary transition-all duration-200"
          style={{ top: box.top, left: box.left, width: box.width, height: box.height, boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.38)" }}
          aria-hidden
          data-testid="tour-highlight"
        />
      ) : (
        <div className="pointer-events-none fixed inset-0 z-40 bg-black/30" aria-hidden />
      )}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the tour dialog handles Escape and arrow keys */}
      <div
        ref={cardRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="false"
        aria-label={`Guided tour: ${step.title}`}
        data-testid="tour-card"
        onKeyDown={onCardKey}
        className="fixed z-[60] max-h-[calc(100dvh-24px)] overflow-y-auto rounded-[14px] border-2 border-ink bg-card px-4 pt-1 pb-4 shadow-[4px_4px_0_var(--ink)] outline-none"
        style={{ ...(drag ?? pos), width: cardW }}
      >
        <div
          role="button"
          tabIndex={0}
          aria-label="Move this box (drag, or use the arrow keys)"
          title="Drag to move"
          onPointerDown={onGripDown}
          onPointerMove={onGripMove}
          onPointerUp={onGripUp}
          onPointerCancel={onGripUp}
          onKeyDown={onGripKey}
          onDoubleClick={() => setDrag(null)}
          className="-mx-4 mb-1 flex cursor-grab touch-none justify-center py-1 text-muted-foreground select-none hover:text-foreground active:cursor-grabbing"
        >
          <GripHorizontal className="size-5" />
        </div>
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="tour-section">Jump to section</label>
          <select
            id="tour-section"
            value={step.section}
            onChange={(e) => jump(e.target.value)}
            className="h-7 min-w-0 rounded-[6px] border-2 border-ink bg-background px-1.5 text-xs font-semibold"
          >
            {SECTIONS.map((s, k) => (
              <option key={s} value={s}>
                {k + 1}. {s}
              </option>
            ))}
          </select>
          <span className="text-[11px] text-muted-foreground">
            Section {sectionIdx + 1}/{SECTIONS.length}
            {inSection.length > 1 && ` · ${posInSection + 1}/${inSection.length}`}
          </span>
          <Button variant="ghost" size="icon-sm" className="ml-auto" onClick={end} aria-label="End tour">
            <X />
          </Button>
        </div>
        <h2 className="mt-2 text-lg font-bold">{step.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
        <div className="mt-3 flex gap-1" aria-hidden>
          {SECTIONS.map((s, k) => (
            <span key={s} className={cn("h-1.5 flex-1 rounded-full", k < sectionIdx ? "bg-primary" : k === sectionIdx ? "bg-ink" : "bg-muted")} />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {step.section !== "Done" && step.section !== "Welcome" && (
            <Button variant="ghost" size="sm" onClick={skipSection}>
              <SkipForward /> Skip section
            </Button>
          )}
          {step.section === "Welcome" && (
            <Button variant="ghost" size="sm" onClick={end}>
              Skip the tour
            </Button>
          )}
          <span className="flex-1" />
          {i > 0 && (
            <Button variant="outline" size="sm" onClick={back}>
              <ChevronLeft /> Back
            </Button>
          )}
          <Button size="sm" onClick={next}>
            {i === STEPS.length - 1 ? "Finish" : i === 0 ? "Start the tour" : "Next"} {i < STEPS.length - 1 && <ChevronRight />}
          </Button>
        </div>
      </div>
    </>
  );
}
