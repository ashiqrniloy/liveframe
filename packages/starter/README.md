# @arnilo/liveframe-starter

A starting point for a [Liveframe](https://github.com/ashiqrniloy/liveframe) host: a reference catalog, React and framework-free DOM implementations, three themes and a design system that pass every conformance suite. **Copy it or extend it; it is not part of the core contract.** The core package ships no components (spec §3) — this one is an app's worth of them, so you can see the pieces working before you write your own.

Requires Bun ≥ 1.4.2 and `@arnilo/liveframe` `~0.6.0-0`. React 19 (`react`, `react-dom`), `react-aria-components` and `@internationalized/date` are optional peers: install them for the root React entry, or skip all four when using only `@arnilo/liveframe-starter/dom`.

Tested on Linux, macOS and Windows: CI runs the package's tests (the browser suites in Chromium) and its installed-archive gate (including a no-React install of `./dom`) on all three with Bun 1.4.2, first green on macOS and Windows in [run 47104284949](https://github.com/ashiqrniloy/liveframe/actions/runs/47104284949). WebKit and Firefox run on Linux only.

```sh
# With React (root entry):
bun add @arnilo/liveframe @arnilo/liveframe-starter react react-dom react-aria-components @internationalized/date

# Without React (/dom entry only):
bun add @arnilo/liveframe @arnilo/liveframe-starter
```

```tsx
import { Surface } from "./surface"; // createRenderer({ catalog, implementations }).Surface
import { catalog, implementations, themes, designSystem, styles } from "@arnilo/liveframe-starter";
```

```ts
import { createDomRenderer } from "@arnilo/liveframe/dom";
import { catalog, domImplementations, themes, designSystem, styles } from "@arnilo/liveframe-starter/dom";
const { mount } = createDomRenderer({ catalog, implementations: domImplementations });
```

| Export | What it is |
| --- | --- |
| `catalog` | `starter.ui@1`: 39 generic primitives (below), validated. Its source of truth is `catalog.json` (`@arnilo/liveframe-starter/catalog.json`), which `liveframe gen` and the MCP config read |
| `implementations` | One React implementation per kind, built on React Aria Components. Pass them to `createRenderer({ catalog, implementations })` |
| `catalogV2`, `implementationsV2` | `starter.ui@2`: the same kinds with `image.src` relative-only, so images load only from the host's own origin. `radio`, `tableRow` and `tableCell` declare their parent kinds, so a stray one is `invalid-children`, and `icon.name`, `button.icon` and `menuItem.icon` take only the eleven icon names its glyphs draw (`vocabulary.icons`). Use the pair together; the themes, design system and styles serve both. Its documents are `catalog.v2.json`, `catalog.v2.digest.md`, `…/v2/ui` and `…/v2/definitions`. `starter.ui@1` keeps every prop type (0.5.0 only adds the pinned-column props), so trees already stored against it stay valid |
| `@arnilo/liveframe-starter/dom` | Framework-free DOM implementations for every kind (`domImplementations` for `starter.ui@1`, `domImplementationsV2` for `starter.ui@2`), with overlays built on `@arnilo/liveframe/dom`'s `openOverlay`, plus React-free re-exports of `catalog`, `catalogV2`, `themes`, `designSystem`, `styles` and `primitiveCss`. Imports no React |
| `themes` | `starter-light`, `starter-dark`, `starter-high-contrast`. Colours live only here (law 3) |
| `designSystem` | `starter@1.0.0`: values and recipes for every kind. A `tone` axis on `button` (`neutral`, `critical`) is two role aliases, not product variants; the `sheen` extension property shows how an app adds a look the library does not name |
| `styles()` | `{ base, primitives, themes, designSystem }`: the four sheets to serve, in that order. Each theme and design system scopes itself to the surface that names it, so all three themes load at once and a switch is an attribute change |
| `primitiveCss` | The trusted structural CSS (display, flex, minimum heights) the recipes deliberately leave out. Most of it is generated from the `structure` table in the catalog, which is the same in both majors; the rest is what the table has no word for. It is complete: do not load `structureCss(catalog)` beside it |
| `@arnilo/liveframe-starter/ui` | The generated widget components (`liveframe gen`): `import { Stack, Button } from "…/ui"` in widget TSX |
| `@arnilo/liveframe-starter/definitions` | The generated literal definitions `implement()` infers props from |
| `@arnilo/liveframe-starter/catalog.digest.md` | The catalog's agent digest (`liveframe gen --digest`): the facts an agent needs to write element JSON for it, as Markdown. Regenerate it with your capabilities and `local` schema to describe those too |

## The primitives

Layout `box` `stack` `inline` `grid` `scroll` `separator`; content `text` `hint` `heading` `icon` `image` `link` `richText` `chart`; tables `table` `tableRow` `tableCell` `dataTable`; controls `button` `textField` `select` `checkbox` `switch` `radioGroup` `radio` `slider` `progress` `meter` `dateField` `upload`; overlays `menu` `menuItem` `popover` `dialog` `tooltip`; navigation `tabs` `tab` `disclosure`. All are in the spec §5 primitive set except `hint` (secondary text a control can reference with `describedBy`, a node reference). There is no queue, card, metric or widget frame: if it can be built from primitives, it is widget code.

The five controls added in 0.4.0 each do something no composition of the others can: a radio group's roving focus and group name, a slider's pointer tracking, a progress bar's value semantics and proportional fill, and a date field's locale-ordered segments.

- `radioGroup` (`label`, `value?`, `orientation?`, `disabled?`, `describedBy?`) holds 2–32 `radio` children (`label`, `value`, `disabled?`). Its `onChange` carries the chosen value. A `radio` outside a group throws, so its node draws the fallback.
- `slider` (`label`, `value`, `minimum?` 0, `maximum?` 100, `step?` 1, `valueText?`, `disabled?`) raises `onChange` with a number when a drag or key step ends, never while dragging. A `maximum` at or below `minimum` draws a disabled slider at `minimum`.
- `progress` (`label`, `value?`, `minimum?`, `maximum?`, `valueText?`) raises nothing. With no `value` it is indeterminate and styled by the `mixed` state.
- `dateField` (`label`, `value?`, `minimum?`, `maximum?`, `disabled?`, `readOnly?`, `describedBy?`) takes ISO dates (`YYYY-MM-DD`). `onChange` carries a complete date, or the empty string when every segment is cleared, and never a partial one. A value that names no day, such as `2026-02-30`, draws an empty field. A value outside `minimum`/`maximum` is `invalid`.

The fill of `slider` and `progress` is the only geometry an implementation computes: an inline end position, never a colour.

The five content kinds added in 0.4.0 lay out what no composition of `text` can: mixed emphasis and links in one text flow, geometry drawn from numbers, and column layout with header association. None raises an event.

- `richText` (`text` ≤ 4,000, `headingLevel?` 2–6, default 3) draws a closed subset: paragraphs split by blank lines, `#`–`###` headings (drawn from `headingLevel`), one level of `-`/`*`/`1.` lists, `**strong**`, `*em*` or `_em_`, `` `code` ``, `[label](target)` and backslash escapes. It renders elements, never HTML from the string, so `<script>` in the text is drawn as characters. A link target must pass the `link.href` rule (`https` or relative, no control characters, checked with the core's `checkUrl`); otherwise the whole `[label](target)` is drawn as text. An opener with no closer on its line is text.
- `chart` (`label`, `type` `bar`|`line`, `labels` ≤ 100, `series` 1–4 of `{ name, values ≤ 100 }`, `summary?`) draws SVG with a zero baseline and round ticks. It is one image named by `label`, whose description holds `summary` and a list of every drawn value. Each series paints `currentColor` under its `series1`…`series4` slot, so its colour is the design system's, and a theme switch recolours it. The root is 16rem high in the starter's primitive CSS; set the `height` style prop to change it. Shape the data (aggregation, ordering, units) before it reaches the chart; an app with real charting needs brings its own primitive.
- `table` (`label`, `caption?`) holds 1–500 `tableRow` children, each holding 1–32 `tableCell` children (`header?` `column`|`row`, `span?` 1–32, any children). It draws native `<table>`, `<tr>`, `<th scope>` and `<td>`: a static table with no grid focus or selection. To pin a column inside a horizontal `scroll`, set `position`, `insetLeft` (or `insetRight`), `layer` (`layer.pinned`, declared in `vocabulary.layers`) and `surface` on each cell in that column so scrolled cells stay hidden beneath it:

  ```tsx
  <Scroll label="Accounts" axis="horizontal" width="36ch">
    <Table label="Accounts">
      <TableRow>
        <TableCell header="row" position="sticky" insetLeft="space.0" layer="layer.pinned" surface="surface.raised">
          <Text text={row.name} />
        </TableCell>
      </TableRow>
    </Table>
  </Scroll>
  ```

  A pinned cell's background comes from `surface`, so it does not follow a row's `alternate` look; a design that needs that uses a recipe on its own kind.

Three later kinds draw what neither the static table nor `progress` can: a grid over more rows than a tree may hold, a measurement, and a file handed to the app.

- `dataTable` (`label`, `rows`, `rowKey`, `columns` 1–64 of `{ key, label, sortable? }`, `sort?`, `selection?`, `pinned?`) is a React Aria `Table` over a collection handle (`rows`, a `handle({ resource: "collection" })`). It reads pages through `resource("rows")` in an effect, so the server draws no row, and draws only the rows near the viewport, starting at an even index so `alternate` stripes stay put. Scrolling raises nothing. A cell draws the row's member at its column `key` as text; a member the row lacks, or a structured one, draws an empty cell. `onSort` carries `{ column, direction }` for a `sortable` column; answer it with a revision whose `rows` is a handle in that order. With `onSelection` bound, rows are selectable: it carries a selection (`{ mode: "include" | "exclude", keys }`, keys of at most 128 characters), so "select all" stays "all except these" over rows not read yet. A row is keyed by its `rowKey` member, a string or an integer; a row without one cannot be selected. Column widths are the node's view state (`{ widths }`): pass `viewState` and `onViewState` to `<Surface>` to keep them per user. `pinned` keeps the first column in view when the table scrolls sideways, painted like its row. The root is at most 24rem high in the starter's primitive CSS; set `height` or `maxHeight` to change it.
- `meter` (`label`, `value`, `minimum?`, `maximum?`, `low?`, `high?`, `optimum?`, `valueText?`) is a measurement in a known range, such as storage used: `role="meter"`, not a progress bar. A value in a region other than the `optimum`'s (below `low`, between, above `high`) marks the fill `invalid`, which the design system draws as a warning.
- `upload` (`label`, `resource`, `accept?`, `maxBytes?`, `disabled?`) is a file trigger. It shows the types and the size it takes, hands the picked file to the app's uploader (`<Surface uploads>`) for the file resource `resource`, and raises `onUpload` carrying the handle the uploader answered. It refuses a file over `maxBytes` before uploading; the app enforces type and size where the bytes arrive.

`scroll` also windows a long collection: with `itemCount`, `itemStart`, `itemSize` (a `size.*` name; the design system declares `size.row`) and optional `step`, it reserves the space of the rows not drawn and raises `onRange` with the visible rows. The list is widget code; see [Lists longer than the node limit](../../docs/sdk.md#lists-longer-than-the-node-limit).

It uses the 0.3.0 features worth copying: node references (`textField.describedBy`), a variant axis with role aliases (`button.tone`), an extension property (`sheen`), and `url` rules on `link.href` and `image.src` (`https` or relative).

## Conformance

`catalogSuite`, `designSystemSuite({ contrast: true })` for all three themes, `rendererSuite`, `rendererBrowserSuite` and `domRendererBrowserSuite` (on a plain page and inside `<lf-surface>` in shadow mode) run against it in Chromium, Firefox and WebKit in this repository's CI (`packages/starter/src/__tests__`). Use those tests as the template for your own host.

## Extending it

- **A new kind:** add it to `catalog.json`, run `liveframe gen` (twice: components and `--implementations`), add recipes for it and an `implement(…)` binding. The suites tell you what is missing.
- **Another structure:** the `structure` table in `catalog.json` says how each part is built (arrangement, sizes, places). In a copy of the catalog, change the table and load `structureCss(yourCatalog)` after `primitiveCss`, so your entries win. A new kind gets its entries there too, and a kind you take out must take its entries along: the catalog is refused if the table names a kind it does not have ([formats](https://github.com/ashiqrniloy/liveframe/blob/main/docs/formats.md#the-structure-table)).
- **Your own look:** keep the catalog and replace `themes` and `designSystem`; the recipes name roles, so a theme swaps colours without touching them. Since 0.4.0 your design system must also declare `size.row` and give `scroll` a focus overlay; one written for 0.3.x fails without them ([migration](https://github.com/ashiqrniloy/liveframe/blob/v0.4.0/docs/migration-0.4.md#action-needed-your-own-design-system-for-starterui1)).
- **Your own icons:** `implementations` draws a small generic glyph set. Replace the `icon` binding with your registry. Under `starter.ui@2`, also build your own catalog from `catalog.v2.json` that lists your names in `vocabulary.icons`, and regenerate `ui.gen.ts` ([migration](https://github.com/ashiqrniloy/liveframe/blob/main/docs/migration-0.5.md#other-changes-to-check)).

The starter ships no capabilities: actions and sources are your app's.
