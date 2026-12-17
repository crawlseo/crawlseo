import { decodeEntities, parseAttrs, tagsNamed } from "./html-tags";

/*
 * Social tags of one page: the Open Graph tags link previews are built from
 * (og:title, og:description, og:image) and twitter:card. Read only: crawlseo
 * never changes a page.
 */

export type SocialTags = {
  ogTitle: string | null;
  ogDescription: string | null;
  ogImage: string | null;
  twitterCard: string | null;
};

/** The Open Graph tags a link preview needs, in the order the issue lists them. */
export const REQUIRED_OG = ["og:title", "og:description", "og:image"] as const;

/** Tag names read, and the field each fills. og:image:url is the same tag as og:image. */
const FIELDS: Record<string, keyof SocialTags> = {
  "og:title": "ogTitle",
  "og:description": "ogDescription",
  "og:image": "ogImage",
  "og:image:url": "ogImage",
  "twitter:card": "twitterCard",
};

/**
 * Reads the social tags of a page. Open Graph names its tags in `property`,
 * but many sites write `name`; both are read. The first tag with a non-empty
 * content wins, as it does for the crawlers that build previews.
 */
export function parseSocialTags(html: string): SocialTags {
  const out: SocialTags = { ogTitle: null, ogDescription: null, ogImage: null, twitterCard: null };
  for (const tag of tagsNamed(html, "meta")) {
    const attrs = parseAttrs(tag);
    const key = (attrs.get("property") ?? attrs.get("name"))?.trim().toLowerCase();
    const field = key ? FIELDS[key] : undefined;
    if (!field || out[field] !== null) continue;
    const content = decodeEntities(attrs.get("content") ?? "").trim();
    if (content) out[field] = content;
  }
  return out;
}

/** The Open Graph tags a page lacks, from REQUIRED_OG. */
export function missingOgTags(tags: SocialTags): string[] {
  const value: Record<(typeof REQUIRED_OG)[number], string | null> = {
    "og:title": tags.ogTitle,
    "og:description": tags.ogDescription,
    "og:image": tags.ogImage,
  };
  return REQUIRED_OG.filter((name) => !value[name]);
}

/**
 * True when og:image is an absolute http(s) URL. Open Graph requires one: a
 * relative path or a protocol-relative `//cdn/...` URL gives no preview image
 * on most platforms.
 */
export function isAbsoluteImageUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/*  og:image check                                                     */
/* ------------------------------------------------------------------ */

/**
 * What one request for an og:image found: the final HTTP status (redirects
 * followed), a fetch that failed, or a URL that was not requested.
 */
export type ImageCheck =
  | { status: number }
  | { error: string }
  | { skipped: "robots.txt" | "time limit" | "check limit" };

/** Requests one image URL. Throws only to stop the crawl (its signal aborted). */
export type ImageProbe = (url: string) => Promise<ImageCheck>;

/** At most this many distinct og:image URLs are requested per crawl. */
export const MAX_OG_IMAGE_CHECKS = 200;
/** Requests in flight at once; each origin still gets its Crawl-delay. */
const CHECK_BATCH = 10;

/** True when the check found a broken image: a non-200 answer or a failed fetch. */
export function isBrokenImage(check: ImageCheck | null | undefined): check is { status: number } | { error: string } {
  if (!check) return false;
  if ("status" in check) return check.status !== 200;
  return "error" in check;
}

/**
 * Checks each distinct URL once, MAX_OG_IMAGE_CHECKS at most; the rest are
 * marked "check limit". Once `pastDeadline()` says the crawl's time is up,
 * the rest are marked "time limit".
 */
export async function checkOgImages(
  urls: Iterable<string>,
  probe: ImageProbe,
  pastDeadline: () => boolean = () => false
): Promise<Map<string, ImageCheck>> {
  const unique = [...new Set(urls)];
  const results = new Map<string, ImageCheck>();
  const toCheck = unique.slice(0, MAX_OG_IMAGE_CHECKS);
  for (const url of unique.slice(MAX_OG_IMAGE_CHECKS)) results.set(url, { skipped: "check limit" });

  for (let i = 0; i < toCheck.length; i += CHECK_BATCH) {
    const batch = toCheck.slice(i, i + CHECK_BATCH);
    if (pastDeadline()) {
      for (const url of toCheck.slice(i)) results.set(url, { skipped: "time limit" });
      break;
    }
    const checks = await Promise.all(batch.map((url) => probe(url)));
    batch.forEach((url, j) => results.set(url, checks[j]));
  }
  return results;
}

/** One line for a check, as the issue and the crawl page say it. */
export function describeImageCheck(check: ImageCheck): string {
  if ("status" in check) return check.status === 200 ? "OK (200)" : `returns HTTP ${check.status}`;
  if ("error" in check) return `could not be fetched: ${check.error}`;
  return check.skipped === "robots.txt"
    ? "not checked: robots.txt does not allow it"
    : check.skipped === "time limit"
      ? "not checked: the crawl reached its time limit"
      : `not checked: over ${MAX_OG_IMAGE_CHECKS} distinct images`;
}
