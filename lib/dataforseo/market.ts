import { MARKET_ROWS } from "./markets-data";

/**
 * The market a site's DataForSEO numbers are for: one country (DataForSEO
 * location_code) and one of its languages (language_code). Every DataForSEO
 * request that takes a market gets it from `resolveMarket`, and nothing else
 * in the app names a location or language code.
 */

export type MarketLanguage = { code: string; name: string };

export type MarketCountry = {
  /** ISO 3166-1 alpha-2, as stored on the site. */
  country: string;
  /** DataForSEO location_code. */
  locationCode: number;
  name: string;
  /** Main language first. */
  languages: MarketLanguage[];
};

/** The locations and languages DataForSEO Labs supports, sorted by name. */
export const MARKETS: readonly MarketCountry[] = MARKET_ROWS.map(([country, locationCode, name, languages]) => ({
  country,
  locationCode,
  name,
  languages: languages.map(([code, languageName]) => ({ code, name: languageName })),
}));

const BY_COUNTRY = new Map(MARKETS.map((m) => [m.country, m]));

/**
 * A site with no market saved: United States / English, what every request
 * sent before sites had a market, so existing sites behave as they did.
 */
export const DEFAULT_MARKET = { country: "US", language: "en" } as const;

export type Market = {
  country: string;
  countryName: string;
  language: string;
  languageName: string;
  /** DataForSEO location_code. */
  locationCode: number;
  /** DataForSEO language_code. */
  languageCode: string;
  /** "Sweden · Swedish": shown next to results so the numbers say whose they are. */
  label: string;
  /** False when the site has no market saved and gets the default. */
  saved: boolean;
};

/** The fields a site stores. */
export type SiteMarketFields = {
  marketCountry?: string | null;
  marketLanguage?: string | null;
};

/** The country and language when DataForSEO supports the pair, otherwise null. */
export function findMarket(
  country: unknown,
  language: unknown
): { country: MarketCountry; language: MarketLanguage } | null {
  if (typeof country !== "string" || typeof language !== "string") return null;
  const c = BY_COUNTRY.get(country);
  const l = c?.languages.find((x) => x.code === language);
  return c && l ? { country: c, language: l } : null;
}

function build(country: MarketCountry, language: MarketLanguage, saved: boolean): Market {
  return {
    country: country.country,
    countryName: country.name,
    language: language.code,
    languageName: language.name,
    locationCode: country.locationCode,
    languageCode: language.code,
    label: `${country.name} · ${language.name}`,
    saved,
  };
}

/**
 * The market of a site. No market saved: the default. A saved pair that a
 * later DataForSEO list no longer has: the country with its main language, or
 * the default if the country is gone too. The label always names the market
 * actually sent, so a fallback is never hidden.
 */
export function resolveMarket(site: SiteMarketFields | null | undefined): Market {
  const saved = Boolean(site?.marketCountry || site?.marketLanguage);
  const exact = findMarket(site?.marketCountry, site?.marketLanguage);
  if (exact) return build(exact.country, exact.language, saved);

  const country = site?.marketCountry ? BY_COUNTRY.get(site.marketCountry) : undefined;
  if (country) return build(country, country.languages[0], saved);

  const fallback = findMarket(DEFAULT_MARKET.country, DEFAULT_MARKET.language);
  if (!fallback) throw new Error("The default market is missing from the DataForSEO market list");
  return build(fallback.country, fallback.language, saved);
}

/** What an API response tells the page about the market its numbers are for. */
export type MarketSummary = Pick<Market, "label" | "country" | "language">;

export function marketSummary(market: Market): MarketSummary {
  return { label: market.label, country: market.country, language: market.language };
}

/** The two request fields DataForSEO reads the market from. */
export type DataForSeoMarket = Pick<Market, "locationCode" | "languageCode">;

export function marketRequestFields(market: DataForSeoMarket): {
  location_code: number;
  language_code: string;
} {
  return { location_code: market.locationCode, language_code: market.languageCode };
}
