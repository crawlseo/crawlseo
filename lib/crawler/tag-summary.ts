import type { Prisma, PrismaClient } from "@prisma/client";
import type { IncompleteEntity, JsonLdError } from "./structured-data";
import { hasSiteIdentity } from "./structured-data";
import {
  describeImageCheck,
  isAbsoluteImageUrl,
  isBrokenImage,
  missingOgTags,
  type ImageCheck,
  type SocialTags,
} from "./social-tags";

/*
 * Structured data and social tags of a crawl, as the crawl page, /api/v1 and
 * the MCP read them. Only pages that count are summarised: fetched (2xx) and
 * indexable, as for every other finding. noindex and broken pages are listed
 * but not counted.
 */

/** The AuditPage columns this module reads. */
export const tagColumns = {
  url: true,
  statusCode: true,
  indexable: true,
  schemaTypes: true,
  structuredData: true,
  socialTags: true,
} as const satisfies Prisma.AuditPageSelect;

export type TagRow = {
  url: string;
  statusCode: number;
  indexable: boolean;
  schemaTypes: string[];
  structuredData: Prisma.JsonValue;
  socialTags: Prisma.JsonValue;
};

type StoredStructuredData = { blocks: number; errors: JsonLdError[]; incomplete: IncompleteEntity[] };
type StoredSocialTags = SocialTags & { ogImageCheck: ImageCheck | null };

/** What one page carries, flattened for a table row or an API answer. */
export type PageTags = {
  url: string;
  /** False on crawls from before the tags were read: nothing below is known. */
  checked: boolean;
  /** Counted in the summary: fetched (2xx) and indexable. */
  counted: boolean;
  schemaTypes: string[];
  jsonLdBlocks: number;
  jsonLdErrors: JsonLdError[];
  incompleteSchema: IncompleteEntity[];
  ogTitle: string | null;
  ogDescription: string | null;
  ogImage: string | null;
  /** og:image: "ok", "broken" (not absolute, non-200 or not fetched), "not_checked", or "missing". */
  ogImageState: "ok" | "broken" | "not_checked" | "missing";
  /** One line on the og:image check, null when there is no og:image. */
  ogImageNote: string | null;
  missingOg: string[];
  twitterCard: string | null;
};

function isCounted(row: Pick<TagRow, "statusCode" | "indexable">): boolean {
  return row.indexable && row.statusCode >= 200 && row.statusCode < 300;
}

export function pageTags(row: TagRow): PageTags {
  const sd = row.structuredData as StoredStructuredData | null;
  const st = row.socialTags as StoredSocialTags | null;
  const checked = sd !== null && st !== null;
  const ogImage = st?.ogImage ?? null;
  const check = st?.ogImageCheck ?? null;

  let ogImageState: PageTags["ogImageState"] = "missing";
  let ogImageNote: string | null = null;
  if (ogImage) {
    if (!isAbsoluteImageUrl(ogImage)) {
      ogImageState = "broken";
      ogImageNote = "not an absolute URL";
    } else if (isBrokenImage(check)) {
      ogImageState = "broken";
      ogImageNote = describeImageCheck(check);
    } else if (check && "status" in check) {
      ogImageState = "ok";
      ogImageNote = describeImageCheck(check);
    } else {
      ogImageState = "not_checked";
      ogImageNote = check ? describeImageCheck(check) : "not checked";
    }
  }

  return {
    url: row.url,
    checked,
    counted: isCounted(row),
    schemaTypes: row.schemaTypes,
    jsonLdBlocks: sd?.blocks ?? 0,
    jsonLdErrors: sd?.errors ?? [],
    incompleteSchema: sd?.incomplete ?? [],
    ogTitle: st?.ogTitle ?? null,
    ogDescription: st?.ogDescription ?? null,
    ogImage,
    ogImageState,
    ogImageNote,
    missingOg: st ? missingOgTags(st) : [],
    twitterCard: st?.twitterCard ?? null,
  };
}

