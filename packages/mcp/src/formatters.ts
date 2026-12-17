/**
 * LLM-optimized text formatters for MCP tool responses: compact text tables
 * with aligned columns, from the JSON the /api/v1 API returns.
 */

export function formatTable(headers: string[], rows: string[][]): string {
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length))
  );

  const pad = (s: string, w: number) => s + " ".repeat(Math.max(0, w - s.length));
  const sep = widths.map((w) => "-".repeat(w)).join(" | ");

  const headerLine = headers.map((h, i) => pad(h, widths[i])).join(" | ");
  const dataLines = rows.map((row) =>
    row.map((cell, i) => pad(cell, widths[i])).join(" | ")
  );

  return [headerLine, sep, ...dataLines].join("\n");
}

// Input shapes: only the fields each formatter reads.

type SearchRow = { clicks: number; impressions: number; position: number; ctr: number };

type VitalsRow = {
  date: Date | string;
  device: string;
  perfScore: number | null;
  lcp: number | null;
  cls: number | null;
  inp: number | null;
  ttfb: number | null;
};

type CrawlRow = {
  id: string;
  status: string;
  startedAt: Date | string | null;
  finishedAt: Date | string | null;
  pagesFound: number;
  issuesFound: number;
  healthScore: number | null;
  error?: string | null;
};

type Period = { startDate: string; endDate: string };

type SiteOverview = {
  id: string;
  domain: string;
  gscProperty?: string | null;
  metricsDays?: number;
  metrics?: {
    current: { clicks: number; impressions: number; avgPosition: number; avgCtr: number; uniqueKeywords: number };
    deltas: { clicks: number; impressions: number; avgPosition: number; avgCtr: number };
    /** Since crawlseo 0.4.x: whether the period before is covered well enough to compare. */
    comparison?: "delta" | "no-previous" | "new-traffic" | "current-incomplete";
    partial?: boolean;
  } | null;
  latestCrawl?: CrawlRow | null;
  latestVitals?: VitalsRow | null;
};

type Opportunities = {
  summary: { strikingDistance: number; lowCtr: number; contentDecay: number; cannibalization: number };
  feed?: { type: string; severity: string; title?: string | null; detail?: string | null }[];
};

function num(n: number): string {
  return n.toLocaleString("en-US");
}

function pct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

function pos(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "-";
  return n.toFixed(1);
}

function minute(d: Date | string | null | undefined): string {
  return d ? new Date(d).toISOString().slice(0, 16).replace("T", " ") : "-";
}

function period(p: Period): string {
  return `${p.startDate} to ${p.endDate}`;
}

