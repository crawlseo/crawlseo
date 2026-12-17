import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));

import { changeNote, countryLabel, deviceLabel, HiddenQueriesView } from "./hidden-queries-card";
import { HiddenQueriesNote } from "@/components/sites/hidden-queries-note";
import { computeHidden, NOT_AVAILABLE, type SiteHidden } from "@/lib/hidden-queries-core";

const fig = (total: number, query: number) => computeHidden({ total: { clicks: total, impressions: 0 }, query: { clicks: query, impressions: 0 }, complete: true });

const hidden = (over: Partial<SiteHidden> = {}): SiteHidden => ({
  range: { start: "2026-11-14", end: "2026-12-11" },
  site: fig(1000, 820),
  previous: fig(900, 756),
  change: 2,
  devices: [
    { key: "MOBILE", figure: fig(700, 560) },
    { key: "DESKTOP", figure: fig(300, 260) },
  ],
  countries: [
    { key: "usa", figure: fig(600, 500) },
    { key: "deu", figure: fig(50, 0) },
  ],
  breakdownAvailable: true,
  ...over,
});

describe("HiddenQueriesView", () => {
  it("shows the share, hidden clicks, the change and the split by device and country", () => {
    const html = renderToStaticMarkup(<HiddenQueriesView hidden={hidden()} />);
    expect(html).toContain("Hidden queries");
    expect(html).toContain("Search Console keeps rare queries private. Their clicks are in your totals, but no query is shown.");
    expect(html).toContain("18.0%");
    expect(html).toContain("180");
    expect(html).toContain("+2.0 pt");
    expect(html).toContain("Mobile");
    expect(html).toContain("USA");
    // A country with clicks and no listed query: all of them hidden.
    expect(html).toContain("100%");
    expect(html).not.toContain("—");
  });

  it("says Not available for this period instead of a number", () => {
    const html = renderToStaticMarkup(
      <HiddenQueriesView hidden={hidden({ site: NOT_AVAILABLE, change: null, devices: [], countries: [], breakdownAvailable: false })} />
    );
    expect(html).toContain("Not available for this period");
    expect(html).not.toContain("Share of clicks");
  });

  it("keeps the site figure and says the breakdown is not available", () => {
    const html = renderToStaticMarkup(<HiddenQueriesView hidden={hidden({ devices: [], countries: [], breakdownAvailable: false })} />);
    expect(html).toContain("18.0%");
    expect(html).toContain("By device and country: Not available for this period.");
  });

  it("flags a clamped figure", () => {
    const html = renderToStaticMarkup(<HiddenQueriesView hidden={hidden({ site: fig(10, 12) })} />);
    expect(html).toContain("shown as 0");
  });
});

describe("labels", () => {
  it("names the change, devices and countries", () => {
    expect(changeNote({ change: null, previous: NOT_AVAILABLE })).toBe("No previous period yet");
    expect(changeNote({ change: 0.01, previous: fig(1, 0) })).toBe("No change");
    expect(changeNote({ change: -3.25, previous: fig(1, 0) })).toBe("−3.3 pt");
    expect(deviceLabel("TABLET")).toBe("Tablet");
    expect(deviceLabel("SMART_TV")).toBe("Smart_tv");
    expect(countryLabel("gbr")).toBe("GBR");
  });
});

describe("HiddenQueriesNote", () => {
  it("says the list excludes hidden queries and how many clicks they bring", () => {
    const html = renderToStaticMarkup(<HiddenQueriesNote figure={fig(1000, 820)} />);
    expect(html).toContain("This list excludes hidden queries");
    expect(html).toContain("180");
    expect(html).toContain("18.0%");
  });

  it("says when the figure is not available", () => {
    expect(renderToStaticMarkup(<HiddenQueriesNote figure={NOT_AVAILABLE} />)).toContain("not available for this period");
  });
});
