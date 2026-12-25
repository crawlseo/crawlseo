import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

// skills/<name>/SKILL.md is installed by other people's assistants. A broken
// header makes them skip the file without a word, so its rules are pinned
// here (https://agentskills.io/specification).
const root = join(__dirname, "..", "skills");

describe.each(readdirSync(root))("skill %s", (dir) => {
  const text = readFileSync(join(root, dir, "SKILL.md"), "utf8");
  const [, header = "", body = ""] = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
  const field = (name: string) => header.match(new RegExp(`^${name}: (.+)$`, "m"))?.[1] ?? "";

  it("has a header every assistant accepts", () => {
    expect(field("name")).toBe(dir);
    expect(dir).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(field("description").length).toBeGreaterThan(0);
    expect(field("description").length).toBeLessThanOrEqual(1024);
    // An unquoted ": " ends a YAML value early.
    expect(field("description")).not.toContain(": ");
    expect(field("license")).toBe("MIT");
  });

  it("stays short enough to be loaded whole", () => {
    expect(body.split("\n").length).toBeLessThan(500);
  });
});
