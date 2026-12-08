"use client";

import { onAuthStateChanged, signInAnonymously, type User } from "firebase/auth";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { auth, firebaseConfigured } from "@/lib/firebase";
import { useStoredString, writeStored } from "@/lib/use-stored";

/**
 * Lightweight identity: Firebase Anonymous Auth gives every device a stable uid with no sign-up.
 * The person only types a display name (stored on the device and on their member record).
 */
interface Session {
  ready: boolean;
  user: User | null;
  name: string;
  setName: (n: string) => void;
  ensureSignedIn: () => Promise<User>;
  error: string | null;
}

const Ctx = createContext<Session | null>(null);
const NAME_KEY = "tripsplit:name";

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [name, setNameState] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading browser-only storage after mount
    setNameState(localStorage.getItem(NAME_KEY) ?? "");
    if (!firebaseConfigured) {
      setError("The app is missing its Firebase configuration.");
      setReady(true);
      return;
    }
    return onAuthStateChanged(auth(), (u) => {
      setUser(u);
      setReady(true);
    });
  }, []);

  const setName = useCallback((n: string) => {
    setNameState(n);
    localStorage.setItem(NAME_KEY, n);
  }, []);

  const ensureSignedIn = useCallback(async () => {
    const a = auth();
    if (a.currentUser) return a.currentUser;
    try {
      const cred = await signInAnonymously(a);
      return cred.user;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      throw new Error("Couldn't connect. Check your internet connection and try again.");
    }
  }, []);

  const value = useMemo(() => ({ ready, user, name, setName, ensureSignedIn, error }), [ready, user, name, setName, ensureSignedIn, error]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}

/** Trips this device has opened, for the home screen list. */
const TRIPS_KEY = "tripsplit:trips";
export interface RecentTrip {
  id: string;
  name: string;
  emoji?: string;
  at: number;
  /** Which example trip this is a copy of (copies are reused instead of piling up). */
  example?: string;
}
export function rememberTrip(t: RecentTrip) {
  const list = recentTrips().filter((x) => x.id !== t.id);
  writeStored(TRIPS_KEY, JSON.stringify([t, ...list].slice(0, 20)));
}
export function forgetTrip(id: string) {
  writeStored(TRIPS_KEY, JSON.stringify(recentTrips().filter((x) => x.id !== id)));
}
/**
 * The trips list without older copies of the same example (each "Try the demo" used to make a new
 * copy). Copies from before the `example` key existed are matched by their "(demo)" name.
 */
export function distinctTrips(list: RecentTrip[]): RecentTrip[] {
  const seen = new Set<string>();
  return list.filter((t) => {
    const k = t.example ?? (t.name.endsWith(" (demo)") ? t.name : null);
    if (!k) return true;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Parses the stored list; anything malformed reads as no trips rather than crashing the page. */
export function parseRecentTrips(raw: string | null): RecentTrip[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(list) ? (list as RecentTrip[]) : [];
  } catch {
    return [];
  }
}

export function recentTrips(): RecentTrip[] {
  try {
    return parseRecentTrips(localStorage.getItem(TRIPS_KEY));
  } catch {
    return [];
  }
}

/** This device's trips, live: empty on the server and first paint, then the stored list. */
export function useRecentTrips(): RecentTrip[] {
  const raw = useStoredString(TRIPS_KEY);
  return useMemo(() => parseRecentTrips(raw), [raw]);
}
