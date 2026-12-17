/**
 * The basics each schema type needs before Google can use it for a rich
 * result. A small, documented list, not a Schema.org validator: a type that
 * is not listed here is never reported, and a listed type is checked only for
 * the properties below. Each rule follows the required properties in Google's
 * structured data documentation for that type.
 *
 * Only JSON-LD entities are checked: microdata types are counted on the crawl
 * page, but their properties are not read.
 *
 * To add a rule, add a line here and a test in structured-data.test.ts.
 */

export type SchemaRule = {
  /** The schema types the rule applies to, as written in @type (no prefix). */
  types: readonly string[];
  /**
   * Every group must be met: a group of one property needs that property, a
   * group of several needs at least one of them.
   */
  required: readonly (readonly string[])[];
};

export const SCHEMA_RULES: readonly SchemaRule[] = [
  // Article and its two common subtypes: a headline.
  { types: ["Article", "NewsArticle", "BlogPosting"], required: [["headline"]] },
  // Product: a name, plus offers, review or aggregateRating (Google accepts any of the three).
  { types: ["Product"], required: [["name"], ["offers", "review", "aggregateRating"]] },
  // Organization: a name and the url of its site.
  { types: ["Organization"], required: [["name"], ["url"]] },
  // FAQPage: the questions, in mainEntity.
  { types: ["FAQPage"], required: [["mainEntity"]] },
];

/**
 * The types that tell search engines and AI answers who runs a site; the home
 * page should have one. Organization or WebSite, or a common subtype of
 * Organization that sites use in its place.
 */
export const SITE_IDENTITY_TYPES: readonly string[] = [
  "Organization",
  "WebSite",
  "Corporation",
  "LocalBusiness",
  "OnlineBusiness",
  "OnlineStore",
  "NGO",
  "NewsMediaOrganization",
  "EducationalOrganization",
];

/** True when a JSON-LD property has a value: not missing, null, an empty string or an empty array. */
function present(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.some(present);
  return true;
}

/**
 * What one entity lacks for its rules, as the property names a user would add
 * ("offers, review or aggregateRating" for a group). Empty when it has them
 * all, or when no rule covers its types.
 */
export function missingBasics(types: readonly string[], entity: Record<string, unknown>): string[] {
  const missing: string[] = [];
  for (const rule of SCHEMA_RULES) {
    if (!rule.types.some((t) => types.includes(t))) continue;
    for (const group of rule.required) {
      if (group.some((prop) => present(entity[prop]))) continue;
      const label = group.length === 1 ? group[0] : `${group.slice(0, -1).join(", ")} or ${group[group.length - 1]}`;
      if (!missing.includes(label)) missing.push(label);
    }
  }
  return missing;
}
