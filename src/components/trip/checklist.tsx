"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Backpack, ListTodo, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Avatar, NativeSelect } from "@/components/bits";
import type { ChecklistItem } from "@/lib/domain";
import { addItem, assignItem, removeItem, toggleItem } from "@/lib/db/checklist-ops";
import { cn } from "@/lib/utils";
import { useTripCtx } from "./context";

interface Kind {
  v: ChecklistItem["kind"];
  label: string;
  icon: typeof Backpack;
  placeholder: string;
}
const PACKING: Kind = {
  v: "packing",
  label: "Packing",
  icon: Backpack,
  placeholder: "e.g. Power bank, sunscreen",
};
const TODO: Kind = {
  v: "todo",
  label: "To-dos",
  icon: ListTodo,
  placeholder: "e.g. Book Udaipur hotel",
};
const KINDS: Kind[] = [PACKING, TODO];

/** Shared packing list and to-dos, live for everyone. Each item can be assigned to someone. */
export function Checklist() {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const [kind, setKind] = useState<ChecklistItem["kind"]>("packing");
  const [text, setText] = useState("");
  const [assignee, setAssignee] = useState("");
  const items = ctx.checklist.filter((i) => i.kind === kind);
  const done = items.filter((i) => i.done).length;
  const run = (p: Promise<unknown>) =>
    p.catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
  const kindMeta = KINDS.find((k) => k.v === kind) ?? PACKING;

  const add = async () => {
    if (!text.trim()) return;
    await run(addItem(trip.id, ctx.actor.uid, text, kind, assignee || null));
    setText("");
  };

  return (
    <Card className="gap-3">
      <div className="flex items-center justify-between gap-2 px-(--card-spacing)">
        <h2 className="font-heading text-base font-bold">Checklist</h2>
        <div
          className="flex rounded-[8px] border-2 border-ink p-0.5"
          role="tablist"
          aria-label="Checklist type"
        >
          {KINDS.map((k) => (
            <button
              key={k.v}
              role="tab"
              aria-selected={kind === k.v}
              onClick={() => setKind(k.v)}
              className={cn(
                "flex h-7 items-center gap-1 rounded-[6px] px-2 text-xs font-semibold",
                kind === k.v ? "bg-primary text-primary-foreground" : "text-muted-foreground",
              )}
            >
              <k.icon className="size-3.5" /> {k.label}
              <span className="tabular">
                ({ctx.checklist.filter((i) => i.kind === k.v && !i.done).length})
              </span>
            </button>
          ))}
        </div>
      </div>
      {items.length > 0 && (
        <div className="px-(--card-spacing)">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-positive"
              style={{ width: `${(done / items.length) * 100}%` }}
            />
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {done} of {items.length} done
          </p>
        </div>
      )}
      <ul className="divide-y px-(--card-spacing)" aria-label={`${kindMeta.label} list`}>
        {items.length === 0 && (
          <li className="py-2 text-xs text-muted-foreground">
            Nothing yet. Add what the group needs to {kind === "packing" ? "pack" : "do"}; everyone
            sees it live.
          </li>
        )}
        {items.map((i) => {
          const who = i.assignee ? ctx.memberById.get(i.assignee) : null;
          const by = i.doneBy ? ctx.memberById.get(i.doneBy) : null;
          return (
            <li key={i.id} className="flex items-center gap-2 py-2">
              <input
                type="checkbox"
                checked={i.done}
                onChange={() => ctx.me && run(toggleItem(trip.id, i, ctx.me.id))}
                className="size-5 shrink-0 accent-[var(--primary)]"
                aria-label={`${i.done ? "Untick" : "Tick"} ${i.text}`}
              />
              <span className="min-w-0 flex-1 text-sm">
                <span className={cn(i.done && "text-muted-foreground line-through")}>{i.text}</span>
                {i.done && by && (
                  <span className="ml-1 text-[11px] text-muted-foreground">✓ {by.name}</span>
                )}
              </span>
              <NativeSelect
                value={i.assignee ?? ""}
                onChange={(e) => run(assignItem(trip.id, i, e.target.value || null))}
                className="h-8 w-auto max-w-28 text-xs"
                aria-label={`Who's doing ${i.text}`}
              >
                <option value="">Anyone</option>
                {ctx.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </NativeSelect>
              {who && <Avatar name={who.name} color={who.color} size={22} />}
              <Button
                size="icon-xs"
                variant="ghost"
                onClick={() => run(removeItem(trip.id, i))}
                aria-label={`Remove ${i.text}`}
              >
                <Trash2 />
              </Button>
            </li>
          );
        })}
      </ul>
      <div className="flex gap-2 px-(--card-spacing)">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          maxLength={120}
          placeholder={kindMeta.placeholder}
          aria-label={`Add to ${kindMeta.label.toLowerCase()}`}
        />
        <NativeSelect
          value={assignee}
          onChange={(e) => setAssignee(e.target.value)}
          className="w-auto max-w-28"
          aria-label="Assign to"
        >
          <option value="">Anyone</option>
          {ctx.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </NativeSelect>
        <Button size="icon" onClick={add} disabled={!text.trim()} aria-label="Add item">
          <Plus />
        </Button>
      </div>
    </Card>
  );
}
