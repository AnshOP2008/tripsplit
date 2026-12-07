"use client";

import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Clock, Lock, SearchX, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, Logo, Spinner, ThemeToggle } from "@/components/bits";
import { cancelJoinRequest, joinOpenTrip, lookupJoinCode, requestToJoin } from "@/lib/db/ops";
import { firestore } from "@/lib/firebase";
import { rememberTrip, useSession } from "@/lib/session";

type State =
  | { kind: "loading" }
  | { kind: "invalid" }
  | { kind: "ready"; tripId: string; tripName: string }
  | { kind: "member"; tripId: string }
  | { kind: "pending"; tripId: string; tripName: string }
  | { kind: "error"; message: string };

/**
 * Join page for invite links (/join/K7MQ2X). Non-members can't read the trip itself
 * (security rules), so the page works from the public join-code record and tries the action:
 *  - open trip → joins instantly, join time recorded
 *  - approval → sends a request and waits live for the admin's decision
 *  - locked → explains that the admin has closed joining
 */
export default function JoinClient() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const { name, setName, ensureSignedIn, ready } = useSession();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [you, setYou] = useState(name);
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (!ready) return;
    (async () => {
      try {
        const user = await ensureSignedIn();
        const found = await lookupJoinCode(code);
        if (!found) return setState({ kind: "invalid" });
        // Already a member? Reading the trip only succeeds for members.
        try {
          const t = await getDoc(doc(firestore(), "trips", found.tripId));
          if (t.exists()) {
            rememberTrip({ id: found.tripId, name: found.tripName, at: Date.now() });
            return router.replace(`/trip/${found.tripId}`);
          }
        } catch {
          /* not a member yet */
        }
        const req = await getDoc(doc(firestore(), "trips", found.tripId, "joinRequests", user.uid)).catch(() => null);
        if (req?.exists()) setState({ kind: "pending", ...found });
        else setState({ kind: "ready", ...found });
      } catch (e) {
        setState({ kind: "error", message: e instanceof Error ? e.message : String(e) });
      }
    })();
  }, [code, ready, ensureSignedIn, router]);

  // While waiting for approval, watch the trip: the moment the admin approves, we can read it.
  useEffect(() => {
    if (state.kind !== "pending") return;
    const unsub = onSnapshot(
      doc(firestore(), "trips", state.tripId),
      (s) => {
        if (s.exists()) {
          toast.success("You're in! The admin approved your request.");
          rememberTrip({ id: state.tripId, name: state.tripName, at: Date.now() });
          router.replace(`/trip/${state.tripId}`);
        }
      },
      () => {
        /* still not a member: keep waiting; retry periodically */
      },
    );
    const poll = setInterval(async () => {
      try {
        const t = await getDoc(doc(firestore(), "trips", state.tripId));
        if (t.exists()) {
          rememberTrip({ id: state.tripId, name: state.tripName, at: Date.now() });
          router.replace(`/trip/${state.tripId}`);
        }
      } catch {
        /* waiting */
      }
    }, 5000);
    return () => {
      unsub();
      clearInterval(poll);
    };
  }, [state, router]);

  async function join() {
    if (state.kind !== "ready" || !you.trim()) return;
    setBusy(true);
    setName(you.trim());
    const user = await ensureSignedIn();
    const actor = { uid: user.uid, name: you.trim() };
    try {
      // Try instant join (works only when the trip is open).
      await joinOpenTrip(state.tripId, actor, 1 + Math.floor(Math.random() * 9));
      rememberTrip({ id: state.tripId, name: state.tripName, at: Date.now() });
      toast.success(`Welcome to ${state.tripName}!`);
      router.replace(`/trip/${state.tripId}`);
    } catch {
      try {
        await requestToJoin(state.tripId, actor);
        setState({ kind: "pending", tripId: state.tripId, tripName: state.tripName });
      } catch {
        setLocked(true);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-md items-center justify-between px-4">
          <Logo />
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto max-w-md px-4 py-10">
        {state.kind === "loading" && (
          <div className="flex items-center justify-center gap-2 py-20 text-muted-foreground">
            <Spinner /> Checking invite…
          </div>
        )}
        {state.kind === "invalid" && (
          <EmptyState icon={SearchX} title="This invite link doesn't work" action={<Button onClick={() => router.push("/")}>Go home</Button>}>
            The code <span className="font-mono">{code}</span> doesn’t match any trip. The admin may have reset the link. Ask them for a fresh one.
          </EmptyState>
        )}
        {state.kind === "error" && <EmptyState icon={SearchX} title="Something went wrong">{state.message}</EmptyState>}
        {state.kind === "ready" && !locked && (
          <Card className="gap-5 p-6">
            <div className="space-y-1 text-center">
              <span className="mx-auto mb-2 grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                <UserPlus />
              </span>
              <p className="text-sm text-muted-foreground">You’re invited to</p>
              <h1 className="text-2xl font-semibold tracking-tight">{state.tripName}</h1>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                join();
              }}
              className="space-y-3"
            >
              <Input value={you} onChange={(e) => setYou(e.target.value)} placeholder="Your name" maxLength={40} aria-label="Your name" autoFocus />
              <Button type="submit" className="h-10 w-full" disabled={!you.trim() || busy}>
                {busy && <Spinner />} Join trip
              </Button>
              <p className="text-center text-xs text-muted-foreground">Your join time is recorded, so you won’t be charged for expenses from before you joined.</p>
            </form>
          </Card>
        )}
        {locked && (
          <EmptyState icon={Lock} title="This trip isn't taking new members" action={<Button variant="outline" onClick={() => router.push("/")}>Go home</Button>}>
            The admin has locked joining. Ask them to open it or approve you.
          </EmptyState>
        )}
        {state.kind === "pending" && (
          <EmptyState
            icon={Clock}
            title="Waiting for the admin to approve you"
            action={
              <Button
                variant="ghost"
                onClick={async () => {
                  const user = await ensureSignedIn();
                  await cancelJoinRequest(state.tripId, user.uid);
                  setState({ kind: "ready", tripId: state.tripId, tripName: state.tripName });
                }}
              >
                Cancel request
              </Button>
            }
          >
            Your request to join <b>{state.tripName}</b> was sent. Keep this page open: you’ll be taken to the trip as soon as you’re approved.
          </EmptyState>
        )}
      </main>
    </div>
  );
}
