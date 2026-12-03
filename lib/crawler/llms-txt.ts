import type { IssueInput } from "./engine";
import { REMEDIATION } from "./remediation";

/**
 * The llms.txt check (the llms.txt proposal). No AI vendor has confirmed it
 * reads the file, so everything here is information: severity INFO, never
 * counted in the health score, and no issue at all for a missing file.
 *
 * A status-only check overcounts: many sites answer /llms.txt with their HTML
 * app shell and status 200. Each response is put in exactly one state.
 */

/** At most this much of /llms.txt or /llms-full.txt is read. */
export const LLMS_MAX_BYTES = 512 * 1024;
/** A 200 body under this many bytes is a stub, not a file. */
export const LLMS_STUB_BYTES = 20;
/** llms-full.txt within this share of llms.txt's size counts as a near duplicate. */
export const LLMS_DUPLICATE_RATIO = 0.05;

export type LlmsState = "valid" | "soft404" | "stub" | "robots_body" | "missing" | "unreachable";

/** What one request for /llms.txt or /llms-full.txt answered. */
export type LlmsFetch =
  | { kind: "response"; status: number; contentType: string; body: Uint8Array; finalUrl: string }
  | { kind: "error"; reason: "timeout" | "network error" | "too many redirects" };

export type LlmsFile = {
  url: string;
  state: LlmsState;
  /** HTTP status, null when there was no answer. */
  status: number | null;
  contentType: string | null;
  /** Bytes read, at most LLMS_MAX_BYTES. */
  bytes: number;
  /** True when the body was longer than LLMS_MAX_BYTES and cut there. */
  truncated?: boolean;
  /** Where a redirect ended, when it did not end at `url`. */
  finalUrl?: string;
  /** For a valid file: whether it opens with an H1, as the spec requires. */
  hasH1: boolean | null;
  /** For a valid file: Markdown links. */
  links: number | null;
  /** For a valid file: H2 sections. */
  sections: number | null;
  /** Why there was no answer (unreachable only). */
  error?: string;
  /** Why the body is not a file (soft404 only): "html", the content type, or "bot challenge". */
  reason?: string;
};

/** What the crawl found, stored in the crawl summary under `llmsTxt`. */
export type LlmsTxtReport =
  | {
      checked: true;
      llms: LlmsFile;
      /** Requested only when llms.txt is valid. */
      full: LlmsFile | null;
      /** llms-full.txt is valid and within 5% of llms.txt's size. */
      nearDuplicate: boolean;
    }
  | {
      checked: false;
      url: string;
      /** robots.txt disallows the URL, or skipped its host. */
      reason: "disallowed" | "host-skipped";
    };

const NOT_A_FILE_TYPES = /^(text\/html|application\/xhtml\+xml|application\/json|[a-z]+\/(x-)?(java|ecma)script)\b/i;

function looksLikeHtml(head: string): boolean {
  return /<!doctype\s+html|<html[\s>]/i.test(head);
}

/** Bot challenges and WAF interstitials, which some hosts serve with status 200. */
function looksLikeChallenge(head: string): boolean {
  return /just a moment\.\.\.|cf-chl|cf_chl|attention required!|captcha|challenge-platform|ddos protection by/i.test(head);
}

const MD_LINK = /\[[^\]\n]*\]\([^)\s]+(?:\s+"[^"]*")?\)/g;

function looksLikeRobots(text: string): boolean {
  const userAgent = /^\s*user-agent\s*:/im.test(text);
  const rule = /^\s*(dis)?allow\s*:/im.test(text);
  const markdown = MD_LINK.test(text) || /^#{2,6}\s+\S/m.test(text) || /^>\s/m.test(text);
  MD_LINK.lastIndex = 0;
  return userAgent && rule && !markdown;
}

