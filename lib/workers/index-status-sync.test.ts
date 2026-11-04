import type { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The index-status sync on the real Prisma client (PGlite), with Google
// stubbed at fetch: which URLs it asks about, in which order, what it keeps,
// and how it stops.

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db", async () => {
  const { lazyDb } = await import("@/lib/testing/pglite");
  return { db: lazyDb(holder) };
});

import { createTestDb, type TestDb } from "@/lib/testing/pglite";
import { JobLostError, JobReleasedError } from "@/lib/jobs/types";
import { syncIndexStatus } from "./index-status-sync";

const DAY = 86_400_000;
const ago = (ms: number) => new Date(Date.now() - ms);
const SITE = { id: "s1", userId: "u1", gscProperty: "sc-domain:quilltab.app" };
const url = (path: string) => `https://quilltab.app/${path}`;

let t: TestDb;
let db: PrismaClient;
let asked: string[];

beforeAll(async () => {
  t = await createTestDb();
  db = holder.db = t.db;
  // Google tokens in the legacy plain-text form, valid for a year, so an inspection reaches the stubbed fetch.
  await db.user.create({
    data: { id: "u1", email: "demo@quilltab.app", googleTokens: { accessToken: "test-access", refreshToken: "test-refresh", expiresAt: Date.now() + 365 * DAY } },
  });
  await db.site.create({ data: { id: "s1", userId: "u1", domain: "quilltab.app", gscProperty: SITE.gscProperty } });
}, 120_000);

afterAll(async () => {
  await t?.close();
});

beforeEach(async () => {
  await db.indexStatusChange.deleteMany();
  await db.indexStatus.deleteMany();
  await db.crawl.deleteMany();
  vi.spyOn(console, "error").mockImplementation(() => {});
  stubGoogle({});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

type Answer = { status?: number; verdict?: string; coverageState?: string; lastCrawlTime?: string };

/** Google answers per URL (PASS "Submitted and indexed" unless told otherwise); `asked` lists the URLs in call order. */
function stubGoogle(answers: Record<string, Answer>) {
  asked = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_: string, init?: RequestInit) => {
      const inspected = JSON.parse(String(init?.body)).inspectionUrl as string;
      asked.push(inspected);
      const { status = 200, ...a } = answers[inspected] ?? {};
      if (status !== 200) return Response.json({ error: { message: "secret detail from Google" } }, { status });
      return Response.json({ inspectionResult: { indexStatusResult: { verdict: "PASS", coverageState: "Submitted and indexed", ...a } } });
    })
  );
}

type Page = { path: string; statusCode?: number; indexable?: boolean; redirectUrl?: string; host?: string };

async function crawl(pages: Page[], opts: { id?: string; status?: "COMPLETED" | "FAILED"; startedAt?: Date } = {}) {
  const id = opts.id ?? "c1";
  await db.crawl.create({ data: { id, siteId: "s1", status: opts.status ?? "COMPLETED", startedAt: opts.startedAt ?? ago(DAY) } });
  await db.auditPage.createMany({
    data: pages.map((p) => ({
      crawlId: id,
      url: p.host ? `https://${p.host}/${p.path}` : url(p.path),
      statusCode: p.statusCode ?? 200,
      indexable: p.indexable ?? true,
      redirectUrl: p.redirectUrl ?? null,
    })),
  });
}

const run = (signal = new AbortController().signal) => syncIndexStatus(db, SITE, signal);
const row = (path: string) => db.indexStatus.findUniqueOrThrow({ where: { siteId_url: { siteId: "s1", url: url(path) } } });
const seed = (path: string, data: { verdict?: string | null; coverageState?: string | null; inspectedAt: Date; stateSince?: Date; lastCrawlTime?: Date }) =>
  db.indexStatus.create({
    data: { siteId: "s1", url: url(path), verdict: "PASS", coverageState: "Submitted and indexed", stateSince: data.inspectedAt, ...data },
  });

