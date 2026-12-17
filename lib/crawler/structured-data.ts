import { parseAttrs } from "./html-tags";
import { missingBasics, SITE_IDENTITY_TYPES } from "./schema-rules";

/*
 * Structured data of one page: every <script type="application/ld+json">
 * block, @graph arrays and several blocks per page included, and the schema
 * types of microdata (itemtype). Read only: crawlseo never changes a page.
 */

/** A JSON-LD block that does not parse. `block` counts from 1, in page order. */
export type JsonLdError = { block: number; message: string };

/** An entity whose type has a rule in schema-rules.ts and lacks some of its basics. */
export type IncompleteEntity = { type: string; missing: string[] };

export type StructuredData = {
  /** JSON-LD blocks on the page, empty ones included. */
  blocks: number;
  /** Schema types found, JSON-LD and microdata, each once, in page order. */
  types: string[];
  errors: JsonLdError[];
  incomplete: IncompleteEntity[];
};

/** At most this many characters of a parser message are kept. */
const MAX_ERROR_LENGTH = 200;
/** Entities nested deeper than this in @graph arrays are not read. */
const MAX_DEPTH = 8;

const SCRIPT_RE = /<script\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/script\s*>/gi;

function isJsonLdScript(attrs: string): boolean {
  const type = parseAttrs(attrs).get("type");
  return type !== undefined && type.split(";")[0].trim().toLowerCase() === "application/ld+json";
}

/**
 * The JSON text of a block. Some sites still wrap it in an HTML comment or a
 * CDATA section, which browsers and Google ignore; so does this.
 */
function blockText(raw: string): string {
  return raw
    .trim()
    .replace(/^<!--/, "")
    .replace(/-->$/, "")
    .trim()
    .replace(/^(?:\/\/|\/\*)?\s*<!\[CDATA\[(?:\s*\*\/)?/, "")
    .replace(/(?:\/\/|\/\*)?\s*\]\]>(?:\s*\*\/)?$/, "")
    .trim();
}

/** "Product" from "Product", "schema:Product" or a full schema.org URL. */
function typeName(raw: string): string {
  return raw.trim().replace(/^.*[/#:]/, "");
}

function typesOf(entity: Record<string, unknown>): string[] {
  const raw = entity["@type"];
  const list = Array.isArray(raw) ? raw : [raw];
  return list.filter((t): t is string => typeof t === "string").map(typeName).filter(Boolean);
}

/**
 * The entities of a parsed block: the top-level object or array members and
 * every member of a @graph. Nested values (a Product's offers, an Article's
 * publisher) are properties of their entity, not entities of the page.
 */
function entitiesOf(value: unknown, depth = 0): Record<string, unknown>[] {
  if (depth > MAX_DEPTH) return [];
  if (Array.isArray(value)) return value.flatMap((v) => entitiesOf(v, depth + 1));
  if (value === null || typeof value !== "object") return [];
  const obj = value as Record<string, unknown>;
  const out: Record<string, unknown>[] = [];
  if (obj["@type"] !== undefined) out.push(obj);
  if (obj["@graph"] !== undefined) out.push(...entitiesOf(obj["@graph"], depth + 1));
  return out;
}

/** Schema types of microdata: the last path segment of each itemtype URL. */
function microdataTypes(html: string): string[] {
  const out: string[] = [];
  if (!/\bitemtype\b/i.test(html)) return out;
  for (const tag of html.match(/<[a-z][a-z0-9-]*\b(?:[^>"']|"[^"]*"|'[^']*')*\bitemtype\s*=(?:[^>"']|"[^"]*"|'[^']*')*>/gi) ?? []) {
    const value = parseAttrs(tag).get("itemtype");
    // itemtype may list several URLs, separated by spaces.
    for (const url of value?.split(/\s+/) ?? []) {
      const name = typeName(url);
      if (name) out.push(name);
    }
  }
  return out;
}

/** Reads the JSON-LD blocks and microdata types of a page. */
export function parseStructuredData(html: string): StructuredData {
  const types: string[] = [];
  const errors: JsonLdError[] = [];
  const incomplete: IncompleteEntity[] = [];
  let blocks = 0;

  for (const m of html.matchAll(SCRIPT_RE)) {
    if (!isJsonLdScript(m[1])) continue;
    blocks++;
    const text = blockText(m[2]);
    if (text === "") {
      errors.push({ block: blocks, message: "The block is empty" });
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push({ block: blocks, message: message.slice(0, MAX_ERROR_LENGTH) });
      continue;
    }
    for (const entity of entitiesOf(parsed)) {
      const entityTypes = typesOf(entity);
      types.push(...entityTypes);
      const missing = missingBasics(entityTypes, entity);
      if (missing.length) incomplete.push({ type: entityTypes.join(", "), missing });
    }
  }

  types.push(...microdataTypes(html));
  return { blocks, types: [...new Set(types)], errors, incomplete };
}

/** True when the page names who runs the site: an Organization or a WebSite. */
export function hasSiteIdentity(types: readonly string[]): boolean {
  return types.some((t) => SITE_IDENTITY_TYPES.includes(t));
}
