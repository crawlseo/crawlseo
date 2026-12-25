import { beforeEach, describe, expect, it, vi } from "vitest";

// "Check now" on the Alerts page checks that site, through the per-site job the scheduler queues.
// Nothing here evaluates every site of the account.

const { db, auth, ensureDefaultAlerts, evaluateAlertsForUser, requestSiteJob, dispatchJob } = vi.hoisted(() => ({
  db: { site: { findUnique: vi.fn() }, alert: { findMany: vi.fn() } },
  auth: vi.fn(),
  ensureDefaultAlerts: vi.fn(async () => undefined),
  evaluateAlertsForUser: vi.fn(async () => []),
  requestSiteJob: vi.fn(async () => ({ job: { id: "job-1", status: "QUEUED" }, created: true })),
  dispatchJob: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("@/lib/alerts/evaluate", () => ({ ensureDefaultAlerts, evaluateAlertsForUser }));
vi.mock("@/lib/jobs/site-jobs", () => ({ requestSiteJob }));
vi.mock("@/lib/jobs/dispatch", () => ({ dispatchJob }));

import { ALERTS_EVALUATE_JOB } from "@/lib/jobs/handlers";
import { POST } from "./route";

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/alerts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ user: { id: "user-1" } });
  db.site.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
    where.id === "site-1" ? { userId: "user-1" } : where.id === "site-other" ? { userId: "user-2" } : null
  );
});

describe("POST /api/alerts", () => {
  it("queues the per-site evaluation job for an owned site and answers 202", async () => {
    const res = await post({ action: "evaluate", siteId: "site-1" });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ jobId: "job-1", status: "QUEUED" });
    expect(requestSiteJob).toHaveBeenCalledWith(db, { type: ALERTS_EVALUATE_JOB, siteId: "site-1", source: "manual" });
    expect(dispatchJob).toHaveBeenCalledWith(db, { id: "job-1", status: "QUEUED" });
    // A site without rules gets the defaults before the check.
    expect(ensureDefaultAlerts).toHaveBeenCalledWith("user-1", "site-1");
    expect(evaluateAlertsForUser).not.toHaveBeenCalled();
  });

  it("says when an evaluation of the site is already queued", async () => {
    requestSiteJob.mockResolvedValueOnce({ job: { id: "job-0", status: "RUNNING" }, created: false });
    const res = await post({ action: "evaluate", siteId: "site-1" });
    expect(await res.json()).toEqual({ jobId: "job-0", status: "RUNNING", alreadyActive: true });
  });

  it.each([
    ["no site id", { action: "evaluate" }],
    ["an empty site id", { action: "evaluate", siteId: "  " }],
    ["a site id that is not a string", { action: "evaluate", siteId: 7 }],
    ["no action", { siteId: "site-1" }],
    ["an unknown action", { action: "evaluate-all", siteId: "site-1" }],
    ["a body that is not an object", "[]"],
    ["a body that is not JSON", "not json"],
  ])("answers 400 to %s and evaluates nothing", async (_, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(requestSiteJob).not.toHaveBeenCalled();
    expect(evaluateAlertsForUser).not.toHaveBeenCalled();
    expect(ensureDefaultAlerts).not.toHaveBeenCalled();
  });

  it("answers 404 for a site of another user or no site", async () => {
    for (const siteId of ["site-other", "site-missing"]) {
      const res = await post({ action: "evaluate", siteId });
      expect(res.status).toBe(404);
    }
    expect(requestSiteJob).not.toHaveBeenCalled();
    expect(ensureDefaultAlerts).not.toHaveBeenCalled();
  });

  it("answers 401 without a user id", async () => {
    auth.mockResolvedValueOnce({ user: {} });
    expect((await post({ action: "evaluate", siteId: "site-1" })).status).toBe(401);
    expect(db.site.findUnique).not.toHaveBeenCalled();
  });

  it("adds the default alerts with ensure and queues nothing", async () => {
    const res = await post({ action: "ensure", siteId: "site-1" });
    expect(res.status).toBe(200);
    expect(ensureDefaultAlerts).toHaveBeenCalledWith("user-1", "site-1");
    expect(requestSiteJob).not.toHaveBeenCalled();
  });
});
