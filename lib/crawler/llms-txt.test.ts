import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The llms.txt check, end to end through runSiteCrawl: what it requests and
// how it classifies each answer. DNS and fetch are stubbed, the database is
// an in-memory stand-in, and timers are faked so timeouts run instantly.

const store = vi.hoisted(() => ({
  summary: null as Record<string, unknown> | null,
  issues: [] as { url: string; type: string; severity: string; message: string; details?: Record<string, unknown> }[],
}));
const { lookup } = vi.hoisted(() => ({
  lookup: vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]),
}));

vi.mock("dns/promises", () => ({ lookup, default: { lookup } }));
vi.mock("@/lib/db", () => ({
  db: {
    crawl: { create: async () => ({ id: "c1" }), update: async () => ({ id: "c1" }) },
    auditPage: { createMany: async ({ data }: { data: unknown[] }) => ({ count: data.length }) },
    auditLink: { createMany: async () => ({ count: 0 }) },
    crawlIssue: {
      createMany: async ({ data }: { data: typeof store.issues }) => {
        store.issues.push(...data);
        return { count: data.length };
      },
      create: async ({ data }: { data: { details: Record<string, unknown> } }) => {
        store.summary = data.details;
        return data;
      },
      count: async () => 0,
    },
  },
}));

import { computeHealthScore, runSiteCrawl, USER_AGENT } from "./engine";
import { classifyLlms, llmsTxtSummary, type LlmsTxtReport } from "./llms-txt";

/* ------------------------------------------------------------------ */
/*  A fake web                                                         */
/* ------------------------------------------------------------------ */

type Route = Response | ((init: RequestInit) => Promise<Response>);
let routes: Record<string, () => Route>;
let calls: { url: string; headers: Record<string, string> }[];

const HOME = () =>
  new Response("<html><head><title>Home</title></head><body><h1>Home</h1></body></html>", {
    status: 200,
    headers: { "content-type": "text/html" },
  });

function body(content: string, contentType = "text/plain; charset=utf-8", status = 200) {
  return () => new Response(content, { status, headers: { "content-type": contentType } });
}
function redirect(location: string) {
  return () => new Response(null, { status: 301, headers: { location } });
}
function hang() {
  return () => (init: RequestInit) =>
    new Promise<Response>((_, reject) => {
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason ?? new Error("aborted")));
    });
}

const fetchMock = vi.fn(async (input: string | URL, init: RequestInit = {}) => {
  const url = String(input);
  calls.push({ url, headers: (init.headers ?? {}) as Record<string, string> });
  let r: Route = routes[url]?.() ?? new Response("not found", { status: 404 });
  if (typeof r === "function") r = await r(init);
  return r;
});

async function crawl() {
  const p = runSiteCrawl("s1", "example.com", 5);
  let settled = false;
  p.then(
    () => (settled = true),
    () => (settled = true)
  );
  while (!settled) await vi.advanceTimersByTimeAsync(250);
  return p;
}

function report() {
  return store.summary?.llmsTxt as LlmsTxtReport | undefined;
}
function llmsIssues() {
  return store.issues.filter((i) => i.type.startsWith("LLMS_"));
}
function fetched(url: string) {
  return calls.some((c) => c.url === url);
}

const VALID = [
  "# Quilltab",
  "",
  "> Notes and docs for small teams.",
  "",
  "## Docs",
  "",
  "- [Quickstart](https://example.com/docs/quickstart.md): set up in five minutes",
  "- [API](https://example.com/docs/api.md): every endpoint",
  "",
  "## Optional",
  "",
  "- [Changelog](https://example.com/changelog.md)",
  "",
].join("\n");

const HTML_SHELL = "<!DOCTYPE html><html><head><title>Quilltab</title></head><body><div id=root></div></body></html>";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.stubGlobal("fetch", fetchMock);
  routes = {
    "https://example.com/robots.txt": body("User-agent: *\nAllow: /\n"),
    "https://example.com/": HOME,
  };
  calls = [];
  store.summary = null;
  store.issues = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/* ------------------------------------------------------------------ */
/*  States                                                             */
/* ------------------------------------------------------------------ */

