"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Calculator, Clock, MapPinned, Route, ScanLine, ShieldCheck, Sparkles, UserPlus, Users, Wallet, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Logo, ThemeToggle, Spinner } from "@/components/bits";
import { NameDialog } from "@/components/name-dialog";
import { recentTrips, rememberTrip, useSession, type RecentTrip } from "@/lib/session";
import { createDemoTrip } from "@/lib/db/demo";

const FEATURES = [
  { icon: Route, title: "Multi-stop routes", text: "Any number of stops, drag to reorder, insert in the middle. Pick car, bus, train, flight, bike or walking for every leg, see it on a live map." },
  { icon: Users, title: "Join any time", text: "Share a link or 6-letter code. No sign-up, just a name. Admins can lock the trip or approve each request." },
  { icon: Clock, title: "Fair to late joiners", text: "Joined on Day 4? You're never charged for Day 1–3 by default. Leave early and later costs skip you too." },
  { icon: Calculator, title: "Exact, deterministic maths", text: "Integer paise and largest-remainder rounding: splits always add up to the total. Equal, exact, shares or %." },
  { icon: Zap, title: "Fewest payments", text: "Settlement plan with the provably minimum number of transfers. Circular debts disappear. Pay instantly with UPI." },
  { icon: ScanLine, title: "AI helpers", text: "Scan a receipt, or type “Riya paid 2400 for dinner, split all”. AI suggests, you confirm. Money is never calculated by AI." },
];

export default function Home() {
  const router = useRouter();
  const { name, setName, ensureSignedIn } = useSession();
  const [code, setCode] = useState("");
  const [recent, setRecent] = useState<RecentTrip[]>([]);
  const [demoLoading, setDemoLoading] = useState(false);
  const [askName, setAskName] = useState<null | "new">(null);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only available after mount
  useEffect(() => setRecent(recentTrips()), []);

  async function startDemo() {
    setDemoLoading(true);
    try {
      const user = await ensureSignedIn();
      const id = await createDemoTrip({ uid: user.uid, name: "Aman" });
      rememberTrip({ id, name: "Rajasthan Trip (demo)", emoji: "🐪", at: Date.now() });
      if (!name) setName("Aman");
      router.push(`/trip/${id}`);
    } catch (e) {
      toast.error("Couldn't create the demo trip", { description: e instanceof Error ? e.message : String(e) });
      setDemoLoading(false);
    }
  }

  function join(e: React.FormEvent) {
    e.preventDefault();
    const c = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (c.length !== 6) {
      toast.error("Join codes are 6 characters, like K7MQ2X");
      return;
    }
    router.push(`/join/${c}`);
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <Logo />
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <Button size="sm" onClick={() => (name ? router.push("/new") : setAskName("new"))}>
              New trip
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_0%,color-mix(in_oklch,var(--primary)_18%,transparent),transparent)]" />
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 md:grid-cols-2 md:py-20">
            <div className="flex flex-col justify-center gap-6">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full border bg-background/60 px-3 py-1 text-xs text-muted-foreground">
                <Sparkles className="size-3.5 text-primary" /> Plan together · Track as you go · Settle fairly
              </span>
              <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-5xl">
                Group trips are fun to plan. <span className="text-primary">Now they’re painless to settle.</span>
              </h1>
              <p className="max-w-prose text-lg text-muted-foreground">
                Build a multi-stop route with your friends, log costs in three taps, and get a fair settlement with the fewest payments, even when people join late or leave early.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button size="lg" className="h-11 px-5" onClick={startDemo} disabled={demoLoading}>
                  {demoLoading ? <Spinner /> : <MapPinned />} Try the demo trip
                </Button>
                <Button size="lg" variant="outline" className="h-11 px-5" onClick={() => (name ? router.push("/new") : setAskName("new"))}>
                  Plan a new trip <ArrowRight />
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">The demo is the sample Rajasthan trip: 4 friends, 5 stops, Neha joins on Day 4. It’s your own copy, so edit freely.</p>
            </div>

            <div className="flex flex-col gap-4">
              <Card className="gap-4 p-5">
                <div className="flex items-center gap-2 font-medium">
                  <UserPlus className="size-4 text-primary" /> Got an invite code?
                </div>
                <form onSubmit={join} className="flex gap-2">
                  <Input
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="e.g. K7MQ2X"
                    maxLength={8}
                    aria-label="Join code"
                    className="h-10 font-mono tracking-widest uppercase"
                  />
                  <Button type="submit" className="h-10">
                    Join
                  </Button>
                </form>
              </Card>
              <Card className="gap-3 p-5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 font-medium">
                    <Wallet className="size-4 text-primary" /> Your trips
                  </span>
                  <span className="text-xs text-muted-foreground">on this device</span>
                </div>
                {recent.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Trips you create or join will show up here.</p>
                ) : (
                  <ul className="-mx-2 divide-y">
                    {recent.map((t) => (
                      <li key={t.id}>
                        <Link href={`/trip/${t.id}`} className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-muted">
                          <span className="text-xl" aria-hidden>
                            {t.emoji ?? "🧳"}
                          </span>
                          <span className="flex-1 truncate text-sm font-medium">{t.name}</span>
                          <ArrowRight className="size-4 text-muted-foreground" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <Card key={f.title} className="gap-2 p-5">
                <f.icon className="size-5 text-primary" />
                <h2 className="font-medium">{f.title}</h2>
                <p className="text-sm text-muted-foreground">{f.text}</p>
              </Card>
            ))}
          </div>
          <p className="mt-8 flex items-center justify-center gap-2 text-center text-xs text-muted-foreground">
            <ShieldCheck className="size-4" /> No ads, no daily limits, no account needed. Your trip is only visible to its members.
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
