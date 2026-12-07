# 051 Resource design: handles, declared resources, pages, view state and upload

Design for plan 051 Task 1 (`0.5.0`, 2026-12-07). It settles the two boundary questions the [scope-extension decision](../../decision-logs/2026-12-05-1641-release-0-5-0-scope-extension.md) left to this plan ("Law 2 and a second data path", "Spec §5 no product-shaped components"), the three survey findings, and the shapes of Tasks 2–8. Rules are numbered per item (`H.*` the handle form and declared resources, `S.*` sources, `P.*` pages, `V.*` view state, `U.*` upload, `T.*` the starter, `B.*` select-all and the bench), so the tasks can cite them.

Every addition is an optional field on a `/1` format or an optional member of an API type. No 0.4.1 stored document changes validity or meaning. A 0.4.x validator rejects a document that uses an addition, so stored documents fail closed. Extends `docs/spec.md` §5, §7.1, §7.2, §7.6, §7.7, §8, §9, §10, §11 and §13. No §14 non-goal is lifted: the app keeps storage, authorisation and the fetch.

---

## Summary of open questions (with proposed answers and reasons)

| # | Question | Proposed answer | Reason |
| --- | --- | --- | --- |
| 1 | Where do a collection's row schema and page bound live? (finding 2) | **A `resources` map in the capabilities document, and a self-describing handle value `{ "$handle": "<token>", "of": "<resource name>" }`.** The schema keyword names only the resource kind, and `of` where the deployment fixes one. | The request puts the row schema on the keyword. Then a handle value in a tree does not say which row schema its pages follow, and the wrong-kind check would need a digest stamped by the host. A named declaration is deployment data like a source or an action, sits in the document the browser's validator is already compiled with, and gives the agent digest one place to list it. |
| 2 | May a catalog definition name a resource (`of`)? | **No. A definition's handle form takes `resource` only; `of` there is `invalid-document`. A capability form (`sources.*.result`, `actions.*.args`) must name `of`.** | A catalog is validated without capabilities (`validateCatalog` reads no capabilities document). Letting a definition name a deployment's resource would tie a catalog to one deployment and need a second check at `compileValidator`. The split is clean: a catalog says "a collection", a deployment says "this collection". Requiring `of` on the capability side gives the widget a concrete type (`Handle<"collection", "audit.rows">`) and lets `capabilitiesFor` keep exactly the named resources. **Amends Task 2** (it allowed `of` on definitions and made it optional everywhere). |
| 3 | What does this add to the recorded "untyped string handle" answer? (finding 1) | **A schema, validation where the value is read, a validated page path, and visibility to the widget and an agent. An untyped string handle stays legal.** | `plans/requests/clay-adoption-requests.md:209` is still true for live primitives that need no rows from the library (an editor buffer, a terminal). A string prop that an implementation hands to host context is unchanged. The typed form is for a primitive that reads rows the library must validate. |
| 4 | `table` with a handle, or a new kind? (finding 3) | **A new starter kind `dataTable`. `table`, `tableRow` and `tableCell` are unchanged.** | `table` takes `tableRow` children (`packages/starter/src/catalog.json:2018-2040`, `min: 1`), and the catalog format has no rule that makes children depend on a prop. A changed `table` would need a children rule the format lacks, and every host that draws static tables would handle both shapes. The backlog entry already names a separate interactive table. |
| 5 | Which component validates a page, against what, and what does an implementation see of a failed one? (law 2) | **The surface core (`/surface`), shared by both adapters, against the declared `row` schema compiled into the validator's facts, before it resolves the implementation's read. A failed page: the read rejects with errors that hold pointers and expectations only, the node draws its fallback, and the implementation never receives a row.** | See §2 below. |
| 6 | Why is this not product-shaped? (spec §5 rule 3) | **The library ships a schema form, a validated read, a per-node value and an uploader hook. None names a product. `dataTable` lives in the starter package, which is an example catalog the app may replace.** | See §3 below. |
| 7 | Can a widget forge a handle? | **Yes, by writing the value in `render()`. It grants nothing.** The app's fetcher authorises every page as the viewer, and `verifyHandle` checks every handle in an intent before `authorize`. | A tree is the widget's output. The library cannot tell a resolver's token from one widget code wrote, and rule 2 forbids it from trying (no signing, no expiry). Authority sits where it already sits: in the app's own endpoint (law 4). **Amends Task 2's Security line**, which claimed a handle in a tree always traces to a source answer. |
| 8 | View-state arrays: plan 047's local bounds require `uniqueItems: true`. | **View state takes 047's local forms, but its arrays may repeat members (`uniqueItems` optional).** | Column widths `[120, 120, 200]` repeat. 047 required uniqueness for local arrays so that `toggle` is its own inverse; view state has no membership operations, only whole writes. **Amends Task 5.** |
| 9 | Page validation budget (Task 8) | **0.5 ms CPU for one page of 200 rows × 8 scalar columns (validate plus byte count).** | First measurement on 2026-12-07 (Bun, Ryzen 9 PRO 7940HS, load average 35): the compiled row check costs 66 µs for 200 × 8 rows, and a byte count by `JSON.stringify` 67 µs. 0.5 ms is about four times the sum at high load. The plan's proposal (1 ms) is looser than needed. |
| 10 | Cancellation of a page read | **None in the first form.** | `/surface` needs no non-ECMAScript globals (README runtime matrix, `surface` row: "none"), so it cannot take an `AbortSignal`. An implementation drops a late answer it no longer wants. |
| 11 | A row key for selection | **`dataTable` takes a `rowKey` prop naming the row property used as the selection key.** A row whose key is absent or not a string or integer cannot be selected. | A selection carry holds keys (`src/formats/events.ts:23-52`), and the primitive needs to know which column is the key. **Amends Task 7.** |

