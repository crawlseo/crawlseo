import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

import { MarketSection } from "./market-section";

function render(props: Partial<Parameters<typeof MarketSection>[0]> = {}) {
  return renderToStaticMarkup(
    <MarketSection siteId="site-1" country="US" language="en" saved={false} {...props} />
  );
}

/** The opening tag of a select's trigger button. */
function trigger(html: string, id: string): string {
  const at = html.indexOf(`id="${id}"`);
  return html.slice(html.lastIndexOf("<button", at), html.indexOf(">", at) + 1);
}

/** The hidden input base-ui keeps for a select's value, by the trigger's id. */
function hiddenValue(html: string, triggerId: string): string | undefined {
  const at = html.indexOf(`id="${triggerId}"`);
  return html.slice(at).match(/<input[^>]*value="([^"]*)"/)?.[1];
}

describe("MarketSection", () => {
  it("labels both selects and shows the chosen country and language by name", () => {
    const html = render({ country: "SE", language: "sv", saved: true });
    expect(html).toMatch(/<label[^>]*for="market-country"[^>]*>Country<\/label>/);
    expect(html).toMatch(/<label[^>]*for="market-language"[^>]*>Language<\/label>/);
    expect(html).toMatch(/id="market-country"[\s\S]*?Sweden/);
    expect(html).toMatch(/id="market-language"[\s\S]*?Swedish/);
    expect(hiddenValue(html, "market-country")).toBe("SE");
    expect(hiddenValue(html, "market-language")).toBe("sv");
    expect(html).toContain("Sweden · Swedish");
    expect(html).not.toContain("(default)");
  });

  it("marks the default market as the default", () => {
    const html = render();
    expect(html).toContain("United States · English");
    expect(html).toContain("(default)");
  });

  it("disables the language select when DataForSEO has one language for the country", () => {
    const one = render({ country: "SE", language: "sv", saved: true });
    expect(trigger(one, "market-language")).toContain(' disabled=""');
    expect(one).toContain("DataForSEO has one language for this country.");

    const two = render({ country: "US", language: "en" });
    expect(trigger(two, "market-language")).not.toContain(' disabled=""');
  });

  it("uses the shared components: a card with a secondary Save button and IconMCP icons", () => {
    const html = render();
    expect(html).toMatch(/<section class="[^"]*rounded-xl[^"]*" id="market"/);
    expect(html).toMatch(/<button[^>]*border-line-strong[^>]*>[\s\S]*?Save market<\/button>/);
    expect(html).not.toContain("lucide");
  });
});
