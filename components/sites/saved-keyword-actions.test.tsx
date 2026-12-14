import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const { DeleteKeywordButton, SaveKeywordForm, removeKeywordLabel, savedKeywordRequest } = await import("./saved-keyword-actions");
const { DeleteSiteButton, deleteSiteRequest } = await import("./delete-site-button");

afterEach(() => vi.unstubAllGlobals());

describe("SaveKeywordForm", () => {
  it("ties each label to its input", () => {
    const html = renderToStaticMarkup(<SaveKeywordForm siteId="site-1" defaultOpen />);
    const labels = [...html.matchAll(/<label for="([^"]+)"[^>]*>([^<]+)<\/label>/g)].map((m) => [m[1], m[2]]);
    expect(labels.map(([, text]) => text)).toEqual(["Query", "Notes (optional)"]);
    for (const [id] of labels) expect(html).toContain(`<input id="${id}"`);
    expect(new Set(labels.map(([id]) => id)).size).toBe(2);
  });

  it("keeps a status and an alert region whether the form is open or closed", () => {
    for (const open of [false, true]) {
      const html = renderToStaticMarkup(<SaveKeywordForm siteId="site-1" defaultOpen={open} />);
      expect(html).toContain('role="status"');
      expect(html).toContain('role="alert"');
    }
  });
});

describe("DeleteKeywordButton", () => {
  it("names the keyword it removes", () => {
    const html = renderToStaticMarkup(<DeleteKeywordButton siteId="site-1" query="crm for startups" />);
    expect(html).toContain('aria-label="Remove saved keyword &quot;crm for startups&quot;"');
    expect(html).toContain('role="alert"');
  });

  it("gives two keywords two different names", () => {
    expect(removeKeywordLabel("a")).not.toBe(removeKeywordLabel("b"));
  });
});

describe("DeleteSiteButton", () => {
  it("has a status and an alert region", () => {
    const html = renderToStaticMarkup(<DeleteSiteButton siteId="site-1" domain="a.example" />);
    expect(html).toContain("Delete site");
    expect(html).toContain('role="status"');
    expect(html).toContain('role="alert"');
  });
});

describe("requests check the response", () => {
  it("saved keywords: null on 2xx, the server's error otherwise", async () => {
    const fetch = vi.fn(async () => Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    expect(await savedKeywordRequest("site-1", "DELETE", { query: "seo tools" })).toBeNull();
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect([url, init.method, JSON.parse(init.body as string)]).toEqual([
      "/api/sites/site-1/saved-keywords",
      "DELETE",
      { query: "seo tools" },
    ]);

    vi.stubGlobal("fetch", async () => Response.json({ error: "Not found" }, { status: 404 }));
    expect(await savedKeywordRequest("site-1", "DELETE", { query: "seo tools" })).toBe('Could not remove "seo tools": Not found');
    vi.stubGlobal("fetch", async () => new Response("", { status: 500 }));
    expect(await savedKeywordRequest("site-1", "POST", { query: "seo tools" })).toBe('Could not save "seo tools" (HTTP 500).');
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await savedKeywordRequest("site-1", "POST", { query: "x" })).toBe('Could not save "x": the server did not answer.');
  });

  it("site delete: null on 2xx, the server.s error otherwise", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ ok: true }));
    expect(await deleteSiteRequest("site-1", "a.example")).toBeNull();
    vi.stubGlobal("fetch", async () => Response.json({ error: "Unauthorized" }, { status: 401 }));
    expect(await deleteSiteRequest("site-1", "a.example")).toBe("Could not delete a.example: Unauthorized.");
  });
});