describe("what it keeps", () => {
  it("the first observation of a URL writes its row and no change row", async () => {
    await crawl([{ path: "a" }]);
    stubGoogle({ [url("a")]: { lastCrawlTime: "2026-11-01T08:30:00Z" } });
    const result = await run();

    expect(result).toEqual({ inspected: 1, indexed: 1, notIndexed: 0, unknown: 0, changes: 0 });
    const r = await row("a");
    expect(r).toMatchObject({ verdict: "PASS", coverageState: "Submitted and indexed", lastCrawlTime: new Date("2026-11-01T08:30:00Z") });
    expect(r.stateSince).toEqual(r.inspectedAt);
    expect(await db.indexStatusChange.count()).toBe(0);
  });

  it("a changed state writes one change row and restarts stateSince", async () => {
    await crawl([{ path: "a" }]);
    const since = ago(5 * DAY);
    await seed("a", { inspectedAt: ago(2 * DAY), stateSince: since });
    stubGoogle({ [url("a")]: { verdict: "NEUTRAL", coverageState: "Crawled - currently not indexed" } });
    const result = await run();

    expect(result).toMatchObject({ inspected: 1, indexed: 0, notIndexed: 1, changes: 1 });
    const r = await row("a");
    expect(r.stateSince.getTime()).toBeGreaterThan(since.getTime());
    expect(r.stateSince).toEqual(r.inspectedAt);
    expect(await db.indexStatusChange.findMany()).toMatchObject([
      { url: url("a"), fromVerdict: "PASS", fromCoverageState: "Submitted and indexed", toVerdict: "NEUTRAL", toCoverageState: "Crawled - currently not indexed", observedAt: r.inspectedAt },
    ]);
  });

  it("a new lastCrawlTime alone is not a change: no change row, stateSince kept", async () => {
    await crawl([{ path: "a" }]);
    const since = ago(5 * DAY);
    await seed("a", { inspectedAt: ago(2 * DAY), stateSince: since, lastCrawlTime: ago(9 * DAY) });
    stubGoogle({ [url("a")]: { lastCrawlTime: "2026-11-03T08:30:00Z" } });
    expect(await run()).toMatchObject({ inspected: 1, changes: 0 });
    const r = await row("a");
    expect(r.stateSince).toEqual(since);
    expect(r.lastCrawlTime).toEqual(new Date("2026-11-03T08:30:00Z"));
    expect(r.inspectedAt.getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(await db.indexStatusChange.count()).toBe(0);
  });

  it("counts indexed, not indexed and unknown (no verdict) for this run", async () => {
    await crawl([{ path: "a" }, { path: "b" }, { path: "c" }]);
    // Google leaves out the fields it has no value for: no verdict is unknown.
    stubGoogle({ [url("b")]: { verdict: "FAIL", coverageState: "Server error (5xx)" }, [url("c")]: { verdict: undefined, coverageState: undefined } });
    expect(await run()).toEqual({ inspected: 3, indexed: 1, notIndexed: 1, unknown: 1, changes: 0 });
  });
});

describe("which URLs", () => {
  it("never-inspected URLs first, then the oldest inspection", async () => {
    await crawl([{ path: "new1" }, { path: "recent" }, { path: "oldest" }, { path: "middle" }, { path: "new2" }]);
    await seed("recent", { inspectedAt: ago(1 * DAY) });
    await seed("oldest", { inspectedAt: ago(9 * DAY) });
    await seed("middle", { inspectedAt: ago(4 * DAY) });
    vi.stubEnv("INDEX_STATUS_DAILY_CAP", "10");
    await run();
    expect(asked).toEqual([url("new1"), url("new2"), url("oldest"), url("middle"), url("recent")]);
  });

  it("a daily run up to 2 hours early still gets the full cap", async () => {
    // A site larger than the cap: the previous run used all of it 22 hours ago.
    await crawl([{ path: "a" }, { path: "b" }, { path: "c" }]);
    await seed("a", { inspectedAt: ago(22 * 3_600_000) });
    await seed("b", { inspectedAt: ago(22 * 3_600_000) });
    vi.stubEnv("INDEX_STATUS_DAILY_CAP", "2");
    const result = await run();
    expect(asked).toEqual([url("c"), url("a")]);
    expect(result.inspected).toBe(2);
  });

  it("does not ask again about a URL inspected within the window, even with cap to spare", async () => {
    await crawl([{ path: "a" }, { path: "b" }]);
    await seed("a", { inspectedAt: ago(3_600_000) });
    const result = await run();
    expect(asked).toEqual([url("b")]);
    expect(result.inspected).toBe(1);
  });

  it("takes at most the cap minus the rows inspected within the window", async () => {
    await crawl([{ path: "a" }, { path: "b" }, { path: "c" }, { path: "d" }]);
    await seed("a", { inspectedAt: ago(2 * 3_600_000) });
    await seed("b", { inspectedAt: ago(25 * 3_600_000) });
    vi.stubEnv("INDEX_STATUS_DAILY_CAP", "3");
    const result = await run();
    // Cap 3, one row within the window (b was 25 hours ago): two left, the never-inspected ones.
    expect(asked).toEqual([url("c"), url("d")]);
    expect(result.inspected).toBe(2);
  });

  it("calls Google not at all once the cap is used up", async () => {
    await crawl([{ path: "a" }, { path: "b" }]);
    await seed("a", { inspectedAt: ago(3_600_000) });
    vi.stubEnv("INDEX_STATUS_DAILY_CAP", "1");
    expect(await run()).toEqual({ inspected: 0, reason: "daily cap reached" });
    expect(asked).toEqual([]);
  });

  it("the cap defaults to 500", async () => {
    await crawl(Array.from({ length: 3 }, (_, i) => ({ path: `p${i}` })));
    for (let i = 0; i < 499; i++) await seed(`old${i}`, { inspectedAt: ago(3_600_000) });
    await run();
    expect(asked).toHaveLength(1);
  });

  it("only URLs the property covers", async () => {
    await crawl([{ path: "a" }, { path: "b", host: "blog.quilltab.app" }, { path: "c", host: "quilltab.example" }]);
    await run();
    expect(asked).toEqual(["https://blog.quilltab.app/b", url("a")]);

    await db.indexStatus.deleteMany();
    await syncIndexStatus(db, { ...SITE, gscProperty: "https://quilltab.app/" }, new AbortController().signal);
    expect(asked.slice(2)).toEqual([url("a")]);
  });

  it("skips noindex, non-200 and redirecting pages", async () => {
    await crawl([
      { path: "ok" },
      { path: "noindex", indexable: false },
      { path: "missing", statusCode: 404 },
      { path: "moved", statusCode: 200, redirectUrl: url("ok") },
      { path: "redirect", statusCode: 301 },
    ]);
    await run();
    expect(asked).toEqual([url("ok")]);
  });

  it("reads the latest finished, successful crawl and ignores a failed one", async () => {
    await crawl([{ path: "old" }], { id: "c1", startedAt: ago(10 * DAY) });
    await crawl([{ path: "failed" }], { id: "c2", status: "FAILED", startedAt: ago(1 * DAY) });
    await run();
    expect(asked).toEqual([url("old")]);
    await crawl([{ path: "new" }], { id: "c3", startedAt: ago(2 * DAY) });
    await run();
    expect(asked.slice(1)).toEqual([url("new")]);
  });

  it("with no successful crawl it says so and asks Google nothing", async () => {
    await crawl([{ path: "a" }], { status: "FAILED" });
    expect(await run()).toEqual({ inspected: 0, reason: "no crawl yet" });
    expect(asked).toEqual([]);
  });
});

describe("errors", () => {
  it("quota (429) stops the run, keeps the rows already saved and is not a failure", async () => {
    await crawl([{ path: "a" }, { path: "b" }, { path: "c" }]);
    stubGoogle({ [url("b")]: { status: 429 } });
    const result = await run();

    expect(result).toEqual({ inspected: 1, indexed: 1, notIndexed: 0, unknown: 0, changes: 0, stopped: "quota" });
    expect(asked).toEqual([url("a"), url("b")]);
    expect((await db.indexStatus.findMany()).map((r) => r.url)).toEqual([url("a")]);
  });

  it("the next run goes on with the URLs not yet inspected", async () => {
    await crawl([{ path: "a" }, { path: "b" }, { path: "c" }]);
    stubGoogle({ [url("b")]: { status: 429 } });
    await run();
    stubGoogle({});
    await run();
    // a was inspected by the first run, so it is not asked about again.
    expect(asked).toEqual([url("b"), url("c")]);
  });

  it("a URL Google cannot inspect (400) is recorded with null fields and the run continues", async () => {
    await crawl([{ path: "a" }, { path: "b" }]);
    stubGoogle({ [url("a")]: { status: 400 } });
    const result = await run();

    expect(result).toEqual({ inspected: 2, indexed: 1, notIndexed: 0, unknown: 1, changes: 0 });
    expect(await row("a")).toMatchObject({ verdict: null, coverageState: null, indexingState: null, lastCrawlTime: null, googleCanonical: null });
    expect(await row("b")).toMatchObject({ verdict: "PASS" });
  });

  it("no access to the property (403) is a permanent failure that names the property, not Google's answer", async () => {
    await crawl([{ path: "a" }]);
    stubGoogle({ [url("a")]: { status: 403 } });
    const err = await run().catch((e) => e);
    expect(err).toMatchObject({ name: "JobError", code: "NO_ACCESS", permanent: true });
    expect(err.message).toContain("sc-domain:quilltab.app");
    expect(err.message).not.toContain("secret");
  });

  it("an expired Google connection is a permanent failure", async () => {
    await crawl([{ path: "a" }]);
    const user = await db.user.findUniqueOrThrow({ where: { id: "u1" } });
    await db.user.update({ where: { id: "u1" }, data: { googleTokens: { accessToken: "old", refreshToken: "revoked", expiresAt: 0 } } });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "invalid_grant" }, { status: 400 })));
    try {
      await expect(run()).rejects.toMatchObject({ name: "JobError", code: "REAUTH_REQUIRED", permanent: true });
    } finally {
      await db.user.update({ where: { id: "u1" }, data: { googleTokens: user.googleTokens ?? undefined } });
    }
  });

  it("any other Google error is retryable, keeps the work done and does not carry Google's body", async () => {
    await crawl([{ path: "a" }, { path: "b" }]);
    stubGoogle({ [url("b")]: { status: 500 } });
    const err = await run().catch((e) => e);
    expect(err).toMatchObject({ name: "JobError", permanent: false });
    expect(err.message).toBe("Search Console URL Inspection failed (HTTP 500)");
    expect((await db.indexStatus.findMany()).map((r) => r.url)).toEqual([url("a")]);
  });

  it("stops between URLs when the job is told to, with what it saved kept", async () => {
    await crawl([{ path: "a" }, { path: "b" }]);
    const stop = new AbortController();
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        // Told to stop after the first URL's answer was saved, during the gap before the second.
        if (++calls === 1) setTimeout(() => stop.abort(new JobReleasedError()), 50);
        return Response.json({ inspectionResult: { indexStatusResult: { verdict: "PASS", coverageState: "Submitted and indexed" } } });
      })
    );
    await expect(run(stop.signal)).rejects.toBeInstanceOf(JobReleasedError);
    expect(calls).toBe(1);
    expect(await db.indexStatus.count()).toBe(1);
  });

  it("an answer that arrives after the job was taken over is not written", async () => {
    await crawl([{ path: "a" }]);
    await seed("a", { inspectedAt: ago(2 * DAY) });
    const stop = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        stop.abort(new JobLostError());
        return Response.json({ inspectionResult: { indexStatusResult: { verdict: "FAIL", coverageState: "Server error (5xx)" } } });
      })
    );
    await expect(run(stop.signal)).rejects.toBeInstanceOf(JobLostError);
    expect((await db.indexStatus.findFirstOrThrow()).verdict).toBe("PASS");
    expect(await db.indexStatusChange.count()).toBe(0);
  });

  it("a stop during the call ends the job with its reason, not as a Google failure", async () => {
    await crawl([{ path: "a" }]);
    const stop = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        stop.abort(new JobReleasedError());
        throw new DOMException("aborted", "AbortError");
      })
    );
    await expect(run(stop.signal)).rejects.toBeInstanceOf(JobReleasedError);
  });

  it("a Google 401 is a permanent reconnect failure", async () => {
    await crawl([{ path: "a" }]);
    stubGoogle({ [url("a")]: { status: 401 } });
    await expect(run()).rejects.toMatchObject({ code: "REAUTH_REQUIRED", permanent: true });
  });

  it("gives each call a deadline", async () => {
    await crawl([{ path: "a" }]);
    stubGoogle({});
    await run();
    const init = vi.mocked(fetch).mock.calls[0][1];
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("waits between calls", async () => {
    await crawl([{ path: "a" }, { path: "b" }, { path: "c" }]);
    stubGoogle({});
    const started = Date.now();
    await run();
    expect(asked).toHaveLength(3);
    expect(Date.now() - started).toBeGreaterThanOrEqual(390);
  });
});

