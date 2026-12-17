#!/usr/bin/env tsx
/**
 * Seed the database with demo data for Quilltab (quilltab.app), a fictional
 * invoicing app. It is the same sample brand the crawlseo.cloud mock-ups use;
 * no real company appears in the data.
 *
 * Usage:
 *   npx tsx scripts/seed-demo.ts          # seed
 *   npx tsx scripts/seed-demo.ts --clean  # remove demo data only
 *   npx tsx scripts/seed-demo.ts --seed=7 # another set of numbers
 *
 * The numbers come from a seeded generator: the same seed writes the same
 * data, so screenshots and browser checks are repeatable.
 *
 * The script attaches to the first user it finds (you must be signed in
 * at least once). To target a specific user pass --email=you@example.com.
 */

import { IssueSeverity, IssueType, PrismaClient } from "@prisma/client";
import { gscDate } from "../lib/google/gsc-date";
import { REMEDIATION } from "../lib/crawler/remediation";
const db = new PrismaClient();

const DEMO_DOMAIN = "quilltab.app";
const DEMO_GSC = "sc-domain:quilltab.app";
// Sites created by earlier versions of this script, removed by --clean and before seeding.
const OLD_DEMO_DOMAINS = ["acme.com"];

// -------------------------------------------------------------------------
// Helpers
// -------------------------------------------------------------------------

