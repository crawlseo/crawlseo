"use client";

import { cn } from "@/lib/utils";

export type Segment<T extends string> = {
  value: T;
  label: React.ReactNode;
  /** Colour of the chosen segment; neutral by default. */
  tone?: "neutral" | "success" | "warning" | "danger";
};

const CHOSEN: Record<NonNullable<Segment<string>["tone"]>, string> = {
  neutral: "bg-surface-panel text-text-strong shadow-atom-1",
  success: "bg-success-bg text-success shadow-atom-1",
  warning: "bg-warning-bg text-warning shadow-atom-1",
  danger: "bg-danger-bg text-danger shadow-atom-1",
};

/** One choice out of a few, all visible: a radio group drawn as segments. */
export function SegmentedControl<T extends string>({
  label,
  segments,
  value,
  onChange,
  size = "md",
  disabled,
  className,
}: {
  /** Accessible name of the group. */
  label: string;
  segments: readonly Segment<T>[];
  value: T | null;
  onChange: (value: T) => void;
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("inline-flex rounded-md border border-border bg-surface-inset p-0.5", className)}
    >
      {segments.map((s) => {
        const chosen = value === s.value;
        return (
          <button
            key={s.value}
            type="button"
            role="radio"
            aria-checked={chosen}
            disabled={disabled}
            onClick={() => onChange(s.value)}
            className={cn(
              "rounded-[5px] font-medium whitespace-nowrap transition-colors outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-50",
              size === "sm" ? "h-7 px-2.5 text-caption" : "h-8 px-3 text-small",
              chosen ? CHOSEN[s.tone ?? "neutral"] : "text-muted-foreground hover:text-text-strong"
            )}
          >
            {s.label}
          </button>
        );
      })}
    </div>
  );
}