/** H1, links and H2 sections of a valid file. */
export function analyzeLlmsText(text: string): { hasH1: boolean; links: number; sections: number } {
  const firstLine = text.replace(/^﻿/, "").split(/\r?\n/).find((l) => l.trim() !== "") ?? "";
  return {
    hasH1: /^#\s+\S/.test(firstLine.trim()),
    links: text.match(MD_LINK)?.length ?? 0,
    sections: text.match(/^##\s+\S/gm)?.length ?? 0,
  };
}

/** Puts one response for /llms.txt or /llms-full.txt in exactly one state. */
export function classifyLlms(url: string, fetched: LlmsFetch, truncated = false): LlmsFile {
  const none = { hasH1: null, links: null, sections: null };
  if (fetched.kind === "error") {
    return { url, state: "unreachable", status: null, contentType: null, bytes: 0, error: fetched.reason, ...none };
  }
  const { status, contentType, body, finalUrl } = fetched;
  const base = {
    url,
    status,
    contentType: contentType || null,
    bytes: body.byteLength,
    ...(truncated ? { truncated: true } : {}),
    ...(finalUrl !== url ? { finalUrl } : {}),
    ...none,
  };
  if (status !== 200) return { ...base, state: "missing" };

  const text = new TextDecoder("utf-8", { fatal: false }).decode(body);
  const head = text.slice(0, 1024).replace(/^﻿/, "").trimStart();
  if (looksLikeHtml(head)) return { ...base, state: "soft404", reason: "html" };
  if (NOT_A_FILE_TYPES.test(contentType.trim())) {
    return { ...base, state: "soft404", reason: contentType.split(";")[0].trim().toLowerCase() };
  }
  if (looksLikeChallenge(head)) return { ...base, state: "soft404", reason: "bot challenge" };
  if (body.byteLength < LLMS_STUB_BYTES || text.trim() === "") return { ...base, state: "stub" };
  if (looksLikeRobots(text)) return { ...base, state: "robots_body" };
  return { ...base, state: "valid", ...analyzeLlmsText(text) };
}

/** llms-full.txt is valid and its size within 5% of llms.txt's. */
export function isNearDuplicate(llms: LlmsFile, full: LlmsFile | null): boolean {
  if (llms.state !== "valid" || full?.state !== "valid" || llms.bytes === 0) return false;
  return Math.abs(full.bytes - llms.bytes) / llms.bytes <= LLMS_DUPLICATE_RATIO;
}

function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

function facts(f: LlmsFile) {
  return {
    state: f.state,
    status: f.status,
    contentType: f.contentType,
    bytes: f.bytes,
    links: f.links,
    sections: f.sections,
    hasH1: f.hasH1,
    ...(f.finalUrl ? { finalUrl: f.finalUrl } : {}),
    ...(f.truncated ? { truncated: true } : {}),
  };
}

function invalidMessage(f: LlmsFile): string {
  const path = pathOf(f.url);
  if (f.state === "soft404") {
    if (f.reason === "html") return `${path} returns an HTML page with status 200, not a file`;
    if (f.reason === "bot challenge") return `${path} returns a bot challenge with status 200, not a file`;
    return `${path} returns ${f.reason} with status 200, not a text file`;
  }
  if (f.state === "stub") {
    return f.bytes === 0 ? `${path} is empty` : `${path} has only ${f.bytes} bytes, too short to be a file`;
  }
  return `${path} serves a robots.txt file, not an llms.txt`;
}

/** The issues of an llms.txt report: all INFO, none for a missing or unreachable file. */
export function llmsTxtIssues(report: LlmsTxtReport): IssueInput[] {
  if (!report.checked) return [];
  const { llms, full } = report;
  const issues: IssueInput[] = [];
  if (llms.state === "soft404" || llms.state === "stub" || llms.state === "robots_body") {
    issues.push({
      url: llms.url,
      type: "LLMS_TXT_INVALID",
      severity: "INFO",
      message: invalidMessage(llms),
      details: { ...facts(llms), howToFix: REMEDIATION.LLMS_TXT_INVALID.howToFix },
    });
  }
  if (llms.state === "valid" && (!llms.hasH1 || llms.links === 0)) {
    const missing = [!llms.hasH1 && "does not open with an H1 title", llms.links === 0 && "has no links"].filter(Boolean);
    issues.push({
      url: llms.url,
      type: "LLMS_TXT_INCOMPLETE",
      severity: "INFO",
      message: `${pathOf(llms.url)} ${missing.join(" and ")}`,
      details: { ...facts(llms), howToFix: REMEDIATION.LLMS_TXT_INCOMPLETE.howToFix },
    });
  }
  if (full && report.nearDuplicate) {
    issues.push({
      url: full.url,
      type: "LLMS_FULL_DUPLICATE",
      severity: "INFO",
      message: `${pathOf(full.url)} is nearly the same size as ${pathOf(llms.url)} (${full.bytes} and ${llms.bytes} bytes)`,
      details: { ...facts(full), llmsBytes: llms.bytes, howToFix: REMEDIATION.LLMS_FULL_DUPLICATE.howToFix },
    });
  }
  return issues;
}

/** The one line the audit page shows for the check. */
export function llmsTxtSummary(report: LlmsTxtReport): string {
  if (!report.checked) {
    return report.reason === "disallowed"
      ? "Not checked: robots.txt disallows /llms.txt"
      : "Not checked: robots.txt skipped this host";
  }
  const f = report.llms;
  switch (f.state) {
    case "valid":
      return `Found, ${f.bytes} bytes, ${f.sections} ${f.sections === 1 ? "section" : "sections"}, ${f.links} ${f.links === 1 ? "link" : "links"}`;
    case "missing":
      return `No /llms.txt (status ${f.status}). Optional, and not a ranking factor`;
    case "unreachable":
      return `Could not be fetched (${f.error})`;
    default:
      return invalidMessage(f);
  }
}
