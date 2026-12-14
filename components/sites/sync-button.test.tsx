import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ signIn: vi.fn() }));

const { SyncButton, syncJobOutcome, syncOutcome } = await import("./sync-button");
type JobView = import("@/lib/jobs/client").JobView;
const { PageHeader } = await import("@/components/ui/page-header");

const job = (over: Partial<JobView>): JobView => ({
  id: "j1",
  type: "gsc-sync",
  status: "QUEUED",
  attempts: 0,
  maxAttempts: 3,
  runAt: "2026-10-17T12:05:00.000Z",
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

describe("syncJobOutcome", () => {
  it("reads a finished sync job like the old response", () => {
    expect(syncJobOutcome(job({ status: "SUCCEEDED", result: { keywordsInserted: 3, pagesInserted: 2 } }))).toEqual({
      tone: "success",
      text: "Synced 3 keywords · 2 pages",
    });
  });

  it("maps an expired Google token to the reconnect prompt", () => {
    expect(syncJobOutcome(job({ status: "FAILED", lastError: "Google access expired", errorCode: "REAUTH_REQUIRED" })).tone).toBe("reauth");
  });

  it("shows the job's error otherwise", () => {
    expect(syncJobOutcome(job({ status: "FAILED", lastError: "socket hang up" }))).toEqual({
      tone: "error",
      text: "Sync failed: socket hang up",
    });
  });

  it("a sync waiting for an attempt nothing will start stops spinning and offers a retry", () => {
    const outcome = syncJobOutcome(
      job({ attempts: 1, lastError: "socket hang up", waiting: true, nextAttemptAt: "2026-10-17T12:05:00.000Z" })
    );
    expect(outcome.tone).toBe("waiting");
    expect(outcome.text).toMatch(/^Attempt 1 of 3 failed: socket hang up\. Next attempt at 17 Oct 12:05\b.*, or retry now\.$/);
  });
});

describe("syncOutcome", () => {
  it("reports rows synced as a success", () => {
    expect(syncOutcome(200, { keywordsInserted: 12, pagesInserted: 4 })).toEqual({
      tone: "success",
      text: "Synced 12 keywords · 4 pages",
    });
  });

  it("counts pages without keywords as a success", () => {
    expect(syncOutcome(200, { keywordsInserted: 0, pagesInserted: 7 }).tone).toBe("success");
  });

  it("reports zero keywords and zero pages as no data, neutral, with the API's date window", () => {
    expect(
      syncOutcome(200, { keywordsInserted: 0, pagesInserted: 0, startDate: "2026-09-16", endDate: "2026-10-14" })
    ).toEqual({
      tone: "empty",
      text: "GSC returned no data for 16 Sep 2026 to 14 Oct 2026. Check the property in Site settings.",
    });
  });

  it("still says no data when the response has no dates", () => {
    expect(syncOutcome(200, {})).toEqual({
      tone: "empty",
      text: "GSC returned no data. Check the property in Site settings.",
    });
  });

  it("passes on API errors and asks to reconnect when Google access expired", () => {
    expect(syncOutcome(500, { error: "Quota exceeded" })).toEqual({ tone: "error", text: "Sync failed: Quota exceeded" });
    expect(syncOutcome(400, {})).toEqual({ tone: "error", text: "Sync failed" });
    expect(syncOutcome(401, { code: "REAUTH_REQUIRED", error: "x" }).tone).toBe("reauth");
  });
});

describe("syncOutcome after an import (OSS-R2)", () => {
  const base = {
    keywordsInserted: 40,
    pagesInserted: 90,
    startDate: "2026-11-14",
    endDate: "2026-12-11",
    daysWithTotals: 182,
    daysEmpty: 0,
    daysTotal: 28,
    daysImported: 28,
    daysTruncated: 0,
    daysFailed: 0,
  };

  it("says how many days it imported", () => {
    expect(syncOutcome(200, { ...base, status: "complete" })).toEqual({ tone: "success", text: "Imported 28 days" });
  });

  it("says how many days Google's row limit cut short, and keeps the message up", () => {
    expect(syncOutcome(200, { ...base, status: "complete", daysTruncated: 2 })).toEqual({
      tone: "partial",
      text: "Imported 28 days, 2 days truncated at Google's 50,000 rows a day",
    });
  });

  it("a partial import says which days were not saved and why, never success with 0", () => {
    expect(
      syncOutcome(200, {
        ...base,
        status: "partial",
        keywordsInserted: 0,
        pagesInserted: 0,
        daysImported: 26,
        daysFailed: 2,
        failureReason: "connection reset while writing",
      })
    ).toEqual({
      tone: "partial",
      text: "Imported 26 of 28 days. 2 days not saved: connection reset while writing. The next sync tries again.",
    });
  });

  it("says no data only when Google reported zero for every day", () => {
    expect(syncOutcome(200, { ...base, status: "complete", daysEmpty: 182 })).toEqual({
      tone: "empty",
      text: "Google reported no clicks or impressions for 14 Nov 2026 to 11 Dec 2026. Check the property in Site settings.",
    });
    // Rows written are not what decides it: totals with data are a success even with no detail rows.
    expect(syncOutcome(200, { ...base, status: "complete", keywordsInserted: 0, pagesInserted: 0, daysEmpty: 20 }).tone).toBe("success");
  });

  it("a failed job reads as failed with its reason", () => {
    expect(syncJobOutcome(job({ status: "FAILED", lastError: "Search Console quota exhausted: 429 Too Many Requests" }))).toEqual({
      tone: "error",
      text: "Sync failed: Search Console quota exhausted: 429 Too Many Requests",
    });
  });
});

describe("SyncButton layout", () => {
  it("reserves a two-line status slot beside the button, so a message cannot move it", () => {
    const html = renderToStaticMarkup(<SyncButton siteId="s" />);
    expect(html).toMatch(/<p role="status"[^>]*class="[^"]*line-clamp-2[^"]*"/);
    expect(html).not.toContain("space-y");
    // Header use: the message sits before the button, the button stays at the end.
    expect(html).toMatch(/^<div class="[^"]*flex-row-reverse/);
  });

  it("renders a small outline button with the message after it on cards", () => {
    const html = renderToStaticMarkup(<SyncButton siteId="s" variant="secondary" size="sm" messageSide="end" />);
    expect(html).toMatch(/^<div class="[^"]*flex-row items-start/);
    // Three lines are reserved even while empty, so a message never grows the card.
    expect(html).toMatch(/<p role="status"[^>]*class="[^"]*line-clamp-3 h-12/);
    // Secondary: white with a 1px border.
    expect(html).toContain("border-line-strong bg-surface-panel");
    expect(html).toContain("h-8");
    expect(html).not.toContain("bg-button-primary");
    expect(html).not.toContain("w-full");
  });

  it("in a page header renders just the button and reserves the status row under the header", () => {
    const html = renderToStaticMarkup(
      <PageHeader title="Keywords" slot={{ kind: "as-of", date: null }} reserveStatus actions={<SyncButton siteId="s" />} />
    );
    // No message slot beside the button, so nothing in the actions row can grow.
    expect(html).not.toContain('role="status"');
    // The empty row keeps its height: two lines on phones, one from sm up.
    expect(html).toContain('class="mt-3 space-y-1 min-h-8 sm:min-h-4"');
  });

  it("leaves headers without reserveStatus as they were", () => {
    const html = renderToStaticMarkup(<PageHeader title="Settings" slot={{ kind: "as-of", date: null }} actions={<span>x</span>} />);
    expect(html).not.toContain("min-h-8");
    expect(html).not.toContain("mt-3");
  });
});
