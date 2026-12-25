import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { JobView } from "@/lib/jobs/client";
import { EvaluateAlertsButton, evaluateJobOutcome, requestEvaluation } from "./evaluate-alerts-button";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const job = (over: Partial<JobView>): JobView => ({
  id: "j1",
  type: "alerts-evaluate",
  status: "SUCCEEDED",
  attempts: 1,
  maxAttempts: 3,
  runAt: "2026-12-14T12:00:00.000Z",
  startedAt: null,
  finishedAt: null,
  lastError: null,
  errorCode: null,
  result: null,
  crawl: null,
  stalled: false,
  waiting: false,
  nextAttemptAt: null,
  ...over,
});

describe("evaluateJobOutcome", () => {
  it("says there is nothing to report for this site", () => {
    expect(evaluateJobOutcome(job({ result: { fires: [] } }))).toEqual({
      tone: "done",
      text: "Checked. Nothing to report for this site.",
    });
  });

  it("says what each alert says and where it went", () => {
    const fires = [{ message: "a.example got no clicks." }, { message: "The latest crawl of a.example found 3 issues." }];
    expect(evaluateJobOutcome(job({ result: { fires: fires.slice(0, 1), webhook: true, email: true } }))).toEqual({
      tone: "done",
      text: "1 alert. a.example got no clicks. Going to your webhook and email, except any already sent in the last day.",
    });
    expect(evaluateJobOutcome(job({ result: { fires } }))).toEqual({
      tone: "done",
      text: "2 alerts. a.example got no clicks. The latest crawl of a.example found 3 issues.",
    });
  });

  it("reports a failed job as an error", () => {
    expect(evaluateJobOutcome(job({ status: "FAILED", lastError: "Site not found" }))).toEqual({
      tone: "error",
      text: "The check failed: Site not found",
    });
  });
});

describe("EvaluateAlertsButton", () => {
  it("renders a status and an alert region before anything happens", () => {
    const html = renderToStaticMarkup(<EvaluateAlertsButton siteId="site-1" />);
    expect(html).toContain('role="status"');
    expect(html).toContain('role="alert"');
    expect(html).toContain("Check now");
  });
});

describe("requestEvaluation", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends the site id with the evaluate action", async () => {
    const fetch = vi.fn(async () => Response.json({ jobId: "job-1", status: "QUEUED" }, { status: 202 }));
    vi.stubGlobal("fetch", fetch);
    expect(await requestEvaluation("site-1")).toEqual({ jobId: "job-1" });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/alerts");
    expect(JSON.parse(init.body as string)).toEqual({ action: "evaluate", siteId: "site-1" });
  });

  it("returns the server's error on a failed request", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ error: "Not found" }, { status: 404 }));
    expect(await requestEvaluation("site-x")).toEqual({ error: "Not found" });
    vi.stubGlobal("fetch", async () => new Response("oops", { status: 500 }));
    expect(await requestEvaluation("site-x")).toEqual({ error: "The check could not start (HTTP 500)." });
  });
});
