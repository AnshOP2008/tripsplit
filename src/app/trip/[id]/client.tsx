"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ShieldAlert, SearchX, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/bits";
import { TripProvider } from "@/components/trip/context";
import { TripShell, type TabKey } from "@/components/trip/shell";
import { useTrip } from "@/lib/db/useTrip";
import { rememberTrip, useSession } from "@/lib/session";

export default function TripClient() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { ready, user, name, ensureSignedIn } = useSession();
  const [adminHint, setAdminHint] = useState(false);
  const data = useTrip(id, user?.uid ?? null, adminHint);
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);

  useEffect(() => {
    if (ready && !user) ensureSignedIn().catch(() => {});
  }, [ready, user, ensureSignedIn]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync derived flag used to open the admin-only subscription
    setAdminHint(!!(user && data.trip?.adminUids.includes(user.uid)));
    if (data.trip) rememberTrip({ id: data.trip.id, name: data.trip.name + (data.trip.isDemo ? " (demo)" : ""), emoji: data.trip.coverEmoji, at: Date.now() });
  }, [data.trip, user]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  if (!ready || !user || data.status === "loading") return <TripSkeleton />;
  if (data.status === "denied")
    return (
      <Centered>
        <EmptyState icon={ShieldAlert} title="You're not part of this trip yet" action={<Button onClick={() => router.push("/")}>Go home</Button>}>
          Ask a member for the invite link or join code. Trips are only visible to their members.
        </EmptyState>
      </Centered>
    );
  if (data.status === "missing" || data.status === "error" || !data.trip)
    return (
      <Centered>
        <EmptyState
          icon={data.status === "error" ? WifiOff : SearchX}
          title={data.status === "error" ? "Couldn't load this trip" : "Trip not found"}
          action={<Button onClick={() => router.push("/")}>Go home</Button>}
        >
          {data.status === "error" ? "Check your connection and try again." : "It may have been deleted."}
        </EmptyState>
      </Centered>
    );

  const tab = (search.get("tab") as TabKey) || "overview";
  return (
    <TripProvider data={data} trip={data.trip} uid={user.uid} name={name}>
      <TripShell
        tab={tab}
        online={online}
        justCreated={search.get("created") === "1"}
        query={search.get("q") ?? undefined}
        ask={search.get("ask") ?? undefined}
        run={search.get("run") === "1"}
      />
    </TripProvider>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex min-h-dvh max-w-md items-center px-4">{children}</div>;
}

function TripSkeleton() {
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4" aria-busy="true" aria-label="Loading trip">
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-5 w-1/3" />
      <div className="grid gap-4 sm:grid-cols-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}
