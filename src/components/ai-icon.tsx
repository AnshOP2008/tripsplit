import { cn } from "@/lib/utils";

/** A soft four-point star centred on (cx, cy) with radius r. */
function star(cx: number, cy: number, r: number) {
  const k = r * 0.16; // how far the curved sides bow in
  return [
    `M${cx} ${cy - r}`,
    `Q${cx + k} ${cy - k} ${cx + r} ${cy}`,
    `Q${cx + k} ${cy + k} ${cx} ${cy + r}`,
    `Q${cx - k} ${cy + k} ${cx - r} ${cy}`,
    `Q${cx - k} ${cy - k} ${cx} ${cy - r}Z`,
  ].join(" ");
}

/**
 * The AI mark: a lime sparkle with a small coral one, outlined in ink like the rest of the UI
 * (the app's own palette, so it works on the light and dark backgrounds).
 */
export function AiIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("size-4 shrink-0", className)}>
      <g stroke="var(--ink)" strokeWidth={1.5} strokeLinejoin="round">
        <path d={star(9.5, 14, 8.5)} fill="var(--primary)" />
        <path d={star(18.5, 5.5, 4)} fill="var(--accent)" />
      </g>
    </svg>
  );
}
