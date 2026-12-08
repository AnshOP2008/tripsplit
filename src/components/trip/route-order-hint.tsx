"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type Stop } from "@/lib/domain";
import { formatDistance } from "@/lib/geo";
import { reorderStops } from "@/lib/db/ops";
import { suggestShorterOrder } from "@/lib/route-order";
import { useTripCtx } from "./context";

/** Offers the shortest stop order (same start and end) when it saves a real distance; one tap applies it for everyone. */
export function RouteOrderHint({ stops }: { stops: Stop[] }) {
  const ctx = useTripCtx();
  const [busy, setBusy] = useState(false);
  const suggestion = useMemo(() => suggestShorterOrder(stops), [stops]);
  if (!suggestion || ctx.closed || !ctx.trip) return null;
  const tripId = ctx.trip.id;
  const names = suggestion.order.map((id) => stops.find((s) => s.id === id)?.name ?? "?");

  async function apply() {
    if (!suggestion) return;
    setBusy(true);
    try {
      await reorderStops(tripId, ctx.actor, stops, suggestion.order);
      toast.success(`Route reordered. About ${formatDistance(suggestion.savedM)} shorter.`);
    } catch {
      toast.error("Someone changed the route at the same time. Check the new order and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="route-order-title" data-testid="route-order-hint" className="rounded-[10px] border-2 border-ink bg-card p-3 text-sm shadow-card">
      <h3 id="route-order-title" className="flex items-center gap-1.5 font-heading font-bold">
        <Shuffle className="size-4" aria-hidden="true" /> Shorter stop order
      </h3>
      <p className="mt-1">
        {names.join(" → ")} saves about <strong>{formatDistance(suggestion.savedM)}</strong>.
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">Start and end stay the same. Straight-line estimate; travel modes for changed legs reset to car.</p>
      <Button size="sm" className="mt-2" onClick={apply} disabled={busy}>
        {busy ? "Reordering…" : "Use this order"}
      </Button>
    </section>
  );
}