---

## 1. Tree facts the shapes rest on

From the re-check of 2026-12-07 against `f004f6b` (after plans 044–050). The plan's citations are amended to these.

- **Language forms.** `languageForms(pattern, icon)` (`src/formats/language.ts:57-104`) builds the `oneOf` of forms; the `url` keyword is `urlRule` (`:11-36`), and string and array forms require `maxLength` and `maxItems` (`:75`, `:80-83`). The handle form is a new member of that `oneOf`.
- **`Infer`.** `src/schema.ts:47-66`.
- **Capabilities.** The type is `src/formats/capabilities.ts:38-63`, the JSON Schema `:71-97`, `validateCapabilities` `:189-213` and `capabilitiesFor` `:216-237`. `navigation` (plan 047) is the precedent for an optional top-level member that `capabilitiesFor` keeps only when the manifest reaches it.
- **Compiled checks.** `compileSchema(schema, urlHosts, icons)` (`src/validate/schema.ts:134-145`, `compileForm` `:146-262`, the `url` branch `:188-200`). The handle check takes a resource table as a fourth argument, built once per validator.
- **Validator facts.** `ValidatorFacts` (`src/validate/compile.ts:117-122`) holds `build`, `actions`, `local` and `offered` in a module-private `WeakMap`. A new `resources` member joins it. `dataSchema` (`:58-67`) builds `data` from each source's `result`, so a handle form in a result reaches `data` without new code.
- **Catalog.** Event `carries` forms `src/formats/catalog.ts:107-160` and their checks `:349-366`; `compareUrl` `:422-443`; `compareSchemas` `:477`; carries comparison `:557-563`; `classifyCatalogChange` `:663`.
- **Carries and fit.** `carriesSchema` and `selectionSchema` (`src/formats/events.ts:14-52`); `eventFits`, `localFits` (`src/validate/intent.ts:66-98`).
- **Host render.** `fitData` (`src/host/render.ts:96-121`), called in `finish` at `:514`. `resolve` is `HostWiring.resolve` (`src/host/types.ts:59`). The events promise is the `HostEvent` comment (`:129-134`); the type is `:136-171`. `bindSources` is `src/formats/manifest.ts:513-547`.
- **Host intent.** `handleIntent` `src/host/intent.ts:463-486`, H2 `checkOffered` at `:481`, `runAction` (H4–H9) `:414-460` with `authorize` at `:441`, `applyState` (H3) `:293-345` with `authorize` at `:299`. Refusal reasons are the `intent-refused` member of `HostEvent` (`src/host/types.ts:155-167`). `IntentContext` is `src/host/intent.ts:27-42`.
- **Host suite.** `hostSuite()` is `src/conformance/host.ts:65` (plan 044); the forged-handle case joins its list.
- **Surface core.** `NodeContext` `src/surface/core.ts:36-65` (with `fault` at `:64`), `SurfaceEvent` `:72-127` (`emit-rejected` `:79-90`), `SurfaceCoreOptions` `:140-193`, `context()` `:746-836`, `resolveLocalWrites` and `commitLocalWrites` `:944-990`, `writeLocal` `:993-1003`, `reportBinding` `:1136-1144`, `build` `:1152-1182`.
- **Adapters.** `ImplementationProps` `src/react/implement.ts:12-32`; `DomNode` `src/dom/implement.ts:5-34`; `SurfaceProps` `src/react/renderer.tsx:52-80`; `MountOptions` `src/dom/renderer.ts:23-56`.
- **Conformance.** `failed_binding_draws_the_node_fallback` `src/conformance/renderer/structure.ts:183`; `bulk_action_sends_the_selection` is in `src/conformance/renderer/intents.ts`. The renderer case files are `browser.ts`, `intents.ts`, `overlays.ts`, `page.ts`, `states.ts` and `structure.ts`.
- **Generators.** `generate` `src/sdk/gen.ts:296`, `generateDefinitions` `:346`, `generateElementsSchema` `:616`, `generateTemplateSchema` `:1097`, `generateDigest` `:1583`. Tree and template object constructors refuse `$`-prefixed keys (`treeExpressionDefs`, `:570-596`).
- **Limits.** `DEFAULT_LIMITS` `src/validate/tree.ts:31` (5,000 nodes, depth 64, 1 MiB).
- **Docs.** `docs/sdk.md:387` "Lists longer than the node limit"; spec §5 rule 3 at `docs/spec.md:122`; `plans/liveframe-evaluation.md:169-171`; `plans/requests/clay-adoption-requests.md:209`.
- **Starter.** `table` `packages/starter/src/catalog.json:2018`, `tableRow` `:2085`, `tableCell` `:2139`, `progress` `:1668`.
- **Release state.** 0.5.0 is not yet published: the [hold decision](../../decision-logs/2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md) moved its release to plan 056. Plan 051's dependency on "plan 049 complete (0.5.0 published)" is amended to plan 049 Task 14.

