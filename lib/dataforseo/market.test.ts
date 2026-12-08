import { describe, expect, it } from "vitest";
import {
  DEFAULT_MARKET,
  MARKETS,
  findMarket,
  marketRequestFields,
  marketSummary,
  resolveMarket,
} from "./market";
import { MARKET_ROWS, MARKET_SOURCE } from "./markets-data";

describe("resolveMarket defaults", () => {
  it.each([
    ["no site", undefined],
    ["null site", null],
    ["no market saved", { marketCountry: null, marketLanguage: null }],
    ["empty strings", { marketCountry: "", marketLanguage: "" }],
  ])("gives United States / English for %s, what every request sent before markets", (_, site) => {
    const market = resolveMarket(site);
    expect(market).toMatchObject({
      country: "US",
      language: "en",
      locationCode: 2840,
      languageCode: "en",
      label: "United States · English",
      saved: false,
    });
  });

  it("names the default as a supported pair", () => {
    expect(findMarket(DEFAULT_MARKET.country, DEFAULT_MARKET.language)).not.toBeNull();
  });
});

describe("resolveMarket overrides", () => {
  it("resolves a saved country and language to DataForSEO codes", () => {
    expect(resolveMarket({ marketCountry: "SE", marketLanguage: "sv" })).toEqual({
      country: "SE",
      countryName: "Sweden",
      language: "sv",
      languageName: "Swedish",
      locationCode: 2752,
      languageCode: "sv",
      label: "Sweden · Swedish",
      saved: true,
    });
  });

  it("keeps a second language of a country", () => {
    expect(resolveMarket({ marketCountry: "US", marketLanguage: "es" })).toMatchObject({
      locationCode: 2840,
      languageCode: "es",
      label: "United States · Spanish",
      saved: true,
    });
    expect(resolveMarket({ marketCountry: "CH", marketLanguage: "fr" })).toMatchObject({
      locationCode: 2756,
      languageCode: "fr",
    });
  });

  it("keeps a language code with a region part", () => {
    expect(resolveMarket({ marketCountry: "TW", marketLanguage: "zh-TW" })).toMatchObject({
      locationCode: 2158,
      languageCode: "zh-TW",
      label: "Taiwan · Chinese (Traditional)",
    });
  });

  it("falls back to the country's main language when the saved one is no longer listed", () => {
    expect(resolveMarket({ marketCountry: "DE", marketLanguage: "xx" })).toMatchObject({
      locationCode: 2276,
      languageCode: "de",
      label: "Germany · German",
      saved: true,
    });
  });

  it("falls back to the default when the saved country is no longer listed, and says so in the label", () => {
    expect(resolveMarket({ marketCountry: "ZZ", marketLanguage: "sv" })).toMatchObject({
      locationCode: 2840,
      languageCode: "en",
      label: "United States · English",
      saved: true,
    });
  });
});

describe("findMarket", () => {
  it("accepts only supported pairs", () => {
    expect(findMarket("SE", "sv")?.country.locationCode).toBe(2752);
    expect(findMarket("SE", "en")).toBeNull();
    expect(findMarket("se", "sv")).toBeNull();
    expect(findMarket("SE", undefined)).toBeNull();
    expect(findMarket(2752, "sv")).toBeNull();
    expect(findMarket(null, null)).toBeNull();
  });
});

describe("request fields and summary", () => {
  it("are DataForSEO's two field names, with the market's codes", () => {
    expect(marketRequestFields(resolveMarket({ marketCountry: "SE", marketLanguage: "sv" }))).toEqual({
      location_code: 2752,
      language_code: "sv",
    });
  });

  it("tells the page the label and the stored values, not the codes", () => {
    expect(marketSummary(resolveMarket({ marketCountry: "SE", marketLanguage: "sv" }))).toEqual({
      label: "Sweden · Swedish",
      country: "SE",
      language: "sv",
    });
  });
});

describe("the shipped DataForSEO Labs list", () => {
  it("comes from DataForSEO's published CSV", () => {
    expect(MARKET_SOURCE).toMatch(/^locations_and_languages_dataforseo_labs_\d{4}_\d{2}_\d{2}\.csv$/);
  });

  it("has every location once, with a two-letter country code and at least one language", () => {
    expect(MARKETS.length).toBe(MARKET_ROWS.length);
    expect(MARKETS.length).toBeGreaterThan(80);
    const countries = MARKETS.map((m) => m.country);
    expect(new Set(countries).size).toBe(countries.length);
    const codes = MARKETS.map((m) => m.locationCode);
    expect(new Set(codes).size).toBe(codes.length);
    for (const m of MARKETS) {
      expect(m.country).toMatch(/^[A-Z]{2}$/);
      expect(m.languages.length).toBeGreaterThan(0);
      const langs = m.languages.map((l) => l.code);
      expect(new Set(langs).size).toBe(langs.length);
    }
  });

  it("is sorted by name for the select", () => {
    const names = MARKETS.map((m) => m.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en")));
  });

  it("lists English first for the United States, its main language", () => {
    expect(MARKETS.find((m) => m.country === "US")?.languages.map((l) => l.code)).toEqual(["en", "es"]);
  });
});
