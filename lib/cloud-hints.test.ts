import { describe, expect, it } from "vitest";
import { aiCardHintEnabled, cloudAppUrl, cloudHintsEnabled, CLOUD_LOG_URL, startupHintLine } from "./cloud-hints";

describe("cloud hint links", () => {
  it("tags each place in the app with utm_ parameters only", () => {
    expect(cloudAppUrl("sidebar")).toBe("https://crawlseo.cloud/?utm_source=oss&utm_medium=app&utm_campaign=sidebar");
    expect(cloudAppUrl("ai-card")).toBe("https://crawlseo.cloud/?utm_source=oss&utm_medium=app&utm_campaign=ai-card");
    expect(cloudAppUrl("ai-empty")).toBe("https://crawlseo.cloud/?utm_source=oss&utm_medium=app&utm_campaign=ai-empty");
    expect(CLOUD_LOG_URL).toBe("https://crawlseo.cloud/?utm_source=oss&utm_medium=log");
  });
});

describe("cloud hint switches", () => {
  it("CRAWLSEO_HIDE_CLOUD_PROMO turns every hint off", () => {
    const env = { CRAWLSEO_HIDE_CLOUD_PROMO: " TRUE " };
    expect(cloudHintsEnabled(env)).toBe(false);
    expect(aiCardHintEnabled(env)).toBe(false);
    expect(startupHintLine(env)).toBeNull();
  });

  it("CRAWLSEO_HIDE_CLOUD_HINT turns off the Google AI card lines only", () => {
    const env = { CRAWLSEO_HIDE_CLOUD_HINT: "true" };
    expect(aiCardHintEnabled(env)).toBe(false);
    expect(cloudHintsEnabled(env)).toBe(true);
    expect(startupHintLine(env)).not.toBeNull();
  });

  it("everything is on by default and with false", () => {
    for (const env of [{}, { CRAWLSEO_HIDE_CLOUD_PROMO: "false", CRAWLSEO_HIDE_CLOUD_HINT: "false" }]) {
      expect(cloudHintsEnabled(env)).toBe(true);
      expect(aiCardHintEnabled(env)).toBe(true);
    }
    expect(startupHintLine({})).toBe(
      "crawlseo.cloud: hosted version with AI answer tracking https://crawlseo.cloud/?utm_source=oss&utm_medium=log"
    );
  });
});

describe("where hints never go", () => {
  it("alert emails, webhooks, alerts, the read-only API and MCP responses never mention crawlseo.cloud", async () => {
    const { readdirSync, readFileSync, statSync } = await import("fs");
    const { join } = await import("path");
    const root = join(__dirname, "..");
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return files(path);
        return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
      });
    const dirs = ["lib/email", "lib/webhooks", "lib/alerts", "lib/api-v1", "app/api/v1", "app/mcp", "packages/mcp/src"];
    const sources = dirs.flatMap((dir) => files(join(root, dir)));
    expect(sources.length).toBeGreaterThan(10);
    for (const path of sources) {
      expect(readFileSync(path, "utf8"), path).not.toMatch(/crawlseo\.cloud|cloud-hints/);
    }
  });
});