export function formatSiteOverview(site: SiteOverview): string {
  const lines: string[] = [];
  lines.push(`Site: ${site.domain}`);
  lines.push(`ID: ${site.id}`);
  if (site.gscProperty) lines.push(`GSC Property: ${site.gscProperty}`);
  lines.push("");

  if (site.metrics) {
    const m = site.metrics;
    lines.push(`-- Last ${site.metricsDays ?? 28} days vs the ${site.metricsDays ?? 28} days before --`);
    // An older server sends no comparison: its deltas are shown as before.
    const note =
      m.comparison === "no-previous"
        ? "no previous period yet"
        : m.comparison === "new-traffic"
          ? "new traffic"
          : m.comparison === "current-incomplete"
            ? "latest days not in yet"
            : null;
    const change = (value: string) => `(${note ?? value})`;
    lines.push(`Clicks:      ${num(m.current.clicks)} ${change(`${m.deltas.clicks > 0 ? "+" : ""}${m.deltas.clicks}%`)}`);
    lines.push(`Impressions: ${num(m.current.impressions)} ${change(`${m.deltas.impressions > 0 ? "+" : ""}${m.deltas.impressions}%`)}`);
    lines.push(`Avg Position: ${pos(m.current.avgPosition)} ${change(`${m.deltas.avgPosition > 0 ? "+" : ""}${m.deltas.avgPosition.toFixed(1)} improvement`)}`);
    lines.push(`Avg CTR:     ${pct(m.current.avgCtr)} ${change(`${m.deltas.avgCtr > 0 ? "+" : ""}${m.deltas.avgCtr}%`)}`);
    if (m.partial) lines.push("Partial data: totals add up stored pages until the next sync imports Google's property totals.");
    lines.push(`Keywords:    ${num(m.current.uniqueKeywords)}`);
  }

  if (site.latestCrawl) {
    const c = site.latestCrawl;
    lines.push("");
    lines.push("-- Latest Crawl --");
    lines.push(`ID: ${c.id}`);
    lines.push(`Status: ${c.status}  |  Health: ${c.healthScore ?? "-"}/100`);
    if (c.status === "FAILED" && c.error) lines.push(`Error: ${c.error}`);
    lines.push(`Pages: ${num(c.pagesFound)}  |  Issues: ${num(c.issuesFound)}`);
    if (c.finishedAt) lines.push(`Finished: ${minute(c.finishedAt)}`);
  }

  if (site.latestVitals) {
    const v = site.latestVitals;
    lines.push("");
    lines.push("-- Latest Vitals --");
    lines.push(`Perf Score: ${v.perfScore ?? "-"}/100  |  Device: ${v.device}`);
    if (v.lcp != null) lines.push(`LCP: ${v.lcp.toFixed(2)}s`);
    if (v.cls != null) lines.push(`CLS: ${v.cls.toFixed(3)}`);
    if (v.inp != null) lines.push(`INP: ${v.inp.toFixed(0)}ms`);
    if (v.ttfb != null) lines.push(`TTFB: ${v.ttfb.toFixed(2)}s`);
  }

  return lines.join("\n");
}

export function formatKeywords(keywords: (SearchRow & { query: string })[], p: Period): string {
  if (keywords.length === 0) return `No keywords found for ${period(p)}.`;

  const headers = ["Keyword", "Clicks", "Impressions", "Position", "CTR"];
  const rows = keywords.map((k) => [
    k.query.length > 50 ? k.query.slice(0, 47) + "..." : k.query,
    num(k.clicks),
    num(k.impressions),
    pos(k.position),
    pct(k.ctr),
  ]);

  return `Top ${keywords.length} keywords, ${period(p)}:\n\n` + formatTable(headers, rows);
}

export function formatPages(pages: (SearchRow & { url: string })[], p: Period): string {
  if (pages.length === 0) return `No pages found for ${period(p)}.`;

  const headers = ["URL", "Clicks", "Impressions", "Position", "CTR"];
  const rows = pages.map((p) => {
    let url = p.url;
    try {
      url = new URL(p.url).pathname;
    } catch {}
    if (url.length > 60) url = url.slice(0, 57) + "...";
    return [url, num(p.clicks), num(p.impressions), pos(p.position), pct(p.ctr)];
  });

  return `Top ${pages.length} pages, ${period(p)}:\n\n` + formatTable(headers, rows);
}

export function formatTraffic(traffic: { date: string; clicks: number; impressions: number }[], p: Period): string {
  if (traffic.length === 0) return `No traffic data found for ${period(p)}.`;

  const headers = ["Date", "Clicks", "Impressions"];
  const rows = traffic.map((t) => [t.date, num(t.clicks), num(t.impressions)]);

  const totalClicks = traffic.reduce((s, t) => s + t.clicks, 0);
  const totalImpressions = traffic.reduce((s, t) => s + t.impressions, 0);

  return (
    `Daily traffic, ${period(p)} (${traffic.length} days with data):\n` +
    `Total: ${num(totalClicks)} clicks, ${num(totalImpressions)} impressions\n\n` +
    formatTable(headers, rows)
  );
}

