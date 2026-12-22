# The look layer: changing how installed items look

Installed Cilo items take their look from the project: its shadcn style (the stock components in the ui
folder) and its palette (the color tokens in the global CSS). When a page needs a look of its own, change it
in this order and stop at the first step that reaches it:

1. **A prop or variant the item already has** (`variant`, `size`, a `data` field). The item's source, read with
   `component_get` or in the installed file, shows them.
2. **The palette**, for a change to the whole app only: one `@cilo/<palette>` (the map's Palettes line names
   them; the workflow's step 0 says when), or the project's own tokens in the global CSS. A look for one page or
   one group of routes is step 3.
3. **The look layer** below: tokens and rules scoped to one group of routes, written against the `data-slot`
   attributes every stock shadcn part carries.
4. **Unreachable**: no prop, token or slot reaches it. Leave it and tell the user, or pick another item whose
   structure fits. Never edit classes inside an installed item for looks.

## The scope

Make one when a page needs a visual change to installed items; a page that needs none gets no scope and no
empty `look.css`. A page you extend keeps the scope it already has, and a new route under a layout that already
renders a scope joins it (`grep -rn "data-cilo-look" app` shows them); never nest two.

```
app/(shop)/layout.tsx   wraps the group's pages and imports the layer
app/(shop)/look.css     the scope's tokens, scale variables and slot rules
```

`(shop)` is a Next.js route group: its folder name does not appear in the URL. Use the group the pages already
share, or a route's own folder (`app/dashboard/layout.tsx`). To scope the home page, move `app/page.tsx` into a
group (`app/(site)/page.tsx`); the URL stays `/`. In Vite or React Router, render the wrapper and import the CSS
in the route component that holds the group.

```tsx
// app/(shop)/layout.tsx
import "./look.css";

export default function ShopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div data-cilo-look="shop" className="contents">
      {children}
    </div>
  );
}
```

`className="contents"` removes the wrapper from layout: the page lays out exactly as without it. The attribute
exists only to be matched; one scope per route, never nested.

```css
/* app/(shop)/look.css */

/* THE SCOPE: :root:has() also reaches menus, dialogs and toasts, which render outside the wrapper. */
:root:has([data-cilo-look="shop"]) {
  --primary: oklch(0.55 0.17 152);
  --primary-foreground: oklch(0.98 0.01 152);
  --radius: 0.5rem;
}

:root.dark:has([data-cilo-look="shop"]) {
  --primary: oklch(0.72 0.15 152);
  --primary-foreground: oklch(0.2 0.04 152);
}

/* CARDS: flat surfaces with a hairline instead of a shadow. */
:root:has([data-cilo-look="shop"]) [data-slot="card"] {
  box-shadow: none;
  border: 1px solid var(--border);
}
```

## Rules

- **Scope every selector** with `:root:has([data-cilo-look="<name>"])`; dark rules with
  `:root.dark:has([data-cilo-look="<name>"])`. A descendant selector from the wrapper misses popups.
- **Variables first.** Tailwind v4 utilities read variables: `--radius` (every `rounded-*`), `--spacing` (every
  `p-*`, `gap-*`, `h-*`), `--text-sm` with `--text-sm--line-height`, `--font-sans`, and shadcn's color tokens
  (`--background`, `--card`, `--primary`, `--muted-foreground`, `--chart-1`…`--chart-5`, the status pairs). Set them on
  the scope and every item follows. Colors in OKLCH like the palettes, each with its dark value.
- **Then rules on slots**: `[data-slot="…"]` with the states Base UI parts set: `[data-open]` / `[data-closed]`,
  `[data-checked]` / `[data-unchecked]`, `[data-selected]`, `[data-pressed]`, `[data-popup-open]`,
  `[data-highlighted]`, `[data-active]`, `[data-disabled]`, `[aria-*]`, `:hover`, `:focus-visible`. Base UI sets
  no `data-state`; read the installed part's classes (`data-open:…`) for the exact attribute. List the slots the
  installed files carry: `grep -rhoE 'data-slot="[^"]+"' <the folder of the components alias> | sort -u`.
- **Never hook** a utility class (`.text-sm`), a tag (`div`, `button`), an id, `:nth-child` of a layout or text:
  they change with every release. A slot is part of the component's interface.
- **No `!important`, no `@layer`, no inline `style`.** Tailwind's utilities sit in a cascade layer; an
  unlayered rule in `look.css` already beats them.
- **That also means it beats their states.** Setting a slot's `background-color` overrides its `hover:` and
  selected utilities too: restate each state of a property you set. Don't set `box-shadow` on focusable slots
  (buttons, inputs, triggers, tabs): it erases the focus ring. A rule on a property a utility sets per breakpoint
  (`sm:max-w-md`) needs the same `@media` query, and a light value needs its dark rule.
- **Installed files stay as the CLI wrote them**, apart from content edits and the Keyline icon swap: the look
  never needs an edit inside them, so `npx shadcn@latest add @cilo/<name> --diff <file>` shows only those.

## Check

- The project builds; the page in light and dark; one menu or dialog opened (popups follow the scope); a route
  outside the scope keeps the project's look; keyboard focus rings still show.
- `grep -rn "!important\|style={{" app` finds nothing you wrote.
