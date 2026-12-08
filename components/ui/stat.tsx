import { cn } from "@/lib/utils";

/**
 * A number tile: a small label, the value in mono, an optional line under it.
 * `value={null}` is "nothing yet": a dashed tile with a dash, never a zero.
 */
export function Stat({
  label,
  value,
  sub,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode | null;
  sub?: React.ReactNode;
  className?: string;
}) {
  const empty = value === null;
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1 rounded-xl p-card",
        empty ? "border border-dashed border-line-strong" : "border border-border bg-surface-panel",
        className
      )}
    >
      <p className="text-small text-muted-foreground">{label}</p>
      {empty ? (
        <p className="font-data text-stat text-muted-foreground">
          <span aria-hidden>&#8211;</span>
          <span className="sr-only">Nothing yet</span>
        </p>
      ) : (
        <p className="font-data text-stat font-medium text-text-strong">{value}</p>
      )}
      {sub && <div className="text-caption text-muted-foreground">{sub}</div>}
    </div>
  );
}
