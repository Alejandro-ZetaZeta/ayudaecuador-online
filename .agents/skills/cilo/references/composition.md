# Composing a page from Cilo items

## The frame

- **An app screen** sits in one shell (search `role: "page"`). Give it the full viewport height at the top of
  the route, never inside a padded container. The shell's Import line says which kind it is. Most shells are the
  whole screen: edit their navigation and content in the installed file (the constants the Import line names),
  as with a shadcn block. A shell whose Import line names `children` frames your page: put it in the routes'
  shared `layout.tsx` so it is not remounted on navigation, and each page brings its own header and panels.
  Sharing any other shell across routes needs an optional `children` prop that keeps today's output (SKILL.md
  rule 5).
- **Inside a shell**: one scroll container for the content (`min-h-0 flex-1 overflow-y-auto`), the page header
  on top (title, one line of context, the one primary action), then the panels.
- **A marketing or docs page**: one container width and gutter (e.g. `mx-auto w-full max-w-6xl px-4 sm:px-6`),
  one vertical rhythm between sections, one section-heading pattern written once and reused.
- **Landmarks**: `header`, `nav`, `main`, `footer`; one `h1` per page, headings in order. A shell's content area
  may already render `<main>`: put the page inside it as a `div` or `section`, never a second `main`.

## Placing items

- An item's `Placement:` says the slot it was made for: a `section` spans the page, a `panel` fills a grid cell,
  an `inline` item sits in flow, an `overlay` is a trigger with its popup.
- Widths in answers are preview sizes. Fit an item's root to its slot (the one class edit allowed inside an
  installed file) or let the grid cell constrain it; keep every class inside it.
- Blocks bring their own padding. Don't wrap them in a second padded card, and don't reach into them with child
  selectors (`[&>*]:py-0`) to undo it.
- Grids: one height authority per row; a list of unknown length scrolls inside its own box while totals stay
  put. Prefer container queries (`@container`, `@3xl:grid-cols-2`) where a side panel or rail changes the width
  left for the content.
- **Overlays open from the action they serve**: a filter sheet from the table toolbar, a confirmation from the
  destructive button, a record's detail from its row. Page state holds which one is open.

## Content and data

