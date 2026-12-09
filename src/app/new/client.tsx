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
/** New trips let anyone with the link join, until an admin changes it. */
const DEFAULT_POLICY: JoinPolicy = "open";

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

async function createFromForm(
  user: { uid: string },
  form: FormValues,
  budget: number | null,
  originPlace: Place | null,
  destPlace: Place | null,
): Promise<string> {
  return withTimeout(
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
}

function TripNameField({
  emoji,
  name,
  error,
  onEmoji,
  onName,
}: {
  emoji: string;
  name: string;
  error: string | undefined;
  onEmoji: (emoji: string) => void;
  onName: (name: string) => void;
}) {
  return (
    <Field label="Trip name" htmlFor="tname" error={error}>
      <div className="flex gap-2">
        <NativeSelect
          aria-label="Trip icon"
          className="w-16 text-lg"
          value={emoji}
          onChange={(event) => onEmoji(event.target.value)}
        >
          {EMOJIS.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </NativeSelect>
        <Input
          id="tname"
          value={name}
          onChange={(event) => onName(event.target.value)}
          placeholder="e.g. Rajasthan Trip"
          maxLength={60}
        />
      </div>
    </Field>
  );
}

function PolicyCard({
  value,
  onChange,
}: {
  value: JoinPolicy;
  onChange: (policy: JoinPolicy) => void;
}) {
  return (
    <Card className="gap-3 px-(--card-spacing)">
      <p className="font-heading font-bold">Who can join?</p>
      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Join policy">
        {POLICIES.map((option) => (
          <button
            type="button"
            role="radio"
            aria-checked={value === option.value}
            key={option.value}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-[10px] border-2 p-3 text-left transition-colors",
              value === option.value
                ? "border-ink bg-secondary shadow-btn"
                : "border-border hover:border-ink",
            )}
          >
            <option.icon className="mb-1.5 size-5 text-primary-text" />
            <p className="text-sm font-semibold">{option.title}</p>
            <p className="text-xs text-muted-foreground">{option.text}</p>
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        You can change this any time in trip settings.
      </p>
    </Card>
  );
}

type FormValues = {
  you: string;
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  currency: string;
  budget: string;
  emoji: string;
  policy: JoinPolicy;
};

function validateForm(form: FormValues): { errors: Record<string, string>; budget: number | null } {
  const errors: Record<string, string> = {};
  if (!form.you.trim()) errors.you = "Tell your friends who you are";
  if (!form.name.trim()) errors.name = "Give the trip a name";
  if (!form.origin.trim()) errors.origin = "Where does the trip start?";
  if (!form.destination.trim()) errors.destination = "Where does it end?";
  if (form.endDate < form.startDate) errors.endDate = "End date is before the start date";
  const budget = form.budget ? toMinor(form.budget, form.currency) : null;
  if (form.budget && (!Number.isFinite(budget) || (budget ?? 0) <= 0)) {
    errors.budget = "Enter a positive amount";
  }
  return { errors, budget };
}

function SiteHeader() {
  return (
    <header className="border-b-2 border-ink bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-2xl items-center justify-between px-4">
        <Logo size={30} />
        <ThemeToggle />
      </div>
    </header>
  );
}

function TripFormHeader() {
  return (
    <>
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
    </>
  );
}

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
    policy: DEFAULT_POLICY,
  });
  const [originPlace, setOriginPlace] = useState<Place | null>(null);
  const [destPlace, setDestPlace] = useState<Place | null>(null);
  const [saving, setSaving] = useState(false);
  useResetOnLeave(() => setSaving(false));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((previous) => ({ ...previous, [key]: value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const { errors: errs, budget } = validateForm(form);
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    try {
      setName(form.you.trim());
      const user = await ensureSignedIn();
      const id = await createFromForm(user, form, budget, originPlace, destPlace);
      rememberTrip({ id, name: form.name.trim(), emoji: form.emoji, at: Date.now() });
      router.push(`/trip/${id}?created=1`);
    } catch (failure) {
      toast.error("Couldn't create the trip", {
        description: failure instanceof Error ? failure.message : String(failure),
      });
      setSaving(false);
    }
  }

  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main id="main" tabIndex={-1} className="mx-auto max-w-2xl px-4 py-6">
        <TripFormHeader />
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
            <TripNameField
              emoji={form.emoji}
              name={form.name}
              error={errors.name}
              onEmoji={(emoji) => set("emoji", emoji)}
              onName={(name) => set("name", name)}
            />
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

          <PolicyCard value={form.policy} onChange={(policy) => set("policy", policy)} />

          <Button type="submit" size="lg" className="w-full" disabled={saving}>
            {saving && <Spinner />} Create trip & get invite link
          </Button>
        </form>
      </main>
    </div>
  );
}
