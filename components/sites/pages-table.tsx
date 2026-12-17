"use client";

import { useDeferredValue, useMemo, useState } from "react";
import {
  PositionBadge,
  MetricTable,
  CtrCell,
  NumCell,
  useTableSort,
  sortRows,
  sortLabel,
  SearchField,
  filterInputClass,
  matchesPosition,
  parseMin,
  POSITION_OPTIONS,
  type MetricHeader,
  type PositionFilter,
} from "@/components/ui/data-table";
import { Pill, type PillTone } from "@/components/ui/pill";
import { formatDay } from "@/lib/format";
import { formatShare, NOT_AVAILABLE_TEXT } from "@/lib/hidden-queries-core";

const HEADERS: MetricHeader[] = [
  { label: "URL", sortKey: "url", defaultDir: "asc" },
  { label: "Position", align: "right", sortKey: "position", defaultDir: "asc" },
  { label: "Clicks", align: "right", sortKey: "clicks" },
  { label: "Impressions", align: "right", sortKey: "impressions" },
  { label: "CTR", align: "right", sortKey: "ctr" },
  { label: "Hidden", align: "right", sortKey: "hiddenShare" },
  { label: "AI clicks", align: "right", sortKey: "aiClicks" },
  { label: "AI impressions", align: "right", sortKey: "aiImpressions" },
];

const INDEX_HEADERS: MetricHeader[] = [
  { label: "Index status", sortKey: "indexRank", defaultDir: "asc" },
  { label: "Last crawl", sortKey: "lastCrawlTime" },
];

/** Google's index status of the URL, as the scheduled check last stored it. */
export type IndexState = "indexed" | "not_indexed" | "dropped" | "unknown";

/** In the order the column sorts in: what needs a look first. */
const INDEX_STATES: Record<IndexState, { label: string; tone: PillTone; rank: number }> = {
  dropped: { label: "Dropped out", tone: "danger", rank: 0 },
  not_indexed: { label: "Not indexed", tone: "warning", rank: 1 },
  unknown: { label: "Unknown", tone: "muted", rank: 2 },
  indexed: { label: "Indexed", tone: "success", rank: 3 },
};

type IndexFilter = "all" | IndexState;

export interface PageRowData {
  url: string;
  /** null: a sitemap URL out of the index, with no Search Console row in the period */
  position: number | null;
  clicks: number | null;
  impressions: number | null;
  ctr: number | null;
  /** Clicks and impressions from AI Overviews and AI Mode in Search; 0 when Google reported none. */
  aiClicks: number;
  aiImpressions: number;
  /**
   * Clicks (and impressions) from queries Search Console keeps private:
   * page rows minus the page's query rows. null: no figure for this page in
   * the period (not available, or no Search Console row).
   */
  hidden: { clicks: number; share: number | null; clamped: boolean; impressions: number | null; impressionShare: number | null } | null;
  /** null: the index status check has not inspected this URL */
  indexState: IndexState | null;
  /** Google's coverageState */
  reason: string | null;
  /** ISO strings, serialized across the RSC boundary */
  lastCrawlTime: string | null;
  stateSince: string | null;
}

function indexTitle(r: PageRowData): string | undefined {
  if (!r.indexState) return undefined;
  const since = r.stateSince ? `, since ${formatDay(r.stateSince, { year: true })}` : "";
  const before = r.indexState === "dropped" ? "Was indexed, now: " : "";
  return `${before}${r.reason ?? "no reason given"}${since}`;
}

const Empty = () => <span className="text-muted-foreground">-</span>;

function hiddenTitle(h: NonNullable<PageRowData["hidden"]>): string {
  const parts = [`${h.clicks.toLocaleString()} clicks from hidden queries`];
  if (h.impressions != null) parts.push(`${h.impressions.toLocaleString()} impressions (${formatShare(h.impressionShare)})`);
  if (h.clamped) parts.push("listed queries add up to more than the page total, shown as 0");
  return parts.join("; ");
}

/** Share first (sorts the column), hidden clicks under it. */
function HiddenCell({ hidden }: { hidden: PageRowData["hidden"] }) {
  if (!hidden) return <Empty />;
  return (
    <span className="inline-flex flex-col items-end whitespace-nowrap leading-tight" title={hiddenTitle(hidden)}>
      <span className="font-data text-text">{formatShare(hidden.share)}</span>
      <span className="font-data text-caption text-muted-foreground">{hidden.clicks.toLocaleString()} clicks</span>
    </span>
  );
}

