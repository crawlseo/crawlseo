/*
 * The tags filter of the Crawled pages table. Kept out of the client
 * component so the server page can read ?tags= with the same list: a value
 * exported from a "use client" module reaches a server component as a client
 * reference, not as the array.
 */

export type TagsFilter = "all" | "no_schema" | "missing_og";
export const TAGS_FILTERS: readonly TagsFilter[] = ["all", "no_schema", "missing_og"];

/** The filter a ?tags= value names, or "all". */
export function parseTagsFilter(value: unknown): TagsFilter {
  return TAGS_FILTERS.find((f) => f === value) ?? "all";
}
