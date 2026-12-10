/*
 * Every mention of crawlseo.cloud, the hosted version with AI answer
 * tracking, goes through this file: the links and the instance switches.
 *
 * Each link is a plain URL with utm_ parameters naming where it was clicked.
 * The app makes no request for a hint, loads no image from crawlseo.cloud and
 * reports nothing about it. Hints never appear in alert emails, webhooks, MCP
 * tool responses or popups.
 *
 * CRAWLSEO_HIDE_CLOUD_PROMO=true is the master switch: it removes every hint
 * (the sidebar card, the lines on the Google AI card and the server start log
 * line). CRAWLSEO_HIDE_CLOUD_HINT=true removes only the lines on the Google AI
 * card.
 */

/** Where a hint in the app sits, sent as utm_campaign. */
export type CloudHintPlace = "sidebar" | "ai-card" | "ai-empty" | "whats-new";

type Env = Record<string, string | undefined>;

const CLOUD_HOME = "https://crawlseo.cloud/";

const isTrue = (value: string | undefined) => value?.trim().toLowerCase() === "true";

/** The crawlseo.cloud home page, tagged with the place in the app the link sits in. */
export function cloudAppUrl(place: CloudHintPlace): string {
  return `${CLOUD_HOME}?utm_source=oss&utm_medium=app&utm_campaign=${place}`;
}

/** The link in the server start log line. */
export const CLOUD_LOG_URL = `${CLOUD_HOME}?utm_source=oss&utm_medium=log`;

/** Off for the whole instance with CRAWLSEO_HIDE_CLOUD_PROMO=true: no hint anywhere. */
export function cloudHintsEnabled(env: Env = process.env): boolean {
  return !isTrue(env.CRAWLSEO_HIDE_CLOUD_PROMO);
}

/** The lines on the Google AI card: off with CRAWLSEO_HIDE_CLOUD_HINT=true or the master switch. */
export function aiCardHintEnabled(env: Env = process.env): boolean {
  return cloudHintsEnabled(env) && !isTrue(env.CRAWLSEO_HIDE_CLOUD_HINT);
}

/** The one info line the server logs at start, or null when hints are off. */
export function startupHintLine(env: Env = process.env): string | null {
  return cloudHintsEnabled(env) ? `crawlseo.cloud: hosted version with AI answer tracking ${CLOUD_LOG_URL}` : null;
}
