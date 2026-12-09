"use client";

import { useRef, useState, type RefObject } from "react";

/** Arrow-key step when moving the card from the keyboard. */
const NUDGE_PX = 20;
const NUDGE: Record<string, [number, number]> = {
  ArrowLeft: [-NUDGE_PX, 0],
  ArrowRight: [NUDGE_PX, 0],
  ArrowUp: [0, -NUDGE_PX],
  ArrowDown: [0, NUDGE_PX],
};
/** How much of the card must stay on screen horizontally, and of its top strip vertically. */
const KEEP_VISIBLE_X = 80;
const KEEP_VISIBLE_Y = 48;
const FALLBACK_CARD_W = 300;

export interface DragPos {
  left: number;
  top: number;
}

/**
 * Lets a fixed card be moved by a grip (pointer drag or arrow keys). The position is kept until
 * `reset` is called; `null` means "not moved, use the default placement".
 */
export function useCardDrag(cardRef: RefObject<HTMLDivElement | null>) {
  const [drag, setDrag] = useState<DragPos | null>(null);
  const dragFrom = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  // Keep enough of the card on screen to grab it again.
  const clamp = (left: number, top: number): DragPos => {
    const r = cardRef.current?.getBoundingClientRect();
    const w = r?.width ?? FALLBACK_CARD_W;
    return {
      left: Math.min(Math.max(4 - w + KEEP_VISIBLE_X, left), window.innerWidth - KEEP_VISIBLE_X),
      top: Math.min(Math.max(4, top), window.innerHeight - KEEP_VISIBLE_Y),
    };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const card = cardRef.current;
    if (!card) return;
    const r = card.getBoundingClientRect();
    dragFrom.current = { x: e.clientX, y: e.clientY, left: r.left, top: r.top };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const f = dragFrom.current;
    if (!f) return;
    setDrag(clamp(f.left + e.clientX - f.x, f.top + e.clientY - f.y));
  };
  const onPointerUp = () => {
    dragFrom.current = null;
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const d = NUDGE[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const card = cardRef.current;
    if (!card) return;
    const r = card.getBoundingClientRect();
    setDrag(clamp(r.left + d[0], r.top + d[1]));
  };

  return {
    drag,
    reset: () => setDrag(null),
    grip: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onKeyDown },
  };
}
