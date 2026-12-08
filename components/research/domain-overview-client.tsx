"use client";

import { useState } from "react";
import { AlertIcon, ArrowLeftRightIcon, GlobeIcon, LoaderCircleIcon, SearchIcon } from "@/components/icons";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { MarketLabel } from "@/components/research/market-label";
import type { MarketSummary } from "@/lib/dataforseo/market";

type DomainData = {
  source: string;
  domain: string;
  /** The market of the organic numbers; null when they did not come from DataForSEO. */
  market?: MarketSummary | null;
  overview: {
    organicKeywords: number;
    organicTraffic: number;
    organicCost: number | null;
    backlinks: number | null;
    referringDomains: number | null;
  } | null;
  backlinks: {
    totalBacklinks: number;
    referringDomains: number;
    dofollow: number;
    nofollow: number;
  } | null;
  metrics?: {
    current: { clicks: number; impressions: number; avgPosition: number };
    previous: { clicks: number; impressions: number; avgPosition: number };
    deltas: { clicks: number; impressions: number; avgPosition: number };
  };
};

export function DomainOverviewClient({
  siteId,
  domain,
  hasDataForSEO,
  market,
}: {
  siteId: string;
  domain: string;
  hasDataForSEO: boolean;
  /** The site's market: both domains are measured in it. */
  market: MarketSummary;
}) {
  const [ownData, setOwnData] = useState<DomainData | null>(null);
  const [competitorDomain, setCompetitorDomain] = useState("");
  const [competitorData, setCompetitorData] = useState<DomainData | null>(null);
  const [loadingOwn, setLoadingOwn] = useState(false);
  const [loadingCompetitor, setLoadingCompetitor] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [ownError, setOwnError] = useState<string | null>(null);
  const [competitorError, setCompetitorError] = useState<string | null>(null);

  async function loadOwnDomain() {
    setLoadingOwn(true);
    setOwnError(null);
    try {
      const res = await fetch(`/api/sites/${siteId}/domain-overview`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Domain analysis failed");
      setOwnData(data);
      setLoaded(true);
    } catch (error) {
      setOwnData(null);
      setLoaded(false);
      setOwnError(error instanceof Error ? error.message : "Domain analysis failed");
    } finally {
      setLoadingOwn(false);
    }
  }

  async function handleCompare(e: React.FormEvent) {
    e.preventDefault();
    if (!competitorDomain.trim()) return;

    setLoadingCompetitor(true);
    setCompetitorData(null);
    setCompetitorError(null);
    try {
      if (!loaded) await loadOwnDomain();

      const res = await fetch(
        `/api/sites/${siteId}/domain-overview?domain=${encodeURIComponent(competitorDomain.trim())}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Domain comparison failed");
      setCompetitorData(data);
    } catch (error) {
      setCompetitorError(error instanceof Error ? error.message : "Domain comparison failed");
    } finally {
      setLoadingCompetitor(false);
    }
  }

  return (
    <div className="space-y-6">
      {!hasDataForSEO && (
        <div className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning-bg p-4">
          <AlertIcon className="mt-0.5 shrink-0 text-warning" />
          <div className="text-sm">
            <p className="font-medium text-text-strong">
              Limited data: GSC metrics only
            </p>
            <p className="mt-0.5 text-muted-foreground">
              Add a DataForSEO API key in{" "}
              <Link
                href="/settings?connect=dataforseo#connections"
                className="text-link"
              >
                Settings
              </Link>{" "}
              for full domain analysis and competitor comparison.
            </p>
          </div>
        </div>
      )}

      {hasDataForSEO && (
        <p className="flex flex-wrap items-center gap-2 text-small text-muted-foreground">
          Organic numbers for
          <MarketLabel label={market.label} />
          <Link href={`/sites/${siteId}/settings#market`} className="text-link">
            Change market
          </Link>
        </p>
      )}

      {/* Load own domain / Compare competitor */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <button
          type="button"
          onClick={loadOwnDomain}
          disabled={loadingOwn}
          className={buttonVariants()}
        >
          {loadingOwn ? (
            <LoaderCircleIcon className="animate-spin" />
          ) : (
            <GlobeIcon />
          )}
          Analyze {domain}
        </button>

        {hasDataForSEO && (
          <form onSubmit={handleCompare} className="flex flex-1 gap-2">
            <div className="relative flex-1">
              <label htmlFor="competitor-domain" className="sr-only">
                Competitor domain
              </label>
              <ArrowLeftRightIcon aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                id="competitor-domain"
                type="text"
                value={competitorDomain}
                onChange={(e) => setCompetitorDomain(e.target.value)}
                placeholder="Enter competitor domain..."
                className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand-500 focus:bg-bg focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!competitorDomain.trim() || loadingCompetitor}
              className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-medium text-text-strong transition hover:bg-muted disabled:opacity-50"
            >
              {loadingCompetitor ? (
                <LoaderCircleIcon className="animate-spin" />
              ) : (
                <SearchIcon />
              )}
              Compare
            </button>
          </form>
        )}
      </div>

      {ownError && <p role="alert" className="text-sm text-danger">{ownError}</p>}
      {competitorError && <p role="alert" className="text-sm text-danger">{competitorError}</p>}

      {/* Results - side by side */}
      {(ownData || competitorData) && (
        <div className="grid gap-4 sm:grid-cols-2">
          {ownData && (
            <DomainCard data={ownData} label="Your domain" />
          )}
          {competitorData && (
            <DomainCard data={competitorData} label="Competitor" />
          )}
        </div>
      )}
    </div>
  );
}

function DomainCard({ data, label }: { data: DomainData; label: string }) {
  return (
    <div className="panel p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <p className="eyebrow text-[12px]">
            {label}
          </p>
          <h3 className="text-[15px] leading-5 font-semibold text-text-strong">
            {data.domain}
          </h3>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {data.market && <MarketLabel label={data.market.label} />}
          <Pill tone="muted">{sourceLabel(data.source)}</Pill>
        </div>
      </div>

      {data.overview ? (
        <div className="grid grid-cols-2 gap-3">
          <MetricCard
            label="Organic keywords"
            value={data.overview.organicKeywords.toLocaleString()}
          />
          <MetricCard
            label="Organic traffic"
            value={data.overview.organicTraffic.toLocaleString()}
          />
          {data.overview.organicCost != null && (
            <MetricCard
              label="Traffic cost"
              value={`$${data.overview.organicCost.toLocaleString()}`}
            />
          )}
          {data.overview.backlinks != null && (
            <MetricCard
              label="Backlinks"
              value={data.overview.backlinks.toLocaleString()}
            />
          )}
          {data.overview.referringDomains != null && (
            <MetricCard
              label="Referring domains"
              value={data.overview.referringDomains.toLocaleString()}
            />
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center py-8 text-center">
          <GlobeIcon size={32} className="text-text-faint" />
          <p className="mt-2 text-sm text-muted-foreground">
            No data available for this domain
          </p>
        </div>
      )}

      {data.backlinks && (
        <div className="mt-4 border-t border-border pt-4">
          <p className="mb-2 mono-label text-[12px] text-muted-foreground">
            Backlink Summary
          </p>
          <div className="grid grid-cols-2 gap-3">
            <MetricCard
              label="Total backlinks"
              value={data.backlinks.totalBacklinks.toLocaleString()}
            />
            <MetricCard
              label="Referring domains"
              value={data.backlinks.referringDomains.toLocaleString()}
            />
            <MetricCard
              label="Dofollow"
              value={data.backlinks.dofollow.toLocaleString()}
            />
            <MetricCard
              label="Nofollow"
              value={data.backlinks.nofollow.toLocaleString()}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-bg px-3 py-2.5">
      <p className="mono-label text-[11px] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 font-data text-lg font-medium text-text-strong">
        {value}
      </p>
    </div>
  );
}

/** The source badge: "none" means no provider had data for the domain. */
export function sourceLabel(source: string): string {
  return source === "none" ? "UNAVAILABLE" : source.toUpperCase();
}
