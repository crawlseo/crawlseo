# Design system

One token set and one component per job, for every screen of crawlseo. Light only.

- Tokens: `app/globals.css` (the `@theme inline` block maps Tailwind utilities onto the raw values in `:root`).
- Components: `components/ui/`.
- Guards: `app/design-system.test.ts` (one button, no mono on buttons, no colour outside the theme, IconMCP icons at one size, one icon per nav item, a focus outline wherever `outline-none` is used, form fields on `--input`), `app/page-header.test.tsx` (the shared header on every dashboard page) and `app/theme.test.ts` (light only, fonts).
- The logo is in `docs/brand/`; colours and type are the tokens below.

## Tokens

### Surfaces

Back to front. The app background is tinted so that white panels and the white sidebar read as their own layers.

| Token | Utility | Value | Use |
|---|---|---|---|
| `--surface-app` | `bg-surface-app` (also `bg-background`) | `#F6F6F7` | The page behind everything |
| `--surface-sidebar` | `bg-surface-sidebar` (also `bg-sidebar`) | `#FFFFFF` | Sidebar and the mobile top bar, with a 1 px border |
| `--surface-panel` | `bg-surface-panel` (also `bg-card`) | `#FFFFFF` | Cards, tables, dialogs, inputs |
| `--surface-inset` | `bg-surface-inset` | `#F6F6F7` | A well inside a panel: code, a sub-tile, a table footer |
| `--surface-hover` | `bg-surface-hover` | `#F2F2F4` | Hover on rows, nav items, ghost and secondary buttons |
| `--surface-active` | `bg-surface-active` | `#ECECEF` | The open nav item |

### Borders

| Token | Utility | Value | Use |
|---|---|---|---|
| `--border-color` | `border-border` | `#E5E5E7` | Panel edges, table head |
| `--border-soft` | `border-border-soft`, `divide-border-soft` | `#EFEFF1` | Rows inside a panel |
| `--line-strong` | `border-line-strong` | `#D4D4D8` | Secondary buttons, dashed "nothing yet" tiles |
| `--input` | `border-input` | `#868D92` | Text fields, selects and textareas. 3.37:1 on white, 3.12:1 on `#F6F6F7`, 3.09:1 on `#F5F5F5`. On focus the border turns `brand-500` |

### Text

| Token | Utility | Value | Use |
|---|---|---|---|
| `--text-strong` | `text-text-strong` | `#0A0A0A` | Titles, values, labels of controls |
| `--text` | `text-text` (body default) | `#29363D` | Body text |
| `--text-muted` | `text-muted-foreground` | `#616C75` | Descriptions, captions, table heads. 4.97:1 on the app background |
| `--text-soft` | `text-text-soft` | `#8B9296` | Icons, decoration and the off state of a switch, not body text (3.2:1) |
| `--text-faint` | `text-text-faint` | `#AAB1B5` | Decorative marks only: empty-state icons, sort arrows. Never text: the dash of an empty cell or tile is `text-muted-foreground` |

### Brand and states

| Token | Utility | Use |
|---|---|---|
| `--button-primary` `#DE310B`, hover `#C71F07` | `bg-button-primary` | The primary button only. White label at 4.62:1 (hover 5.79:1) |
| `--brand-50` ... `--brand-950` | `bg-brand-50`, `text-brand-700`, ... | Highlights and the brand banner. Never for state |
| `--success` / `--success-bg` | `text-success`, `bg-success-bg` | Done, on, connected, passing |
| `--warning` `#92580A` / `--warning-bg` `#FFFBEB` | `text-warning`, `bg-warning-bg` | Needs a look. 5.19:1 on `#F2F2F4`, 5.59:1 on `--warning-bg` |
| `--danger` / `--danger-bg` | `text-danger`, `bg-danger-bg` | Failed, delete, wrong |
| `--line-strong` | `border-line-strong` (dashed) | Not measured: a dashed outline, never a fill |

### Type

Inter for everything you read. Geist Mono only for numbers, domains, URLs and code (`font-data`, tabular figures), and in uppercase only for small meta labels (`mono-label`).

