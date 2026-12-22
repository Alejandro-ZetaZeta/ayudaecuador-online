---
name: cilo
description: Use when the user mentions Cilo or @cilo / @cilo-pro items, when a Cilo install, a Cilo key or the Cilo MCP connection fails, when a Cilo project is to be started in an empty folder, or when they ask to build, extend or restyle a dashboard, settings or account page, form, table or list, onboarding wizard, app shell, docs page, landing page or any other screen in a shadcn project where the Cilo MCP tools are available. Builds pages, screens and UI sections from Cilo, a shadcn registry of ready blocks, Cilo components (each a core with parts and hooks) and palettes, finding every piece live through the Cilo MCP server and installing it with the shadcn CLI.
license: MIT
---

# Cilo: build interfaces from the registry

Cilo is a shadcn registry for Base UI projects. It holds **blocks** (a ready region with its content: some take
that content as one typed `data` prop, most keep it in named constants, the rest write it in their markup),
**components** (Cilo's own, each a core plus parts and hooks, for your own data, installed under
`components/cilo/<name>/`) and **palettes**. Every item is built on the project's own stock shadcn components,
which come from shadcn by bare name, and the shadcn CLI installs it into the project.

**The Cilo MCP server is the source of truth.** What exists, what an item does, how it takes its content, what it
depends on and how to install it come from the MCP tools in this session. Not from memory, not from an earlier
project, not from this skill: the catalog changes, and every item name in these files is an illustration only.
When a live answer (a name, a path, a command, an install note) differs from this skill, the answer wins; the
hard rules below still hold. Where an answer says icons follow `components.json` `iconLibrary`, it describes what
the CLI writes; the Keyline swap (rule 9) comes after it.

## Hard rules

1. **Ask the MCP, never remember.** Install or import only names an MCP answer printed in this session. When an
   answer lacks what you need (a prop, a state, a slot), say so in your report; never fill the gap with a guess.
   When the MCP is missing, failing or out of calls, say so first and stop the Cilo work: no search through the
   shadcn CLI, no names from memory ("Without the MCP" in [references/errors.md](references/errors.md)).
2. **Reuse before writing.** For each region of the page: a block that does the job, else a Cilo component (core,
   parts, hooks), else stock shadcn components, else your own markup, kept minimal and named as yours in the report.
3. **Install, never paste.** Items enter the project only through the command `component_install` returns.
   `component_get` is for reading a finalist; writing its files by hand is only for an environment with no shell,
   and only when the answer sent every file.
4. **Use the item's own API.** Feed content through its `data` prop and exported types, its seams (`children`,
   callbacks), the constants its Import line names, or the copy in its markup. Never rebuild beside it what it
   already does: sorting, filtering, paging, validation, a billing toggle, step navigation, an upload queue, a
   chart tooltip.
5. **Installed files stay as installed**, apart from targeted content edits (constants, copy, demo-only parts),
   optional props whose defaults keep today's output (content from the app, `children`, a callback), fitting
   the root width to its slot, and the Keyline icon swap (rule 9). Never rewrite a whole file or change the
   behavior it was chosen for. Anything beyond that is a fork, copied next to the page under a name of its own.
6. **Looks through the look layer.** Change how installed items look only through their props and variants, the
   palette, and a scoped `look.css` under `data-cilo-look` that targets `data-slot` hooks. No inline styles, no
   `!important`, no edited classes inside installed items, no hand-made lookalike of an item. In your own code
   stock components get their look from their variants; `className` there is for layout only.
7. **Pro stays pro.** A pro item (`pb-`, marked `pro` in answers) installs only through `@cilo-pro` with the
   user's own key. When the MCP shows no pro items but the project has a `CILO_TOKEN`, ask the user to add that
   same key to the MCP connection; when the MCP shows pro items but the project has no `CILO_TOKEN`, ask for it
   in the project's `.env.local`. Without access, say it is pro and offer the free route as it is, naming what it
   lacks; the missing behavior becomes your own code only on the user's word, built from stock components and
   reported as yours. Never reproduce a pro item by hand, from its description or from source text, never route
   around a refused install, and never print any part of a key.
