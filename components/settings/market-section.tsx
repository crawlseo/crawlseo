"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircleIcon, SaveIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Pill } from "@/components/ui/pill";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MARKETS, findMarket } from "@/lib/dataforseo/market";

/**
 * Site settings > Market: the country and language DataForSEO is asked about
 * for this site. The list is the one DataForSEO Labs supports, shipped in the
 * repo (lib/dataforseo/markets-data.ts), so choosing costs no API call.
 */
export function MarketSection({
  siteId,
  country,
  language,
  saved,
}: {
  siteId: string;
  /** The resolved market: the saved one, or the default. */
  country: string;
  language: string;
  /** False while the site uses the default market. */
  saved: boolean;
}) {
  const router = useRouter();
  const [nextCountry, setNextCountry] = useState(country);
  const [nextLanguage, setNextLanguage] = useState(language);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const countryItems = useMemo(
    () => MARKETS.map((m) => ({ value: m.country, label: m.name })),
    []
  );
  const languages = MARKETS.find((m) => m.country === nextCountry)?.languages ?? [];
  const languageItems = languages.map((l) => ({ value: l.code, label: l.name }));
  const current = findMarket(country, language);
  const unchanged = nextCountry === country && nextLanguage === language && saved;

  function chooseCountry(value: string) {
    setNextCountry(value);
    setMessage(null);
    setError(null);
    // Keep the language when the new country has it, else its main language.
    const langs = MARKETS.find((m) => m.country === value)?.languages ?? [];
    if (!langs.some((l) => l.code === nextLanguage)) setNextLanguage(langs[0]?.code ?? "");
  }

  async function handleSave() {
    setError(null);
    setMessage(null);
    if (unchanged) {
      setMessage("This market is already saved.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/sites/${siteId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ market: { country: nextCountry, language: nextLanguage } }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to save");
      }
      const chosen = findMarket(nextCountry, nextLanguage);
      setMessage(
        chosen ? `Market saved: ${chosen.country.name} · ${chosen.language.name}.` : "Market saved."
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card id="market" aria-labelledby="market-heading" className="scroll-mt-6">
      <CardHeader
        as="h2"
        title={<span id="market-heading">Market</span>}
        description="Keyword research and domain overview ask DataForSEO about this country and language. Search volume, difficulty, CPC and organic traffic all depend on it."
        actions={
          current && (
            <Pill tone={saved ? "neutral" : "muted"}>
              {current.country.name} · {current.language.name}
              {!saved && " (default)"}
            </Pill>
          )
        }
      />

      <div className="grid gap-stack sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="market-country" className="text-small font-medium text-text-strong">
            Country
          </label>
          <Select
            items={countryItems}
            value={nextCountry}
            onValueChange={(value) => chooseCountry(String(value))}
          >
            <SelectTrigger id="market-country" className="w-full">
              <SelectValue placeholder="Choose a country" />
            </SelectTrigger>
            <SelectContent>
              {countryItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="market-language" className="text-small font-medium text-text-strong">
            Language
          </label>
          <Select
            items={languageItems}
            value={nextLanguage}
            onValueChange={(value) => {
              setNextLanguage(String(value));
              setMessage(null);
              setError(null);
            }}
            disabled={languageItems.length < 2}
          >
            <SelectTrigger id="market-language" className="w-full">
              <SelectValue placeholder="Choose a language" />
            </SelectTrigger>
            <SelectContent>
              {languageItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" variant="secondary" onClick={handleSave} disabled={saving || !nextLanguage}>
          {saving ? <LoaderCircleIcon className="animate-spin" aria-hidden /> : <SaveIcon aria-hidden />}
          Save market
        </Button>
        <p className="text-caption text-muted-foreground">
          {languageItems.length < 2
            ? "DataForSEO has one language for this country."
            : "Languages are the ones DataForSEO has for this country."}
        </p>
      </div>

      {message && <p className="text-caption text-success">{message}</p>}
      {error && <p className="text-caption text-danger">{error}</p>}
    </Card>
  );
}
