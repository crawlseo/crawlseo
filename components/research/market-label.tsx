import { GlobeIcon } from "@/components/icons";
import { Pill } from "@/components/ui/pill";

/**
 * The market a set of DataForSEO numbers is for ("Sweden · Swedish"), shown
 * next to the results so nobody reads US numbers as their own market's.
 */
export function MarketLabel({ label }: { label: string }) {
  return (
    <Pill tone="neutral" title="DataForSEO market: country and language">
      <GlobeIcon aria-hidden />
      <span className="sr-only">Market: </span>
      <span data-market-label="">{label}</span>
    </Pill>
  );
}
