"use client";

import { Info, Lock } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/bits";
import type { Member } from "@/lib/domain";
import type { RowState } from "@/lib/expense-form";
import { formatMoney, isActiveAt, type Participant, type SplitType } from "@/lib/money";
import { cn } from "@/lib/utils";

const SPLITS: { value: SplitType; label: string }[] = [
  { value: "equal", label: "Equally" },
  { value: "exact", label: "Exact amounts" },
  { value: "shares", label: "Shares" },
  { value: "percent", label: "Percent" },
];

interface Props {
  members: Member[];
  meId: string | undefined;
  isAdmin: boolean;
  paidBy: string;
  onPaidBy: (id: string) => void;
  splitType: SplitType;
  onSplitType: (type: SplitType) => void;
  rows: Record<string, RowState>;
  onToggle: (id: string) => void;
  onValue: (id: string, value: string) => void;
  participants: Participant[];
  spentAt: number;
  currency: string;
  amountMinor: number;
  preview: { shares: Map<string, number> | null; error: string | null };
  hasIneligible: boolean;
}

const VALUE_PLACEHOLDER: Record<SplitType, string> = {
  equal: "0",
  exact: "0",
  shares: "1",
  percent: "%",
};

function PaidByPicker({
  members,
  meId,
  paidBy,
  onPaidBy,
}: Pick<Props, "members" | "meId" | "paidBy" | "onPaidBy">) {
  return (
    <div className="space-y-1.5">
      <p className="eyebrow" id="paidby-label">
        Paid by
      </p>
      <div
        className="flex gap-3 overflow-x-auto pb-1"
        role="radiogroup"
        aria-labelledby="paidby-label"
      >
        {members.map((member) => {
          const on = paidBy === member.id;
          return (
            <button
              key={member.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={member.name}
              onClick={() => onPaidBy(member.id)}
              className="flex w-14 shrink-0 flex-col items-center gap-1 rounded-[8px] py-1"
            >
              <span
                className={cn(
                  "rounded-full p-0.5 ring-[3px] transition-shadow",
                  on ? "ring-primary" : "ring-transparent",
                )}
              >
                <Avatar name={member.name} color={member.color} size={40} />
              </span>
              <span
                className={cn(
                  "w-full truncate text-center text-xs",
                  on ? "font-bold" : "text-muted-foreground",
                )}
              >
                {member.id === meId ? "You" : member.name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SplitTypeTabs({ splitType, onSplitType }: Pick<Props, "splitType" | "onSplitType">) {
  return (
    <div
      className="flex rounded-[8px] border-2 border-ink bg-muted p-0.5 text-xs"
      role="tablist"
      aria-label="Split type"
    >
      {SPLITS.map((split) => (
        <button
          key={split.value}
          type="button"
          role="tab"
          aria-selected={splitType === split.value}
          onClick={() => onSplitType(split.value)}
          className={cn(
            "h-8 rounded-[6px] px-2.5 font-semibold",
            splitType === split.value
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {split.label}
        </button>
      ))}
    </div>
  );
}

/** Why a member who was not on the trip at that time is (or is not) charged. */
function inactiveNote(included: boolean, isAdmin: boolean) {
  if (included) return "included by admin";
  return isAdmin ? "tick to include anyway" : "not charged";
}

function MemberRow({ member, row, props }: { member: Member; row: RowState; props: Props }) {
  const { isAdmin, splitType, onToggle, onValue, spentAt, currency, preview } = props;
  const active = isActiveAt(member, spentAt);
  const share = preview.shares?.get(member.id);
  const joinedLater = spentAt < Math.min(...member.periods.map((period) => period.joinedAt));
  return (
    <li
      className={cn(
        "flex min-h-12 items-center gap-3 px-3 py-1.5",
        !active && !row.on && "bg-muted/50",
      )}
    >
      <Checkbox
        checked={row.on}
        onCheckedChange={() => onToggle(member.id)}
        disabled={!active && !isAdmin && !row.on}
        aria-label={`Include ${member.name}`}
      />
      <Avatar name={member.name} color={member.color} size={28} />
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "truncate text-sm font-medium",
            !active && !row.on && "text-muted-foreground",
          )}
        >
          {member.name}
        </p>
        {!active && (
          <p className="flex flex-wrap items-center gap-1 text-[11px] text-warning">
            <Badge variant="warning" className="h-4 px-1.5 text-[10px]">
              <Lock /> {joinedLater ? "Joined later" : "Had left"}
            </Badge>
            {inactiveNote(row.on, isAdmin)}
          </p>
        )}
      </div>
      {splitType !== "equal" && row.on && (
        <Input
          className="h-9 w-20 text-right tabular"
          inputMode="decimal"
          value={row.value}
          placeholder={VALUE_PLACEHOLDER[splitType]}
          onChange={(event) => onValue(member.id, event.target.value)}
          aria-label={`${member.name} ${splitType}`}
        />
      )}
      <span className="w-20 text-right text-sm font-semibold tabular">
        {share !== undefined ? formatMoney(share, currency) : "—"}
      </span>
    </li>
  );
}

function sumOfValues(participants: Participant[]) {
  return participants.reduce((sum, participant) => sum + (participant.value ?? 0), 0);
}

/** Right column of the expense sheet: who paid, how it is split and the live per-person shares. */
export function ExpenseSplitPicker(props: Props) {
  const { members, isAdmin, paidBy, splitType, onSplitType, rows, participants } = props;
  const { currency, amountMinor, preview, hasIneligible } = props;
  const exactSum = splitType === "exact" ? sumOfValues(participants) : 0;
  const pctSum = splitType === "percent" ? sumOfValues(participants) : 0;

  return (
    <>
      <PaidByPicker {...props} />

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="eyebrow">Split between</p>
          <SplitTypeTabs splitType={splitType} onSplitType={onSplitType} />
        </div>
        <ul className="divide-y rounded-[10px] border-2 border-ink bg-card">
          {members.map((member) => {
            const row = rows[member.id];
            if (!row) return null;
            return <MemberRow key={member.id} member={member} row={row} props={props} />;
          })}
        </ul>
        {splitType === "exact" && amountMinor > 0 && (
          <p
            className={cn(
              "text-xs",
              exactSum === amountMinor ? "text-positive" : "text-muted-foreground",
            )}
          >
            {formatMoney(exactSum, currency)} of {formatMoney(amountMinor, currency)} assigned
            {exactSum !== amountMinor && ` · ${formatMoney(amountMinor - exactSum, currency)} left`}
          </p>
        )}
        {splitType === "percent" && (
          <p
            className={cn(
              "text-xs",
              Math.abs(pctSum - 100) < 0.01 ? "text-positive" : "text-muted-foreground",
            )}
          >
            {Math.round(pctSum * 100) / 100}% of 100%
          </p>
        )}
        {preview.error && amountMinor > 0 && (
          <p className="text-xs text-destructive">{preview.error}</p>
        )}
        {hasIneligible && !isAdmin && (
          <p className="text-xs text-destructive">
            Only an admin can charge someone for a time they weren’t on the trip.
          </p>
        )}
        {paidBy && preview.shares?.has(paidBy) && (
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <Info className="size-3" /> The payer’s own share isn’t owed to anyone.
          </p>
        )}
      </div>
    </>
  );
}