| Utility | Size / line | Use |
|---|---|---|
| `text-meta` | 11 / 16 | Mono uppercase meta labels: "CRAWL 6 DEC · 24 PAGES" |
| `text-caption` | 12 / 18 | Pills, table heads, notes under a block |
| `text-small` | 13 / 20 | Table rows, card text, secondary buttons at `sm` |
| `text-body` | 14 / 22 | Body (the page default), buttons |
| `text-section` | 15 / 22 | Section and card titles, semibold |
| `text-title` | 18 / 26 | A sentence that carries a result ("19 of 20 pages are noindex.") |
| `text-page` | 24 / 32 | The page title, semibold |
| `text-stat` | 28 / 34 | A number in a Stat tile, in mono |

### Radius

| Utility | Value | Use |
|---|---|---|
| `rounded-sm` | 4 px | Checkboxes |
| `rounded-md` | 6 px | Buttons, inputs, pills, nav items |
| `rounded-lg` | 6 px | Insets inside a card |
| `rounded-xl` | 12 px | Cards, tables, Stat tiles |
| `rounded-3xl` | 16 px | Dialogs |

### Spacing and width

The Tailwind 4 px scale, plus named steps every page uses:

| Utility | Value | Use |
|---|---|---|
| `p-card` | 20 px | Padding inside a card |
| `gap-stack` | 12 px | Between items inside a card, between cards in a grid |
| `gap-section` | 24 px | Between sections of a page |
| `max-w-page` | 1200 px | The page column, centred by the shell |
| `max-w-narrow` | 820 px | A one-task page, such as a set-up form: `<Page width="narrow">` |
| `max-w-copy` | 760 px | The description under a title |

## Components

### Page and PageHeader (`page.tsx`, `page-header.tsx`)

Every page has the same header, never on some pages only: the title, one line of description, and on the right one fixed slot. The slot is a required prop, so a header without it does not compile, and it is one of two kinds:

| Slot | Pages | Shows |
|---|---|---|
| `{ kind: "period", days }` | All sites, Overview, Keywords, Saved keywords, Pages, Opportunities: their numbers depend on a date range | The period picker: 7 days, 28 days, 3 months. The choice is kept in a cookie (`lib/period.ts`), so it stays when moving between these pages; read it on the server with `getPeriod()` (`lib/period-server.ts`) |
| `{ kind: "as-of", date }` | Every other page: Crawl / Audit, Vitals, Alerts, research, AI & MCP, settings | "Data as of 6 Dec 2026", from `dataAsOf` (`lib/data-as-of.ts`); `date: null` says "No data yet". Pages read live on every load (Settings) pass today |

Under the title row, when a page has them: the meta line (mono, uppercase), a row such as filters, then the page's own buttons. Buttons never sit on the right: that place is the slot's. The shell centres the column at `max-w-page`; `Page` stacks sections with `gap-section`. `Section` is a titled block that is not itself a card (a grid of cards).

- Do: `<Page header={{ title, description, slot, actions }}>...</Page>`.
- Don't: set your own `max-w-[...]` on a page wrapper; the column is the shell's.
- Don't: write an `<h1>` by hand. `app/page-header.test.tsx` fails on one, and on a dashboard page that does not reach `PageHeader`.

### Button (`button.tsx`)

Exactly four variants and three sizes, Inter 500, sentence case, 6 px radius.

| Variant | Use |
|---|---|
| `primary` | The main action of a view. One per view |
| `secondary` | Every other action: white with a 1 px border |
| `ghost` | Quiet actions in toolbars, menus and rows |
| `danger` | Deletes or ends something |

Sizes: `sm` (32 px, in rows and cards), `md` (36 px, default), `lg` (40 px, the one big call to action of a page). `icon` makes it square; give it an `aria-label`.

- Do: style a link as a button with `buttonVariants({ variant, size })` on `<Link>`.
- Don't: uppercase, mono, letter-spacing or a hand-made button class. The guard test fails on `mono-button`, and on mono or uppercase classes on a button.
- Don't: two primaries side by side.

