# Done means checked

Run these before you report. A step you could not run is reported as not run, with the reason.

## Items

- [ ] Every Cilo name in the code came from an MCP answer in this session.
- [ ] Everything was installed by the command `component_install` returned, and every file it lists exists.
- [ ] Every installed item is imported by the page; anything dropped from the plan was removed again.
- [ ] Each item gets its content through its `data` prop, its seams, its content constants or the copy in its
      markup. No sample names, figures or links are left.
- [ ] No behavior an item already has is rebuilt beside it; the regions built by hand are the ones no item
      covered, and the report names them.
- [ ] Installed files differ from what the CLI wrote only by content edits, optional props that keep today's
      output, a fitted root width and the Keyline icon swap (SKILL.md rule 9). Check each with
      `npx shadcn@latest add @cilo/<name> --diff <file>` (`@cilo-pro/<name>` for a pro item; `<file>` is the
      installed path or its file name: a block under `components/cilo/`, a Cilo component's files under
      `components/cilo/<name>/`, its hooks and helpers under `hooks/cilo/<name>/` and `lib/cilo/<name>/`)
      and report one line per item. The icon lines in that diff are expected: one line per item, not a fork.
- [ ] Unless the user kept their own icon library, every Cilo file this session installed imports its icons from
      `@keyline-icons/react` and none from the old icon package; stock `components/ui` files are unchanged unless
      the user asked; each approximate icon pick is in the report ([icons.md](icons.md) "Check").
- [ ] Every install note was done (an app-level provider, a package upgrade the user agreed to).
- [ ] No pro item came in any way but `@cilo-pro` with the user's key.

## Look

- [ ] Visual changes to installed items live in a `look.css` under `data-cilo-look`, or in props, variants and
      the palette; no empty scope was added for a page that needed none.
- [ ] `grep -rn "!important\|style={{" app components --include=*.tsx --include=*.css` finds nothing you wrote.
- [ ] Glue uses semantic tokens only (`bg-card`, `text-muted-foreground`, …): no raw palette classes or hex.
- [ ] Every status class glue uses (`text-success`, `bg-warning/10`, …) resolves: its token is in the global CSS.

## Page

- [ ] Every element the request names is on the page.
- [ ] Loading, empty and error states where data loads; destructive actions confirm; forms show errors after the
      first submit.
- [ ] Landmarks, one `h1`, headings in order, labels and names for every control, keyboard reachable, focus visible.
- [ ] A control of yours that removes itself or turns off hands the focus it dropped on (composition.md
      "Accessibility"); a control that cannot be used is natively `disabled`.
- [ ] Light and dark both read correctly; nothing scrolls sideways at 360 px.
- [ ] `page.tsx` exports `metadata` (title and description); the root layout has the title template.

## Build

- [ ] The project's typecheck passes (`npx tsc --noEmit` or its script).
- [ ] The project's own lint script runs; report its real result. An error inside an installed Cilo item is
      reported as the item's (upstream), never fixed by editing it and never hidden by linting a subset; a stock
      file is edited only for the known issues in errors.md "Building". Your own code carries no lint-disable
      comments.
- [ ] The production build passes (`npm run build` or the project's equivalent).
- [ ] If you can, open the page in a browser (headless is fine) at phone and desktop width, light and dark: no
      console errors, no hydration warnings, nothing faint or overflowing.
- [ ] Format only the files you wrote; the project's formatter over installed files makes `--diff` noise.
- [ ] `package.json` gained only the packages the installed items brought, `@keyline-icons/react` (SKILL.md
      rule 9), and app wiring a reference names (a theme switch the user asked for, a model provider for a live
      AI route), each named in the report.

## Report

Items used (exact names), what you wrote yourself and why no item fit, decisions you made for the user (copy,
data, palette, a free route instead of pro), the checks you ran with their results (say which interactions you
exercised in a browser and which you only read from code), and every gap you met in the MCP answers.
