import type { ReactNode } from "react";
import type { TagSummary } from "@/lib/crawler/tag-summary";

/** Most schema types listed by name; the rest are counted in one line. */
const MAX_TYPES = 8;

/**
 * What the crawl found in the structured data and social tags of the pages
 * that count (fetched and indexable). Each count links to the pages or the
 * issues behind it. `hrefs` are built by the crawl page.
 */
export function TagsPanels({
  summary,
  hrefs,
}: {
  summary: TagSummary;
  hrefs: { pages: (filter: string) => string; issues: (type: string) => string };
}) {
  if (!summary.checked) {
    return (
      <section className="panel flex flex-col gap-2.5 px-5 py-[18px]">
        <h2 className="text-[15px] leading-5 font-semibold">Structured data and social tags</h2>
        <p className="text-[13px] text-muted-foreground">
          This crawl ran before structured data and social tags were read. Run a new crawl to see them.
        </p>
      </section>
    );
  }

  const { structuredData: sd, social } = summary;
  const types = sd.byType.slice(0, MAX_TYPES);
  const moreTypes = sd.byType.length - types.length;

  return (
    <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
      <section className="panel flex flex-col gap-2.5 px-5 py-[18px]" aria-labelledby="structured-data-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="structured-data-heading" className="text-[15px] leading-5 font-semibold">
            Structured data
          </h2>
          <span className="mono-label text-[11px] text-muted-foreground">
            {sd.withSchema} of {plural(summary.pages, "page")} with schema
          </span>
        </div>
        <Fact label="Home page: Organization or WebSite">
          {sd.homeHasIdentity === null ? (
            <span className="text-muted-foreground">not crawled</span>
          ) : sd.homeHasIdentity ? (
            "found"
          ) : (
            <a href={hrefs.issues("MISSING_SITE_SCHEMA")} className="text-link">
              missing
            </a>
          )}
        </Fact>
        <Fact label="Pages without schema">
          <Count n={sd.withoutSchema} href={hrefs.pages("no_schema")} />
        </Fact>
        <Fact label="Invalid JSON-LD">
          <Count n={sd.invalidJsonLd} href={hrefs.issues("INVALID_JSON_LD")} />
        </Fact>
        <Fact label="Schema missing required basics">
          <Count n={sd.incompleteSchema} href={hrefs.issues("INCOMPLETE_SCHEMA")} />
        </Fact>
        {types.length > 0 && (
          <div className="flex flex-col gap-1.5 border-t border-border-soft pt-2.5">
            <h3 className="text-caption text-muted-foreground">Pages by schema type</h3>
            <ul className="flex flex-col gap-1 text-[13px]">
              {types.map((t) => (
                <li key={t.type} className="flex justify-between gap-3">
                  <span className="font-data text-[12px] text-text-strong">{t.type}</span>
                  <span className="font-data text-text-strong">{t.pages}</span>
                </li>
              ))}
            </ul>
            {moreTypes > 0 && (
              <p className="text-caption text-muted-foreground">and {plural(moreTypes, "more type")}</p>
            )}
          </div>
        )}
      </section>

      <section className="panel flex flex-col gap-2.5 px-5 py-[18px]" aria-labelledby="social-tags-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="social-tags-heading" className="text-[15px] leading-5 font-semibold">
            Social tags
          </h2>
          <span className="mono-label text-[11px] text-muted-foreground">Link previews, not scored</span>
        </div>
        <Fact label="Pages missing Open Graph tags">
          <Count n={social.missingOg} href={hrefs.pages("missing_og")} />
        </Fact>
        <Fact label="No og:title" indent>
          <Count n={social.missingOgTitle} />
        </Fact>
        <Fact label="No og:description" indent>
          <Count n={social.missingOgDescription} />
        </Fact>
        <Fact label="No og:image" indent>
          <Count n={social.missingOgImage} />
        </Fact>
        <Fact label="og:image not usable">
          <Count n={social.brokenOgImage} href={hrefs.issues("INVALID_OG_IMAGE")} />
        </Fact>
        <Fact label="No twitter:card">
          <Count n={social.missingTwitterCard} href={hrefs.issues("MISSING_TWITTER_CARD")} />
        </Fact>
        {social.ogImageNotChecked > 0 && (
          <p className="text-caption text-muted-foreground">
            The og:image of {plural(social.ogImageNotChecked, "page")} was not requested: robots.txt, the crawl&apos;s
            time limit or the per-crawl image limit.
          </p>
        )}
        <p className="text-caption text-muted-foreground">
          Chat apps and social networks build link previews from these tags. They do not count toward the health
          score.
        </p>
      </section>
    </div>
  );
}

function Fact({ label, indent, children }: { label: string; indent?: boolean; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 text-[13px]">
      <span className={indent ? "pl-3 text-muted-foreground" : undefined}>{label}</span>
      <span className="font-data whitespace-nowrap text-text-strong">{children}</span>
    </div>
  );
}

/** A count; a link to what it counts when there is something to see. */
function Count({ n, href }: { n: number; href?: string }) {
  if (n === 0 || !href) return <>{n}</>;
  return (
    <a href={href} className="text-link">
      {n}
    </a>
  );
}

function plural(n: number, noun: string) {
  return `${n} ${n === 1 ? noun : `${noun}s`}`;
}
