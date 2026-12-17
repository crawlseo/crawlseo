import { describe, expect, it } from "vitest";
import { hasSiteIdentity, parseStructuredData } from "./structured-data";
import { missingBasics, SCHEMA_RULES } from "./schema-rules";

const ld = (json: string, attrs = 'type="application/ld+json"') => `<script ${attrs}>${json}</script>`;
const page = (...blocks: string[]) => `<html><head>${blocks.join("\n")}</head><body><p>Hi</p></body></html>`;

describe("parseStructuredData: JSON-LD blocks", () => {
  it("reads the types of a valid block", () => {
    const sd = parseStructuredData(page(ld('{"@context":"https://schema.org","@type":"Organization","name":"Quilltab","url":"https://quilltab.app"}')));
    expect(sd).toEqual({ blocks: 1, types: ["Organization"], errors: [], incomplete: [] });
  });

  it("reports a block that does not parse, with its position, and keeps reading the others", () => {
    const sd = parseStructuredData(
      page(ld('{"@type":"WebSite","name":"Quilltab","url":"https://quilltab.app"}'), ld('{"@type":"Article", "headline": "x",}'))
    );
    expect(sd.blocks).toBe(2);
    expect(sd.types).toEqual(["WebSite"]);
    expect(sd.errors).toHaveLength(1);
    expect(sd.errors[0].block).toBe(2);
    expect(sd.errors[0].message).toMatch(/JSON/);
  });

  it("reports an empty block", () => {
    expect(parseStructuredData(page(ld("   "))).errors).toEqual([{ block: 1, message: "The block is empty" }]);
  });

  it("reads every member of a @graph, and a top-level array", () => {
    const graph = ld(
      JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "Organization", "@id": "#org", name: "Quilltab", url: "https://quilltab.app" },
          { "@type": "WebSite", "@id": "#site", publisher: { "@id": "#org" } },
          { "@type": ["WebPage", "AboutPage"] },
          { "@id": "#only-a-reference" },
        ],
      })
    );
    const array = ld(JSON.stringify([{ "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1 }] }]));
    const sd = parseStructuredData(page(graph, array));
    expect(sd.types).toEqual(["Organization", "WebSite", "WebPage", "AboutPage", "BreadcrumbList"]);
    expect(sd.errors).toEqual([]);
  });

  it("counts types once across several blocks, and not the nested values of an entity", () => {
    const sd = parseStructuredData(
      page(
        ld('{"@type":"Product","name":"Pro plan","offers":{"@type":"Offer","price":"12"}}'),
        ld('{"@type":"Product","name":"Team plan","review":{"@type":"Review"}}')
      )
    );
    expect(sd.types).toEqual(["Product"]);
    expect(sd.incomplete).toEqual([]);
  });

  it("strips schema.org prefixes from types", () => {
    const sd = parseStructuredData(page(ld('{"@type":["schema:FAQPage","http://schema.org/LocalBusiness"],"mainEntity":[1]}')));
    expect(sd.types).toEqual(["FAQPage", "LocalBusiness"]);
  });

  it("reads a block wrapped in an HTML comment or a CDATA section, and a type attribute with a charset or other case", () => {
    const sd = parseStructuredData(
      page(
        ld('<!-- {"@type":"WebSite"} -->'),
        ld('//<![CDATA[\n{"@type":"Organization","name":"Q","url":"https://q.example"}\n//]]>', 'type="Application/LD+JSON; charset=utf-8"')
      )
    );
    expect(sd.errors).toEqual([]);
    expect(sd.types).toEqual(["WebSite", "Organization"]);
  });

  it("ignores other scripts, unquoted attributes included", () => {
    const html = page('<script type=module>{"@type":"Nope"}</script>', '<script>var x = {"@type": "Nope"}</script>', ld('{"@type":"WebSite"}', "type=application/ld+json"));
    const sd = parseStructuredData(html);
    expect(sd.blocks).toBe(1);
    expect(sd.types).toEqual(["WebSite"]);
  });

  it("adds microdata types from itemtype", () => {
    const html = page('<div itemscope itemtype="https://schema.org/Product"><span itemprop="name">Pro</span></div><nav itemscope itemtype="http://schema.org/BreadcrumbList"></nav>');
    expect(parseStructuredData(html)).toEqual({ blocks: 0, types: ["Product", "BreadcrumbList"], errors: [], incomplete: [] });
  });

  it("finds nothing on a page without structured data", () => {
    expect(parseStructuredData(page())).toEqual({ blocks: 0, types: [], errors: [], incomplete: [] });
  });
});