### Switch, SwitchLink, SwitchState, SegmentedControl (`switch.tsx`, `segmented-control.tsx`)

On/off is a switch, one choice of a few is a segmented control. Never a pair of pill buttons that say "on".

- `Switch`: changes now, with a label.
- `SwitchLink`: shows a state whose change happens on another page. Its `title` says where it goes.
- `SwitchState`: a state that cannot change from here.
- All three sit inline with their label, with no bordered box around each switch.
- `SegmentedControl`: one of a few, such as the period (7 days, 28 days, 3 months) or a table filter (All, Scored, noindex). Tones colour only the chosen segment.

### Card and Stat (`card.tsx`, `stat.tsx`)

- `Card`: white, 1 px border, 12 px radius, `p-card`. Variants: `default`, `inset` (a well inside a card), `dashed` (nothing yet, not measured). `padded={false}` for a card that holds a table edge to edge. `CardHeader` gives the title row; its `as` is `h2` for a section of the page and `h3` only for a block inside such a section, so headings never skip a level under the page `h1`.
- `Stat`: label, value in mono, optional line under it. `value={null}` is "nothing yet": a dashed tile with a dash.
- Do: a card per idea, cards in a grid with `gap-3`.
- Don't: nest a bordered card in a card; use `variant="inset"`.
- Don't: show a zero for something not measured. Use `Stat value={null}` or a `gap` pill.

### Table (`table.tsx`, `scroll-region.tsx`)

`Table`, `TableHead`, `TableBody`, `TableRow`, `TableHeaderCell`, `TableCell` (`numeric` right-aligns and sets mono), `TableFooter`. Where a table is built by hand (sortable heads in `data-table.tsx`), use `tableClasses` so it looks the same. Heads are Inter 12 px in sentence case.

Anything that scrolls sideways (a wide table, a command) sits in `ScrollRegion` with a `label` ("Pages table"). It is a named region, and a Tab stop while its content overflows, so the arrow keys scroll it. `Table` and `MetricTable` take the `label` and do this for you.

- Do: put a table in a `Card padded={false}` with a `CardHeader` above it.
- Don't: mono uppercase table heads; don't let a table widen the page (the scroll box handles it).
- Don't: write `overflow-x-auto` by hand; use `ScrollRegion`.

### Pill (`pill.tsx`)

A short state: Critical, Not measured, Done, Connected. Tones: `neutral`, `muted`, `success`, `warning`, `danger`, `brand`, `gap`. Inter 12 px in sentence case; numbers inside in `font-data`.

- Do: write the label in sentence case in the source.
- Don't: a pill as a button; don't build another badge with its own classes.

### EmptyState (`empty-state.tsx`)

A 32 px icon (default `circle-dashed`) or an illustration, a title, one sentence, at most one action (primary). `compact` inside a card or under a table.

### Banner (`banner.tsx`)

One line with an optional action. `strip` is the full-width form at the top of the shell. Tones `brand`, `info`, `warning`, `danger`. `role` is `status` by default; pass `role="alert"` for something that needs a look now (the site-wide noindex warning).

### Icons (`components/icons/`)

