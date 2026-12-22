# The Cilo MCP tools: what to ask and how to read the answers

The excerpts below are real answers of the server, shortened with `…` and wrapped. Item names in them are
illustrations: the catalog changes, so search for your own.

## The tools

| Tool                                         | Ask it for                                                                                                                                                                                                                                                                             | Size of the answer                                                                                                               |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `components_list`                            | no arguments: the map (families with counts and defaults, topics, every Cilo component with all its parts, palettes; pro families only when the call sends a key). With `query`, `family`, `topic`, `role`, `kind`, `category`, `tier`, `type`, `limit`: matching items, one line each | the map a few thousand characters, over twice that with pro listed; about 2k per 5 lines; a whole large family tens of thousands |
| `component_get`                              | one item's header (`Placement:`, `Import:`, stock components, npm packages) and its source; needs `variant: "base"`; `style` is the project's style without the `base-` prefix; `includeDependencies: false` sends the item's own files only                                           | a few thousand to tens of thousands, capped near 60k; the header is the first ~15 lines                                          |
| `component_dependencies`                     | the same `Placement:`, `Import:`, topics and uses lines as `component_get`, plus the npm packages, stock components, CSS variables, every registry item it pulls in and the install target paths; no source                                                                            | about 1k: the cheapest way to judge a finalist                                                                                   |
| `component_install`                          | the checklist that installs a set of names (up to 50): setup the first time, the CLI commands, file checks, install notes, an import line per item                                                                                                                                     | a few thousand                                                                                                                   |
| `documentation_get`                          | the docs: no arguments lists every page with its sections and size; `page`, `component` (a Cilo component: a core opens its manual, a part's name the section that documents it), `section`                                                                                            | a section 1–3k; a manual's size is in the listing and near the top of its answer                                                 |
| `styles_list`, `variants_list`, `tiers_list` | the style names, the variant (`base`), how many items each tier shows you                                                                                                                                                                                                              | tiny                                                                                                                             |

Every tool call counts against a keyless or free-key daily allowance (50 calls per address when this was written;
`tiers_list` states the current one, and a key with pro access is exempt). Listing tools and direct registry
downloads do not count; an argument error still costs a call.

## Searching

`query` ranks the items that answer **every** word; when none does, it returns the closest and says how many words
matched, so a long query gives looser results. Write two to four words: what the thing is, plus the one behavior
that matters. Put the rest in filters, which narrow without that cost.

```
components_list({ query: "date range picker presets", limit: 6 })
components_list({ query: "kpi", topic: "dashboard", limit: 6 })
components_list({ query: "table status filter", limit: 6 })
components_list({ family: "chart", query: "area", limit: 6 })   // search inside one family
components_list({ query: "settings", role: "panel", tier: "public", limit: 8 })
components_list({ query: "b-select-8 b-chart-1" })      // two or more exact names return exactly those
```

- Words also match aliases, topics and page words: `navbar` finds navigation menus, `faq` accordions, `kpi` metric
  cards, `wizard` the onboarding topic, `drag` items whose code drags. Plurals and singulars match each other.
- `role`: `page` (a whole frame, shown as `app shell` in a line), `section` (a full-width band; the catalog holds
  very few), `panel` (a box for a grid cell), `inline` (a control in flow), `overlay` (a trigger and its popup).
  `topic`: what it is for; a wrong topic name is refused with the full list. `limit` goes up to 100; there is no
  paging.
- A `role`, `topic`, `kind` or `category` filter without a query is not ranked by fit: it returns `limit` items
  (20 by default), free ones first, plus a `By family:` line. Treat the lines as a sample: pick a family from that
  line and search inside it with `family` plus `query`. `family` alone lists the whole family; `tier` alone returns
  the map. A query word that is a family name ranks that family first and still lists other items; pass `family`
  to stay inside it.
- When the call sends a key, pro lines mix in with free ones. When the user wants only free items, add
  `tier: "public"`; to see pro in a filter list, add `tier: "pro"`.
- Cilo components and every part are named in the map, so the map already answers `kind: "component"` (the MCP's
  kind for a Cilo component's core or part).
- A frame for an app screen: with pro access `components_list({ role: "page", tier: "pro", limit: 8 })` and its
  `By family:` line; without it, the free sidebar family (`family: "sidebar", query: "<its navigation feature>"`).
- Some regions often have no item (a hero, testimonials, a logo cloud, a closing call-to-action band, a footer, a
  page header): one search each; look-alikes ("hero" finds an app shell) mean the region is built from stock
  components ([recipes.md](recipes.md) "Landing page").

## Reading a search line

```
Top 5 of 88 matches for "revenue chart", best first:

- b-chart-31 (registry:block, variant=base, panel, w-full max-w-xs) — Sparkline Stat: A small revenue stat card:
  the total of daily revenue, a badge with the signed change against the prior period, an axis-less sparkline, …
  | topics: dashboard, charts | uses: chart | aliases: sparkline, spark-chart, sparkline-stat
- b-chart-1 (registry:block, variant=base, panel) — Chart Demo: An interactive bar chart in a card: the header's
  totals switch between the desktop and mobile series, with a date tooltip. | topics: charts, dashboard | uses:
  chart | … | recommended default of family "chart" (45 item(s)) — pick a different one if a specific variant is named
…
83 more. Narrow the query, raise limit, or list a family (family: "chart").
```

Each line: the name, the type, a `pro` flag when it is pro, the placement role, the outer width it sets on itself,
title and description, topics, `uses` (what the code does beyond rendering: `chart`, `data-table`, `drag`,
`keyboard`, `ai-chat`, `live`, …), aliases, the shadcn docs example it ports, and a default note.

Read the descriptions, not the rank. For "revenue for the last 12 months" the first line is a stat tile and the
second a bar chart of two device series: neither is the line or area chart over months the request describes.
Search again with the shape ("area chart", or `family: "chart"` with `query: "area"`), then choose.

When words find nothing, the answer says so. All three shapes mean the request has no direct match:

```
No registry items match "xyzzy". Call components_list with no arguments for the family map.

Top 2 of 150 matches for "nonsense words xyzzy", best first:
(no item mentions "nonsense", "xyzzy"; matched on the rest)

No item matches every word of "<q>"; the closest, best first (matched 2 of 3 words):
```

## Reading an item

Judge a finalist with `component_dependencies` (about 1k characters). Call `component_get` only when you need
the source: the shape of a `data` type, the constants you will replace, or the fields of a markup block (below).
After the install, reading the installed file is cheaper still.

```
component_dependencies({ name: "multi-select", variant: "base" })

b-select-8 (registry:block, tier=public, variant=base)
Requested as "multi-select" — resolved to "b-select-8"; use that name from now on.
Placement: inline — a control or small element that sits in flow; outer width `w-64` (a preview size: drop or
widen it to fill its place in a page).
Import: { MultiSelect } from "@/components/cilo/b-select-8" (once installed) — takes no props: its content is in
ITEMS — replace it there with the user's.
Topics: selection, forms.
Registry items needed (1, including "b-select-8" itself):
  - b-select-8 (public)
npm dependencies to install: (none)
Stock shadcn primitives it builds on (installed in the project's own style, never by Cilo): npx shadcn@latest add select
Install target paths:
  - @components/cilo/b-select-8.tsx
```

- `Placement:` is the slot the item was made for; a width there is a preview size.
- `Import:` says how content gets in:
  - "takes no props: its content is in ITEMS" → edit that constant in the installed file.
  - "pass its content as `data` (type <Name>Data, exported beside it)" → leave the file as installed and pass your
    object typed with that type.
  - "its content is passed as children" → the block is a frame: leave it as installed and put your content
    between its tags.
  - "takes no props: its content is written in its markup" → no constant holds it: the labels, fields and links
    sit in the JSX, and you replace them there. When those fields decide whether it fits (a sign-in card's inputs,
    a form's rows), read it before choosing: `component_get({ name, variant: "base", includeDependencies: false })`.
  - Seams (`onOpen`, a controlled `open` with `onOpenChange`, other callbacks) are listed after the content entry.
- The header tells the content entry but not the shape of a `data` type: for that, read the source
  (`component_get` with `includeDependencies: false`, or the installed file) as far as the type definitions.
- An item larger than the answer's limit is named with its size instead of sent; install it and read the file.
  With no shell, an answer that leaves any file out means that item cannot be added: write none of its files and
  choose another item or stock components. Pro source needs collection access (Free and pro, below).

## Components

A Cilo component is a core plus parts (`<component>-<part>`), some of them hooks, installed under
`components/cilo/<component>/` (shadcn's stock components come from shadcn by bare name); the map names every
core and part. Install the core and the parts the region needs; a part brings its core. Before wiring them read
the whole manual once: `documentation_get({ component: "<component>" })`. Near its top it gives the section count and
size. A manual longer than one answer holds lists what it left out in a `Left out (…)` line, after the contents
list and before the text; ask for those sections with `section`. A part's name opens the section that documents it,
ending with the call for the whole manual: use it to look a part up again, after the whole read. If
`documentation_get` has no manual for a component, say so and read the installed files.

## Installing

```
component_install({ names: ["<block>", "<component>-<part>"], variant: "base", projectReady: true })
```

One call for the whole page, after every name is confirmed: one unknown name fails the whole call. The answer is
a checklist: the dry run, how to treat each `overwrite` line, the install, the files to check, install notes (what
the app must add, a package upgrade) and one import line per item:

```
import { CardDemo } from "@/components/cilo/b-card-1";
import { DataTablePagination } from "@/components/cilo/data-table/data-table-pagination";  // library code, used
as it is; takes table, pageSizes, className; also exports paginationFeatures, manualPaginationFeatures
```

Use those paths as printed. A block with no note holds its content in its markup. Without `projectReady` the
answer starts with the one-time setup: the shadcn `init` command for a project that is not a working shadcn project
yet, the `components.json` registry entries (`@cilo` with no header; `@cilo-pro`, its URL ending in `?tier=pro`,
with `Authorization: Bearer ${CILO_TOKEN}` when pro items are in the call) and a palette line; whether the project
takes a palette is your own check of its global CSS (SKILL.md, step 0), not this line. With `projectReady` and pro
items in the call, the answer says to add the `@cilo-pro` entry if the project has none. Whenever pro items are in
the call, its first line asks for `CILO_TOKEN` in the project's ignored `.env.local`.

## Free and pro

- Free items install through `@cilo` with no key. Pro items (`pb-`, flagged `pro`) install only through
  `@cilo-pro`, which sends the user's key from `CILO_TOKEN` in the ignored `.env.local`.
- The MCP lists pro items to any call that sends an accepted Cilo integration key. A call without one sees free
  items only, and every answer that could hold pro says this call sent no key (the texts are in
  [errors.md](errors.md) "Searching"); read each as "pro unknown", never as "no such item".
- A keyless search that finds something shows free lines with no such note. Report that region as found among free
  items only, with pro unchecked, rather than as a region Cilo cannot cover.
- A listed pro line shows the item exists, not that the user may use it: reading and installing it need access to
  its collection, and without that access both are refused (the `Permission denied` row in
  [errors.md](errors.md); SKILL.md rule 7).
- The MCP takes the same Cilo integration key the project keeps as `CILO_TOKEN`; the MCP client sends it as
  `Authorization: Bearer <key>` from its own settings, so a "not listed" answer does not prove the user has no key.
  What to ask the user for: SKILL.md rule 7.

## A worked budget: "a dashboard with KPIs, a revenue chart and recent orders"

1. `components_list()` → families, topics, Cilo components with their parts (once per session).
2. The frame: `components_list({ role: "page", tier: "pro", limit: 8 })` with pro access, else
   `components_list({ family: "sidebar", query: "app", limit: 6 })`.
3. `components_list({ query: "kpi", topic: "dashboard", limit: 6 })`.
4. `components_list({ query: "area chart", limit: 6 })`.
5. `components_list({ query: "table filter pagination", limit: 6 })`, or the table component from the map for
   the user's own rows.
6. `component_dependencies` on each finalist whose line leaves the content entry unclear.
7. `documentation_get({ component: "<the table component>" })` once, before wiring it.
8. One `component_install`.

About ten calls and 40 to 50k characters for the whole page (25 to 30k when the manual is already known and read
by `section`). The same page read the naive way (whole families, `component_get` on every candidate) costs over
150k.
