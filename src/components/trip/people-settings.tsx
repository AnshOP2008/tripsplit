"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "sonner";
import { Lock, RefreshCw, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { normalisePhone, UPI_RE } from "@/lib/payments";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Field, ThemeToggle } from "@/components/bits";
import {
  getPrivateProfile,
  savePrivateProfile,
  type PrivateProfile,
  closeTrip,
  regenerateJoinCode,
  updateMember,
  updateTrip,
} from "@/lib/db/ops";
import type { JoinPolicy, Member } from "@/lib/domain";
import { fromMinor, isPositive, toMinor } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";

/** Toasts the problem and returns null when the UPI ID or phone number is malformed. */
function validateContact(upi: string, phone: string): { phone: string | null } | null {
  if (upi && !UPI_RE.test(upi.trim())) {
    toast.error("That doesn't look like a UPI ID (name@bank)");
    return null;
  }
  const normalised = phone.trim() ? normalisePhone(phone) : null;
  if (phone.trim() && !normalised) {
    toast.error("That doesn't look like a phone number");
    return null;
  }
  return { phone: normalised };
}

function isProfileDirty(
  me: Member,
  draft: { name: string; upi: string; phone: string; phonePublic: boolean },
  loaded: { phone: string; phonePublic: boolean } | null,
): boolean {
  return (
    draft.name !== me.name ||
    draft.upi !== (me.upiId ?? "") ||
    draft.phone !== (loaded?.phone ?? me.phone ?? "") ||
    draft.phonePublic !== (loaded?.phonePublic ?? !!me.phone)
  );
}

export function ProfileCard() {
  const ctx = useTripCtx();
  const me = ctx.me;
  const [name, setName] = useState(me?.name ?? "");
  const [upi, setUpi] = useState(me?.upiId ?? "");
  const [phone, setPhone] = useState(me?.phone ?? "");
  const [phonePublic, setPhonePublic] = useState(!!me?.phone);
  const [loaded, setLoaded] = useState<{ phone: string; phonePublic: boolean } | null>(null);
  const uid = ctx.actor.uid;

  const applyPrivate = useEffectEvent((profile: PrivateProfile) => {
    const resolved = {
      phone: profile.phone ?? me?.phone ?? "",
      phonePublic: profile.phonePublic ?? !!me?.phone,
    };
    setLoaded(resolved);
    setPhone(resolved.phone);
    setPhonePublic(resolved.phonePublic);
  });

  // A hidden phone number lives only in the private users/{uid} doc that nobody else can read.
  useEffect(() => {
    let alive = true;
    getPrivateProfile(uid).then((profile) => {
      if (alive) applyPrivate(profile);
    });
    return () => {
      alive = false;
    };
  }, [uid]);

  if (!me) return null;
  const dirty = isProfileDirty(me, { name, upi, phone, phonePublic }, loaded);
  return (
    <Card className="gap-3 px-(--card-spacing)">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-heading text-base font-bold">Your profile in this trip</h2>
        <ThemeToggle />
      </div>
      <Field label="Display name" htmlFor="pname">
        <Input id="pname" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
      </Field>
      <Field
        label="UPI ID (optional)"
        htmlFor="upi"
        hint="Friends who owe you get a one-tap UPI pay button."
      >
        <Input
          id="upi"
          value={upi}
          onChange={(e) => setUpi(e.target.value)}
          placeholder="name@okbank"
        />
      </Field>
      <Field
        label="Phone number (optional)"
        htmlFor="phone"
        hint={
          phonePublic
            ? "Shown on your “Pay” screen so people can call, WhatsApp or pay to your number."
            : "Hidden: saved only for you. Nobody in the trip can see it."
        }
      >
        <Input
          id="phone"
          type="tel"
          inputMode="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="98765 43210"
        />
      </Field>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          <span className="font-semibold">Show my number to the group</span>
          <span className="block text-xs text-muted-foreground">
            {phonePublic ? "Public to trip members" : "Hidden"}
          </span>
        </span>
        <Switch
          checked={phonePublic}
          onCheckedChange={(checked) => setPhonePublic(!!checked)}
          aria-label="Show my phone number to the group"
        />
      </label>
      <Button
        variant="outline"
        disabled={!name.trim() || !dirty}
        onClick={async () => {
          const normalised = validateContact(upi, phone);
          if (normalised === null) return;
          const savedPhone = normalised.phone;
          try {
            await savePrivateProfile(uid, { phone: savedPhone, phonePublic });
            await updateMember(
              ctx.trip.id,
              ctx.actor,
              me,
              {
                name: name.trim(),
                upiId: upi.trim() || null,
                phone: phonePublic ? savedPhone : null,
              },
              "updated their profile",
            );
            setLoaded({ phone: savedPhone ?? "", phonePublic });
            setPhone(savedPhone ?? "");
            toast.success("Saved");
          } catch (e) {
            toast.error(e instanceof Error ? e.message : String(e));
          }
        }}
      >
        Save
      </Button>
    </Card>
  );
}

