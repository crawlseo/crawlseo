import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SwitchLink } from "./switch";

// The link's accessible name starts with the text it shows, so voice users can say it.
describe("SwitchLink", () => {
  it("is named by its visible text and state, and keeps the title tooltip", () => {
    const html = renderToStaticMarkup(
      <SwitchLink href="/alerts" checked label="Alerts" detail="2 rules" title="Change alert rules" />
    );
    expect(html).not.toContain("aria-label");
    expect(html).toContain('title="Change alert rules"');
    expect(html).toContain(">Alerts</span>");
    expect(html).toContain(">2 rules</span>");
    expect(html).toContain('<span class="sr-only">, on</span>');
  });

  it("says off when unchecked", () => {
    const html = renderToStaticMarkup(<SwitchLink href="/x" checked={false} label="Digest" title="Change" />);
    expect(html).toContain('<span class="sr-only">, off</span>');
  });
});