IconMCP only (https://iconmcp.com, original outline icons, MIT licence; the notice is in `components/icons/LICENSE`). No lucide: `app/design-system.test.ts` fails on a `lucide-react` import or dependency.

- **Vendored, typed.** Each icon is one file in `components/icons/`, named after its IconMCP name (`page-speed-gauge.tsx` exports `PageSpeedGaugeIcon`), exported from `components/icons/index.ts`. Import from `@/components/icons`. The app never calls iconmcp.com at runtime.
- **One wrapper.** Every icon renders through `Icon` (`icon.tsx`): the 16-unit viewBox, `currentColor`, round caps and joins, `aria-hidden` unless it gets an `aria-label`, `shrink-0`.
- **One size.** 16 px everywhere: nav, buttons, banners, table headers, inline status. 32 px (`size={32}`) only for the empty-state illustration. The type allows nothing else; no `size-*`, `h-*` or `w-*` classes on icons.
- **One stroke.** 1.25 px on screen at both sizes (the wrapper scales the stroke with the size).
- **Colour** comes from the text colour (`text-muted-foreground`, `text-warning`), never set on the icon.
- **Nav.** One icon per nav item, none repeated within the nav. The test checks the sidebar (`siteNavGroups` in `components/layout/sidebar-nav.tsx`): Workspace (the SEO screens), Research, Connect.
- **Pick by meaning.** Search IconMCP for what the icon should mean, not for a lucide name.

| Meaning | IconMCP icon |
|---|---|
| Close, dismiss | `close` |
| Loading | `loader-circle` (with `animate-spin`) |
| Warning | `alert` |
| Error | `alert-circle`, `x-circle` |
| Success | `circle-check` |
| Info | `info` |
| Open in a new tab | `external-link` |
| Empty state default | `circle-dashed` |

**Adding an icon.** With the IconMCP MCP server (`https://iconmcp.com/mcp`, no key): `search_icons` with the meaning, then `get_icon` with `format: "jsx"` and `size: 16`. Put the shapes inside `<Icon {...props}>` in a new file named after the icon, like the files already there, and add the export to `index.ts`. Keep the library defaults (stroke 1.25, radius 2); the wrapper sets the rest.

**Adding a shadcn component.** `components.json` still says `"iconLibrary": "lucide"`: shadcn has no IconMCP option, and without the key it falls back to lucide anyway. So `npx shadcn add ...` writes lucide imports. Before committing, replace them with the matching icons from `@/components/icons` (add any that are missing as above) and remove `lucide-react` if the CLI installed it. `app/design-system.test.ts` fails until you do.

### Focus

Keyboard focus is a 2 px `--ring` outline (`#C71F07`), 2 px outside the control. The browser default comes from `globals.css`. A control that sets its own drops the default and writes all five classes:

`outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`

`focus-visible:outline-solid` is not optional: in Tailwind 4, `outline-none` sets `--tw-outline-style: none`, and `outline-2` reads that variable, so without it the outline never shows. Text fields show focus as a `brand-500` border instead; menu items as a highlighted row. The guard test fails any class list with `outline-none` that does neither.

### Dialogs and page titles

- Dialogs use `dialog.tsx` (Base UI): modal, focus stays inside, Esc closes and focus returns to the button that opened it. A confirmation that replaces a button in place moves focus to its Cancel, and back on Cancel (`delete-site-button.tsx`).
- Every page sets a tab title; the root layout adds ` · crawlseo`. A page of one site uses `export const generateMetadata = siteMetadata("Keywords")` (`lib/page-title.ts`) for "Keywords · quilltab.app · crawlseo"; other pages export `metadata = { title }`.

## Do and don't, in short

| Do | Don't |
|---|---|
| Colours from tokens (`bg-surface-panel`, `text-muted-foreground`) | Hex, rgb, Tailwind palette (`bg-zinc-100`) or `bg-[#...]` in components |
| Mono for numbers, domains, URLs, code | Mono for words, buttons or pills |
| Uppercase mono for small meta labels only | Uppercase anywhere else |
| One primary button per view | A black solid button and an orange one on the same screen |
| A switch or segmented control for state | "On" as a button |
| IconMCP icons from `@/components/icons` at 16 px | lucide, emoji or glyphs as icons, or per-icon sizes |
| `Page` with the shared header, `width="narrow"` for a set-up page | A hand-made header or a page-level max width |
| "Not measured" as its own state | A zero for something not measured |
| `outline-none` with `focus-visible:outline-solid` and the rest of the focus classes | `outline-none` alone, or `outline-2` without `outline-solid` |
| `border-input` on every text field, select and textarea | `border-border` on a field: too faint to find it |

Two literals stay outside the theme because they cannot read a CSS variable: the viewport `themeColor` in `app/layout.tsx` and the manifest colours in `app/manifest.ts`. The guard test checks they equal `--surface-sidebar`.