export type TagSummary = {
  /** False when no page of the crawl was read for tags (a crawl from before this check). */
  checked: boolean;
  /** Pages counted: fetched (2xx) and indexable. */
  pages: number;
  structuredData: {
    withSchema: number;
    withoutSchema: number;
    invalidJsonLd: number;
    incompleteSchema: number;
    /** Pages per schema type, most pages first. */
    byType: { type: string; pages: number }[];
    /** Whether the home page has Organization or WebSite schema; null when the home page was not counted. */
    homeHasIdentity: boolean | null;
  };
  social: {
    /** Pages missing og:title, og:description or og:image. */
    missingOg: number;
    missingOgTitle: number;
    missingOgDescription: number;
    missingOgImage: number;
    /** og:image not absolute, non-200 or not fetched. */
    brokenOgImage: number;
    /** og:image the crawl did not request (robots.txt, time or check limit). */
    ogImageNotChecked: number;
    missingTwitterCard: number;
  };
};

function isHome(url: string): boolean {
  try {
    return new URL(url).pathname === "/";
  } catch {
    return false;
  }
}

/** The summary of a crawl's pages, counted over the pages that count. */
export function summarizeTags(rows: TagRow[]): TagSummary {
  const tags = rows.map(pageTags).filter((t) => t.checked && t.counted);
  const byType = new Map<string, number>();
  let homeHasIdentity: boolean | null = null;
  for (const t of tags) {
    for (const type of t.schemaTypes) byType.set(type, (byType.get(type) ?? 0) + 1);
    if (isHome(t.url)) homeHasIdentity = (homeHasIdentity ?? false) || hasSiteIdentity(t.schemaTypes);
  }
  const count = (fn: (t: PageTags) => boolean) => tags.filter(fn).length;
  const withSchema = count((t) => t.schemaTypes.length > 0);
  return {
    checked: rows.some((r) => r.structuredData !== null && r.socialTags !== null),
    pages: tags.length,
    structuredData: {
      withSchema,
      withoutSchema: tags.length - withSchema,
      invalidJsonLd: count((t) => t.jsonLdErrors.length > 0),
      incompleteSchema: count((t) => t.incompleteSchema.length > 0),
      byType: [...byType]
        .map(([type, pages]) => ({ type, pages }))
        .sort((a, b) => b.pages - a.pages || a.type.localeCompare(b.type)),
      homeHasIdentity,
    },
    social: {
      missingOg: count((t) => t.missingOg.length > 0),
      missingOgTitle: count((t) => t.missingOg.includes("og:title")),
      missingOgDescription: count((t) => t.missingOg.includes("og:description")),
      missingOgImage: count((t) => t.missingOg.includes("og:image")),
      brokenOgImage: count((t) => t.ogImageState === "broken"),
      ogImageNotChecked: count((t) => t.ogImageState === "not_checked"),
      missingTwitterCard: count((t) => !t.twitterCard),
    },
  };
}

/** Filters of the pages list in /api/v1 and the MCP, each over the counted pages. */
export const TAG_FILTERS = [
  "no_schema",
  "invalid_schema",
  "missing_og",
  "missing_og_image",
  "broken_og_image",
  "missing_twitter_card",
] as const;
export type TagFilter = (typeof TAG_FILTERS)[number];

export function matchesTagFilter(t: PageTags, filter: TagFilter | undefined): boolean {
  if (!filter) return true;
  if (!t.checked || !t.counted) return false;
  switch (filter) {
    case "no_schema":
      return t.schemaTypes.length === 0;
    case "invalid_schema":
      return t.jsonLdErrors.length > 0 || t.incompleteSchema.length > 0;
    case "missing_og":
      return t.missingOg.length > 0;
    case "missing_og_image":
      return t.missingOg.includes("og:image");
    case "broken_og_image":
      return t.ogImageState === "broken";
    case "missing_twitter_card":
      return !t.twitterCard;
  }
}

type Db = Pick<PrismaClient, "auditPage">;

/** Every page of a crawl with its tags (a crawl stores at most a few thousand), in URL order. */
export async function getCrawlTags(db: Db, crawlId: string): Promise<{ summary: TagSummary; pages: PageTags[] }> {
  const rows = await db.auditPage.findMany({ where: { crawlId }, orderBy: { url: "asc" }, select: tagColumns });
  return { summary: summarizeTags(rows), pages: rows.map(pageTags) };
}
