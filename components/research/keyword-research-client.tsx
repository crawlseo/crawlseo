"use client";

import { useState } from "react";
import { AlertIcon, BookmarkIcon, CheckIcon, LoaderCircleIcon, SearchIcon } from "@/components/icons";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { ScrollRegion } from "@/components/ui/scroll-region";
import { MarketLabel } from "@/components/research/market-label";
import type { MarketSummary } from "@/lib/dataforseo/market";

type KeywordResult = {
  keyword: string;
  volume: number | null;
  difficulty: number | null;
  cpc: number | null;
  competition: number | null;
  trend: number[] | null;
};

export function KeywordResearchClient({
  siteId,
  hasDataForSEO,
  market,
}: {
  siteId: string;
  hasDataForSEO: boolean;
  /** The site's market, before a search; a search answers with the one it used. */
  market: MarketSummary;
}) {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<KeywordResult[]>([]);
  const [source, setSource] = useState<string | null>(null);
  const [resultMarket, setResultMarket] = useState<MarketSummary | null>(null);
  const [searched, setSearched] = useState("");
  const [savedSet, setSavedSet] = useState<Set<string>>(new Set());
  const [savingSet, setSavingSet] = useState<Set<string>>(new Set());

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim() || loading) return;

    setLoading(true);
    setResults([]);
    setSource(null);
    setResultMarket(null);
    setSearched(query.trim());

    try {
      const res = await fetch(
        `/api/sites/${siteId}/keyword-research?q=${encodeURIComponent(query.trim())}`
      );
      const data = await res.json();
      setResults(data.keywords ?? []);
      setSource(data.source ?? null);
      setResultMarket(data.market ?? null);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }

  async function handleSave(keyword: string) {
    setSavingSet((prev) => new Set(prev).add(keyword));

    try {
      const res = await fetch(`/api/sites/${siteId}/saved-keywords`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: keyword }),
      });
      if (res.ok) {
        setSavedSet((prev) => new Set(prev).add(keyword));
      }
    } catch {
      // ignore
    } finally {
      setSavingSet((prev) => {
        const next = new Set(prev);
        next.delete(keyword);
        return next;
      });
    }
  }

  return (
    <div className="space-y-4">
      {/* Autocomplete fallback banner */}
      {!hasDataForSEO && (
        <div className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning-bg p-4">
          <AlertIcon className="mt-0.5 shrink-0 text-warning" />
          <div className="text-sm">
            <p className="font-medium text-text-strong">
              Limited data: Google Autocomplete only
            </p>
            <p className="mt-0.5 text-muted-foreground">
              Add a DataForSEO API key in{" "}
              <Link
                href="/settings?connect=dataforseo#connections"
                className="text-link"
              >
                Settings
              </Link>{" "}
              for search volume, difficulty, and CPC data.
            </p>
          </div>
        </div>
      )}

      {/* The market the numbers are for, and where to change it */}
      <p className="flex flex-wrap items-center gap-2 text-small text-muted-foreground">
        Keyword data for
        <MarketLabel label={market.label} />
        <Link href={`/sites/${siteId}/settings#market`} className="text-link">
          Change market
        </Link>
      </p>

      {/* Search input */}
      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <label htmlFor="seed-keyword" className="sr-only">
            Seed keyword
          </label>
          <SearchIcon aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            id="seed-keyword"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Enter a seed keyword..."
            className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand-500 focus:bg-bg focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={!query.trim() || loading}
          className={buttonVariants()}
        >
          {loading ? (
            <LoaderCircleIcon className="animate-spin" />
          ) : (
            <SearchIcon />
          )}
          Research
        </button>
      </form>

      {/* Results */}
      {results.length > 0 && (
        <div className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
            <p className="text-small text-muted-foreground">
              Ideas for <span className="font-medium text-text-strong">{searched}</span>
            </p>
            <MarketLabel label={(resultMarket ?? market).label} />
          </div>
          {source === "autocomplete" && (
            <div className="border-b border-border bg-bg-soft px-4 py-2 text-xs text-muted-foreground">
              Showing Google Autocomplete suggestions: volume and difficulty data
              requires DataForSEO
            </div>
          )}
          <ScrollRegion label="Keyword ideas table">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="px-4 py-3 font-medium text-muted-foreground">
                    Keyword
                  </th>
                  {source === "dataforseo" && (
                    <>
                      <th className="px-4 py-3 text-right font-medium text-muted-foreground">
                        Volume
                      </th>
                      <th className="px-4 py-3 text-right font-medium text-muted-foreground">
                        Difficulty
                      </th>
                      <th className="px-4 py-3 text-right font-medium text-muted-foreground">
                        CPC
                      </th>
                    </>
                  )}
                  <th className="px-4 py-3 text-right font-medium text-muted-foreground">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {results.map((result) => {
                  const isSaved = savedSet.has(result.keyword);
                  const isSaving = savingSet.has(result.keyword);

                  return (
                    <tr
                      key={result.keyword}
                      className="border-b border-border transition-colors hover:bg-surface-hover"
                    >
                      <td className="max-w-md px-4 py-3">
                        <span className="font-medium text-text-strong">
                          {result.keyword}
                        </span>
                      </td>
                      {source === "dataforseo" && (
                        <>
                          <td className="px-4 py-3 text-right font-data text-foreground">
                            {result.volume?.toLocaleString() ?? "n/a"}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <DifficultyBadge value={result.difficulty} />
                          </td>
                          <td className="px-4 py-3 text-right font-data text-foreground">
                            {result.cpc != null ? `$${result.cpc.toFixed(2)}` : "n/a"}
                          </td>
                        </>
                      )}
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleSave(result.keyword)}
                          disabled={isSaved || isSaving}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50"
                        >
                          {isSaved ? (
                            <>
                              <CheckIcon className="text-success" />
                              Saved
                            </>
                          ) : isSaving ? (
                            <LoaderCircleIcon className="animate-spin" />
                          ) : (
                            <>
                              <BookmarkIcon />
                              Save
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollRegion>
          <div className="border-t border-border bg-bg-soft px-4 py-2 text-xs text-muted-foreground">
            {results.length} keyword{results.length !== 1 ? "s" : ""} found
            {source === "dataforseo" ? " via DataForSEO" : " via Google Autocomplete"}
            {` for ${(resultMarket ?? market).label}`}
          </div>
        </div>
      )}

      {/* Empty state after search */}
      {!loading && results.length === 0 && source !== null && (
        <div className="panel flex flex-col items-center py-12 text-center">
          <SearchIcon size={32} className="text-text-faint" />
          <p className="mt-3 font-medium text-text-strong">No results found</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Try a different seed keyword
          </p>
        </div>
      )}
    </div>
  );
}

function DifficultyBadge({ value }: { value: number | null }) {
  if (value == null) return <span className="font-data text-muted-foreground">n/a</span>;

  let color = "text-success";
  if (value >= 70) color = "text-danger";
  else if (value >= 40) color = "text-warning";

  return (
    <span className={`font-data font-medium ${color}`}>{value}</span>
  );
}
