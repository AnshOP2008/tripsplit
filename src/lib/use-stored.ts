"use client";

import { useSyncExternalStore } from "react";

/** Fired on this tab after `writeStored`; the browser's own "storage" event covers other tabs. */
const LOCAL_EVENT = "tripsplit:storage";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(LOCAL_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(LOCAL_EVENT, onChange);
  };
}

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage disabled (private mode, blocked cookies)
  }
}

/**
 * The raw localStorage string for `key`, kept in sync across tabs and with `writeStored`.
 * Returns null during server rendering and hydration, so the static HTML never depends on
 * this device, and no effect has to copy storage into state after mount.
 */
export function useStoredString(key: string | null): string | null {
  return useSyncExternalStore(
    subscribe,
    () => (key ? readRaw(key) : null),
    () => null,
  );
}

/** Writes `value` and tells every `useStoredString(key)` on this tab to re-read. */
export function writeStored(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    return; // storage full or disabled: nothing to announce
  }
  window.dispatchEvent(new Event(LOCAL_EVENT));
}
