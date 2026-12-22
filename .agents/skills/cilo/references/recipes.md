# Page recipes

Each recipe is a region list with the searches to make and what to look for in the answers. The query words are
starting points that found the right kind of item when this was written; the items themselves change, so read
the answers, never assume a result. `role`, `topic`, `family` and `tier` narrow a `components_list` search; pair
each with a `query` and add `limit: 6`. Cilo components and their parts are read off the map.

Every page also gets: the frame (an app shell or one container), a page header (glue: `h1`, one line, the
primary action), the states its regions really have (search "empty", "no results", "skeleton" or "delete
confirmation" only for those) and its metadata ([composition.md](composition.md)).

## Landing page

- **Top navigation**: query "navbar" (it finds the navigation menus); a phone needs a menu button that opens the
  same links (query "compact menu disclosure"), and hiding the links below a width is not one. Sign-in and the
  trial button are stock buttons beside it.
- **Hero, features, pricing**: one search per region, the region's word as the query ("hero", "features",
  "pricing"), plus the behavior the brief names ("pricing billing toggle"). An answer whose description is that
  region is the item; the rest are look-alikes. Nothing fits → glue on stock `Card`, `Button`, `Badge`: the hero
  an `h1`, one sentence and one or two buttons; features a grid of cards, each a title and one line.
- **Pricing with pro access**: the pricing section that carries the billing toggle (pb-pricing-sections-1 when
  this was written); a plan or feature that should stand out goes in the featured card (query "featured card",
  pb-feature-sections-1). Without access: say the pricing section is pro and what its toggle does, lay the plans
  out as glue cards with one price each, and name the missing toggle; build a toggle only on the user's word,
  reported as own code.
- **FAQ**: query "faq" (an accordion); a long list may want a searchable one.
- **Testimonials, logo cloud, closing call-to-action, footer**: glue on stock `Card`, `Button`, `Separator`
  unless the map lists a family for them; a search for these words returns look-alikes, not the region.
- Pitfalls: sample stats and plans left in; every section a grid of identical cards; one container per section
  instead of one for the page.

## Dashboard

- **Frame**: an app shell with sidebar navigation (with pro access `role: "page"`, `tier: "pro"` and the
  `By family:` line; otherwise `family: "sidebar"` with a query for its navigation feature). Replace its sample
  navigation and content in the installed file (the constants its Import line names); only a shell whose Import
  line names `children` takes your page as children.
- **KPI row**: query "kpi" or "stat delta" with `topic: "dashboard"`. Look for tiles that show a change against
  a prior value and say whether up is good.
- **Charts**: the chart's shape and question ("area chart", "donut chart", "plan vs actual"), or
  `family: "chart"` with one shape word. Read `uses: chart` lines; prefer one whose description names your series.
- **Recent records table**: for the user's own rows the table component named in the map, its manual read before
  wiring the parts; a ready block when its columns match ("table sort filter pagination").
- **Range or filter bar**: query "date range picker", "segmented filter counts".
- **Usage against a limit** (a quota, a plan's seats): the meter component from the map, read through its
  manual.
- One model in the page feeds every panel: the range or filter changes them all.

## Documentation page

- **Frame**: a docs sidebar (query "sidebar docs tree"). Replace its sample navigation and article in the
  installed file (the constants its Import line names); only a sidebar whose Import line names `children` takes
  your article as children.
- **Article**: query "typography article"; code with a copy button: `family: "code-block"`, query "copy";
  callouts: `family: "alert"`, query "warning"; breadcrumb: query "breadcrumb".
- **On this page**: query "scrollspy outline" or "table of contents". Nothing fits → a list of anchor links
  from the article's own headings, marked as glue.
- **Previous / next**: query "pagination previous next"; two link cards are glue otherwise.
- Metadata matters most here: a `title` and `description` per page, headings in order, one `h1`.

## Settings page

- **Layout**: tabs or a side list of sections: query "vertical tabs", "settings sections"; each section a panel
  with its own save.
- **Sections**: `topic: "settings"` with the section's noun as the query ("notification switches", "profile
  photo upload", "sessions", "billing plan invoices"). Look for revert-to-saved, saving and failed states in the
  descriptions.
- **Usage and quotas** against a limit: the meter component from the map, read through its manual.
- **Saved cards and payment methods**: a card drawn as a face, or as a mini beside its row's words or in a card
  number field, the payment-card component, with its brands part for the networks' marks; read through its manual
  (the card maths, network and grouping, stay yours).
- **Danger zone**: query "delete confirmation" (an overlay), or `family: "alert-dialog"` with query "delete"; the
  confirmation names what is lost.
- Forms follow [composition.md](composition.md) "Forms".

## Forms (sign-in, sign-up, long forms)

- `topic: "authentication"` with query "login" or "sign up"; anatomy from `family: "field"` with the field's
  behavior as the query; `family: "field"` with query "validation" for submit-time errors and their timing.
- Special inputs through their family, the behavior as the query: `family: "input-otp"` ("code"),
  `family: "date-picker"` ("range"), `family: "combobox"` ("multiple"). Numbers and files: the number-field and
  file-upload components from the map, each read through its manual; a star rating: the rating component, the
  same way.
- Password: `family: "input-group"`, query "show password"; the description says whether its icon reveals the
  password or only decorates the field. A reveal none of them has is glue: an `InputGroupButton` that switches
  the input's `type`, its label naming what a press does.
- Phone: query "phone number"; nothing fits → a stock `Input` with `type="tel"` and `autoComplete="tel"` in a
  `Field`, as glue.
- A multi-step form is the stepper: see Onboarding.

## Tables and lists

- **Your own records**: the table component's core and the parts the task needs (toolbar, filters, pagination,
  selection, row actions, export, empty), all named in the map; read the manual first: features are enabled per
  part, rows need stable ids. An install note may upgrade the table library's major version: tell the user before
  installing when the project already uses it.