export function formatCrawls(crawls: CrawlRow[]): string {
  if (crawls.length === 0) return "No crawls yet.";

  const headers = ["Crawl ID", "Status", "Started", "Finished", "Pages", "Issues", "Health"];
  const rows = crawls.map((c) => [
    c.id,
    c.status,
    minute(c.startedAt),
    minute(c.finishedAt),
    num(c.pagesFound),
    num(c.issuesFound),
    c.healthScore != null ? `${c.healthScore}/100` : "-",
  ]);
  const failed = crawls.filter((c) => c.status === "FAILED" && c.error).map((c) => `${c.id}: ${c.error}`);

  return `${crawls.length} crawl(s), newest first:\n\n` + formatTable(headers, rows) + (failed.length ? `\n\nFailed:\n${failed.join("\n")}` : "");
}

export function formatCrawlIssues(result: {
  crawl: CrawlRow;
  total: number;
  bySeverity: Record<string, number>;
  /** Absent from instances that predate noindex handling (#105). */
  noindexPages?: number;
  /** Set when most fetched pages are noindex; absent from instances before 0.3.5. */
  noindexWarning?: { message: string } | null;
  issues: { severity: string; type: string; url: string; message: string }[];
}): string {
  const { crawl, total, bySeverity, noindexPages, noindexWarning, issues } = result;
  const noindex =
    (noindexWarning?.message ? `WARNING: ${noindexWarning.message} The health score leaves them out.\n` : "") +
    (noindexPages ? `${num(noindexPages)} noindex pages crawled but not scored (no issues, not in the health score)\n` : "");
  const head =
    `Crawl ${crawl.id} (${crawl.status}, finished ${minute(crawl.finishedAt)}, health ${crawl.healthScore ?? "-"}/100)\n` +
    `${num(total)} issues: ${num(bySeverity.CRITICAL ?? 0)} critical, ${num(bySeverity.WARNING ?? 0)} warning, ${num(bySeverity.INFO ?? 0)} info\n` +
    noindex +
    "\n";
  if (issues.length === 0) return head + "No crawl issues found.";

  const headers = ["Severity", "Type", "URL", "Message"];
  const rows = issues.map((i) => [
    i.severity,
    i.type,
    i.url.length > 40 ? i.url.slice(0, 37) + "..." : i.url,
    i.message.length > 50 ? i.message.slice(0, 47) + "..." : i.message,
  ]);

  return head + `Showing ${issues.length}:\n\n` + formatTable(headers, rows);
}

export function formatVitals(vitals: VitalsRow[]): string {
  if (vitals.length === 0) return "No vitals reports found.";

  const headers = ["Date", "Device", "Perf", "LCP", "CLS", "INP", "TTFB"];
  const rows = vitals.map((v) => [
    new Date(v.date).toISOString().slice(0, 10),
    v.device,
    v.perfScore != null ? String(v.perfScore) : "-",
    v.lcp != null ? `${v.lcp.toFixed(2)}s` : "-",
    v.cls != null ? v.cls.toFixed(3) : "-",
    v.inp != null ? `${v.inp.toFixed(0)}ms` : "-",
    v.ttfb != null ? `${v.ttfb.toFixed(2)}s` : "-",
  ]);

  return `${vitals.length} vitals reports:\n\n` + formatTable(headers, rows);
}

export function formatOpportunities(opportunities: Opportunities): string {
  const lines: string[] = [];
  const s = opportunities.summary;

  lines.push("SEO Opportunities Summary");
  lines.push(`Striking distance: ${s.strikingDistance} | Low CTR: ${s.lowCtr} | Content decay: ${s.contentDecay} | Cannibalization: ${s.cannibalization}`);
  lines.push("");

  if (opportunities.feed && opportunities.feed.length > 0) {
    const headers = ["Type", "Severity", "Title", "Detail"];
    const rows = opportunities.feed.map((o) => [
      o.type,
      o.severity,
      (o.title || "").length > 35 ? (o.title || "").slice(0, 32) + "..." : o.title || "",
      (o.detail || "").length > 55 ? (o.detail || "").slice(0, 52) + "..." : o.detail || "",
    ]);
    lines.push(formatTable(headers, rows));
  } else {
    lines.push("No actionable opportunities found.");
  }

  return lines.join("\n");
}

// Bing Webmaster Tools. Counters Bing did not report are null and read "-".

type BingDay = {
  date: string;
  clicks: number | null;
  impressions: number | null;
  crawledPages: number | null;
  inIndex: number | null;
  crawlErrors: number | null;
};

