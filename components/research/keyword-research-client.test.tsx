import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KeywordResearchClient } from "./keyword-research-client";
import { DomainOverviewClient } from "./domain-overview-client";

const SWEDEN = { label: "Sweden · Swedish", country: "SE", language: "sv" };

describe("the market next to research results", () => {
  it("keyword research names the site's market and links to where it changes", () => {
    const html = renderToStaticMarkup(
      <KeywordResearchClient siteId="site-1" hasDataForSEO market={SWEDEN} />
    );
    expect(html).toContain("Keyword data for");
    expect(html).toMatch(/data-market-label="">Sweden · Swedish</);
    expect(html).toContain('href="/sites/site-1/settings#market"');
  });

  it("domain overview names the market its organic numbers are for", () => {
    const html = renderToStaticMarkup(
      <DomainOverviewClient siteId="site-1" domain="kaffe.se" hasDataForSEO market={SWEDEN} />
    );
    expect(html).toContain("Organic numbers for");
    expect(html).toMatch(/data-market-label="">Sweden · Swedish</);
  });

  it("domain overview without DataForSEO shows no market: GSC numbers have none", () => {
    const html = renderToStaticMarkup(
      <DomainOverviewClient siteId="site-1" domain="kaffe.se" hasDataForSEO={false} market={SWEDEN} />
    );
    expect(html).not.toContain("data-market-label");
  });
});