---

## 2. Law 2 on the second data path

Two paths now carry data to an implementation.

1. **The tree** (unchanged): the host renders, R9 validates, the surface validates each arrival, and an implementation reads validated props.
2. **Pages** (new): the implementation calls `resource(prop).read({ cursor, limit })`. The core:
   1. resolves the handle from the node's validated props (never from the implementation's argument);
   2. clamps `limit` to the resource's `maxPage`;
   3. calls the app's fetcher with `{ handle, cursor, limit }`;
   4. checks the answer (P.3) with the compiled row check from the validator's facts;
   5. only then resolves the implementation's promise with the frozen page.

An implementation can observe nothing of a failed page: its promise rejects with a `RendererError` whose `errors` hold pointers (`/rows/17/actor`) and expectations, never received values, as `SurfaceEvent` already promises. The node then draws its fallback. No library export reads a page except through this read. Law 2 does not depend on a primitive remembering to validate, which is why a helper the implementation calls was rejected.

## 3. Spec §5 rule 3 ("No product-shaped components in the catalog")

- The library adds a **schema form** (like `url`), a **validated read** on a node context, a **per-node value** and an **uploader hook**. None names a grid, chart or editor. Each is as useful to a map viewport or a log viewer.
- The library still ships **no grid kind**. `dataTable` is in `@arnilo/liveframe-starter`, an example catalog that already ships `table` and that an app may replace whole.
- The alternative the request names is a monolithic grid kind in the library, which rule 3 forbids. These pieces let an app's own grid, chart and editor primitives stay governed: their rows are validated (law 2), their remembered layout is validated (law 2, law 3), and their files and rows go through the app's own endpoints (law 4).

