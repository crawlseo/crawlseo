import { A11Y_SESSION_TOKEN, seedA11y } from "./support/a11y-seed";

// Seeds a throwaway database for the signed-in accessibility checks, only when
// E2E_DATABASE_URL is set. Without it the signed-in checks are skipped and only
// public pages are visited.
export default async function globalSetup() {
  const url = process.env.E2E_DATABASE_URL;
  if (!url) return;
  await seedA11y(url);
  process.env.E2E_SESSION_TOKEN = A11Y_SESSION_TOKEN;
}
