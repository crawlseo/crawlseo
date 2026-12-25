# Changelog

Notable changes per release. Releases before 0.3.3 are described on the
[releases page](https://github.com/crawlseo/crawlseo/releases).

## 0.4.1 (2026-12-29)

v0.4.1: Search Console numbers from Google's property totals, Google AI
Overviews and AI Mode data, hidden queries, index status history, structured
data and social tags in the crawl, and security updates.

**Upgrading.** Six additive migrations run when the container starts;
[Upgrade](README.md#upgrade) in the README has the steps, with a backup. The
first Search Console sync afterwards fetches 184 days of totals and 56 days of
detail; until it is done the cards show the old sums with a "Partial data"
note. New on the schedule: a daily index status check through Google's URL
Inspection API, up to 500 URLs a site a day
(`SCHEDULE_INDEX_STATUS_HOURS=0` turns it off). Every health score changes at
the next crawl, because it is counted in a new way (see Fixed). Most go up; a
small site with a warning on nearly every page goes down and can fall under
the 70 of the low crawl health alert.

### Added

- **Structured data and social tags.** The crawler reads every JSON-LD block
  (several per page and `@graph` included) and microdata types, plus
  `og:title`, `og:description`, `og:image` and `twitter:card`, on every page.
  Six new issue types: Invalid JSON-LD, No site schema (home page without
  Organization or WebSite) and Incomplete schema (a small rule list in
  `lib/crawler/schema-rules.ts`), all warnings; Missing OG tags, OG image not
  usable (not absolute, or not 200) and No twitter:card, all info and left out
  of the health score. Each distinct `og:image` is requested once per crawl,
  200 at most, respecting robots.txt and the crawl limits. The crawl page has
  Structured data and Social tags summaries, Schema and Social tags columns
  with a filter, and a filter by issue type. Read-only in
  `GET /api/v1/sites/{siteId}/crawls/{id}/pages` and the new MCP tool
  `get_page_tags`; `get_crawl_issues` and the issues endpoint take a `type`.
  When a crawl has more than 1,000 issues, the most severe are kept first.
  New columns on `AuditPage` and new `IssueType` values (migration
  `20261218000000_structured_data_social_tags`, additive).

- **Hidden (anonymised) queries.** How many clicks come from the queries
  Search Console keeps private, and where they land: an Overview card (share
  of clicks, hidden clicks, change against the period before, split by device
  and top countries), a sortable Hidden column on Pages and a line on
  Keywords. Exact figures: totals without the query dimension minus the sum
  of query rows, like with like. A period with a day whose query rows were
  not fetched in full says "Not available for this period". Each sync makes
  two extra requests (device-only and country-only rows). New columns on
  `GscDailyTotal` and `GscImport` and new tables `GscQuerySlice` and
  `GscDimensionTotal` (migration `20261217000000_gsc_hidden_queries`,
  additive). See [Hidden (anonymised) queries](README.md#hidden-anonymised-queries).
- **Google AI Overviews and AI Mode.** The Search Console API now reports
  Google's generative AI performance (`searchanalytics.query` with
  `"scope": "generativeAi"`). After each GSC sync a `gsc-ai-sync` job stores
  clicks and impressions per page and day for Search (AI Overviews and AI
  Mode) and Discover, plus Google's daily property totals. The first sync of
  a property backfills from 18 May 2026, later syncs refresh the last 28
  days. Pages has AI clicks and AI impressions columns, and the overview has
  a "Google AI Overviews and AI Mode" card with clicks, impressions and CTR
  for the selected period. Google gives no queries or positions for this
  data, and the Gemini app is not included. Same Google permission as before.
  New tables `AiSearchPage` and `AiSearchDaily` and a nullable
  `Site.aiSearchBackfilledFor` column (migration
  `20261210000000_gsc_generative_ai`, additive). See
  [Google AI data](README.md#google-ai-data).
- **crawlseo.cloud hints.** One muted line on the Google AI card links to
  crawlseo.cloud for answers from ChatGPT, Perplexity and Gemini, with
  empty-state wording before there is any AI data, and the server logs one
  info line about the hosted version at start. Links carry `utm_source`,
  `utm_medium` and `utm_campaign` only (the sidebar card's link already did):
  no request, no image, nothing reported. Each user can close the card line
  for good. `CRAWLSEO_HIDE_CLOUD_PROMO=true` removes every hint, the log line
  included; `CRAWLSEO_HIDE_CLOUD_HINT=true` removes only the Google AI card
  line. See [crawlseo.cloud hints](README.md#crawlseocloud-hints).
- **Per-site market for DataForSEO (#119).** Site settings has a Market
  section: a country and language from the list DataForSEO Labs supports,
  shipped in the repo (`lib/dataforseo/markets-data.ts`, regenerated with
  `scripts/gen-dataforseo-markets.mjs`). Keyword research and domain overview
  send the site's `location_code` and `language_code`, and the Autocomplete
  fallback asks in the same language and country. Results name the market
  they are for. Existing sites keep United States / English.
- **Index status history (#120).** For each site with a Search Console
  property, a daily `index-status` job inspects the URLs of the sitemap the
  latest crawl read (up to `INDEX_STATUS_DAILY_CAP`, default 500 a day,
  never-inspected URLs first) and keeps the latest state per URL plus a row
  for every change. Pages shows an Index status column (Indexed, Not indexed,
  Dropped out, Unknown, Not checked), a Last crawl column and a status filter.
  Read through `GET /api/v1/sites/{siteId}/index-status` and the MCP tool
  `get_index_status`. `SCHEDULE_INDEX_STATUS_HOURS=0` turns it off.
- **A crawlseo skill for Claude, Cursor and ChatGPT.** A text file,
  `skills/crawlseo/SKILL.md`, that makes your own assistant check whether AI
  search bots can read a site, write the questions its buyers ask, and sort
  the answers you collect by hand. It needs no crawlseo install and sends
  nothing to crawlseo.

### Fixed

- **Search Console numbers you can trust.** The clicks, impressions,
  position and CTR cards, the traffic chart and the `/api/v1` and MCP
  overview now read Google's property totals per day (dimensions `date`
  only) from a new `GscDailyTotal` table, instead of adding up Page rows
  that one 25,000-row request had cut short on larger sites. Page and
  keyword detail is fetched one day at a time with pagination; a day that
  reaches Google's 50,000 rows a day is marked truncated. Every sync leaves a
  `GscImport` record (range, status, counts). A row that cannot be saved no
  longer ends in "success": the sync says how many days it imported, how
  many were truncated, or which days it could not save and why, and a day
  is only replaced once its new rows are all in. A change is shown only when
  the period before is fully covered; otherwise the card says "No previous
  period yet" (or "New traffic" when that period was a verified zero), so a
  first sync no longer shows +100%. "Today" is resolved in Pacific time,
  Google's calendar for Search Console days, and the dashboard, chart, rank
  history and `/api/v1` all use the same ranges, ending on the last complete
  Google day; `/api/v1` keywords, pages and traffic add a `coverage` object.
  Search Console requests time out after 60 seconds and stop with the job.
  Migration `20261214000000_gsc_totals_coverage` is additive. The first sync
  after the upgrade backfills 184 days of totals and 56 days of detail;
  until then the cards show the old sums with a "Partial data" note.
- **The health score no longer depends on the size of the site.** It was 100
  minus points for every issue, so a site with a few hundred pages and one
  small thing on each got 0, and one with ten pages and the same problem got
  90. Now it is the share of pages without problems: a page with a critical
  issue counts as lost, one with a warning loses 3/8 and one with an info 1/8
  (only its most severe issue counts), and a missing robots.txt, sitemap or
  site schema takes 3 points each. The scores of earlier crawls stay as they
  are, and the low crawl health alert keeps its line at 70.
- **Broken pages are read once.** A page with thousands of tags that never
  close kept the parser busy for minutes, and the app with it when the worker
  runs inside the web server. It takes well under a second now, with the same
  findings. A crawl no longer keeps the source of every page in memory, reads
  at most 50 MB of a sitemap and lists at most 50 addresses on each page of a
  duplicate group.
- **A fresh install from source works as the README says.** The Prisma CLI did
  not read `.env.local`, so `npx prisma migrate dev` and `migrate deploy`
  stopped at "Environment variable not found: DATABASE_URL". It now reads
  `.env.local`, then `.env`, as the app does. `npm run worker` and
  `npm run seed:demo` read `.env.local` too, and the README command for a
  separate worker names it. Docker installs were not affected.
- **Alerts.** The traffic drop alert also fires when clicks fall to zero, and
  traffic and position alerts wait until there is a previous period to compare
  with. "Evaluate now" reports what fired (#125).
- **Backlinks.** Links found by the crawl are shown as outbound links, not as
  backlinks. Not connected, failed and empty each say so (#125).
- **Keyboard and contrast.** Focus outlines are visible again, a skip link and
  keyboard handling for the mobile menu, labels on every input, tables that
  scroll by keyboard, stronger colours for buttons, borders and warnings, and
  a title for every page (#121).

### Security

- **Next.js 16.5.1** closes the published advisories for 16.0.0 to 16.4.4
  (#127).
- **Auth.js** (`next-auth` 5.0.0-beta.32, `@auth/core` 0.41.3) closes the
  published advisories, among them auth checks that failed open on a provider
  configuration error (#128).
- **Library updates that close known security notices**, in the MCP server
  library, the mail library, the input validator and what they bring along.
  The `shadcn` command line tool is no longer installed with the app: it used
  one stylesheet of it, which now lives in `app/shadcn.css`, and 180 packages
  go with it.
- The MCP server refuses a tool call with more than 200 input values.
  `@crawlseo/mcp` asks for the updated libraries.
- `/api/health` no longer returns database error text, and `.dockerignore`
  keeps every `.env*` file out of an image you build yourself (#125).

## 0.4.0 (2026-12-08)

v0.4.0: new design system, IconMCP icons, consistent page header, llms.txt
check (#116), noindex count fix.

### Changed

- **New design system.** One token set in `app/globals.css`: a tinted app
  background with white panels, a type scale, named spacing steps and a
  centred 1200 px page column. `components/ui` has one component per job:
  buttons in four variants (primary, secondary, ghost, danger) and three
  sizes, in Inter and sentence case, plus card, stat tile, table, pill, empty
  state, banner, switch and segmented control. How to use them:
  [docs/design/system.md](docs/design/system.md).
- **IconMCP icons.** Icons come from [IconMCP](https://iconmcp.com) (MIT),
  vendored in `components/icons` and drawn through one wrapper at 16 px.
  `lucide-react` is removed. The sidebar shows one icon per item.
- **Consistent page header.** Every dashboard page has the same header: the
  title, one line of description and one slot on the right. Pages whose
  numbers depend on a date range (All sites, Overview, Keywords, Saved
  keywords, Pages, Opportunities) show a period picker (7 days, 28 days,
  3 months); the choice is kept in a cookie, so it stays when you move
  between them, and the CSV exports follow it. The other pages say "Data as
  of" the date of their newest data.
- `app/design-system.test.ts` and `app/page-header.test.tsx` fail on uppercase
  mono buttons, colours outside the theme, lucide imports, icons at other
  sizes and a dashboard page without the shared header.

### Added

- **llms.txt check** (#116). Each crawl checks `/llms.txt` and reports its
  state (found, missing, not reachable, not text) as an info item on the
  crawl page. It is never scored.
- **Inspect one URL through `/api/v1` and the MCP** (#112).
  `GET /api/v1/sites/{siteId}/url-inspection?url=` and the MCP tool
  `inspect_url` run a live Search Console URL Inspection for one URL of the
  site. Nothing is stored and no re-crawl is requested. Thanks to
  @rafaferreira.

### Fixed

- **noindex counts agree.** The crawled pages filter and the Internal links
  card counted a redirect that carried noindex, so the filter could say
  "noindex (20)" next to the warning's "19 of 20 pages are noindex". All of
  them now count the same pages: fetched (2xx) pages that say noindex.
- Period comparisons use the same number of days with data in both periods
  (#114). Thanks to @rafaferreira.

## 0.3.6 (2026-11-02)

### Added

- **Bing Webmaster data through `/api/v1` and the MCP** (#109).
  `GET /api/v1/sites/{siteId}/bing/traffic` returns Bing's daily clicks,
  impressions, pages crawled, indexed pages and crawl errors (`?days=` or
  `?startDate=&endDate=`). `.../bing/keywords` and `.../bing/pages` return
  the top queries and pages, summed over the weeks that end in the period
  (Bing reports by week), with `&limit=`. The MCP tools are
  `get_bing_traffic`, `get_bing_keywords` and `get_bing_pages`. Thanks to
  @rafaferreira.
- **Saved keywords through `/api/v1` and the MCP** (#110).
  `GET /api/v1/sites/{siteId}/saved-keywords` and the MCP tool
  `get_saved_keywords` return the saved keywords of a site, newest first,
  with their notes and their Search Console clicks, impressions, average
  position and CTR for the period (`?days=` or `?startDate=&endDate=`). A
  saved keyword with no Search Console data in the period has `null` clicks,
  impressions, position and CTR (shown as `-` in the MCP).
  Thanks to @rafaferreira.
- README: Telegram, Slack or Discord alerts through a webhook relay of your
  own, with a small Node example for Telegram. See
  [Alert webhooks](README.md#alert-webhooks).

## 0.3.5 (2026-10-26)

### Changed

- **noindex pages are crawled but not scored** (#105). A page with `noindex`
  or `none` in a `<meta name="robots">` or `<meta name="googlebot">` tag, or in
  the `X-Robots-Tag` header (for all crawlers or `googlebot:`), has no issues
  and does not count toward the health score, the issue counts or the content
  average, in the app, in `/api/v1` and in the MCP tools. Its links are still
  followed. Directives for other crawlers are ignored. A broken page is still
  reported as broken.

- Alerts are also checked after each crawl, so crawl alerts (low health, most
  pages noindex) fire without waiting for the next sync.
- README: the tagline says "Free and open source (MIT)." and the footer
  "Self-hosted SEO tools should be free and open source. Your data stays on
  your server."

### Added

- **Email alerts through your own SMTP server** (CRAW-58). Set `SMTP_HOST`,
  `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM`,
  and each user can turn on **Settings > Email alerts** with up to 5
  addresses and send a test. The same alerts that reach the webhook are
  emailed when they fire, in plain text and simple HTML with no tracking and
  no links except to your instance. Sending is best effort: a temporary failure
  (network error, timeout, SMTP 4xx) is retried, any failure is shown in
  Settings, and none blocks a crawl, sync or alert evaluation. The SMTP login stays in the environment and is never stored,
  returned, shown or logged. `ALERT_EMAILS_ENABLED=false` turns email off for
  the instance. See [Alert emails](README.md#alert-emails).
- **A warning when most pages are noindex** (#106). When at least 80% of a
  crawl's fetched (2xx) pages are noindex, the crawl page and the site
  overview say "<n> of <m> pages are noindex. If that is not intended, search
  engines will drop them." with a link to those pages, so a score of 100 with
  no issues no longer looks healthy. A new alert, **most pages are noindex**
  (`NOINDEX_SITEWIDE`), sends the same to the webhook and email. `/api/v1`
  crawl issues return it as `noindexWarning` (null otherwise), and the
  `get_crawl_issues` MCP tool prints it.
- The crawl page shows how many noindex pages a crawl found, and the crawled
  pages table marks them and can be filtered to them. `/api/v1` crawl issues
  and the `get_crawl_issues` MCP tool return the same count (`noindexPages`).
- **`@crawlseo/mcp` 0.3.5**: `get_crawl_issues` prints the noindex count and
  the site-wide noindex warning. Both fields are optional, so it still works
  against an older instance.

### Upgrading

- A migration adds `noindexSource` and `xRobotsTag` to the `AuditPage` table;
  it runs when the container starts. Crawls from before the upgrade keep
  their score; the next crawl applies the new rule.
- A migration adds `alertEmailTo` and `alertEmailEnabled` to the
  `UserSettings` table and the `NOINDEX_SITEWIDE` alert type. Sites that
  already have alerts get the new alert, on, at their next alert evaluation
  or when the Alerts page is opened.
- Email stays off until the operator sets `SMTP_HOST` and `SMTP_FROM` and a
  user turns it on in Settings. The only new outbound host is the SMTP
  server you set yourself.
- Alert email recipients are not verified. On an instance with open sign-up,
  any user can have your SMTP server send alert mail to an address they
  enter. If you allow open sign-up, see
  [Alert emails](README.md#alert-emails).

## 0.3.4

### Added

- **A read-only MCP server on your instance.** AI agents can read your own
  Search Console data, crawl issues, Core Web Vitals and opportunities from
  your crawlseo instance. Tested end to end with Claude Code. Nine tools, none
  of which writes, changes, queues or triggers anything. See
  [MCP](README.md#mcp).
- **Settings > MCP.** Turn MCP on or off for your account (off by default),
  create access keys (shown once, stored hashed) and revoke them, with the
  time each key was last used.
- **`/mcp` on the instance:** MCP over streamable HTTP with
  `Authorization: Bearer <key>`, and `/health`. A request without a key, with
  a wrong or revoked key, or while MCP is off is refused.
- **`@crawlseo/mcp`** (`packages/mcp`): the same MCP server as a package, over
  stdio with `CRAWLSEO_URL` and `CRAWLSEO_API_KEY`, or over HTTP with `--http`.
- **A read-only API, `/api/v1`,** that the MCP server reads through: the key
  in use, sites, overview, keywords, pages and traffic (last N days or a date
  range), crawls, crawl issues, vitals and opportunities. GET only, a key sees
  its own account's sites only, `API_RATE_LIMIT_PER_MINUTE` per key across
  `/mcp` and `/api/v1` (default 60).

### Changed

- The MCP server is read-only and no longer connects to the database: every
  tool reads through `/api/v1` with a key. `run_crawl` and `get_crawl_status`
  are removed; crawls start in the app or on the schedule. `list_crawls` is
  new; keywords, pages and traffic take a date range.

### Upgrading

- The migrations that run when the container starts create the `AccessKey`
  table and add `mcpEnabled` to the `UserSettings` table. Nothing to set.
- MCP stays off until you turn it on in Settings > MCP, and while it is off
  every key is refused.
- A setup that ran `mcp/server.ts` with `DATABASE_URL` stops working: turn
  MCP on, create a key, and connect again with one of the commands in
  [MCP](README.md#mcp).
- No new outbound hosts: the MCP talks only to your own instance.

## 0.3.3

### Added

- **Settings > Schedule.** Each user sets how often their sites are crawled and
  get a vitals check: the server default, off, or every 1, 3, 7, 14 or 28 days.
  The `SCHEDULE_*` variables stay the default, and a type the server turns off
  stays off for everyone. Scheduled crawls and vitals checks still need the
  worker (Docker); Vercel cron is unchanged.
- **Alert webhooks.** Settings > Alert webhook takes a URL of your own and a
  signing secret. Fired alerts are sent as a JSON POST signed with
  HMAC-SHA256 (`X-Crawlseo-Signature`), retried after about 1, 5, 25 and 60
  minutes when the endpoint is down, and an alert that keeps firing is sent at
  most once a day. Send test checks the endpoint before you save. See
  [Alert webhooks](README.md#alert-webhooks).
- `ALERT_WEBHOOKS_ENABLED=false` turns webhooks off for the instance, and
  `ALERT_WEBHOOK_ALLOW_PRIVATE=true` lets them reach private networks (for a
  receiver such as n8n next to crawlseo). By default webhooks go to public
  addresses only, through the crawler's SSRF guard.
- For forks: `enqueueJob(..., { unique: false })` queues a job outside the one
  active job per type and site rule, and `followUps` may return a job with a
  payload.

### Changed

- The Alerts page says when alerts are checked and links to the webhook
  setting. Evaluate now also queues webhook deliveries.

### Upgrading

- A new table, `UserSettings`, is created by the migration that runs when the
  container starts. Nothing to set: without any setting the schedule and
  alerts work as in 0.3.2.
- The webhook is the only new outbound request, and it goes only to the URL a
  user sets. See "Your data stays yours" in the README.
