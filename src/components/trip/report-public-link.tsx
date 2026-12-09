"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { TripReport } from "@/lib/money";
import { publishReport, unpublishReport } from "@/lib/db/public-report";
import { useTripCtx } from "./context";

/** Emoji shown on the public page when the trip has no cover emoji. */
const DEFAULT_TRIP_EMOJI = "🧳";

/** Admin publishes a read-only snapshot of this summary at /r/{id} for people without the app. */
export function PublicLink({ report }: { report: TripReport }) {
  const ctx = useTripCtx();
  const trip = ctx.trip;
  const [busy, setBusy] = useState(false);
  const url =
    trip.publicReportId && typeof window !== "undefined"
      ? `${window.location.origin}/r/${trip.publicReportId}`
      : null;
  const publish = async () => {
    setBusy(true);
    try {
      const id = await publishReport(trip, {
        tripName: trip.name,
        emoji: trip.coverEmoji ?? DEFAULT_TRIP_EMOJI,
        startDate: trip.startDate,
        endDate: trip.endDate,
        route: ctx.stops.map((s) => s.name),
        currency: ctx.currency,
        closed: ctx.closed,
        members: ctx.members.map((m) => ({ id: m.id, name: m.name, color: m.color })),
        report: JSON.parse(JSON.stringify(report)),
        publishedBy: ctx.actor.name,
      });
      const link = `${window.location.origin}/r/${id}`;
      await navigator.clipboard.writeText(link).catch(() => {});
      toast.success(
        trip.publicReportId
          ? "Read-only link updated with the latest numbers (copied)"
          : "Read-only link created and copied",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant="outline" onClick={publish} disabled={busy}>
        <Link2 /> {url ? "Update read-only link" : "Read-only link"}
      </Button>
      {url && (
        <>
          <Button
            variant="ghost"
            nativeButton={false}
            render={<a href={url} target="_blank" rel="noreferrer" />}
          >
            Open link
          </Button>
          <Button
            variant="ghost"
            onClick={() =>
              unpublishReport(trip).then(
                () => toast.success("Link removed. It no longer opens."),
                (e) => toast.error(String(e?.message ?? e)),
              )
            }
          >
            Remove link
          </Button>
        </>
      )}
    </>
  );
}
