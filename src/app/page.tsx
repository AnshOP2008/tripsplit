"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowRight, MapPinned, ShieldCheck, Sparkles, UserPlus, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Avatar, Logo, ThemeToggle, Spinner } from "@/components/bits";
import { NameDialog } from "@/components/name-dialog";
import {
  distinctTrips,
  rememberTrip,
  useRecentTrips,
  useSession,
  type RecentTrip,
} from "@/lib/session";
import { createDemoTrip } from "@/lib/db/demo";
import { createExampleTrip } from "@/lib/db/examples";
import { useResetOnLeave, withTimeout } from "@/lib/use-reset-on-leave";
import { DEMO_KEY, ExampleCard, FeatureGrid, HERO_FRIENDS, HeroArt, SHOWCASE } from "./home-parts";

/** The name the visitor plays in the example trips. */
const VISITOR_NAME = "Aman";
const JOIN_CODE_LENGTH = 6;
/** Give up on creating an example trip after this long (slow or offline connection). */
const CREATE_TIMEOUT_MS = 25_000;
/** How many of this device's trips the "Your trips" card lists. */
const RECENT_TRIPS_SHOWN = 6;

/** This device's newest copy of an example (older demo copies from before had no `example` key: matched by name). */
function copyOf(recent: RecentTrip[], key: string) {
  const name = `${SHOWCASE.find((x) => x.key === key)?.name} (demo)`;
  return recent.find((t) => t.example === key || (!t.example && t.name === name));
}

