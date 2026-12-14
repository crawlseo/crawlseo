import { getSitePeriodMetrics, formatCompact, formatCtr, type Comparison } from "@/lib/seo-metrics";
import { formatDay, signed } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Stat } from "@/components/ui/stat";

interface MetricsProps {
  siteId: string;
  days?: number;
}

/**
 * The line under a card's value when there is no real change to show.
 * "New traffic" only fits the counts: a position or CTR has nothing before it.
 */
export function comparisonNote(comparison: Comparison, kind: "count" | "ratio"): string | null {
  switch (comparison) {
    case "delta":
      return null;
    case "new-traffic":
      return kind === "count" ? "New traffic" : "No previous period yet";
    case "current-incomplete":
      return "Latest days not in yet";
    case "no-previous":
      return "No previous period yet";
  }
}

/**
 * KPI tile from the Overview board: the shared Stat, with the change under
 * the value. The page meta line already says which two periods are compared,
 * so the delta carries no words beyond its unit. Without a comparable period
 * before it, the tile says so instead of showing a change.
 */
function MetricCard({
  label,
  value,
  delta,
  deltaLabel,
  note,
}: {
  label: string;
  value: string;
  /** Positive is better. */
  delta: number;
  deltaLabel: string;
  note: string | null;
}) {
  const isFlat = !Number.isFinite(delta) || Math.abs(delta) < 0.05;
  const isNew = note === "New traffic";

  return (
    <Stat
      label={label}
      value={value}
      sub={
        <span
          className={cn(
            "block truncate whitespace-nowrap",
            note ? (isNew ? "text-success" : "text-muted-foreground") : "font-data",
            !note && (isFlat ? "text-muted-foreground" : delta > 0 ? "text-success" : "text-danger")
          )}
        >
          {note ?? (isFlat ? "No change" : deltaLabel)}
        </span>
      }
    />
  );
}

export async function DashboardMetrics({ siteId, days = 28 }: MetricsProps) {
  const { current, previous, deltas, comparison, partial, coverage } = await getSitePeriodMetrics(siteId, days);
  // CTR moves in percentage points, not as a percent of itself.
  const ctrPoints = comparison === "delta" ? (current.avgCtr - previous.avgCtr) * 100 : 0;
  const countNote = comparisonNote(comparison, "count");
  const ratioNote = comparisonNote(comparison, "ratio");

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Clicks"
          value={formatCompact(current.clicks)}
          delta={deltas.clicks}
          deltaLabel={`${signed(deltas.clicks)}%`}
          note={countNote}
        />
        <MetricCard
          label="Impressions"
          value={formatCompact(current.impressions)}
          delta={deltas.impressions}
          deltaLabel={`${signed(deltas.impressions)}%`}
          note={countNote}
        />
        <MetricCard
          label="Average position"
          value={current.avgPosition > 0 ? current.avgPosition.toFixed(1) : "n/a"}
          delta={deltas.avgPosition}
          deltaLabel={`${signed(deltas.avgPosition)} places`}
          note={ratioNote}
        />
        <MetricCard
          label="CTR"
          value={formatCtr(current.avgCtr)}
          delta={ctrPoints}
          deltaLabel={`${signed(ctrPoints)} pt`}
          note={ratioNote}
        />
      </div>
      {partial ? (
        <p className="text-caption text-muted-foreground">
          Partial data: these totals add up stored pages and can undercount. The next sync imports Google&apos;s
          property totals.
        </p>
      ) : (
        coverage.current.missingDays > 0 && (
          <p className="text-caption text-muted-foreground">
            {coverage.current.missingDays} of {coverage.current.days} days from {formatDay(coverage.current.startDate)}{" "}
            to {formatDay(coverage.current.endDate)} are not in yet.
          </p>
        )
      )}
    </div>
  );
}