The rule stands unchanged.

---

## 4. H — The handle form and declared resources (LF-37, Task 2)

### Wire form

- **`liveframe-capabilities/1`** gains optional `resources`: a map of at most 256 entries, keyed by a capability name (`capabilityName`, `src/formats/capabilities.ts:22`). An entry is one of:
  - `{ "resource": "collection", "row": <object schema>, "maxPage": 1–1000, "description"?: string ≤ 500 }`;
  - `{ "resource": "file", "accept": [1–32 unique strings ≤ 128], "maxBytes": 1–2^53−1, "description"?: string ≤ 500 }`. An `accept` entry is a media type (`type/subtype`, `type/*`) or an extension (`.pdf`), as the HTML `accept` attribute takes.
- **The schema language** gains `{ "type": "handle", "resource": "collection" | "file", "of"?: <capability name> }`, with the usual `description`, `deprecated` and `nullable` annotations.
- **A handle value** is exactly `{ "$handle": <string of 1–512 characters>, "of": <capability name> }`. The `$` marks a value no tree or template expression can build: object constructors refuse `$`-prefixed keys (`src/sdk/gen.ts:570-596`).

### Where the form is allowed

| Place | Form | Rule |
| --- | --- | --- |
| Capability `sources.*.result` | `handle` with `of` | H.2 |
| Capability `actions.*.args` | `handle` with `of` | H.2 |
| Catalog definition `props` | `handle` without `of` | H.3 |
| Catalog event `carries` | `{ "handle": "file" }` (Task 6) | U.2 |
| Manifest `params`, `state`, `context`, `local` | refused | H.4 |
| A resource's own `row` | refused | H.4 |
| Capability `actions.*.result` | refused | H.4 (first form; not requested) |
| Definition `viewState` | refused | V.1 |

### Rules

- **H.1** `validateCapabilities` checks `resources` with the JSON Schema and then the `row` schema's relationships (`schemaRelationships`, as for `args`). `row` must be an object schema with no handle form at any depth.
- **H.2** In a capability form, `of` is required. An `of` that names no resource, or a resource of another kind, is `unknown-name` at `.../of`.
- **H.3** In a catalog definition, `of` is `invalid-document` at `.../of`. A definition's handle prop takes any declared resource of its kind.
- **H.4** The form anywhere in a manifest's `params`, `state`, `context` or `local`, in a `row`, or in an action `result`, is `invalid-document` at the form. State is written by `setState` from the browser and `params` and `context` by the app's placement code, so a handle there would be viewer- or caller-supplied without a resolver.
- **H.5** `capabilitiesFor` keeps the resources named by `of` in the manifest's kept sources and actions. A file resource named in no action is unreachable by the manifest, so `upload` to it fails (U.3).
- **H.6** Tree validation, for a prop whose form is `handle`: a value that is not exactly a handle value, a token outside 1–512 characters, an `of` not in the kept resources, or an `of` of another kind, is `invalid-prop` at the prop. This is the request's "a handle of the wrong kind is `invalid-prop` at validation". The check is a branch of `compileForm`, so a tree with no handle prop pays nothing per node.
- **H.7** `classifyCatalogChange`: a prop that changes to or from a handle form, or changes its `resource`, is major. Capabilities have no change classifier; none is added.
- **H.8** `Infer` maps the form to `Handle<K, N>`, a type-level brand: `{ readonly $handle: string; readonly of: N } & { readonly [handleKind]?: K }`. A capability form infers `Handle<"collection", "audit.rows">`; a definition prop infers `Handle<"collection", string>`. A file handle is not assignable to a collection prop, so a wrong handle fails to compile in TSX.
- **H.9** `handle({ resource, of? })` joins the schema helpers (`str`, `obj`, …) in `src/schema.ts`.

