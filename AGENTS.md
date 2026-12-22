# AGENTS.md

## Cilo

Before building UI, look for a Cilo block with the Cilo MCP tools (`components_list`, then `component_install`). Install it with the shadcn CLI, import it from `components/cilo`, and change it in shadcn's order (its props, `className`, a minimal edit, a wrapper), never by pasting its code into a page. Follow the Cilo skill if it is installed.

This project uses shadcn on Base UI (`components.json` style starts with `base-`). Keep the existing Paper / Sepia / Charcoal theme in `src/index.css`; map any new shadcn tokens onto those surfaces instead of replacing `--accent`, ink, or canvas colors.