describe("schema rules (schema-rules.ts)", () => {
  const incomplete = (json: object) => parseStructuredData(page(ld(JSON.stringify(json)))).incomplete;

  it("is a short list, one rule per type the issue documents", () => {
    expect(SCHEMA_RULES.flatMap((r) => r.types)).toEqual(["Article", "NewsArticle", "BlogPosting", "Product", "Organization", "FAQPage"]);
  });

  it("Article needs a headline, and so do its subtypes", () => {
    expect(incomplete({ "@type": "Article", author: "Mike" })).toEqual([{ type: "Article", missing: ["headline"] }]);
    expect(incomplete({ "@type": "BlogPosting", headline: "  " })).toEqual([{ type: "BlogPosting", missing: ["headline"] }]);
    expect(incomplete({ "@type": "NewsArticle", headline: "Launch" })).toEqual([]);
  });

  it("Product needs a name plus offers, review or aggregateRating", () => {
    expect(incomplete({ "@type": "Product" })).toEqual([{ type: "Product", missing: ["name", "offers, review or aggregateRating"] }]);
    expect(incomplete({ "@type": "Product", name: "Pro" })).toEqual([{ type: "Product", missing: ["offers, review or aggregateRating"] }]);
    expect(incomplete({ "@type": "Product", name: "Pro", offers: [] })).toEqual([{ type: "Product", missing: ["offers, review or aggregateRating"] }]);
    expect(incomplete({ "@type": "Product", name: "Pro", offers: { price: 1 } })).toEqual([]);
    expect(incomplete({ "@type": "Product", name: "Pro", review: [{ "@type": "Review" }] })).toEqual([]);
    expect(incomplete({ "@type": "Product", name: "Pro", aggregateRating: { ratingValue: 4 } })).toEqual([]);
  });

  it("Organization needs a name and a url", () => {
    expect(incomplete({ "@type": "Organization", name: "Quilltab" })).toEqual([{ type: "Organization", missing: ["url"] }]);
    expect(incomplete({ "@type": "Organization", url: "https://quilltab.app" })).toEqual([{ type: "Organization", missing: ["name"] }]);
    expect(incomplete({ "@type": "Organization", name: "Quilltab", url: "https://quilltab.app" })).toEqual([]);
  });

  it("FAQPage needs mainEntity", () => {
    expect(incomplete({ "@type": "FAQPage", name: "FAQ" })).toEqual([{ type: "FAQPage", missing: ["mainEntity"] }]);
    expect(incomplete({ "@type": "FAQPage", mainEntity: [{ "@type": "Question" }] })).toEqual([]);
  });

  it("checks @graph members too, and leaves types without a rule alone", () => {
    const sd = parseStructuredData(page(ld(JSON.stringify({ "@graph": [{ "@type": "WebSite" }, { "@type": "Article" }, { "@type": "Recipe" }] }))));
    expect(sd.incomplete).toEqual([{ type: "Article", missing: ["headline"] }]);
  });

  it("an entity of two listed types needs the basics of both", () => {
    expect(missingBasics(["Organization", "FAQPage"], { name: "Q" })).toEqual(["url", "mainEntity"]);
  });
});

describe("hasSiteIdentity", () => {
  it("accepts Organization, WebSite and common Organization subtypes", () => {
    expect(hasSiteIdentity(["WebSite"])).toBe(true);
    expect(hasSiteIdentity(["BreadcrumbList", "Organization"])).toBe(true);
    expect(hasSiteIdentity(["LocalBusiness"])).toBe(true);
    expect(hasSiteIdentity(["WebPage", "BreadcrumbList"])).toBe(false);
    expect(hasSiteIdentity([])).toBe(false);
  });
});
