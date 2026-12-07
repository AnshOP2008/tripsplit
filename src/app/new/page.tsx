import { Suspense } from "react";
import NewTripClient from "./client";

export const metadata = { title: "Plan a new trip" };

export default function NewTripPage() {
  return (
    <Suspense>
      <NewTripClient />
    </Suspense>
  );
}
