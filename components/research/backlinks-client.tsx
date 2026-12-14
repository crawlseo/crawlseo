"use client";

import { useState } from "react";
import { ScrollRegion } from "@/components/ui/scroll-region";
import { AlertIcon, LinkIcon, LoaderCircleIcon, RefreshIcon } from "@/components/icons";
import Link from "next/link";
import { Banner } from "@/components/ui/banner";
import { buttonVariants } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";

type BacklinkItem = {
  referringDomain: string;
  sourceUrl: string;
  targetUrl: string;
  anchorText: string;
  dofollow: boolean;
  firstSeen: string | null;
  lastSeen: string | null;
};

type BacklinksOverview = {
  totalBacklinks: number;
  referringDomains: number;
  referringIps?: number;
  dofollow: number;
  nofollow: number;
};

/** A link from one of the site's own pages to another site. Not a backlink. */
type OutboundLink = { sourceUrl: string; targetUrl: string; anchorText: string };

type Outbound = { crawled: boolean; outboundLinks: OutboundLink[] };

/**
 * What the Backlinks screen shows after a load. Three outcomes that must
 * never look alike: no provider connected (we know nothing), the request
 * failed (we know nothing), and the provider answered (an empty list then
 * means it has no backlinks for the domain).
 */
export type BacklinksView =
  | ({ kind: "not-connected" } & Outbound)
  | ({ kind: "failed"; message: string } & Outbound)
  | ({ kind: "loaded"; overview: BacklinksOverview; backlinks: BacklinkItem[] } & Outbound);

type BacklinksResponse = {
  source?: string;
  overview?: BacklinksOverview | null;
  backlinks?: BacklinkItem[];
  crawled?: boolean;
  outboundLinks?: OutboundLink[];
  error?: string;
};

/** The view for an HTTP status and the JSON body (null when the body was not JSON). */
export function backlinksView(status: number, data: BacklinksResponse | null): BacklinksView {
  const outbound: Outbound = {
    crawled: data?.crawled ?? false,
    outboundLinks: Array.isArray(data?.outboundLinks) ? data.outboundLinks : [],
  };
  if (status < 200 || status >= 300 || !data) {
    return { kind: "failed", message: data?.error || `The request failed (HTTP ${status}).`, ...outbound };
  }
  if (data.source === "none") return { kind: "not-connected", ...outbound };
  if (data.source === "dataforseo" && data.overview && Array.isArray(data.backlinks)) {
    return { kind: "loaded", overview: data.overview, backlinks: data.backlinks, ...outbound };
  }
  return { kind: "failed", message: "The response had no backlink data.", ...outbound };
}

export function BacklinksClient({
  siteId,
  hasDataForSEO,
}: {
  siteId: string;
  domain: string;
  hasDataForSEO: boolean;
}) {
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<BacklinksView | null>(null);

  async function handleLoad() {
    setLoading(true);
    try {
      const res = await fetch(`/api/sites/${siteId}/backlinks`);
      const data = (await res.json().catch(() => null)) as BacklinksResponse | null;
      setView(backlinksView(res.status, data));
    } catch {
      setView(backlinksView(0, { error: "Could not reach the server. Check your connection and try again." }));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {!hasDataForSEO && <NotConnectedNotice />}

      <button
        type="button"
        onClick={handleLoad}
        disabled={loading}
        className={buttonVariants()}
      >
        {loading ? (
          <LoaderCircleIcon className="animate-spin" />
        ) : view ? (
          <RefreshIcon />
        ) : (
          <LinkIcon />
        )}
        {view ? "Refresh" : hasDataForSEO ? "Load backlinks" : "Load outbound links"}
      </button>

      {/* Always in the page, so the line put in it after a load is announced. */}
      <p role="status" className="sr-only">
        {view ? backlinksSummary(view) : null}
      </p>

      {view && <BacklinksResult view={view} showNotice={hasDataForSEO} />}
    </div>
  );
}

function NotConnectedNotice() {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning-bg p-4">
      <AlertIcon className="mt-0.5 shrink-0 text-warning" />
      <div className="text-sm">
        <p className="font-medium text-text-strong">No backlink provider connected</p>
        <p className="mt-0.5 text-muted-foreground">
          A crawl of your own site cannot see who links to it. Add a DataForSEO API key in{" "}
          <Link href="/settings?connect=dataforseo#connections" className="text-link">
            Settings
          </Link>{" "}
          to see backlinks, referring domains and anchor text.
        </p>
      </div>
    </div>
  );
}

/** One line a screen reader announces after a load. Null for a failure, which the alert box announces. */
export function backlinksSummary(view: BacklinksView): string | null {
  if (view.kind === "failed") return null;
  if (view.kind === "not-connected") return "No backlink provider connected. Outbound links from your pages are listed below.";
  const n = view.backlinks.length;
  return n === 0 ? "No backlinks found." : `${n} backlink${n === 1 ? "" : "s"} loaded.`;
}