type BingSearchRow = { clicks: number | null; impressions: number | null; position: number | null; weeks: number };

type BingPeriod = Period & { bingSite: string };

function maybe(n: number | null): string {
  return n === null ? "-" : num(n);
}

function sum(values: (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null);
  return known.length ? known.reduce((s, v) => s + v, 0) : null;
}

export function formatBingTraffic(days: BingDay[], p: BingPeriod): string {
  if (days.length === 0) return `No Bing data found for ${period(p)} (${p.bingSite}).`;

  const headers = ["Date", "Clicks", "Impressions", "Crawled", "In index", "Crawl errors"];
  const rows = days.map((d) => [d.date, maybe(d.clicks), maybe(d.impressions), maybe(d.crawledPages), maybe(d.inIndex), maybe(d.crawlErrors)]);

  return (
    `Bing daily traffic and crawling, ${p.bingSite}, ${period(p)} (${days.length} days with data):\n` +
    `Total: ${maybe(sum(days.map((d) => d.clicks)))} clicks, ${maybe(sum(days.map((d) => d.impressions)))} impressions, ` +
    `${maybe(sum(days.map((d) => d.crawledPages)))} pages crawled\n` +
    `In index and crawl errors are Bing's count on that day, not a daily total.\n\n` +
    formatTable(headers, rows)
  );
}

function bingSearchTable(label: string, rows: (BingSearchRow & { name: string })[], p: BingPeriod): string {
  if (rows.length === 0) return `No Bing ${label} found for ${period(p)} (${p.bingSite}).`;

  const headers = [label === "keywords" ? "Keyword" : "URL", "Clicks", "Impressions", "Position", "Weeks"];
  const body = rows.map((r) => [
    r.name.length > 60 ? r.name.slice(0, 57) + "..." : r.name,
    maybe(r.clicks),
    maybe(r.impressions),
    r.position === null ? "-" : pos(r.position),
    String(r.weeks),
  ]);

  return (
    `Top ${rows.length} Bing ${label}, ${p.bingSite}, weeks ending ${period(p)}:\n` +
    `Bing reports queries and pages by week; position is weighted by impressions.\n\n` +
    formatTable(headers, body)
  );
}

export function formatBingKeywords(keywords: (BingSearchRow & { query: string })[], p: BingPeriod): string {
  return bingSearchTable("keywords", keywords.map((k) => ({ ...k, name: k.query })), p);
}

export function formatBingPages(pages: (BingSearchRow & { url: string })[], p: BingPeriod): string {
  return bingSearchTable("pages", pages.map((r) => ({ ...r, name: r.url })), p);
}


type SavedKeyword = {
  query: string;
  notes: string | null;
  savedAt: string;
  clicks: number | null;
  impressions: number | null;
  position: number | null;
  ctr: number | null;
};

export function formatSavedKeywords(saved: SavedKeyword[], p: Period): string {
  if (saved.length === 0) return "No saved keywords for this site.";

  const headers = ["Keyword", "Clicks", "Impressions", "Position", "CTR", "Saved", "Notes"];
  const rows = saved.map((k) => [
    k.query.length > 50 ? k.query.slice(0, 47) + "..." : k.query,
    k.clicks === null ? "-" : num(k.clicks),
    k.impressions === null ? "-" : num(k.impressions),
    k.position === null ? "-" : pos(k.position),
    k.ctr === null ? "-" : pct(k.ctr),
    k.savedAt.slice(0, 10),
    k.notes ? (k.notes.length > 40 ? k.notes.slice(0, 37) + "..." : k.notes) : "",
  ]);
  const noData = saved.filter((k) => k.impressions === null).length;

  return (
    `${saved.length} saved keywords, Search Console totals for ${period(p)}:\n` +
    (noData ? `${noData} had no Search Console data in this period ("-").\n` : "") +
    "\n" +
    formatTable(headers, rows)
  );
}


