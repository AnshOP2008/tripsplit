import { Suspense } from "react";
import JoinClient from "./client";

export const metadata = { title: "Join a trip" };

export default function JoinPage() {
  return (
    <Suspense>
      <JoinClient />
    </Suspense>
  );
}