8. **No new UI dependencies.** No other component library; npm packages arrive only with the items that need
   them, apart from `@keyline-icons/react` (rule 9) and app wiring a reference names (a theme switch the user
   asked for, a live AI route's model provider), listed in the report. An installed Cilo file keeps the import
   paths the CLI wrote, apart from its icon imports (rule 9).
   Which registry: Cilo when the user names it, an `@cilo` item, or the project already uses Cilo items; another
   registry the user names wins; when a request names none and the project offers others too, ask once.
9. **Cilo icons are Keyline.** Cilo blocks are drawn with Keyline (keylineicons.com, npm `@keyline-icons/react`,
   MIT). Whatever library `components.json` names in `iconLibrary`, the CLI writes that library's icons into a
   Cilo file. After every Cilo install, in the files that install created or updated and only there, swap each
   icon for the Keyline icon that draws the same thing, then typecheck. Install the package once, and tell the
   user once that Cilo icons are Keyline and that they can keep their own library instead; when they keep it,
   the swap is skipped from then on. Keyline is a strong recommendation, never an override: a project whose
   `iconLibrary` is not shadcn's default `lucide`, or whose Cilo files already carry another library, made its
   choice, and swaps only on the user's yes. Every icon you write into a Cilo file is Keyline too. Stock `components/ui`
   files stay as they are unless the user asks, and the old icon package stays installed. The procedure, the
   lookup and the checks: [references/icons.md](references/icons.md).
10. **Done means checked**: typecheck and build pass; lint passes on the files you wrote, and an error it reports
    inside an installed Cilo item is named in the report as the item's, never edited or disabled away; every
    Cilo item in the page came through the CLI.

## Workflow: a page, a screen or a section

**0. Project.** It must be a shadcn project on Base UI (`components.json` `"style": "base-<style>"`), React 19,
Tailwind v4. Look before anything else:

- **No `package.json`**: no project yet. When the folder holds only dotfiles and agent or editor config (`.git`,
  `.gitignore`, `.env*`, `.mcp.json`, `.claude/`, `.vscode/`, `.devcontainer/`…) and at most a `README.md` or
  `LICENSE`, start one here; when it holds anything else, it is someone's work: ask where the app should go. Ask the
  user once (Next.js unless they want another framework), then run
  `npx shadcn@latest init --base base --preset nova -t next -n <name> --no-monorepo`, `<name>` being the folder's
  name in lowercase letters, digits and hyphens (add `-app` when that is `app`, `components`, `lib`, `hooks` or
  `public`, the app's own folders). The CLI builds the app only in a new folder `<name>`, so move it up, safely:
  1. Before moving anything, list the names `<name>` and the folder both hold, hidden ones too. The folder's
     `README.md` and `LICENSE` win (drop the app's copies); `.gitignore` and `.git` follow the next steps; for any
     other shared name (`AGENTS.md`, `CLAUDE.md`, a `public/`…) stop and ask, having moved nothing.
  2. Append the lines of `<name>/.gitignore` that the folder's `.gitignore` lacks; never replace the file.
  3. Drop `<name>/.git` when the folder already is a git repository; otherwise move it up.
  4. Move the rest with `mv` that never overwrites (`mv -n`), never `cp` over a file.
  5. Remove `<name>` with `rmdir`, which fails if anything is left; never `rm -rf` it.
  6. Check that `git check-ignore -q .env.local` still holds (when there is a repository), then typecheck.

  The key in `.env.local`, the MCP connection and the session stay where they are. Another framework or style only
  on the user's word (`-t vite`, `-p lyra`).

- **A `package.json` without `components.json`**: ask, then `npx shadcn@latest init --base base --preset nova` in it.
- **A `components.json` whose style is not `base-…`**: a Radix or React Aria project, not supported. Tell the user and
  change nothing.

The first `component_install` answer without `projectReady` carries the one-time setup: add the registry entries
it prints. The palette is your own check of the global CSS, whatever the answer says: shadcn's init colors still
there, or the user picks a Cilo palette → `npx shadcn@latest add @cilo/<palette>` once; a project with colors of its
own keeps them. A palette replaces every color token in the app, so a look for one page never changes it.

**1. Brief, in three lines.** Who uses the page and what it is for; the one thing a visitor must do or understand
there; the focal point. Note the route and where real content and data come from.

**2. Regions.** List the page top to bottom: the frame (an app shell or a page container), the header, each
section or panel, the overlays its actions open, the states (loading, empty, error). For each region write what
it must do (sort, filter, toggle, upload, step…), what content it shows and where it sits (full width, a grid
cell, inline, an overlay). Controls and states with behavior of their own (a search field, a filter bar, an
empty or no-results state, a delete confirmation, a stat with its change) are regions too. When the page type
has a recipe in [references/recipes.md](references/recipes.md), start the region list and the queries from it.

**3. Discover.** Once per session `components_list()` with no arguments: the families, topics, Cilo components
with all their parts, palettes, and whether pro items are listed. Then per region one focused search: a `query` of
two to four words (what the thing is, plus the one behavior that matters) with `limit: 6`, narrowed by `role`, `topic`,
`tier` or `family`. Items that answer every word come first; when none does, the server returns the closest and
says how many words they matched, so a long query gives looser results, not more; a filter with no query is an
unranked sample. A region the whole frame covers needs no search. Keep at most three candidates per region.

**4. Read the finalists only.** `component_dependencies` (`variant: "base"`, about 1k characters) gives the
`Placement:` and `Import:` lines: what to import, how content gets in, its seams, stock components, npm packages.
`component_get` (a few thousand characters, more for large items) only when you need the source: the shape of a
`data` type or the constants to replace. How each Import wording reads, and when a markup block needs its source
before you choose: [references/mcp.md](references/mcp.md) "Reading an item". For a Cilo component, read its whole
manual once before wiring it, `documentation_get({ component: "<core>" })` (the argument keeps the name `component`); a
part's name opens only the section that documents it, ending with the whole-manual call.

**5. Choose** one item per region by the selection rules below. A region nothing fits is glue (stock components)
or your own code; write down why.

**6. Install.** One `component_install` with every chosen name (`variant: "base"`; `projectReady: true` once
`components.json` has the entries this call needs: `@cilo`, plus `@cilo-pro` when it holds a pro item). Do its
checklist as written, every name spelled out in the command: the dry run, the overwrite lines, the install,
the check that every file exists, each install note; then the Keyline swap
([references/icons.md](references/icons.md)). A failed install is fixed at its cause or reported, never replaced
by pasted source. Run no git command that changes the user's repository (commit, stage, stash, rm)
unless the user asks or the checklist's overwrite step needs it.

**7. Compose.** Write the page once: import each item by its Import line, give it the user's content, add only
layout glue, the states and the page metadata. Patterns and the rules your own glue follows ("Glue follows shadcn", "Forms",
"Accessibility") in [references/composition.md](references/composition.md); the rest of the page type's recipe (its pitfalls among
them) in [references/recipes.md](references/recipes.md).

**8. Look.** When the page needs a visual change to installed items, put it in a look scope: the scope a layout
above the page already renders, or else a new one (never nest two): a `layout.tsx` beside its pages that imports
`./look.css` and renders `<div data-cilo-look="<name>" className="contents">{children}</div>`. No change, no scope.
Every rule in that `look.css` starts with `:root:has([data-cilo-look="<name>"])`
(dark values `:root.dark:has(…)`), so menus, dialogs and toasts rendered into `<body>` follow; plain unlayered
CSS, no `@layer`. Details: [references/look.md](references/look.md).

**9. Check and report.** Read [references/antipatterns.md](references/antipatterns.md), then run
[references/checklist.md](references/checklist.md): the project's own typecheck, lint and build, and, when a
browser is available (headless is fine), the page rendered at phone and desktop width in light and dark. Report
the items used by name, what you wrote yourself and why no item fit, the decisions you made, what you checked and
how, and any gap in the MCP answers.

For a single item the same steps shrink to: search, read, install, import, check.

## Using the MCP well

- **A page costs about 10 to 20 calls**: one map, one search per region, a read where a line leaves the content
  entry unclear, one install, a manual per Cilo component. Keyless and free-key connections share a daily
  allowance per address (50 calls when this was written; a key with pro access is exempt), so spend calls on
  regions.
- **Two to four words, then filters.** "table status filter", "area chart"; add `role`,
  `topic` or `tier` instead of more words. When an answer sets words aside, says "closest" or returns nothing,
  retry once with the component's name (navbar → navigation menu, KPI → metric tiles, FAQ → accordion). Still
  nothing, or only look-alikes: the region is glue or your own code. Search by region, not by the product's
  industry; add the screen's domain noun only when the region itself is domain-specific (an incident chat, an
  expense queue).
- **Read the line before reading the source.** Each search line gives the name, type, `pro` flag, placement role,
  outer width, the description, topics, `uses` and a default note. Most choices are made there.
- **Keep what you learned.** Carry a short table in your notes (region → candidates → chosen item → Import line →
  content entry) and never ask the MCP again for an answer you have.
- **Mind the size.** Use `limit`; never list a whole family, topic or kind without a query (a family can run to tens
  of thousands of characters; `family` plus `query` searches inside it); read a Cilo component's manual once, then
  only a `section`.
- **Names resolve forgivingly.** An alias or a different case answers with "Requested as … resolved to …"; use
  the real name from then on.

Query patterns and how to read every answer: [references/mcp.md](references/mcp.md). Errors, empty searches,
refused installs, quota and an unreachable server: [references/errors.md](references/errors.md).

## Choosing

| The region needs                                                                                                | Use                                                                  |
| --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| a ready region: its markup, behavior and content shape                                                          | a block whose role fits the slot                                     |
| the user's own records (a table of their rows, a wizard of their steps, a tree of their nodes, an upload field) | a Cilo component's core with the parts it needs, wired by its manual |
| one control (a button, a select, a switch)                                                                      | a stock shadcn component, added by name                              |
| layout around the items (page header, section heading, footer, call-to-action band)                             | glue from stock components and theme tokens                          |
| none of these                                                                                                   | your own minimal markup, reported as yours                           |

- **Behavior first.** Prefer the candidate whose description names the behavior the request asks for; then the
  placement and width that fit the slot; then the family's recommended default; then fewer dependencies.
- **Structure must fit.** A block whose structure fights the request is the wrong block: choose another or build
  that region from stock components. Never bend one into a different thing. When an item is right but tied to one
  detail (its own scroll box, a fixed label), extend it with an optional prop that keeps today's output rather
  than rewriting its behavior beside it.
- **One frame.** An app screen gets one shell; other shell-like items contribute their feature to it, not a
  second frame.
- **Free first** unless the user has pro access and the pro item does the job better; when pro is listed and the
  user has access, name the closest pro item for each main region and why you did or did not take it.
- **Component parts by name.** Install a Cilo component's core and the parts you wire, named in the map; never
  install a block only to get the component it is built on.
- **Look before installing**: an install note about a package major (a library upgrade the project's own code
  would feel) goes to the user before you run the command.
- **A tie** between two candidates that fit equally: take the family default, or ask when the user is there.

## Composing, in short

- The frame first: an app screen inside its shell at full viewport height; a marketing page in one container
  width with one vertical rhythm and one section-heading pattern.
- Blocks bring their own padding and are sized for a preview: fit their root to the slot, don't pad them twice.
- In Next.js the route's `page.tsx` stays a Server Component that exports `metadata` and renders the items;
  state and handlers live in a small `"use client"` component of their own.
- Every async region has its loading and empty states, every form its errors; landmarks, one `h1`, labels and
  keyboard access; semantic color tokens only, so light and dark both hold.

Full rules and recipes: [references/composition.md](references/composition.md), [references/recipes.md](references/recipes.md).

## When you delegate

A subagent does not see this skill. Put the hard rules in its task, with the names, Import lines and content
entries you already chose, so it does not search or decide again.
