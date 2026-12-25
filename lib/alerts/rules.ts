import { NOINDEX_WARNING_SHARE } from "@/lib/crawler/noindex-warning";

/*
 * The alert rules: the numbers evaluate.ts checks with, and the words the app
 * says about them. The Alerts page, the emails and the webhook take their
 * text from here, so none of them can say something else than what is checked.
 * No database in this file.
 */

/** The clicks of the last 7 days are compared with the 7 days before. */
export const TRAFFIC_DROP_DAYS = 7;

/**
 * A drop needs at least this many clicks in the PREVIOUS period: 4 to 0 is
 * noise, 100 to 0 is the outage the alert exists for.
 */
export const TRAFFIC_DROP_MIN_PREVIOUS_CLICKS = 5;

/** The average position of the last 28 days is compared with the 28 days before. */
export const POSITION_CHANGE_DAYS = 28;

/** A crawl that scores below this is worth an alert. */
export const CRAWL_HEALTH_MIN = 70;

/** Of the latest checks, how many must be poor, and what makes one poor. */
export const VITALS = { latest: 5, poor: 2, lcpSeconds: 2.5, cls: 0.1, perfScore: 50 } as const;

/** The number under `key` of an alert's stored config, or `fallback` when it holds none. */
function configNumber(config: unknown, key: string, fallback: number): number {
  const value = config && typeof config === "object" ? (config as Record<string, unknown>)[key] : undefined;
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** TRAFFIC_DROP: an alert when clicks change by this many percent or less. */
export const trafficDropThreshold = (config: unknown) => configNumber(config, "thresholdPct", -20);

/** POSITION_CHANGE: an alert when the position changes by this many places or less (minus is worse). */
export const positionChangeThreshold = (config: unknown) => configNumber(config, "thresholdPositions", -2);

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export type AlertRuleText = {
  name: string;
  /** When the alert comes, in one or two sentences, with the numbers of this row. */
  when: string;
  /** false for a type evaluate.ts has no rule for: such an alert never comes. */
  checked: boolean;
};

const notChecked = (name: string): AlertRuleText => ({ name, when: "crawlseo does not check this yet.", checked: false });

/** The name and the rule of one stored alert, in words. Never its type or its config as stored. */
export function alertRuleText(alert: { type: string; config: unknown }): AlertRuleText {
  switch (alert.type) {
    case "TRAFFIC_DROP": {
      const t = trafficDropThreshold(alert.config);
      const change =
        t < 0 ? `fall by ${-t}% or more against`
        : t === 0 ? "do not grow against"
        : `do not grow by more than ${t}% against`;
      return {
        name: "Fewer clicks from Google",
        when: `When clicks in the last ${TRAFFIC_DROP_DAYS} days ${change} the ${TRAFFIC_DROP_DAYS} days before. Needs at least ${TRAFFIC_DROP_MIN_PREVIOUS_CLICKS} clicks in those earlier days.`,
        checked: true,
      };
    }
    case "POSITION_CHANGE": {
      const t = positionChangeThreshold(alert.config);
      const change =
        t < 0 ? `is ${count(-t, "place")} or more worse than`
        : t === 0 ? "is not better than"
        : `is not more than ${count(t, "place")} better than`;
      return {
        name: "Lower position in Google",
        when: `When the average position of the last ${POSITION_CHANGE_DAYS} days ${change} in the ${POSITION_CHANGE_DAYS} days before.`,
        checked: true,
      };
    }
    case "CRAWL_ISSUES":
      return {
        name: "Low crawl health",
        when: `When the latest crawl gives the site a health score below ${CRAWL_HEALTH_MIN} out of 100.`,
        checked: true,
      };
    case "NOINDEX_SITEWIDE":
      return {
        name: "Most pages hidden from search",
        when: `When ${NOINDEX_WARNING_SHARE * 100}% or more of the pages in the latest crawl are set to noindex, which tells search engines to leave them out.`,
        checked: true,
      };
    case "VITALS_DEGRADED":
      return {
        name: "Slow or unstable pages",
        when: `When at least ${VITALS.poor} of the ${VITALS.latest} latest vitals checks are poor: the main content takes over ${VITALS.lcpSeconds} seconds to show (LCP), the layout shifts by more than ${VITALS.cls} (CLS), or the performance score is below ${VITALS.perfScore}.`,
        checked: true,
      };
    case "NEW_404":
      return notChecked("New broken links");
    default:
      return notChecked("Another alert");
  }
}

const oneDecimal = (n: number) => Math.round(n * 10) / 10;

/*
 * What an alert says when it comes, in the app, the email and the webhook:
 * full sentences with both numbers in them, so nobody has to look them up.
 */
export const alertMessage = {
  trafficDrop(domain: string, now: number, before: number): string {
    const days = `in the last ${TRAFFIC_DROP_DAYS} days`;
    const earlier = `in the ${TRAFFIC_DROP_DAYS} days before`;
    if (now === 0) return `${domain} got no clicks from Google ${days}, after ${count(before, "click")} ${earlier}.`;
    const counts = `${count(now, "click")} ${days}, after ${before.toLocaleString("en-US")} ${earlier}`;
    // Only a rule set to tell about slow growth comes here without a fall.
    if (now >= before) return `Clicks from Google to ${domain}: ${counts}.`;
    // 1,000 to 3 rounds to 100%, and that would say nothing is left.
    const fall = Math.round((1 - now / before) * 100);
    return `Clicks from Google to ${domain} fell by ${fall > 99 ? "more than 99" : fall}%: ${counts}.`;
  },
  positionChange(domain: string, now: number, before: number): string {
    // The difference of the rounded numbers, so that what is written adds up.
    const [a, b] = [oneDecimal(now), oneDecimal(before)];
    const counts = `position ${a} over the last ${POSITION_CHANGE_DAYS} days, ${b} over the ${POSITION_CHANGE_DAYS} days before`;
    const places = oneDecimal(a - b);
    if (places <= 0) return `Where ${domain} stands in Google on average: ${counts}.`;
    return `On average ${domain} stands ${count(places, "place")} lower in Google: ${counts}.`;
  },
  crawlHealth(domain: string, score: number, issues: number): string {
    return `The latest crawl of ${domain} gave it a health score of ${score} out of 100 and found ${count(issues, "issue")}.`;
  },
  vitals(domain: string, poor: number, checked: number): string {
    return `${poor} of the ${checked} latest vitals checks of ${domain} are poor: slow to load, or the layout shifts while loading.`;
  },
};