export function SettingsCard() {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const [budget, setBudget] = useState(
    trip.budget ? String(fromMinor(trip.budget, trip.baseCurrency)) : "",
  );
  const [closing, setClosing] = useState(false);
  const policies: { v: JoinPolicy; label: string; desc: string; icon: typeof Lock }[] = [
    { v: "open", label: "Open", desc: "Anyone with the link joins right away", icon: Users },
    {
      v: "approval",
      label: "Require approval",
      desc: "You approve each join request",
      icon: ShieldCheck,
    },
    { v: "locked", label: "Locked", desc: "No new members can join", icon: Lock },
  ];
  const run = async (p: Promise<unknown>, ok: string) => {
    try {
      await p;
      toast.success(ok);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <>
      <Card className="gap-3 px-(--card-spacing)">
        <h2 className="font-heading text-base font-bold">Who can join</h2>
        <div className="space-y-2" role="radiogroup" aria-label="Who can join">
          {policies.map((p) => {
            const on = trip.joinPolicy === p.v;
            return (
              <button
                key={p.v}
                role="radio"
                aria-checked={on}
                onClick={() =>
                  !on &&
                  run(
                    updateTrip(
                      trip.id,
                      ctx.actor,
                      { joinPolicy: p.v },
                      `set joining to ${p.label.toLowerCase()}`,
                    ),
                    `Joining is now: ${p.label.toLowerCase()}`,
                  )
                }
                className={cn(
                  "flex min-h-12 w-full items-center gap-3 rounded-[8px] border-2 px-3 py-2 text-left",
                  on ? "border-ink bg-secondary" : "border-border hover:border-ink",
                )}
              >
                <p.icon
                  className={cn(
                    "size-5 shrink-0",
                    on ? "text-secondary-foreground" : "text-muted-foreground",
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{p.label}</span>
                  <span
                    className={cn(
                      "block text-xs",
                      on ? "text-secondary-foreground" : "text-muted-foreground",
                    )}
                  >
                    {p.desc}
                  </span>
                </span>
                <span
                  className={cn(
                    "relative h-6 w-10 shrink-0 rounded-full border-2 border-ink transition-colors",
                    on ? "bg-primary" : "bg-muted",
                  )}
                  aria-hidden
                >
                  <span
                    className={cn(
                      "absolute top-0.5 size-4 rounded-full border-2 border-ink bg-card transition-all",
                      on ? "left-[18px]" : "left-0.5",
                    )}
                  />
                </span>
              </button>
            );
          })}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            run(
              regenerateJoinCode(trip, ctx.actor),
              "New invite link created. The old one no longer works.",
            )
          }
        >
          <RefreshCw /> Reset invite link
        </Button>
        <Field
          label={`Group budget (${trip.baseCurrency})`}
          htmlFor="tbudget"
          hint="Shows progress on the overview."
        >
          <div className="flex gap-2">
            <Input
              id="tbudget"
              inputMode="decimal"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="none"
            />
            <Button
              variant="outline"
              className="h-[42px]"
              onClick={() => {
                const v = budget.trim() ? toMinor(budget, trip.baseCurrency) : null;
                if (v !== null && !isPositive(v)) {
                  toast.error("Enter a positive amount");
                  return;
                }
                run(
                  updateTrip(trip.id, ctx.actor, { budget: v }, "updated the budget"),
                  "Budget saved",
                );
              }}
            >
              Save
            </Button>
          </div>
        </Field>
      </Card>

      <Card className="gap-2 px-(--card-spacing)">
        <h2 className="font-heading text-base font-bold">
          {ctx.closed ? "Trip is closed" : "Close trip"}
        </h2>
        <p className="text-xs text-muted-foreground">
          {ctx.closed
            ? "Expenses are locked and the final settlement is published. Reopen to make changes."
            : "Freezes expenses and publishes the final analysis and settlement."}
        </p>
        {ctx.closed ? (
          <Button
            variant="outline"
            onClick={() => run(closeTrip(trip, ctx.actor, true), "Trip reopened")}
          >
            Reopen trip
          </Button>
        ) : (
          <Button variant="destructive" onClick={() => setClosing(true)}>
            <Lock /> Close trip &amp; settle up
          </Button>
        )}
      </Card>

      <Dialog open={closing} onOpenChange={setClosing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Close “{trip.name}”?</DialogTitle>
            <DialogDescription>
              Expenses get locked and everyone sees the final settlement. You can reopen it later
              here.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClosing(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                await run(closeTrip(trip, ctx.actor), "Trip closed. Here's the final settlement.");
                setClosing(false);
              }}
            >
              Close trip
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
