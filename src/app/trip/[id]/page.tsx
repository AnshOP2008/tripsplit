import { Suspense } from "react";
import TripClient from "./client";

export default function TripPage() {
  return (
    <Suspense>
      <TripClient />
    </Suspense>
  );
}
