import type { Metadata } from "next";
import { StatusPage } from "@/components/status-page";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <StatusPage code="404" title="This page isn't on the route">
      <p>
        The link may be old, or the trip was deleted. If someone shared a trip with you, ask them
        for a fresh invite link or the 6-letter join code.
      </p>
    </StatusPage>
  );
}
