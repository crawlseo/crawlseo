import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

import { PageHeader } from "@/components/ui/page-header";
import { PERIOD_OPTIONS } from "@/lib/period";

/*
 * One page header everywhere, never on some pages only: the title, one line of
 * description and one fixed slot on the right, either the period picker or
 * "Data as of <date>". The slot is a required prop of PageHeader, so TypeScript
 * refuses a header without one; this test checks that every dashboard page reaches
 * that header and that the slot renders the same way everywhere.
 */

const root = resolve(__dirname, "..");
const dashboard = join(root, "app/(dashboard)");

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? pages(join(dir, d.name)) : d.name === "page.tsx" ? [join(dir, d.name)] : []
  );
}

/** A file and the local files it imports, two levels deep: a page and the views it renders. */
function withImports(file: string, depth = 2, seen = new Set<string>()): string[] {
  if (seen.has(file) || !existsSync(file)) return [];
  seen.add(file);
  const src = readFileSync(file, "utf8");
  if (depth === 0) return [src];
  const local = [...src.matchAll(/from "(@\/components\/[^"]+|\.{1,2}\/[^"]+)"/g)].map(([, spec]) => {
    const base = spec.startsWith("@/") ? join(root, spec.slice(2)) : resolve(dirname(file), spec);
    return [".tsx", ".ts", "/index.ts"].map((ext) => base + ext).find((f) => existsSync(f)) ?? "";
  });
  return [src, ...local.flatMap((f) => withImports(f, depth - 1, seen))];
}

const renders = (srcs: string[]) => srcs.some((s) => /<PageHeader[\s>]|<Page\s[^>]*header=/.test(s));
/** A page that only sends you elsewhere (an old route kept for its links). */
const redirectOnly = (src: string) => !/<\w/.test(src) && /\b(permanentRedirect|redirect)\(/.test(src);

const PERIOD_PAGES = ["sites/[siteId]/page.tsx", "sites/[siteId]/keywords/page.tsx", "sites/[siteId]/saved-keywords/page.tsx", "sites/[siteId]/pages/page.tsx", "sites/[siteId]/opportunities/page.tsx"];
const AS_OF_PAGES = ["sites/[siteId]/crawl/page.tsx", "sites/[siteId]/vitals/page.tsx", "sites/[siteId]/alerts/page.tsx", "sites/[siteId]/settings/page.tsx", "settings/page.tsx"];

describe("the shared page header", () => {
  const all = pages(dashboard).map((f) => relative(dashboard, f));

  it("is rendered by every dashboard page", () => {
    expect(all.length).toBeGreaterThan(15);
    const missing = all.filter((p) => {
      const file = join(dashboard, p);
      return !redirectOnly(readFileSync(file, "utf8")) && !renders(withImports(file));
    });
    expect(missing).toEqual([]);
  });

  it("is the only page title: no page or view writes its own <h1>", () => {
    const files = pages(dashboard).flatMap((f) => withImports(f));
    // The header itself is the one place an <h1> is written.
    const own = files.filter((src) => /<h1[\s>]/.test(src) && !src.includes("export function PageHeader("));
    expect(own.map((src) => src.slice(0, 120))).toEqual([]);
  });

  it("shows the period picker on the date-range pages and the data date on the others", () => {
    for (const p of PERIOD_PAGES) {
      const src = readFileSync(join(dashboard, p), "utf8");
      expect(src, p).toContain('kind: "period"');
      expect(src, p).toContain("await getPeriod()");
      expect(src, p).not.toContain('kind: "as-of"');
    }
    for (const p of AS_OF_PAGES) {
      const src = readFileSync(join(dashboard, p), "utf8");
      expect(src, p).toContain('kind: "as-of"');
      expect(src, p).not.toContain('kind: "period"');
    }
  });

  it("puts either slot in the same box on the right", () => {
    const period = renderToStaticMarkup(<PageHeader title="Keywords" description="Queries." slot={{ kind: "period", days: 28 }} />);
    const asOf = renderToStaticMarkup(<PageHeader title="Crawl / Audit" description="Pages." slot={{ kind: "as-of", date: "2026-12-06" }} />);
    const box = (html: string) => html.match(/<div data-header-slot="[^"]+" class="([^"]+)"/)?.[1];
    expect(box(period)).toBeTruthy();
    expect(box(period)).toBe(box(asOf));
    // Title row first, the slot right after the title block, nothing between.
    for (const html of [period, asOf]) expect(html).toMatch(/<\/h1><p[^>]*>[^<]+<\/p><\/div><div data-header-slot=/);
  });

  it("offers the same periods everywhere and marks the chosen one", () => {
    const html = renderToStaticMarkup(<PageHeader title="Pages" slot={{ kind: "period", days: 90 }} />);
    expect(html).toContain('data-header-slot="period"');
    expect(html).toContain('role="radiogroup" aria-label="Period"');
    expect([...html.matchAll(/role="radio"/g)]).toHaveLength(PERIOD_OPTIONS.length);
    expect(html).toMatch(/aria-checked="true"[^>]*>3 months</);
  });

  it("says how fresh the data is, or that there is none yet", () => {
    const dated = renderToStaticMarkup(<PageHeader title="Vitals" slot={{ kind: "as-of", date: "2026-12-06" }} />);
    expect(dated).toContain('data-header-slot="as-of"');
    expect(dated).toMatch(/Data as of <span[^>]*>6 Dec 2026<\/span>/);
    const empty = renderToStaticMarkup(<PageHeader title="Vitals" slot={{ kind: "as-of", date: null }} />);
    expect(empty).toContain("No data yet");
  });
});
