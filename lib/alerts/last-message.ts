import type { PrismaClient } from "@prisma/client";
import { ALERTS_EVALUATE_JOB } from "@/lib/jobs/handlers";

/** Checks with an alert to look through. Each one holds every alert it found. */
const LATEST = 30;

type Check = { firedAt?: unknown; fires?: unknown };

/**
 * What each alert said the last time it came, by alert id, read from the
 * results of the site's checks. An alert is left out when that check is no
 * longer among the latest ones, and when it was written before the messages
 * were sentences ("clicks -34.2% vs prior week"): those have no full stop.
 */
export async function lastAlertMessages(
  db: Pick<PrismaClient, "job">,
  siteId: string,
  alerts: { id: string; lastFired: Date | null }[]
): Promise<Map<string, string>> {
  const said = new Map<string, string>();
  const last = new Map(alerts.flatMap((a) => (a.lastFired ? [[a.id, a.lastFired.getTime()] as const] : [])));
  if (last.size === 0) return said;
  const checks = await db.job.findMany({
    where: { siteId, type: ALERTS_EVALUATE_JOB, status: "SUCCEEDED", result: { path: ["fired"], gt: 0 } },
    orderBy: { createdAt: "desc" },
    take: LATEST,
    select: { result: true },
  });
  for (const { result } of checks) {
    const { firedAt, fires } = (result ?? {}) as Check;
    const at = typeof firedAt === "string" ? Date.parse(firedAt) : NaN;
    if (!Array.isArray(fires)) continue;
    for (const fire of fires as { alertId?: unknown; message?: unknown }[]) {
      if (typeof fire?.alertId !== "string" || typeof fire.message !== "string") continue;
      const lastFired = last.get(fire.alertId);
      // A check ends right after it stamps its alerts, so the one that did is never older than the stamp.
      if (lastFired === undefined || !(at >= lastFired) || said.has(fire.alertId)) continue;
      if (fire.message.endsWith(".")) said.set(fire.alertId, fire.message);
    }
  }
  return said;
}
