"use client";

import { useResetOnLeave, withTimeout } from "@/lib/use-reset-on-leave";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Lock, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field, Logo, NativeSelect, Spinner, ThemeToggle } from "@/components/bits";
import { PlaceInput } from "@/components/place-input";
import { createTrip } from "@/lib/db/ops";
import { CURRENCIES } from "@/lib/fx";
import { rememberTrip, useSession } from "@/lib/session";
import type { JoinPolicy } from "@/lib/domain";
import type { Place } from "@/lib/geo";
import { toMinor } from "@/lib/money";
import { cn } from "@/lib/utils";

const EMOJIS = ["🧳", "🏔️", "🏖️", "🐪", "🏰", "🌆", "🚂", "🏕️", "🛕", "🌴"];
const POLICIES: { value: JoinPolicy; icon: typeof Users; title: string; text: string }[] = [
  { value: "open", icon: Users, title: "Anyone with the link", text: "People join instantly." },
  {
    value: "approval",
    icon: ShieldCheck,
    title: "Approve each person",
    text: "You approve every join request.",
  },
  { value: "locked", icon: Lock, title: "Locked", text: "Nobody new can join for now." },
];

export default function NewTripClient() {
  const router = useRouter();
  const { name, setName, ensureSignedIn } = useSession();
  const today = new Date().toLocaleDateString("en-CA");
  const [form, setForm] = useState({
    you: name,
    name: "",
    origin: "",
    destination: "",
    startDate: today,
    endDate: today,
    currency: "INR",
    budget: "",
    emoji: "🧳",
    policy: "open" as JoinPolicy,
  });
  const [originPlace, setOriginPlace] = useState<Place | null>(null);
  const [destPlace, setDestPlace] = useState<Place | null>(null);
  const [saving, setSaving] = useState(false);
  useResetOnLeave(() => setSaving(false));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.you.trim()) errs.you = "Tell your friends who you are";
    if (!form.name.trim()) errs.name = "Give the trip a name";
    if (!form.origin.trim()) errs.origin = "Where does the trip start?";
    if (!form.destination.trim()) errs.destination = "Where does it end?";
    if (form.endDate < form.startDate) errs.endDate = "End date is before the start date";
    const budget = form.budget ? toMinor(form.budget, form.currency) : null;
    if (form.budget && (!Number.isFinite(budget) || (budget ?? 0) <= 0)) {
      errs.budget = "Enter a positive amount";
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    try {
      setName(form.you.trim());
      const user = await ensureSignedIn();
      const id = await withTimeout(
        createTrip(
          { uid: user.uid, name: form.you.trim() },
          {
            name: form.name,
            origin: form.origin,
            destination: form.destination,
            startDate: form.startDate,
            endDate: form.endDate,
            baseCurrency: form.currency,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
            joinPolicy: form.policy,
            budget,
            coverEmoji: form.emoji,
            originPlace: originPlace && {
              lat: originPlace.lat,
              lng: originPlace.lng,
              label: originPlace.label,
            },
            destinationPlace: destPlace && {
              lat: destPlace.lat,
              lng: destPlace.lng,
              label: destPlace.label,
            },
          },
        ),
        25_000,
        "The server is taking too long to answer. Check your connection and try again.",
      );
      rememberTrip({ id, name: form.name.trim(), emoji: form.emoji, at: Date.now() });
      router.push(`/trip/${id}?created=1`);
    } catch (err) {
      toast.error("Couldn't create the trip", {
        description: err instanceof Error ? err.message : String(err),
      });
      setSaving(false);
    }
  }

  return (
    <div className="min-h-dvh">
      <header className="border-b-2 border-ink bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-2xl items-center justify-between px-4">
          <Logo size={30} />
          <ThemeToggle />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-2xl px-4 py-6">
        <Link
          href="/"
          className="mb-4 inline-flex h-10 items-center gap-1 rounded-[8px] text-sm font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Back
        </Link>
        <p className="eyebrow">Step 1 · Admin creates</p>
        <h1 className="page-title mt-1 mb-1 text-[26px]">Plan a new trip</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          You’ll be the trip admin. Add stops in between and invite friends next.
        </p>
        <form onSubmit={submit} className="space-y-5">
          <Card className="gap-4 px-(--card-spacing)">
            <Field label="Your name" htmlFor="you" error={errors.you}>
              <Input
                id="you"
                value={form.you}
                onChange={(e) => set("you", e.target.value)}
                placeholder="e.g. Aman"
                maxLength={40}
              />
            </Field>
            <Field label="Trip name" htmlFor="tname" error={errors.name}>
              <div className="flex gap-2">
                <NativeSelect
                  aria-label="Trip icon"
                  className="w-16 text-lg"
                  value={form.emoji}
                  onChange={(e) => set("emoji", e.target.value)}
                >
                  {EMOJIS.map((e) => (
                    <option key={e}>{e}</option>
                  ))}
                </NativeSelect>
                <Input
                  id="tname"
                  value={form.name}
                  onChange={(e) => set("name", e.target.value)}
                  placeholder="e.g. Rajasthan Trip"
                  maxLength={60}
                />
              </div>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Starting from" htmlFor="origin" error={errors.origin}>
                <PlaceInput
                  id="origin"
                  value={form.origin}
                  onChange={(v) => {
                    set("origin", v);
                    setOriginPlace(null);
                  }}
                  onPick={(p) => {
                    set("origin", p.name);
                    setOriginPlace(p);
                  }}
                  placeholder="Delhi"
                />
              </Field>
              <Field label="Final destination" htmlFor="dest" error={errors.destination}>
                <PlaceInput
                  id="dest"
                  value={form.destination}
                  onChange={(v) => {
                    set("destination", v);
                    setDestPlace(null);
                  }}
                  onPick={(p) => {
                    set("destination", p.name);
                    setDestPlace(p);
                  }}
                  placeholder="Udaipur"
                />
              </Field>
              <Field label="Start date" htmlFor="sd">
                <Input
                  id="sd"
                  type="date"
                  value={form.startDate}
                  onChange={(e) => set("startDate", e.target.value)}
                />
              </Field>
              <Field label="End date" htmlFor="ed" error={errors.endDate}>
                <Input
                  id="ed"
                  type="date"
                  value={form.endDate}
                  min={form.startDate}
                  onChange={(e) => set("endDate", e.target.value)}
                />
              </Field>
              <Field
                label="Base currency"
                htmlFor="cur"
                hint="All totals and the settlement use this currency."
              >
                <NativeSelect
                  id="cur"
                  value={form.currency}
                  onChange={(e) => set("currency", e.target.value)}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Group budget (optional)" htmlFor="budget" error={errors.budget}>
                <Input
                  id="budget"
                  inputMode="decimal"
                  value={form.budget}
                  onChange={(e) => set("budget", e.target.value)}
                  placeholder="e.g. 30000"
                />
              </Field>
            </div>
          </Card>

          <Card className="gap-3 px-(--card-spacing)">
            <p className="font-heading font-bold">Who can join?</p>
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Join policy">
              {POLICIES.map((p) => (
                <button
                  type="button"
                  role="radio"
                  aria-checked={form.policy === p.value}
                  key={p.value}
                  onClick={() => set("policy", p.value)}
                  className={cn(
                    "rounded-[10px] border-2 p-3 text-left transition-colors",
                    form.policy === p.value
                      ? "border-ink bg-secondary shadow-btn"
                      : "border-border hover:border-ink",
                  )}
                >
                  <p.icon className="mb-1.5 size-5 text-primary-text" />
                  <p className="text-sm font-semibold">{p.title}</p>
                  <p className="text-xs text-muted-foreground">{p.text}</p>
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              You can change this any time in trip settings.
            </p>
          </Card>

          <Button type="submit" size="lg" className="w-full" disabled={saving}>
            {saving && <Spinner />} Create trip & get invite link
          </Button>
        </form>
      </main>
    </div>
  );
}