/** The outcome of a load: backlinks (or why there are none), then the outbound links from the crawl. */
export function BacklinksResult({ view, showNotice = true }: { view: BacklinksView; showNotice?: boolean }) {
  return (
    <div className="space-y-6">
      <div className="space-y-6">
        {view.kind === "failed" && (
          <Banner tone="danger" role="alert">
            <span className="font-medium">Backlinks could not be loaded.</span> {view.message}
          </Banner>
        )}

        {view.kind === "not-connected" && showNotice && <NotConnectedNotice />}

        {view.kind === "loaded" && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatCard label="Total backlinks" value={view.overview.totalBacklinks.toLocaleString()} />
              <StatCard label="Referring domains" value={view.overview.referringDomains.toLocaleString()} />
              <StatCard label="Dofollow" value={view.overview.dofollow.toLocaleString()} />
              <StatCard label="Nofollow" value={view.overview.nofollow.toLocaleString()} />
            </div>
            {view.backlinks.length > 0 ? (
              <BacklinksTable backlinks={view.backlinks} />
            ) : (
              <div className="panel flex flex-col items-center py-12 text-center">
                <LinkIcon size={32} className="text-text-faint" />
                <p className="mt-3 font-medium text-text-strong">No backlinks found</p>
                <p className="mt-1 text-sm text-muted-foreground">DataForSEO has no backlinks for this domain.</p>
              </div>
            )}
          </>
        )}
      </div>

      <OutboundLinks crawled={view.crawled} links={view.outboundLinks} />
    </div>
  );
}

function BacklinksTable({ backlinks }: { backlinks: BacklinkItem[] }) {
  return (
    <div className="panel overflow-hidden">
      <ScrollRegion label="Backlinks table">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left">
              <th className="px-4 py-3 font-medium text-muted-foreground">Referring Domain</th>
              <th className="px-4 py-3 font-medium text-muted-foreground">Target URL</th>
              <th className="px-4 py-3 font-medium text-muted-foreground">Anchor Text</th>
              <th className="px-4 py-3 text-right font-medium text-muted-foreground">Type</th>
            </tr>
          </thead>
          <tbody>
            {backlinks.map((link, i) => (
              <tr
                key={`${link.sourceUrl}-${i}`}
                className="border-b border-border transition-colors hover:bg-surface-hover"
              >
                <td className="max-w-[200px] px-4 py-3">
                  <span className="block truncate font-medium text-text-strong">
                    {link.referringDomain || hostname(link.sourceUrl)}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{link.sourceUrl}</span>
                </td>
                <td className="max-w-[200px] px-4 py-3">
                  <span className="block truncate text-foreground">{link.targetUrl}</span>
                </td>
                <td className="max-w-[150px] px-4 py-3">
                  <span className="block truncate text-muted-foreground">{link.anchorText || "n/a"}</span>
                </td>
                <td className="px-4 py-3 text-right">
                  <Pill tone={link.dofollow ? "success" : "muted"}>{link.dofollow ? "Dofollow" : "Nofollow"}</Pill>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <div className="border-t border-border bg-bg-soft px-4 py-2 text-xs text-muted-foreground">
        {backlinks.length} backlink{backlinks.length !== 1 ? "s" : ""} via DataForSEO
      </div>
    </div>
  );
}

function OutboundLinks({ crawled, links }: { crawled: boolean; links: OutboundLink[] }) {
  return (
    <section aria-labelledby="outbound-links-heading" className="space-y-2">
      <h2 id="outbound-links-heading" className="text-sm font-medium text-text-strong">
        Outbound links from your pages
      </h2>
      <p className="text-sm text-muted-foreground">
        Links your own pages make to other sites, found by the latest crawl. These are not backlinks.
      </p>
      {!crawled ? (
        <p className="text-sm text-muted-foreground">No completed crawl yet. Run a crawl to list them.</p>
      ) : links.length === 0 ? (
        <p className="text-sm text-muted-foreground">The latest crawl found no links to other sites.</p>
      ) : (
        <div className="panel overflow-hidden">
          <ScrollRegion label="Outbound links table">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="px-4 py-3 font-medium text-muted-foreground">Your page</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">Links to</th>
                  <th className="px-4 py-3 font-medium text-muted-foreground">Anchor text</th>
                </tr>
              </thead>
              <tbody>
                {links.map((link, i) => (
                  <tr key={`${link.sourceUrl}-${link.targetUrl}-${i}`} className="border-b border-border">
                    <td className="max-w-[240px] px-4 py-3">
                      <span className="block truncate text-foreground">{link.sourceUrl}</span>
                    </td>
                    <td className="max-w-[240px] px-4 py-3">
                      <span className="block truncate text-foreground">{link.targetUrl}</span>
                    </td>
                    <td className="max-w-[150px] px-4 py-3">
                      <span className="block truncate text-muted-foreground">{link.anchorText || "n/a"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
          <div className="border-t border-border bg-bg-soft px-4 py-2 text-xs text-muted-foreground">
            {links.length} outbound link{links.length !== 1 ? "s" : ""} from the latest crawl
          </div>
        </div>
      )}
    </section>
  );
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel px-4 py-3">
      <p className="mono-label text-[11px] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 font-data text-xl font-medium text-text-strong">
        {value}
      </p>
    </div>
  );
}
