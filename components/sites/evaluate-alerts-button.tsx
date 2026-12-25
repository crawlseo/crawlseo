"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { pendingNote, waitForJob, type JobView } from "@/lib/jobs/client";

type EvaluateResult = {
  fires?: { message: string }[];
  webhook?: boolean;
  email?: boolean;
};

export type EvaluateOutcome = { tone: "done" | "error"; text: string };

/** What a finished check of one site says: the alerts it found and where they were sent. */
export function evaluateJobOutcome(job: JobView): EvaluateOutcome {
  if (job.waiting) return { tone: "error", text: pendingNote(job) ?? "The check failed. Try again." };
  if (job.status !== "SUCCEEDED") {
    return { tone: "error", text: job.lastError ? `The check failed: ${job.lastError}` : "The check failed." };
  }
  const result = (job.result ?? {}) as EvaluateResult;
  const fires = result.fires ?? [];
  if (fires.length === 0) return { tone: "done", text: "Checked. Nothing to report for this site." };
  const channels = [result.webhook && "your webhook", result.email && "email"].filter(Boolean);
  // The job's follow-ups send them; an alert already sent within the last day is not sent again (firesToDeliver).
  const sent = channels.length ? ` Going to ${channels.join(" and ")}, except any already sent in the last day.` : "";
  const count = fires.length === 1 ? "1 alert" : `${fires.length} alerts`;
  // Every message is a sentence of its own (lib/alerts/rules.ts).
  return { tone: "done", text: `${count}. ${fires.map((f) => f.message).join(" ")}${sent}` };
}

/** Asks for an evaluation of one site: the job id, or what to tell the user when it could not start. */
export async function requestEvaluation(siteId: string): Promise<{ jobId: string } | { error: string }> {
  const res = await fetch("/api/alerts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "evaluate", siteId }),
  });
  const data = (await res.json().catch(() => ({}))) as { jobId?: string; error?: string };
  if (!res.ok || !data.jobId) return { error: data.error || `The check could not start (HTTP ${res.status}).` };
  return { jobId: data.jobId };
}

/** Checks the alerts of this site now, with the job the scheduler runs after a sync or a crawl. */
export function EvaluateAlertsButton({ siteId }: { siteId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [outcome, setOutcome] = useState<EvaluateOutcome | null>(null);

  async function run() {
    setLoading(true);
    setOutcome(null);
    try {
      const started = await requestEvaluation(siteId);
      if ("error" in started) {
        setOutcome({ tone: "error", text: started.error });
        return;
      }
      const job = await waitForJob(started.jobId, {
        onUpdate: (j) => {
          const note = pendingNote(j);
          if (note) setOutcome({ tone: "done", text: note });
        },
      });
      setOutcome(evaluateJobOutcome(job));
      // The list under the button says when each alert last came.
      router.refresh();
    } catch (e) {
      setOutcome({ tone: "error", text: e instanceof Error ? e.message : "The check failed." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex max-w-copy flex-col items-start gap-1">
      <Button size="sm" variant="secondary" disabled={loading} onClick={run}>
        {loading ? "Checking…" : "Check now"}
      </Button>
      {/* Both regions are always in the page, so screen readers announce what is put in them. */}
      <p role="status" className="text-small text-text">
        {outcome?.tone === "done" ? outcome.text : null}
      </p>
      <p role="alert" className="text-small text-danger">
        {outcome?.tone === "error" ? outcome.text : null}
      </p>
    </div>
  );
}