type UrlInspection = {
  url: string;
  inspectionResultLink: string | null;
  verdict: string | null;
  coverageState: string | null;
  robotsTxtState: string | null;
  indexingState: string | null;
  lastCrawlTime: string | null;
  pageFetchState: string | null;
  crawledAs: string | null;
  googleCanonical: string | null;
  userCanonical: string | null;
  sitemap: string[];
  referringUrls: string[];
};

function firstFew(label: string, urls: string[]): string {
  if (urls.length === 0) return `${label}: none`;
  const shown = urls.slice(0, 3).join(", ");
  return `${label} (${urls.length}): ${shown}${urls.length > 3 ? ", ..." : ""}`;
}

export function formatUrlInspection(r: UrlInspection): string {
  const v = (s: string | null) => s ?? "-";
  const lines = [
    `Google URL Inspection of ${r.url} (live):`,
    `Verdict: ${v(r.verdict)}  |  Coverage: ${v(r.coverageState)}`,
    `Last crawl: ${r.lastCrawlTime ? `${minute(r.lastCrawlTime)} UTC` : "never"}  |  Crawled as: ${v(r.crawledAs)}`,
    `Page fetch: ${v(r.pageFetchState)}  |  robots.txt: ${v(r.robotsTxtState)}  |  Indexing: ${v(r.indexingState)}`,
    `Google canonical: ${v(r.googleCanonical)}`,
    `User canonical: ${v(r.userCanonical)}`,
  ];
  if (r.googleCanonical && r.userCanonical && r.googleCanonical !== r.userCanonical) {
    lines.push("WARNING: Google chose a different canonical than the one the page declares.");
  }
  lines.push(firstFew("Sitemaps", r.sitemap), firstFew("Referring URLs", r.referringUrls));
  if (r.inspectionResultLink) lines.push(`Search Console: ${r.inspectionResultLink}`);
  return lines.join("\n");
}

type IndexStatusRow = {
  url: string;
  verdict: string | null;
  coverageState: string | null;
  lastCrawlTime: string | null;
  googleCanonical: string | null;
  userCanonical: string | null;
  inspectedAt: string;
  stateSince: string;
};

type IndexStatus = {
  counts: { indexed: number; notIndexed: number; unknown: number };
  lastInspectedAt: string | null;
  rows: IndexStatusRow[];
  changes: { url: string; fromVerdict: string | null; fromCoverageState: string | null; toVerdict: string | null; toCoverageState: string | null; observedAt: string }[];
};

const indexState = (verdict: string | null) => (verdict === null ? "unknown" : verdict === "PASS" ? "indexed" : "not indexed");
const clip = (s: string) => (s.length > 60 ? s.slice(0, 57) + "..." : s);

export function formatIndexStatus(r: IndexStatus): string {
  const { indexed, notIndexed, unknown } = r.counts;
  if (!r.lastInspectedAt) {
    return "No index status stored for this site yet. The scheduled check needs a Search Console property and a finished crawl; inspect_url checks one page live.";
  }

  const headers = ["URL", "State", "Reason", "Last crawl", "Canonical", "In this state since"];
  const rows = r.rows.map((u) => [
    clip(u.url),
    indexState(u.verdict),
    u.coverageState ?? "-",
    u.lastCrawlTime ? minute(u.lastCrawlTime).slice(0, 10) : "never",
    u.googleCanonical && u.userCanonical && u.googleCanonical !== u.userCanonical ? "differs" : "-",
    u.stateSince.slice(0, 10),
  ]);
  const lines = [
    `Google index status, as stored by the scheduled check (last inspection ${minute(r.lastInspectedAt)} UTC). inspect_url is the live check.`,
    `Indexed: ${num(indexed)}  |  Not indexed: ${num(notIndexed)}  |  Unknown: ${num(unknown)}`,
    "",
    r.rows.length ? formatTable(headers, rows) : "No URLs in this state.",
  ];
  if (r.changes.length) {
    const change = (c: IndexStatus["changes"][number]) =>
      `${c.observedAt.slice(0, 10)}  ${clip(c.url)}  ${c.fromVerdict ? `${indexState(c.fromVerdict)} (${c.fromCoverageState ?? "-"})` : "unknown"} -> ${indexState(c.toVerdict)} (${c.toCoverageState ?? "-"})`;
    lines.push("", `Recent changes (${r.changes.length}):`, ...r.changes.map(change));
  }
  return lines.join("\n");
}

