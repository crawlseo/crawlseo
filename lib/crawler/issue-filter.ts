import { Prisma, type IssueSeverity, type IssueType, type PrismaClient } from "@prisma/client";

/**
 * Rows the crawler writes for its own bookkeeping, marked by details.kind:
 * one crawl summary per crawl and one content score per thin page. They are
 * not issues a user should see or count.
 */
export const INTERNAL_ISSUE_KINDS = ["crawl_summary", "content_score"] as const;

/**
 * Filter for the issues a user sees: every CrawlIssue except the internal kinds.
 *
 * Most issues have no details.kind at all. In SQL a comparison with a missing
 * JSON key is NULL, and NOT NULL is still NULL, so `NOT (kind = 'crawl_summary')`
 * on its own drops every one of them (#55). The first branch keeps them
 * explicitly: Prisma's AnyNull on a JSON path compiles to
 * `details #> '{kind}' IS NULL OR = 'null'`, which matches a NULL details, a
 * details without the key and `kind: null`. The second branch only sees rows
 * with a real kind, where the negated comparisons are never NULL.
 */
export function visibleIssueFilter(): Prisma.CrawlIssueWhereInput {
  return {
    OR: [
      { details: { path: ["kind"], equals: Prisma.AnyNull } },
      {
        AND: INTERNAL_ISSUE_KINDS.map((kind) => ({
          NOT: { details: { path: ["kind"], equals: kind } },
        })),
      },
    ],
  };
}

/** The visible issues of one crawl. */
export function visibleIssuesWhere(crawlId: string): Prisma.CrawlIssueWhereInput {
  return { crawlId, ...visibleIssueFilter() };
}

type Db = Pick<PrismaClient, "crawlIssue">;

/** How many issues of a crawl a user sees. */
export function countVisibleIssues(db: Db, crawlId: string): Promise<number> {
  return db.crawlIssue.count({ where: visibleIssuesWhere(crawlId) });
}

export type SeverityCounts = Record<IssueSeverity, number>;

/**
 * The issues of a crawl for the Crawl / Audit page: up to `take` rows, plus
 * the total and the per-severity counts over all of them, so the counts never
 * depend on how many rows the page lists. `type` narrows the rows (the issue
 * filter); the counts always cover every issue.
 */
export async function getVisibleIssues(db: Db, crawlId: string, take = 200, type?: IssueType) {
  const where = visibleIssuesWhere(crawlId);
  const [issues, groups] = await Promise.all([
    db.crawlIssue.findMany({
      where: type ? { ...where, type } : where,
      orderBy: [{ severity: "asc" }, { type: "asc" }, { url: "asc" }],
      take,
    }),
    db.crawlIssue.groupBy({ by: ["severity"], where, _count: { _all: true } }),
  ]);
  const bySeverity: SeverityCounts = { CRITICAL: 0, WARNING: 0, INFO: 0 };
  for (const g of groups) bySeverity[g.severity] = g._count._all;
  const total = bySeverity.CRITICAL + bySeverity.WARNING + bySeverity.INFO;
  return { issues, total, bySeverity };
}

/** How many visible issues of each type a crawl has, most first: the options of the issue filter. */
export async function countVisibleIssuesByType(db: Db, crawlId: string): Promise<{ type: IssueType; count: number }[]> {
  const groups = await db.crawlIssue.groupBy({ by: ["type"], where: visibleIssuesWhere(crawlId), _count: { _all: true } });
  return groups
    .map((g) => ({ type: g.type, count: g._count._all }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
}

/** Issues for the read API (/api/v1) and its MCP tool: visible issues only, optionally one severity or one type. */
export function listVisibleIssues(
  db: Db,
  { crawlId, severity, type, limit }: { crawlId: string; severity?: IssueSeverity; type?: IssueType; limit: number }
) {
  return db.crawlIssue.findMany({
    where: { ...visibleIssuesWhere(crawlId), ...(severity ? { severity } : {}), ...(type ? { type } : {}) },
    take: limit,
    orderBy: [{ severity: "asc" }, { type: "asc" }],
    select: { severity: true, type: true, url: true, message: true },
  });
}
