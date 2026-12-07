"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Calculator, Clock, MapPinned, Route, ScanLine, ShieldCheck, Sparkles, UserPlus, Users, Wallet, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Avatar, Logo, ThemeToggle, Spinner } from "@/components/bits";
import { MODE_META } from "@/lib/labels";
import type { TravelMode } from "@/lib/domain";
import { NameDialog } from "@/components/name-dialog";
import { recentTrips, rememberTrip, useSession, type RecentTrip } from "@/lib/session";
import { createDemoTrip } from "@/lib/db/demo";
import { useResetOnLeave, withTimeout } from "@/lib/use-reset-on-leave";

const FEATURES = [
  { icon: Route, color: "var(--mode-train)", title: "Multi-stop routes", text: "Any number of stops, drag to reorder, insert in the middle. Car, bus, train, flight, bike or walking for every leg, on a live map." },
  { icon: Users, color: "var(--cat-shopping)", title: "Join any time", text: "Share a link, QR or 6-letter code. No sign-up, just a name. Admins can lock the trip or approve each request." },
  { icon: Clock, color: "var(--warning)", title: "Fair to late joiners", text: "Joined on Day 4? You're never charged for Days 1–3 by default. Leave early and later costs skip you too." },
  { icon: Calculator, color: "var(--cat-stay)", title: "Exact maths", text: "Integer paise and largest-remainder rounding: splits always add up to the total. Equal, exact, shares or %." },
  { icon: Zap, color: "var(--primary-text)", title: "Fewest payments", text: "The provably minimum number of transfers. Circular debts disappear. Pay instantly with UPI." },
  { icon: ScanLine, color: "var(--accent)", title: "AI helpers", text: "Scan a receipt, or type “Riya paid 2400 for dinner, split all”. AI suggests, you confirm. Money is never calculated by AI." },
];

