"use client";

import { MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { searchPlaces, type Place } from "@/lib/geo";
import { Spinner } from "@/components/bits";

/**
 * Text input with OpenStreetMap place suggestions. Typing a name without picking a suggestion
 * still works (the stop just won't appear on the map until a place is chosen).
 */
export function PlaceInput({
  id,
  value,
  onChange,
  onPick,
  placeholder,
  autoFocus,
}: {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  onPick: (p: Place) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const [found, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const picked = useRef(false);
  // Under two letters there is nothing to search, so stale suggestions are hidden rather than cleared.
  const tooShort = value.trim().length < 2;
  const results = tooShort ? [] : found;

  useEffect(() => {
    if (picked.current) {
      picked.current = false;
      return;
    }
    if (tooShort) return;
    const t = setTimeout(async () => {
      setLoading(true);
      const r = await searchPlaces(value);
      setLoading(false);
      setResults(r);
      setOpen(true);
    }, 350);
    return () => clearTimeout(t);
  }, [value, tooShort]);

  return (
    <div className="relative">
      <MapPin className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => results.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete="off"
        className="pl-8"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
      />
      {loading && (
        <Spinner className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
      )}
      {open && results.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-lg border bg-popover p-1 shadow-lg"
        >
          {results.map((p) => (
            <li key={`${p.lat},${p.lng}`}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  picked.current = true;
                  onPick(p);
                  setOpen(false);
                }}
              >
                <span className="font-medium">{p.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{p.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