### Performance

- `bench/validator.bench.ts` on the 679-node tree stays within its gate.
- `compileSchema` builds the handle branch only where a form exists, and reads the resource table by name (`Map`), so the check is O(1) per handle value.

---

## 5. S — A source answers a handle (LF-37, Task 3)

- **S.1** A source's `result` may hold handle forms (H.2). `fitData` checks the resolver's answer with the compiled `data` schema it already uses, so a malformed token or a wrong `of` is that source's `invalid-result` outcome (`HostEvent` `source-failed`, reason `invalid-result`). No handle-specific branch is added to `src/host/render.ts`.
- **S.2** The widget receives the handle value in `data`, typed `Handle<"collection", "audit.rows">`. It can pass the value to a prop or put it in an action's literal arguments. No rows exist on the host side of this path.
- **S.3** Templates: a handle is an opaque type. A path read moves it. Every operator applied to it is a static error from `validateTemplate` (`invalid-prop` at the operator), including `$eq`.
- **S.4** `generateDigest` lists each resource a manifest's sources can answer: name, kind, row schema and `maxPage` (collections), `accept` and `maxBytes` (files). `generateTemplateSchema` and `generateElementsSchema` accept a handle value where a prop takes one. The MCP capabilities tool returns `resources`.
- **S.5** `renderKey` hashes the handle like any data. `docs/host.md` says a resolver should issue the same token for the same query and viewer, so an unchanged render is still skipped and a shared render (`renderCache`) still shares.
- **S.6** No `HostEvent` carries a token: events already carry no source data (`src/host/types.ts:129-134`). A test asserts it for render and intent events.

---

## 6. P — The page fetcher and the validated read (LF-37, Task 4)

### API

```ts
// /surface (no DOM types)
type HandleValue = { readonly $handle: string; readonly of: string };
type ResourceRequest = { readonly handle: HandleValue; readonly cursor?: string; readonly limit: number };
type ResourcePage = { readonly rows: readonly Json[]; readonly next?: string; readonly total?: number };
type ResourceFetcher = (request: ResourceRequest) => Promise<ResourcePage>;

SurfaceCoreOptions.resources?: ResourceFetcher;
SurfaceCoreOptions.pageBytes?: number; // default 1 MiB, 1 KiB–16 MiB

NodeContext.resource(prop: string): { read(request: { cursor?: string; limit: number }): Promise<ResourcePage> };
// <Surface resources pageBytes>, createDomRenderer(...).mount({ resources, pageBytes }); implementations receive `resource`.
```

### Rules

- **P.1** `resource(prop)` throws `RendererError` when `prop` is not a handle prop of the node's kind. The handle is read from the node's validated props, never from the caller.
- **P.2** `limit` is an integer clamped to 1…`maxPage`. `cursor`, if given, is a string of at most 512 characters, or the read rejects.
- **P.3** The answer is accepted only when: it is an object with `rows` and optional `next` and `total` only; `rows` is an array of at most the clamped `limit`; every row fits `row`; `next` is a string of 1–512 characters; `total` is a non-negative safe integer; and the page's JSON size, counted in the same walk with `stringBytes` (`src/validate/bytes.ts:8`), is at most `pageBytes`.
- **P.4** A page that fails P.3: the read rejects with `RendererError` (pointer errors only), the core rebuilds the node's context with a `fault` (so both adapters draw the node fallback, as for a failed binding), and raises `{ type: "resource-rejected", nodeId, prop, errors }`. The fault stays until the node's handle value at that prop changes (a new revision with another token or `of`), or the node leaves the tree.
- **P.5** A fetcher that throws or rejects, and a surface with no `resources`: the read rejects with `RendererError` and the core raises `{ type: "resource-failed", nodeId, prop }`, with no fetcher text. The node keeps drawing; a failed fetch is the primitive's to show.
- **P.6** No read raises an intent or calls `onIntent`.
- **P.7** A node whose id and handle value are unchanged across revisions keeps its context identity for the handle, so an implementation keeps the pages it loaded. The core holds no page cache, no retry and no timer.
- **P.8** Server rendering fetches nothing: an implementation reads in an effect, which the server never runs. `docs/renderer.md` says the primitive draws its empty or loading state on the server.
- **P.9** A read whose node has left the tree, or whose surface was replaced or unmounted, rejects with `RendererError` and raises no event; the fetcher's later answer is discarded unvalidated.

