import { db } from "@/lib/db";
import { getSitePeriodMetrics, type PeriodMetrics } from "@/lib/seo-metrics";
import { getNoindexWarning } from "@/lib/crawler/noindex-warning";
import type { AlertType, Prisma } from "@prisma/client";

/**
 * A drop needs at least this many clicks in the PREVIOUS period: 4 to 0 is
 * noise, 100 to 0 is the outage the alert exists for.
 */
export const TRAFFIC_DROP_MIN_PREVIOUS_CLICKS = 5;

/** A period with no clicks and no impressions has no data: nothing to compare against. */
export function hasBaseline(previous: Pick<PeriodMetrics, "clicks" | "impressions">): boolean {
  return previous.clicks > 0 || previous.impressions > 0;
}

export type AlertFire = {
  alertId: string;
  type: string;
  message: string;
  siteId: string;
  domain: string;
  /** When the alert fired before this evaluation, null if never. */
  previousFiredAt?: string | null;
};

/**
 * Evaluate enabled alerts for a user, or only those of one of their sites.
 * Lightweight rules for v1.
 */
export async function evaluateAlertsForUser(
  userId: string,
  opts: { siteId?: string } = {}
): Promise<AlertFire[]> {
  const alerts = await db.alert.findMany({
    where: { userId, enabled: true, ...(opts.siteId && { siteId: opts.siteId }) },
    include: { site: { select: { id: true, domain: true } } },
  });

  const fires: AlertFire[] = [];

  // Two rows of one type on one site (ensureDefaultAlerts racing itself) fire once.
  const seen = new Set<string>();

  for (const alert of alerts) {
    const key = `${alert.siteId}:${alert.type}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const config = (alert.config || {}) as {
      thresholdPct?: number;
      thresholdPositions?: number;
    };

    try {
      if (alert.type === "TRAFFIC_DROP") {
        const { deltas, previous } = await getSitePeriodMetrics(alert.siteId, 7);
        const threshold = config.thresholdPct ?? -20;
        if (
          hasBaseline(previous) &&
          previous.clicks >= TRAFFIC_DROP_MIN_PREVIOUS_CLICKS &&
          deltas.clicks <= threshold
        ) {
          fires.push({
            alertId: alert.id,
            type: alert.type,
            siteId: alert.siteId,
            domain: alert.site.domain,
            message: `Traffic drop on ${alert.site.domain}: clicks ${deltas.clicks.toFixed(1)}% vs prior week`,
          });
        }
      }

      if (alert.type === "POSITION_CHANGE") {
        const { deltas, previous, current } = await getSitePeriodMetrics(alert.siteId, 28);
        // avgPosition delta: positive = improved; fire when worsened (negative).
        // Without data in both periods there is no position to compare: an
        // empty period averages to 0, which reads as a fall of the whole position.
        const threshold = config.thresholdPositions ?? -2;
        if (hasBaseline(previous) && hasBaseline(current) && deltas.avgPosition <= threshold) {
          fires.push({
            alertId: alert.id,
            type: alert.type,
            siteId: alert.siteId,
            domain: alert.site.domain,
            message: `Avg position worsened by ${Math.abs(deltas.avgPosition).toFixed(1)} on ${alert.site.domain}`,
          });
        }
      }

      if (alert.type === "CRAWL_ISSUES") {
        const latest = await db.crawl.findFirst({
          where: { siteId: alert.siteId, status: "COMPLETED" },
          orderBy: { finishedAt: "desc" },
        });
        if (latest && (latest.healthScore ?? 100) < 70) {
          fires.push({
            alertId: alert.id,
            type: alert.type,
            siteId: alert.siteId,
            domain: alert.site.domain,
            message: `Crawl health ${latest.healthScore}/100 on ${alert.site.domain} (${latest.issuesFound} issues)`,
          });
        }
      }

      if (alert.type === "NOINDEX_SITEWIDE") {
        const latest = await db.crawl.findFirst({
          where: { siteId: alert.siteId, status: "COMPLETED" },
          orderBy: { finishedAt: "desc" },
          select: { id: true },
        });
        const warning = latest ? await getNoindexWarning(db, latest.id) : null;
        if (warning) {
          fires.push({
            alertId: alert.id,
            type: alert.type,
            siteId: alert.siteId,
            domain: alert.site.domain,
            message: `Most pages are noindex on ${alert.site.domain}: ${warning.message}`,
          });
        }
      }

      if (alert.type === "VITALS_DEGRADED") {
        const recent = await db.vitalsReport.findMany({
          where: { siteId: alert.siteId },
          orderBy: { date: "desc" },
          take: 5,
        });
        const bad = recent.filter(
          (v) => (v.lcp && v.lcp > 2.5) || (v.cls && v.cls > 0.1) || (v.perfScore && v.perfScore < 50)
        );
        if (bad.length >= 2) {
          fires.push({
            alertId: alert.id,
            type: alert.type,
            siteId: alert.siteId,
            domain: alert.site.domain,
            message: `Core Web Vitals degraded on ${alert.site.domain} (${bad.length} recent poor reports)`,
          });
        }
      }
    } catch (err) {
      console.error(`Alert ${alert.id} failed:`, err);
    }
  }

  // Mark fired
  const now = new Date();
  const before = new Map(alerts.map((a) => [a.id, a.lastFired]));
  for (const fire of fires) {
    fire.previousFiredAt = before.get(fire.alertId)?.toISOString() ?? null;
    await db.alert.update({
      where: { id: fire.alertId },
      data: { lastFired: now },
    });
  }

  return fires;
}

/** The alerts every site gets, all on. */
const DEFAULT_ALERTS: { type: AlertType; config: Prisma.InputJsonValue }[] = [
  { type: "TRAFFIC_DROP", config: { thresholdPct: -20 } },
  { type: "POSITION_CHANGE", config: { thresholdPositions: -2 } },
  { type: "CRAWL_ISSUES", config: {} },
  { type: "VITALS_DEGRADED", config: {} },
  { type: "NOINDEX_SITEWIDE", config: {} },
];

/**
 * Adds the default alerts a site does not have yet: all of them for a new
 * site, and a type added in a later release for an existing one. An alert
 * the user turned off stays off. With `newTypesOnly`, a site without any
 * alert gets none.
 *
 * Called when a site is added and before each evaluation, never while a page
 * renders. The read and the insert run in one transaction that holds a lock
 * per site, so two calls at once (a sync and a crawl finishing together) add
 * each type once.
 */
export async function ensureDefaultAlerts(userId: string, siteId: string, opts: { newTypesOnly?: boolean } = {}) {
  await db.$transaction(async (tx) => {
    // Held until the transaction ends; a second caller for the site waits here
    // and then sees the rows the first one added.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`default-alerts:${siteId}`}))`;
    const existing = await tx.alert.findMany({ where: { userId, siteId }, select: { type: true } });
    if (opts.newTypesOnly && existing.length === 0) return;
    const have = new Set(existing.map((a) => a.type));
    const missing = DEFAULT_ALERTS.filter((a) => !have.has(a.type));
    if (missing.length === 0) return;
    await tx.alert.createMany({
      data: missing.map((a) => ({ userId, siteId, type: a.type, channel: "EMAIL" as const, config: a.config })),
    });
  });
}
