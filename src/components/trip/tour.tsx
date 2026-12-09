"use client";

import { ChevronLeft, ChevronRight, GripHorizontal, SkipForward, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { TabKey } from "./shell";
import { SECTIONS, STEPS, type Step } from "./tour-steps";
import { useCardDrag } from "./use-card-drag";

const FIRST_STEP = ((): Step => {
  const first = STEPS[0];
  if (!first) throw new Error("The tour has no steps");
  return first;
})();

const doneKey = (tripId: string) => `tripsplit:tour:${tripId}`;

/** Card width cap, its assumed height for placement, and the gap kept from the screen edges. */
const CARD_MAX_W = 380;
const CARD_EST_H = 300;
const EDGE = 12;
/** Padding drawn around the highlighted element, and the smallest highlight height. */
const HIGHLIGHT_PAD = 6;
const MIN_HIGHLIGHT_H = 24;
/** How often the highlight re-measures its target (the page may scroll or load). */
const REMEASURE_MS = 250;
/** Scroll the target into the middle when it starts this close to the top, or this far down the screen. */
const SCROLL_IF_ABOVE_PX = 60;
const SCROLL_IF_BELOW_FRACTION = 0.6;
/** Viewport used before the window exists (server render). */
const SSR_VIEWPORT = { w: 1024, h: 768 };

/** True once the tour for this trip was finished or closed on this device (or storage is unavailable). */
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

/** The highlight rectangle for an element, padded and clipped to the viewport. */
function highlightBox(r: DOMRect): Box {
  const top = Math.max(r.top, 4);
  const bottom = Math.min(r.bottom, window.innerHeight - 4);
  return {
    top: top - HIGHLIGHT_PAD,
    left: Math.max(r.left - HIGHLIGHT_PAD, 2),
    width: Math.min(r.width + HIGHLIGHT_PAD * 2, window.innerWidth - 4),
    height: Math.max(bottom - top, MIN_HIGHLIGHT_H) + HIGHLIGHT_PAD * 2,
  };
}

/** Put the card below the highlight if it fits, otherwise above, otherwise in the middle. */
function cardPosition(box: Box | null, vw: number, vh: number, cardW: number): React.CSSProperties {
  const centredLeft = (vw - cardW) / 2;
  if (!box) return { left: centredLeft, top: Math.max(EDGE, (vh - CARD_EST_H) / 2) };
  const left = Math.min(Math.max(EDGE, box.left), vw - cardW - EDGE);
  if (box.top + box.height + CARD_EST_H + EDGE < vh) {
    return { left, top: box.top + box.height + 10 };
  }
  if (box.top - CARD_EST_H - EDGE > 0) return { left, top: box.top - CARD_EST_H - 10 };
  return { left: centredLeft, bottom: EDGE };
}

function TourHeader({
  section,
  sectionIdx,
  sectionSteps,
  posInSection,
  onJump,
  onEnd,
}: {
  section: string;
  sectionIdx: number;
  sectionSteps: number;
  posInSection: number;
  onJump: (section: string) => void;
  onEnd: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <label className="sr-only" htmlFor="tour-section">
        Jump to section
      </label>
      <select
        id="tour-section"
        value={section}
        onChange={(event) => onJump(event.target.value)}
        className="h-7 min-w-0 rounded-[6px] border-2 border-ink bg-background px-1.5 text-xs font-semibold"
      >
        {SECTIONS.map((name, index) => (
          <option key={name} value={name}>
            {index + 1}. {name}
          </option>
        ))}
      </select>
      <span className="text-[11px] text-muted-foreground">
        Section {sectionIdx + 1}/{SECTIONS.length}
        {sectionSteps > 1 && ` · ${posInSection + 1}/${sectionSteps}`}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        className="ml-auto"
        onClick={onEnd}
        aria-label="End tour"
      >
        <X />
      </Button>
    </div>
  );
}

function progressColor(index: number, current: number): string {
  if (index < current) return "bg-primary";
  return index === current ? "bg-ink" : "bg-muted";
}

function SectionProgress({ sectionIdx }: { sectionIdx: number }) {
  return (
    <div className="mt-3 flex gap-1" aria-hidden>
      {SECTIONS.map((name, index) => (
        <span
          key={name}
          className={cn("h-1.5 flex-1 rounded-full", progressColor(index, sectionIdx))}
        />
      ))}
    </div>
  );
}

function nextLabel(index: number): string {
  if (index === STEPS.length - 1) return "Finish";
  return index === 0 ? "Start the tour" : "Next";
}

function TourFooter({
  section,
  index,
  onSkipSection,
  onEnd,
  onBack,
  onNext,
}: {
  section: string;
  index: number;
  onSkipSection: () => void;
  onEnd: () => void;
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {section !== "Done" && section !== "Welcome" && (
        <Button variant="ghost" size="sm" onClick={onSkipSection}>
          <SkipForward /> Skip section
        </Button>
      )}
      {section === "Welcome" && (
        <Button variant="ghost" size="sm" onClick={onEnd}>
          Skip the tour
        </Button>
      )}
      <span className="flex-1" />
      {index > 0 && (
        <Button variant="outline" size="sm" onClick={onBack}>
          <ChevronLeft /> Back
        </Button>
      )}
      <Button size="sm" onClick={onNext}>
        {nextLabel(index)} {index < STEPS.length - 1 && <ChevronRight />}
      </Button>
    </div>
  );
}

/**
 * Guided tour: a highlight box over the real UI plus a card that explains it.
 * Steps are grouped in sections; you can go back, skip a section, jump to any section or end it.
 * Targets are CSS selectors; the first *visible* match is used (desktop and mobile have different
 * copies of some buttons). If nothing matches, the card is shown in the middle of the screen.
 */
export function Tour({
  tripId,
  tab,
  go,
  onClose,
}: {
  tripId: string;
  tab: TabKey;
  go: (tabKey: TabKey) => void;
  onClose: () => void;
}) {
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const step = STEPS[i] ?? FIRST_STEP;
  const sectionIdx = SECTIONS.indexOf(step.section);
  const inSection = STEPS.filter((candidate) => candidate.section === step.section);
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
  const { drag, reset: resetDrag, grip } = useCardDrag(cardRef);

  // Find the target and keep the highlight on it while the page scrolls, resizes or loads.
  useLayoutEffect(() => {
    let scrolled = false;
    const measure = () => {
      const el = visibleTarget(step.target);
      if (!el) return setBox(null);
      if (!scrolled) {
        scrolled = true;
        const rect = el.getBoundingClientRect();
        if (
          rect.top < SCROLL_IF_ABOVE_PX ||
          rect.top > window.innerHeight * SCROLL_IF_BELOW_FRACTION
        ) {
          el.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
        }
      }
      setBox(highlightBox(el.getBoundingClientRect()));
    };
    measure();
    const timer = setInterval(measure, REMEASURE_MS);
    window.addEventListener("resize", measure);
    return () => {
      clearInterval(timer);
      window.removeEventListener("resize", measure);
    };
  }, [step]);

  const next = useCallback(() => (i < STEPS.length - 1 ? setI(i + 1) : end()), [i, end]);
  const back = useCallback(() => setI((value) => Math.max(0, value - 1)), []);
  const jump = (section: string) =>
    setI(STEPS.findIndex((candidate) => candidate.section === section));
  const skipSection = () => {
    const nextIdx = STEPS.findIndex(
      (candidate, index) => index > i && candidate.section !== step.section,
    );
    if (nextIdx < 0) end();
    else setI(nextIdx);
  };

  // Keys only steer the tour while the card has focus, so typing or using the page is never hijacked.
  const onCardKey = (event: React.KeyboardEvent) => {
    if (event.target instanceof HTMLSelectElement) return;
    if (event.key === "Escape") end();
    else if (event.key === "ArrowRight") next();
    else if (event.key === "ArrowLeft") back();
  };

  useEffect(() => {
    cardRef.current?.focus();
  }, [i]);

  const vw = typeof window === "undefined" ? SSR_VIEWPORT.w : window.innerWidth;
  const vh = typeof window === "undefined" ? SSR_VIEWPORT.h : window.innerHeight;
  const cardW = Math.min(CARD_MAX_W, vw - EDGE * 2);
  const pos = cardPosition(box, vw, vh, cardW);

  return (
    <>
      {/* Highlight + light dimming. Click-through: the whole page stays usable during the tour.
          It sits under dialogs and sheets (z-50), so anything you open is never dimmed. */}
      {box ? (
        <div
          className="pointer-events-none fixed z-40 rounded-[12px] border-[3px] border-primary transition-all duration-200"
          style={{
            top: box.top,
            left: box.left,
            width: box.width,
            height: box.height,
            boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.38)",
          }}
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
          onPointerDown={grip.onPointerDown}
          onPointerMove={grip.onPointerMove}
          onPointerUp={grip.onPointerUp}
          onPointerCancel={grip.onPointerCancel}
          onKeyDown={grip.onKeyDown}
          onDoubleClick={resetDrag}
          className="-mx-4 mb-1 flex cursor-grab touch-none justify-center py-1 text-muted-foreground select-none hover:text-foreground active:cursor-grabbing"
        >
          <GripHorizontal className="size-5" />
        </div>
        <TourHeader
          section={step.section}
          sectionIdx={sectionIdx}
          sectionSteps={inSection.length}
          posInSection={posInSection}
          onJump={jump}
          onEnd={end}
        />
        <h2 className="mt-2 text-lg font-bold">{step.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
        <SectionProgress sectionIdx={sectionIdx} />
        <TourFooter
          section={step.section}
          index={i}
          onSkipSection={skipSection}
          onEnd={end}
          onBack={back}
          onNext={next}
        />
      </div>
    </>
  );
}
