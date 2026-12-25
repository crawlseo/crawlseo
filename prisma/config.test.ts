import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// README and DEVELOPMENT.md put DATABASE_URL into .env.local. The Prisma CLI
// reads only what prisma.config.ts loads, so a fresh install stopped at
// "Environment variable not found: DATABASE_URL".
describe("prisma.config.ts", () => {
  const cwd = process.cwd();
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "crawlseo-prisma-"));
    process.chdir(dir);
    vi.resetModules();
    vi.stubEnv("DATABASE_URL", undefined);
  });

  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  // schema.prisma takes the address from the environment.
  const url = async () => {
    await import("../prisma.config");
    return process.env.DATABASE_URL;
  };
  const write = (file: string, value: string) => writeFileSync(join(dir, file), `DATABASE_URL=${value}\n`);

  it("reads .env.local", async () => {
    write(".env.local", "postgresql://local/crawlseo");
    expect(await url()).toBe("postgresql://local/crawlseo");
  });

  it("reads .env, and .env.local wins over it", async () => {
    write(".env", "postgresql://env/crawlseo");
    expect(await url()).toBe("postgresql://env/crawlseo");
    vi.stubEnv("DATABASE_URL", undefined);
    vi.resetModules();
    write(".env.local", "postgresql://local/crawlseo");
    expect(await url()).toBe("postgresql://local/crawlseo");
  });

  it("a variable that is already set wins over both", async () => {
    write(".env.local", "postgresql://local/crawlseo");
    vi.stubEnv("DATABASE_URL", "postgresql://shell/crawlseo");
    expect(await url()).toBe("postgresql://shell/crawlseo");
  });
});