### Performance

- Gate (Task 8): 0.5 ms CPU to validate and size one page of 200 × 8 scalar columns (question 9).
- A surface whose catalog has no handle prop builds nothing for this path; `resource` is created lazily on first use.

---

## 7. V — View state (LF-44, Task 5)

### Wire form (`liveframe-catalog/1`)

- A definition may declare `viewState`: an object schema of at most 32 properties, each a non-nullable scalar (`string` with `maxLength` ≤ 256 or an `enum`, `integer`, `number`, `boolean`), an array of such scalars with `maxItems` 1–256 (`uniqueItems` optional, question 8), or a selection in `selectionSchema` form. No nested object, no `url` rule, no `icon`, no handle form. Capacity: Σ (`maxItems` or 1) × (string `maxLength`, else 16) ≤ 65,536 characters, as for `local` (plan 047 A.2).

### API

```ts
NodeContext.view: { readonly value: Json | undefined; set(next: Json): boolean } | undefined; // undefined when the kind declares none
SurfaceCoreOptions.viewState?: Readonly<Record<string, Json>>;          // node id → value
SurfaceCoreOptions.onViewState?: (next: Readonly<Record<string, Json>>, change: { readonly nodeId: string }) => unknown;
```

### Rules

- **V.1** A `viewState` outside the forms above is `invalid-document` or `limit-exceeded` at its pointer (the 047 local rules, without uniqueness).
- **V.2** `set(next)` validates `next` against the kind's compiled schema. An invalid write changes nothing, returns `false` and raises `{ type: "view-rejected", nodeId }`. A valid one stores the value, redraws only that node (the `commitLocalWrites` notify path), and calls `onViewState` with the whole next map.
- **V.3** A supplied `viewState` value is checked when the node it names is first drawn with that value. An invalid one, one whose node now has a kind without `viewState`, or one for another kind's schema, is dropped and raises `{ type: "view-dropped", nodeId, errors }`. Entries for node ids not in the tree are kept untouched, because another revision may draw them.
- **V.4** The map holds at most 256 entries and 64 KiB of JSON. An entry that would cross the bound is dropped with `view-dropped`, in map order.
- **V.5** With `viewState` omitted, the core keeps the map for the surface's life. A supplied map is read when the surface mounts and when the prop's identity changes.
- **V.6** View state never appears in an intent, an origin, a tree, a patch or a `SurfaceEvent`, and is not an input to the widget. `checkOffered` and `handleIntent` are unchanged.
- **V.7** `classifyCatalogChange`: adding `viewState` to a kind is minor; any change to an existing `viewState` schema that admits fewer values is major, and one that admits more is minor (the `compareSchemas` rule).
- **V.8** `generateDefinitions` and `generateDigest` show each kind's `viewState`.

---

## 8. U — Upload (LF-49, Task 6)

### API