describe("llms.txt states", () => {
  it("records a real file as valid, with its H1, links, sections and size, and no issue", async () => {
    routes["https://example.com/llms.txt"] = body(VALID, "text/markdown");

    await crawl();

    expect(report()).toMatchObject({
      checked: true,
      llms: {
        state: "valid",
        status: 200,
        contentType: "text/markdown",
        bytes: Buffer.byteLength(VALID),
        hasH1: true,
        links: 3,
        sections: 2,
      },
    });
    expect(llmsIssues()).toEqual([]);
  });

  it("calls HTML with status 200 a soft 404", async () => {
    routes["https://example.com/llms.txt"] = body(HTML_SHELL, "text/html; charset=utf-8");

    await crawl();

    expect(report()).toMatchObject({ llms: { state: "soft404" }, full: null });
    expect(llmsIssues()).toEqual([
      expect.objectContaining({
        url: "https://example.com/llms.txt",
        type: "LLMS_TXT_INVALID",
        severity: "INFO",
        message: "/llms.txt returns an HTML page with status 200, not a file",
        details: expect.objectContaining({
          state: "soft404",
          status: 200,
          contentType: "text/html; charset=utf-8",
          bytes: HTML_SHELL.length,
          links: null,
          sections: null,
          hasH1: null,
          howToFix: expect.stringContaining("not a ranking factor"),
        }),
      }),
    ]);
    expect(fetched("https://example.com/llms-full.txt")).toBe(false);
  });

  it("calls HTML served as text/plain a soft 404", async () => {
    routes["https://example.com/llms.txt"] = body(`\n  ${HTML_SHELL}`, "text/plain");

    await crawl();

    expect(report()).toMatchObject({ llms: { state: "soft404", contentType: "text/plain" } });
    expect(llmsIssues().map((i) => i.message)).toEqual([
      "/llms.txt returns an HTML page with status 200, not a file",
    ]);
  });

  it("calls JSON with status 200 a soft 404 and names the content type", async () => {
    routes["https://example.com/llms.txt"] = body('{"error":"not found","code":404,"path":"/llms.txt"}', "application/json");

    await crawl();

    expect(llmsIssues().map((i) => i.message)).toEqual([
      "/llms.txt returns application/json with status 200, not a text file",
    ]);
  });

  it("calls an empty body a stub", async () => {
    routes["https://example.com/llms.txt"] = body("");

    await crawl();

    expect(report()).toMatchObject({ llms: { state: "stub", bytes: 0 } });
    expect(llmsIssues()).toMatchObject([{ type: "LLMS_TXT_INVALID", message: "/llms.txt is empty" }]);
  });

  it("calls a body under 20 bytes a stub", async () => {
    routes["https://example.com/llms.txt"] = body("# Quilltab\n");

    await crawl();

    expect(report()).toMatchObject({ llms: { state: "stub", bytes: 11 } });
    expect(llmsIssues().map((i) => i.message)).toEqual(["/llms.txt has only 11 bytes, too short to be a file"]);
  });

  it("recognises a robots.txt served at /llms.txt", async () => {
    const robots = "# robots for example.com\nUser-agent: *\nDisallow: /admin\nSitemap: https://example.com/sitemap.xml\n";
    routes["https://example.com/llms.txt"] = body(robots);

    await crawl();

    expect(report()).toMatchObject({ llms: { state: "robots_body" } });
    expect(llmsIssues()).toMatchObject([
      { type: "LLMS_TXT_INVALID", message: "/llms.txt serves a robots.txt file, not an llms.txt" },
    ]);
  });

  it("records a 404 as missing, with no issue row", async () => {
    await crawl();

    expect(report()).toMatchObject({ checked: true, llms: { state: "missing", status: 404 }, full: null });
    expect(llmsIssues()).toEqual([]);
    expect(llmsTxtSummary(report()!)).toBe("No /llms.txt (status 404). Optional, and not a ranking factor");
  });

  it("records a 410 or a 500 as missing", async () => {
    routes["https://example.com/llms.txt"] = body("gone", "text/plain", 410);
    await crawl();
    expect(report()).toMatchObject({ llms: { state: "missing", status: 410 } });

    store.summary = null;
    routes["https://example.com/llms.txt"] = body("oops", "text/plain", 500);
    await crawl();
    expect(report()).toMatchObject({ llms: { state: "missing", status: 500 } });
    expect(llmsIssues()).toEqual([]);
  });

  it("records a timeout as unreachable, with no issue row", async () => {
    routes["https://example.com/llms.txt"] = hang();

    await crawl();

    expect(report()).toMatchObject({ llms: { state: "unreachable", status: null, error: "timeout" } });
    expect(llmsIssues()).toEqual([]);
  });

  it("follows a redirect to a valid file and records where it ended", async () => {
    routes["https://example.com/llms.txt"] = redirect("https://example.com/docs/llms.txt");
    routes["https://example.com/docs/llms.txt"] = body(VALID);

    await crawl();

    expect(report()).toMatchObject({
      llms: { url: "https://example.com/llms.txt", state: "valid", finalUrl: "https://example.com/docs/llms.txt" },
    });
    expect(llmsIssues()).toEqual([]);
  });

  it("reports a valid file with no H1 as incomplete", async () => {
    routes["https://example.com/llms.txt"] = body(VALID.replace("# Quilltab\n\n", ""));

    await crawl();

    expect(llmsIssues()).toEqual([
      expect.objectContaining({
        type: "LLMS_TXT_INCOMPLETE",
        severity: "INFO",
        message: "/llms.txt does not open with an H1 title",
        details: expect.objectContaining({ state: "valid", hasH1: false, links: 3, sections: 2 }),
      }),
    ]);
  });

  it("reports a valid file with no links as incomplete", async () => {
    routes["https://example.com/llms.txt"] = body("# Quilltab\n\n> Notes and docs for small teams.\n\n## Docs\n\nSee the website.\n");

    await crawl();

    expect(llmsIssues()).toMatchObject([
      { type: "LLMS_TXT_INCOMPLETE", message: "/llms.txt has no links", details: { hasH1: true, links: 0, sections: 1 } },
    ]);
  });
});

