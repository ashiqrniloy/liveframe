# What 0.6.0 gives adopters

0.6.0 was released on 2026-12-28. It describes how a primitive is built as data, and lets a client that has no browser draw from it. Use the [migration guide](migration-0.6.md) for upgrade steps and the [compatibility policy](compatibility.md#060) for what this minor changes. Sections refer to the [specification](spec.md). What it does not deliver, and its known limits, are [at the end](#known-limits).

## New

| Item | Problem | Shipped API or behavior | Spec | Limit |
|---|---|---|---|---|
| The structure table | How a part is built (its arrangement, size, alignment, placement, overflow and line handling) existed only in each app's CSS, so no other client could read it. | `Catalog.structure`, an optional closed table keyed as recipes are (`Structure`, `StructureEntry`), with `catalog.json` to match. `validateCatalog` refuses any other word, CSS text included, at its pointer. None; a catalog without the table is unchanged. A 0.5.0 validator refuses a catalog that has it, so update every validator first. | §5 | Words that share a CSS property are stated together by a state; two states do not combine them. |
| `structureCss` | Apps wrote that CSS by hand. | `structureCss(catalog, { nested? })` in `/css` returns one deterministic sheet under the slot classes. None; a host that adopts the table loads the sheet between the base sheet and its own primitive CSS. | §6.4 | Empty for a catalog without a table. |
| The starter's table | The starter's structure was CSS text. | `starter.ui@1` and `starter.ui@2` carry a `structure` table, and `primitiveCss` is generated from it. None for the value. A host that takes a kind, variant or slot out of the starter's catalog takes the entries that name it out of `structure` as well. A host that runs the browser conformance suites on the catalog gets `parts_are_built_as_the_catalog_says`. | §5, §13 | 2,153 bytes gzipped, was 1,818. |
| `resolveDesign` | A client without CSS had to rebuild the cascade of recipes and states. | `resolveDesign(system, { catalog, registry, density? })` returns a `ResolvedDesign`: values and motions as literals, and `part(recipe, slot, states?, rootStates?)`, a `ResolvedPart` with the finished recipe and structure of one part. A surface's `NodeContext` names its entry as `recipe`. None; a host that builds a `NodeContext` by hand, as a test double may, adds the field. | §6.2, §11 | The table does not say which part sits inside which. Style props are not resolved; the [renderer guide](renderer.md#draw-without-a-browser) lists their rules. |
| `surface.bundle.js` | An app with an embedded JavaScript engine had to bundle the surface core itself. | `@arnilo/liveframe/surface.bundle.js`: one import-free ES module with the root exports and `/surface`. It needs no host API and cannot run widget code. | §13 | Some engines grow with every patch; see [long sessions](renderer.md#draw-without-a-browser). |
| `nativeRendererSuite` | Such a client had no way to prove itself. | `/conformance` judges it through `NativeRendererDriver`, five calls that carry JSON, given `NativeRendererSuiteOptions`. | §13 | It trusts what the client reports. |

## Repaired

| Item | Problem | Shipped behavior | Spec | Limit |
|---|---|---|---|---|
| The QuickJS runner's memory limit | A widget that held many buffers, strings or arrays passed `memoryBytes`; one reached over a gigabyte under a 32 MiB limit. | Each runtime has its own memory with a hard maximum, and a render that needs more is `limit-exceeded`. The default is 64 MiB. | §7.5 | The bound is per runtime. A child process may hold several ([security model](security.md#what-the-quickjs-runner-isolates)). |
| Style updates | In `/react`, a revision that changed `padding` on a node with `paddingTop` could lose the top. The same held for `margin` and grid placement. | Plain values are written as longhands, and no two style props set the same side. Both browser suites check it with `a_style_update_draws_what_a_fresh_mount_draws`. | §6.3 | A revision that only reorders the keys of `style` changes nothing on the page. |

`Catalog` and `catalog.json` are the only widened format. For the schema: None; existing catalogs stay valid.

## Known limits

- **No real native client has used the suite yet.** It has been run against a test renderer in QuickJS that draws no pixels.
- **The suite does not judge everything.** It trusts the client's report, and does not check text, colours, type, the order of siblings or the role of a `generic` node. Its driver has no drag or shortcut. States that no step can bring about, such as a drag, are listed by the app in the fixtures' optional `unreachable` field.
- **Three defects in the design-system sheet, each only with an unusual density.** A density that overrides a breakpoint moves overlays but not the surface. A density recipe with `motion: "none"` does not switch the default's motion off. Under reduced transparency, a density's colour gives way to the default's.
- **Inside an overlay,** what is below a node that states `container: "none"` does not see the surface's width.
