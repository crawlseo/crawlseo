/*
 * Attribute parsing shared by the page parser (engine.ts) and the structured
 * data and social tag parsers (structured-data.ts, social-tags.ts).
 */

/*
 * HTML5 allows three attribute value syntaxes: "double quoted", 'single
 * quoted', and unquoted. Minifiers drop the quotes whenever the value has no
 * spaces, so a real page can serve `<meta content="Some text" name=description>`:
 * `content` keeps its quotes because the value has spaces, `name` loses them.
 * A pattern that only knows the quoted form reports that tag as missing.
 *
 * One attribute: a name, optionally followed by a value in any of the three
 * syntaxes HTML5 allows: "double quoted", 'single quoted', or unquoted. An
 * unquoted value ends only at whitespace or `>`, so query strings survive
 * (`href=/search?q=shoes&page=2`).
 */
const ATTR_RE = /([^\s"'>/=]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g;

/** Strips the surrounding quotes from a raw attribute value, if any. */
function unquote(raw: string): string {
  const q = raw[0];
  return (q === '"' || q === "'") && raw.length > 1 && raw.endsWith(q)
    ? raw.slice(1, -1)
    : raw;
}

/**
 * Attributes of one tag, lower-cased names, first occurrence winning (browsers
 * ignore later duplicates).
 *
 * Parsed positionally in a single pass rather than searched for by name: a
 * name search matches text inside ANOTHER attribute's value, so
 * `<a onclick="go('href=/tracker')" href="/real">` would yield `/tracker`.
 * Accepts a whole tag or a bare attribute list.
 */
export function parseAttrs(tag: string): Map<string, string> {
  const body = tag.replace(/^<[^\s/>]*/, "").replace(/\/?>$/, "");
  const out = new Map<string, string>();
  for (const m of body.matchAll(ATTR_RE)) {
    const name = m[1].toLowerCase();
    if (!out.has(name)) out.set(name, m[2] === undefined ? "" : unquote(m[2]));
  }
  return out;
}

/*
 * Finding tags in a page nobody has checked. A regular expression such as
 * /<a\b[^>]*>([\s\S]*?)<\/a>/g starts again at every `<a` and reads to the end
 * of the page when the closing part is missing, so a broken 1 MB page took
 * minutes and nothing else ran in that process meanwhile. The functions below
 * give the same matches and read a page once: what was not found after one
 * position is not looked for again from a later one.
 */

/** The next match of `re` (global) at or after `from`. Asked with growing positions, it reads the page once. */
function finder(html: string, re: RegExp): (from: number) => { index: number; end: number } | null {
  let found: { index: number; end: number } | null | undefined;
  let asked = 0;
  return (from) => {
    if (found !== undefined && from >= asked && (found === null || found.index >= from)) return found;
    re.lastIndex = asked = from;
    const m = re.exec(html);
    return (found = m ? { index: m.index, end: m.index + m[0].length } : null);
  };
}

/**
 * Where a tag's `>` is, from a position inside the tag, or -1. A quoted value
 * may contain `>`, which is legal (`<meta content="Before > After" …>`); the
 * first `>` outside quotes ends the tag. A tag ending past `limit` counts as
 * one without an end.
 */
function tagEndFinder(html: string, limit = html.length): (from: number) => number {
  const first = finder(html, /[>"']/g);
  /** Positions of quotes that lead to no end of tag before the limit. */
  const dead = new Set<number>();
  return (from) => {
    const walked: number[] = [];
    let at = first(from)?.index ?? -1;
    while (at !== -1 && html[at] !== ">" && !dead.has(at)) {
      walked.push(at);
      const close = html.indexOf(html[at], at + 1);
      if (close === -1) at = -1;
      else {
        const next = /[>"']/g;
        next.lastIndex = close + 1;
        at = next.exec(html)?.index ?? -1;
      }
    }
    if (at !== -1 && at < limit && html[at] === ">") return at;
    for (const p of walked) dead.add(p);
    return -1;
  };
}

/** Every tag whose beginning `open` (global) matches, up to its `>`. */
function tagsOpening(html: string, open: RegExp): string[] {
  const start = finder(html, open);
  const endOf = tagEndFinder(html);
  const out: string[] = [];
  for (let s = start(0); s; ) {
    const end = endOf(s.end);
    if (end !== -1) out.push(html.slice(s.index, end + 1));
    s = start(end === -1 ? s.index + 1 : end + 1);
  }
  return out;
}

/** Every `<tag …>` in the document. */
export function tagsNamed(html: string, tag: string): string[] {
  return tagsOpening(html, new RegExp(`<${tag}\\b`, "gi"));
}

/** Every opening tag of the document, whatever its name. */
export function allTags(html: string): string[] {
  return tagsOpening(html, /<[a-z][a-z0-9-]*/gi);
}

/**
 * Every `<tag …>…</tag>`: the attribute text and what is between the tags.
 * An element without a closing tag is left out. With `quoted`, a `>` inside a
 * quoted attribute value does not end the opening tag.
 */
export function elementsNamed(html: string, tag: string, opts: { quoted?: boolean } = {}): { attrs: string; inner: string }[] {
  const start = finder(html, new RegExp(`<${tag}\\b`, "gi"));
  const close = finder(html, new RegExp(`</${tag}\\s*>`, "gi"));
  const plainEnd = finder(html, />/g);
  const closes = [...html.matchAll(new RegExp(`</${tag}\\s*>`, "gi"))];
  const lastClose = closes.at(-1)?.index ?? 0;
  const quotedEnd = tagEndFinder(html, lastClose);
  const out: { attrs: string; inner: string }[] = [];
  for (let s = start(0); s; ) {
    const end = opts.quoted ? quotedEnd(s.end) : (plainEnd(s.end)?.index ?? -1);
    if (end === -1) {
      if (!opts.quoted) break;
      s = start(s.index + 1);
      continue;
    }
    const c = close(end + 1);
    if (!c) break;
    out.push({ attrs: html.slice(s.end, end), inner: html.slice(end + 1, c.index) });
    s = start(c.end);
  }
  return out;
}

/** The document without its `<tag …>…</tag>` blocks, a space in the place of each. */
export function withoutElements(html: string, tag: string): string {
  const start = finder(html, new RegExp(`<${tag}`, "gi"));
  const close = finder(html, new RegExp(`</${tag}>`, "gi"));
  let out = "";
  let at = 0;
  for (let s = start(0); s; s = start(at)) {
    const c = close(s.end);
    if (!c) break;
    out += html.slice(at, s.index) + " ";
    at = c.end;
  }
  return out + html.slice(at);
}

/** The text with every tag replaced by a space. */
export function withoutTags(html: string): string {
  // Past the last ">" no tag ends, so nothing there is looked at.
  const last = html.lastIndexOf(">") + 1;
  return html.slice(0, last).replace(/<[^>]+>/g, " ") + html.slice(last);
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}