- **A ready table block** when its columns and behavior match the request: query the behaviors ("bulk actions
  selection", "faceted filter status").
- **Simple rows**: `family: "item"` with the row's content as the query; product grids: query "product tile".
- **Reordering** rows, cards or lanes: the sortable component; nested folders or records: the tree component.
  Both from the map, each read through its manual.
- **Bookings, shifts and schedules** by day, week, month or agenda: the event-calendar component's core and the view
  parts the screen shows, from the map, read through its manual (events have stable ids; your commit writes each move
  back). A year of activity as a heat grid: its year part alone, with no core.
- **Search and filters over a list**: query "search input icon", "segmented filter counts".
- **States**: loading rows, "no results" that names the filter, first-use empty.

## Onboarding and wizards

- The stepper component from the map for the user's own steps, read through its manual (steps have stable ids,
  completion is yours to mark, each panel gets a heading); a stepper block (`topic: "onboarding"`, query
  "wizard") when a ready flow matches.
- Each step's fields from `family: "field"` and the special inputs above; plan choice: query "radio cards plan".
- The end: a success state (query "success" or "all clear") with the next action.

## Chat and AI surfaces

- `topic: "ai"` or `topic: "chat"` with the region's noun as the query; message lists, composers, tool-call and
  reasoning traces, attachments are separate items: one per region.
- Items whose `uses` says `ai-chat`, `ai-object` or `ai-completion` run on the AI SDK with a stand-in that streams
  a scripted answer. The swap point is the transport passed to `useChat` (or the `api` of `useObject` /
  `useCompletion`): either a local transport commented as the stand-in backend (`STAND-IN`,
  `Stand-in for POST /api/…`, `The stand-in backend`) or `createChat().transport()` from
  `@shadcn/helpers/ai-sdk`. To make it live, replace it with `new DefaultChatTransport({ api: "/api/…" })`
  pointing at the project's own route, or point `api` there, and write that route with the user's model provider
  (its AI SDK package, named in the report); nothing else in the item changes. Keep the stand-in until then and
  name its swap point; never write a second fake agent beside it.
- **An agent at work**: beside the words that say its state, the thinking-orb component; a card or field it is
  filling, lit on its edge, the beam component. Both from the map, each read through its manual.
- **A voice in a field or a call**: light rising from the foot of the field or screen while it listens, thinks
  or speaks, the voice-glow component, in the beam's paints; read through its manual. The words said, as
  captions that fill as they are said or arrive as they are heard, the voice-words component.
- **An assistant's mark at work**: a thin arc turning round the mark that signs its messages while it works, the
  working-arc component, in the mark's own colour; read through its manual.
- **A chat's message box**: the field a chat's messages are written in, growing with them, and its Send button, the
  chat-composer component on the stock input group; the form and the send logic stay yours; read through its manual.
- Approvals and agent queues are often pro. Without access, say so, name the pro item and what the free route
  lacks; build a queue from stock list, item and dialog pieces only on the user's word, reported as own code and
  never shaped after the pro one.
