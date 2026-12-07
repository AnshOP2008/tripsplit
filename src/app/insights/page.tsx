import { Suspense } from "react";
import InsightsClient from "./client";

export const metadata = { title: "Your travel insights" };

export default function InsightsPage() {
  return (
    <Suspense>
      <InsightsClient />
    </Suspense>
  );
}