```ts
// /surface: bytes are opaque
SurfaceCoreOptions.uploads?: (bytes: unknown, request: { readonly resource: string }) => Promise<HandleValue>;
NodeContext.upload(bytes: unknown, options: { readonly resource: string }): Promise<HandleValue>;
// /react and /dom type `bytes` as Blob.

// /host
IntentArgs.verifyHandle?: (handle: HandleValue, viewer: V, context: IntentContext) => boolean | Promise<boolean>;
```

### Rules

- **U.1** `accept` and `maxBytes` on a file resource are data for the primitive (to show the user) and for the uploader. The app enforces type and size where the bytes arrive.
- **U.2** An event may declare `carries: { "handle": "file" }`. The emitted value must be a handle value whose `of` is a kept `file` resource, or the emit is rejected (`emit-rejected`, reason `invalid-value`). The carry fits an action argument or a `bind` target whose form is a `file` handle; at the host, `checkOffered` checks the completed argument against the capability's `of`.
- **U.3** `upload` rejects with `RendererError` and raises `{ type: "upload-rejected", nodeId }` when: the resource is not a kept file resource; there is no `uploads`; the uploader throws (no text carried); or its answer is not a handle value with `of` equal to the requested resource. The core passes the bytes through untouched and never reads them.
- **U.4** `verifyHandle` runs in `runAction` after H2 (`checkOffered`), H2b (the intent claim) and H7–H7a (the pending checks), immediately before H4 (`authorize`), once for each handle value in the intent's `args`, in argument order. Anything but `true` (including a throw) refuses the intent with the new `intent-refused` reason `handle`; neither `authorize` nor `dispatch` is called. With no `verifyHandle`, an intent whose capability `args` declare a handle form is refused the same way: the boundary fails closed.
- **U.5** Only actions whose capability `args` declare a handle form call `verifyHandle`; the set is computed once per install. `setState` cannot carry a handle (H.4).
- **U.6** `hostSuite()` gains `forged_handle_is_refused`: it posts the offered action with a handle the app did not issue and expects no dispatch. It applies only when the tree offers an action with a handle argument; otherwise it is in `skip`.

---

## 9. T — The starter (Task 7)

- **T.1** `dataTable`: props `label`, `rows` (`handle({ resource: "collection" })`), `rowKey` (string ≤ 64), `columns` (array ≤ 64 of `{ key, label, sortable? }`), `sort` (`{ column, direction }`, nullable), `selection` (a `selectionSchema` value, nullable). Events: `onSort` carrying an object `{ column, direction }`, `onSelection` carrying `{ selection: { items: str ≤ 256, maxItems: 256 } }`. `viewState`: `{ widths: array ≤ 64 of integer 40–2000 }`. No children.
- **T.2** Rows are drawn near the viewport only, read through `resource("rows")`. A sort change is an intent; the next revision carries a new handle. A cell draws the row's value at the column key as text; a key the row lacks draws an empty cell.
- **T.3** Zebra parity per plan 048 Z.3: the drawn window starts at an even index and no spacer is a sibling of the rows. The pinned column uses `position: "sticky"`, `insetLeft`, `layer` and the `surface` style prop.
- **T.4** `meter` (`label`, `value`, `minimum`, `maximum`, optional `low`, `high`, `optimum`) and `upload` (`label`, `resource` name as a string ≤ 128, `accept` and `maxBytes` shown as given in props; event `onUpload` carrying `{ handle: "file" }`).
- **T.5** React Aria's virtualizer, load-more, column resizing and `FileTrigger` are confirmed with `find-docs` as Task 7's first step. Hand windowing as `ScrollView` does stays the fallback.

---

## 10. B — Select-all and the bench (Task 8)

- **B.1** The conformance case: select all, deselect two rows on a later page, raise a bulk action whose `args` are `{ rows: <collection handle>, selection: { mode: "exclude", keys: [a, b] } }`. `checkOffered` accepts it, `verifyHandle` is called once, and the intent's JSON is under 1 KiB.
- **B.2** `bench/resource-scroll.bench.ts`: the row `resource page validate 200x8` gated at 0.5 ms CPU; the row `resource scroll latency` recorded only.

