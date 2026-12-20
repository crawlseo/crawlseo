# @crawlseo/mcp

An MCP server for your crawlseo data in Claude, Cursor and other MCP clients.

[crawlseo](https://github.com/crawlseo/crawlseo) is open-source, self-hosted SEO and AI visibility monitoring. This package lets an AI assistant read your sites' Google Search Console data, crawl issues, structured data and social tags, index status, Core Web Vitals and SEO opportunities, through 16 read-only tools.

Hosted version with AI answer tracking: [crawlseo.cloud](https://crawlseo.cloud/?utm_source=oss&utm_medium=npm).

**Read-only.** Every tool reads through your crawlseo instance's API (`/api/v1`) with an access key, and only sends GET requests. No tool writes, queues or triggers anything: there is no tool to start a crawl or a sync. The server never connects to a database, and the key sees the sites of its own account only.

## Get a key

In crawlseo, open **Settings > MCP**, turn MCP on, and create a key. The key is shown once; copy it then. Revoke it there when you no longer need it.

## Claude Code

Over stdio, against your own instance:

```bash
claude mcp add crawlseo -e CRAWLSEO_URL=http://localhost:3000 -e CRAWLSEO_API_KEY=<key> -- npx -y @crawlseo/mcp
```

A crawlseo instance also serves MCP itself at `/mcp`, so you may not need this package at all:

```bash
claude mcp add --transport http crawlseo https://seo.example.com/mcp --header "Authorization: Bearer <key>"
```

## Other MCP clients

Clients such as Claude Desktop and Cursor take a JSON config like this one:

```json
{
  "mcpServers": {
    "crawlseo": {
      "command": "npx",
      "args": ["-y", "@crawlseo/mcp"],
      "env": { "CRAWLSEO_URL": "http://localhost:3000", "CRAWLSEO_API_KEY": "<key>" }
    }
  }
}
```

Over HTTP, a client needs to send the key as `Authorization: Bearer <key>`. There is no OAuth, so a client that only connects with OAuth cannot use it. Tested end to end with Claude Code.

## Environment

| Variable | Meaning |
|---|---|
| `CRAWLSEO_URL` | Your crawlseo instance (default `http://localhost:3000`) |
| `CRAWLSEO_API_KEY` | An access key from Settings > MCP (stdio mode) |

## HTTP mode

```bash
CRAWLSEO_URL=http://localhost:3000 npx -y @crawlseo/mcp --http --port 3333
```

Serves streamable HTTP on `http://127.0.0.1:3333/mcp` and a health check on `/health`. The server holds no key: each client sends its own as `Authorization: Bearer <key>`, and a request without a key, or with a key the instance refuses, gets 401 (403 while MCP is off for that account). `--host` changes the address it listens on (default `127.0.0.1`).

## Tools

| Tool | What it reads |
|---|---|
| `list_sites` | Your sites with their IDs, Search Console and Bing Webmaster properties |
| `get_site_overview` | Clicks, impressions, position and CTR over 28 days against the 28 before, the latest crawl and vitals |
| `get_keywords` | Top Search Console queries, for the last N days or a date range |
| `get_pages` | Top pages, for the last N days or a date range |
| `get_traffic` | Daily clicks and impressions, for the last N days or a date range |
| `list_crawls` | The latest crawls with status, pages, issues and health score |
| `get_crawl_issues` | Issues of a crawl (the latest completed one by default), by severity or type |
| `get_vitals` | Core Web Vitals reports: performance score, LCP, CLS, INP, TTFB |
| `get_opportunities` | Striking distance, low CTR, content decay and cannibalization |
| `get_bing_traffic` | Bing daily clicks, impressions and pages crawled, with Bing's indexed-page and crawl-error counts per day |
| `get_bing_keywords` | Top Bing queries, summed over the weeks that end in the period (Bing reports by week) |
| `get_bing_pages` | Top pages in Bing, summed the same way |
| `get_saved_keywords` | Your saved keywords with their notes and Search Console totals, for the last N days or a date range |
| `inspect_url` | Google's URL Inspection of one page, asked of Google live: verdict and coverage, last crawl, fetch and robots.txt state, canonicals, sitemaps and referring pages |
| `get_index_status` | Which pages are on Google and which are not, from the instance's stored scheduled checks: reason, last Google crawl, since when, and recent changes. Asks Google nothing; `inspect_url` is the live check |
| `get_page_tags` | Structured data and social tags of a crawl's pages: schema types, invalid or incomplete JSON-LD, missing Open Graph tags, broken `og:image`, `twitter:card`, with a summary and filters such as `no_schema` or `missing_og_image` |

## License

MIT