- **Content goes where the Import line says:**
  - it names constants ("its content is in X") → replace them in the installed file with the user's content (a
    targeted edit), or add a prop when the content comes from the app;
  - "its content is written in its markup", or no note → edit the copy in its JSX;
  - "pass its content as `data`" → the prop is required: type your object with the `<Name>Data` type the line
    names (`import type { XData } from …`) in the page's `data.ts`, so the compiler checks it against the block,
    and render the block itself, not `<Name>Demo` (the demo passes the block's own sample);
  - "its content is passed as children" → put the content between its tags.
- **One content module per page** (`data.ts` beside `page.tsx`) holds the `data` objects and the app's own data.
- **Icons in content** (a feature's mark, a stat's icon in a constant) are content too: write the new icon with
  the same import as the other icons in that file, Keyline after the swap (SKILL.md rule 9).
- **Replace every sample**: names, figures, links, badges, instruction text, and copy about the registry itself.
  A block's buttons and links get real destinations (an existing route, or one you name in the report); none is
  left inert. Nothing of the demo stays next to the user's content unless the user confirms it.
- **One model, many views.** When two items show the same thing (the selected order, the active filter, a FAQ
  list), the page holds it once and passes it to both through the seams their Import lines list (`value` /
  `onValueChange`, `selected` / `onSelect`, `open` / `onOpenChange`), or an optional prop added compatibly where
  an item has none. Never keep the same content inside two blocks.
- **Numbers reconcile**: write the data once and derive the rest (totals, averages, deltas from a prior value);
  one date format, thousands separators, units.
- **Hydration-safe**: no `Date.now()` or `Math.random()` during render; fix "now" in the data module; pass
  `locale` where an item formats numbers or dates.

## Glue follows shadcn

Glue is the code you write around the items. It follows shadcn's composition rules; when the project has
shadcn's own skill, its rules apply to it too.

- Build it from the stock components already installed, with their variants (`variant`, `size`); `className` on
  them only places them (margin, width, grid). A ghost button on a colored band is a variant choice, not a recolor.
- A pressed on/off control is the stock `Toggle` or `ToggleGroup`, not a `Button` with `aria-pressed` and classes; a
  prefix or suffix on a field is the stock `InputGroup` with an addon, not a restyled `Input` inside a `div`; a
  chip is a `Badge`, a divider a `Separator`. A number with steppers is a `ButtonGroup` of
  [`Button` | `Input` | `Button`], or the number-field component.
- Spacing with `gap-*` on a flex or grid parent, not `space-x-*` / `space-y-*`; equal width and height as
  `size-*`; conditional classes through `cn()`.
- Overlays (`Dialog`, `Sheet`, `Drawer`, `Popover`, menus) stack on their own: no `z-index` on them. A `Dialog`,
  `Sheet` or `Drawer` always has its title part (`DialogTitle`…), with `className="sr-only"` when the design
  shows none.
- Items and labels sit inside their group: `SelectItem` and `SelectLabel` in `SelectGroup`,
  `DropdownMenuItem` and `DropdownMenuLabel` in `DropdownMenuGroup`, `CommandItem` in `CommandGroup`.
- A `Card` uses its parts: `CardHeader` with `CardTitle` and `CardDescription`, `CardContent`, `CardFooter`. An
  `Avatar` always has its `AvatarFallback`.
- An icon inside a `Button` takes `data-icon="inline-start"` or `"inline-end"` and no size classes; the component
  sizes it. Icons in Cilo files and in the glue beside them are Keyline (SKILL.md rule 9); in a project that
  kept its own library, they come from the one `components.json` names in `iconLibrary`: never assume lucide.
- Colors from semantic tokens only ("Light and dark" below). No `style={{…}}`; a grid template is a Tailwind
  class.
- When a Cilo component's part exports something ready to render (an export button, a pagination), use it rather
  than wrapping its helper in your own markup.

## Server and client (Next.js App Router)

- `page.tsx` stays a Server Component: it exports `metadata` (or `generateMetadata`), loads data and renders the
  items. Installed interactive items carry `"use client"` themselves and render fine under it.
- State and handlers (a selection, a dialog's open state, a form submit) go in a small `"use client"` component
  of their own, imported by the page. Functions never cross from the server page into a client item.
- An item that needs something from the app says so in the install notes (a `<Toaster />` in the root layout, a
  theme provider): do it.

## States

- Every async region has a loading state (`Skeleton` or the item's own), an empty state, an error state.
- Empty states use the stock `Empty` or an empty-state block, and say what to do next: first use, no results
  (name the filter that emptied it), nothing selected, not found, all clear.
- Destructive actions confirm in an `AlertDialog`; success and failure of an action speak through the item's
  own status or a toast.
- Route-level states in Next.js: `loading.tsx`, `error.tsx`, `not-found.tsx` where the page loads or looks up data.
- Search for these before building them: an empty state, a no-results state, a confirmation, a search field, a
  stat with a delta and a filter bar are often blocks of their own.

## Forms

- Stock `Field` anatomy: a `FieldGroup` holds the fields; each `Field` has its `FieldLabel`, the control, a
  `FieldDescription` where it helps and its `FieldError`. A set of checkboxes or radios is a `FieldSet` with a
  `FieldLegend`.
- Validation as shadcn's form demos (react-hook-form's default `onSubmit` mode): nothing is said before the first
  submit, on leaving a field or on closing a popup; the refused submit marks every rule that fails and focuses the
  first field in error; after that, errors follow each change.
- A field in error carries `data-invalid` on its `Field` and `aria-invalid` on its control.
- A busy submit is the `Button` natively `disabled`, with `<Spinner data-icon="inline-start" />` before its label.
- Inputs say what they hold: `type`, `inputMode`, `autoComplete`, `name`.
- A block that renders its own `Field` gets its error through an optional prop, not a second `Field` around it.
- Check a picked file (type, size) when it is picked, not only on submit.
- A multi-step form is a stepper component or block, not a hand-made step counter.

## Accessibility

- Keyboard reaches every action; focus stays visible; a dialog returns focus to what opened it.
- **Focus a press drops is handed on.** A control that removes itself or turns off until something else changes
  (Remove, Clear, Close, Next, a Send that stays off) moves the focus it dropped to the view's new heading
  (`tabIndex={-1}`), the control now in its place, the control that reopens it, or the field that continues the
  task. Only when focus fell to the page, never on the first paint; where focus lands on the outcome, the live
  region stays silent.
- A control that cannot be used is natively `disabled`, as in shadcn's examples. A control whose press still does
  something (it explains why, it shows a hint) stays enabled and carries no `aria-disabled`.
- Icon-only buttons have an `aria-label`; images have `alt`; a pressed toggle keeps one label.
- Live results (a count, a status line) sit in `role="status"`; description lists keep `dt`/`dd` as direct pairs.
- The stock components and Cilo items already do most of this; your glue must match them.

## Light and dark

- Glue uses semantic tokens only: `bg-background`, `bg-card`, `bg-muted`, `text-muted-foreground`, `border`,
  `text-primary`, and the status tokens below. No raw palette classes (`bg-gray-100`), no hex.
- **Status tokens** (`success`, `warning`, `info` with their `-foreground`) are not in shadcn's base theme. Before
  glue uses one (`bg-success/10 text-success`), find it in the global CSS: an installed Cilo item that declares it
  in its `cssVars` added it, and some palettes carry `success` and `warning`. When it is missing, add it the way
  the CLI does: the pair in OKLCH under `:root` and `.dark`, and `--color-success: var(--success)` (and its
  foreground) in `@theme inline`. Or say the state without a color of its own: a `Badge` variant, an icon and words.
- If the project has no theme switch and the user wants dark mode, add the provider and toggle the stock way
  (next-themes in Next.js); otherwise say dark mode is defined but not reachable.
- One accent, spent once: the primary action and the one live thing. Status colors mean the same state
  everywhere.
- Charts: a palette's chart ramp runs from `--chart-1`, the faintest step, to `--chart-5`; a single prominent
  series takes `--chart-4`, `--chart-5` or `--primary`, set in the chart's config (its content) or in `look.css`.

## Metadata and SEO (Next.js)

- The root layout sets `metadata` with `metadataBase` and `title: { default, template: "%s · <Product>" }`; each
  page exports its own `title` and a one-sentence `description` of what it shows.
- Dynamic routes use `generateMetadata` with awaited `params`. Add `openGraph` for pages meant to be shared.
- Marketing sites: `app/sitemap.ts` and `app/robots.ts` when the user asks for SEO.

## Before you call it done

- Every installed item is used; an item you installed and then did not use is removed (delete its file and the
  imports; leave stock components the project already had).
- Responsive from 360 px to wide: no horizontal scroll, navigation reachable on a phone (a sidebar becomes a
  sheet, a top bar a menu).
- The checklist: [checklist.md](checklist.md).
