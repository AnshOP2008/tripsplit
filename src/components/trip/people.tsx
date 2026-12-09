"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Check, Crown, LogIn, LogOut, RotateCcw, Undo2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Avatar, BalanceChip, Field, Money } from "@/components/bits";
import { InviteBlock } from "./invite-dialog";
import {
  addOfflineMember,
  approveJoin,
  markLeft,
  rejectJoin,
  rejoin,
  restoreExpense,
  setRole,
} from "@/lib/db/ops";
import type { Member } from "@/lib/domain";
import { isActiveAt } from "@/lib/money";
import { formatDateTime, fromLocalInput, timeAgo, toLocalInput, tripDayNumber } from "@/lib/time";
import { useTripCtx } from "./context";
import { useNow } from "@/lib/use-now";
import { ProfileCard, SettingsCard } from "./people-settings";

export function PeopleTab() {
  const ctx = useTripCtx();
  const trip = ctx.trip;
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
    <div className="grid grid-cols-1 *:min-w-0 gap-5 lg:grid-cols-2">
      <div className="space-y-4">
        <Card className="gap-3">
          <h2 className="px-(--card-spacing) font-heading text-base font-bold">Invite people</h2>
          <div className="px-(--card-spacing)">
            <InviteBlock trip={trip} />
          </div>
        </Card>
        {ctx.isAdmin && <SettingsCard />}
        <ProfileCard />
      </div>

      <div className="space-y-4">
        {ctx.isAdmin && (
          <Card className="gap-2">
            <div className="flex items-center justify-between px-(--card-spacing)">
              <h2 className="font-heading text-base font-bold">Join requests</h2>
              {ctx.joinRequests.length > 0 && (
                <Badge variant="accent">{ctx.joinRequests.length} pending</Badge>
              )}
            </div>
            {ctx.joinRequests.length === 0 ? (
              <p className="px-(--card-spacing) text-xs text-muted-foreground">
                {trip.joinPolicy === "approval"
                  ? "No one is waiting. New requests show up here live."
                  : "Turn on “Require approval” to review each person before they join."}
              </p>
            ) : (
              <ul className="divide-y px-(--card-spacing)">
                {ctx.joinRequests.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-2">
                    <Avatar name={r.name} color="var(--cat-other)" size={34} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{r.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Asked {timeAgo(r.at)} via link
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() =>
                        run(
                          approveJoin(trip, ctx.actor, r, ctx.members.length),
                          `${r.name} joined the trip`,
                        )
                      }
                    >
                      <Check /> Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => run(rejectJoin(trip, ctx.actor, r), `Declined ${r.name}`)}
                      aria-label={`Decline ${r.name}`}
                    >
                      Deny
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {ctx.joinRequests.length > 0 && (
              <p className="px-(--card-spacing) text-xs text-muted-foreground">
                Their join time is recorded when you approve, so they aren’t charged for earlier
                expenses.
              </p>
            )}
          </Card>
        )}

        <Card className="gap-2">
          <div className="flex items-center justify-between px-(--card-spacing)">
            <h2 className="flex items-center gap-2 font-heading text-base font-bold">
              Members & roles{" "}
              <span className="text-sm font-normal text-muted-foreground">
                ({ctx.members.length})
              </span>
            </h2>
            {ctx.isAdmin && !ctx.closed && (
              <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
                <UserPlus /> Add someone
              </Button>
            )}
          </div>
          <ul className="divide-y px-(--card-spacing)">
            {ctx.members.map((m) => {
              const active = isActiveAt(m, now);
              const last = m.periods[m.periods.length - 1];
              if (!last) return null;
              const bal = ctx.balances.get(m.id);
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
                  <Avatar name={m.name} color={m.color} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                      {m.name}
                      {m.id === ctx.me?.id && (
                        <span className="text-xs font-normal text-muted-foreground">(you)</span>
                      )}
                      {m.role === "admin" && (
                        <Badge variant="secondary" className="h-5 text-[10px]">
                          <Crown /> Admin
                        </Badge>
                      )}
                      {!active && (
                        <Badge variant="warning" className="h-5 text-[10px]">
                          {last.leftAt && last.leftAt <= now ? "left" : "not joined yet"}
                        </Badge>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {m.periods.map((p, i) => (
                        <span key={i}>
                          {i > 0 && " · "}Joined Day{" "}
                          {Math.max(1, tripDayNumber(p.joinedAt, trip.startDate, trip.timeZone))} ·{" "}
                          {formatDateTime(p.joinedAt, trip.timeZone)}
                          {p.leftAt && ` → left ${formatDateTime(p.leftAt, trip.timeZone)}`}
                        </span>
                      ))}
                    </p>
                  </div>
                  {bal && <BalanceChip minor={bal.net} currency={ctx.currency} />}
                  {ctx.isAdmin && !ctx.closed && (
                    <div className="flex w-full flex-wrap gap-1 pl-12">
                      {m.uid && m.role === "member" && (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() =>
                            run(setRole(trip, ctx.actor, m, "admin"), `${m.name} is now an admin`)
                          }
                        >
                          <Crown /> Make admin
                        </Button>
                      )}
                      {m.role === "admin" && trip.adminUids.length > 1 && (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() =>
                            run(setRole(trip, ctx.actor, m, "member"), `${m.name} is now a member`)
                          }
                        >
                          Remove admin
                        </Button>
                      )}
                      {last.leftAt === null ? (
                        <Button size="xs" variant="ghost" onClick={() => setLeaving(m)}>
                          <LogOut /> Mark as left
                        </Button>
                      ) : (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() =>
                            run(rejoin(trip.id, ctx.actor, m), `${m.name} is back on the trip`)
                          }
                        >
                          <LogIn /> Re-join
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="px-(--card-spacing) text-xs text-muted-foreground">
            People who leave aren’t charged for expenses after they leave. Their earlier share
            stays.
          </p>
        </Card>

        {ctx.deletedExpenses.length > 0 && (
          <Card className="gap-2">
            <h2 className="flex items-center gap-2 px-(--card-spacing) font-heading text-base font-bold">
              <RotateCcw className="size-4" /> Deleted expenses
            </h2>
            <ul className="divide-y px-(--card-spacing)">
              {ctx.deletedExpenses.map((e) => (
                <li key={e.id} className="flex items-center gap-2 py-2 text-sm">
                  <span className="flex-1 truncate">{e.title}</span>
                  <Money minor={e.amount} currency={e.currency} className="text-muted-foreground" />
                  {!ctx.closed && (
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => run(restoreExpense(trip.id, ctx.actor, e), "Expense restored")}
                    >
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
  const tz = ctx.trip.timeZone;
  const [when, setWhen] = useState(() => toLocalInput(Date.now(), tz));
  return (
    <Dialog open={!!member} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mark {member?.name} as left</DialogTitle>
          <DialogDescription>
            They won’t be included by default in expenses after this time. Expenses before it are
            unchanged.
          </DialogDescription>
        </DialogHeader>
        <Field label="Left at" htmlFor="leftat">
          <Input
            id="leftat"
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
          />
        </Field>
        <DialogFooter>
          <Button
            onClick={async () => {
              if (!member) return;
              try {
                await markLeft(ctx.trip.id, ctx.actor, member, fromLocalInput(when, tz));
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
  const tz = ctx.trip.timeZone;
  const [name, setName] = useState("");
  const [when, setWhen] = useState(() => toLocalInput(Date.now(), tz));
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add someone who isn’t using the app</DialogTitle>
          <DialogDescription>
            Useful for parents or friends without a phone. You can split expenses with them like
            anyone else.
          </DialogDescription>
        </DialogHeader>
        <Field label="Name" htmlFor="mname">
          <Input
            id="mname"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            autoFocus
          />
        </Field>
        <Field
          label="Joined the trip at"
          htmlFor="mjoin"
          hint="They're only charged for expenses from this time on."
        >
          <Input
            id="mjoin"
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
          />
        </Field>
        <DialogFooter>
          <Button
            disabled={!name.trim()}
            onClick={async () => {
              try {
                await addOfflineMember(
                  ctx.trip,
                  ctx.actor,
                  name,
                  fromLocalInput(when, tz),
                  ctx.members.length,
                );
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
