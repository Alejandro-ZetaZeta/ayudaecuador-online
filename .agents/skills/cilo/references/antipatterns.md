# Mistakes seen in real builds

Each entry happened in a project built with Cilo. Read the list before you report a page as done.

## Working from memory

- **Seen**: names typed from memory or guessed in a loop (`for n in pb-onboarding-forms-1 … 5; do npx shadcn add …`),
  the registry probed with curl, the CLI's search used instead of the MCP.
- **Instead**: every name comes from an MCP answer in this session. One search per region; a name that is not in
  an answer does not exist for this task.

## Searching only for the big regions

- **Seen**: the navigation, FAQ, chart and table came from Cilo, while every small control and state was built
  by hand: a search field made of an input with an absolutely placed icon, a "no products match" card, a category
  filter of pressed buttons, an inline second button to confirm a delete, KPI cards with a hand-coloured delta.
  The catalog had a block for each, and the stock component each needed was already installed.
- **Instead**: list controls and states as regions too, and search for any that has behavior of its own (a search
  field, a filter bar, an empty or no-results state, a confirmation, a stat with a change). An installed stock
  component no file imports is a hint that its block was skipped.

## Rebuilding what an item does

- **Seen**: a plan grid whose description says "no billing toggle" was chosen for a monthly/yearly request, a
  `billing` prop was added to it and a toggle was built around it, while the item with the toggle existed.
- **Seen**: a table's sorting, filtering and paging written by hand with `useState` beside a table component
  that does all three.
- **Instead**: choose the item whose description names the behavior. If it is out of reach (pro without access),
  say so, use the free route as it is and name what it lacks; build that behavior yourself only when the user
  asks, from stock components and plainly reported, never a lookalike of the item you could not use.

## Editing installed items for looks

- **Seen**: a navigation block rewritten line by line (125 changed lines), then abandoned for a hand-built header.
- **Seen**: a section's padding undone from outside with `[&>*:last-child]:py-0`; an arbitrary `after:content-['']`
  and a changed corner radius inside an adapted block.
- **Instead**: content edits, optional props that keep today's output, and the root width only; appearance through
  props, the palette and the look layer
  ([look.md](look.md)); never reach into an item with child selectors or arbitrary values.

## Leaving the demo in

- **Seen**: a section still showing the registry's sample figures and badge on a product page; sample pricing
  plans kept, then the FAQ written to match them.
- **Instead**: every sample name, figure, link and badge is replaced or deliberately confirmed with the user.

## The same content in two places

- **Seen**: two FAQ blocks each holding its own copy of the questions, worded and answered differently.
- **Instead**: one data module for the page, typed by the items' exported types; every item that shows it reads it.

## Installed and abandoned

- **Seen**: five of nineteen installed items imported by nothing; stock components added "in case" and never used.
- **Instead**: install only what the plan uses; remove what you installed and dropped (its file and imports).

## Pro by other means

- **Seen**: a pro pricing section was refused for a missing key, so the agent built the same billing toggle by
  hand over its own plan cards and reported the page as done.
- **Instead**: a pro item without access is reported as pro, with what it would have done; offer the free route
  and say what the free route lacks. Never copy, paste or recreate a pro item.

## Pages that look finished but are not

- **Seen**: a product page with no primary action; three stock states ("Out of stock", "Only 2 left", "In stock")
  in one grey badge; no `not-found`, `error` or `loading` route files; dark tokens defined but nothing toggles them.
- **Seen**: every page re-typing "| Product" in its title instead of a root `title.template`; no description.
- **Seen**: `dt`/`dd` nested inside cards (a broken description list); a toggle whose label changes while it is
  also marked pressed; an inline confirmation that cancels itself when focus moves.
- **Instead**: the checks in [composition.md](composition.md) and [checklist.md](checklist.md).

## Silent failures

- **Seen**: the MCP server was down; the agent switched to the CLI's search without saying so and built the page.
- **Seen**: `--yes` stopped at an overwrite prompt, exited 0, and the page imported a file that did not exist.
- **Instead**: say what failed in the tool's own words before anything else and stop the Cilo work until the MCP
  answers ([errors.md](errors.md)); check every installed file exists.
