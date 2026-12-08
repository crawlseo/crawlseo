import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./support/session";

// axe-core, with the rule tags in TAGS, on every app screen at desktop and
// phone width, plus each screen's tab title. A violation that is not in
// a11y-baseline.json fails the run.
// Public pages always run; signed-in pages run when E2E_DATABASE_URL is set
// (see playwright.config.ts). A11Y_REPORT_DIR writes every result as JSON.

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

const VIEWPORTS = [
  { name: "1440", width: 1440, height: 900 },
  { name: "390", width: 390, height: 844 },
] as const;

const PUBLIC_ROUTES = [
  { name: "login", path: "/login", title: "Sign in · crawlseo" },
  { name: "404", path: "/this-page-does-not-exist", title: "Page not found · crawlseo" },
];

// {site} is the demo site's id; quilltab.app is its domain (scripts/seed-demo.ts).
const SIGNED_IN_ROUTES = [
  { name: "sites", path: "/sites", title: "All sites · crawlseo" },
  { name: "overview", path: "/sites/{site}", title: "Overview · quilltab.app · crawlseo" },
  { name: "keywords", path: "/sites/{site}/keywords", title: "Keywords · quilltab.app · crawlseo" },
  { name: "pages", path: "/sites/{site}/pages", title: "Pages · quilltab.app · crawlseo" },
  { name: "crawl", path: "/sites/{site}/crawl", title: "Crawl / Audit · quilltab.app · crawlseo" },
  { name: "vitals", path: "/sites/{site}/vitals", title: "Core Web Vitals · quilltab.app · crawlseo" },
  { name: "alerts", path: "/sites/{site}/alerts", title: "Alerts · quilltab.app · crawlseo" },
  { name: "keyword-research", path: "/sites/{site}/keyword-research", title: "Keyword research · quilltab.app · crawlseo" },
  { name: "site-settings", path: "/sites/{site}/settings", title: "Site settings · quilltab.app · crawlseo" },
  { name: "settings", path: "/settings", title: "Settings · crawlseo" },
];

type Baseline = {
  /** Text and background pairs (lower-case hex) still under review. */
  contrastPairs: { fg: string; bg: string; note: string }[];
  /** Other known issues: one rule on one route, optionally one element. */
  known: { rule: string; route: string; target?: string; note: string }[];
};

const baseline: Baseline = JSON.parse(readFileSync(path.join(__dirname, "a11y-baseline.json"), "utf8"));

type Finding = { rule: string; impact: string | null | undefined; target: string; summary: string; fg?: string; bg?: string };

function isKnown(route: string, f: Finding): boolean {
  if (f.rule === "color-contrast" && f.fg && f.bg) {
    if (baseline.contrastPairs.some((p) => p.fg === f.fg && p.bg === f.bg)) return true;
  }
  return baseline.known.some(
    (k) => k.rule === f.rule && (k.route === "*" || k.route === route) && (!k.target || k.target === f.target)
  );
}

async function scan(page: Page, route: string, viewport: string) {
  // The Next.js dev indicator is not app UI.
  const results = await new AxeBuilder({ page }).withTags(TAGS).exclude("nextjs-portal").analyze();
  const findings: Finding[] = results.violations.flatMap((v) =>
    v.nodes.map((n) => {
      const data = (n.any[0]?.data ?? {}) as { fgColor?: string; bgColor?: string };
      return {
        rule: v.id,
        impact: n.impact,
        target: n.target.join(" "),
        summary: n.failureSummary ?? v.help,
        fg: data.fgColor?.toLowerCase(),
        bg: data.bgColor?.toLowerCase(),
      };
    })
  );
  const reportDir = process.env.A11Y_REPORT_DIR;
  if (reportDir) {
    mkdirSync(reportDir, { recursive: true });
    writeFileSync(
      path.join(reportDir, `${route}-${viewport}.json`),
      JSON.stringify({ route, viewport, url: page.url(), findings, incomplete: results.incomplete.map((i) => ({ rule: i.id, nodes: i.nodes.length })) }, null, 2)
    );
  }
  return findings.filter((f) => !isKnown(route, f));
}

for (const vp of VIEWPORTS) {
  test.describe(`axe at ${vp.name}px`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    for (const r of PUBLIC_ROUTES) {
      test(`${r.name} has no new violations`, async ({ page }) => {
        await page.goto(r.path);
        await page.waitForLoadState("networkidle");
        await expect(page).toHaveTitle(r.title);
        expect(await scan(page, r.name, vp.name)).toEqual([]);
      });
    }

    test.describe("signed in", () => {
      test.skip(!process.env.E2E_SESSION_TOKEN, "E2E_DATABASE_URL is not set");
      let siteId = "";

      test.beforeEach(async ({ context, baseURL }) => {
        siteId = await signIn(context, baseURL!);
      });

      for (const r of SIGNED_IN_ROUTES) {
        test(`${r.name} has no new violations`, async ({ page }) => {
          await page.goto(r.path.replace("{site}", siteId));
          await page.waitForLoadState("networkidle");
          await expect(page).toHaveTitle(r.title);
          expect(await scan(page, r.name, vp.name)).toEqual([]);
        });
      }
    });
  });
}
