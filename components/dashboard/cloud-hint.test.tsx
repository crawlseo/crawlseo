import { readFileSync } from "fs";
import { join } from "path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CloudHint } from "./cloud-hint";

describe("cloud hint", () => {
  it("renders nothing on the server, so a dismissed hint never flashes", () => {
    expect(renderToStaticMarkup(<CloudHint />)).toBe("");
  });

  it("links to crawlseo.cloud plainly: no tracking parameters, no image", () => {
    const source = readFileSync(join(__dirname, "cloud-hint.tsx"), "utf8");
    expect(source).toContain('href="https://crawlseo.cloud"');
    expect(source).not.toMatch(/utm_|<img|fetch\(/);
    expect(source).toContain("This shows clicks from Google AI. To see what ChatGPT, Perplexity and Gemini answer about your brand, try");
  });
});