describe("cleanup", () => {
  it("deletes rows of URLs out of the crawl once 30 days old, keeps newer ones, the crawl's own and every change row", async () => {
    await crawl([{ path: "now" }]);
    await seed("gone-old", { verdict: "FAIL", coverageState: "Not found (404)", inspectedAt: ago(31 * DAY) });
    await seed("gone-recent", { verdict: "FAIL", coverageState: "Not found (404)", inspectedAt: ago(29 * DAY) });
    await seed("now", { inspectedAt: ago(40 * DAY) });
    await db.indexStatusChange.create({ data: { siteId: "s1", url: url("gone-old"), fromVerdict: "PASS", toVerdict: "FAIL", observedAt: ago(35 * DAY) } });
    vi.stubEnv("INDEX_STATUS_DAILY_CAP", "10");
    await run();

    expect((await db.indexStatus.findMany({ orderBy: { url: "asc" } })).map((r) => r.url)).toEqual([url("gone-recent"), url("now")]);
    expect(await db.indexStatusChange.count()).toBe(1);
  });

  it("an indexed page that left the crawl is still asked about, so its drop is seen; then it stops", async () => {
    await crawl([{ path: "now" }, { path: "gone", statusCode: 404 }]);
    await seed("gone", { inspectedAt: ago(2 * DAY) });
    stubGoogle({ [url("gone")]: { verdict: "FAIL", coverageState: "Not found (404)" } });
    await run();
    expect(asked).toContain(url("gone"));
    expect(await db.indexStatusChange.findFirstOrThrow()).toMatchObject({ url: url("gone"), fromVerdict: "PASS", toVerdict: "FAIL" });

    // Not on Google any more: not asked about again, and its row ages out.
    await db.indexStatus.updateMany({ data: { inspectedAt: ago(2 * DAY) } });
    stubGoogle({});
    await run();
    expect(asked).not.toContain(url("gone"));
  });

  it("an indexed page that left the crawl for another property's URL is not asked about", async () => {
    await crawl([{ path: "now" }]);
    await db.indexStatus.create({
      data: { siteId: "s1", url: "https://other.example/x", verdict: "PASS", coverageState: "Submitted and indexed", inspectedAt: ago(2 * DAY), stateSince: ago(2 * DAY) },
    });
    stubGoogle({});
    await run();
    expect(asked).toEqual([url("now")]);
  });

  it("deletes nothing when the crawl has no URL the property covers", async () => {
    await crawl([{ path: "x", host: "quilltab.example" }]);
    await seed("old", { inspectedAt: ago(60 * DAY) });
    await run();
    expect(await db.indexStatus.count()).toBe(1);
  });
});
