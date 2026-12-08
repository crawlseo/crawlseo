import { readdirSync, readFileSync } from "fs";
import { join, relative, sep } from "path";
import { describe, expect, it } from "vitest";

// Issue #117: every DataForSEO request used to send language_code "en" and
// location_code 2840 (US) whatever the site's market. The market now comes
// from one helper, lib/dataforseo/market.ts; this test fails if a hard-coded
// code comes back anywhere else.

const ROOT = join(__dirname, "..", "..");
const DIRS = ["app", "components", "lib", "packages", "worker", "scripts"];
// The helper that owns the default, and the generated list of DataForSEO codes.
const ALLOWED = new Set(["lib/dataforseo/market.ts", "lib/dataforseo/markets-data.ts"]);

function sourceFiles(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" || e.name.startsWith(".") ? [] : sourceFiles(path);
    if (!/\.(ts|tsx|js|mjs)$/.test(e.name) || /\.test\.tsx?$/.test(e.name)) return [];
    return [path];
  });
}

const FILES = DIRS.flatMap((d) => sourceFiles(join(ROOT, d))).map((p) => ({
  path: relative(ROOT, p).split(sep).join("/"),
  text: readFileSync(p, "utf8"),
}));

const PATTERNS: Array<[string, RegExp]> = [
  ["the US location code 2840", /\b2840\b/],
  ["a literal location_code", /location_code["']?\s*:\s*\d/],
  ["a literal language_code", /language_code["']?\s*:\s*["'`]/],
  ['a fallback to "en"', /(\|\||\?\?)\s*["'`]en["'`]/],
  ['a default parameter of "en"', /\w+\s*=\s*["'`]en["'`]\s*[,)]/],
];

describe("no hard-coded DataForSEO market", () => {
  it("scans the app's source", () => {
    expect(FILES.some((f) => f.path === "lib/dataforseo/client.ts")).toBe(true);
    expect(FILES.length).toBeGreaterThan(100);
  });

  it.each(PATTERNS)("has no %s outside lib/dataforseo/market.ts", (_, pattern) => {
    const hits = FILES.filter((f) => !ALLOWED.has(f.path) && pattern.test(f.text)).map((f) => f.path);
    expect(hits).toEqual([]);
  });

  it("gives every DataForSEO Labs request the site's market", () => {
    const client = FILES.find((f) => f.path === "lib/dataforseo/client.ts")!.text;
    const labsCalls = client.match(/"\/dataforseo_labs\//g) ?? [];
    const withMarket = client.match(/\.\.\.marketRequestFields\(market\)/g) ?? [];
    expect(labsCalls.length).toBeGreaterThan(0);
    expect(withMarket.length).toBe(labsCalls.length);
  });

  it("calls DataForSEO only from lib/dataforseo", () => {
    const hits = FILES.filter(
      (f) => f.text.includes("api.dataforseo.com") && !f.path.startsWith("lib/dataforseo/")
    ).map((f) => f.path);
    expect(hits).toEqual([]);
  });
});
