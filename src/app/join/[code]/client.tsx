"use client";

import { useResetOnLeave } from "@/lib/use-reset-on-leave";

import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Clock, Hourglass, Lock, SearchX, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
function InvalidInvite({ code, onHome }: { code: string; onHome: () => void }) {
  return (
    <EmptyState
      icon={SearchX}
      title="This invite link doesn't work"
      action={<Button onClick={onHome}>Go home</Button>}
    >
      The code <span className="font-mono">{code}</span> doesn’t match any trip. The admin may have
      reset the link. Ask them for a fresh one.
    </EmptyState>
  );
}

function InviteCard({
  tripName,
  code,
  you,
  busy,
  onName,
  onJoin,
}: {
  tripName: string;
  code: string;
  you: string;
  busy: boolean;
  onName: (name: string) => void;
  onJoin: () => void;
}) {
  return (
    <Card className="gap-5 px-6 py-6">
      <div className="space-y-1 text-center">
        <span className="mx-auto mb-3 grid size-14 place-items-center rounded-[12px] border-2 border-ink bg-primary text-primary-foreground shadow-btn">
          <UserPlus />
        </span>
        <p className="eyebrow">You’re invited to</p>
        <h1 className="page-title text-[26px]">{tripName}</h1>
        <p className="font-mono text-xs tracking-[0.2em] text-muted-foreground">CODE {code}</p>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onJoin();
        }}
        className="space-y-3"
      >
        <Input
          value={you}
          onChange={(event) => onName(event.target.value)}
          placeholder="Your name"
          maxLength={40}
          aria-label="Your name"
          autoFocus
        />
        <Button type="submit" size="lg" className="w-full" disabled={!you.trim() || busy}>
          {busy ? <Spinner /> : null} Join trip <ArrowRight />
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          <b className="text-foreground">No account needed.</b> Your join time is recorded, so you
          won’t be charged for expenses from before you joined.
        </p>
      </form>
    </Card>
  );
}

function PendingCard({ tripName, onCancel }: { tripName: string; onCancel: () => void }) {
  return (
    <Card className="items-center gap-4 px-6 py-8 text-center" role="status">
      <span className="ts-halo grid size-20 place-items-center rounded-full border-2 border-ink bg-primary text-primary-foreground">
        <Hourglass className="size-8 motion-safe:animate-[spin_3s_ease-in-out_infinite]" />
      </span>
      <Badge variant="warning">
        <Clock /> Pending approval
      </Badge>
      <h1 className="font-heading text-xl font-bold">Waiting for the admin to approve you</h1>
      <p className="max-w-xs text-sm text-muted-foreground">
        Your request to join <b className="text-foreground">{tripName}</b> was sent. Keep this page
        open: you’ll be taken to the trip as soon as you’re approved.
      </p>
      <Button variant="outline" onClick={onCancel}>
        Cancel request
      </Button>
    </Card>
  );
}

export default function JoinClient() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const { name, setName, ensureSignedIn, ready } = useSession();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [you, setYou] = useState(name);
  const [busy, setBusy] = useState(false);
  useResetOnLeave(() => setBusy(false));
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
          const tripDoc = await getDoc(doc(firestore(), "trips", found.tripId));
          if (tripDoc.exists()) {
            rememberTrip({ id: found.tripId, name: found.tripName, at: Date.now() });
            return router.replace(`/trip/${found.tripId}`);
          }
        } catch {
          /* not a member yet */
        }
        const request = await getDoc(
          doc(firestore(), "trips", found.tripId, "joinRequests", user.uid),
        ).catch(() => null);
        if (request?.exists()) setState({ kind: "pending", ...found });
        else setState({ kind: "ready", ...found });
      } catch (failure) {
        setState({
          kind: "error",
          message: failure instanceof Error ? failure.message : String(failure),
        });
      }
    })();
  }, [code, ready, ensureSignedIn, router]);

  // While waiting for approval, watch the trip: the moment the admin approves, we can read it.
  useEffect(() => {
    if (state.kind !== "pending") return;
    const unsubscribe = onSnapshot(
      doc(firestore(), "trips", state.tripId),
      (snapshot) => {
        if (snapshot.exists()) {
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
        const tripDoc = await getDoc(doc(firestore(), "trips", state.tripId));
        if (tripDoc.exists()) {
          rememberTrip({ id: state.tripId, name: state.tripName, at: Date.now() });
          router.replace(`/trip/${state.tripId}`);
        }
      } catch {
        /* waiting */
      }
    }, 5000);
    return () => {
      unsubscribe();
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
      <header className="border-b-2 border-ink bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-md items-center justify-between px-4">
          <Logo size={30} />
          <ThemeToggle />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-md px-4 py-10">
        {state.kind === "loading" && (
          <div className="flex items-center justify-center gap-2 py-20 text-muted-foreground">
            <Spinner /> Checking invite…
          </div>
        )}
        {state.kind === "invalid" && <InvalidInvite code={code} onHome={() => router.push("/")} />}
        {state.kind === "error" && (
          <EmptyState icon={SearchX} title="Something went wrong">
            {state.message}
          </EmptyState>
        )}
        {state.kind === "ready" && !locked && (
          <InviteCard
            tripName={state.tripName}
            code={code}
            you={you}
            busy={busy}
            onName={setYou}
            onJoin={join}
          />
        )}
        {locked && (
          <EmptyState
            icon={Lock}
            title="This trip isn't taking new members"
            action={
              <Button variant="outline" onClick={() => router.push("/")}>
                Go home
              </Button>
            }
          >
            The admin has locked joining. Ask them to open it or approve you.
          </EmptyState>
        )}
        {state.kind === "pending" && (
          <PendingCard
            tripName={state.tripName}
            onCancel={async () => {
              const user = await ensureSignedIn();
              await cancelJoinRequest(state.tripId, user.uid);
              setState({ kind: "ready", tripId: state.tripId, tripName: state.tripName });
            }}
          />
        )}
      </main>
    </div>
  );
}
