"use client";

import { useRef } from "react";
import { Camera, Sparkles, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/bits";

interface Props {
  open: boolean;
  onToggleOpen: () => void;
  text: string;
  onText: (t: string) => void;
  busy: null | "text" | "scan";
  onSubmitText: () => void;
  onScan: (file: File) => void;
}

/** AI helpers for a new expense: scan a receipt photo, or fill the form from a plain-English sentence. */
export function ExpenseAiFill({
  open,
  onToggleOpen,
  text,
  onText,
  busy,
  onSubmitText,
  onScan,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => fileRef.current?.click()}
          disabled={!!busy}
          aria-label="Scan a receipt"
        >
          {busy === "scan" ? <Spinner /> : <Camera />} Scan receipt
        </Button>
        <Button
          type="button"
          variant={open ? "secondary" : "outline"}
          onClick={onToggleOpen}
          aria-expanded={open}
        >
          <Wand2 /> Plain English
        </Button>
      </div>
      {open && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmitText();
          }}
        >
          <Input
            autoFocus
            value={text}
            onChange={(e) => onText(e.target.value)}
            placeholder="“Riya paid 2400 for dinner, split all”"
            aria-label="Describe the expense in words"
          />
          <Button
            type="submit"
            variant="secondary"
            size="icon"
            className="size-[42px]"
            disabled={!text.trim() || !!busy}
            aria-label="Fill the form from text"
          >
            {busy === "text" ? <Spinner /> : <Sparkles />}
          </Button>
        </form>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onScan(f);
          e.target.value = "";
        }}
      />
      <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
        <Sparkles className="size-3" /> AI only fills the form. You confirm; the split maths is
        TripSplit’s own code.
      </p>
    </div>
  );
}
