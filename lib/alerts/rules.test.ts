import { AlertType } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { alertMessage, alertRuleText } from "./rules";

const text = (type: string, config: unknown = {}) => alertRuleText({ type, config });

describe("alertRuleText", () => {
  it("says each rule as one plain sentence with the numbers of the row", () => {
    expect(text("TRAFFIC_DROP", { thresholdPct: -20 })).toEqual({
      name: "Fewer clicks from Google",
      when: "When clicks in the last 7 days fall by 20% or more against the 7 days before. Needs at least 5 clicks in those earlier days.",
      checked: true,
    });
    expect(text("TRAFFIC_DROP", { thresholdPct: -35.5 }).when).toContain("fall by 35.5% or more");
    expect(text("POSITION_CHANGE", { thresholdPositions: -2 })).toEqual({
      name: "Lower position in Google",
      when: "When the average position of the last 28 days is 2 places or more worse than in the 28 days before.",
      checked: true,
    });
    expect(text("POSITION_CHANGE", { thresholdPositions: -1 }).when).toContain("is 1 place or more worse than");
    expect(text("CRAWL_ISSUES").when).toBe("When the latest crawl gives the site a health score below 70 out of 100.");
    expect(text("NOINDEX_SITEWIDE").when).toBe(
      "When 80% or more of the pages in the latest crawl are set to noindex, which tells search engines to leave them out."
    );
    expect(text("VITALS_DEGRADED").when).toBe(
      "When at least 2 of the 5 latest vitals checks are poor: the main content takes over 2.5 seconds to show (LCP), the layout shifts by more than 0.1 (CLS), or the performance score is below 50."
    );
  });

  it("stays true for a limit that is not a fall", () => {
    expect(text("TRAFFIC_DROP", { thresholdPct: 0 }).when).toContain("do not grow against the 7 days before");
    expect(text("TRAFFIC_DROP", { thresholdPct: 10 }).when).toContain("do not grow by more than 10% against");
    expect(text("POSITION_CHANGE", { thresholdPositions: 0 }).when).toContain("is not better than in the 28 days before");
    expect(text("POSITION_CHANGE", { thresholdPositions: 1 }).when).toContain("is not more than 1 place better than");
  });

  const ODD = [null, undefined, 7, "x", [], {}, { threshold: 20, period: 7 }, { thresholdPct: "-30" }, { thresholdPct: null, nested: { a: 1 } }];

  it("shows the default rule for a config without a number it knows", () => {
    for (const config of ODD) {
      expect(text("TRAFFIC_DROP", config)).toEqual(text("TRAFFIC_DROP", { thresholdPct: -20 }));
      expect(text("POSITION_CHANGE", config)).toEqual(text("POSITION_CHANGE", { thresholdPositions: -2 }));
    }
  });

  it("never shows a type or a config as it is stored, a type of a later release included", () => {
    for (const type of [...Object.values(AlertType), "SOMETHING_NEW"]) {
      for (const config of ODD) {
        const { name, when } = text(type, config);
        expect(`${name} ${when}`).not.toMatch(/[{}[\]"_]|undefined|null|NaN|threshold/);
        expect(when).toMatch(/\.$/);
      }
    }
    expect(text("SOMETHING_NEW")).toEqual({ name: "Another alert", when: "crawlseo does not check this yet.", checked: false });
    expect(text("NEW_404").checked).toBe(false);
  });
});

describe("alertMessage", () => {
  it("says how much clicks fell, with both numbers", () => {
    expect(alertMessage.trafficDrop("quilltab.app", 66, 100)).toBe(
      "Clicks from Google to quilltab.app fell by 34%: 66 clicks in the last 7 days, after 100 in the 7 days before."
    );
    expect(alertMessage.trafficDrop("quilltab.app", 1, 5)).toContain("fell by 80%: 1 click in the last 7 days, after 5 in");
    expect(alertMessage.trafficDrop("quilltab.app", 0, 1200)).toBe(
      "quilltab.app got no clicks from Google in the last 7 days, after 1,200 clicks in the 7 days before."
    );
  });

  it("does not say 100% while clicks are left, nor a fall where there is none", () => {
    expect(alertMessage.trafficDrop("quilltab.app", 1, 1200)).toContain("fell by more than 99%: 1 click");
    expect(alertMessage.trafficDrop("quilltab.app", 104, 100)).toBe(
      "Clicks from Google to quilltab.app: 104 clicks in the last 7 days, after 100 in the 7 days before."
    );
  });

  it("says how far the position went down, in numbers that add up", () => {
    expect(alertMessage.positionChange("quilltab.app", 12.449, 9.351)).toBe(
      "On average quilltab.app stands 3 places lower in Google: position 12.4 over the last 28 days, 9.4 over the 28 days before."
    );
    expect(alertMessage.positionChange("quilltab.app", 6, 5)).toContain("stands 1 place lower");
    expect(alertMessage.positionChange("quilltab.app", 5, 5.4)).toBe(
      "Where quilltab.app stands in Google on average: position 5 over the last 28 days, 5.4 over the 28 days before."
    );
  });

  it("says the score, the issues and the vitals checks", () => {
    expect(alertMessage.crawlHealth("quilltab.app", 62, 31)).toBe(
      "The latest crawl of quilltab.app gave it a health score of 62 out of 100 and found 31 issues."
    );
    expect(alertMessage.crawlHealth("quilltab.app", 62, 1)).toContain("found 1 issue.");
    expect(alertMessage.vitals("quilltab.app", 3, 5)).toBe(
      "3 of the 5 latest vitals checks of quilltab.app are poor: slow to load, or the layout shifts while loading."
    );
  });
});
