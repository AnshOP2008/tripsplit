"use client";

import { useId } from "react";
import Link from "next/link";
import { Moon, Sun, Loader2 } from "lucide-react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/money";
import { initials } from "@/lib/labels";
import { Button } from "@/components/ui/button";

const PIN = "M24 4C15.2 4 9 10.6 9 19c0 10.6 15 25 15 25s15-14.4 15-25C39 10.6 32.8 4 24 4z";

/** Logo 1.12.1 "Pin Squad": three map pins (the group). Colours switch with the theme. */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={cn("shrink-0", className)}
      aria-hidden
    >
      <defs>
        <mask id={`cut${id}`} maskUnits="userSpaceOnUse" x="-2" y="-2" width="52" height="52">
          <rect x="-2" y="-2" width="52" height="52" fill="#fff" />
          <path
            d={PIN}
            transform="translate(2.4 2) scale(.9)"
            fill="#000"
            stroke="#000"
            strokeWidth="2.6"
          />
        </mask>
        <mask id={`hole${id}`} maskUnits="userSpaceOnUse" x="-2" y="-2" width="52" height="52">
          <rect x="-2" y="-2" width="52" height="52" fill="#fff" />
          <circle cx="24" cy="19" r="5.2" transform="translate(2.4 2) scale(.9)" fill="#000" />
        </mask>
      </defs>
      <g mask={`url(#cut${id})`}>
        <path
          d={PIN}
          transform="translate(-5.48 8) scale(.72)"
          className="fill-[#FF5C39] dark:fill-[#FF7A5C]"
        />
        <path
          d={PIN}
          transform="translate(18.92 8) scale(.72)"
          className="fill-[#7C5CFF] dark:fill-[#9F87FF]"
        />
      </g>
      <g mask={`url(#hole${id})`}>
        <path
          d={PIN}
          transform="translate(2.4 2) scale(.9)"
          className="fill-[#7DB300] dark:fill-[#C6F432]"
        />
      </g>
    </svg>
  );
}

export function Logo({
  className,
  size = 30,
  href = "/",
}: {
  className?: string;
  size?: number;
  href?: string;
}) {
  return (
    <Link
      href={href}
      className={cn("inline-flex items-center rounded-md", className)}
      style={{ gap: size * 0.25 }}
      aria-label="TripSplit home"
    >
      <LogoMark size={size} />
      <span
        className="font-heading font-bold"
        style={{ fontSize: size * 0.62, letterSpacing: "-0.025em", lineHeight: 1 }}
      >
        <span className="text-[#111111] dark:text-[#F4F4F0]">Trip</span>
        <span className="text-[#7DB300] dark:text-[#C6F432]">Split</span>
      </span>
    </Link>
  );
}

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="outline"
      size="icon"
      className={className}
      aria-label="Toggle dark mode"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="hidden dark:block" />
      <Moon className="dark:hidden" />
    </Button>
  );
}

export function Avatar({
  name,
  color,
  size = 32,
  className,
  ring,
  online,
}: {
  name: string;
  color: string;
  size?: number;
  className?: string;
  ring?: boolean;
  online?: boolean;
}) {
  return (
    <span
      className={cn("relative inline-grid shrink-0", className)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <span
        className={cn(
          "grid size-full place-items-center rounded-full font-semibold text-white select-none",
          ring && "ring-2 ring-card",
        )}
        style={{ background: color, fontSize: Math.max(10, size * 0.4) }}
      >
        {initials(name) || "?"}
      </span>
      {online && (
        <span className="absolute -right-0.5 -bottom-0.5 size-[38%] max-h-3 max-w-3 rounded-full border-2 border-card bg-[#22C55E]" />
      )}
    </span>
  );
}

function chipTone(minor: number): string {
  if (minor > 0) return "border-positive bg-positive/13 text-positive";
  if (minor < 0) return "border-negative bg-negative/13 text-negative";
  return "border-ink bg-muted text-muted-foreground";
}

function moneyTone(minor: number): string {
  if (minor > 0) return "text-positive";
  if (minor < 0) return "text-negative";
  return "text-muted-foreground";
}

/** +/− balance chip: 1.5px ink border, pill, tinted by sign. */
export function BalanceChip({
  minor,
  currency,
  className,
}: {
  minor: number;
  currency: string;
  className?: string;
}) {
  const tone = chipTone(minor);
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center rounded-full border-[1.5px] px-2.5 text-[13px] font-bold tabular whitespace-nowrap",
        tone,
        className,
      )}
    >
      {minor === 0 ? "settled" : formatMoney(minor, currency, { sign: true })}
    </span>
  );
}

export function Eyebrow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <p className={cn("eyebrow", className)}>{children}</p>;
}

export function Money({
  minor,
  currency,
  sign,
  className,
  colored,
}: {
  minor: number;
  currency: string;
  sign?: boolean;
  className?: string;
  colored?: boolean;
}) {
  return (
    <span className={cn("tabular whitespace-nowrap", colored && moneyTone(minor), className)}>
      {formatMoney(minor, currency, sign === undefined ? {} : { sign })}
    </span>
  );
}

export function NativeSelect({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-[42px] w-full rounded-[8px] border-2 border-input bg-card px-2.5 text-sm disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-4 animate-spin", className)} aria-label="Loading" />;
}

export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-[10px] border-2 border-ink bg-card px-6 py-10 text-center shadow-card">
      <span className="relative grid size-16 place-items-center rounded-[12px] border-2 border-ink bg-muted text-muted-foreground">
        <Icon className="size-7" />
        <span className="absolute -right-2 -bottom-2 grid size-7 place-items-center rounded-full border-2 border-ink bg-primary text-base leading-none font-bold text-primary-foreground">
          +
        </span>
      </span>
      <div className="space-y-1">
        <p className="font-heading text-lg font-bold">{title}</p>
        {children && <p className="mx-auto max-w-sm text-sm text-muted-foreground">{children}</p>}
      </div>
      {action}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  label: string;
  hint?: string;
  error?: string | null | undefined;
  children: React.ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-sm font-semibold">
        {label}
      </label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      {!error && hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
