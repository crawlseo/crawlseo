import { describe, expect, it } from "vitest";
import { parseHtml } from "./engine";
import { allTags, elementsNamed, tagsNamed, withoutElements, withoutTags } from "./html-tags";

/*
 * The finders read a page once. They have to give what the plain regular
 * expressions give, which are easy to check by eye and take minutes on a
 * broken page.
 */
const slow = {
  tagsNamed: (html: string, tag: string) => html.match(new RegExp(`<${tag}\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, "gi")) ?? [],
  elements: (html: string, tag: string) =>
    [...html.matchAll(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}\\s*>`, "gi"))].map((m) => ({ attrs: m[1], inner: m[2] })),
  quotedElements: (html: string, tag: string) =>
    [...html.matchAll(new RegExp(`<${tag}\\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\\s\\S]*?)</${tag}\\s*>`, "gi"))].map((m) => ({ attrs: m[1], inner: m[2] })),
  withoutElements: (html: string, tag: string) => html.replace(new RegExp(`<${tag}[\\s\\S]*?</${tag}>`, "gi"), " "),
  withoutTags: (html: string) => html.replace(/<[^>]+>/g, " "),
};

const PIECES = ["<a", "<a ", "<a>", "</a>", "</a >", "<ab>", "<A HREF=x>", "<b>", "</b>", ">", "<", "<>", '"', "'", ' href="', " x='", "text", " ", "=", "/", "\n", "</A>", '<a title="a > b">'];

/** The same pages on every run. */
function random(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) >>> 8) % 1_000_003;
}

describe("finding tags in one pass", () => {
  it("gives what the regular expressions give, on 20,000 broken pages", () => {
    const next = random(7);
    for (let i = 0; i < 20_000; i++) {
      const html = Array.from({ length: 1 + (next() % 14) }, () => PIECES[next() % PIECES.length]).join("");
      const seen = {
        tagsNamed: tagsNamed(html, "a"),
        elements: elementsNamed(html, "a"),
        quotedElements: elementsNamed(html, "a", { quoted: true }),
        withoutElements: withoutElements(html, "a"),
        withoutTags: withoutTags(html),
      };
      const expected = Object.fromEntries(Object.entries(slow).map(([name, fn]) => [name, fn(html, "a")]));
      if (JSON.stringify(seen) !== JSON.stringify(expected)) expect({ html, ...seen }).toEqual({ html, ...expected });
    }
  });

  it("allTags lists every opening tag", () => {
    expect(allTags('<!doctype html><p class="a > b">x</p><my-tag itemtype=y><br/>')).toEqual(['<p class="a > b">', "<my-tag itemtype=y>", "<br/>"]);
  });
});

describe("a broken page does not hold up the process", () => {
  // Each of these took from 80 seconds to 13 minutes per megabyte.
  it.each(["<a ", '<a href="', "<a>x", "<h1>", "<title>", "<", "<meta '", "<script>", "<style>", "<!--", "<div itemtype='", "<script type='"])(
    "a megabyte of %s",
    (piece) => {
      const html = piece.repeat(Math.ceil(1_000_000 / piece.length));
      const started = Date.now();
      parseHtml("https://quilltab.app/", html, 200, 1, html.length, null, "https://quilltab.app/");
      expect(Date.now() - started).toBeLessThan(5_000);
    },
    30_000
  );
});

describe("a page's snapshot", () => {
  it("does not keep the page in memory", () => {
    const heap = () => process.memoryUsage().heapUsed;
    const kept: unknown[] = [];
    const before = heap();
    for (let i = 0; i < 150; i++) {
      const html = `<title>Quilltab invoices, page ${i} of many</title><h1>Invoices for freelancers, page ${i}</h1>${"<p>lorem ipsum</p>".repeat(100_000)}<!-- ${i} -->`;
      kept.push(parseHtml("https://quilltab.app/", Buffer.from(html).toString("latin1"), 200, 1, 1, null, "https://quilltab.app/"));
    }
    // 150 pages of 1.7 MB: about 255 MB when each title holds its page.
    expect(kept).toHaveLength(150);
    expect((heap() - before) / 1e6).toBeLessThan(150);
  }, 60_000);
});