/** The landing page: hero, example trips, join by code, this device's trips and the feature list. */
function Hero({
  demoLoading,
  onDemo,
  onCreate,
}: {
  demoLoading: string | false;
  onDemo: () => void;
  onCreate: () => void;
}) {
  return (
    <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-10 md:grid-cols-[1.05fr_1fr] md:py-16">
      <div className="flex flex-col gap-5">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-card px-3 py-1 text-xs font-semibold">
          <Sparkles className="size-3.5 text-primary-text" /> Group trips, minus the maths
        </span>
        <h1 className="display-title text-[40px] md:text-[62px]">
          Plan the route.
          <br />
          Split the bill.
          <br />
          <span className="text-friend">Stay friends.</span>
        </h1>
        <p className="max-w-prose text-base text-muted-foreground md:text-lg">
          Build a multi-stop route together, log costs in a few taps, and settle up with the fewest
          payments, even when people join late or leave early.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button size="lg" onClick={onDemo} disabled={!!demoLoading}>
            {demoLoading === DEMO_KEY ? <Spinner /> : <MapPinned />} Try the demo trip
          </Button>
          <Button size="lg" variant="outline" onClick={onCreate}>
            Create a trip <ArrowRight />
          </Button>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex -space-x-2">
            {HERO_FRIENDS.map(([friend, color]) => (
              <Avatar key={friend} name={friend} color={color} size={30} ring />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            No sign-up · join with a link or code. The demo is your own copy of the sample Rajasthan
            trip.
          </p>
        </div>
      </div>

      <HeroArt />
    </section>
  );
}

function JoinCodeCard() {
  const router = useRouter();
  const [code, setCode] = useState("");
  function join(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = code
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    if (cleaned.length !== JOIN_CODE_LENGTH) {
      toast.error("Join codes are 6 characters, like K7MQ2X");
      return;
    }
    router.push(`/join/${cleaned}`);
  }

  return (
    <Card className="gap-3">
      <div className="flex items-center gap-2 px-(--card-spacing) font-heading font-bold">
        <UserPlus className="size-4 text-primary-text" /> Got an invite code?
      </div>
      <form onSubmit={join} className="flex gap-2 px-(--card-spacing)">
        <Input
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          placeholder="e.g. K7MQ2X"
          maxLength={8}
          aria-label="Join code"
          className="font-mono tracking-widest uppercase"
        />
        <Button type="submit" className="h-[42px]">
          Join
        </Button>
      </form>
    </Card>
  );
}

export default function Home() {
  const router = useRouter();
  const { name, setName, ensureSignedIn } = useSession();
  const recent = useRecentTrips();
  const [demoLoading, setDemoLoading] = useState<string | false>(false);
  const [askName, setAskName] = useState<null | "new">(null);
  useResetOnLeave(() => setDemoLoading(false));

  // Opens your copy of an example trip, making one the first time (or when you ask to start over).
  async function startDemo(key = DEMO_KEY, fresh = false) {
    const example = SHOWCASE.find((candidate) => candidate.key === key);
    if (!example) return;
    const mine = !fresh && copyOf(recent, key);
    if (mine) {
      router.push(`/trip/${mine.id}`);
      return;
    }
    setDemoLoading(key);
    try {
      const user = await ensureSignedIn();
      const actor = { uid: user.uid, name: VISITOR_NAME };
      const make = key === DEMO_KEY ? createDemoTrip(actor) : createExampleTrip(actor, key);
      const id = await withTimeout(
        make,
        CREATE_TIMEOUT_MS,
        "The server is taking too long to answer. Check your connection and try again.",
      );
      rememberTrip({
        id,
        name: `${example.name} (demo)`,
        emoji: example.emoji,
        at: Date.now(),
        example: key,
      });
      if (!name) setName(VISITOR_NAME);
      router.push(`/trip/${id}`);
    } catch (failure) {
      toast.error("Couldn't create the example trip", {
        description: failure instanceof Error ? failure.message : String(failure),
      });
      setDemoLoading(false);
    }
  }

  const create = () => (name ? router.push("/new") : setAskName("new"));

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b-2 border-ink bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4">
          <Logo size={32} />
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button variant="outline" nativeButton={false} render={<a href="#open" />}>
              Open a trip
            </Button>
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="flex-1">
        <Hero demoLoading={demoLoading} onDemo={() => startDemo()} onCreate={create} />

        <section className="mx-auto max-w-6xl px-4 pb-10" aria-labelledby="examples-h">
          <h2 id="examples-h" className="page-title mb-1 text-2xl">
            Example trips
          </h2>
          <p className="mb-4 text-sm text-muted-foreground">
            Each opens your own private copy with a route, expenses, a busy group chat and a payment
            waiting for you. Change anything; nobody else sees it.
          </p>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SHOWCASE.map((example) => (
              <ExampleCard
                key={example.key}
                x={example}
                hasCopy={!!copyOf(recent, example.key)}
                loading={demoLoading === example.key}
                busy={!!demoLoading}
                onStart={(fresh) => startDemo(example.key, fresh)}
              />
            ))}
          </ul>
        </section>

        <section
          id="open"
          className="mx-auto grid max-w-6xl scroll-mt-20 gap-4 px-4 pb-10 md:grid-cols-2"
        >
          <JoinCodeCard />
          <RecentTripsCard recent={recent} />
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16">
          <h2 className="page-title mb-4 text-2xl">What it handles</h2>
          <FeatureGrid />
          <p className="mt-8 flex items-center justify-center gap-2 text-center text-xs text-muted-foreground">
            <ShieldCheck className="size-4" /> No ads, no daily limits, no account needed. Your trip
            is only visible to its members.
          </p>
        </section>
      </main>

      <NameDialog
        open={askName !== null}
        onClose={() => setAskName(null)}
        onDone={() => {
          setAskName(null);
          router.push("/new");
        }}
      />
    </div>
  );
}

/** "Your trips": the trips this device created or joined, and a link to spending insights. */
function RecentTripsCard({ recent }: { recent: RecentTrip[] }) {
  return (
    <Card className="gap-2">
      <div className="flex items-center justify-between px-(--card-spacing)">
        <span className="flex items-center gap-2 font-heading font-bold">
          <Wallet className="size-4 text-primary-text" /> Your trips
        </span>
        <span className="text-xs text-muted-foreground">on this device</span>
      </div>
      {recent.length === 0 ? (
        <p className="px-(--card-spacing) text-sm text-muted-foreground">
          Trips you create or join will show up here.
        </p>
      ) : (
        <ul className="divide-y px-(--card-spacing)">
          {distinctTrips(recent)
            .slice(0, RECENT_TRIPS_SHOWN)
            .map((trip) => (
              <li key={trip.id}>
                <Link
                  href={`/trip/${trip.id}`}
                  className="flex min-h-11 items-center gap-3 rounded-[8px] px-1 py-2 hover:bg-muted"
                >
                  <span className="text-xl" aria-hidden>
                    {trip.emoji ?? "🧳"}
                  </span>
                  <span className="flex-1 truncate text-sm font-semibold">{trip.name}</span>
                  <ArrowRight className="size-4 text-muted-foreground" />
                </Link>
              </li>
            ))}
        </ul>
      )}
      {recent.length > 0 && (
        <Link
          href="/insights"
          className="mx-(--card-spacing) flex items-center gap-2 rounded-[8px] border-2 border-ink bg-primary/15 px-3 py-2 text-sm font-semibold hover:bg-primary/25"
        >
          <Sparkles className="size-4 text-primary-text" /> Your spending insights
          <ArrowRight className="ml-auto size-4" />
        </Link>
      )}
    </Card>
  );
}
