# Migrating to 0.6.0

0.6.0 was released on 2026-12-28. It breaks no stored document and no declared API. Every catalog, package, placement, theme, design system, state and tree that is valid under 0.5.0 stays valid with the same meaning, and there is no `liveframe migrate` step ([stored documents](compatibility.md#stored-documents)). It adds a way to describe how a primitive is built, and support for clients that draw without a browser.

Two repairs change behaviour that some code may have relied on, and a few hosts have something to update. Read "Action needed", then upgrade the four packages together: the companions peer on `~0.6.0`.

## Action needed

### Update every validator before you install a catalog with a `structure` table

The table is an optional catalog field, and a 0.5.0 validator refuses a field it does not know. The starter's catalogs now carry the table. If you use them, or add a table to your own catalog, update everything that validates against that catalog first: servers, browsers, stored copies of `validator.bundle.js` and any other client. A catalog without the table works with both versions.

### A catalog cut down from the starter's: trim `structure` too

If you build a smaller catalog by taking out a kind, variant, slot or axis value, take out the entries that name it as well. Otherwise `validateCatalog` reports `unknown-name` under `/structure`. A key starts with its kind:

```ts
import { validateCatalog } from "@arnilo/liveframe";
import { catalog } from "@arnilo/liveframe-starter";

const definitions = catalog.definitions.filter(({ kind }) => kind !== "progress");
const structure = Object.fromEntries(
  Object.entries(catalog.structure ?? {}).filter(([key]) => !key.startsWith("progress.")),
);
const smaller = validateCatalog({ ...catalog, catalogId: "acme.ui@1", definitions, structure });
```

Leaving `structure` out is also valid, but then `structureCss` returns an empty sheet and your own CSS must build every part.

### Code that reads or overrides `style.padding`, `style.margin` or a grid shorthand

The style an implementation receives, `NodeContext.style` and the result of `styleDeclarations` now hold longhands for plain values. Before, an update that changed `padding` on a node with `paddingTop` could lose the top.

| 0.5.0 key | 0.6.0 keys |
|---|---|
| `padding` | `paddingBlockStart`, `paddingBlockEnd`, `paddingInlineStart`, `paddingInlineEnd` |
| `paddingInline`, `paddingBlock` | the start and end of that axis |
| `paddingTop`, `paddingBottom` | `paddingBlockStart`, `paddingBlockEnd` |
| the same names with `margin` | the same, with `margin` |
| `gridArea` | `gridRowStart`, `gridRowEnd`, `gridColumnStart`, `gridColumnEnd` |
| `gridColumn`, `gridRow` | the start and end of that axis |

Code that reads an old key finds nothing. Code that overrides a side writes the longhand:

```tsx
const Flush = ({ style, children }) => <div style={{ ...style, paddingBlockStart: 0 }}>{children}</div>;
```

A `/dom` implementation that writes only what changed must also remove the names that are gone. Horizontal text looks the same. In vertical text, a plain `paddingTop`, `paddingBottom`, `marginTop` or `marginBottom` now sets the block start or end instead of the physical side. Responsive values and every sheet are unchanged.

### `quickjsRunner`: the memory limit now covers everything

`memoryBytes` used to miss large buffers, strings and arrays. It is now a hard maximum on all the memory of a runtime: the engine and its kit (about 8 MiB), the inputs (about three times the size of their JSON) and whatever the widget holds. The default is 64 MiB, was 32.

- A trusted widget that holds more, or a render whose inputs are larger than about a quarter of `memoryBytes`, now gets `limit-exceeded` ("Render stopped: memory"). Raise the option.
- If you set `memoryBytes` yourself, check that it leaves room for your largest inputs.
- A value above 2 GiB throws `RangeError`.

```ts
import { quickjsRunner } from "@arnilo/liveframe-runner-quickjs";

const runner = await quickjsRunner({ memoryBytes: 128 << 20 });
```

### Browser conformance suites have two new cases

If you run `rendererBrowserSuite` or `domRendererBrowserSuite` in CI, an implementation that passed may now fail:

- `parts_are_built_as_the_catalog_says` runs when the catalog has a `structure` table. Your examples must draw every described part of the kinds they use. If your CSS overrides an entry, change the entry instead ([conformance](conformance.md#parts-built-as-the-catalog-says)).
- `a_style_update_draws_what_a_fresh_mount_draws` fails an implementation that writes a shorthand beside its longhands and then updates only one of them.

### A `NodeContext` built by hand

`NodeContext` in `/surface` has a new field, `recipe`: the name of the node's entry in the recipe and structure tables, such as `button.primary__critical`. The surface core fills it. Only code that builds the object itself, as a test double may, adds it.

## Compatible additions

You can adopt each of these when it suits you.

- **Describe how a primitive is built.** Add a [`structure` table](formats.md#the-structure-table) to your catalog and load [`structureCss(catalog)`](styling.md#app-primitive-css) after the base sheet and before your own primitive CSS. `classifyCatalogChange` calls the addition minor.
- **Draw without a browser.** Load [`surface.bundle.js`](packages.md#draw-without-a-browser) in an embedded JavaScript engine, read a design as values with `resolveDesign`, and prove the client with [`nativeRendererSuite`](conformance.md#prove-a-renderer-without-a-browser).
- **The starter's `primitiveCss`** is now generated from its table. Load it as before. Its declared type is `string`.
