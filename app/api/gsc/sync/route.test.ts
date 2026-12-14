import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, runGSCSync, FakeReauthError } = vi.hoisted(() => {
  class FakeReauthError extends Error {
    constructor() {
      super("Google access expired");
      this.name = "ReauthRequiredError";
    }
  }
  return {
    db: {
      site: { findUnique: vi.fn() },
    },
    runGSCSync: vi.fn(),
    FakeReauthError,
  };
});

vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "user-1" } })) }));
vi.mock("@/lib/google", () => ({ ReauthRequiredError: FakeReauthError }));
vi.mock("@/lib/workers/gsc-sync", () => ({ runGSCSync }));

const { requestSiteJob, dispatchJob } = vi.hoisted(() => ({
  requestSiteJob: vi.fn(async () => ({ job: { id: "job-1", status: "QUEUED" }, created: true })),
  dispatchJob: vi.fn(),
}));
vi.mock("@/lib/jobs/site-jobs", () => ({ requestSiteJob }));
vi.mock("@/lib/jobs/dispatch", () => ({ dispatchJob }));

import type { Job, PrismaClient } from "@prisma/client";
import { POST } from "./route";
import { getJobHandler, GSC_SYNC_JOB } from "@/lib/jobs/handlers";
import { JobError } from "@/lib/jobs/types";

// The sync itself (dates, pagination, writes) is tested on a real database in
// lib/workers/gsc-sync.test.ts. Here: the route that queues it and the job
// that runs it.

const signal = new AbortController().signal;

/** The sync the route queues, run the way the queue runs it. */
function runSyncJob(deadline?: number) {
  const job = { id: "job-1", siteId: "site-1", type: GSC_SYNC_JOB, attempts: 1, maxAttempts: 3 } as Job;
  return getJobHandler(GSC_SYNC_JOB)!.run({
    db: db as unknown as PrismaClient,
    job,
    workerId: "test",
    signal,
    deadline,
  });
}

const syncResult = {
  success: true,
  status: "partial",
  importId: "imp-1",
  backfill: false,
  keywordsInserted: 40,
  pagesInserted: 90,
  startDate: "2026-11-14",
  endDate: "2026-12-11",
  totalsStartDate: "2026-06-13",
  totalsEndDate: "2026-12-11",
  daysWithTotals: 182,
  daysEmpty: 3,
  daysTotal: 28,
  daysImported: 27,
  daysTruncated: 2,
  daysFailed: 1,
  rowsRejected: 5,
  failureReason: "Search Console request failed: 500 Internal Server Error",
};

function syncRequest() {
  return new Request("http://localhost/api/gsc/sync", {
    method: "POST",
    body: JSON.stringify({ siteId: "site-1" }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  db.site.findUnique.mockResolvedValue({
    id: "site-1",
    userId: "user-1",
    domain: "quilltab.app",
    gscProperty: "sc-domain:quilltab.app",
    bingSite: null,
  });
  runGSCSync.mockResolvedValue(syncResult);
});

describe("POST /api/gsc/sync", () => {
  it("queues a sync job and answers 202 with its id", async () => {
    const res = await POST(syncRequest());
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ jobId: "job-1", status: "QUEUED" });
    expect(requestSiteJob).toHaveBeenCalledWith(db, { type: GSC_SYNC_JOB, siteId: "site-1", source: "manual" });
    expect(dispatchJob).toHaveBeenCalledWith(db, { id: "job-1", status: "QUEUED" });
    expect(runGSCSync).not.toHaveBeenCalled();
  });

  it("says so when a sync is already queued or running", async () => {
    requestSiteJob.mockResolvedValueOnce({ job: { id: "job-0", status: "RUNNING" }, created: false });
    const res = await POST(syncRequest());
    expect(await res.json()).toEqual({ jobId: "job-0", status: "RUNNING", alreadyActive: true });
  });

  it("still rejects a site owned by someone else without queueing", async () => {
    db.site.findUnique.mockResolvedValue({ userId: "someone-else", gscProperty: "sc-domain:quilltab.app" });

    const res = await POST(syncRequest());

    expect(res.status).toBe(404);
    expect(requestSiteJob).not.toHaveBeenCalled();
  });

  it("answers 400 for a site without a GSC property", async () => {
    db.site.findUnique.mockResolvedValue({ userId: "user-1", gscProperty: null });
    expect((await POST(syncRequest())).status).toBe(400);
    expect(requestSiteJob).not.toHaveBeenCalled();
  });
});

describe("gsc-sync job", () => {
  it("passes the job's signal and deadline to the sync", async () => {
    await runSyncJob(123_456);
    expect(runGSCSync).toHaveBeenCalledWith("user-1", "site-1", "sc-domain:quilltab.app", { db, signal, deadline: 123_456 });
  });

  it("keeps the old result fields and adds the import's status and day counts", async () => {
    expect(await runSyncJob()).toEqual({
      keywordsInserted: 40,
      pagesInserted: 90,
      startDate: "2026-11-14",
      endDate: "2026-12-11",
      status: "partial",
      importId: "imp-1",
      backfill: false,
      totalsStartDate: "2026-06-13",
      totalsEndDate: "2026-12-11",
      daysWithTotals: 182,
      daysEmpty: 3,
      daysTotal: 28,
      daysImported: 27,
      daysTruncated: 2,
      daysFailed: 1,
      rowsRejected: 5,
      failureReason: "Search Console request failed: 500 Internal Server Error",
    });
  });

  it("fails an expired Google token permanently with REAUTH_REQUIRED", async () => {
    runGSCSync.mockRejectedValue(new FakeReauthError());

    const err = await runSyncJob().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(JobError);
    expect(err).toMatchObject({ code: "REAUTH_REQUIRED", permanent: true });
    expect(getJobHandler(GSC_SYNC_JOB)!.isPermanent(err)).toBe(true);
  });

  it("lets a failed totals request or write retry", async () => {
    runGSCSync.mockRejectedValue(new Error("Search Console quota exhausted: 429"));
    const err = await runSyncJob().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(getJobHandler(GSC_SYNC_JOB)!.isPermanent(err)).toBe(false);
  });

  it("queues an alert evaluation and the Google AI sync once it succeeded", () => {
    expect(getJobHandler(GSC_SYNC_JOB)!.followUps?.({} as Job)).toEqual(["alerts-evaluate", "gsc-ai-sync"]);
  });
});
