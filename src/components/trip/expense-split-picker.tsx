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
  onSplitType: (s: SplitType) => void;
  rows: Record<string, RowState>;
  onToggle: (id: string) => void;
  onValue: (id: string, v: string) => void;
  participants: Participant[];
  spentAt: number;
  currency: string;
  amountMinor: number;
  preview: { shares: Map<string, number> | null; error: string | null };
  hasIneligible: boolean;
}

/** Right column of the expense sheet: who paid, how it is split and the live per-person shares. */
export function ExpenseSplitPicker(props: Props) {
  const {
    members,
    meId,
    isAdmin,
    paidBy,
    onPaidBy,
    splitType,
    onSplitType,
    rows,
    onToggle,
    onValue,
    participants,
    spentAt,
    currency,
    amountMinor,
    preview,
    hasIneligible,
  } = props;
  const exactSum = splitType === "exact" ? participants.reduce((s, p) => s + (p.value ?? 0), 0) : 0;
  const pctSum = splitType === "percent" ? participants.reduce((s, p) => s + (p.value ?? 0), 0) : 0;

  return (
    <>
      <div className="space-y-1.5">
        <p className="eyebrow" id="paidby-label">
          Paid by
        </p>
        <div
          className="flex gap-3 overflow-x-auto pb-1"
          role="radiogroup"
          aria-labelledby="paidby-label"
        >
          {members.map((m) => {
            const on = paidBy === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={m.name}
                onClick={() => onPaidBy(m.id)}
                className="flex w-14 shrink-0 flex-col items-center gap-1 rounded-[8px] py-1"
              >
                <span
                  className={cn(
                    "rounded-full p-0.5 ring-[3px] transition-shadow",
                    on ? "ring-primary" : "ring-transparent",
                  )}
                >
                  <Avatar name={m.name} color={m.color} size={40} />
                </span>
                <span
                  className={cn(
                    "w-full truncate text-center text-xs",
                    on ? "font-bold" : "text-muted-foreground",
                  )}
                >
                  {m.id === meId ? "You" : m.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="eyebrow">Split between</p>
          <div
            className="flex rounded-[8px] border-2 border-ink bg-muted p-0.5 text-xs"
            role="tablist"
            aria-label="Split type"
          >
            {SPLITS.map((s) => (
              <button
                key={s.value}
                type="button"
                role="tab"
                aria-selected={splitType === s.value}
                onClick={() => onSplitType(s.value)}
                className={cn(
                  "h-8 rounded-[6px] px-2.5 font-semibold",
                  splitType === s.value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <ul className="divide-y rounded-[10px] border-2 border-ink bg-card">
          {members.map((m) => {
            const r = rows[m.id];
            if (!r) return null;
            const active = isActiveAt(m, spentAt);
            const share = preview.shares?.get(m.id);
            const joinedLater = spentAt < Math.min(...m.periods.map((p) => p.joinedAt));
            return (
              <li
                key={m.id}
                className={cn(
                  "flex min-h-12 items-center gap-3 px-3 py-1.5",
                  !active && !r.on && "bg-muted/50",
                )}
              >
                <Checkbox
                  checked={r.on}
                  onCheckedChange={() => onToggle(m.id)}
                  disabled={!active && !isAdmin && !r.on}
                  aria-label={`Include ${m.name}`}
                />
                <Avatar name={m.name} color={m.color} size={28} />
                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      "truncate text-sm font-medium",
                      !active && !r.on && "text-muted-foreground",
                    )}
                  >
                    {m.name}
                  </p>
                  {!active && (
                    <p className="flex flex-wrap items-center gap-1 text-[11px] text-warning">
                      <Badge variant="warning" className="h-4 px-1.5 text-[10px]">
                        <Lock /> {joinedLater ? "Joined later" : "Had left"}
                      </Badge>
                      {r.on
                        ? "included by admin"
                        : isAdmin
                          ? "tick to include anyway"
                          : "not charged"}
                    </p>
                  )}
                </div>
                {splitType !== "equal" && r.on && (
                  <Input
                    className="h-9 w-20 text-right tabular"
                    inputMode="decimal"
                    value={r.value}
                    placeholder={splitType === "shares" ? "1" : splitType === "percent" ? "%" : "0"}
                    onChange={(e) => onValue(m.id, e.target.value)}
                    aria-label={`${m.name} ${splitType}`}
                  />
                )}
                <span className="w-20 text-right text-sm font-semibold tabular">
                  {share !== undefined ? formatMoney(share, currency) : "—"}
                </span>
              </li>
            );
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