describe("llms-full.txt", () => {
  it("is requested only for a valid llms.txt, and its state and size recorded", async () => {
    const full = `${VALID}\n${"Full text of the docs. ".repeat(200)}`;
    routes["https://example.com/llms.txt"] = body(VALID);
    routes["https://example.com/llms-full.txt"] = body(full);

    await crawl();

    expect(report()).toMatchObject({
      full: { url: "https://example.com/llms-full.txt", state: "valid", bytes: Buffer.byteLength(full) },
      nearDuplicate: false,
    });
    expect(llmsIssues()).toEqual([]);
  });

  it("flags a near duplicate within 5% of llms.txt's size", async () => {
    routes["https://example.com/llms.txt"] = body(VALID);
    // Under 5% larger: the same index with a short line added.
    routes["https://example.com/llms-full.txt"] = body(`${VALID}\nWeekly.\n`);

    await crawl();

    expect(report()).toMatchObject({ nearDuplicate: true });
    expect(llmsIssues()).toEqual([
      expect.objectContaining({
        url: "https://example.com/llms-full.txt",
        type: "LLMS_FULL_DUPLICATE",
        severity: "INFO",
        details: expect.objectContaining({ state: "valid", llmsBytes: Buffer.byteLength(VALID) }),
      }),
    ]);
  });

  it("records a missing llms-full.txt without an issue", async () => {
    routes["https://example.com/llms.txt"] = body(VALID);

    await crawl();

    expect(report()).toMatchObject({ full: { state: "missing", status: 404 }, nearDuplicate: false });
    expect(llmsIssues()).toEqual([]);
  });
});

describe("how the check requests", () => {
  it("sends the crawler's User-Agent", async () => {
    routes["https://example.com/llms.txt"] = body(VALID);

    await crawl();

    const call = calls.find((c) => c.url === "https://example.com/llms.txt");
    expect(call?.headers["User-Agent"]).toBe(USER_AGENT);
  });

  it("obeys robots.txt and says it did not check", async () => {
    routes["https://example.com/robots.txt"] = body("User-agent: *\nDisallow: /llms\n");
    routes["https://example.com/llms.txt"] = body(VALID);

    await crawl();

    expect(fetched("https://example.com/llms.txt")).toBe(false);
    expect(report()).toEqual({ checked: false, url: "https://example.com/llms.txt", reason: "disallowed" });
    expect(llmsIssues()).toEqual([]);
  });

  it("does not check a host that does not resolve, as for robots.txt", async () => {
    lookup.mockImplementationOnce(async () => {
      throw Object.assign(new Error("getaddrinfo ENOTFOUND example.com"), { code: "ENOTFOUND" });
    });

    await crawl().catch(() => {});

    expect(fetched("https://example.com/llms.txt")).toBe(false);
    expect(report()).toBeUndefined();
  });

  it("reads at most 512 KB", () => {
    const big = new TextEncoder().encode(`# Big\n\n- [a](https://example.com/a)\n${"x".repeat(600 * 1024)}`);
    const capped = big.subarray(0, 512 * 1024);
    const f = classifyLlms(
      "https://example.com/llms.txt",
      { kind: "response", status: 200, contentType: "text/plain", body: capped, finalUrl: "https://example.com/llms.txt" },
      true
    );
    expect(f).toMatchObject({ state: "valid", bytes: 512 * 1024, truncated: true });
  });
});

describe("severity and score", () => {
  it("never moves the health score", () => {
    expect(
      computeHealthScore(
        [
          { url: "u", type: "LLMS_TXT_INVALID", severity: "INFO", message: "m" },
          { url: "u", type: "LLMS_FULL_DUPLICATE", severity: "INFO", message: "m" },
        ],
        [{ url: "u", indexable: true, statusCode: 200 }]
      )
    ).toBe(100);
  });
});
