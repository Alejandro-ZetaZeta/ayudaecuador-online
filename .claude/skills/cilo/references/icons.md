# Icons: Keyline in Cilo files

Cilo blocks are drawn with Keyline icons (keylineicons.com, npm `@keyline-icons/react`, MIT). At install the
shadcn CLI writes into each Cilo file the icons of the library `components.json` names in `iconLibrary` (lucide,
tabler, hugeicons, phosphor or remixicon). `iconLibrary` has no Keyline value, so Keyline arrives through the swap
below, after the install.

## Once per project

- **Read the project's state.** `@keyline-icons/react` in `package.json`: Keyline is on, swap after every Cilo
  install. Cilo files already installed with icons from another library and no Keyline package: the user kept
  their own library; swap nothing and do not ask again, until they ask to switch (then install it and swap every
  Cilo file). Neither: this is the first Cilo install.
- **Recommend it once, before the first swap**: Cilo blocks are drawn with Keyline and look as designed with it,
  so it is the strongly recommended set; they can keep their own icon library instead. The recommendation never
  overrides a choice the user already made:
  - `iconLibrary` is shadcn's default `lucide`: swap, having said so; with no answer (an unattended run), swap and
    say in the report how to opt out.
  - `iconLibrary` is another library (tabler, hugeicons, phosphor, remixicon): the user chose it. Recommend Keyline
    and swap only on their yes; with no answer, keep their library and put the recommendation in the report.
  - Cilo files already carry another library (the state above): as that state says, nothing changes until they ask.
- **Install** `@keyline-icons/react` with the project's package manager, the one its lockfile shows
  (`pnpm add`, `npm install`, `yarn add`, `bun add`); in a pnpm monorepo, in the app that holds the Cilo files.
- `components.json` keeps its `iconLibrary`, and the old icon package stays installed: stock `components/ui`
  files import it.

## After each Cilo install

Swap in the Cilo files the CLI printed as created or updated by this install, and only there: `components/cilo/`
(blocks and Cilo components), `hooks/cilo/`, `lib/cilo/`. Stock `components/ui` files the same run pulled in
stay as written unless the user asks. For each icon in those files:

1. **Name what it draws in that spot**: an action's verb (delete, edit, undo), an object (a building, a ticket),
   a status (done, loading, warning), a direction. The old name and the label or `aria-label` beside it tell you.
2. **Find the Keyline icon that draws the same thing.** Keyline exports one component per icon, also as
   `<Name>Icon` (use that form). Its names are close to lucide's, so a lucide name is often the same name, and
   other libraries' names differ more (hugeicons' `Delete02Icon`); never assume one. Look each candidate up in
   the installed package, from the folder whose `node_modules` holds it:

   ```sh
   grep -oiE '\b[A-Za-z0-9]*(bin|trash|delete)[A-Za-z0-9]*Icon\b' node_modules/@keyline-icons/react/dist/index.d.ts | sort -u
   ```

   Search with the meaning's words, several when the first finds nothing, or search keylineicons.com. Pick by
   what the icon draws, never by the closest spelling, and only a name that list prints. For example, lucide's
   `Trash2Icon` has no Keyline twin; the delete it marks is a bin, and the list offers `BinIcon`.

3. **Import it** from `"@keyline-icons/react"`, the stroke set. The other entry points (`/two-tone`, `/duotone`,
   `/fill`, `/sharp`, `/sharp/two-tone`, `/sharp/duotone`, `/sharp/fill`) only on the user's word or to match
   Keyline icons already in the project.
4. **Render it as a plain component with the props it had**: `className`, `data-icon`, `aria-*`, `size`. Drop
   what only the old library knew: hugeicons' `<HugeiconsIcon icon={Delete02Icon} … />` becomes `<BinIcon … />`
   and both its imports go; a `strokeWidth={2}` the CLI added goes too (Keyline draws at 2).
5. **Icons held as data** (an icon in a constant or a data field, `icon: <X />` or `icon: X`) take the Keyline
   component the same way. A type named after the old library (`LucideIcon`, `IconSvgElement`, …) becomes
   `React.ComponentType<IconProps>`, with `type IconProps` from `@keyline-icons/react`; a data icon rendered
   through `<HugeiconsIcon icon={item.icon} />` renders the component directly.

A later content edit that adds an icon to a Cilo file writes it from Keyline the same way.

## Check

- The typecheck and the build pass: they prove every Keyline name exists.
- The swapped files import no icon from the old package:
  `grep -nE 'lucide-react|@tabler/icons-react|@hugeicons/|@phosphor-icons/react|@remixicon/react' <files>`
  prints nothing.
- The report says once that Cilo icons are Keyline and how to opt out, and lists each pick that is an
  approximation: old icon → Keyline icon, and why. Same-name swaps need no line.
- An opt-out after a swap: swap those files back to the project's library the same way, by meaning, and remove
  `@keyline-icons/react` when nothing imports it.
