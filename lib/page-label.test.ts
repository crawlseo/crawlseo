import { describe, expect, it } from "vitest";
import { pageHref, pageLabels } from "./page-label";

const label = (url: string, domain = "quilltab.app") => pageLabels([url], domain).get(url);

describe("pageLabels", () => {
  it("shows the path of a page on the site's own domain", () => {
    expect(label("https://quilltab.app/docs/start")).toBe("/docs/start");
    expect(label("https://www.quilltab.app/docs")).toBe("/docs");
    expect(label("https://quilltab.app/docs", "www.quilltab.app")).toBe("/docs");
  });

  it("shows the home page as a slash", () => {
    expect(label("https://quilltab.app/")).toBe("/");
    expect(label("https://quilltab.app")).toBe("/");
  });

  it("keeps the query, the fragment and the encoding as they are", () => {
    expect(label("https://quilltab.app/p?id=2#top")).toBe("/p?id=2#top");
    expect(label("https://quilltab.app?id=2")).toBe("/?id=2");
    expect(label("https://quilltab.app/caf%C3%A9")).toBe("/caf%C3%A9");
  });

  it("keeps the host of a page on another host", () => {
    expect(label("https://blog.quilltab.app/news")).toBe("blog.quilltab.app/news");
  });

  it("keeps addresses whole when their paths would read the same", () => {
    const urls = ["http://quilltab.app/a", "https://quilltab.app/a", "https://www.quilltab.app/b"];
    expect([...pageLabels(urls, "quilltab.app").values()]).toEqual([urls[0], urls[1], "/b"]);
  });
});

describe("pageHref", () => {
  it("puts a bare path on the domain and leaves an address alone", () => {
    expect(pageHref("/docs", "quilltab.app")).toBe("https://quilltab.app/docs");
    expect(pageHref("docs", "quilltab.app")).toBe("https://quilltab.app/docs");
    expect(pageHref("http://quilltab.app/docs", "quilltab.app")).toBe("http://quilltab.app/docs");
  });
});
