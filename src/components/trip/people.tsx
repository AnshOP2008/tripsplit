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

async function run(promise: Promise<unknown>, success: string) {
  try {
    await promise;
    toast.success(success);
  } catch (failure) {
    toast.error(failure instanceof Error ? failure.message : String(failure));
  }
}

function JoinRequestsCard() {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  return (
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
          {ctx.joinRequests.map((request) => (
            <li key={request.id} className="flex items-center gap-3 py-2">
              <Avatar name={request.name} color="var(--cat-other)" size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{request.name}</p>
                <p className="text-xs text-muted-foreground">
                  Asked {timeAgo(request.at)} via link
                </p>
              </div>
              <Button
                size="sm"
                onClick={() =>
                  run(
                    approveJoin(trip, ctx.actor, request, ctx.members.length),
                    `${request.name} joined the trip`,
                  )
                }
              >
                <Check /> Approve
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  run(rejectJoin(trip, ctx.actor, request), `Declined ${request.name}`)
                }
                aria-label={`Decline ${request.name}`}
              >
                Deny
              </Button>
            </li>
          ))}
        </ul>
      )}
      {ctx.joinRequests.length > 0 && (
        <p className="px-(--card-spacing) text-xs text-muted-foreground">
          Their join time is recorded when you approve, so they aren’t charged for earlier expenses.
        </p>
      )}
    </Card>
  );
}

function MemberRow({
  member,
  now,
  onLeave,
}: {
  member: Member;
  now: number;
  onLeave: (member: Member) => void;
}) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const active = isActiveAt(member, now);
  const last = member.periods[member.periods.length - 1];
  if (!last) return null;
  const balance = ctx.balances.get(member.id);
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <Avatar name={member.name} color={member.color} size={36} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
          {member.name}
          {member.id === ctx.me?.id && (
            <span className="text-xs font-normal text-muted-foreground">(you)</span>
          )}
          {member.role === "admin" && (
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
          {member.periods.map((period, index) => (
            <span key={index}>
              {index > 0 && " · "}Joined Day{" "}
              {Math.max(1, tripDayNumber(period.joinedAt, trip.startDate, trip.timeZone))} ·{" "}
              {formatDateTime(period.joinedAt, trip.timeZone)}
              {period.leftAt && ` → left ${formatDateTime(period.leftAt, trip.timeZone)}`}
            </span>
          ))}
        </p>
      </div>
      {balance && <BalanceChip minor={balance.net} currency={ctx.currency} />}
      {ctx.isAdmin && !ctx.closed && (
        <div className="flex w-full flex-wrap gap-1 pl-12">
          {member.uid && member.role === "member" && (
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                run(setRole(trip, ctx.actor, member, "admin"), `${member.name} is now an admin`)
              }
            >
              <Crown /> Make admin
            </Button>
          )}
          {member.role === "admin" && trip.adminUids.length > 1 && (
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                run(setRole(trip, ctx.actor, member, "member"), `${member.name} is now a member`)
              }
            >
              Remove admin
            </Button>
          )}
          {last.leftAt === null ? (
            <Button size="xs" variant="ghost" onClick={() => onLeave(member)}>
              <LogOut /> Mark as left
            </Button>
          ) : (
            <Button
              size="xs"
              variant="ghost"
              onClick={() =>
                run(rejoin(trip.id, ctx.actor, member), `${member.name} is back on the trip`)
              }
            >
              <LogIn /> Re-join
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

export function PeopleTab() {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const [leaving, setLeaving] = useState<Member | null>(null);
  const [adding, setAdding] = useState(false);
  const now = useNow();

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
        {ctx.isAdmin && <JoinRequestsCard />}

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
            {ctx.members.map((member) => (
              <MemberRow key={member.id} member={member} now={now} onLeave={setLeaving} />
            ))}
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
              {ctx.deletedExpenses.map((expense) => (
                <li key={expense.id} className="flex items-center gap-2 py-2 text-sm">
                  <span className="flex-1 truncate">{expense.title}</span>
                  <Money
                    minor={expense.amount}
                    currency={expense.currency}
                    className="text-muted-foreground"
                  />
                  {!ctx.closed && (
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        run(restoreExpense(trip.id, ctx.actor, expense), "Expense restored")
                      }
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
    <Dialog open={!!member} onOpenChange={(isOpen) => !isOpen && onClose()}>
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
            onChange={(event) => setWhen(event.target.value)}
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
              } catch (failure) {
                toast.error(failure instanceof Error ? failure.message : String(failure));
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
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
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
            onChange={(event) => setName(event.target.value)}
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
            onChange={(event) => setWhen(event.target.value)}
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
              } catch (failure) {
                toast.error(failure instanceof Error ? failure.message : String(failure));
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