---

## 11. Security: each addition against the four laws

| Addition | Law | How it holds | Rejection test |
| --- | --- | --- | --- |
| Handle form and value | 2 | A tree prop holds a handle only of a declared resource of the right kind. | `handle_of_wrong_kind_is_invalid_prop`, `handle_of_undeclared_resource_is_invalid_prop`, `malformed_handle_value_is_invalid_prop` |
| Handle placement | 4 | No handle in `params`, `state`, `context`, `local`, `row` or an action result. | `handle_form_rejected_in_params_state_context_and_local` |
| Widget-written handle | 4 | Grants nothing: pages are authorised by the app's fetcher as the viewer; intents by `verifyHandle`. | `intent_with_an_unissued_handle_is_refused_before_authorize` |
| Source handle | 2 | A malformed handle in a resolver answer is `invalid-result`. | `malformed_source_handle_is_invalid_result` |
| Templates | 1, 2 | A handle is opaque to every operator. | `template_operator_on_a_handle_is_a_static_error` |
| Events and logs | 4 | No `HostEvent` or `SurfaceEvent` holds a token or a row. | `host_events_hold_no_handle_token`, `throwing_fetcher_raises_resource_failed_without_its_text` |
| Pages | 2 | Validated in `/surface` before the implementation's promise resolves. | `page_is_validated_before_the_implementation_reads_it`, `oversized_page_and_overlong_cursor_are_rejected` |
| Fetcher | 4 | The app's own function, with the viewer's session; the library holds no URL or credential. | `page_reads_raise_no_intent` |
| View state | 2, 3, 4 | Validated in both directions; scalars only, so no CSS; never sent to the host. | `invalid_stored_view_state_is_dropped_with_an_event`, `view_state_never_reaches_an_intent_or_origin`, `view_state_schema_with_a_handle_or_nested_object_is_invalid_document` |
| Upload | 1, 4 | Bytes go to the app's uploader, never to widget code or the tree; the answer must be a handle of the requested file resource. | `upload_result_must_be_a_declared_file_handle`, `handle_carry_rejects_a_non_handle_value` |
| `verifyHandle` | 4 | Runs before `authorize`; absent means refused. | `intent_with_a_handle_and_no_verifyHandle_is_refused`, `host_suite_forged_handle_case_fails_a_mutant_host` |

---

## 12. Spec text (to land with each task)

- **§5 (schema language):** "`handle` names a resource kind (`collection` or `file`) and, in a capabilities document only, the resource (`of`). Its value is `{ "$handle", "of" }`; the token is opaque to the library." Placement rules H.2–H.4. **(definitions):** `viewState` (V.1). **(events):** the `handle` carry (U.2).
- **§7.1:** `resources` in the capabilities document (H.1, H.5).
- **§7.2:** `Handle<K, N>`, `handle()`.
- **§7.6:** handles in templates (S.3).
- **§7.7:** R4–R5 fit (S.1); new step H4a "verify handles" in the action path, immediately before `authorize` (U.4).
- **§8:** a handle in an intent is trusted only after `verifyHandle`.
- **§9:** the handle value as a wire value.
- **§10:** the H.6 rejections.
- **§11:** the read (P.1–P.9), view state (V.2–V.6), upload (U.3), and the new `SurfaceEvent`s `resource-rejected`, `resource-failed`, `view-rejected`, `view-dropped`, `upload-rejected`.
- **§13:** the starter's `dataTable`, `meter` and `upload`; the new conformance cases.

## 13. Non-regression budgets

- **Task 2:** `bench/validator.bench.ts` on the 679-node tree within its gate; no per-node cost without a handle prop.
- **Task 3:** `bench/host.bench.ts` within its budget; a result with no handle form pays nothing.
- **Task 4 / 8:** page validation at most 0.5 ms CPU for 200 × 8.
- **Task 5:** no cost for a catalog without `viewState`; a write does not revalidate the tree.
