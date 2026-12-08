"use client";

import { useEffect, useEffectEvent } from "react";

/**
 * Next.js (cacheComponents) keeps a page mounted but hidden after you navigate away, and shows it
 * again with its old state when you come back. A "loading…" flag set just before router.push would
 * then still be on, leaving a disabled button with a spinner. Effect cleanups run when the page is
 * hidden, so resetting there brings the button back.
 */
export function useResetOnLeave(reset: () => void) {
  const onLeave = useEffectEvent(reset);
  useEffect(() => () => onLeave(), []);
}

/** Rejects if `p` hasn't settled after `ms` (Firestore writes wait for the server and never time out on their own). */
export function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(message)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}
