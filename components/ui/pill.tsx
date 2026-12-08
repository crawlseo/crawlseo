import { cn } from "@/lib/utils";

export type PillTone = "neutral" | "muted" | "success" | "warning" | "danger" | "brand" | "gap";

const TONE: Record<PillTone, string> = {
  neutral: "border-border bg-surface-panel text-text",
  muted: "border-border bg-surface-inset text-muted-foreground",
  success: "border-success/25 bg-success-bg text-success",
  warning: "border-warning/25 bg-warning-bg text-warning",
  danger: "border-danger/25 bg-danger-bg text-danger",
  brand: "border-brand-200 bg-brand-50 text-brand-700",
  // Not measured, not checked, not connected: a dashed outline, never a fill.
  gap: "border-dashed border-line-strong bg-transparent text-muted-foreground",
};

/**
 * The one pill: a short state ("Connected", "Not measured", "Done"). Inter 12px
 * in sentence case; put numbers, domains and queries in <Data> or font-data.
 */
export function Pill({
  tone = "neutral",
  title,
  className,
  children,
}: {
  tone?: PillTone;
  title?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-0.5 text-caption font-medium whitespace-nowrap",
        TONE[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
