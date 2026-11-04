"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { MetricTable, useTableSort, sortRows, sortLabel, type MetricHeader } from "@/components/ui/data-table";
import { formatDay } from "@/lib/format";

const HEADERS: MetricHeader[] = [
  { label: "URL", sortKey: "url", defaultDir: "asc" },
  { label: "State", sortKey: "stateRank", defaultDir: "asc" },
  { label: "Reason", sortKey: "reason", defaultDir: "asc" },
  { label: "Last crawl", sortKey: "lastCrawlTime" },
  { label: "Canonical", sortKey: "canonicalMismatch" },
  { label: "Inspected", sortKey: "inspectedAt" },
  { label: "In this state since", sortKey: "stateSince", defaultDir: "asc" },
];

export interface IndexStatusRowData {
  url: string;
  /** 0 not indexed, 1 unknown, 2 indexed: the order the State column sorts in. */
  stateRank: 0 | 1 | 2;
  /** Google's coverageState */
  reason: string | null;
  /** ISO strings, serialized across the RSC boundary */
  lastCrawlTime: string | null;
  /** Google chose another canonical than the page declares */
  canonicalMismatch: boolean;
  inspectedAt: string;
  stateSince: string;
}

const STATES = [
  { label: "Not indexed", tone: "text-danger" },
  { label: "Unknown", tone: "text-muted-foreground" },
  { label: "Indexed", tone: "text-success" },
] as const;

/** The domain is the same on every row, and would leave no room for what differs. */
function pathOf(url: string) {
  try {
    const u = new URL(url);
    return u.pathname + u.search;
  } catch {
    return url;
  }
}

export function IndexStatusTable({ rows }: { rows: IndexStatusRowData[] }) {
  const { sort, toggle } = useTableSort({ key: "stateRank", dir: "asc" });
  const sorted = useMemo(() => sortRows(rows, sort), [rows, sort]);

  return (
    <MetricTable
      sort={sort}
      onSort={toggle}
      headers={HEADERS}
      footer={`Showing ${rows.length} URLs · sorted by ${sortLabel(HEADERS, sort)}`}
    >
      {sorted.map((r) => (
        <tr key={r.url} className="hover:bg-bg-soft">
          <td className="max-w-xs truncate px-4 py-2.5 font-medium" title={r.url}>
            {pathOf(r.url)}
          </td>
          <td className={cn("px-4 py-2.5", STATES[r.stateRank].tone)}>{STATES[r.stateRank].label}</td>
          <td className="px-4 py-2.5 text-muted-foreground">{r.reason ?? "n/a"}</td>
          <td className="px-4 py-2.5 text-xs text-muted-foreground">
            {r.lastCrawlTime ? formatDay(r.lastCrawlTime, { year: true }) : "Never"}
          </td>
          <td className={cn("px-4 py-2.5", r.canonicalMismatch ? "text-warning" : "text-muted-foreground")}>
            {r.canonicalMismatch ? "Google chose another" : "n/a"}
          </td>
          <td className="px-4 py-2.5 text-xs text-muted-foreground">{formatDay(r.inspectedAt, { year: true })}</td>
          <td className="px-4 py-2.5 text-xs text-muted-foreground">{formatDay(r.stateSince, { year: true })}</td>
        </tr>
      ))}
    </MetricTable>
  );
}
