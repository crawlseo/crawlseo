# CrawlSEO Development Guide

## Quick Start

### Prerequisites
- Node.js 20+
- Docker & Docker Compose (for PostgreSQL)
- Google OAuth credentials (from Google Cloud Console)

### Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/crawlseo/crawlseo.git
   cd crawlseo
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up environment variables**
   ```bash
   cp .env.example .env.local
   # Edit .env.local with your Google OAuth credentials
   ```

4. **Start the database**
   ```bash
   docker compose up -d db
   ```

5. **Initialize the database**
   ```bash
   npx prisma migrate dev
   # This applies the migrations and generates Prisma Client
   ```

6. **Start the development server**
   ```bash
   npm run dev
   ```

   The app will be available at `http://localhost:3000`

7. **Log in**
   - Click "Sign in with Google"
   - Use your Google account with access to Google Search Console

## Project Structure

```
app/                        # Next.js App Router
├── (auth)/                 # Login page
├── (dashboard)/            # Main app pages
├── api/                    # API routes, /api/v1 included
└── mcp/                    # The /mcp endpoint
components/
├── ui/                     # Shared components (docs/design/system.md)
├── icons/                  # Icons
├── layout/                 # Sidebar, mobile menu, user menu
└── sites/, dashboard/, …   # Components of single pages
lib/
├── db.ts                   # Prisma Client
├── google/, bing/          # Search Console, PageSpeed and Bing clients
├── crawler/                # Site crawler
├── jobs/                   # Job queue and schedule
├── workers/                # What the jobs do
└── alerts/                 # Alert logic
worker/                     # The worker process
extensions/                 # Where a fork plugs in its own code
prisma/                     # Schema and migrations
e2e/                        # Browser tests
packages/
└── mcp/                    # @crawlseo/mcp, the read-only MCP server (also behind /mcp)
```

## Available Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run start` - Start production server
- `npm run lint` - Run ESLint
- `npm run worker` - Run the worker process from source (reads `.env.local`; set `WORKER_MODE=worker`)
- `npm run seed:demo` - Add a sample site with data to the first user (sign in once before); `npm run seed:demo:clean` removes it
- `npm run build:worker` - Bundle the worker to `dist/worker.cjs` (the Docker image runs it as `worker.cjs`)
- `npm run mcp` - Run the MCP server from source over stdio (set `CRAWLSEO_URL` and `CRAWLSEO_API_KEY`)

## The MCP package

`packages/mcp` is `@crawlseo/mcp`: the MCP tools, the stdio and HTTP modes, and the streamable HTTP handler the app's `/mcp` route uses. It reads only through `/api/v1` and imports nothing from the app; `packages/mcp/src/tools.test.ts` checks that. It is not an npm workspace: it builds with the root `node_modules`, so run `npm ci` at the root first.

```bash
cd packages/mcp
npm pack          # runs the build (prepack), writes crawlseo-mcp-<version>.tgz
```

Publishing (a maintainer):

0. Register the `@crawlseo` org on npm before a release whose docs name `npx -y @crawlseo/mcp`, so nobody else can publish under that name and receive users' keys.
1. Set `version` in `packages/mcp/package.json` to the release version.
2. `npm ci` at the repository root, then in `packages/mcp`: `npm pack --dry-run` and check that the list is `LICENSE`, `README.md`, `dist/cli.js` and `package.json`.
3. `npm publish` in `packages/mcp` (`publishConfig.access` is `public`; npm asks for your one-time password when 2FA is on).
4. Check: `npx -y @crawlseo/mcp --version`.

## Database

### PostgreSQL Setup

The project uses PostgreSQL with Prisma ORM.

**Start PostgreSQL with Docker:**
```bash
docker compose up -d db
```

**View database:**
```bash
docker compose exec db psql -U crawlseo -d crawlseo
```

### Prisma Commands

- `npx prisma generate` - Generate Prisma Client
- `npx prisma migrate dev` - Create and apply migrations
- `npx prisma studio` - Open Prisma Studio (web UI for database)

## Environment Variables

Copy `.env.example` to `.env.local` and update:

| Variable | Required | Purpose |
|----------|----------|---------|
| DATABASE_URL | Yes | PostgreSQL connection string |
| NEXTAUTH_SECRET | Yes | Auth.js secret, also encrypts stored API keys and Google tokens (use `openssl rand -hex 32`) |
| GOOGLE_CLIENT_ID | Yes | Google OAuth client ID |
| GOOGLE_CLIENT_SECRET | Yes | Google OAuth client secret |
| NEXTAUTH_URL | No | NextAuth URL (auto-detected in dev) |

## Google OAuth Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project
3. Enable these APIs:
   - Google Search Console API (URL inspection is part of it)
   - PageSpeed Insights API, for Core Web Vitals
4. Create OAuth 2.0 credentials (Web application):
   - Authorized JavaScript origins: `http://localhost:3000`
   - Authorized redirect URIs: `http://localhost:3000/api/auth/callback/google`
5. Copy Client ID and Client Secret to `.env.local`

## Bing Webmaster Tools Setup

Bing is optional and free. It reports queries, pages and crawl statistics that
Search Console either anonymises or does not expose at all.

