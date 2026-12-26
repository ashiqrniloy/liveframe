# Prove your app's Liveframe contracts

The conformance kit checks what your app supplies to Liveframe: its catalog,
themes, design systems, primitive implementations, store and intent endpoint. Run it in CI when
any of those change. It ships no primitives, visual style, server or test runner.
The package is pre-1.0; install it and use the subpaths it exports.

| Suite | What it proves | What it leaves to your app or the library's tests |
| --- | --- | --- |
| `storeSuite` | Empty/missing records, keyed placement reads, immutable package versions (typed rejection), every valid id including long and non-ASCII ones, copy isolation, sorted placements, placement pages that cover every placement once in id order across a deletion between pages, the exact slot filter, bounded `limit` and forged cursors rejected at `/limit` and `/cursor`, state isolation by placement and scope, scope bounds with typed rejection, deletion across every scope, style keys, loadable records and a malformed sibling not blocking a load, a pinned placement (`widget.hash`) round tripping and refusing a package it does not name; when `tenants(name)` is supplied, that a second tenant reads, lists and loads none of the first tenant's records and keeps its own package versions; when the store has `putStateIf`, compare-and-set by canonical JSON, no write on a mismatch, copy isolation and scope isolation; when the store has `listPackages` or `listVersions`, identities only, sorted by id and code-unit version, and paged; when the store has `deletePackage`, that it removes one version only, keeps a tombstone that refuses another hash and restores the same one, and leaves its placement `not-found`; when the store has `load`, one answer per request in order, pinned libraries included, a missing placement as `undefined` and only the requested scope's state, so `loadPlacement` gives what separate reads give; when the store has `claimIntent`, a first claim, a repeat, concurrent claims of one id succeeding once, and isolation by placement and scope; when the store has `putPlacementIf`, a write only at the expected revision, a skipped revision rejected at `/revision`, a placement without `revision` read as 0, and concurrent writes at one revision succeeding once; when it also has `placementHistory`, replaced records newest first, pages and the `/limit` bound, no history from `putPlacement`, and history removed with its placement; when the store has `putOverrideIf`, `getOverrides` and `deleteOverride`, a write only at the expected revision per placement and scope, `/revision` and `/scope` rejections, answers in the requested scope order, a repeated scope rejected at `/scopes/<i>`, one override removed alone, and every override removed with its placement; persistence when `reopen` is supplied | Transactions, atomicity of `putStateIf`, `claimIntent` and `putPlacementIf` under real concurrent writers, pruning of old claims, tenancy of a store not run with `tenants`, authorization and durability under crashes |
| `servedSuite` | A missing key reads `undefined`; a first `put` needs `expected: undefined`; a stale `expected` writes nothing and resolves `false`; eight concurrent `put`s with one `expected` write once; keys are isolated, including long and non-ASCII ones, and a key outside 1 to 512 code points is a typed rejection at `/key`; `put` and `get` copy; `delete` removes the record | Atomicity under real concurrent writers across processes, eviction, expiry, size limits and durability under crashes |
| `catalogSuite` | Catalog, capabilities and manifest install; URL-named string props (`href`, `src`, `url` and names ending in `Href`, `Src`, `Url`) declare a `url` rule, a `pattern` or an `enum`; valid examples cover every kind/variant and every value of each declared axis; version compatibility when `published` is supplied | The library's validator algorithm, SDK internals and whether your primitives are accessible |
| `designSystemSuite` | Themes/design systems install, inheritance and recipe completeness, CSS projection (including that every extension a design system sets reaches the sheet as `--lf-p-<name>` and every axis combination gets its slot classes), no literal colour in supplied app sheets, the nested projection when the catalog has a slot kind, and (opt-in) recipe-derived contrast pairs | External imported sheets, pixel parity, native platform/assistive-technology audits and the library's CSS selector/preference algorithms |
| `rendererSuite` | Complete implementation registry, successful server rendering for each example × theme × design system, root slot/style output, fallback-only invalid arrivals with no implementation calls, every `refProps` value naming an element (`domId` rendered as an `id`), a binding that fails when evaluated drawing the node fallback in its place with a `binding-failed` event, and each example streamed with `renderToReadableStream` inside a `<Suspense>` boundary giving `renderToString`'s markup for that boundary with each node drawn once (an invalid variant streams only the fallback); for a catalog with a slot kind, `slot_nodes_draw_what_fill_returns`: each slot node draws what the filler returns for its name once (`data-lf-fill`), and at least one example holds a slot node | Content deferred until client mount, a progressive response whose boundaries resolve late, browser interactions and the renderer's internal caching/error-boundary machinery |
| `rendererBrowserSuite` | Hydration; streamed markup hydrating inside a `<Suspense>` boundary with no recoverable error, each node the server drew drawn once (only an implementation declared with `{ portal: true }` again, once the portal mounts) and an intent raised after hydration carrying the accepted revision (each example and the first `interactions` fixture); arrival rejection/recovery (fallback by default; `invalid="keep-last"` keeps the last tree's nodes, marked stale, with no implementation call), expected complete intents, focus/scroll/draft survival, switching without renders, styled-state reachability, declared overlay lifecycle and text bounds, `when`-false nodes never drawn, `setLocal` redrawing without reaching the host, compound `local` writes, `fromLocal` intents arriving complete, a live filter written with `$lower` matching in another case with no intent, a changed focus mark moving focus once, a confirm-required action sending nothing without `confirm` and carrying `confirmed` and an `intentId` once approved, a second emit held until the first is answered and then sent at the newer revision, a debounced event sending once, and an update of one of two overlapping style props drawing what a fresh mount draws | Undeclared overlay/input roles, unprovided interaction scenarios, timing budgets, production authorization and unsupported nested surfaces |
| `hostSuite` | Your intent endpoint, through your own transport and sessions: an offered action runs once; a stale revision, an intent the tree did not offer, changed arguments, an unconfirmed confirm-required action, a repeated intent id (in sequence and at once), a second run while the first is pending, and a post from another session are each refused with no operation started | Authorization policy, approval flows, what an operation does with its idempotency key, and transport security |
| `nativeRendererSuite` | A renderer without a browser, through a driver you write: an invalid arrival shows only the fallback and the next valid one recovers, an interaction raises exactly its complete intents, a `when`-false node is absent, `setLocal` redraws without reaching the host, a confirm-required action sends nothing without a yes, focus and local state survive a revision, a changed focus mark moves focus once, every node has its declared role and name, and every part the catalog describes has the sizes and placement of its entry | Text, colours, type, the order of siblings on the screen, drag, shortcuts, overlays' own behaviour, and whether your reports are true |
| `runnerSuite` | A runner's contract: every scenario of the packages you supply renders the tree the reference renderer produces, a hash mismatch is refused before loading, a thrown widget, a non-function default and an invalid tree are never `ok`, a widget that outlives `timeoutMs` is `limit-exceeded` and the next render succeeds, pinned libraries load, and the other package kind is refused with `invalid-document`; with `isolation: true`, no host global is reachable, no state survives a render, and infinite loops, memory bombs, deep recursion, one uninterruptible native call and forged results are contained; with `renderMany: true`, a batch answers in job order what each job answers alone | Your sandbox's configuration, the host operating system, side channels and anything the fixtures do not try |

## Language-neutral corpus

The package also ships `conformance/corpus/` as committed JSON, for ports that
do not run TypeScript. One directory per format holds the cases:
`catalog`, `theme`, `design-system`, `capabilities`, `manifest`, `ui-tree`,
`package`, `package-change`, `placement`, `placement-override`, `placement-rebase`, `style-record`, `served`, `elements`, `template` and
`tree-patch`. Shared documents live
under `conformance/corpus/common/`. Resolve a document through the package's
`exports`, under Bun or Node, so no path into `node_modules` is needed:

```js
const url = new URL(import.meta.resolve("@arnilo/liveframe/conformance/corpus/ui-tree/docs/valid.json"));
const tree = JSON.parse(await readFile(url, "utf8"));
```

`@arnilo/liveframe/conformance/hash/<file>.json` resolves the vectors and
`@arnilo/liveframe/package.json` the archive's own metadata. The library's own
suite in `src/__tests__/corpus.test.ts` runs every case through the reference
validators; a failing case must match the reference `(kind, pointer)` set
exactly and stay inside the 20-error bound. The `package` cases run through `verifyPackage`, with
`catalog` and `capabilities` inputs, so they pin the whole integrity check in
its order: shape, manifest and scenarios, the SDK-only import rule, then the
hash. A port that verifies packages must reproduce `hash-mismatch` at `/hash`
and `forbidden-import` at the offending line (`/code/<line>`).

The `tree-patch` cases run `applyPatch(base, doc)` followed, on success, by whole-tree validation with `catalog`, `capabilities` and `manifest`. Application failures point into the patch; final validation failures point into the resulting tree. A port may omit the incremental path (`validatePatched`, which checks only what a patch touched against a base the same validator accepted, and validates anything else whole). A port that has it must give exactly these results, errors included, on a known base and on an unknown one.

Each case has `{ inputs, options, expect }`. `inputs.doc` names the
document under test; any other input names a supporting document by role
(`base`, `catalog`, `capabilities`, `manifest`, `prev`, `theme`, `designSystem` or
`vocabulary`). All paths are relative to the case file and may not escape the
corpus root. `designSystem` names a parent for a `design-system` case; the case
document is also registered by its own `id`, so a two-document cycle can be
exercised. `options` is `{}` for most formats; `ui-tree` and `elements` may set
`maxErrors` and `limits`. `elements` cases always run with
`surfaceId: "corpus"` and `revision: 1`. An `elements` case that carries
`bound: { data, state?, context? }` renders its document as a data-bound surface
with `renderBound` ([spec §7.2](spec.md#72-the-sdk)) instead of `renderElements`;
the `bound-*` cases use `common/bound-capabilities.json` and
`common/bound-manifest.json`, an ephemeral manifest that declares one source.

A `template` case with a successful install expectation may also carry
`render: { inputs, limits?, expect }`. First run `validateTemplate` and check
the top-level `expect`. Then render the validated template using the same
catalog, capabilities and manifest, with `surfaceId: "corpus"` and `revision: 1`.
The inline `render.inputs` contains the widget's `params`, `state`, `data` and
`context`, with optional `actions`. Omit `render.limits` to use the default
render budget. Check `render.expect` against the render result using the same
error matching as for install.

```json
{
  "inputs": {
    "doc": "docs/manifest.json",
    "catalog": "../common/catalog.json",
    "capabilities": "../common/capabilities.json"
  },
  "options": {},
  "expect": {
    "ok": false,
    "errors": [{ "kind": "catalog-mismatch", "pointer": "/catalogId" }]
  }
}
```

A `package-change` case runs `classifyPackageChange(prev, doc, capabilities)` (spec §7.3): `inputs.prev` names the
older package, `inputs.doc` the newer one and `inputs.capabilities` the host's document. A case that classifies
carries the expected report as `expect.value`; a port compares the canonical JSON of its report with it. The valid
pairs are verified packages with real hashes; the rejected ones (a different `id` or `catalogId`, an undeclared
action or source) are matched on `(kind, pointer)` like any other case.

A `placement-rebase` case runs `rebasePlacement(doc, package, { overrides, readers })` (spec §7.4): `inputs.doc` names
the placement, `inputs.package` the new version, and the optional `inputs.overrides` and `inputs.readers` arrays of
overrides and of placements bound to it. A placement that fits pins the next record as `expect.value`; one that
needs review is a failing case whose expected errors are the review pointers.

`expect` is `{ "ok": true }`, `{ "ok": true, "value": ... }` or `{ "ok": false, "errors": [...] }`. Errors match
on `kind` and `pointer` only, as an unordered set. A port must reproduce that
set, not a message, and must stop at the same 20-error bound. The corpus pins
the fail-closed cases; it is data a port can execute without importing
Liveframe. Adding a case is additive; changing an existing case's expectation
requires a format version, as `docs/compatibility.md` says.

## Tree-diff vectors

`conformance/patch/diff.json` is an array of `{ name, prev, next, patch }` vectors. `prev` and `next` are complete UI trees; `patch` is the exact expected `liveframe/tree-patch/1` document. Resolve it with `import.meta.resolve("@arnilo/liveframe/conformance/patch/diff.json")`. `conformance/patch/bindings.json` holds the same vectors for a node's `when` and `bind` (added and removed by a `set`). `conformance/patch/fine.json` holds the vectors of `diffTrees(prev, next, { fine: true })` for `prop`, `splice` and an `insert` of `nodes`, each `{ name, prev, next, patch }`, and one rejection per malformed fine operation as `{ name, prev, patch, error: { kind, pointer } }`: `applyPatch(prev, patch)` must fail with that first error.

A port runs `diffTrees(prev, next)` and compares canonical JSON with `patch`, then checks that `applyPatch(prev, patch)` deep-equals `next`. Compare object properties independently of insertion order, preserving optional fields and array order. The vectors pin next-tree preorder, reverse removals, left-to-right inserts/moves, independent edits, optional-field deletion, object property order and the LF-17 one-row change on 679 nodes. They cover kind and parent changes too. The archive gate checks that every vector file ships.

Diff inputs must be previously validated and in SDK form, with empty children omitted. Explicit empty `children` arrays return `invalid-document`; send the original whole tree as fallback. Whole-tree validation still accepts that representation. Catalog/surface mismatch and non-increasing revisions also reject. Application remains structural: validate the complete result before accepting or serving it.

## Override vectors

`conformance/override/resolve.json` is an array of `resolvePlacement(base, overrides, chain)` vectors (spec §7.4).
A vector that resolves is `{ name, base, overrides, chain, resolved }`: a port merges the inputs and compares the
canonical JSON of its result with `resolved`. A rejected one is `{ name, base, overrides, chain, errors }`, matched
on `(kind, pointer)`. Resolve the file with
`import.meta.resolve("@arnilo/liveframe/conformance/override/resolve.json")`. The override record's own valid and
invalid cases are in `conformance/corpus/placement-override/`.

## Canonical-hash vectors

`conformance/hash/` ships committed arrays of hash vectors for ports. An accepted
vector is exactly `{ value, canonical, sha256 }`: `canonical` is the RFC 8785
text for `value`, and `sha256` is the lowercase hexadecimal digest of its UTF-8
bytes, without the `sha256-` package prefix. The files cover RFC 8785 Appendix
B's number table, the required ECMAScript number edges, key ordering by UTF-16
code units including non-BMP keys, escapes, non-BMP strings and rejected inputs.
`src/__tests__/hash-vectors.test.ts` runs every vector through
`canonicalJson` and the hash.

`library-packages.json` holds the same kind of vector for a library package (its manifest declares `exports`) and a package that depends on it: the dependent's manifest carries the library's `(id, version, hash)` pin, so the hash covers it, and its code holds the `__lf_lib0` header line. `template-library-packages.json` holds a template library (its manifest declares `exports`, names of its template's components) and a template package whose `$use` names one of them, so its manifest carries the pin.

`render-keys.json` holds render-key vectors: `value` is the key's input
(`hash`, `catalogId`, `params`, `state`, `data`, `context` and `actions`), and
`sha256` is the key `renderKey` returns. A host that omits `actions` hashes it
as `{}`.

`idempotency-keys.json` holds idempotency-key vectors: `value` is
`[placementId, scope, package.hash, origin.nodeId, origin.event, origin.intentId]`
and `sha256` is the `idempotencyKey` `handleIntent` hands `authorize` and
`dispatch` for it (spec §7.7).

`packages.json` holds package vectors, `{ package, hash }`: `hash` is `sha256-`
plus the lowercase hex SHA-256 of the UTF-8 canonical text of
`{ format, manifest, code, scenarios }` (the package without its `hash`). The
file includes the corpus's valid package and one with non-ASCII code and
scenario text. A TypeScript host gets the same value from `canonicalJson` and
`packageHash`, exported by `@arnilo/liveframe/pack`.

A rejected vector is `{ value, rejected }`, where `rejected` is
`"lone-surrogate"` or `"non-finite-number"`; a port must reject it with its
equivalent type error. JSON cannot carry a non-finite number or an unpaired
surrogate, so a value position may hold the tagged escape
`{ "$liveframe": "number", "value": "NaN" | "Infinity" | "-Infinity" }` or
`{ "$liveframe": "string", "codeUnits": ["D800", ...] }`, with UTF-16 code units
as four uppercase hex digits. A literal `$liveframe` key is therefore not
representable in a vector.

## Browser engines

The library's browser tests default to Chromium. Set
`LIVEFRAME_BROWSER=firefox` or `LIVEFRAME_BROWSER=webkit` to run the same suites
in another Playwright engine; CI runs Chromium through the normal check and both
others explicitly. The styling suite records two headless limitations:
Playwright WebKit 27.2 on Linux reports forced colours but does not apply them,
so forced-colour-only checks are skipped there; headless WebKit and Firefox do
not paint `backdrop-filter` in screenshots, so its pixel comparison is
Chromium-only while all three assert the computed style. See
[`plans/evidence/019-engines.md`](https://github.com/ashiqrniloy/liveframe/blob/main/plans/evidence/019-engines.md)
for versions, commands and results.

**Passing these suites does not prove isolation or authorization** (spec §14).
Reference runners are not sandboxes. The backend still resolves data as the
viewer, checks completed intents and revisions, and decides whether to execute
an action. The test page records intents; it never dispatches actions.

## Register cases with your test runner

`@arnilo/liveframe/conformance` needs neither React nor Playwright. Each suite
returns `ConformanceCase[]`: `{ name, run, timeout? }`. `run()` returns a promise;
`timeout` is milliseconds. Register cases inside a runner group when testing
multiple subjects, so their rule names remain distinguishable.

Supply `./host.ts` with your installed `catalog`, `capabilities`, a compatible
`manifest`, and `examples` (validated JSON UI trees). Its `styles` contains
`{ catalog, themes, designSystems, sheets }`; supply every installed inheritance
parent, and the contents of every app-owned CSS sheet. These can be a separate
catalog's styles if you test several catalogs. `sheets` is optional, but omitting
it omits the app-colour check. The scanner does not fetch `@import` URLs: supply
the imported contents too.

```ts
import { test } from "bun:test";
import { catalogSuite, designSystemSuite, storeSuite } from "@arnilo/liveframe/conformance";
import { memoryStore } from "@arnilo/liveframe/store";
import { catalog, capabilities, manifest, examples, styles } from "./host.ts";

const cases = [
  ...storeSuite({ create: () => memoryStore() }),
  ...catalogSuite({ catalog, capabilities, manifest, examples, published: catalog }),
  ...designSystemSuite(styles),
];
for (const c of cases) test(c.name, c.run, c.timeout);
```

Pass `contrast: true` to `designSystemSuite` to also fail on the
[recipe-derived contrast audit](styling.md#generate-three-independent-sheets), or
`contrast: { minimums: { text, largeText, nonText } }` to change its thresholds.
Without the option the suite is unchanged.

Use `import { test } from "vitest"` for Vitest, or
`import { test } from "@jest/globals"` for Jest; the registration loop is the
same. Configure those runners to compile your TypeScript/ES modules normally.
This repository executes the examples with Bun; Vitest/Jest execution has not
been verified here. The signatures were checked during plan 010 Task 1.

Replace `memoryStore()` with your own store factory to test its backend. Each
`create()` must return a fresh, empty, isolated scope, even if cases run in
parallel. It may return a promise. For persistent stores add `reopen(store)` to
open the **same scope** through a new store instance; otherwise the persistence
case is absent. The caller owns cleanup after the cases finish. Never point the
suite at production data.

`published` is your previously released catalog, not normally the new catalog
as in this smoke example. Omitting it omits the compatibility case. Breaking
changes must keep the catalog name and increase its major suffix; compatible
changes keep the same `catalogId`.

Every `(kind, variant)` needs a node in at least one catalog example, including
default variants. All trees must fit the supplied manifest and capabilities;
use a dedicated test manifest that permits their events. Missing coverage fails
with the missing pairs rather than silently skipping them. A catalog that
declares an icon prop (`str({ icon: true })`) needs an example that sets it:
`icon_props_refuse_an_undeclared_name` swaps in an undeclared name and expects
`invalid-prop` at the prop.

## Supply a browser page and renderer cases

Use `@arnilo/liveframe/conformance/react` for renderer work. It requires the
optional React and React DOM peers; browser tests also need your Playwright
installation and browser. The kit uses Playwright types and does not launch a
browser, bundle code or serve a page.

Your `./renderer-host.ts` exports `pageOptions: PageOptions`, containing
`{ catalog, capabilities, manifest, implementations, themes, designSystems,
fallback }`. Here `themes` and `designSystems` are complete, installed documents,
not just identities. Share this configuration between the test process and the
page. Load your primitives' structural CSS in the page as well. The page adds
`structureCss(catalog)` itself, before your CSS.

The app-owned page entry is:

```ts
import { conformancePage } from "@arnilo/liveframe/conformance/react";
import { pageOptions } from "./renderer-host.ts";

conformancePage(pageOptions);
```

Bundle and serve that entry in an otherwise empty HTML test page with your usual
app tools. Use **development or profiling React**: ordinary production React
disables `Profiler` callbacks and the page fails with an actionable message
instead of hiding descendant renders. Import no widgets, package loader or
backend host module into the client entry. Only trees cross into the page.

`conformancePage` installs the projected sheets and exposes
`window.liveframeConformance`: `mount(tree, styles)`,
`hydrate(markup, tree, styles)`, `switch(styles)`, `configure(settings)`, `release()`, `intents()`,
`emissions()`, `events()` and `renders()`.
`configure({ confirm?, hold? })` sets how the page answers intents from the next mount: `confirm: true` passes a
`confirm` that approves every request (without it the surface has no `confirm`), and `hold: true` makes `onIntent`
return a promise that settles when `release()` is called, as a host's does while its answer is in flight.
`emissions()` records `{ intent, origin }` together; `intents()` preserves the intent-only view;
`events()` returns what the surface reported to `onEvent`, such as `focus-missed`.
The browser interaction cases check each recorded origin and completed intent with
`checkOffered(tree, origin, intent, validator)`.
`styles` has `{ theme: { id, version }, designSystem: { id, version } }`, naming
installed documents. Normally the browser suite drives these methods. Fixture
callbacks can mount a higher-revision tree to model a host response; they must
retain the current style identities.

In your test process, create the cases with this compiled helper, then register
them with the same loop above:

```ts
import type { Page } from "playwright";
import { type BrowserFixtures, type PageOptions, rendererBrowserSuite, rendererSuite } from "@arnilo/liveframe/conformance/react";

function rendererCases(
  options: PageOptions,
  serverExamples: readonly unknown[],
  hydrationExamples: readonly unknown[],
  fixtures: BrowserFixtures,
  page: () => Promise<Page>,
  url: string,
) {
  return [
    ...rendererSuite({ ...options, examples: serverExamples }),
    ...rendererBrowserSuite({ ...options, examples: hydrationExamples, fixtures, page, url }),
  ];
}
```

Call `rendererCases(pageOptions, serverExamples, hydrationExamples, fixtures,
() => browser.newPage(), url)` during test registration. Start your server and
browser in the runner's before-all hook and close them in its after-all hook;
the callback reads `browser` when a case runs. Each browser case requests its
own page, navigates to `url`, crosses every theme × design-system pair and
closes the page in `finally`. Supply at least two distinct theme identities and
two design-system identities for switching. A browser case's runner timeout is
120 seconds per theme × design-system pair, and its Playwright operations time
out after 10 seconds.

### Parts built as the catalog says

For a catalog with a [`structure` table](formats.md#the-structure-table) both
browser suites add one case, `parts_are_built_as_the_catalog_says`. It mounts
your examples and your state, survival and overlay fixtures, and compares the
computed style of every drawn part with its entry: how it arranges its content,
where it is placed, its fixed minimum and maximum sizes, a fixed width or height
nothing can stretch, and that a part with `hidden` is not shown. A difference
names the part and the word:

```text
tab.default.root: "minHeight" is 2.25rem in the catalog, 0px on the page
```

- App CSS that overrides an entry on purpose fails: change the entry.
- What a style prop or the implementation sets inline wins, and is not compared.
- A part with an entry must be drawn at least once. If the case reports `no
  element carries its slot class`, the implementation forgot the class, or no
  example or fixture draws the part (an icon, a heading in a formatted text).
- The case does not compare content-dependent sizes, alignment or overflow, and
  a catalog without a table does not get it.

### Style updates that draw what a fresh page draws

Both browser suites add `a_style_update_draws_what_a_fresh_mount_draws`. It
gives the root of your `survival` tree `padding` and `paddingTop`, sends a
revision that changes only `padding`, and compares the root's four computed
paddings with a page that mounted the second tree directly:

```text
Padding is 8px 8px 8px 8px after an update of padding beside paddingTop, and 4px 8px 8px 8px on a fresh mount
```

It fails for an implementation that turns the longhands in `style` back into a
shorthand, or lays its own `padding` over them, and then writes only what
changed. Pass `style` through, or override single longhands
([renderer guide](renderer.md#implement-each-kind)).

You get the case when the `survival` tree's root is of a kind whose `styleProps`
name both `padding` and `paddingTop` and the catalog declares at least two space
names. It compares nothing for a design system that gives every space name the
same length.

Keep example sets explicit:

- Catalog examples cover all kinds and variants.
- Server root-presence examples must have **SSR-visible nodes**. Portals are
  undefined until mount; overlay content, inactive panels and menu items may
  deliberately emit no server markup. Use fixtures whose nodes are visible on
  the server for root checks; missing roots are never silently exempted.
- Hydration examples can include deferred content: the server output must
  hydrate without warnings or recoverable errors. Browser interaction/state/
  overlay fixtures must then open that content and exercise it after mount.
- The Suspense case counts committed draws per node, so a hydration React
  restarts is not a second draw, and an implementation's own state updates are
  not counted. An implementation that draws portal content on the server fails
  it with a hydration mismatch: portal content belongs in the client's markup
  only.

## Prove a `/dom` registry

An app that draws with `@arnilo/liveframe/dom` uses `@arnilo/liveframe/conformance/dom` instead. It imports no
framework. The cases are `/conformance/react`'s, defined once and mounted through `/dom`; the two subpaths differ
only in how they mount. `/dom` has no server rendering, so the structural cases of `rendererSuite()` (registry,
surface attributes, root slot classes and styles, invalid arrival, references and failed bindings) run on your
page, under the same names, before the browser cases. There is no hydration case.

The page entry calls `domConformancePage()` with `{ catalog, capabilities, manifest, implementations, themes,
designSystems, fallback }`, where `implementations` are your `/dom` bindings and `fallback` returns a new element
each call. Pass `element: true` to mount through `<lf-surface>` in shadow mode instead of `mount` in the light DOM
(and optional `sheets` for primitive structural CSS): the page adopts the projected sheets into the element's shadow
root and adds none to `document.head`, and every shared browser case pierces the open shadow root:

```ts
import { domConformancePage } from "@arnilo/liveframe/conformance/dom";
import { domPageOptions } from "./dom-host.ts";

domConformancePage(domPageOptions);
```

It exposes the same `window.liveframeConformance` API as `conformancePage()`, without `hydrate`, and counts each
`draw` call as a render, so it needs no development build. In the test process:

```ts
function domCases(options: Omit<DomSuiteOptions, "page" | "url">, page: () => Promise<Page>, url: string) {
  return domRendererBrowserSuite({ ...options, page, url });
}
```

`options` holds the page options without `fallback`, plus `examples` (the structural examples, which must cover
every node kind your structural checks should see) and `fixtures`, the same `BrowserFixtures` as for React.
Register the cases as above. Overlay implementations draw into `node.portal`, and own the scroll lock, the inert
background and the exit animation, as React Aria does for a React app.

## Describe your app's interactions and lifecycle

Export fixtures typed as `BrowserFixtures`. Locators are functions
`(page: Page) => Locator`, targeting your actual controls and affected slots.
They must work across all supplied themes and design systems. Use genuine user
interaction and tree props; do not manufacture state attributes in the DOM.

| Fixture field | Required contents and behavior |
| --- | --- |
| `interactions` | Nonempty array of `{ tree, act(page), intents }`. Drive local interactions with expected `[]`; supply state/action interactions with the exact complete intent array. Each entry starts on a fresh page. |
| `survival` | `{ tree, next, focus, scroll?, input? }`. `next` has the same surface id and a higher revision; retain stable node ids/ancestry, and reorder relevant siblings. `focus` locates a focusable element. Optional `scroll` must actually overflow; optional `input` holds an uncommitted draft. The suite also sends the old tree as a stale arrival. Use a root whose kind takes `padding` and `paddingTop`, so the [style update case](#style-updates-that-draw-what-a-fresh-page-draws) runs: it replaces the root's padding props. |
| `local` | `{ tree, show(page), hide(page), gated }`. The tree gates a node with a `when` on local state, hidden on arrival; `show` and `hide` raise `setLocal` events (for example two buttons) that draw and remove it, and `gated` locates it. The suite checks the node is absent, drawn, then absent again, and that no intent reached the host. |
| `compound` | `{ tree, act(page), intents, gated }`. `act` raises a host intent that carries `local` writes; one of them draws the hidden node `gated` locates. `intents` is the exact complete intent array, without `local`. |
| `fromLocal` | `{ tree, act(page), intents }`. `act` writes local state (for example by typing into a field bound with `setLocal`), then raises an action that reads arguments `fromLocal`; `intents` holds the filled action. |
| `filter` | `{ tree, act(page), match(page), miss(page) }`. Every catalog needs it. The tree holds a field that writes a local string with `setLocal` and two rows whose `when` lowers both sides, `{ "$contains": [{ "$lower": { "$path": "self.text" } }, { "$lower": { "$path": "local.<key>" } }] }`; `act` types text in another case than the rows (committing it if the field writes on blur). After it, the row `match` locates is drawn, the row `miss` locates is not, and no intent reached the host (`live_filter_ignores_case_without_a_host_intent`). |
| `focus` | `{ tree, next, target }`. `next` is a later revision of `tree` whose `focus` names a different node, and `target` locates that node's focusable element, which must carry the node's `domId`. The suite blurs, mounts `next` and expects focus inside `target`; it then blurs again and mounts a higher revision with the same mark, which must not move focus. |
| `confirmation` | `{ tree, act(page), intents }`. Needed when the capabilities mark an action `confirm: true`. The tree offers such an action and `act` raises it. On a page with no `confirm`, the suite expects nothing to reach `onIntent` and an `emit-rejected` (`no-confirm`) event. With an approving `confirm`, it expects `intents`, each origin carrying `confirmed: true` and an `intentId`, and passing `checkOffered`. |
| `queue` | `{ tree, act(page), intents }`. `act` raises one host intent, for example by pressing a button; `intents` is what one act sends. With `onIntent` held, the suite acts twice and expects only the first send. It then mounts `tree` at the next revision, releases the answer, and expects the second send at that revision, with its own `intentId`, offered by the newer tree. |
| `debounced` | `{ tree, act(page), intents }`. Needed when a catalog event declares `debounceMs`. The tree binds such an event, and `act` raises it several times well inside its `debounceMs`. The suite waits for the send and expects exactly `intents`: one intent, carrying the last value. |
| `selection` | `{ tree, act(page), intents }`. Needed when a catalog event carries a selection. The tree binds such an event, and `act` makes the primitive raise a selection and then raises the bulk action that sends it, for example through a local key in selection form and `fromLocal`. The suite expects exactly `intents`, the selection complete: its `mode` and every key. Over a handle-backed collection, see `resources`. |
| `resources` | `{ tree, read(page), page, rows }`. Needed when a catalog kind declares a handle prop. The tree holds a node of such a kind with a handle value, and its implementation reads a page of it when drawn (in an effect); `read` makes it read another, for example by pressing a "Load more" button. `page` is a valid answer for the handle's collection, and `rows` locates what the primitive draws from it. The suite answers with `page` and expects `rows` drawn and the fetcher asked for the node's own handle (`valid_page_reaches_the_implementation`); answers with `page` plus a member no page may hold and expects no row drawn, the node fallback and `resource-rejected` (`rejected_page_draws_the_node_fallback`); makes the fetcher reject and expects `resource-failed` without the error's text and no fallback (`failing_fetcher_raises_resource_failed`); and reads several pages and expects no intent (`page_reads_raise_no_intent`). When a manifest action takes a collection handle and a selection, it also runs the `selection` fixture with the fetcher answering `page` (`select_all_over_a_handle_sends_one_small_selection`): the fixture's `act` should select all, clear rows on a later page and raise the bulk action, and its `intents` must carry the handle a drawn node holds and an `exclude` selection, with no row of `page` in them. A fixture that needs other rows on later pages answers them itself, as the starter's does. |
| `states` | Map from `"kind.variant.state"` to `{ tree, target, drive? }`. Required for every non-rest state except `alternate` (a sibling position, not something a tree prop drives), including the catalog's app states, whose resolved declarations differ from rest in any installed system. `target` carries the root slot class or an affected slot's class and must match the spec §6.4 selector. Without `drive`, hover/active are driven automatically; other states come from tree props. Supply `drive` for keyboard focus or opening deferred content. Missing keys are reported. |
| `view` | `{ tree, write(page), stored, shows(page, value), changed }`. Needed when a catalog kind declares `viewState`. The tree holds a node of such a kind; `write` makes its implementation store a value through `view.set`, for example by pressing a button. `stored` is a value the kind's `viewState` admits, and `shows` tells whether the primitive draws as a value says. `changed` is a later revision in which that node's id has a kind whose `viewState` `stored` does not fit, or that declares none. The suite writes and expects `onViewState` to receive the node's value, the primitive to draw it, and no intent (`view_write_is_validated_and_saved`); mounts with `stored` and expects it drawn (`stored_view_state_is_restored`); mounts with a value no `viewState` admits and expects `view-dropped` without the value and no fallback (`invalid_stored_view_state_is_dropped`); and mounts `changed` over `stored` and expects `view-dropped` (`view_state_of_a_changed_kind_is_dropped`). |
| `upload` | `{ tree, act(page) }`. Needed when a catalog event carries a handle. The tree binds such an event into an action whose argument is a handle of a file resource, and `act` makes the primitive upload a file through `upload(file, { resource })` and raise the event with the handle it got back. The page's uploader answers a handle of whatever resource was asked for: the suite expects one intent carrying it and no `upload-rejected` (`upload_emits_the_uploaders_handle`). It then fails the uploader, removes it, and answers another resource's handle and a bare string, and expects `upload-rejected` each time, without the uploader's error text and with no intent (`rejected_upload_raises_upload_rejected`). |
| `shortcuts` | `{ tree, focus(page), input(page), conflict }`. Every catalog needs it. `tree` gives nodes `keys` (spec §9) whose events raise host intents: a `"surface"` chord with `mod` or `ctrl`, a `"surface"` chord with no modifier, and a `"node"` chord, on the node whose element `focus` locates, that a `"surface"` shortcut also holds; `input` locates a text input in it. In `conflict`, two nodes under a `when` that is true from the start hold one `"surface"` chord. Each node with `keys` puts its `domId` on its focusable element, or its shortcut fails closed. The suite presses each chord with Playwright (`mod` is `ControlOrMeta`) and expects: the `mod` chord with the wrapper focused raises its node's event once, offered (`shortcut_dispatches`); the shared chord raises the surface holder with the wrapper focused and the node holder with `focus` focused (`shortcut_scope`); the conflict's first holder raises and one `shortcut-conflict` names both (`shortcut_conflict_is_reported`); and the bare chord raises nothing from `input` but does from the wrapper, while the `mod` chord fires from `input` (`shortcut_does_not_fire_in_a_text_input_without_a_modifier`). |
| `reorder` | `{ tree, items(page) }`. Needed when a catalog event has the reorder role. `tree` holds a node whose reorder event raises a host intent, with at least three children; `items` locates the elements its implementation drew for them, in drawn order, each focusable. The suite drags the first item past the last with the mouse and expects one offered intent from that node (`reorder_by_pointer_sends_one_intent`); presses Space, ArrowDown and Space on the first and expects one, then draws the next revision with the first two children swapped and expects focus on the moved item (`reorder_by_keyboard_sends_one_intent`); and presses Space, ArrowDown, ArrowDown and Escape and expects nothing (`reorder_cancelled_with_escape_sends_nothing`). |
| `drop` | `{ tree, source(page), target(page) }`. Needed when a catalog event has the drop role. `tree` holds a drag source and a drop target that accepts its type and whose drop event raises a host intent; `source` is focusable. The suite drags the source onto the target with the mouse (`drop_by_pointer_carries_the_source_payload`) and presses Space, ArrowDown and Space on it (`drop_by_keyboard_carries_the_source_payload`), each time expecting one offered intent from the target. |
| `overlayKinds` | Array declaring **every overlay kind in your app**, e.g. `["dialog"]`. The catalog does not identify overlays. |
| `overlays` | One or more `{ kind, tree, open, close, content, backdrop, background, exitCss }` entries covering each declared overlay kind. Each validated tree contains its explicit `kind`. Mount a **closed tree**, then let `open(page)` open it after the portal mounts. `close(page)` requests closure. Locators identify the content, backdrop and a background control. |
| `textInputKinds` | Array declaring **every bounded text-input kind**, e.g. `["textField"]`. The catalog does not identify text inputs. |
| `textInputs` | Entries `{ kind, tree, field, maxLength }` covering each declared input kind. Use an initially empty bounded field and a carried-value event so typing/blur emits the complete string intent. The suite types astral characters past the bound and checks both the field and latest emitted value by Unicode code point. Native HTML `maxlength` counts UTF-16 units and is insufficient. |

The confirmation cases pass with nothing to check when the capabilities mark no action `confirm: true`, and
the debounce case when no catalog event declares `debounceMs`, the resource cases when no kind declares a handle
prop, and the view cases when no kind declares `viewState`. `rendererSuite()`'s `server_render_fetches_nothing` renders each example with a fetcher that must never be
asked. `queue` is always needed. No case waits a fixed
time or asserts one; the debounce case waits for the send itself.

Use empty declaration arrays only when the app has no such kinds. Omitting the
arrays leaves those roles undeclared; the kit cannot discover that omission.
Declaring a kind without its fixture fails and names the kind.

For overlays, `background(page)` must locate a real background control even
while hidden from accessibility queries (for example, use `includeHidden: true`
with a role locator). The page must scroll while the overlay is closed. The
suite checks scroll locking, inert/hidden background ancestry, pointer hit testing
against the backdrop and no background intent while open. Both content and
backdrop must retain the surface's theme/design-system scope. Backdrop ancestors
must have opacity 1 and no filter that prevents sampling the page behind them.

While each declared overlay is open, `announcement_is_spoken_once_in_order`
expects the surface's live regions (`[data-lf-live]`, the portal's first
children) to be neither `inert` nor `aria-hidden`. `openOverlay` and React Aria
leave them audible; a behaviour library that hides everything outside the
dialog must exempt them. `overlay_responsive_values_follow_the_surface` expects
the portal to stay a fixed, viewport-sized box that is not a query container,
so do not give the portal `container-type`.

Supply `exitCss` that starts a measurable exit animation on your implementation's
exit marker, even if the installed recipes have no exit motion. Include a
`prefers-reduced-motion: reduce` override disabling that animation. The suite
requires content to stay mounted through exit and disappear afterward; reduced
motion must start no exit animation. A known proof implementation issue with
initially-open dialogs remains tracked in plan 010 Task 10; closed-then-open
fixtures do not establish that separate first-arrival behavior.

## Prove your intent endpoint

`hostSuite` posts intents to your app's real endpoint and checks that each one it
must refuse is refused with no operation started (law 4). It drives only your
callbacks and imports nothing from `/host`, so it proves a backend written in any
language.

```ts
import { test } from "bun:test";
import { hostSuite } from "@arnilo/liveframe/conformance";
import { capabilities } from "./app.ts";

for (const c of hostSuite({
  sessions: [alice, bob],
  open: async (session) => (await getSurface("home", session)).tree,
  post: async (intent, origin, session) => ({ refused: (await sendIntent("home", { intent, origin }, session)).status !== 200 }),
  dispatched: () => operationsStarted,
  hold: () => holdNextOperation(),
  capabilities,
}))
  test(c.name, c.run, c.timeout);
```

- `open(session)` loads the fixture surface as your page would and returns its tree.
  The tree must offer an action that takes no input value; the suite completes it and
  mints its own `intentId`s.
- `post(intent, origin, session)` sends through your transport as that session.
  Answer `refused: true` when your app did not accept the intent. `handleIntent`
  reports some refusals (`duplicate`, `busy`, changed arguments on an offered action)
  as a success that changes nothing, with an `intent-refused` event: count those too.
- `dispatched()` is how many operations your app has started; count at the start of
  `dispatch`, not when it returns.
- `hold()` makes the next operation wait until the returned function is called. The
  pending case needs it: while the first run is held, a second post must start
  nothing. A host that serialises calls passes; it answers the second post later.
- Every case uses `sessions[0]`. `sessions[1]` only posts the first session's intent
  and must not reach that surface, so give it a session that has loaded nothing.
- The cases are `host_runs_an_offered_action`, `host_refuses_a_stale_revision`,
  `host_refuses_an_intent_the_tree_did_not_offer`, `host_refuses_a_posted_navigate`,
  `host_refuses_changed_arguments`,
  `host_refuses_an_unconfirmed_action`, `host_dispatches_a_duplicate_intent_id_once`,
  `host_refuses_a_second_run_while_the_first_is_pending`,
  `host_refuses_another_sessions_surface` and `host_refuses_a_forged_handle`.
- `host_refuses_a_forged_handle` applies when `capabilities` declare an action with a
  handle argument. The surface must then offer such an action, not confirm-required,
  that binds an event into the handle argument or holds a handle in it. The suite
  fills the argument with a handle your app never issued, or replaces the held
  handle's token with one, and expects a refusal and no operation. A host built on
  `handleIntent` passes when its `verifyHandle` accepts only tokens it issued to the
  viewer; a held handle is also refused by the offered check. With no such action
  in `capabilities`, the case passes with nothing to check.
- A case whose precondition your app cannot meet fails: the unconfirmed case needs an
  action with `confirm: true` in `capabilities` and on the surface, the pending case
  needs `hold`, the duplicate case needs a store with `claimIntent` (or your own
  claim), and the session case needs two sessions. Name it in `skip` to opt out. A
  minor release may add a case.

## Prove a renderer without a browser

`nativeRendererSuite` judges a client that draws with its own toolkit
([how to write one](renderer.md#draw-without-a-browser)). It talks to the client through a driver
of five calls. Every argument and answer is JSON, so the client may be another
process in any language.

```ts
import { test } from "bun:test";
import { nativeRendererSuite } from "@arnilo/liveframe/conformance";
import { catalog, capabilities, manifest } from "./host.ts";
import { driver, fixtures } from "./native-client.ts";

for (const c of nativeRendererSuite({ catalog, capabilities, manifest, driver, fixtures }))
  test(c.name, c.run, c.timeout);
```

| Call | What the client does |
| --- | --- |
| `open({ catalog, capabilities, manifest, confirm })` | Starts a new surface that shows nothing and has sent nothing. `confirm` is the user's answer to every confirmation. |
| `show(tree)` | Takes an arrival, as from its host. It may be invalid. |
| `report()` | Says what is on the screen now. |
| `operate({ node, slot?, index?, do })` | Does what a user does to a part: `press`, `focus`, or `type` with a `text` that replaces what the part holds. It goes through the client's own input path and never raises an event itself. |
| `intents()` | Lists everything handed to the host since `open`, as `{ intent, origin }`. |

A call settles once what it did is on the screen. `report()` answers:

- `fallback`: whether the whole-surface fallback shows; `focus`: the node that has the
  keyboard focus, or null; `window`, and `rem`: what `1rem` is in the unit of every box.
- `nodes`: every drawn node in tree order, with `accessible`, the roles and names the
  platform's accessibility tree holds for the node itself, and `parts`, exactly one of them its `root`.
- Each part has its `slot`, the `states` it is in itself, `place` (`flow`, `over`, `pinned` or
  `cover`), `em` (its font size), `hidden` (it, or something that holds it, is hidden) and `box`,
  its measured border box in the window, or null when hidden. Add `floor` when padding
  and borders are wider than the size the table gives.

The fixtures are trees with the steps to take in them:

- `examples` together draw every kind of the catalog, and a part for every key of its
  `structure` table, in the variant and state the key names, apart from `hover`, `active` and
  `alternate`. `unreachable` names other states that no step can bring about, such as one that holds during a
  drag; their entries are not judged. `closed` names nodes with no child on the screen after the steps. The client still
  reports such a node, with a hidden root when nothing of it shows. A node whose children stay visible while it is
  closed, such as a tooltip around its trigger, must be open: give each its own example. Draw two states at once
  where the table gives both an entry: only then does the case see which one wins.
- `interactions`, `local`, `survival` and `focus` drive the other cases, and `confirmation` is
  needed when an action has `confirm: true`. `semantics` gives the role of each library
  `semantics` value your examples use, since the catalog does not state it.

A catalog without a `structure` table gets no parts case, and one without a
confirm-required action no confirmation case. Anything else that is missing fails: a field left
out of a report fails at its pointer. The suite trusts the reports. It cannot tell whether a box was
measured, or whether a `floor` is real, so take both from your layout and never from the table. It judges a part's `place`
only where the table states one. It does not judge
the role of a node whose definition says `generic`, text, colours or type.

## Prove a runner

A runner is the app's sandbox plugged in as `Runner` (spec §7.5). `runnerSuite` proves
what it claims, with the same cases for the reference runners and for yours.

```ts
import { test } from "bun:test";
import { runnerSuite } from "@arnilo/liveframe/conformance";
import { catalog, capabilities, packages } from "./host.ts";
import { myRunner } from "./runner.ts";

for (const c of runnerSuite({ runner: () => myRunner(), catalog, capabilities, packages, isolation: true }))
  test(c.name, c.run, c.timeout);
```

- `packages` are verified packages packed against `catalog` and `capabilities`; each scenario is
  rendered through your runner and through the reference renderer (`inProcessRunner` for code,
  `templateRunner` for templates), and the two trees must be equal.
- `runner` is called once per case, so a case that kills a runner leaves the next one a fresh
  runner; it is closed afterwards when it has `close()`.
- `accepts: "template"` (or `"code"`) says which package kind the runner renders; the other kind
  must be refused with `invalid-document`. `templateRunner` is `"template"`.
- `timeoutMs` (default 100, at most 200) is the limit handed to the probes that must be stopped,
  and `slackMs` (default 1000) how much longer a stopped probe may take to report. Renders that
  must succeed get 5 s, which covers a worker's or child process's start.
- The contract cases are named `runner_returns_render_tree`, `runner_refuses_hash_mismatch`,
  `runner_reports_thrown_widget`, `runner_rejects_non_function_default`,
  `runner_never_accepts_invalid_tree`, `runner_bounds_time`, `runner_loads_libraries` and
  `runner_returns_render_tree_for_supplied_packages`. `runner_loads_libraries` probes a code
  library and, for a runner that accepts templates, a template library: the dependent template
  renders with it, a library with other content under the pinned version is `hash-mismatch`, and
  one not supplied is `not-found`.
- `isolation: true` adds `runner_isolation_no_host_globals`, `…_no_state_between_renders`,
  `…_infinite_loop`, `…_memory_bomb`, `…_deep_recursion`, `…_native_hold`,
  `…_channel_is_not_writable` and `…_render_cannot_answer_another`. Claim it only for a runner
  that contains hostile code: `inProcessRunner`, `workerRunner` and `templateRunner` do not (the
  first two fail these cases by design; `templateRunner` runs no author code, so there is nothing
  to contain). A same-thread runner hangs on the loop cases.
- `renderMany: true` adds `runner_render_many_answers_in_job_order` (a batch with failing jobs
  between good ones answers what each job answers alone, in order) and
  `runner_render_many_answers_an_empty_batch`; with `isolation: true` also
  `runner_isolation_render_many_held_job` (a job held in one native call is `limit-exceeded`, and
  the jobs around it render). Each fails when the runner has no `renderMany`.
- `concurrent: true` adds `runner_concurrent_render_answers_while_one_is_held`: it holds one render
  in a native call under a long limit and asks for another, which must answer first. Claim it
  only for a runner that renders concurrently, such as `quickjsRunner({ concurrency: 2 })`; a
  runner that serialises fails it.
- `conformance/runner/fixtures.json` (`@arnilo/liveframe/conformance/runner/fixtures.json`) is the
  same catalog, capabilities, packages and probe table as one document, so a runner written in
  another language can run the cases itself. Each probe names the package, the libraries it needs,
  and what must come back: a tree containing a text, or a failure of a given kind. A probe marked
  `timed` must end within `timeoutMs` + `slackMs`, and the next render must succeed.

## Read failures and reproduce the examples

A failed case rejects with `ConformanceFailure`, an `Error` with `rule`, `spec`
and bounded `details` (strings or `LiveframeError` entries). Report all three;
validation diagnostics include JSON pointers. Fix the named implementation or
missing fixture instead of filtering out a case to get a pass.

[`conformance-guide.test.ts`](https://github.com/ashiqrniloy/liveframe/blob/main/src/__tests__/conformance-guide.test.ts) compiles
and registers the data examples against the memory store and shared proof data,
checks the documented snippets against their executable sources, runs the
server cases and hydrates the documented page entry in Chromium. The dedicated
conformance tests separately run full browser fixtures and broken subjects.
Vitest/Jest, other browsers, pixel parity and a native accessibility audit are
separate evidence, not established by this guide test.