export function PagesTable({
  rows,
  domain,
  indexChecked,
  hiddenAvailable = true,
}: {
  rows: PageRowData[];
  domain: string;
  /** When the index status check last ran; null hides its columns and filter. */
  indexChecked: string | null;
  /** False: the period's data is not complete, so the Hidden column has no figures. */
  hiddenAvailable?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [position, setPosition] = useState<PositionFilter>("all");
  const [minClicks, setMinClicks] = useState("");
  const [minImpressions, setMinImpressions] = useState("");
  const [indexFilter, setIndexFilter] = useState<IndexFilter>("all");
  const { sort, toggle } = useTableSort({ key: "clicks", dir: "desc" });

  const deferredSearch = useDeferredValue(search.trim().toLowerCase());
  const minClicksNum = parseMin(minClicks);
  const minImpressionsNum = parseMin(minImpressions);

  const headers = indexChecked ? [...HEADERS, ...INDEX_HEADERS] : HEADERS;
  const counts = useMemo(() => {
    const c: Record<IndexState, number> = { dropped: 0, not_indexed: 0, unknown: 0, indexed: 0 };
    for (const r of rows) if (r.indexState) c[r.indexState]++;
    return c;
  }, [rows]);

  const filtered = useMemo(() => {
    const out = rows.filter((p) => {
      if (deferredSearch && !p.url.toLowerCase().includes(deferredSearch)) return false;
      if (position !== "all" && (p.position == null || !matchesPosition(p.position, position))) return false;
      if (minClicksNum != null && (p.clicks ?? 0) < minClicksNum) return false;
      if (minImpressionsNum != null && (p.impressions ?? 0) < minImpressionsNum) return false;
      if (indexFilter !== "all" && p.indexState !== indexFilter) return false;
      return true;
    });
    const ranked = out.map((p) => ({
      ...p,
      indexRank: p.indexState ? INDEX_STATES[p.indexState].rank : null,
      hiddenShare: p.hidden?.share ?? null,
    }));
    return sortRows(ranked, sort);
  }, [rows, deferredSearch, position, minClicksNum, minImpressionsNum, indexFilter, sort]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <SearchField value={search} onChange={setSearch} placeholder="Filter by URL..." />

        <label className="flex flex-col gap-1">
          <span className="text-caption font-medium text-muted-foreground">
            Position
          </span>
          <select
            value={position}
            onChange={(e) => setPosition(e.target.value as PositionFilter)}
            className={`${filterInputClass} pr-8`}
          >
            {POSITION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-caption font-medium text-muted-foreground">
            Min clicks
          </span>
          <input
            type="number"
            min={0}
            value={minClicks}
            onChange={(e) => setMinClicks(e.target.value)}
            placeholder="0"
            className={`${filterInputClass} w-24`}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-caption font-medium text-muted-foreground">
            Min impressions
          </span>
          <input
            type="number"
            min={0}
            value={minImpressions}
            onChange={(e) => setMinImpressions(e.target.value)}
            placeholder="0"
            className={`${filterInputClass} w-24`}
          />
        </label>

        {indexChecked && (
          <label className="flex flex-col gap-1">
            <span className="text-caption font-medium text-muted-foreground">
              Index status
            </span>
            <select
              value={indexFilter}
              onChange={(e) => setIndexFilter(e.target.value as IndexFilter)}
              className={`${filterInputClass} pr-8`}
            >
              <option value="all">All</option>
              {(Object.keys(INDEX_STATES) as IndexState[]).map((k) => (
                <option key={k} value={k}>
                  {INDEX_STATES[k].label} ({counts[k]})
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="panel px-4 py-10 text-center">
          <p className="font-medium text-text-strong">No pages match</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Loosen the search or filters.
          </p>
        </div>
      ) : (
        <MetricTable
          label="Pages table"
          sort={sort}
          onSort={toggle}
          headers={headers}
          footer={`Showing ${filtered.length} of ${rows.length} pages · sorted by ${sortLabel(headers, sort)}${indexChecked ? ` · index status checked ${indexChecked}` : ""} · Hidden: share of the page's clicks from queries Search Console keeps private${hiddenAvailable ? "" : `, ${NOT_AVAILABLE_TEXT.toLowerCase()}`}`}
        >
          {filtered.map((page) => {
            const href = page.url.startsWith("http")
              ? page.url
              : `https://${domain}${page.url.startsWith("/") ? "" : "/"}${page.url}`;

            return (
              <tr key={page.url} className="transition-colors hover:bg-surface-hover">
                <td className="max-w-xl px-4 py-[11px]">
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-link break-all font-data text-[12px]"
                  >
                    {page.url}
                  </a>
                </td>
                <td className="px-4 py-[11px] text-right">
                  {page.position == null ? <Empty /> : <PositionBadge position={page.position} />}
                </td>
                <td className="px-4 py-[11px] text-right">
                  {page.clicks == null ? <Empty /> : <NumCell value={page.clicks} />}
                </td>
                <td className="px-4 py-[11px] text-right">
                  {page.impressions == null ? <Empty /> : <NumCell value={page.impressions} />}
                </td>
                <td className="px-4 py-[11px] text-right">
                  {page.ctr == null ? <Empty /> : <CtrCell ctr={page.ctr} />}
                </td>
                <td className="px-4 py-[11px] text-right">
                  <HiddenCell hidden={page.hidden} />
                </td>
                <td className="px-4 py-[11px] text-right">
                  <NumCell value={page.aiClicks} />
                </td>
                <td className="px-4 py-[11px] text-right">
                  <NumCell value={page.aiImpressions} />
                </td>
                {indexChecked && (
                  <>
                    <td className="px-4 py-[11px]">
                      {page.indexState ? (
                        <Pill tone={INDEX_STATES[page.indexState].tone} title={indexTitle(page)}>
                          {INDEX_STATES[page.indexState].label}
                        </Pill>
                      ) : (
                        <Pill tone="gap">Not checked</Pill>
                      )}
                    </td>
                    <td className="px-4 py-[11px] font-data text-[12px] whitespace-nowrap text-muted-foreground">
                      {page.lastCrawlTime ? formatDay(page.lastCrawlTime, { year: true }) : page.indexState ? "Never" : <Empty />}
                    </td>
                  </>
                )}
              </tr>
            );
          })}
        </MetricTable>
      )}
    </div>
  );
}
