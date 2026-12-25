import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const read = (file: string) => JSON.parse(readFileSync(join(__dirname, "..", file), "utf8"));

// The MCP registry refuses an entry whose name is not the package's mcpName,
// and lists whatever version server.json says. A release bumps all of them.
describe("server.json for the MCP registry", () => {
  const server = read("server.json");
  const pkg = read("package.json");

  it("names the npm package and its version", () => {
    expect(server.name).toBe(pkg.mcpName);
    expect(server.version).toBe(pkg.version);
    expect(server.packages).toHaveLength(1);
    expect(server.packages[0]).toMatchObject({ identifier: pkg.name, version: pkg.version });
  });

  it("has the version of the app", () => {
    expect(pkg.version).toBe(read("../../package.json").version);
  });

  it("keeps the description within the registry's 100 characters", () => {
    expect(server.description.length).toBeLessThanOrEqual(100);
  });
});