1. Sign in at [Bing Webmaster Tools](https://www.bing.com/webmasters) and verify
   the site.
2. **Settings → API Access → API Key → Generate**. One key covers every verified
   site on the account, and generating a new one invalidates the old.
3. In CrawlSEO, open **Settings** (the user menu at the bottom of the sidebar),
   then **Connections → Bing Webmaster Tools → Connect**, paste the key and
   save. The key is stored for your account and used by every site. **Test
   connection** calls `GetUserSites`, which costs nothing and needs no site; on
   a connected row it tests the saved key. **Replace** swaps the key and keeps
   the synced Bing data; **Disconnect** removes the key and that data.
4. In the site's **Site settings**, under **Bing Webmaster property**, pick the
   property for this site and sync.

The property URL often differs from the Search Console one (Bing may know
`https://example.com/` where Search Console knows `https://www.example.com/`),
so the two are stored separately.

Two things about Bing's data are worth knowing when reading the numbers:

- `GetQueryStats` and `GetPageStats` report **weekly** buckets ending on a
  Friday, and accept no date range: every call returns the full history. A
  window counts the buckets whose end date falls inside it, so its edges are
  approximate by up to six days. Site traffic and crawl stats are daily.
- In `GetCrawlStats`, only `CrawledPages` is a per-day count. The status fields
  are running snapshots of the URLs Bing knows in each state, so they are
  reported as a latest value plus its movement, never summed.

## Testing

### Manual Testing Checklist
- [ ] Login works with Google OAuth
- [ ] Can add a site from GSC properties
- [ ] Dashboard displays metrics
- [ ] Keywords table loads and sorts
- [ ] Site switcher works

### Run Tests
```bash
npm run test
```

Most database tests run against PGlite, an in-process Postgres, with the full
migration chain applied. The job claim test (`lib/jobs/claim.pg.test.ts`) needs
a real Postgres server with several connections, so it is skipped unless
`TEST_DATABASE_URL` points at a migrated database. CI provides one. Locally,
use a throwaway database, never your real one:

```bash
DATABASE_URL=postgresql://user:pass@localhost:5433/crawlseo_test npx prisma migrate deploy
TEST_DATABASE_URL=postgresql://user:pass@localhost:5433/crawlseo_test npx vitest run lib/jobs/claim.pg.test.ts
```

## Docker for Production

Build the image and run the full stack from it:
```bash
docker build -t crawlseo:local .
CRAWLSEO_IMAGE=crawlseo:local docker compose up -d
```

`docker-compose.yml` names a published image and has no build step, so `docker compose up --build` alone starts the last release, not your code. Compose reads `.env`, not `.env.local`.

This starts:
- Next.js app on port 3000
- The worker, which runs crawls, syncs and the schedule
- PostgreSQL on port 5432, on loopback only

## Troubleshooting

### Database connection failed
- Ensure PostgreSQL is running: `docker compose ps`
- Check DATABASE_URL in .env.local
- Verify credentials match docker-compose.yml

### Prisma Client not found
```bash
npx prisma generate
```

### Port 3000 already in use
```bash
lsof -i :3000
kill -9 <PID>
```

### OAuth not working
- Verify GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local
- Check redirect URIs in Google Console match NEXTAUTH_URL

## Architecture

### Authentication
- NextAuth.js with Google OAuth
- Stores access/refresh tokens in User model
- Middleware protects dashboard routes

### Background jobs
- Crawls, vitals checks, GSC and Bing syncs and alert evaluation run as jobs in a Postgres queue (`lib/jobs`, `Job` model)
- Job types are registered in `lib/jobs/handlers.ts`: each declares its class (LONG or SHORT), attempts and permanent errors
- `WORKER_MODE=inline` (the default) runs the queue in the app process; `npm run dev` does that too
- The worker process: `WORKER_MODE=worker npm run worker`, and `WORKER_MODE=off` for the app
- The scheduler (`lib/jobs/scheduler.ts`) runs in whichever process runs the queue, at most one pass per 10 minutes across processes

### Extending a fork
A fork or a custom deployment plugs in its own code from one file, `extensions/index.ts`, instead of editing shared files. Upstream never changes that file, so merges stay clean. `registerExtensions()` runs once per process: in the Next.js server (`instrumentation.ts`) and the worker. From there:
- `registerJobHandler` (`lib/jobs/handlers.ts`): a job type of its own
- `registerSchedule` (`lib/jobs/scheduler.ts`): when to queue it per site, on an interval or with an `isDue` rule. A schedule with a built-in type replaces the built-in one
- `registerScheduleFilter`: leave sites out of every schedule on a pass (if it throws, the pass schedules nothing)
- `registerSchedulerTask`: short upkeep, once per scheduler pass across processes, after the pass has queued its jobs (also with `SCHEDULER_ENABLED=false`); the pass stops waiting for a task after 30 s
- `setCrawlPolicy` (`lib/jobs/policy.ts`): whether a site may start a crawl now, for the crawl route and the scheduler alike
- `setSitePolicy` (`lib/site-policy.ts`): whether a user may add a site or point one at another domain or property, plus hooks after a site is added or deleted

### GSC Data
- Synced as a job
- Stored in Keyword and Page models
- Indexed by (siteId, date) for fast queries

### Crawler (Phase 2)
- Fetches and parses HTML with cheerio
- Follows internal links up to depth 10
- Respects robots.txt directives
- Stores issues in CrawlIssue model

### Core Web Vitals (Phase 3)
- Fetches via PageSpeed Insights API
- Checks top 10 pages by traffic
- Mobile and Desktop variants

### Alerts (Phase 4)
- Evaluated after each sync/crawl
- Channels: Email, Telegram, Webhook, Slack
- Cooldown: 24 hours between same alert type

## Contributing

1. Create a feature branch
2. Follow the existing code style (ESLint)
3. Test your changes
4. Submit a PR

## License

MIT
