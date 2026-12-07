"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Check, Crown, History, Lock, LogIn, LogOut, RefreshCw, RotateCcw, ShieldCheck, Undo2, UserPlus, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Avatar, EmptyState, Field, Money } from "@/components/bits";
import {
  addOfflineMember,
  approveJoin,
  closeTrip,
  markLeft,
  regenerateJoinCode,
  rejectJoin,
  rejoin,
  restoreExpense,
  setRole,
  updateMember,
  updateTrip,
} from "@/lib/db/ops";
import type { JoinPolicy, Member } from "@/lib/domain";
import { fromMinor, isActiveAt, toMinor } from "@/lib/money";
import { formatDateTime, fromLocalInput, timeAgo, toLocalInput } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";
import { useNow } from "@/lib/use-now";

export function PeopleTab() {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
  const [leaving, setLeaving] = useState<Member | null>(null);
  const [adding, setAdding] = useState(false);
  const now = useNow();

  const run = async (p: Promise<unknown>, ok: string) => {
    try {
      await p;
      toast.success(ok);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        {ctx.isAdmin && ctx.joinRequests.length > 0 && (
          <Card className="gap-3 border-primary/40 p-4">
            <h2 className="flex items-center gap-2 font-medium">
              <UserPlus className="size-4 text-primary" /> Join requests
            </h2>
            <ul className="divide-y">
              {ctx.joinRequests.map((r) => (
                <li key={r.id} className="flex items-center gap-3 py-2">
                  <Avatar name={r.name} color="#94a3b8" size={30} />
                  <div className="flex-1">
                    <p className="text-sm font-medium">{r.name}</p>
                    <p className="text-xs text-muted-foreground">asked {timeAgo(r.at)}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => run(rejectJoin(trip, ctx.actor, r), `Declined ${r.name}`)} aria-label={`Decline ${r.name}`}>
                    <X />
                  </Button>
                  <Button size="sm" onClick={() => run(approveJoin(trip, ctx.actor, r, ctx.members.length), `${r.name} joined the trip`)}>
                    <Check /> Approve
                  </Button>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">Their join time is recorded when you approve, so they aren’t charged for earlier expenses.</p>
          </Card>
        )}

        <Card className="gap-3 p-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-medium">
              <Users className="size-4" /> Members ({ctx.members.length})
            </h2>
            {ctx.isAdmin && !ctx.closed && (
              <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
                <UserPlus /> Add someone
              </Button>
            )}
          </div>
          <ul className="divide-y">
            {ctx.members.map((m) => {
              const active = isActiveAt(m, now);
              const last = m.periods[m.periods.length - 1];
              const bal = ctx.balances.get(m.id);
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
                  <Avatar name={m.name} color={m.color} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                      {m.name}
                      {m.id === ctx.me?.id && <span className="text-xs text-muted-foreground">(you)</span>}
                      {m.role === "admin" && (
                        <Badge variant="secondary" className="gap-1">
                          <Crown className="size-3" /> Admin
                        </Badge>
                      )}
                      {!m.uid && <Badge variant="outline">not on app</Badge>}
                      {!active && <Badge variant="outline">{last.leftAt && last.leftAt <= now ? "left" : "not joined yet"}</Badge>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {m.periods.map((p, i) => (
                        <span key={i}>
                          {i > 0 && " · "}joined {formatDateTime(p.joinedAt, trip.timeZone)}
                          {p.leftAt && ` → left ${formatDateTime(p.leftAt, trip.timeZone)}`}
                        </span>
                      ))}
                    </p>
                  </div>
                  {bal && <Money minor={bal.net} currency={ctx.currency} sign colored className="text-sm font-medium" />}
                  {ctx.isAdmin && !ctx.closed && (
                    <div className="flex w-full gap-1 sm:w-auto">
                      {m.uid && m.role === "member" && (
                        <Button size="xs" variant="ghost" onClick={() => run(setRole(trip, ctx.actor, m, "admin"), `${m.name} is now an admin`)}>
                          <Crown /> Make admin
                        </Button>
                      )}
                      {m.role === "admin" && trip.adminUids.length > 1 && (
                        <Button size="xs" variant="ghost" onClick={() => run(setRole(trip, ctx.actor, m, "member"), `${m.name} is now a member`)}>
                          Remove admin
                        </Button>
                      )}
                      {last.leftAt === null ? (
                        <Button size="xs" variant="ghost" onClick={() => setLeaving(m)}>
                          <LogOut /> Mark as left
                        </Button>
                      ) : (
                        <Button size="xs" variant="ghost" onClick={() => run(rejoin(trip.id, ctx.actor, m), `${m.name} is back on the trip`)}>
                          <LogIn /> Re-join
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-muted-foreground">People who leave aren’t charged for expenses after they leave. Their earlier share stays.</p>
        </Card>

        <ActivityFeed />
      </div>

      <div className="space-y-4">
        <ProfileCard />
        {ctx.isAdmin && <SettingsCard />}
        {ctx.deletedExpenses.length > 0 && (
          <Card className="gap-2 p-4">
            <h2 className="flex items-center gap-2 font-medium">
              <RotateCcw className="size-4" /> Deleted expenses
            </h2>
            <ul className="divide-y">
              {ctx.deletedExpenses.map((e) => (
                <li key={e.id} className="flex items-center gap-2 py-2 text-sm">
                  <span className="flex-1 truncate">{e.title}</span>
                  <Money minor={e.amount} currency={e.currency} className="text-muted-foreground" />
                  {!ctx.closed && (
                    <Button size="xs" variant="outline" onClick={() => run(restoreExpense(trip.id, ctx.actor, e), "Expense restored")}>
                      <Undo2 /> Restore
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      <LeaveDialog member={leaving} onClose={() => setLeaving(null)} />
      <AddMemberDialog open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

function LeaveDialog({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const ctx = useTripCtx();
  const tz = ctx.trip!.timeZone;
  const [when, setWhen] = useState(() => toLocalInput(Date.now(), tz));
  return (
    <Dialog open={!!member} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mark {member?.name} as left</DialogTitle>
          <DialogDescription>They won’t be included by default in expenses after this time. Expenses before it are unchanged.</DialogDescription>
        </DialogHeader>
        <Field label="Left at" htmlFor="leftat">
          <Input id="leftat" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button
            onClick={async () => {
              if (!member) return;
              try {
                await markLeft(ctx.trip!.id, ctx.actor, member, fromLocalInput(when, tz));
                toast.success(`${member.name} marked as left`);
                onClose();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : String(e));
              }
            }}
          >
            Confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddMemberDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ctx = useTripCtx();
  const tz = ctx.trip!.timeZone;
  const [name, setName] = useState("");
  const [when, setWhen] = useState(() => toLocalInput(Date.now(), tz));
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add someone who isn’t using the app</DialogTitle>
          <DialogDescription>Useful for parents or friends without a phone. You can split expenses with them like anyone else.</DialogDescription>
        </DialogHeader>
        <Field label="Name" htmlFor="mname">
          <Input id="mname" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus />
        </Field>
        <Field label="Joined the trip at" htmlFor="mjoin" hint="They're only charged for expenses from this time on.">
          <Input id="mjoin" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button
            disabled={!name.trim()}
            onClick={async () => {
              try {
                await addOfflineMember(ctx.trip!, ctx.actor, name, fromLocalInput(when, tz), ctx.members.length);
                toast.success(`${name.trim()} added`);
                setName("");
                onClose();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : String(e));
              }
            }}
          >
            Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ProfileCard() {
  const ctx = useTripCtx();
  const me = ctx.me;
  const [name, setName] = useState(me?.name ?? "");
  const [upi, setUpi] = useState(me?.upiId ?? "");
  if (!me) return null;
  return (
    <Card className="gap-3 p-4">
      <h2 className="font-medium">Your profile in this trip</h2>
      <Field label="Display name" htmlFor="pname">
        <Input id="pname" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
      </Field>
      <Field label="UPI ID (optional)" htmlFor="upi" hint="Friends who owe you get a one-tap UPI pay button.">
        <Input id="upi" value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="name@okbank" />
      </Field>
      <Button
        variant="outline"
        disabled={!name.trim() || (name === me.name && upi === (me.upiId ?? ""))}
        onClick={async () => {
          if (upi && !/^[\w.-]{2,}@[a-z]{2,}$/i.test(upi.trim())) return toast.error("That doesn't look like a UPI ID (name@bank)");
          try {
            await updateMember(ctx.trip!.id, ctx.actor, me, { name: name.trim(), upiId: upi.trim() || null }, "updated their profile");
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

function SettingsCard() {
  const ctx = useTripCtx();
  const trip = ctx.trip!;
  const [budget, setBudget] = useState(trip.budget ? String(fromMinor(trip.budget, trip.baseCurrency)) : "");
  const policies: { v: JoinPolicy; label: string; icon: typeof Lock }[] = [
    { v: "open", label: "Open", icon: Users },
    { v: "approval", label: "Approval", icon: ShieldCheck },
    { v: "locked", label: "Locked", icon: Lock },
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
    <Card className="gap-4 p-4">
      <h2 className="font-medium">Trip settings (admin)</h2>
      <div className="space-y-1.5">
        <p className="text-sm">Who can join</p>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="radiogroup">
          {policies.map((p) => (
            <button
              key={p.v}
              role="radio"
              aria-checked={trip.joinPolicy === p.v}
              onClick={() => trip.joinPolicy !== p.v && run(updateTrip(trip.id, ctx.actor, { joinPolicy: p.v }, `set joining to ${p.label.toLowerCase()}`), `Joining is now ${p.label.toLowerCase()}`)}
              className={cn("flex items-center justify-center gap-1 rounded-md py-1.5 text-xs", trip.joinPolicy === p.v ? "bg-background font-medium shadow-sm" : "text-muted-foreground")}
            >
              <p.icon className="size-3.5" /> {p.label}
            </button>
          ))}
        </div>
      </div>
      <Button variant="outline" size="sm" onClick={() => run(regenerateJoinCode(trip, ctx.actor), "New invite link created. The old one no longer works.")}>
        <RefreshCw /> Reset invite link
      </Button>
      <Field label={`Group budget (${trip.baseCurrency})`} htmlFor="tbudget">
        <div className="flex gap-2">
          <Input id="tbudget" inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="none" />
          <Button
            variant="outline"
            onClick={() => {
              const v = budget.trim() ? toMinor(budget, trip.baseCurrency) : null;
              if (v !== null && !(v > 0)) return toast.error("Enter a positive amount");
              run(updateTrip(trip.id, ctx.actor, { budget: v }, "updated the budget"), "Budget saved");
            }}
          >
            Save
          </Button>
        </div>
      </Field>
      <div className="border-t pt-3">
        {ctx.closed ? (
          <Button variant="outline" className="w-full" onClick={() => run(closeTrip(trip, ctx.actor, true), "Trip reopened")}>
            Reopen trip
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">Close the trip from the Report tab when everyone’s back. That locks expenses and shows the final settlement.</p>
        )}
      </div>
    </Card>
  );
}

function ActivityFeed() {
  const ctx = useTripCtx();
  return (
    <Card className="gap-2 p-4">
      <h2 className="flex items-center gap-2 font-medium">
        <History className="size-4" /> Activity
      </h2>
      {ctx.activity.length === 0 ? (
        <EmptyState icon={History} title="Nothing yet">Changes by anyone in the group show up here live.</EmptyState>
      ) : (
        <ul className="max-h-96 space-y-2 overflow-auto pr-1">
          {ctx.activity.map((a) => (
            <li key={a.id} className="flex gap-2 text-sm">
              <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
              <p className="flex-1">
                <span className="font-medium">{a.actorName}</span> {a.summary}
                <span className="ml-1.5 text-xs text-muted-foreground">{timeAgo(a.at)}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