// A seeded generator (mulberry32), so every run writes the same numbers and
// the browser checks in CI see the same pages each time. --seed=<number>
// gives another data set.
const DEFAULT_SEED = 20260101;
const seedFlag = process.argv.find((a) => a.startsWith("--seed="));
let seedState = (seedFlag ? Number(seedFlag.slice("--seed=".length)) || DEFAULT_SEED : DEFAULT_SEED) >>> 0;
function random() {
  seedState = (seedState + 0x6d2b79f5) >>> 0;
  let t = seedState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function rand(min: number, max: number) {
  return Math.floor(random() * (max - min + 1)) + min;
}
function randf(min: number, max: number, decimals = 2) {
  return parseFloat((random() * (max - min) + min).toFixed(decimals));
}
function pick<T>(arr: T[]): T {
  return arr[rand(0, arr.length - 1)];
}
// Days of GSC history: the current 28-day period and the previous one.
const HISTORY_DAYS = 56;
// Traffic multiplier: today's level for the newest day, about 25% lower 56 days back.
function trend(day: number) {
  return 1 - (0.25 * day) / (HISTORY_DAYS - 1);
}
// Position drift: older days rank up to 0.6 places lower.
function drift(day: number) {
  return (0.6 * day) / (HISTORY_DAYS - 1);
}
// UTC midnight, the same convention the GSC sync writes (see gscDate).
function daysAgo(n: number) {
  const d = new Date(Date.now() - n * 86_400_000);
  return gscDate(d.toISOString().slice(0, 10));
}

// -------------------------------------------------------------------------
// Realistic data pools
// -------------------------------------------------------------------------

const KEYWORDS = [
  // Brand
  { q: "quilltab", posRange: [1, 2], clickRange: [80, 160], impRange: [900, 1400] },
  { q: "quilltab pricing", posRange: [1, 2], clickRange: [60, 120], impRange: [500, 800] },
  { q: "quilltab login", posRange: [1, 1], clickRange: [200, 400], impRange: [800, 1200] },
  { q: "quilltab reviews", posRange: [1, 4], clickRange: [30, 70], impRange: [250, 500] },
  { q: "quilltab invoice app", posRange: [1, 3], clickRange: [40, 90], impRange: [300, 600] },
  // Product / features
  { q: "best invoicing app for freelancers", posRange: [4, 12], clickRange: [15, 50], impRange: [400, 900] },
  { q: "invoice software comparison", posRange: [6, 15], clickRange: [10, 35], impRange: [500, 1100] },
  { q: "free invoice generator", posRange: [8, 20], clickRange: [5, 25], impRange: [600, 1300] },
  { q: "recurring invoices app", posRange: [3, 9], clickRange: [20, 55], impRange: [200, 500] },
  { q: "small business invoicing", posRange: [5, 14], clickRange: [12, 40], impRange: [350, 800] },
  { q: "invoice payment reminders", posRange: [3, 8], clickRange: [18, 45], impRange: [180, 400] },
  { q: "expense tracking for freelancers", posRange: [7, 18], clickRange: [8, 30], impRange: [300, 700] },
  { q: "time tracking and invoicing", posRange: [4, 11], clickRange: [14, 38], impRange: [220, 500] },
  { q: "online invoice with card payments", posRange: [5, 13], clickRange: [10, 32], impRange: [250, 550] },
  { q: "invoicing software", posRange: [9, 22], clickRange: [5, 18], impRange: [700, 1500] },
  // Long tail
  { q: "how to write an invoice as a freelancer", posRange: [3, 8], clickRange: [8, 22], impRange: [100, 250] },
  { q: "invoice template for designers", posRange: [2, 6], clickRange: [12, 30], impRange: [80, 200] },
  { q: "send invoice in another currency", posRange: [1, 3], clickRange: [15, 35], impRange: [60, 150] },
  { q: "freelance income report", posRange: [4, 10], clickRange: [10, 28], impRange: [150, 350] },
  { q: "invoice app ios android", posRange: [6, 15], clickRange: [6, 20], impRange: [180, 400] },
  { q: "late payment email wording", posRange: [2, 7], clickRange: [9, 25], impRange: [120, 280] },
  { q: "import clients from csv", posRange: [3, 9], clickRange: [7, 18], impRange: [90, 200] },
  { q: "cash flow forecast freelancer", posRange: [8, 19], clickRange: [4, 15], impRange: [250, 600] },
  { q: "quote to invoice conversion", posRange: [5, 12], clickRange: [11, 28], impRange: [160, 380] },
  { q: "automatic invoice follow up", posRange: [3, 8], clickRange: [13, 32], impRange: [100, 240] },
  // Informational
  { q: "what is an invoice number", posRange: [12, 30], clickRange: [2, 8], impRange: [800, 2000] },
  { q: "invoice vs receipt", posRange: [6, 16], clickRange: [5, 15], impRange: [200, 500] },
  { q: "vat on freelance invoices", posRange: [4, 10], clickRange: [8, 20], impRange: [120, 300] },
  { q: "invoice payment terms net 30", posRange: [3, 7], clickRange: [10, 28], impRange: [150, 350] },
  { q: "how to choose invoicing software", posRange: [5, 14], clickRange: [6, 18], impRange: [180, 420] },
  { q: "freelance invoicing checklist", posRange: [2, 6], clickRange: [12, 30], impRange: [80, 200] },
  { q: "hourly rate calculator freelance", posRange: [4, 11], clickRange: [7, 20], impRange: [100, 250] },
  { q: "getting paid faster as a freelancer", posRange: [8, 20], clickRange: [3, 12], impRange: [250, 600] },
  { q: "deposit invoice for projects", posRange: [6, 15], clickRange: [5, 16], impRange: [180, 400] },
  { q: "client payment habits", posRange: [10, 25], clickRange: [2, 9], impRange: [300, 700] },
  // Comparison (generic, no named competitors)
  { q: "invoicing app with time tracking", posRange: [2, 6], clickRange: [25, 60], impRange: [200, 450] },
  { q: "simple invoicing app", posRange: [1, 4], clickRange: [18, 45], impRange: [120, 300] },
  { q: "invoicing app for agencies", posRange: [3, 7], clickRange: [15, 38], impRange: [100, 250] },
  { q: "spreadsheet invoice alternative", posRange: [5, 12], clickRange: [8, 25], impRange: [200, 500] },
  { q: "cheapest invoicing software 2026", posRange: [4, 10], clickRange: [10, 28], impRange: [150, 350] },
  // Support / docs
  { q: "quilltab api documentation", posRange: [1, 2], clickRange: [30, 70], impRange: [100, 200] },
  { q: "quilltab webhook setup", posRange: [1, 3], clickRange: [15, 35], impRange: [50, 120] },
  { q: "quilltab bank feed", posRange: [1, 3], clickRange: [12, 28], impRange: [60, 140] },
  { q: "quilltab custom invoice fields", posRange: [1, 2], clickRange: [18, 40], impRange: [70, 160] },
  { q: "quilltab bulk import clients", posRange: [1, 3], clickRange: [10, 25], impRange: [40, 100] },
  { q: "quilltab team permissions", posRange: [1, 2], clickRange: [8, 20], impRange: [30, 80] },
  { q: "quilltab payment links", posRange: [1, 4], clickRange: [14, 32], impRange: [80, 180] },
  { q: "quilltab mobile app", posRange: [1, 3], clickRange: [20, 50], impRange: [100, 250] },
  { q: "quilltab tax reports", posRange: [1, 3], clickRange: [12, 28], impRange: [60, 150] },
  { q: "invoicing best practices 2026", posRange: [5, 13], clickRange: [6, 18], impRange: [140, 320] },
];

// Share of a page's clicks from hidden (anonymised) queries, by page: the
// home page and product pages are mostly named queries, blog posts live on
// the long tail.
const HIDDEN_SHARES = [0.12, 0.18, 0.22, 0.3, 0.26, 0.34, 0.28, 0.4, 0.55, 0.62, 0.58, 0.66, 0.6, 0.35, 0.32, 0.38, 0.45, 0.5, 0.3, 0.42];

const PAGES = [
  { path: "/", title: "Quilltab · Invoicing for freelancers" },
  { path: "/pricing", title: "Pricing · Quilltab" },
  { path: "/features", title: "Features · Quilltab" },
  { path: "/features/recurring-invoices", title: "Recurring invoices · Quilltab" },
  { path: "/features/payments", title: "Card and bank payments · Quilltab" },
  { path: "/features/reports", title: "Reports and tax summaries · Quilltab" },
  { path: "/features/reminders", title: "Payment reminders · Quilltab" },
  { path: "/blog", title: "Blog · Quilltab" },
  { path: "/blog/freelance-invoice-guide", title: "How to write a freelance invoice" },
  { path: "/blog/late-payment-emails", title: "Late payment emails that get answered" },
  { path: "/blog/payment-terms", title: "Payment terms, explained" },
  { path: "/blog/vat-for-freelancers", title: "VAT for freelancers: a short guide" },
  { path: "/blog/invoice-templates", title: "12 invoice templates for creative work" },
  { path: "/compare/spreadsheets", title: "Quilltab vs spreadsheets · Quilltab" },
  { path: "/compare/accounting-suites", title: "Quilltab vs accounting suites · Quilltab" },
  { path: "/compare/time-trackers", title: "Quilltab vs time trackers · Quilltab" },
  { path: "/docs", title: "Documentation · Quilltab" },
  { path: "/docs/api", title: "API reference · Quilltab" },
  { path: "/integrations", title: "Integrations · Quilltab" },
  { path: "/about", title: "About · Quilltab" },
];

// Structured data and social tags per page, as the crawler stores them.
// Sample data only. Pages not listed have none.
type DemoTags = {
  types: string[];
  errors?: { block: number; message: string }[];
  incomplete?: { type: string; missing: string[] }[];
  og?: { title?: boolean; description?: boolean; image?: string | null; check?: { status: number } | null };
  twitter?: boolean;
};
const OG_IMAGE = "https://quilltab.app/og/default.png";
const PAGE_TAGS: Record<string, DemoTags> = {
  "/": { types: ["Organization", "WebSite"], og: {}, twitter: true },
  "/pricing": { types: ["Product", "FAQPage"], incomplete: [{ type: "Product", missing: ["offers, review or aggregateRating"] }], og: {}, twitter: true },
  "/features": { types: ["WebPage", "BreadcrumbList"], og: {}, twitter: true },
  "/features/recurring-invoices": { types: ["WebPage", "BreadcrumbList"], og: {}, twitter: true },
  "/features/payments": { types: ["WebPage", "BreadcrumbList"], og: {}, twitter: true },
  "/features/reports": { types: ["WebPage", "BreadcrumbList"], og: { image: "https://quilltab.app/og/reports.png", check: { status: 404 } }, twitter: true },
  "/features/reminders": { types: ["WebPage", "BreadcrumbList"], og: {}, twitter: true },
  "/blog": { types: ["Blog"], og: {}, twitter: true },
  "/blog/freelance-invoice-guide": { types: ["BlogPosting", "BreadcrumbList"], og: {} },
  "/blog/late-payment-emails": { types: ["BlogPosting", "BreadcrumbList"], incomplete: [{ type: "BlogPosting", missing: ["headline"] }], og: {} },
  "/blog/payment-terms": { types: ["BlogPosting", "FAQPage"], og: {} },
  "/blog/vat-for-freelancers": { types: ["BlogPosting"], og: { image: null } },
  "/blog/invoice-templates": { types: ["BlogPosting"], og: { description: false } },
  "/compare/spreadsheets": { types: [], og: { image: null }, twitter: true },
  "/compare/accounting-suites": { types: [], og: { image: null }, twitter: true },
  "/compare/time-trackers": { types: [], og: { title: false, image: null } },
  "/docs": { types: [], og: { image: null } },
  "/docs/api": { types: [], errors: [{ block: 1, message: "Expected ',' or '}' after property value in JSON at position 214 (line 9 column 5)" }], og: { image: null } },
  "/integrations": { types: ["ItemList"], og: { image: "/img/integrations-og.png", check: null }, twitter: true },
  "/about": { types: ["AboutPage", "Organization"], og: {}, twitter: true },
};

/** The AuditPage columns of a page's tags. */
function demoTagColumns(path: string, title: string) {
  const t = PAGE_TAGS[path] ?? { types: [] };
  const og = t.og ?? {};
  const image = og.image === undefined ? OG_IMAGE : og.image;
  const check = og.check !== undefined ? og.check : image?.startsWith("https://") ? { status: 200 } : null;
  return {
    hasSchema: t.types.length > 0 || (t.errors?.length ?? 0) > 0,
    schemaTypes: t.types,
    structuredData: { blocks: t.types.length || t.errors?.length ? 1 : 0, errors: t.errors ?? [], incomplete: t.incomplete ?? [] },
    socialTags: {
      ogTitle: og.title === false ? null : title,
      ogDescription: og.description === false ? null : `${title}, for freelancers.`,
      ogImage: image,
      twitterCard: t.twitter ? "summary_large_image" : null,
      ogImageCheck: check,
    },
  };
}

/** The structured data and social tag issues of the demo pages, derived from PAGE_TAGS as the crawler would. */
function demoTagIssues(): { path: string; type: IssueType; severity: IssueSeverity; message: string }[] {
  const out: { path: string; type: IssueType; severity: IssueSeverity; message: string }[] = [];
  for (const { path, title } of PAGES) {
    const t = PAGE_TAGS[path] ?? { types: [] };
    const cols = demoTagColumns(path, title).socialTags;
    if (t.errors?.length) {
      out.push({ path, type: "INVALID_JSON_LD", severity: "WARNING", message: `The JSON-LD block does not parse: ${t.errors[0].message}` });
    }
    for (const e of t.incomplete ?? []) {
      out.push({ path, type: "INCOMPLETE_SCHEMA", severity: "WARNING", message: `${e.type} schema is missing ${e.missing.join(" and ")}` });
    }
    const missing = [
      ...(cols.ogTitle ? [] : ["og:title"]),
      ...(cols.ogDescription ? [] : ["og:description"]),
      ...(cols.ogImage ? [] : ["og:image"]),
    ];
    if (missing.length) {
      const list = missing.length > 1 ? `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}` : missing[0];
      out.push({ path, type: "MISSING_OG_TAGS", severity: "INFO", message: `Missing ${list}` });
    }
    if (cols.ogImage && !cols.ogImage.startsWith("https://")) {
      out.push({ path, type: "INVALID_OG_IMAGE", severity: "INFO", message: `og:image is not an absolute URL: ${cols.ogImage}` });
    } else if (cols.ogImage && cols.ogImageCheck && cols.ogImageCheck.status !== 200) {
      out.push({ path, type: "INVALID_OG_IMAGE", severity: "INFO", message: `og:image returns HTTP ${cols.ogImageCheck.status}: ${cols.ogImage}` });
    }
    if (!cols.twitterCard) out.push({ path, type: "MISSING_TWITTER_CARD", severity: "INFO", message: "Missing twitter:card" });
  }
  return out;
}

// Issues as the crawler writes them: details carries the remediation text, and
// orphan / not-in-sitemap rows carry their details.kind. Sample data only.
const CRAWL_ISSUES: {
  path: string;
  type: IssueType;
  severity: IssueSeverity;
  message: string;
  kind?: "orphan" | "not_in_sitemap";
}[] = [
  // CRITICAL (5)
  { path: "/old-landing", type: "BROKEN_LINK", severity: "CRITICAL", message: "Listed in sitemap.xml and returns 404 Not Found" },
  { path: "/promo/summer-2025", type: "BROKEN_LINK", severity: "CRITICAL", message: "Linked from /pricing and returns 404 Not Found" },
  { path: "/features/legacy", type: "BROKEN_LINK", severity: "CRITICAL", message: "Page returns 410 Gone" },
  { path: "/blog/outdated-post", type: "REDIRECT", severity: "CRITICAL", message: "Redirect chain (3 hops): /blog/outdated-post → /blog/old → /blog/new → /blog/freelance-invoice-guide" },
  { path: "/compare/time-trackers", type: "MISSING_TITLE", severity: "CRITICAL", message: "Page has no <title> element" },
  // WARNING (9)
  { path: "/blog/invoice-templates", type: "MISSING_DESCRIPTION", severity: "WARNING", message: "Meta description is empty (content=\"\")" },
  { path: "/", type: "LARGE_PAGE", severity: "WARNING", message: "Heavy image: hero.gif is 8.4 MB (1920×1440)" },
  { path: "/integrations", type: "DUPLICATE_TITLE", severity: "WARNING", message: "Title duplicated with /features page" },
  { path: "/about", type: "MISSING_H1", severity: "WARNING", message: "Page has no H1 heading tag" },
  { path: "/docs/api", type: "MULTIPLE_H1", severity: "WARNING", message: "Page has 3 H1 tags, should have exactly one" },
  { path: "/blog/late-payment-emails", type: "MISSING_ALT", severity: "WARNING", message: "4 images missing alt text" },
  { path: "/features/reports", type: "SLOW_PAGE", severity: "WARNING", message: "Page load time is 4.2s (threshold: 3s)" },
  { path: "/compare/spreadsheets", type: "MISSING_CANONICAL", severity: "WARNING", message: "Page is missing canonical tag" },
  { path: "/blog/payment-terms", type: "MISSING_CANONICAL", severity: "WARNING", message: "Potential orphan page (no internal inlinks found)", kind: "orphan" },
  // INFO (5)
  { path: "/compare/spreadsheets", type: "MISSING_SCHEMA", severity: "INFO", message: "No structured data (JSON-LD / microdata)" },
  { path: "/docs", type: "MISSING_SCHEMA", severity: "INFO", message: "No structured data (JSON-LD / microdata)" },
  { path: "/blog", type: "LARGE_PAGE", severity: "INFO", message: "Page size is 3.4 MB (threshold: 3 MB)" },
  { path: "/docs", type: "MIXED_CONTENT", severity: "INFO", message: "1 HTTP resource loaded on HTTPS page: http://cdn.example.org/legacy.js" },
  { path: "/features/payments", type: "MISSING_SITEMAP", severity: "INFO", message: "Crawled page not listed in sitemap", kind: "not_in_sitemap" },
];
// -------------------------------------------------------------------------
// Main
// -------------------------------------------------------------------------

async function clean() {
  // Find and delete demo site by domain pattern
  const sites = await db.site.findMany({
    where: { domain: { in: [DEMO_DOMAIN, ...OLD_DEMO_DOMAINS] } },
  });
  if (sites.length === 0) {
    console.log("No demo site found, nothing to clean.");
    return;
  }
  for (const site of sites) {
    await db.site.delete({ where: { id: site.id } });
    console.log(`Deleted demo site ${site.domain} (${site.id}) and all related data.`);
  }
}

async function seed() {
  const args = process.argv.slice(2);
  const emailFlag = args.find((a) => a.startsWith("--email="));
  const email = emailFlag?.split("=")[1];

  // Resolve user
  const user = email
    ? await db.user.findUnique({ where: { email } })
    : await db.user.findFirst({ orderBy: { createdAt: "asc" } });

  if (!user) {
    console.error("No user found. Sign in at least once before seeding.");
    process.exit(1);
  }
  console.log(`Seeding demo data for user: ${user.email} (${user.id})`);

  // Clean existing demo data first
  await clean();

  // 1. Create site
  const site = await db.site.create({
    data: {
      userId: user.id,
      domain: DEMO_DOMAIN,
      gscProperty: DEMO_GSC,
      aiSearchBackfilledFor: DEMO_GSC,
    },
  });
  console.log(`Created site: ${site.domain} (${site.id})`);

  // 2. Seed keywords: two 28-day periods, so the overview compares the last
  // 28 days with a realistic previous 28. Older days carry slightly less
  // traffic and slightly worse positions (a gentle upward trend).
  const keywordRows = [];
  for (const kw of KEYWORDS) {
    for (let day = 0; day < HISTORY_DAYS; day++) {
      const f = trend(day);
      const pos = Math.max(1, randf(kw.posRange[0], kw.posRange[1], 1) + drift(day));
      const imps = Math.round(rand(kw.impRange[0], kw.impRange[1]) * f);
      const clicks = Math.min(Math.round(rand(kw.clickRange[0], kw.clickRange[1]) * f), imps);
      keywordRows.push({
        siteId: site.id,
        query: kw.q,
        date: daysAgo(day + 3), // 3-day data lag
        clicks,
        impressions: imps,
        ctr: imps > 0 ? parseFloat((clicks / imps).toFixed(4)) : 0,
        position: parseFloat(pos.toFixed(1)),
        page: `https://${DEMO_DOMAIN}${pick(PAGES).path}`,
        device: pick(["DESKTOP", "MOBILE"]),
        country: "USA",
      });
    }
  }
  await db.keyword.createMany({ data: keywordRows });
  console.log(`Created ${keywordRows.length} keyword records (${KEYWORDS.length} keywords × ${HISTORY_DAYS} days)`);

  // 3. Seed pages, same two periods
  const pageRows = [];
  for (const pg of PAGES) {
    for (let day = 0; day < HISTORY_DAYS; day++) {
      const f = trend(day);
      const isHome = pg.path === "/";
      const clicks = Math.round((isHome ? rand(120, 300) : rand(5, 80)) * f);
      const imps = clicks + Math.round(rand(50, 500) * f);
      const pos = Math.max(1, (isHome ? randf(2, 8, 1) : randf(3, 25, 1)) + drift(day));
      pageRows.push({
        siteId: site.id,
        url: `https://${DEMO_DOMAIN}${pg.path}`,
        date: daysAgo(day + 3),
        clicks,
        impressions: imps,
        ctr: parseFloat((clicks / imps).toFixed(4)),
        position: parseFloat(pos.toFixed(1)),
      });
    }
  }
  // A page's clicks include the queries Search Console keeps private, so they
  // are never below its listed queries: the share of hidden clicks per page
  // is fixed per page (no random draws, so the numbers below stay the same).
  const kwByPageDay = new Map<string, { clicks: number; impressions: number }>();
  for (const k of keywordRows) {
    const key = `${k.page}|${k.date.toISOString()}`;
    const s = kwByPageDay.get(key) ?? { clicks: 0, impressions: 0 };
    s.clicks += k.clicks;
    s.impressions += k.impressions;
    kwByPageDay.set(key, s);
  }
  for (const [i, row] of pageRows.entries()) {
    const q = kwByPageDay.get(`${row.url}|${row.date.toISOString()}`);
    if (!q) continue;
    const hiddenShare = HIDDEN_SHARES[Math.floor(i / HISTORY_DAYS) % HIDDEN_SHARES.length];
    row.clicks = Math.max(row.clicks, Math.round(q.clicks / (1 - hiddenShare)));
    row.impressions = Math.max(row.impressions, Math.round(q.impressions / (1 - hiddenShare)), row.clicks);
    row.ctr = parseFloat((row.clicks / row.impressions).toFixed(4));
  }
  await db.page.createMany({ data: pageRows });
  console.log(`Created ${pageRows.length} page records (${PAGES.length} pages × ${HISTORY_DAYS} days)`);

  // 3a. Property totals per day, and what the hidden queries figures read:
  // the query rows added up per page, device and country, and device-only and
  // country-only totals. Clicks of the property are the pages' clicks;
  // property impressions are a little lower (one search can show two pages).
  const totalRows = [];
  type Slice = { siteId: string; date: Date; dimension: string; key: string; clicks: number; impressions: number };
  const querySlices: Slice[] = [];
  const dimensionTotals: Slice[] = [];
  for (let day = 0; day < HISTORY_DAYS; day++) {
    const date = daysAgo(day + 3);
    const pagesOfDay = pageRows.filter((r) => r.date.getTime() === date.getTime());
    const kwOfDay = keywordRows.filter((r) => r.date.getTime() === date.getTime());
    const clicks = pagesOfDay.reduce((s, r) => s + r.clicks, 0);
    const impressions = Math.round(pagesOfDay.reduce((s, r) => s + r.impressions, 0) * 0.85);
    const queryClicks = kwOfDay.reduce((s, r) => s + r.clicks, 0);
    const queryImpressions = kwOfDay.reduce((s, r) => s + r.impressions, 0);
    totalRows.push({
      siteId: site.id,
      date,
      property: DEMO_GSC,
      clicks,
      impressions,
      ctr: impressions > 0 ? parseFloat((clicks / impressions).toFixed(4)) : 0,
      position: 7.4,
      queryClicks,
      queryImpressions,
      pagesComplete: true,
      slicesComplete: true,
    });
    const add = (rows: Slice[], dimension: string, key: string, c: number, i: number) => {
      const found = rows.find((r) => r.dimension === dimension && r.key === key);
      if (found) {
        found.clicks += c;
        found.impressions += i;
      } else rows.push({ siteId: site.id, date, dimension, key, clicks: c, impressions: i });
    };
    const daySlices: Slice[] = [];
    for (const k of kwOfDay) {
      add(daySlices, "page", k.page, k.clicks, k.impressions);
      add(daySlices, "device", k.device, k.clicks, k.impressions);
      add(daySlices, "country", "usa", k.clicks, k.impressions);
    }
    querySlices.push(...daySlices);
    // Hidden clicks split over devices and countries; countries other than the US have no listed queries.
    const hidden = clicks - queryClicks;
    const hiddenImps = Math.max(0, impressions - queryImpressions);
    const q = (dimension: string, key: string) => daySlices.find((r) => r.dimension === dimension && r.key === key) ?? { clicks: 0, impressions: 0 };
    const split = (dimension: string, keys: [string, number][]) => {
      let leftC = hidden;
      let leftI = hiddenImps;
      for (const [n, [key, share]] of keys.entries()) {
        const last = n === keys.length - 1;
        const c = last ? leftC : Math.round(hidden * share);
        const i = last ? leftI : Math.round(hiddenImps * share);
        leftC -= c;
        leftI -= i;
        const base = q(dimension, key);
        dimensionTotals.push({ siteId: site.id, date, dimension, key, clicks: base.clicks + c, impressions: base.impressions + i });
      }
    };
    split("device", [["MOBILE", 0.58], ["DESKTOP", 0.38], ["TABLET", 0.04]]);
    split("country", [["usa", 0.46], ["gbr", 0.17], ["can", 0.12], ["deu", 0.09], ["aus", 0.07], ["ind", 0.09]]);
  }
  await db.gscDailyTotal.createMany({ data: totalRows });
  await db.gscQuerySlice.createMany({ data: querySlices });
  await db.gscDimensionTotal.createMany({ data: dimensionTotals });
  console.log(`Created ${totalRows.length} daily totals, ${querySlices.length} query slices and ${dimensionTotals.length} device and country totals`);

  // 3b. Google AI Overviews and AI Mode: a few pages are shown in AI answers
  // on most days. Google's daily property total is a little under the sum of
  // the pages, because one answer can show two pages of the site.
  const aiPages = PAGES.slice(0, 4);
  const aiPageRows = [];
  const aiDailyRows = [];
  for (let day = 0; day < HISTORY_DAYS; day++) {
    let dayClicks = 0;
    let dayImps = 0;
    for (const pg of aiPages) {
      if (random() < 0.25) continue;
      const impressions = Math.round(rand(3, 40) * trend(day));
      const clicks = Math.min(rand(0, 2), impressions);
      dayClicks += clicks;
      dayImps += impressions;
      aiPageRows.push({ siteId: site.id, searchType: "web", url: `https://${DEMO_DOMAIN}${pg.path}`, date: daysAgo(day + 3), clicks, impressions });
    }
    if (dayImps > 0) {
      aiDailyRows.push({ siteId: site.id, searchType: "web", date: daysAgo(day + 3), clicks: dayClicks, impressions: Math.round(dayImps * 0.9) });
    }
  }
  await db.aiSearchPage.createMany({ data: aiPageRows });
  await db.aiSearchDaily.createMany({ data: aiDailyRows });
  console.log(`Created ${aiPageRows.length} AI page records and ${aiDailyRows.length} AI daily totals`);

  // 4. Saved keywords
  const savedQueries = [
    { q: "best invoicing app for freelancers", notes: "High intent: target with a comparison page" },
    { q: "simple invoicing app", notes: "Keep in the top 3" },
    { q: "invoice software comparison", notes: "Striking distance: currently pos 8 to 15" },
    { q: "small business invoicing", notes: "Volume keyword, optimise the /features page" },
    { q: "free invoice generator", notes: "High volume, low position: a dedicated landing page?" },
  ];
  for (const sk of savedQueries) {
    await db.savedKeyword.create({
      data: { siteId: site.id, query: sk.q, notes: sk.notes },
    });
  }
  console.log(`Created ${savedQueries.length} saved keywords`);

  // 5. Crawl + audit pages + issues. pagesFound is set once the rows exist,
  // from their count, as the crawler does (one AuditPage row per crawled page).
  const crawl = await db.crawl.create({
    data: {
      siteId: site.id,
      status: "COMPLETED",
      startedAt: daysAgo(1),
      finishedAt: new Date(daysAgo(1).getTime() + 47_000), // 47 seconds
      pagesFound: 0,
      issuesFound: CRAWL_ISSUES.length + demoTagIssues().length,
      healthScore: 72,
      maxPages: 200,
    },
  });

  // Audit pages for every page in PAGES
  for (const pg of PAGES) {
    const url = `https://${DEMO_DOMAIN}${pg.path}`;
    await db.auditPage.create({
      data: {
        crawlId: crawl.id,
        url,
        statusCode: 200,
        title: pg.path === "/compare/time-trackers" ? null : pg.title,
        description: pg.path === "/blog/invoice-templates" ? "" : pg.path === "/" ? "Quilltab sends invoices, chases late payments and keeps your freelance books tidy." : `Learn about ${pg.title.split("·")[0].trim().toLowerCase()} at Quilltab.`,
        canonical: url,
        h1Count: pg.path === "/about" ? 0 : pg.path === "/docs/api" ? 3 : 1,
        h1s: pg.path === "/about" ? [] : pg.path === "/docs/api" ? [pg.title, "Authentication", "Endpoints"] : [pg.title.split("·")[0].trim()],
        wordCount: rand(300, 2800),
        imageCount: rand(1, 12),
        imagesMissingAlt: pg.path === "/blog/late-payment-emails" ? 4 : rand(0, 1),
        internalLinks: rand(8, 35),
        externalLinks: rand(0, 6),
        ...demoTagColumns(pg.path, pg.title),
        contentScore: rand(55, 95),
        responseTimeMs: pg.path === "/features/reports" ? 4200 : rand(120, 900),
        byteSize: pg.path === "/blog" ? 3_400_000 : rand(30_000, 450_000),
        indexable: true,
      },
    });
  }

  // Add a few extra crawled pages for broken links
  for (const extra of ["/old-landing", "/promo/summer-2025", "/features/legacy", "/blog/outdated-post"]) {
    const code = extra === "/features/legacy" ? 410 : extra === "/blog/outdated-post" ? 301 : 404;
    await db.auditPage.create({
      data: {
        crawlId: crawl.id,
        url: `https://${DEMO_DOMAIN}${extra}`,
        statusCode: code,
        redirectUrl: code === 301 ? `https://${DEMO_DOMAIN}/blog/old` : undefined,
        title: null,
        wordCount: 0,
        contentScore: 0,
        responseTimeMs: rand(50, 200),
        byteSize: rand(500, 2000),
        indexable: false,
      },
    });
  }

  // Crawl issues, with details shaped like the crawler's
  for (const issue of [...CRAWL_ISSUES, ...demoTagIssues()] as (typeof CRAWL_ISSUES)[number][]) {
    await db.crawlIssue.create({
      data: {
        crawlId: crawl.id,
        url: `https://${DEMO_DOMAIN}${issue.path}`,
        type: issue.type,
        severity: issue.severity,
        message: issue.message,
        details:
          issue.kind === "orphan"
            ? { kind: "orphan", contentScore: rand(30, 50) }
            : {
                ...(issue.kind ? { kind: issue.kind } : {}),
                howToFix: REMEDIATION[issue.type]?.howToFix ?? null,
              },
      },
    });
  }

  // The crawler's own bookkeeping rows (details.kind crawl_summary and
  // content_score). The app never lists or counts them as issues. The summary
  // totals match the rows above.
  const contentAvg = await db.auditPage.aggregate({ where: { crawlId: crawl.id }, _avg: { contentScore: true } });
  const countKind = (kind: "orphan" | "not_in_sitemap") => CRAWL_ISSUES.filter((i) => i.kind === kind).length;
  await db.crawlIssue.create({
    data: {
      crawlId: crawl.id,
      url: `https://${DEMO_DOMAIN}/`,
      type: "MISSING_SCHEMA",
      severity: "INFO",
      message: "Crawl summary",
      details: {
        kind: "crawl_summary",
        sitemapUrls: 21,
        missingFromSitemap: countKind("not_in_sitemap"),
        orphans: countKind("orphan"),
        avgContentScore: Math.round(contentAvg._avg.contentScore ?? 0),
      },
    },
  });
  for (const path of ["/blog", "/about", "/blog/vat-for-freelancers"]) {
    await db.crawlIssue.create({
      data: {
        crawlId: crawl.id,
        url: `https://${DEMO_DOMAIN}${path}`,
        type: "MISSING_DESCRIPTION",
        severity: "INFO",
        message: `On-page content score ${rand(50, 59)}/100`,
        details: { kind: "content_score", contentScore: rand(50, 59) },
      },
    });
  }
  const pagesFound = await db.auditPage.count({ where: { crawlId: crawl.id } });
  await db.crawl.update({ where: { id: crawl.id }, data: { pagesFound } });
  console.log(`Created crawl (health: 72/100) with ${pagesFound} audit pages, ${CRAWL_ISSUES.length + demoTagIssues().length} issues and 4 internal rows`);

  // 6. Some audit links
  const linkPairs = [
    { from: "/", to: "/pricing" },
    { from: "/", to: "/features" },
    { from: "/", to: "/blog" },
    { from: "/pricing", to: "/features" },
    { from: "/blog", to: "/blog/freelance-invoice-guide" },
    { from: "/blog", to: "/blog/late-payment-emails" },
    { from: "/blog/freelance-invoice-guide", to: "/features" },
    { from: "/blog/freelance-invoice-guide", to: "/pricing" },
    { from: "/features", to: "/features/recurring-invoices" },
    { from: "/features", to: "/features/payments" },
    { from: "/compare/spreadsheets", to: "/pricing" },
    { from: "/blog/late-payment-emails", to: "/compare/spreadsheets" },
    // External links (reserved example domains, no real companies)
    { from: "/blog/freelance-invoice-guide", to: "https://www.example.org/invoice-basics" },
    { from: "/integrations", to: "https://www.example.net/apps/quilltab" },
  ];
  for (const lp of linkPairs) {
    const isInternal = lp.to.startsWith("/");
    await db.auditLink.create({
      data: {
        crawlId: crawl.id,
        sourceUrl: `https://${DEMO_DOMAIN}${lp.from}`,
        targetUrl: isInternal ? `https://${DEMO_DOMAIN}${lp.to}` : lp.to,
        anchorText: isInternal ? PAGES.find((p) => p.path === lp.to)?.title?.split("·")[0].trim() ?? "Link" : "External resource",
        isInternal,
        isNofollow: !isInternal,
        statusCode: 200,
      },
    });
  }
  console.log(`Created ${linkPairs.length} audit links`);

  // 7. Core Web Vitals: 4 reports (mobile + desktop, 2 dates)
  const vitalsPages = ["/", "/pricing", "/blog/freelance-invoice-guide", "/features"];
  let vitalsCount = 0;
  for (const vp of vitalsPages) {
    for (const device of ["MOBILE", "DESKTOP"]) {
      for (let week = 0; week < 3; week++) {
        const isMobile = device === "MOBILE";
        await db.vitalsReport.create({
          data: {
            siteId: site.id,
            url: `https://${DEMO_DOMAIN}${vp}`,
            device,
            date: daysAgo(week * 7),
            lcp: isMobile ? randf(1.8, 3.2) : randf(1.2, 2.4),
            fid: isMobile ? randf(80, 180) : randf(30, 90),
            cls: randf(0.02, 0.18),
            inp: isMobile ? randf(150, 350) : randf(80, 200),
            perfScore: isMobile ? rand(55, 82) : rand(75, 98),
            speedIndex: isMobile ? randf(2.5, 5.0) : randf(1.5, 3.0),
            ttfb: randf(0.15, 0.65),
          },
        });
        vitalsCount++;
      }
    }
  }
  console.log(`Created ${vitalsCount} vitals reports`);

  // 8. Alerts
  await db.alert.create({
    data: {
      userId: user.id,
      siteId: site.id,
      type: "TRAFFIC_DROP",
      channel: "EMAIL",
      config: { threshold: 20, period: 7 },
      enabled: true,
    },
  });
  await db.alert.create({
    data: {
      userId: user.id,
      siteId: site.id,
      type: "CRAWL_ISSUES",
      channel: "SLACK",
      config: { severity: "CRITICAL" },
      enabled: true,
    },
  });
  console.log("Created 2 alert rules");

  console.log("\nDemo seed complete. Open the site in the app to see the data.");
}

// -------------------------------------------------------------------------
// Entry point
// -------------------------------------------------------------------------

async function main() {
  const isClean = process.argv.includes("--clean");

  if (isClean) {
    await clean();
  } else {
    await seed();
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
