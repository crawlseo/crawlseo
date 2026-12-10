import { readFileSync } from "fs";
import { join } from "path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CloudHint } from "./cloud-hint";

describe("cloud hint", () => {
  it("renders nothing on the server, so a dismissed hint never flashes", () => {
    expect(renderToStaticMarkup(<CloudHint />)).toBe("");
  });

  it("links to crawlseo.cloud plainly: utm_ parameters per place, no image, no request", () => {
    const source = readFileSync(join(__dirname, "cloud-hint.tsx"), "utf8");
    expect(source).toContain('cloudAppUrl(empty ? "ai-empty" : "ai-card")');
    expect(source).not.toMatch(/<img|fetch\(/);
    expect(source).toContain("This shows clicks from Google AI. To see what ChatGPT, Perplexity and Gemini answer about your brand, try ");
    expect(source).toContain("AI answer tracking for ChatGPT, Perplexity and Gemini: ");
  });
});
