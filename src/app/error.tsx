"use client";

import { useEffect } from "react";
import { StatusPage } from "@/components/status-page";

/** Any unexpected error inside a page. Your trip data is safe in Firestore; retrying usually fixes it. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest =
    error instanceof Error && "digest" in error
      ? String((error as Error & { digest?: string }).digest ?? "")
      : "";
  return (
    <StatusPage
      code="Oops"
      title="Something went wrong on this screen"
      action={
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex h-10 items-center rounded-[10px] border-2 border-foreground bg-background px-4 font-semibold shadow-[3px_3px_0_var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Try again
        </button>
      }
    >
      <p>
        Nothing you saved is lost: every expense and stop is stored in the cloud. Try again, or go
        back home and reopen the trip.
      </p>
      {digest && <p className="mt-2 font-mono text-xs">Error ID: {digest}</p>}
    </StatusPage>
  );
}
