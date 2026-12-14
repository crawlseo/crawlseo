import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ensureDefaultAlerts } from "@/lib/alerts/evaluate";
import { dispatchJob } from "@/lib/jobs/dispatch";
import { ALERTS_EVALUATE_JOB } from "@/lib/jobs/handlers";
import { requestSiteJob } from "@/lib/jobs/site-jobs";

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const alerts = await db.alert.findMany({
      where: { userId: session.user.id },
      include: { site: { select: { domain: true } } },
      orderBy: { createdAt: "desc" },
    });

    return Response.json(alerts);
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Failed" }, { status: 500 });
  }
}

const ACTIONS = ["evaluate", "ensure"] as const;
type Action = (typeof ACTIONS)[number];

/** The body every POST needs: a known action and a site id. Null for anything else. */
function parseAlertsRequest(body: unknown): { action: Action; siteId: string } | null {
  if (!body || typeof body !== "object") return null;
  const { action, siteId } = body as { action?: unknown; siteId?: unknown };
  if (typeof action !== "string" || !(ACTIONS as readonly string[]).includes(action)) return null;
  if (typeof siteId !== "string" || siteId.trim() === "") return null;
  return { action: action as Action, siteId };
}

/**
 * Alert actions for one of the user's sites.
 *
 * - `ensure` adds the default alerts the site does not have.
 * - `evaluate` adds them too, then queues the same per-site evaluation job
 *   the scheduler queues after a sync or a crawl, and answers 202 with the
 *   job id. The client polls GET /api/jobs/[jobId]; the job's result has the
 *   alerts that fired, and its follow-ups deliver them to the webhook and email.
 *
 * There is no account-wide evaluation here: every request names one site.
 */
export async function POST(req: Request) {
  try {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const parsed = parseAlertsRequest(await req.json().catch(() => null));
    if (!parsed) {
      return Response.json(
        { error: 'Send {"action": "evaluate" | "ensure", "siteId": "<site id>"}' },
        { status: 400 }
      );
    }
    const { action, siteId } = parsed;

    const site = await db.site.findUnique({ where: { id: siteId }, select: { userId: true } });
    if (!site || site.userId !== userId) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    // A person asked: a site without rules gets all of them (the scheduled job adds only new types).
    await ensureDefaultAlerts(userId, siteId);
    if (action === "ensure") return Response.json({ ok: true });

    const { job, created } = await requestSiteJob(db, { type: ALERTS_EVALUATE_JOB, siteId, source: "manual" });
    dispatchJob(db, job);
    return Response.json(
      { jobId: job.id, status: job.status, ...(!created && { alreadyActive: true }) },
      { status: 202 }
    );
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Failed" }, { status: 500 });
  }
}
