"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo, ThemeToggle } from "@/components/bits";
import { useRecentTrips, useSession } from "@/lib/session";
import { TravelInsights } from "@/components/travel-insights";

/** The same insights as a trip's "My travels" section, for when no trip is open (from the home page). */
export default function InsightsClient() {
  const { ready, user, ensureSignedIn } = useSession();
  const router = useRouter();
  const lastTrip = useRecentTrips()[0]?.id ?? null;

  useEffect(() => {
    if (ready && !user) ensureSignedIn().catch(() => {});
  }, [ready, user, ensureSignedIn]);

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 md:py-8">
      <header className="flex items-center justify-between gap-2">
        <Logo size={28} />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Button variant="outline" nativeButton={false} render={<Link href="/" />}>
            <ArrowLeft /> All trips
          </Button>
        </div>
      </header>
      <div>
        <h1 className="page-title text-3xl md:text-4xl">Your travel insights</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          From the trips saved on this device. Every number is calculated exactly by the app; AI
          only adds suggestions when you ask.
        </p>
      </div>
      <TravelInsights
        uid={user?.uid}
        {...(lastTrip && {
          onAsk: (prompt: string) =>
            router.push(`/trip/${lastTrip}?tab=ai&ask=${encodeURIComponent(prompt)}`),
        })}
      />
    </div>
  );
}
