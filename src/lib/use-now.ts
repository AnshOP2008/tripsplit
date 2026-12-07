"use client";

import { useEffect, useState } from "react";

/** Current time as state, refreshed every `ms` (keeps render pure; "now" is still accurate enough for UI). */
export function useNow(ms = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
