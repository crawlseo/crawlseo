import { Card, CardHeader } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { getDateRange } from "@/lib/date-utils";
import {
  formatShare,
  getSiteHidden,
  HIDDEN_EXPLAINER,
  NOT_AVAILABLE_TEXT,
  type BreakdownRow,
  type SiteHidden,
} from "@/lib/hidden-queries";
import { signed } from "@/lib/format";

/** Countries shown in the breakdown. */
const TOP_COUNTRIES = 5;

const DEVICE_LABELS: Record<string, string> = { MOBILE: "Mobile", DESKTOP: "Desktop", TABLET: "Tablet" };

export function deviceLabel(key: string): string {
  return DEVICE_LABELS[key] ?? key.charAt(0) + key.slice(1).toLowerCase();
}

/** Search Console sends ISO 3166-1 alpha-3 codes in lower case ("usa"). */
export function countryLabel(key: string): string {
  return key.toUpperCase();
}

/** The line under the share: its change against the period before, in percentage points. */
export function changeNote(hidden: Pick<SiteHidden, "change" | "previous">): string {
  if (hidden.change === null) {
    return hidden.previous.available ? "No clicks the period before" : "No previous period yet";
  }
  if (Math.abs(hidden.change) < 0.05) return "No change";
  return `${signed(hidden.change)} pt`;
}

function BreakdownTable({ caption, label, rows }: { caption: string; label: string; rows: BreakdownRow[] }) {
  return (
    <table className="w-full text-small">
      <caption className="pb-1 text-left text-caption font-medium text-muted-foreground">{caption}</caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">{label}</th>
          <th scope="col">Hidden clicks</th>
          <th scope="col">Share of clicks</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={3} className="py-1 text-muted-foreground">
              No clicks in this period
            </td>
          </tr>
        ) : (
          rows.map((r) =>
            r.figure.available ? (
              <tr key={r.key} className="border-t border-border-soft">
                <th scope="row" className="py-1 text-left font-normal text-text">
                  {label === "Device" ? deviceLabel(r.key) : countryLabel(r.key)}
                </th>
                <td className="py-1 text-right font-data text-text">{r.figure.hiddenClicks.toLocaleString()}</td>
                <td className="w-16 py-1 text-right font-data text-text-strong">{formatShare(r.figure.share)}</td>
              </tr>
            ) : null
          )
        )}
      </tbody>
    </table>
  );
}

/**
 * Hidden (anonymised) queries over the selected period: the share of clicks
 * from queries Search Console keeps private, the hidden clicks, the change
 * against the period before, and the split by device and top countries.
 * Every figure is exact (lib/hidden-queries.ts); a period without complete
 * data says so instead of showing a number.
 */
export async function HiddenQueriesCard({ siteId, days }: { siteId: string; days: number }) {
  const hidden = await getSiteHidden(siteId, getDateRange(days));
  return <HiddenQueriesView hidden={hidden} />;
}

export function HiddenQueriesView({ hidden }: { hidden: SiteHidden }) {
  const { site } = hidden;
  return (
    <Card aria-labelledby="hidden-queries-title">
      <CardHeader title={<span id="hidden-queries-title">Hidden queries</span>} description={HIDDEN_EXPLAINER} />
      {site.available ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat
              label="Share of clicks"
              value={formatShare(site.share)}
              sub={<span className={hidden.change === null ? undefined : "font-data"}>{changeNote(hidden)}</span>}
            />
            <Stat label="Hidden clicks" value={site.hiddenClicks.toLocaleString()} sub={`of ${site.totalClicks.toLocaleString()} clicks`} />
            <Stat label="Clicks from listed queries" value={site.queryClicks.toLocaleString()} sub="On the Keywords page" />
          </div>
          {site.clamped && (
            <p className="text-caption text-muted-foreground">
              The listed queries add up to more clicks than the total for this period (late or rounded data), so
              hidden clicks are shown as 0.
            </p>
          )}
          {hidden.breakdownAvailable ? (
            <div className="grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
              <BreakdownTable caption="By device" label="Device" rows={hidden.devices} />
              <BreakdownTable caption="Top countries" label="Country" rows={hidden.countries.slice(0, TOP_COUNTRIES)} />
            </div>
          ) : (
            <p className="text-small text-muted-foreground">By device and country: {NOT_AVAILABLE_TEXT}.</p>
          )}
        </>
      ) : (
        <div className="rounded-lg border border-dashed border-line-strong px-4 py-3">
          <p className="font-medium text-text-strong">{NOT_AVAILABLE_TEXT}</p>
          <p className="mt-0.5 text-small text-muted-foreground">
            Some days of this period were not synced in full yet. Rows that failed to sync would look hidden, so
            no share is shown until the sync has them.
          </p>
        </div>
      )}
      <p className="text-caption text-muted-foreground">
        Exact figures from Search Console: totals without the query dimension minus the sum of listed queries. Which
        queries are hidden cannot be seen by any tool.
      </p>
    </Card>
  );
}