/** Decorative hero: a route card, an overlapping settle-up card and a late-joiner note (design 10.1.1). */
function HeroArt() {
  const stops: [string, TravelMode | null][] = [
    ["Delhi", "train"],
    ["Jaipur", "car"],
    ["Ajmer", "car"],
    ["Pushkar", "bus"],
    ["Udaipur", null],
  ];
  return (
    <div className="relative mx-auto w-full max-w-md pb-16 md:pb-20" role="img" aria-label="Example: a 5-stop Rajasthan route, settled in 3 payments">
      <div className="rounded-[10px] border-2 border-ink bg-card p-4 shadow-card">
        <div className="mb-3 flex items-center justify-between">
          <p className="font-heading font-bold">Rajasthan Trip</p>
          <span className="rounded-full border-[1.5px] border-ink bg-secondary px-2 py-0.5 text-[11px] font-semibold text-secondary-foreground">5 stops · 709 km</span>
        </div>
        <ol className="space-y-0">
          {stops.map(([n, mode], i) => {
            const M = mode ? MODE_META[mode] : null;
            const end = i === 0 || i === stops.length - 1;
            return (
              <li key={n}>
                <div className="flex items-center gap-3">
                  <span className={`grid size-7 shrink-0 place-items-center rounded-full border-2 text-xs font-bold ${end ? "border-ink bg-primary text-primary-foreground" : "border-primary-text bg-card"}`}>{i + 1}</span>
                  <span className="text-sm font-semibold">{n}</span>
                </div>
                {M && (
                  <div className="flex items-center gap-3">
                    <span className="flex w-7 justify-center">
                      <span className="h-6 border-l-[3px] border-dashed" style={{ borderColor: M.color }} />
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-[6px] border-[1.5px] px-1.5 text-[11px] font-semibold" style={{ color: M.color, borderColor: M.color }}>
                      <M.icon className="size-3" /> {M.label.split(" /")[0]}
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
      <div className="absolute right-0 bottom-0 w-[62%] -rotate-1 rounded-[10px] border-2 border-ink bg-card p-3 shadow-card md:-right-6">
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold">Settle up</p>
          <span className="rounded-full border-[1.5px] border-positive bg-positive/13 px-1.5 text-[10px] font-semibold text-positive">3 payments</span>
        </div>
        <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold">
          <Avatar name="Karan" color="#F59E0B" size={20} /> Karan <ArrowRight className="size-3" /> <Avatar name="Aman" color="#6366F1" size={20} /> Aman
        </div>
        <p className="mt-1 text-xl font-bold tabular">₹2,900</p>
        <span className="mt-2 flex h-8 items-center justify-center gap-1 rounded-[8px] border-2 border-ink bg-accent text-xs font-semibold text-accent-foreground shadow-[2px_2px_0_var(--ink)]">Pay via UPI</span>
      </div>
      <div className="absolute -top-5 right-0 w-[46%] rotate-2 rounded-[10px] border-2 border-ink bg-card p-2.5 text-[11px] shadow-btn md:-right-6">
        <p className="flex items-center gap-1.5 font-semibold">
          <Avatar name="Neha" color="#10B981" size={18} /> Neha joined Day 4
        </p>
        <p className="mt-0.5 text-muted-foreground">Not charged for Days 1–3.</p>
      </div>
    </div>
  );
}

export default function Home() {
  const router = useRouter();
  const { name, setName, ensureSignedIn } = useSession();
  const [code, setCode] = useState("");
  const [recent, setRecent] = useState<RecentTrip[]>([]);
  const [demoLoading, setDemoLoading] = useState(false);
  const [askName, setAskName] = useState<null | "new">(null);
  useResetOnLeave(() => setDemoLoading(false));

  // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only available after mount
  useEffect(() => setRecent(recentTrips()), []);

  async function startDemo() {
    setDemoLoading(true);
    try {
      const user = await ensureSignedIn();
      const id = await withTimeout(createDemoTrip({ uid: user.uid, name: "Aman" }), 25_000, "The server is taking too long to answer. Check your connection and try again.");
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

      <main className="flex-1">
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
              Build a multi-stop route together, log costs in a few taps, and settle up with the fewest payments, even when people join late or leave early.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button size="lg" onClick={startDemo} disabled={demoLoading}>
                {demoLoading ? <Spinner /> : <MapPinned />} Try the demo trip
              </Button>
              <Button size="lg" variant="outline" onClick={create}>
                Create a trip <ArrowRight />
              </Button>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2">
                {[["Aman", "#6366F1"], ["Riya", "#EC4899"], ["Karan", "#F59E0B"], ["Neha", "#10B981"]].map(([n, c]) => (
                  <Avatar key={n} name={n} color={c} size={30} ring />
                ))}
              </div>
              <p className="text-xs text-muted-foreground">No sign-up · join with a link or code. The demo is your own copy of the sample Rajasthan trip.</p>
            </div>
          </div>

          <HeroArt />
        </section>

        <section id="open" className="mx-auto grid max-w-6xl scroll-mt-20 gap-4 px-4 pb-10 md:grid-cols-2">
          <Card className="gap-3">
            <div className="flex items-center gap-2 px-(--card-spacing) font-heading font-bold">
              <UserPlus className="size-4 text-primary-text" /> Got an invite code?
            </div>
            <form onSubmit={join} className="flex gap-2 px-(--card-spacing)">
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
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
          <Card className="gap-2">
            <div className="flex items-center justify-between px-(--card-spacing)">
              <span className="flex items-center gap-2 font-heading font-bold">
                <Wallet className="size-4 text-primary-text" /> Your trips
              </span>
              <span className="text-xs text-muted-foreground">on this device</span>
            </div>
            {recent.length === 0 ? (
              <p className="px-(--card-spacing) text-sm text-muted-foreground">Trips you create or join will show up here.</p>
            ) : (
              <ul className="divide-y px-(--card-spacing)">
                {recent.slice(0, 5).map((t) => (
                  <li key={t.id}>
                    <Link href={`/trip/${t.id}`} className="flex min-h-11 items-center gap-3 rounded-[8px] px-1 py-2 hover:bg-muted">
                      <span className="text-xl" aria-hidden>
                        {t.emoji ?? "🧳"}
                      </span>
                      <span className="flex-1 truncate text-sm font-semibold">{t.name}</span>
                      <ArrowRight className="size-4 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {recent.length > 0 && (
              <Link href="/insights" className="mx-(--card-spacing) flex items-center gap-2 rounded-[8px] border-2 border-ink bg-primary/15 px-3 py-2 text-sm font-semibold hover:bg-primary/25">
                <Sparkles className="size-4 text-primary-text" /> Your spending insights
                <ArrowRight className="ml-auto size-4" />
              </Link>
            )}
          </Card>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16">
          <h2 className="page-title mb-4 text-2xl">What it handles</h2>
          <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <Card key={f.title} className="gap-2 px-(--card-spacing)">
                <f.icon className="size-5" style={{ color: f.color }} />
                <h3 className="font-heading text-[15px] font-bold md:text-base">{f.title}</h3>
                <p className="text-xs text-muted-foreground md:text-sm">{f.text}</p>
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