type PageTagsResult = {
  crawl: CrawlRow;
  filter: string | null;
  summary: {
    checked: boolean;
    pages: number;
    structuredData: {
      withSchema: number;
      withoutSchema: number;
      invalidJsonLd: number;
      incompleteSchema: number;
      byType: { type: string; pages: number }[];
      homeHasIdentity: boolean | null;
    };
    social: {
      missingOg: number;
      missingOgImage: number;
      brokenOgImage: number;
      ogImageNotChecked: number;
      missingTwitterCard: number;
    };
  };
  matching: number;
  pages: {
    url: string;
    checked: boolean;
    counted: boolean;
    schemaTypes: string[];
    jsonLdErrors: unknown[];
    incompleteSchema: { type: string; missing: string[] }[];
    missingOg: string[];
    ogImage: string | null;
    ogImageState: string;
    ogImageNote: string | null;
    twitterCard: string | null;
  }[];
};

/** What one page lacks, in a few words, or "OK". */
function pageTagProblems(p: PageTagsResult["pages"][number]): string {
  if (!p.counted) return "not counted (noindex or not a 2xx page)";
  const problems = [
    ...(p.jsonLdErrors.length ? [`${p.jsonLdErrors.length} JSON-LD block(s) do not parse`] : []),
    ...p.incompleteSchema.map((e) => `${e.type} missing ${e.missing.join(", ")}`),
    ...p.missingOg.map((name) => `no ${name}`),
    ...(p.ogImageState === "broken" ? [`og:image ${p.ogImageNote ?? "not usable"}`] : []),
    ...(p.twitterCard ? [] : ["no twitter:card"]),
  ];
  return problems.length ? problems.join("; ") : "OK";
}

export function formatPageTags(r: PageTagsResult): string {
  const { crawl, summary: s } = r;
  const head = `Crawl ${crawl.id} (${crawl.status}, finished ${minute(crawl.finishedAt)})\n`;
  if (!s.checked) {
    return head + "This crawl ran before structured data and social tags were read. Run a new crawl in crawlseo to see them.";
  }
  const sd = s.structuredData;
  const types = sd.byType.length ? sd.byType.map((t) => `${t.type} ${num(t.pages)}`).join(", ") : "none";
  const home =
    sd.homeHasIdentity === null ? "not crawled" : sd.homeHasIdentity ? "has Organization or WebSite schema" : "has NO Organization or WebSite schema";
  const summary =
    `${num(s.pages)} pages counted (fetched and indexable; noindex and broken pages are not counted)\n` +
    `Structured data: ${num(sd.withSchema)} with schema, ${num(sd.withoutSchema)} without, ${num(sd.invalidJsonLd)} with invalid JSON-LD, ${num(sd.incompleteSchema)} missing required basics\n` +
    `Schema types (pages): ${types}\n` +
    `Home page: ${home}\n` +
    `Social tags: ${num(s.social.missingOg)} missing og:title, og:description or og:image (${num(s.social.missingOgImage)} without og:image), ` +
    `${num(s.social.brokenOgImage)} og:image not usable, ${num(s.social.missingTwitterCard)} without twitter:card` +
    (s.social.ogImageNotChecked ? `, ${num(s.social.ogImageNotChecked)} og:image not requested` : "") +
    "\n\n";
  const which = r.filter ? `${num(r.matching)} pages match ${r.filter}` : `${num(r.matching)} pages`;
  if (r.pages.length === 0) return head + summary + `${which}.`;

  const headers = ["URL", "Schema types", "Problems"];
  const rows = r.pages.map((p) => [clip(p.url), p.schemaTypes.join(", ") || "-", pageTagProblems(p)]);
  return head + summary + `${which}, showing ${r.pages.length}:\n\n` + formatTable(headers, rows);
}
