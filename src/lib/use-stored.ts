"use client";

import { useSyncExternalStore } from "react";

/** Fired on this tab after `writeStored`; the browser's own "storage" event covers other tabs. */
const LOCAL_EVENT = "tripsplit:storage";

/**
 * This tab's latest writes. Reads prefer it, so the app keeps working for the session even when
 * the browser refuses storage (private mode, blocked cookies, quota full).
 */
const written = new Map<string, string>();

function subscribe(onChange: () => void) {
  const fromOtherTab = (e: StorageEvent) => {
    if (e.key === null) written.clear();
    else written.delete(e.key);
    onChange();
  };
  window.addEventListener("storage", fromOtherTab);
  window.addEventListener(LOCAL_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", fromOtherTab);
    window.removeEventListener(LOCAL_EVENT, onChange);
  };
}

/** The stored string for `key`: this tab's last write, else localStorage, else null. */
export function readStored(key: string): string | null {
  const mine = written.get(key);
  if (mine !== undefined) return mine;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * The stored string for `key`, kept in sync across tabs and with `writeStored`.
 * Returns null during server rendering and hydration, so the static HTML never depends on
 * this device, and no effect has to copy storage into state after mount.
 */
export function useStoredString(key: string | null): string | null {
  return useSyncExternalStore(
    subscribe,
    () => (key ? readStored(key) : null),
    () => null,
  );
}

/** Saves `value` (in memory if the browser refuses) and tells every `useStoredString(key)` on this tab. */
export function writeStored(key: string, value: string) {
  written.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // Kept in memory for this session only.
  }
  window.dispatchEvent(new Event(LOCAL_EVENT));
}
