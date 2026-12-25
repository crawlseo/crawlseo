/** The absolute address of a page as Search Console names it, or a bare path put on the site's domain. */
export function pageHref(url: string, domain: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `https://${domain}${url.startsWith("/") ? "" : "/"}${url}`;
}

/**
 * What a table shows instead of each full address: the path. A page on another
 * host (a subdomain of a domain property) keeps its host, and addresses that
 * would read the same (http and https, www and not) stay whole, so no two
 * rows look alike.
 */
export function pageLabels(urls: string[], domain: string): Map<string, string> {
  const site = bareHost(domain);
  const labels = new Map(urls.map((url) => [url, shorten(url, domain, site)]));
  const seen = new Map<string, number>();
  for (const label of labels.values()) seen.set(label, (seen.get(label) ?? 0) + 1);
  for (const [url, label] of labels) {
    if (seen.get(label)! > 1) labels.set(url, pageHref(url, domain));
  }
  return labels;
}

function bareHost(host: string): string {
  return host.toLowerCase().replace(/^www\./, "");
}

/** Cut from the text itself, not from a parsed URL, which would re-encode the path. */
function shorten(url: string, domain: string, site: string): string {
  const [, host, rest] = pageHref(url, domain).match(/^https?:\/\/([^/?#]*)(.*)$/i)!;
  const path = rest.startsWith("/") ? rest : `/${rest}`;
  return bareHost(host) === site ? path : `${host}${path}`;
}
