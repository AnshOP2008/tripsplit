import { Suspense } from "react";
import PublicReportClient from "./client";

export const metadata = { title: "Trip summary (read-only)", robots: { index: false } };

export default function PublicReportPage() {
  return (
    <Suspense>
      <PublicReportClient />
    </Suspense>
  );
}
