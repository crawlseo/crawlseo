import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// With a config file the Prisma CLI reads no .env file itself. These are the
// two an install has, in Next.js order: a variable that is already set wins,
// then .env.local, then .env.
config({ path: [".env.local", ".env"], quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env["DATABASE_URL"] || "postgresql://localhost:5432/crawlseo",
  },
});
