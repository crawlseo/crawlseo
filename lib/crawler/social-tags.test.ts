import { describe, expect, it, vi } from "vitest";
import {
  checkOgImages,
  describeImageCheck,
  isAbsoluteImageUrl,
  isBrokenImage,
  MAX_OG_IMAGE_CHECKS,
  missingOgTags,
  parseSocialTags,
  type ImageCheck,
} from "./social-tags";

const head = (tags: string) => `<html><head>${tags}</head><body></body></html>`;

describe("parseSocialTags", () => {
  it("reads og:title, og:description, og:image and twitter:card", () => {
    const tags = parseSocialTags(
      head(
        '<meta property="og:title" content="Quilltab">' +
          '<meta property="og:description" content="Invoicing for freelancers">' +
          '<meta property="og:image" content="https://quilltab.app/og.png">' +
          '<meta name="twitter:card" content="summary_large_image">'
      )
    );
    expect(tags).toEqual({
      ogTitle: "Quilltab",
      ogDescription: "Invoicing for freelancers",
      ogImage: "https://quilltab.app/og.png",
      twitterCard: "summary_large_image",
    });
    expect(missingOgTags(tags)).toEqual([]);
  });

  it("reads og tags written with name, twitter:card written with property, unquoted values and any case", () => {
    const tags = parseSocialTags(
      head('<META NAME="OG:Title" CONTENT="Quilltab"><meta content=summary property=twitter:card><meta name=og:image content=https://quilltab.app/a.png>')
    );
    expect(tags).toMatchObject({ ogTitle: "Quilltab", ogImage: "https://quilltab.app/a.png", twitterCard: "summary" });
  });

  it("decodes entities, takes the first non-empty tag, and reads og:image:url as og:image", () => {
    const tags = parseSocialTags(
      head(
        '<meta property="og:title" content="  "><meta property="og:title" content="Fees &amp; payments">' +
          '<meta property="og:title" content="Later">' +
          '<meta property="og:image:url" content="https://quilltab.app/b.png">'
      )
    );
    expect(tags.ogTitle).toBe("Fees & payments");
    expect(tags.ogImage).toBe("https://quilltab.app/b.png");
  });

  it("lists the Open Graph tags a page lacks, in order", () => {
    expect(missingOgTags(parseSocialTags(head("")))).toEqual(["og:title", "og:description", "og:image"]);
    expect(missingOgTags(parseSocialTags(head('<meta property="og:title" content="Q">')))).toEqual(["og:description", "og:image"]);
    expect(parseSocialTags(head("")).twitterCard).toBeNull();
  });
});

describe("isAbsoluteImageUrl", () => {
  it("accepts absolute http(s) URLs only", () => {
    expect(isAbsoluteImageUrl("https://cdn.example.com/og.png")).toBe(true);
    expect(isAbsoluteImageUrl("http://quilltab.app/og.png")).toBe(true);
    expect(isAbsoluteImageUrl("/img/og.png")).toBe(false);
    expect(isAbsoluteImageUrl("img/og.png")).toBe(false);
    expect(isAbsoluteImageUrl("//cdn.example.com/og.png")).toBe(false);
    expect(isAbsoluteImageUrl("data:image/png;base64,AAAA")).toBe(false);
    expect(isAbsoluteImageUrl("https://")).toBe(false);
  });
});

describe("checkOgImages", () => {
  it("requests each distinct URL once", async () => {
    const probe = vi.fn(async (url: string): Promise<ImageCheck> => ({ status: url.endsWith("gone.png") ? 404 : 200 }));
    const urls = ["https://q.example/a.png", "https://q.example/gone.png", "https://q.example/a.png", "https://q.example/a.png"];
    const checks = await checkOgImages(urls, probe);
    expect(probe).toHaveBeenCalledTimes(2);
    expect(checks.get("https://q.example/a.png")).toEqual({ status: 200 });
    expect(checks.get("https://q.example/gone.png")).toEqual({ status: 404 });
  });

  it("requests at most MAX_OG_IMAGE_CHECKS URLs and marks the rest", async () => {
    const probe = vi.fn(async (): Promise<ImageCheck> => ({ status: 200 }));
    const urls = Array.from({ length: MAX_OG_IMAGE_CHECKS + 3 }, (_, i) => `https://q.example/${i}.png`);
    const checks = await checkOgImages(urls, probe);
    expect(probe).toHaveBeenCalledTimes(MAX_OG_IMAGE_CHECKS);
    expect(checks.get(`https://q.example/${MAX_OG_IMAGE_CHECKS + 2}.png`)).toEqual({ skipped: "check limit" });
  });

  it("stops at the crawl's time limit and marks the rest", async () => {
    const probe = vi.fn(async (): Promise<ImageCheck> => ({ status: 200 }));
    const urls = Array.from({ length: 25 }, (_, i) => `https://q.example/${i}.png`);
    let calls = 0;
    const checks = await checkOgImages(urls, probe, () => ++calls > 1);
    expect(probe).toHaveBeenCalledTimes(10);
    expect(checks.get("https://q.example/9.png")).toEqual({ status: 200 });
    expect(checks.get("https://q.example/10.png")).toEqual({ skipped: "time limit" });
    expect(checks.size).toBe(25);
  });

  it("passes a stop of the crawl through", async () => {
    const probe = vi.fn(async (): Promise<ImageCheck> => {
      throw new DOMException("stopped", "AbortError");
    });
    await expect(checkOgImages(["https://q.example/a.png"], probe)).rejects.toThrow("stopped");
  });
});

describe("isBrokenImage and describeImageCheck", () => {
  it("calls a non-200 answer or a failed fetch broken, and a skipped one not", () => {
    expect(isBrokenImage({ status: 200 })).toBe(false);
    expect(isBrokenImage({ status: 404 })).toBe(true);
    expect(isBrokenImage({ status: 301 })).toBe(true);
    expect(isBrokenImage({ error: "timed out" })).toBe(true);
    expect(isBrokenImage({ skipped: "robots.txt" })).toBe(false);
    expect(isBrokenImage(null)).toBe(false);
  });

  it("says what happened in one line", () => {
    expect(describeImageCheck({ status: 200 })).toBe("OK (200)");
    expect(describeImageCheck({ status: 403 })).toBe("returns HTTP 403");
    expect(describeImageCheck({ error: "timed out" })).toBe("could not be fetched: timed out");
    expect(describeImageCheck({ skipped: "robots.txt" })).toBe("not checked: robots.txt does not allow it");
  });
});
