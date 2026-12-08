# Phase 7 Part AL: Resource Handles, View State and Upload

Depends on: plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) Task 1 (the 0.5.0 scope-extension decision; `register-0.5.0*.json`, `docs/migration-0.5.md` and `docs/adopters-0.5.md` exist from plan 043), plan [047](047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md) (LF-43: array members in local state and object carries, and the exported selection schema helper), plan [044](044-Phase-7-Part-AE-Intent-Boundary.md) (LF-23, LF-24: the intent context and refusal reasons this plan extends) and plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md) Task 14 (0.5.0 is held and released by plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md), per the [hold decision](../decision-logs/2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md)). Design: [`evidence/051-resource-design.md`](evidence/051-resource-design.md), approved in [`decision-logs/2026-12-07-1449-resource-handles-view-state-and-upload.md`](../decision-logs/2026-12-07-1449-resource-handles-view-state-and-upload.md). Followed by plan [052](052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md). Source: [`requests/synapta-0.4.0-requests.md`](requests/synapta-0.4.0-requests.md) LF-37, LF-44, LF-49, the select-all acceptance bullet of LF-43, and the backlog entry "Add a `meter` kind and an interactive table to the starter".

## Objectives

- Approve one design for a data path beside the tree before any of it is built, and state how law 2 holds on that path.
- Let a schema name a handle to a paged collection, so a primitive can show more rows than a tree may hold.
- Let a source answer a handle the host issued for the viewer, with the widget and an agent seeing its declared shape and never its rows.
- Give the surface an app-supplied page fetcher, and validate every page before an implementation reads it.
- Let a definition declare view state the surface validates and the app can save and restore.
- Let a primitive hand bytes to an app-supplied uploader and raise an event that carries the resulting handle.
- Give the starter a handle-backed interactive table, a `meter` and an upload primitive, as the proof.

## Expected Outcome

- `plans/evidence/051-resource-design.md` and an approved decision log fix the handle form, the declared resources, the page contract, the view-state contract, the upload contract and the spec text.
- A source over one million rows scrolls in the browser with no host intent per page.
- A page that fails its declared row schema never reaches an implementation: the node draws its fallback and the app sees a `SurfaceEvent`.
- A handle of the wrong resource kind, or of an undeclared resource, is `invalid-prop` when the tree is validated.
- A resized column survives a reload through `<Surface viewState onViewState>`, and an invalid stored value is dropped with a `SurfaceEvent`.
- An intent that carries a handle the app did not issue is refused before `authorize` and `dispatch`.
- `rendererSuite()`, `rendererBrowserSuite()` and the DOM suites cover handles, view state and upload in both adapters, and the browser suites cover a select-all bulk action (`rendererSuite()` renders server markup and raises no events).
- `bench/resource-scroll.bench.ts` records scroll latency and gates the cost of validating one page.

This plan implements the dense-data part of the work added to 0.5.0 in roadmap Phase 7. Every item adds optional fields to the existing `/1` formats, so a 0.4.x validator rejects documents that use them, fail-closed. The library still ships no grid, chart or editor: spec §5 rule 3 ("No product-shaped components in the catalog") stands, and handles, wider carriers and view state are what let an app's own primitives of that kind stay governed. No §14 non-goal is lifted: the app keeps storage, authorisation and the fetch itself. The shapes written into Tasks 2–8 are the proposal Task 1 puts to the owner. If the decision changes a shape, the affected task's criteria, files and tests are amended before it starts. No version is bumped and nothing is published. Spec sections touched: §5 (schema language, definitions, events), §7.1 (manifests), §7.2 (SDK types), §7.6 (templates), §7.7 (host pipeline), §8 (interaction), §9 (wire values), §10 (validation), §11 (renderer), §13 (conformance and the starter).

## Rules for every task

1. **The four laws bound every design.** Rows never pass through widget code and a handle is never widget-made (law 4): the host issues it for the viewer, and the app's fetcher authorises every page as that viewer. Every page is validated against the declared row schema before an implementation reads it (law 2). A handle, a view-state value and an upload are data: none runs widget code in the browser (law 1) and none carries colour or CSS (law 3).
2. **The library never reads inside a handle.** The token is an opaque bounded string. No library code parses, signs, expires or compares it beyond equality.
3. **Format chores.** Each format addition changes its TS type and JSON Schema together, adds corpus cases under `conformance/corpus/`, adds its rejections to the validator with a test each, and updates `generate`, `generateDefinitions`, `generateElementsSchema`, `generateTemplateSchema` and `generateDigest` where the form is authorable there (`src/sdk/gen.ts:296`, `:346`, `:616`, `:1097`, `:1583`).
4. **Register.** Each declaration change has an entry in `scripts/release/api/register-0.5.0.json`, or `register-0.5.0-starter.json` for the starter, both created by plan 050. A change to an existing declaration is `changed` with a heading in `docs/migration-0.5.md`, a CHANGELOG line and an adopter checklist in the same task.
5. **Host-API-free core.** `/surface` and the root export name no DOM type. Bytes for upload cross the core as an opaque value; only `/react` and `/dom` type them as `Blob`.
6. **No wall-clock assertion in `bun run check`.** Timings live in `bench/`.

## Handoffs from sibling plans

The sixteen plans of this family were drafted in parallel from one request document. These are the points the other plans' surveys raised that bear on this one. Settle each before the task it names starts. Where a sibling plan has changed since, its file wins and this list is amended.

- **Use plan [047](047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md)'s selection helper and array carries** (LF-43) as given. View state reuses its local-state bounds.
- **Add the forged-handle case to plan [044](044-Phase-7-Part-AE-Intent-Boundary.md)'s `hostSuite()`** (`src/conformance/host.ts:65`) in Task 6, with the `verifyHandle` hook and the refusal reason `handle`. Plan 044 leaves the case list and the reason set open to additions.
- **Apply plan [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md)'s layout work to `dataTable`**: the pinned column (LF-45), and its answer on zebra parity when a window's first drawn row is odd (LF-51). **Answered 2026-12-01** (plan 048 design Z.3, `decision-logs/2026-12-01-1343-styling-and-overlay-additions-for-0-5-0.md`): `alternate` is `:nth-child(even)` by DOM position, so the windowed `dataTable` starts its drawn window at an even index and draws no leading spacer as a sibling of the rows. The pinned cell uses `position: "sticky"`, `insetLeft`, `layer` and the `surface` style prop.
- **The `resources` field is an optional addition to a stored capabilities document.** Under plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md)'s stability rule, a 0.4.1 document stays valid with the same meaning. Task 1 makes nothing required: the combined 0.5.0 allows no stored-document break against 0.4.1, even one a `liveframe migrate` step could carry (amended 2026-12-05).
- **Two later plans describe what this one adds.** Plan [054](054-Phase-7-Part-AO-Template-Language-Data-Bound-Surfaces-And-Stream-Repair.md)'s data-bound ephemeral surfaces (LF-54) can bind a handle, and plan [055](055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md)'s digest by kind (LF-59) lists resources and each kind's `viewState`.
- **Drops of files and multi-item drags are not in plan [052](052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md).** A file reaches the app only through Task 6's uploader.
- **Registers and guides come from plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) Task 1.**

## Tasks

- [x] Task 1: Design resource handles, view state and upload, re-check the citations, and record the decision
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/051-resource-design.md` fixes, for each of Tasks 2–8: the wire form, where the form is allowed and where it is rejected, the limits, the error kinds and pointers, the `SurfaceEvent` and `HostEvent` additions, and the spec text.
      - It answers the two boundary questions the request raises. **Law 2:** which component validates a page, against what, and what an implementation can observe of a page that failed (nothing). **Spec §5 rule 3:** why a handle form, wider carriers and view state are not product-shaped, and that the library ships no grid.
      - It settles three findings from this plan's survey before any code:
        1. `plans/requests/clay-adoption-requests.md:209` records "Live primitives (editor, terminal) … an opaque, host-issued handle prop. No library change is needed." The decision says what this plan adds to that answer (a schema, validation, visibility to the widget and an agent) and that an untyped string handle stays legal.
        2. "A handle of the wrong kind is `invalid-prop` at validation" needs a handle value that says what it is. The proposal is a `resources` map in the capabilities document and a value of the form `{ "$handle": "<token>", "of": "<resource name>" }`. The request's wording puts the row schema and page bound on the schema keyword itself. The decision picks one.
        3. "The starter's `table` accepts a handle": the 0.4.0 `table` takes `tableRow` children (`packages/starter/src/catalog.json:2018-2040`) and the catalog format has no rule that makes children depend on a prop. The proposal is a new starter kind, `dataTable`. The decision picks that or a changed `table`.
      - It re-checks every `file:line` in this plan against the tree after plan 049 and amends the tasks. Plans 044, 045 and 047 change `src/host/intent.ts`, `src/host/types.ts`, `src/formats/catalog.ts`, `src/formats/manifest.ts` and `src/surface/core.ts`, which Tasks 2–8 cite at their 0.4.0 lines.
      - The decision log is written with `create-decision-log` only after the owner approves. A decline of any item is a valid outcome: the log names who owns the problem, and the item's task is closed as declined.
    - Performance: the design states the page-validation budget Task 8 gates and the tree-validation non-regression Task 2 holds.
    - Code Quality: one design note and one decision log. No code, and no register entry, lands in this task.
    - Security: the design has a table of each addition against the four laws, naming the rejection that holds each.
  - Approach:
    - Skills to Use:
      - `create-decision-log` — a second data path and new format fields are project decisions that need explicit approval.
      - `liveframe-execution` — the four laws and the routing to `references/formats.md` and `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - none; read the code and documents below.
    - Documentation Reviewed:
      - The request's LF-37, LF-43, LF-44, LF-49 and its "Decisions needed before any plan" (law 2 and a second data path; spec §5).
      - `plans/liveframe-evaluation.md:169-171` (Tier C item 8, typed opaque handles): confirmed, and nothing in `src` implements it.
      - `docs/sdk.md:387` ("Lists longer than the node limit"): windowing through state and a source, one intent and one whole validated tree per range change.
      - `docs/spec.md:122` (§5 rule 3); §2 (the laws); §14.
      - `src/react/implement.ts:12-32` and `src/dom/implement.ts:5-34` (an implementation receives props, slots, style, `emit`, `events`, children, items and the portal, and nothing else); `src/formats/language.ts:57-104` (string and array forms require `maxLength` and `maxItems`); `src/validate/tree.ts:31` (5,000 nodes, depth 64, 1 MiB).
    - Options Considered:
      - Raise the node and byte limits — rejected: cost stays linear in rows on the host, the wire and the browser, and the roadmap's rule is budgets on realistic sizes.
      - Keep untyped string handles and host context only — rejected as the only answer: no schema, no validation of what the primitive reads, and neither the widget nor an agent can see what the handle is.
      - Ship a grid kind in the library — rejected: spec §5 rule 3.
      - Let the library fetch pages itself from a URL in the tree — rejected: it would hold a network client and credentials, which is the app's authority (law 4).
    - Chosen Approach:
      - One design before any code, as plans 037–039 did, with the three findings settled in the same decision.
    - API Notes and Examples:
      ```ts
      // The proposal, in one view.
      capabilities.resources = { "audit.rows": { resource: "collection", row: obj({ id: str({ maxLength: 64 }), actor: str({ maxLength: 80 }) }), maxPage: 200 } };
      const value = { $handle: "v1.b3BhcXVl", of: "audit.rows" }; // in source data, in a prop, in an action argument
      <Surface resources={fetchPage} viewState={stored} onViewState={save} uploads={uploadAsViewer} />;
      ```
    - Files to Create/Edit:
      - `plans/evidence/051-resource-design.md`: new.
      - `decision-logs/<date>-resource-handles-view-state-and-upload.md`: new, after approval.
      - This plan: amended citations and shapes.
  - Test Cases to Write:
    - n/a — decision task. `docs_links_resolve` must still pass.
  - Notes (executed 2026-12-07):
    - [`evidence/051-resource-design.md`](evidence/051-resource-design.md) holds the shapes, with rules H (handle form and resources), S (sources), P (pages), V (view state), U (upload), T (starter) and B (select-all and bench). It also holds the four-laws table, the spec text per section and the tree facts from the re-check against `f004f6b`. The owner approved it on 2026-12-07 with the recommended answer to each question: a `resources` map, a new `dataTable`, and the rest as written. It is recorded in [`decision-logs/2026-12-07-1449-resource-handles-view-state-and-upload.md`](../decision-logs/2026-12-07-1449-resource-handles-view-state-and-upload.md). No item was declined.
    - **Boundary answers.**
      - Law 2: the surface core (`/surface`), shared by both adapters, validates every page against the declared `row` before it resolves the implementation's read, and a failed page leaves the implementation nothing to observe.
      - Spec §5 rule 3 stands: the library adds a schema form, a validated read, a per-node value and an uploader hook, and ships no grid.
      - An untyped string handle stays legal.
    - **Amendments to later tasks.**
      - Task 2: `of` is required on capability forms and `invalid-document` on catalog definitions, because a catalog is validated without capabilities. `Handle<Kind, Name>` replaces `Handle<Name>`. Handles are also refused in an action `result`. The Security line no longer claims that a tree handle always traces to a resolver: widget code can write one, and it grants nothing because the fetcher and `verifyHandle` check it (design question 7).
      - Task 4: page bytes are bounded by a new `pageBytes` option, not `limits`. A failed page's fault lasts until the handle value changes. There is no cancellation: `/surface` has no `AbortSignal`.
      - Task 5: view-state arrays need not be unique, because widths repeat.
      - Task 6: `verifyHandle` runs after H7a and immediately before `authorize`, as step H4a. The host suite file is `src/conformance/host.ts`.
      - Task 7: `dataTable` gains `rowKey`.
      - Task 8: the gate is 0.5 ms, from a first measurement of 66 µs for validation plus 67 µs for sizing at load average 35.
    - **Citations.** Every `file:line` was re-checked and amended in place (design §1). The dependency on plan 049 now reads "Task 14": 0.5.0 is held and released by plan 056.

- [x] Task 2: Add the `handle` schema form and declared resources (LF-37)
  - Acceptance Criteria:
    - Functional:
      - The capabilities document gains an optional `resources` map, at most 256 entries keyed by capability name. An entry is `{ resource: "collection", row, maxPage, description? }`, where `row` is an object schema with no handle form and `maxPage` is 1–1,000, or `{ resource: "file", accept, maxBytes, description? }` (used by Task 6; design H.1).
      - The schema language gains `{ type: "handle", resource: "collection" | "file", of?: "<resource name>" }`. In a capability form (`sources.*.result`, `actions.*.args`) `of` is required and only that resource fits. In a catalog definition `of` is `invalid-document`, and any declared resource of the kind fits, so one generic primitive serves many collections and a catalog stays independent of a deployment (design H.2, H.3).
      - A handle value is `{ "$handle": string of 1–512 characters, "of": resource name }` and nothing else.
      - The form is allowed in a capability source's `result`, a capability action's `args` and a definition's `props`. It is `invalid-document` in a manifest's `params`, `state`, `context` and `local`, in a resource's own `row`, in an action's `result`, and in a definition's `viewState` (Task 5).
      - `validateCapabilities` rejects a capability handle form whose `of` is missing, names no resource, or names a resource of another kind, as `unknown-name` at `.../of`. `capabilitiesFor` keeps the resources the manifest's kept sources and actions name (design H.5).
      - Tree validation rejects, as `invalid-prop` at the prop: a value that is not exactly a handle value, a handle whose `of` is not a kept resource, and a handle of the wrong resource kind. This is the request's "a handle of the wrong kind is `invalid-prop` at validation".
      - `classifyCatalogChange` (`src/formats/catalog.ts:663`) treats a prop that changes to or from a handle form, or changes its `resource`, as major.
      - `Infer` maps the form to a branded `Handle<Kind, Name>` type (`Handle<"collection", "audit.rows">` from a capability form, `Handle<"collection", string>` from a definition), so a wrong-kind handle fails to compile in TSX.
      - Spec §5, §9 and §10 state the form, the value and the rejections.
    - Performance: `bench/validator.bench.ts` on the 679-node tree stays within its gate; a tree with no handle prop pays no added check per node.
    - Code Quality: the form follows the `url` keyword's path through the code (`src/formats/language.ts:11-36`, `:57-104`; `compileSchema` and the `url` branch at `src/validate/schema.ts:134-200`, which gains a resource table argument; `compareUrl` at `src/formats/catalog.ts:422`). One compiled check; no second walk.
    - Security: law 2 — a tree cannot name a resource the app did not declare. Law 4 — the form cannot appear in `params`, `state`, `context` or `local`. Widget code can still write a handle-shaped value in `render()`; it grants nothing, because the app's fetcher authorises every page as the viewer (Task 4) and `verifyHandle` checks every handle in an intent (Task 6) (design question 7).
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md` (format chores, the API register).
      - `typescript-advanced-types` — the branded `Handle<Kind, Name>` in `Infer` and the generated component types.
    - Library Documentation to Check Before Implementation:
      - none; read `src/schema.ts:47-66` (`Infer`), `src/formats/capabilities.ts:38-97`, `:178-237`, `src/validate/schema.ts:134-262`.
    - Documentation Reviewed:
      - Task 1's design; spec §5 (schema language), §10.
      - `src/validate/compile.ts:117-122` (`ValidatorFacts`): a compiled validator keeps its facts (`build`, `actions`, `local`, `offered`) in one table. The declared resources join it, so the browser's validator can check a page (Task 4) without a second document.
    - Options Considered:
      - Row schema and page bound inline on the keyword, with no `resources` map — rejected in the proposal: a handle value in a tree would not say which row schema its pages follow, so the wrong-kind check would need a digest stamped by the host. Task 1 decides.
      - A handle as a plain string with a prefix convention — rejected: nothing to validate, and a string prop of any primitive would accept it.
      - Allow handles in widget state — rejected: state is written by `setState` intents from the browser, so a handle there would be viewer-supplied.
    - Chosen Approach:
      - A named declaration in the capabilities document, which is deployment data like sources and actions, and a self-describing value.
    - API Notes and Examples:
      ```ts
      const rows = handle({ resource: "collection" });                 // any declared collection
      const audit = handle({ resource: "collection", of: "audit.rows" }); // exactly this one
      defineComponent({ kind: "dataTable", props: obj({ label: str({ maxLength: 80 }), rows }), /* … */ });
      ```
    - Files to Create/Edit:
      - `src/formats/language.ts`, `src/schema.ts`: the form, `handle()`, `Infer`.
      - `src/formats/capabilities.ts`: `resources`, its checks; `capabilitiesFor` keeps the resources a manifest's sources and actions name.
      - `src/formats/manifest.ts`, `src/formats/catalog.ts`: the placement rejections; `compareSchemas`.
      - `src/validate/schema.ts`, `src/validate/compile.ts`: the compiled check and the resource facts.
      - `src/sdk/gen.ts`: the five generators.
      - `schemas/*.json` (generated), `conformance/corpus/`: new cases only.
      - `docs/spec.md` §5, §9, §10; `docs/formats.md`; `docs/migration-0.5.md`; `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `handle_form_schema_and_type_agree`: the JSON Schema accepts what the TS type allows; fails if either drifts.
    - `handle_of_undeclared_resource_is_unknown_name`: fails if `validateCapabilities` accepts a dangling or missing `of`.
    - `definition_handle_with_of_is_invalid_document`: fails if a catalog definition may name a resource.
    - `handle_form_rejected_in_params_state_context_and_local`: one case per place; fails if a manifest may hold the form.
    - `handle_of_wrong_kind_is_invalid_prop`, `handle_of_undeclared_resource_is_invalid_prop`, `malformed_handle_value_is_invalid_prop`: tree validation; each fails if the check is skipped.
    - `handle_prop_change_is_major`: catalog evolution.
    - Type-level: `wrong_handle_fails_to_compile` in the generated component types.
    - Corpus cases for each rejection above.
  - Notes (executed 2026-12-07):
    - **What changed.** `handle({ resource, of? })`, `Handle<K, N>`, `ResourceKind`, `isHandleValue` and `handleForms` in `src/schema.ts`; `Infer` maps the form to `Handle<K, N>` (brand by an optional `unique symbol` member, so a file handle does not fit a collection prop). `languageForms(pattern, icon, handle)` gains the form; the schema language, catalog, capabilities and manifest grammars parse it, the template grammar does not. `Capabilities.resources` (`CollectionResource | FileResource`, ≤ 256, `ACCEPT` grammar for `accept`), `validateCapabilities` checks (`unknown-name` at `.../of`; `invalid-document` at the form in a `row`, a source's `params` and an action's `result`), `keptResources` and `capabilitiesFor` (keeps reached resources, omits the key when none). `validateCatalog` refuses `of` on a definition prop; `validateManifest` and `validateManifestShape` refuse the form in `params`, `state`, `context` and `local` with one error at the form (`noManifestHandles`). `compileSchema` takes a fourth argument, the kept resource kinds; `compileValidator` compiles a kind's props per manifest only when they hold a handle form (others stay in the cached catalog work) and adds `resources` to `ValidatorFacts`. `classifyCatalogChange`: handle ↔ other type, or a changed `resource`, is major. Generators: `_Handle<…>` types with an import only when a definition has a handle prop, a closed `{ $handle, of }` JSON Schema for element and template schemas, `handle<kind[ name]>` in the digest, no sample value. Template `describe`/`shape` know the form (fit by kind and `of`); operators are Task 3.
    - **Tests.** `src/__tests__/handle.test.ts` (11 cases, the plan's names plus row/params/result placement, `capabilitiesFor` and generated output), `src/__tests__/handle-gen-types.test.tsx` (`wrong_handle_fails_to_compile` against `fixtures/widgets/handle.gen.ts`, added to `gen:check`), and 20 corpus cases (capabilities 7, catalog 2, manifest 4, ui-tree 5, with `common/handle-{capabilities,catalog,manifest}.json`). `capabilities` may now return `unknown-name` (`FORMAT_KINDS`).
    - **Performance.** At load average 35 every wall row of `bench/validator.bench.ts` misses, untouched ones included, so the gate was checked by a same-process interleaved A/B against `0b3d3e0` on the 679-node tree: NEW/HEAD CPU 0.918, 0.975, 1.010. A kind without a handle prop compiles and checks exactly as before.
    - **Check.** `build`, `gen:check`, `typecheck`, `lint` and `format:check` pass; every test this task touches passes (handle, corpus, exports, validator rules with a new `handle` row and baseline entry, schemas, migration guide, API stability with an `Infer` register entry). The full `bun run test` ran at load average 35–45 and failed 88 tests that are not this task's: Playwright pages closing ("Target page, context or browser has been closed") in the browser suites, and render time limits ("Render exceeded 100 ms", a 5,100 ms runner kill) in the authoring, MCP and capture tests. `src/__tests__/react-browser.test.tsx` fails the same way in a clean worktree of `0b3d3e0` at the same load.
    - **Spec and docs.** Spec §5 (the form, **Handles**), §7.1 (`resources`), §9 (the wire value), §10 (the H.6 rejection); `docs/formats.md` "Resources and handles"; `docs/migration-0.5.md` "Other changes to check" (an exhaustive `switch` over `LanguageSchema.type` needs a `handle` case); CHANGELOG Added line and register mirror. Register: `handle`, `Handle`, `ResourceKind`, `Resource`, `CollectionResource`, `FileResource` added; `LanguageSchema`, `Capabilities` and the four schema files widened. `LanguageSchema` is registered `widened`, as plan 047 registered `uniqueItems`, with the switch note in the migration guide rather than a break heading.
    - **Findings for later tasks.**
      - Task 3: `checkValue` has no resource table, so a definition form there accepts any well-formed `of`; a capability form checks `of` by equality, which is all `fitData` needs. Element and template schemas already carry the handle value schema; Task 3 adds the operator rule and the digest's resource list.
      - Task 5: `handleForms` is the walk for refusing a handle in `viewState`.
      - Task 6: an event's object, array and selection carries already refuse a handle structurally; the `{ handle: "file" }` carry is a new `carries` member. `ValidatorFacts.resources` holds the kept resources (Task 4's row schemas, Task 6's file resources).
      - `liveframe gen` emits an unused `_Intent` import for a catalog with no value-carrying event (biome `noUnusedImports`); the handle fixture gives `pagedRows` an `onOpen` string event instead of fixing the generator here. Recorded for Task 9's sweep.

- [x] Task 3: Let a source answer a handle, and show its shape to the widget and to agents (LF-37)
  - Acceptance Criteria:
    - Functional:
      - A capability source's `result` may hold handle forms. The host's fit step (`fitData`, `src/host/render.ts:96-121`, called in `finish` at `:514`) checks each handle value in a resolver's answer against the declared form; a mismatch is the source's `invalid-result` outcome, as for any other value.
      - The widget receives the handle value in `data` and can pass it to a prop or put it in an action's literal arguments. Its generated type is `Handle<"collection", "audit.rows">`. It cannot read rows, because none exist on the host side of this path.
      - A template can move a handle with a path read. Every operator applied to one, `$eq` included, is a static error from `validateTemplate`. A template cannot build one: object constructors refuse `$`-prefixed keys (`src/sdk/gen.ts:570-596`).
      - `generateDigest` lists each resource a manifest's sources can answer, with its row schema and page bound, and `generateTemplateSchema` accepts a handle where a prop takes one. The MCP capabilities tool returns `resources`.
      - `renderKey` hashes the handle value like any other data. The host guide says a host should issue the same token for the same query and viewer, so an unchanged render is still skipped.
      - No `HostEvent` carries a token. The test for the events promise (`src/host/types.ts:129-134`) covers it.
      - Spec §7.1, §7.2, §7.6 and §7.7 (R4–R5) state the rules.
    - Performance: `bench/host.bench.ts` overhead stays within its budget; a source result with no handle form pays nothing.
    - Code Quality: the fit step reuses the compiled check from Task 2. No handle-specific branch in `src/host/render.ts` beyond what the schema check does.
    - Security: law 4 — the token is issued by the app's resolver for the viewer it was called with (`HostWiring.resolve`, `src/host/types.ts:59`). The library copies it and never reads it. Law 2 — a resolver answer with a malformed handle never reaches the widget.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md` for the host pipeline, `references/sdk.md` for codegen.
    - Library Documentation to Check Before Implementation:
      - none; read `src/host/render.ts:31-121`, `:495-553` (`finish`), `src/formats/manifest.ts:513-547` (`bindSources`), `src/validate/compile.ts:58-67` (`dataSchema`), `src/template/` static checker.
    - Documentation Reviewed:
      - Task 1's design; `docs/host.md` (sources and outcomes); `docs/templates.md` (operator typing).
    - Options Considered:
      - A separate `handles` channel on `resolve` beside source results — rejected: a second authority path for the same viewer and the same call.
      - Let widget code read a first page on the host — rejected: it puts rows back into the widget's inputs and the tree, which is what the handle avoids.
    - Chosen Approach:
      - A handle is an ordinary value inside a source's `ok` answer, typed by the source's declared result.
    - API Notes and Examples:
      ```ts
      sources: { "audit.query": { params: obj({ filter: str({ maxLength: 200 }) }),
        result: sourceOutcome(obj({ rows: handle({ resource: "collection", of: "audit.rows" }) })) } }
      // the app's resolver, as the viewer:
      return { rows: { ok: true, value: { rows: { $handle: issueFor(viewer, query), of: "audit.rows" } } } };
      ```
    - Files to Create/Edit:
      - `src/host/render.ts` (tentative — only if the compiled check does not already cover the fit), `src/host/__tests__` or `src/__tests__/host-render.test.ts`.
      - `src/template/expr/*` static checker: the handle type.
      - `src/sdk/gen.ts`, `src/cli/mcp.ts`, `src/authoring/index.ts`: types, digest, capabilities tool.
      - `docs/spec.md` §7.1, §7.2, §7.6, §7.7; `docs/host.md`, `docs/sdk.md`, `docs/templates.md`, `docs/mcp.md`.
  - Test Cases to Write:
    - `source_handle_reaches_the_widget_as_data`: a resolver answer with a handle renders a tree whose prop holds it.
    - `malformed_source_handle_is_invalid_result`: fails if a bad token or wrong `of` reaches the widget.
    - `template_operator_on_a_handle_is_a_static_error`: fails if `validateTemplate` lets an operator read inside one.
    - `host_events_hold_no_handle_token`: fails if any event of a render or an intent contains the token text.
    - `digest_lists_resources_a_manifest_can_reach`, with a `--check` drift fixture in `gen:check`.
  - Notes (executed 2026-12-07):
    - **What changed.** Task 2's compiled check already fits a source's handle at R5 (`fitData`), so `src/host/render.ts` is unchanged, as S.1 asked. Templates already refused a handle under every eager operator (no operand kind takes the `handle` type, `$get` and `$merge` included) and a path into one (`stepInto`), and `$cond`, `$coalesce`, `$let` and `$map` pass it through. The one gap was `$lit`: `{ "$lit": { "$handle", "of" } }` passed `binds` through `checkValue`, so a template could build a handle. `binds` (`src/template/scope.ts`) now refuses a literal holding a `$handle` member at any depth where the target holds a handle form (`invalid-prop` at the binding). It is not refused in `$lit` itself, because a 0.4.1 template could hold such a literal for a plain JSON prop and the combined 0.5.0 allows no stored-document break. `generateDigest` gains a `## Resources` section from `keptResources` (sorted; a collection's row schema and `maxPage`, a file's `accept` and `maxBytes`, the description). The MCP `list_capabilities` already returned `resources` (its output schema is the regenerated capabilities schema and `withoutMeta` keeps the key); its description now says so. `generateTemplateSchema` needs nothing: a template prop is an expression, so a path read validates.
    - **Tests.** `src/__tests__/handle-source.test.ts` (6 cases: the plan's five plus `mcp_capabilities_tool_returns_resources`); `source_handle_is_typed_in_widget_data` in `handle-gen-types.test.tsx` (`Infer` of a source result gives `Handle<"collection", "audit.rows">` in `data`, which fits the generated prop and no other resource); `src/__tests__/fixtures/widgets/handle.digest.md` with a `--check` line in `gen:check`.
    - **Performance.** The render path is unchanged, so `bench/host.bench.ts` was not re-run: a source with no handle form runs exactly the code it ran before. The `binds` check runs at install, on literals only.
    - **Spec and docs.** Spec §5 (a `$lit` cannot fill a handle form), §7.1 (a source answers a handle; issue the same token for the same query and viewer), §7.2 (the digest's resources; `Handle<K, N>` in `data`), §7.6 (**Handles** bullet), §7.7 (R5 fits the handle; events carry no source data, so no token), §13 (`list_capabilities`). `docs/host.md` "Answer a handle to a paged collection"; `docs/sdk.md` "Sources that answer a handle" and the digest paragraph; `docs/templates.md`; `docs/mcp.md`; CHANGELOG (the LF-37 Added line extended). No declaration changed, so no register entry.
    - **Check.** `build`, `gen:check`, `typecheck`, `lint` and `format:check` pass. The full `bun run test` ran at load average 25–45: 2,822 pass. Two failures it found were this task's and are fixed (`spec_paragraphs_stay_short`, so the R5 handle text sits in §7.7 rule 4; and the host guide tests, which read `ts` blocks by position, so the new host guide example is inline code). `stream_patch_matches_diff_trees_in_effect` (5 s timeout) and `mcp_pack_draft_template_inline` fail the same way on a clean tree of `6188c73` at the same load.
    - **Findings for later tasks.**
      - Task 6: `host_events_hold_no_handle_token` dispatches an intent whose arguments hold a collection handle, with no `verifyHandle`. Once Task 6 fails closed, that test passes `verifyHandle: () => true`.
      - Task 8: a template moves a handle into an action argument (`exporting` in the new test), which is the shape the select-all bulk action needs.

- [x] Task 4: Give the surface a page fetcher and validate every page before an implementation reads it (LF-37)
  - Acceptance Criteria:
    - Functional:
      - `createSurfaceCore`, `<Surface>` and the DOM renderer take an optional `resources` function: the app's fetcher. It receives `{ handle, cursor?, limit }` and resolves `{ rows, next?, total? }`.
      - An implementation asks for a page through its node context, by prop name. The request's `limit` is clamped to the resource's `maxPage`.
      - Before the implementation's promise resolves, the core checks: the answer has `rows` and optional `next` and `total` only; `rows` is an array of at most the clamped `limit`; every row fits the declared `row` schema; `next` is a string of 1–512 characters; `total`, if present, is a non-negative safe integer; the page's JSON size, counted in the same walk with `stringBytes` (`src/validate/bytes.ts:8`), is within `pageBytes` (a new surface option, default 1 MiB, 1 KiB–16 MiB; design P.3). The handle is read from the node's validated props, never from the implementation's argument.
      - A page that fails rejects the read with a typed failure, rebuilds the node's context with a `fault` so it draws its fallback (the path a failed binding takes today, `NodeContext.fault`, `src/surface/core.ts:64`, built in `build` at `:1152-1182`) until the node's handle value changes, and raises `{ type: "resource-rejected", nodeId, prop, errors }`. The implementation never sees the page.
      - A fetcher that throws or rejects raises `{ type: "resource-failed", nodeId, prop }` with no fetcher text, and rejects the read. The node keeps drawing: a failed fetch is the primitive's to show.
      - With no `resources`, a read rejects with a typed failure and raises the same `resource-failed` event.
      - No page read raises an intent. A tree whose handle token is unchanged across revisions keeps the implementation's loaded pages, because the node keeps its id. A read whose node has left the tree, or whose surface was replaced or unmounted, rejects and its late answer is discarded unvalidated (design P.9).
      - Server rendering fetches nothing; `docs/renderer.md` says what a handle-backed primitive draws on the server.
      - `rendererSuite()`, `rendererBrowserSuite()` and `domRendererBrowserSuite()` (there is no `domRendererSuite()`: `/dom` is client-only) gain cases for a valid page, a failing page, a failing fetcher and "no intent per page", shared from `src/conformance/renderer/`.
      - Spec §11 states the contract.
    - Performance: validating and sizing a 200 × 8 page costs at most 0.5 ms CPU (Task 8 gates it; first measurement 66 µs validate + 67 µs size at load 35). A surface with no handle prop builds nothing for this path.
    - Code Quality: the page check lives in `/surface` and is shared by both adapters. The core holds no page cache, no retry and no timer: the implementation owns what it keeps.
    - Security: law 2 — the only way an implementation obtains rows is the validated read. Law 4 — the fetcher is the app's and runs with the viewer's own session; the handle grants nothing the app's endpoint does not check.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`.
      - `typescript-advanced-types` — `resource(prop)` typed from the definition's handle props.
    - Library Documentation to Check Before Implementation:
      - none for the core. No cancellation: the README runtime matrix gives `/surface` no non-ECMAScript globals, so it cannot take an `AbortSignal` (design question 10).
    - Documentation Reviewed:
      - `src/surface/core.ts:72-127` (`SurfaceEvent`), `:140-193` (`SurfaceCoreOptions`, callbacks read when used), `:746-836` (`context`); `src/react/renderer.tsx:52-80` (`SurfaceProps`); `src/dom/renderer.ts:23-56` (`MountOptions`); `src/conformance/renderer/structure.ts:183-221` (`failed_binding_draws_the_node_fallback`, the precedent for a node fallback case).
    - Options Considered:
      - Validate pages in the implementation with an exported helper — rejected: law 2 would depend on each primitive remembering to call it.
      - A core-owned page cache keyed by handle and cursor — rejected: it adds eviction policy and memory the library would have to bound; no measurement calls for it.
      - Fetch through `onIntent` — rejected: every page becomes a host intent, which is the cost the request removes.
    - Chosen Approach:
      - A validated read on the node context, with the app's fetcher behind it.
    - API Notes and Examples:
      ```ts
      type ResourceRequest = { readonly handle: HandleValue; readonly cursor?: string; readonly limit: number };
      type ResourcePage = { readonly rows: readonly Json[]; readonly next?: string; readonly total?: number };
      // in an implementation
      const page = await resource("rows").read({ cursor, limit: 100 }); // rows already validated
      ```
    - Files to Create/Edit:
      - `src/surface/core.ts`, `src/surface/implementation.ts`, `src/surface/index.ts`: the option, the read, the events.
      - `src/react/implement.ts`, `src/react/renderer.tsx`, `src/dom/implement.ts`, `src/dom/renderer.ts`: `resource` on the implementation props; the option.
      - `src/conformance/renderer/resources.ts`: new shared cases; `src/conformance/react/*`, `src/conformance/dom/*`: register them.
      - `docs/spec.md` §11; `docs/renderer.md`; `docs/conformance.md`; register entries.
  - Test Cases to Write:
    - `page_is_validated_before_the_implementation_reads_it`: a spy implementation records what it received; fails if an invalid row reaches it.
    - `failing_page_draws_the_node_fallback_and_raises_resource_rejected`.
    - `oversized_page_and_overlong_cursor_are_rejected`.
    - `throwing_fetcher_raises_resource_failed_without_its_text`.
    - `page_reads_raise_no_intent`: an `onIntent` spy stays empty across page reads.
    - `unchanged_handle_keeps_loaded_pages_across_a_revision` (browser).
    - `server_render_fetches_nothing`.
  - Notes (executed 2026-12-07):
    - **What changed.** `src/surface/page.ts` holds `ResourceFetcher`, `ResourceRequest` (its `handle` is `Handle<"collection">`), `ResourcePage`, `ResourceReader` and `checkPage`. One walk copies the fetcher's answer into frozen JSON and counts its bytes with `stringBytes`. Cycles, non-JSON values and nesting past 64 fail. The copy is then checked: page keys, `rows` length against the clamped limit, each row with the compiled `row` check, `next` and `total`. The implementation receives that copy, so a fetcher that keeps its objects cannot change a checked page. `ValidatorFacts.pages` holds each kept collection's compiled `row` and `maxPage`; it is empty when no resource is declared. In the core:
      - `NodeContext.resource(prop)` throws `RendererError` for a prop that is not a top-level handle prop (`KindSpec.handles`). It returns a reader cached per node id and prop while the handle value is `sameJson`.
      - `readPage` checks `limit`, `cursor` and `pageBytes` before calling the fetcher. All three are read when used; a bad `pageBytes` rejects the read at `/pageBytes`.
      - A rejected page is recorded in `pageFaults` by node id. `faultPage` drops the recorded builds of the node and its ancestors and calls `redraw()`, the notify path now shared with `commitLocalWrites`. The node is then built with a `fault`, and every other node keeps its context.
      - `forgetReads` prunes faults and readers of nodes that left the tree on each accepted tree, and clears them all when the surface is replaced. It runs only when either map is non-empty.
      - The P.9 liveness check uses a per-tree id index, built on first need. A late answer is discarded unvalidated. A read whose handle changed under it is discarded too: P.4's fault belongs to the old handle.
      - `build` gained `faultOf` and `faulted` helpers to stay under the complexity limit.
    - **Adapters.** `<Surface resources pageBytes>` and `/dom`'s `MountOptions.resources`/`pageBytes` are read through the existing getters. `ImplementationProps.resource` and `DomNode.resource` are typed `(prop: HandleProps<D["props"]["properties"]>) => ResourceReader`, written inline: a `Resource<D>` alias made the parameter invariant in `D`, which broke the starter's `implement` calls.
    - **Conformance.** `src/conformance/renderer/resources.ts` adds four browser cases, shared by both adapters: `valid_page_reaches_the_implementation`, `rejected_page_draws_the_node_fallback`, `failing_fetcher_raises_resource_failed` and `page_reads_raise_no_intent`. They use a new optional `BrowserFixtures.resources: { tree, read, page, rows }` and pass with nothing to check when no kind declares a handle prop. Both pages gain `configure({ pages })` and `requests()`, and a failing fetcher rejects with `FETCHER_SECRET`, which no event may carry. `rendererSuite()` gains `server_render_fetches_nothing`. The plan named a `domRendererSuite()`, which does not exist: `/dom` is client-only and its structural cases run inside `domRendererBrowserSuite()`. The renderer fixtures gain a `pagedList` kind, the `tasks.rows` resource, a `tasks.export` action (so the manifest keeps the resource), and `withPagedList` recipes. Two mutant subjects, `hide-rejected` and `page-intent`, fail their cases in both adapters.
    - **Tests.** `src/__tests__/surface-resources.test.ts` has 11 cases: the plan's core names, plus clamping, byte counting, late answers, reader identity (`unchanged_handle_keeps_its_reader_across_a_revision`, the core half of the browser case) and non-handle props. The resource cases and mutants are added to `conformance-renderer-browser.test.tsx` and `conformance-dom-browser.test.ts`, along with a missing-fixture test for React. `server_render_fetches_nothing` in `conformance-renderer.test.tsx` passes the fixture and catches a primitive that reads while it renders.
    - **Performance.** `checkPage` on 200 rows × 8 scalar columns measured 0.128 ms median and 0.28 ms p95 at load average 24, against the 0.5 ms budget Task 8 gates. A surface with no handle prop allocates only the `resource` closure on each context. It creates no reader, fault or index, and `build` pays one `pageFaults?.size` check.
    - **Spec and docs.** Spec §11: `resource(prop)` in `NodeContext`, the **Pages of a handle** bullet (P.1–P.9), the two events in the observability list, and `/dom`'s `resources`, `pageBytes` and `node.resource`. `docs/renderer.md`: "Read pages of a handle" and the two events in the `onEvent` table. `docs/conformance.md`: the `resources` fixture row and `server_render_fetches_nothing`. CHANGELOG: the LF-37 Added line is extended, and the register mirror is synced. Register entries: `ResourceFetcher`, `ResourceRequest`, `ResourcePage` and `ResourceReader` are added, and `SurfaceEvent`, `SurfaceCoreOptions`, `NodeContext`, `createRenderer`, `ImplementationProps`, `MountOptions`, `DomNode`, both `BrowserFixtures`, `conformancePage` and `domConformancePage` are extended. `rendererSuite` gets no entry, because its declaration did not change (`api-stability` reports such an entry as stale).
    - **Check.** `build`, `gen:check`, `typecheck`, `lint` and `format:check` pass. Every test this task touches passes on its own: `surface-resources`, `conformance-renderer`, the resource cases and mutants in `conformance-renderer-browser` and `conformance-dom-browser` (also `dom_suite_runs_the_shared_cases`), `api-stability`, the migration guide, the spec structure, and the renderer and conformance guides. The full `bun run test` ran at load average 48–66 and failed 121 tests:
      - `reference_fixture_passes_arrival_and_interaction_browser_cases` hit its 120 s limit, and the shared browser then refused new contexts, which caused 106 "Target page, context or browser has been closed" failures.
      - Other tests hit 5 s runner limits in `cli-mcp`, `authoring` and the CSS browser files.
      - A clean worktree of `d296f28` fails the same reference test at the same load (120,001 ms), and `conformance-catalog` and `authoring` pass on their own.
      - That reference test now leaves out the four resource cases, which run in their own test, as it already left out `every_styled_state_is_reachable`.
    - **Findings for later tasks.**
      - Task 5: "a view write redraws only that node" can reuse `redraw()` and `faultPage`'s path invalidation (drop the recorded builds of the node and its ancestors).
      - Task 7: `dataTable` reads in an effect, as the fixture `pagedList` does, so `server_render_fetches_nothing` holds. The starter must supply a `resources` fixture, or its browser suites fail the four new cases.
      - Task 8: the gated bench row can call `checkPage` directly (`src/surface/page.ts`) with a compiled `row`, as the measurement above did.

- [x] Task 5: Let a definition declare view state the surface validates and the app persists (LF-44)
  - Acceptance Criteria:
    - Functional:
      - A definition may declare `viewState`, an object schema under the bounds plan 047 sets for local state (at most 32 properties: non-nullable scalars, arrays of non-nullable scalars with `maxItems` 1–256, and selections, within the 65,536-character local capacity; no nested object, `url`, `icon` or handle form), except that arrays need not declare `uniqueItems`: column widths repeat (design question 8, V.1).
      - An implementation receives `view.value` (the current value, or `undefined`) and `view.set(next)`, or no `view` when the kind declares none. The core validates each write against the schema; an invalid write changes nothing, returns `false` and raises `{ type: "view-rejected", nodeId }`.
      - `<Surface viewState onViewState>` and the DOM renderer's matching options carry a map from node id to value. `onViewState` is called with the whole next map and `{ nodeId }`. With `viewState` omitted the core keeps the map itself for the surface's life. Entries for node ids not in the tree are kept untouched (design V.3, V.5).
      - A value supplied through `viewState` is validated when the node it names is drawn. An invalid one, or one whose node now has another kind, is dropped and raises `{ type: "view-dropped", nodeId, errors }`. This is the request's "an invalid stored value is dropped with a `SurfaceEvent`".
      - The map is bounded: at most 256 entries and 64 KiB in all; an entry over the bound is dropped the same way.
      - View state never appears in an intent, an origin, a tree or a patch, and it is not an input to the widget. `checkOffered` and `handleIntent` are unchanged.
      - `generateDefinitions` and `generateDigest` show each kind's `viewState` schema, so an agent can see what a primitive remembers.
      - A view write redraws only that node, as a local write does.
      - Renderer conformance covers a write, a restore, an invalid stored value and a kind change, in both adapters.
      - Spec §5 and §11 state the contract; `docs/renderer.md` has a section on saving view state per user.
    - Performance: a surface whose catalog declares no `viewState` builds nothing for it. A write does not revalidate the tree.
    - Code Quality: the write path reuses the local-state commit and notify path in `src/surface/core.ts:944-1003` (`resolveLocalWrites`, `commitLocalWrites`, `writeLocal`). No storage, no debounce and no timer in the library: the app decides when to save.
    - Security: law 4 — view state grants nothing and reaches no host code through the library. Law 2 — a stored value is validated before an implementation reads it. Law 3 — the schema is scalars and arrays of scalars, so a stored value cannot carry CSS; a width is a number the primitive applies in its own trusted CSS.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`, `references/formats.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/surface/core.ts:140-193`, `:944-1003`, `:1152-1182`; `src/formats/manifest.ts:144-200` (plan 047's local checks).
    - Documentation Reviewed:
      - Task 1's design; spec §8 (local state rules), §11 (id-keyed reconciliation keeps component state across revisions, which is where this state lives today).
    - Options Considered:
      - Put view state in manifest `local` — rejected: local state belongs to the widget's manifest and resets with the surface; view state belongs to a primitive and outlives a revision and a reload.
      - Send view state to the host as `setState` — rejected: a column drag would be an intent per frame, and the widget would need a state key per primitive.
      - Make it a widget input — rejected for the first form: it needs a host round trip. An app that wants the widget to see it can pass it as `context`.
    - Chosen Approach:
      - A per-node value the core validates in both directions, with the app as the only store.
    - API Notes and Examples:
      ```ts
      defineComponent({ kind: "dataTable", viewState: obj({ widths: arr(int({ minimum: 40, maximum: 2000 }), { maxItems: 64 }) }), /* … */ });
      <Surface viewState={saved} onViewState={(next) => saveForUser(next)} /* … */ />;
      const { value, set } = view; set({ widths: [...] });
      ```
    - Files to Create/Edit:
      - `src/formats/catalog.ts`: `viewState`, its bounds, `classifyCatalogChange` (adding `viewState` is minor; a narrowed schema is major).
      - `src/surface/core.ts`, `src/surface/implementation.ts`: the value, the setter, the events.
      - `src/react/implement.ts`, `src/react/renderer.tsx`, `src/dom/implement.ts`, `src/dom/renderer.ts`: `view`; the options.
      - `src/sdk/gen.ts`: definitions and digest.
      - `src/conformance/renderer/view-state.ts`: new shared cases.
      - `schemas/`, `conformance/corpus/`: new cases; `docs/spec.md` §5, §11; `docs/renderer.md`; `docs/formats.md`; register entries.
  - Test Cases to Write:
    - `view_write_is_validated_and_redraws_one_node`: fails if an invalid write is stored or the whole tree is rebuilt.
    - `stored_view_state_is_restored_on_mount`.
    - `invalid_stored_view_state_is_dropped_with_an_event`; `view_state_of_a_changed_kind_is_dropped`.
    - `view_state_never_reaches_an_intent_or_origin`: an `onIntent` spy sees no view value.
    - `view_state_map_over_its_bound_is_dropped`.
    - `view_state_schema_with_a_handle_or_nested_object_is_invalid_document`.
  - Notes (executed 2026-12-07):
    - **What changed.**
      - `src/formats/local.ts` now holds the `local` form checks, moved from `manifest.ts` and parameterised by pointer, noun and `unique` (`checkScalarForm`, `LOCAL_FORM`). The manifest's messages and pointers are unchanged. The form now also refuses an `icon` string, which a manifest grammar already could not hold.
      - `Definition.viewState` (optional object schema) is in the type and in `schemas/catalog.json`. `validateCatalog` runs `checkViewState`: schema relationships first, then the `local` form with `unique: false`. A handle, a nested object, `url` or `icon` is `invalid-document`, and a bound over its ceiling is `limit-exceeded`, under `/definitions/<i>/viewState`. Structural errors collapse to that pointer, as `props` errors do. In `classifyCatalogChange`, adding `viewState` is minor, removing it is major, and a changed schema goes through `compareSchemas` (V.7).
      - `src/surface/view.ts` holds `View`, `ViewState`, `readViews` and the bounds (256 entries, 64 KiB with keys). `page.ts` exports `boundedJson`, the frozen-copy byte walk `checkPage` already used.
      - In the core, `KindSpec.view` is the compiled `viewState`, and `NodeContext.view` is built in `context()` by `viewOf`. A stored value is checked once per value object and kind (`viewFits`, a `WeakMap`). An unfit value, or one whose kind declares none, is dropped with `view-dropped`.
      - `writeView` copies and bounds the value, checks it, and invalidates the recorded builds of the node and its ancestors. That walk is `invalidate(ids)`, which `faultPage` now shares. It then redraws and calls `onViewState` with a frozen record. An equal write is a no-op that returns `true`.
      - **Deviation from design V.5's API:** `SurfaceCore` gains `readViewState()`. The core reads `viewState` when it is made. `<Surface>` calls `readViewState()` in a layout effect when the prop's identity changes, and `/dom`'s `set({ viewState })` calls it too. The record last handed to `onViewState` is the core's `viewSource`, so an app that echoes it back causes no read. Reading the map during render would have moved the core from a render React may discard.
    - **Finding: cached builds and view values.** A recorded build was reused by `UiNode` identity, so a node object that came back (A → B → A, or a test reusing objects) drew a stale `view`. `Entry` and the core now carry a `viewEpoch`. It is bumped on a drop, on a read of a changed map, and on a write to a node not in the tree. The fast path in `build` and `drawnBefore` require the current epoch, and `branch` keeps a context only when its `view.value` is the stored value. A write to a drawn node does not bump the epoch, so a write redraws one node and its ancestors and never walks or validates the tree.
    - **Adapters and conformance.** `ImplementationProps.view` and `DomNode.view` are `ViewOf<D>`: `View<Infer<viewState>>`, `undefined` for a kind without one, and either for a wide definition. `<Surface viewState onViewState>` and `/dom`'s `viewState` and `onViewState` are read through the existing getters. `src/conformance/renderer/view-state.ts` adds four browser cases shared by both adapters: `view_write_is_validated_and_saved`, `stored_view_state_is_restored`, `invalid_stored_view_state_is_dropped` and `view_state_of_a_changed_kind_is_dropped`. They use a new optional `BrowserFixtures.view: { tree, write, stored, shows, changed }` and pass with nothing to check when no kind declares `viewState`. Both pages gain `configure({ viewState })` and `views()`. The test fixtures' `pagedList` declares `viewState: { width }`, drawn as `data-width` and set by a `Widen` button. Two mutant subjects fail their cases in both adapters: `forget-view` never passes the stored map, and `hide-dropped` hides `view-dropped`. The reference fixture test leaves the view cases to their own test, as it does the resource cases.
    - **Tests.** `src/__tests__/view-state.test.ts` has 9 cases: the plan's seven names, plus `view_state_change_is_classified` and `digest_shows_each_kinds_view_state`. Four catalog corpus cases cover a valid declaration, a handle, a nested object and `maxItems` over 256. The React and DOM browser files gain the view cases, the mutants and a missing-fixture test. `schemas.test.ts` copies `src/formats/local.ts` into its drift sandbox.
    - **Performance.** A catalog with no `viewState` compiles nothing for it. A context build pays one `views.values.size` check, `build` one epoch comparison and `branch` one identity comparison. A write copies one value and walks the tree once to find the node's ancestors, as `faultPage` does. It never calls the validator. No bench row was added: the design sets no budget for this path beyond "nothing without `viewState`".
    - **Spec and docs.** Spec §5 has a **`viewState`** definition bullet, and §11 has a **View state** bullet and the two events in the observability list. `docs/formats.md` covers `viewState` under "Definitions and catalogs". `docs/renderer.md` has "Save view state per user" and the two events in the `onEvent` table, and `docs/conformance.md` has the `view` fixture row. The CHANGELOG has an LF-44 Added line, with its register mirror synced. Register: `View` and `ViewState` are added. `Definition`, `catalog.json`, `NodeContext`, `SurfaceEvent`, `SurfaceCoreOptions`, `SurfaceCore`, `ImplementationProps`, `createRenderer`, `MountOptions`, `DomNode`, both `BrowserFixtures`, `conformancePage` and `domConformancePage` are extended (all widened, following the precedent `SurfaceCore.speak` set). No migration heading: no declaration is `changed`.
    - **Check.** `build`, `gen:check`, `typecheck`, `lint` and `format:check` pass. The full `bun run test` ran at load average 20–45 for 50 minutes: 2,840 pass and 21 fail. Every failure is a time limit or a closed shared browser ("Target page, context or browser has been closed"), in the motion, proof host, preview, capture, acceptance-map and CLI tests. Rerun on their own at load average 8–17, the failing files pass: 59 tests in `pack-check`, `elements-bindings`, `sdk-elements`, `acceptance-script` and `sdk-stream`, and 47 in the proof conformance, capture and preview files and the motion and preview-library browser files. The one exception is `stream_patch_matches_diff_trees_in_effect`, at 7.1 s against its 5 s limit. Task 3 recorded it failing the same way on a clean tree under load. The view and resource browser cases pass in both adapters, along with their mutants and missing-fixture tests.
    - **Findings for later tasks.**
      - Task 7: when `dataTable` declares `viewState`, the starter's browser fixtures must supply `view: { tree, write, stored, shows, changed }`, or the four view cases fail. `view.set` takes the whole value (`{ widths }`), and `view.value` is `undefined` until a value is stored, so the table needs default widths.
      - Task 9: `biome check --write` sorts imports in about 30 files that `bun run lint` (`biome lint`) does not check, including generated fixtures, and the sorted fixtures fail `gen:check`. Run `biome lint`, `biome format` and `gen:check` only. Whether to enforce import order is a sweep item.

- [x] Task 6: Let a primitive upload through the app and raise an event that carries the handle (LF-49)
  - Acceptance Criteria:
    - Functional:
      - A `file` resource declares `accept` (at most 32 media types or extensions) and `maxBytes`. They are data for the primitive and the uploader; the app enforces type and size where the bytes arrive.
      - An event may declare `carries: { handle: "file" }`. Its value must be a handle value of a kept `file` resource, or the emit is rejected (`emit-rejected`, `invalid-value`, `src/surface/core.ts:79-90`).
      - `<Surface uploads>` and the DOM renderer's matching option are the app's uploader. The implementation calls `upload(bytes, { resource })`; the core passes the bytes through untouched, checks that the result is a handle value of that resource, and returns it. A malformed result, a resource that is not a kept file resource, a throwing uploader (no text carried) and a missing `uploads` all reject and raise `{ type: "upload-rejected", nodeId }` (design U.3).
      - The handle reaches an action argument through the event's `bind`, where the capability's `args` declare a `file` handle. A handle may also appear in an action's literal arguments (a collection handle, for an action over a collection).
      - `handleIntent` takes an optional `verifyHandle(handle, viewer, context)`. In `runAction` (`src/host/intent.ts:414-460`) it runs after H2 (`checkOffered`), H2b (the claim) and H7–H7a, immediately before `authorize` (`:441`), once for every handle value in the intent's arguments, in order; spec §7.7 names the step H4a. Anything but `true` refuses the intent with reason `handle`; nothing is dispatched. With no `verifyHandle`, an intent whose arguments hold a handle is refused the same way (fail closed). This is the request's "an intent that carries a handle the app did not issue is refused".
      - `setState` cannot carry a handle (Task 2 keeps the form out of `state`).
      - `hostSuite()` (plan 044, LF-64) gains a forged-handle case.
      - Spec §5 (carries), §7.7 (the intent steps) and §8 state the rules.
    - Performance: `verifyHandle` is called only for intents whose capability `args` declare a handle form; other intents pay nothing.
    - Code Quality: the core never names `File` or `Blob` (rule 5). `verifyHandle` is one hook, not a store of issued tokens.
    - Security: law 4 — bytes go to the app, as the viewer, and never through widget code or the tree. A token is trusted only after the app's own check. Law 2 — a carried value that is not a declared file handle is never emitted.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`, `references/storage.md`.
    - Library Documentation to Check Before Implementation:
      - none for the core; the browser `Blob` type is used only in `/react` and `/dom` typings.
    - Documentation Reviewed:
      - `src/formats/catalog.ts:107-160`, `:349-366` (the `carries` forms and checks); `src/formats/events.ts:6-52`, `src/validate/intent.ts:34-98` (how a carry is fitted to a target schema); `src/validate/offered.ts:25-75`; `src/host/types.ts:155-167` (refusal reasons), `src/host/intent.ts:414-460` (`runAction`), `:463-486` (`handleIntent`), `:27-42` (`IntentContext`).
      - Plan 044's design for the `authorize` context (LF-24): `verifyHandle` receives the same context object.
    - Options Considered:
      - Leave the check to `authorize` — rejected: an app that forgets it dispatches a forged token; a dedicated hook can fail closed when absent.
      - A library-kept set of issued tokens — rejected: it is a store, and a multi-replica host could not share it (spec §14).
      - Carry the bytes in the event — rejected: an intent is bounded JSON, and bytes would pass the host pipeline.
    - Chosen Approach:
      - The handle path of Tasks 2–4 in reverse, with one fail-closed hook at the intent boundary.
    - API Notes and Examples:
      ```ts
      events: { onUpload: { carries: { handle: "file" } } }
      const handle = await upload(file, { resource: "documents.upload" }); emit("onUpload", handle);
      handleIntent({ /* … */, verifyHandle: (handle, viewer) => issuedTo(handle, viewer) });
      ```
    - Files to Create/Edit:
      - `src/formats/catalog.ts`, `src/formats/events.ts`, `src/validate/intent.ts`: the carry form and its fit.
      - `src/surface/core.ts`, `src/react/*`, `src/dom/*`: `upload`, the option, the event.
      - `src/host/intent.ts`, `src/host/types.ts`: `verifyHandle`, reason `handle`.
      - `src/conformance/renderer/upload.ts`; `src/conformance/host.ts` (case `forged_handle_is_refused`, skipped when the tree offers no action with a handle argument).
      - `src/sdk/gen.ts`; `schemas/`; `conformance/corpus/`; `docs/spec.md` §5, §7.7, §8; `docs/host.md`; `docs/renderer.md`; `docs/security.md` (the adopter checklist row for handle checks); register entries.
  - Test Cases to Write:
    - `upload_result_must_be_a_declared_file_handle`: fails if a malformed uploader result is returned to the implementation.
    - `handle_carry_rejects_a_non_handle_value`.
    - `intent_with_an_unissued_handle_is_refused_before_authorize`: `authorize` and `dispatch` spies record no call.
    - `intent_with_a_handle_and_no_verifyHandle_is_refused`.
    - `intent_without_handles_never_calls_verifyHandle`.
    - `host_suite_forged_handle_case_fails_a_mutant_host`.
  - Notes (executed 2026-12-08):
    - **What changed.**
      - **Format.** `{ handle: "file" }` is a new member of an event's `carries`, in the `Definition` type and in `schemas/catalog.json`. Any other `handle` value is `invalid-document`. `carriesSchema` returns `{ type: "handle", resource: "file" }`. `eventFits` lets the carry fill only a `file` handle form, so `bind` into an action argument works and `setState`, `setLocal` and `bindAll` refuse it. `describeCarries` and the digest (`onUpload(handle<file>)`) name it. `classifyCatalogChange` needed nothing, because the existing `compareSchemas` path covers it.
      - **Validator.** The catalog-level offered checks cannot know the manifest's resources. `compile` therefore rebuilds the offered event map per manifest with `carriesCheck(carries, resourceKinds)`, and only when some event carries a handle (`offeredFor`). Otherwise it returns the same map. `ActionFacts` (`@internal`) gains `handles`: whether the action's capability `args` declare a handle form, computed once per install (U.5).
      - **Surface.** `SurfaceCoreOptions.uploads` (`Uploader`, `UploadRequest` in the new `src/surface/upload.ts`), `NodeContext.upload(bytes, { resource })` and the `upload-rejected` event (U.3). A `{ handle: "file" }` emit is checked by the validator's per-manifest check (`carried`), which also brings `emit` back under the complexity limit. `/react` (`<Surface uploads>`, `ImplementationProps.upload`) and `/dom` (`MountOptions.uploads`, `DomNode.upload`) type the bytes as `Blob`, and `/surface` never names it (rule 5). `Emit<D>` types a handle carry as `Handle<"file">`.
      - **Host.** `IntentArgs.verifyHandle` runs in `runAction` as H4a. That is after H7a and the `admit` load, and immediately before `authorize`, and only for actions whose facts say `handles`. It is called once per handle value in the arguments, depth first in argument order, with a frozen copy and the `authorize` context. Anything but `true`, a throw, or a missing hook raises `intent-refused` with the new reason `handle` and records `refused` (`"Not allowed"`).
    - **Deviation.** The host case is named `host_refuses_a_forged_handle`, not `forged_handle_is_refused`, so it matches every other `HostCaseName`. It passes with nothing to check when no capability action has a handle argument. When there is one, it fails unless the surface offers a non-confirm action that `bind`s an event into that argument. It completes that action with a token the app never issued.
    - **Conformance.** `src/conformance/renderer/upload.ts` adds two browser cases, shared by both adapters:
      - `upload_emits_the_uploaders_handle`: one intent carries the uploader's handle, and no event carries its token.
      - `rejected_upload_raises_upload_rejected`: a failing uploader, a missing one, another resource's handle and a bare string each raise `upload-rejected` with no error text and no intent.
      - They use the new optional `BrowserFixtures.upload: { tree, act }` and pass with nothing to check when no event carries a handle. Both pages gain `configure({ uploads })` (`{ token }`, `{ answer }` or `{ fail }`, through the shared `conformanceUploader`) and `uploads()`.
      - The renderer fixtures gain a `filePicker` kind, the `tasks.attachments` file resource and a `tasks.attach` action.
      - Two mutant subjects, `lose-upload` and `hide-upload-rejected`, fail their cases in both adapters. React also has a missing-fixture test, and the React reference test leaves the upload cases to their own test.
      - `conformance-host.test.ts` gives the reference host a `filePicker` bound into `tasks.attach` and a `verifyHandle` that accepts only issued tokens. It also adds the `trusts-handles` mutant and a test that the case fails when no bound handle offer exists.
    - **Tests.** `src/__tests__/upload.test.ts` has 6 cases: the plan's five names, plus `handle_carry_is_a_file_handle_in_the_catalog_and_the_digest`. `upload_result_must_be_a_declared_file_handle` covers the bytes passing through untouched and seven refusals. Two catalog corpus cases cover `handle-carry-valid` and `handle-carry-collection`. Task 3's `host_events_hold_no_handle_token` now passes `verifyHandle`, as Task 3 noted.
    - **Spec and docs.** Spec §5 (the carry, **Handle carries**), §7.7 (**Steps, handles**: H4a, and the `handle` reason), §8 (**An event can carry a file handle**) and §11 (**Upload**, the emit check, `upload-rejected`). `docs/host.md` has a `verifyHandle` bullet and the reason. `docs/renderer.md` has "Upload a file through the app" and the event row. `docs/conformance.md` has the `upload` fixture row and the host case. `docs/formats.md` covers the carry. `docs/security.md` has a 0.5.0 audit bullet, and `docs/security-checklist.md` a "Handles in intents and uploads" row. `docs/migration-0.5.md` "Other changes to check" covers exhaustive walks over `carries` and the `handle` reason. The CHANGELOG has an LF-49 Added line, with its register mirror synced.
    - **Register.** `Uploader` and `UploadRequest` are added. `catalog.json`, `Definition`, `SurfaceEvent`, `SurfaceCoreOptions`, `NodeContext`, `createRenderer`, `ImplementationProps`, `MountOptions`, `DomNode`, `HostEvent`, `IntentArgs`, `HostCaseName`, both `BrowserFixtures`, `conformancePage` and `domConformancePage` are extended. No new migration heading: for 0.4 apps nothing changes until they declare a handle argument.
    - **Performance.** An action without a handle argument pays one boolean read from facts. A catalog without a handle carry compiles nothing new, and `offeredFor` returns the same map.
    - **Check.** `build`, `gen:check`, `typecheck`, `lint` and `format:check` pass. The full `bun run test` ran at load average 35–40: 2,884 pass and 1 fails. The failure is `each_child_is_replaced_on_its_own` (QuickJS pool) at 5.19 s against its 5 s limit, and it passes on its own at load average 40.
    - **Findings for later tasks.**
      - Task 7: the starter's `upload` kind declares `carries: { handle: "file" }`. Its browser fixtures must then supply `upload: { tree, act }`, where `act` makes the primitive upload and emit, or the two upload cases fail. Any starter or demo host that offers an action with a handle argument must pass `verifyHandle`.
      - Task 8: the select-all bulk action holds a collection handle, so its host passes `verifyHandle`. The case can assert it was called with that handle. The demo host needs `verifyHandle` for its handle-backed table's actions.

- [x] Task 7: Give the starter a handle-backed interactive table, a `meter` and an upload primitive (LF-37, LF-44, LF-49; backlog "Add a `meter` kind and an interactive table to the starter")
  - Acceptance Criteria:
    - Functional:
      - `dataTable` (Task 1 decision): props `label`, `rows` (a collection handle), `rowKey` (the row property used as the selection key; a row whose key is absent or not a string or integer cannot be selected), `columns` (at most 64 of `{ key, label, sortable? }`), `sort` and `selection`; events for sort change and selection change. Selection uses plan 047's selection carry, `carries: { selection: { items, maxItems } }`, and its receiving schema `selectionSchema(items, maxItems)` (include-these or all-except-these); this plan defines no second selection form. Grid focus, sorting and row selection come from React Aria `Table`.
      - It reads pages through `resource("rows")`, draws only the rows near the viewport, and raises no intent while scrolling. A sort change is an intent; the next revision carries a new handle.
      - It declares `viewState` for column widths. A resized column survives a reload through `onViewState` and `viewState` (the LF-44 acceptance).
      - A cell value is drawn as text from the validated row by column key. A key that the row schema does not declare draws an empty cell.
      - `meter`: a value in a known range with a label, distinct from `progress`.
      - `upload`: a file trigger that calls `upload` and emits a `file` handle carry; it shows the `accept` and `maxBytes` it is given as props to the user before the upload (design T.4).
      - The static `table`, `tableRow` and `tableCell` are unchanged. The column pin from plan [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md) (LF-45) applies to `dataTable` as well.
      - The starter catalog minor is bumped, its design systems gain recipes for the three kinds, and `docs/migration-0.5.md` tells a custom starter design system which recipes to add.
      - The starter passes every conformance suite with the new kinds, including the Task 4–6 cases. Its browser fixtures supply `resources: { tree, read, page, rows }` for `dataTable` (Task 4), and `dataTable` reads in an effect so `server_render_fetches_nothing` holds. They also supply `view: { tree, write, stored, shows, changed }` for `dataTable`'s `viewState` (Task 5; amended 2026-12-07), and `upload: { tree, act }` for `upload`'s `{ handle: "file" }` carry (Task 6; amended 2026-12-08).
      - The backlog entry is closed.
    - Performance: `bench/starter-content.bench.ts` gains rows for the three kinds; the existing rows do not regress.
    - Code Quality: three implementations in `packages/starter/src/`, no new runtime dependency (React Aria Components is already the starter's). Nothing here is imported by `src/`.
    - Security: law 3 — widths are applied by the implementation's own CSS from validated numbers. Law 2 — cells read only validated rows.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`; `find-docs` for React Aria.
    - Library Documentation to Check Before Implementation:
      - React Aria Components (`react-aria-components` `^1.22.1` in the workspace; `/websites/react-aria_adobe`, react-aria.adobe.com/Table, checked 2026-11-22): `<Table sortDescriptor onSortChange selectionMode selectionBehavior>`, `<Column allowsSorting isRowHeader>`, `<TableBody items>`. Confirmed there.
      - Not confirmed in that lookup, so the executor's first step: the load-more and virtualization API for `Table` (`TableLoadMoreItem`, `Virtualizer` with `TableLayout`), column resizing (`ResizableTableContainer`, `ColumnResizer`, `onResize`), `selectedKeys="all"`, and `FileTrigger` or `DropZone` for upload.
    - Documentation Reviewed:
      - `packages/starter/src/content.tsx` (the static table is native markup, chosen because it needs no grid focus); `packages/starter/src/implementations.tsx` (`ScrollView` windowing); `packages/starter/src/catalog.json:1668` (`progress`), `:2018-2160` (`table`, `tableRow`, `tableCell`); re-find the `content.tsx` and `implementations.tsx` spans with `graft skeleton` before starting; `plans/backlog.md` "Add a `meter` kind and an interactive table to the starter"; plan 039's design T.6.
    - Options Considered:
      - Add `rows` and `columns` to the existing `table` — rejected in the proposal: its children rule cannot depend on a prop, and a host that draws static tables would have to handle both shapes. Task 1 decides.
      - Window rows by hand, as `ScrollView` does — kept as the fallback if React Aria's virtualizer does not fit a cursor chain with no total.
    - Chosen Approach:
      - A separate kind on React Aria `Table`, which the backlog entry already names.
    - API Notes and Examples:
      ```tsx
      <DataTable label="Audit" rows={data.audit.value.rows} columns={columns}
        sort={state.sort} onSort={state.set("sort")}
        onSelection={setLocal("picked")} />
      ```
    - Files to Create/Edit:
      - `packages/starter/src/catalog.ts`, `catalog.json`, `ui.gen.ts`, `ui.definitions.gen.ts`, `catalog.digest.md` (generated; the digest budget in `package.json` `gen:check` may need raising).
      - `packages/starter/src/content.tsx`, `controls.tsx`, `styles.ts`, `design-system.ts`.
      - `packages/starter/src/__tests__/data-table-browser.test.ts`, `data-table-client.tsx`, `controls-browser.test.ts`, `suites.test.ts`.
      - `docs/migration-0.5.md`, `docs/adopters-0.5.md`; `scripts/release/api/register-0.5.0-starter.json`; `plans/backlog.md`.
  - Test Cases to Write:
    - `data_table_scrolls_a_long_source_without_an_intent` (browser).
    - `data_table_sort_change_raises_one_intent`.
    - `data_table_resized_column_survives_a_reload` (browser): mount, resize, remount with the saved map.
    - `data_table_has_grid_focus_and_row_selection` (accessibility snapshot).
    - `meter_exposes_its_range_to_assistive_technology`.
    - `upload_emits_a_file_handle`.
    - `starter_passes_every_suite_with_the_new_kinds`.
  - Notes (executed 2026-12-08):
    - **What changed.**
      - **Catalogs.** `dataTable`, `meter` and `upload` are added to both `catalog.json` (`starter.ui@1`) and `catalog.v2.json` (`starter.ui@2`), after `tableCell`, with the generated `ui*.gen.ts`, `ui*.definitions.gen.ts` and digests (22.9 KB of the 24,000 budget). `catalogId` carries no minor, so "the catalog minor is bumped" is a minor catalog change under the same ids, as 0.4's content kinds were: `adding_the_0_5_kinds_is_a_minor_catalog_change`.
      - **`dataTable`** (`packages/starter/src/data-table.tsx`) follows design T.1, plus `pinned` (below). It reads through `resource("rows")` in an effect, 100 rows a read, appending in place to one array per handle. It draws the visible rows and 20 each side, from an even index (`windowOf`), inside a wrapper whose block padding reserves the rest, so no spacer is a sibling of the rows (Z.3). Row height is measured from the first drawn row. A new handle restarts from the first page, and a late answer for a replaced handle is dropped. A failed read shows "Rows could not be loaded." in the `status` slot and keeps drawing. Column widths are `viewState: { widths }` (integers 40–2000), written on React Aria's `onResizeEnd`. A column React Aria reports without a pixel width is measured from its header.
      - **Selection** uses the selection carry. React Aria sees only the drawn rows' keys, so "select all" maps to `{ mode: "exclude", keys: [] }`. A drawn row the user clears joins the exclusions, and rows not drawn or not read keep theirs (`nextSelection`). Clearing every box is "none". A result over 256 keys is refused, not truncated. Rows without a usable `rowKey`, or repeating one, draw but cannot be selected.
      - **`meter`** is React Aria `Meter` (`role="meter"`) with a track and a fill. A value outside the region its `optimum` lies in (below `low`, between, above `high`) marks the fill `data-invalid`, which the design system draws as `diagnostic.warning`. That is look only: the fill is `aria-hidden`.
      - **`upload`** is a `fieldset` holding React Aria `FileTrigger` and a button. It shows `uploadHint(accept, maxBytes)`, refuses a file over `maxBytes` before uploading, calls `upload(file, { resource })` and emits `onUpload` with the handle. It also takes `disabled`.
      - **Design system.** It gains recipes for the 17 new slots, a `focus` overlay on `dataTable` (column, resizer and row) and on `upload`, row `alternate`, `hover` and `selected`, and fill `invalid`. `primitiveCss` gains their structure: a viewport at most 24rem, a sticky header, the pinned first cell with `background-color: inherit`, and nowrap cells.
    - **Deviations from design T.**
      - T.5: hand windowing on a non-virtualized React Aria `Table` (the stated fallback). The docs (`/websites/react-aria_adobe`, 2026-12-08) confirm `ResizableTableContainer` `onResize`/`onResizeEnd`, `ColumnResizer`, `TableLayout`, `TableLoadMoreItem`, `FileTrigger` (`acceptedFileTypes`, `onSelect`) and `Meter`. The `Virtualizer` positions rows absolutely, so neither `:nth-child(even)` parity nor a sticky pinned cell would hold. Grid focus, sorting, selection and resizing still come from React Aria.
      - T.1: selection keys are at most 128 characters, not 256. A 256 × 256 selection is 65,536 characters by itself, the whole local capacity, so no manifest could also hold any other local key.
      - LF-45 on `dataTable`: its cells are not nodes, so the pin is a `pinned` boolean prop (the first column), not per-cell style props. The pinned cell inherits its row's paint, so unlike the static table it follows `alternate`.
      - The `check` slot has no `mixed` recipe. React Aria marks an indeterminate box `data-indeterminate`, which no library state selects; it draws a dash instead.
      - Contrast: rows are parted by stripes, not rules. A rule in a grid is a control boundary, held to 3:1, and `border.subtle` is 1.5.
    - **Conformance fixtures.** `browser-fixtures.ts` gains `resources` (the read scrolls the viewport to its end), `view` (a pointer drag on the first resizer), `upload` (`setInputFiles`), `selection` (select all, clear `t2`, `Archive` → `app.archive` with the rows handle and `{ mode: "exclude", keys: ["t2"] }`) and state fixtures for `dataTable`, `meter` and `upload`. State and intent fixtures mount with no fetcher, so `withRows` configures `pages` and mounts a placeholder surface, then the fixture tree. That reads afresh and keeps the tree's revision, which `checkOffered` compares. The test host gains the resources `app.rows` and `app.files`, the actions `app.archive` and `app.attach`, state `sort`, local `picked` and example nodes of the three kinds.
    - **Tests.**
      - `data-table-browser.test.ts` (with `data-table-client.tsx`) holds the four `data_table_*` cases. The scroll case reaches row 1,000+ of 100,000 with no intent, fewer than 120 drawn rows and an even first index. The reload case remounts with the saved map and draws the saved width. The accessibility case checks the snapshot, then arrow focus and Space selection.
      - `controls-browser.test.ts` gains `meter_exposes_its_range_to_assistive_technology` and `upload_emits_a_file_handle`.
      - `suites.test.ts` gains `starter_passes_every_suite_with_the_new_kinds` and `design_system_without_the_0_5_kinds_fails_at_their_recipes`.
      - `data-table.test.ts` covers the pure helpers: keys, cell text (an undeclared key draws an empty cell), even windows and the selection algebra.
      - `generic.test.ts` lists the three kinds and checks the change is minor.
      - The starter passes `rendererBrowserSuite` with every Task 4–6 case and `bulk_action_sends_the_selection`.
    - **Performance.** `bench/starter-content.bench.ts` gains `starter.dataTable64ColumnsRenderMs` (a production server render at the 64-column bound: 10.6 ms) and `starter.meterUploadRenderMs` (0.33 ms), both recorded and not gated, at load average about 20. The existing rows measured 0.42–0.73 ms (rich-text parse) and 1.2–2.2 ms (chart) in the same runs, and their code is unchanged. A worktree A/B against `HEAD` failed: the worktree resolved `@arnilo/liveframe` to this checkout, giving two copies of the binding symbol.
    - **Docs.** Spec §13 (the starter's list and its reasons), the starter README (the three kinds), `docs/migration-0.5.md` "Other changes to check" (the recipe keys a custom design system adds), a Backlog row in `docs/adopters-0.5.md`, a CHANGELOG Added line and its register mirror. The backlog entry is closed. `register-0.5.0-starter.json` gains 13 entries: `DataTable`, `Meter` and `Upload` added under `./definitions`, `./ui`, `./v2/definitions` and `./v2/ui`, and `primitiveCss` widened. No migration heading: nothing is `changed`.
    - **Check.** `build`, `gen:check`, `typecheck`, `lint` and `format:check` pass. The full `bun run test` ran at load average 20–24 for 39 minutes: 2,903 of 2,904 pass. The one failure was `source_comments_cite_no_plan_or_decision_ids`, which caught a plan citation in a `data-table.tsx` comment. The comment was fixed, and that test, `lint` and `format:check` pass again. The first run of `check` failed `gen:check`, because `biome format --write` over `packages/starter` had rewrapped the generated files (Task 5's finding). The files were regenerated and the three long descriptions shortened, so the generated lines fit Biome's width.
    - **Findings for later tasks.**
      - Task 8: `interact` mounts a fixture with no fetcher, so the shared select-all case must configure `pages` first (`PageSettings` through `interact`'s `settings`), or a starter-style fixture must remount as `withRows` does. The starter's `selection` fixture already selects all and clears one row. Its `app.archive` takes a collection handle, so any host that runs it passes `verifyHandle`.
      - Task 8: the starter's table reads 100 rows a page. Its scroll test read 13 pages to reach row 1,128.
      - Task 9: screen readers hear each row's position within the drawn slice (React Aria's `aria-rowindex`), not within the collection. It is recorded in the adopter row's limit, for the impact analysis.

- [x] Task 8: Prove select-all over a handle-backed table, bench the scroll path and write the guide (LF-37, LF-43)
  - Acceptance Criteria:
    - Functional:
      - Renderer conformance, in both adapters, covers a select-all over a handle-backed table and a bulk action that sends the selection: the user selects all, deselects two rows on a later page, and raises an action whose arguments hold the collection handle and an all-except-these selection of two ids. The intent is one small value, not a list of rows, and `checkOffered` accepts it. `interact` mounts with no fetcher, so the case passes `pages` settings before mounting (amended 2026-12-08, Task 7 finding).
      - A test host over a source of one million rows scrolls from the first page to a far page with no host intent per page (the LF-37 acceptance).
      - `bench/resource-scroll.bench.ts`, with a browser client, records scroll latency (from scroll to drawn rows, with an immediate fetcher) and gates the CPU time of validating one page of 200 rows by 8 scalar columns. The budget is 0.5 ms CPU (Task 1's design, from a first measurement of 66 µs validate + 67 µs size at load average 35).
      - `docs/sdk.md` "Lists longer than the node limit" presents both routes and when to use each: windowing through state when the widget must compute over the rows, a handle when it need not. `docs/renderer.md` shows a primitive that reads pages. `docs/security.md` and the adopter checklist say what the app must check: the token belongs to the viewer on every page, the upload's type and size, and `verifyHandle`.
      - The demo host shows one handle-backed table, and passes `verifyHandle` to `handleIntent` for its actions with a handle argument (Task 6; amended 2026-12-08).
    - Performance: the bench is in `bun run bench`; no timing is asserted in `bun run check`.
    - Code Quality: the conformance case is a shared case in `src/conformance/renderer/`, registered for both adapters; the bench reuses `bench/metrics.ts` and `bench/stats.ts`.
    - Security: the case asserts that the bulk action's handle passes `verifyHandle` and that a selection is checked against the capability's `args` like any other value (law 4).
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/conformance.md`.
    - Library Documentation to Check Before Implementation:
      - none new; Playwright is used as the existing browser benches use it (`bench/dom.bench.ts`, `bench/dom-client.tsx`).
    - Documentation Reviewed:
      - The request's LF-43 acceptance; plan 047's `selectionSchema(items, maxItems)` and its `selection` browser fixture with `bulk_action_sends_the_selection` (`src/conformance/renderer/intents.ts`); `bench/selection.bench.ts`, `bench/streaming.bench.ts` (browser bench structure); `examples/demo-host/`.
    - Options Considered:
      - Send the selected ids as an array carry — rejected: bounded at 256 and wrong for "all".
      - Gate scroll latency in milliseconds end to end — rejected as a gate: it measures the host and the browser more than the library. It is recorded; the page-validation CPU time is gated.
    - Chosen Approach:
      - One conformance case, one bench, and the guide, after the pieces exist.
    - API Notes and Examples:
      ```bash
      bun --conditions liveframe:source bench/resource-scroll.bench.ts
      ```
    - Files to Create/Edit:
      - `src/conformance/renderer/resources.ts`: the select-all case, which reuses plan 047's `selection` fixture shape rather than adding a second one.
      - `bench/resource-scroll.bench.ts`, `bench/resource-scroll-client.tsx`; `package.json` `bench` script.
      - `examples/demo-host/`: one surface and its fetcher (tentative file names — follow the demo's layout after plan 049).
      - `docs/sdk.md`, `docs/renderer.md`, `docs/security.md`, `docs/host.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`.
  - Test Cases to Write:
    - `select_all_over_a_handle_sends_one_small_selection`: fails if the intent lists rows or if the selection form is not plan 047's.
    - `million_row_source_scrolls_without_a_host_intent`.
    - Bench rows `resource page validate 200x8` (gated) and `resource scroll latency` (recorded).
    - `demo:test` covers the new surface.
  - Notes (executed 2026-12-08):
    - **What changed.**
      - **Conformance.** `select_all_over_a_handle_sends_one_small_selection` is a shared case in `src/conformance/renderer/resources.ts`, so both adapters run it. It reuses plan 047's `selection` fixture and adds no fixture field. It applies when a manifest action's capability `args` hold a collection handle and a selection (`selectionItems`), and the catalog declares a handle prop. It needs the `resources` fixture, because it passes `pages: { answer: resources.page }` to `interact` before mounting (the 2026-12-08 amendment). It then checks the fixture's intents:
        - each bulk action carries the handle a drawn handle-prop node of the tree holds;
        - its selection is `exclude` with at least one key;
        - its JSON holds no row of `resources.page`.
        `interact` then checks that what was sent equals those intents and passes `checkOffered`.
      - `ResourceHarness` gains `interact`. `viewCases` takes the harness without it.
      - The conformance pages share one `conformanceFetcher` (`src/conformance/renderer/page.ts`), as they share `conformanceUploader`. `PageSettings.pages` (internal, not exported) gains `{ answers }`: no cursor answers entry 0, and cursor `"n"` answers entry n. Answering by read order failed: reads from the surface a remount replaces still count.
      - **Library fixtures.** The `selection` tree holds a `pagedList` over `rowsHandle`. `tasks.archive` takes `{ rows: handle(of tasks.rows), selection }`, and the button raises `allButTwo` (`exclude ["t52", "t53"]`), which replaces `allButT2`. The `partial-selection` mutant keeps the handle and drops the keys. It fails the new case in both adapters (`renderer_suite_catches_a_select_all_without_its_exclusions`, `dom_suite_catches_a_select_all_without_its_exclusions`), each in its own test, because one test with three mutants exceeded 120 s at load 15.
      - **Starter.** The `selection` fixture reads three numbered pages, selects all, steps the viewport to the second page, clears `Row 150` and `Row 151`, and archives. It sends `{ rows, selection: { mode: "exclude", keys: ["t150", "t151"] } }`.
      - **Starter fix (a Task 7 bug).** After select-all, scrolling made `dataTable` throw "Maximum update depth exceeded" (`implementation-failed`). It measured row height from the first drawn row, and rows differ by a fraction of a pixel (37 against 39.7 px here). The slice therefore flipped between two starts forever. The height is now the mean of the drawn rows, kept until it moves by more than a pixel (`rowHeight`). `data_table_select_all_holds_across_a_scroll` covers it: select all, scroll 150 rows, the later rows are selected, and clearing two keeps the next selected.
      - **LF-37 acceptance.** `million_row_source_scrolls_without_a_host_intent` (`packages/starter/src/__tests__/data-table-browser.test.ts`) scrolls a one-million-row source from the first page to a row past 10,000, the hundredth page. It asserts no intent, 100 to 109 reads and fewer than 120 drawn rows.
      - **Host side.** `select_all_bulk_action_over_a_handle_is_verified_and_checked` (`src/__tests__/upload.test.ts`) runs `handleIntent` on a template that sends `data.audit.rows` and `fromLocal: { selection }`. `verifyHandle` receives the issued handle as the viewer before `authorize` and `dispatch`, and `dispatch` gets `{ rows, selection }`. A selection with mode `all`, row objects as keys, or a repeated key is refused (`Not accepted`) before any host callback. That is the plan's Security line: a renderer suite has no host, so the `verifyHandle` half is proved here.
      - **Bench.** `bench/resource-scroll.bench.ts` with `bench/resource-scroll-client.tsx` is a stage in `scripts/bench.ts` (`bun run bench` runs that list; `package.json` needed no change). It gates `checkPage` on 200 rows × 8 scalar columns at 0.5 ms CPU (`cpu` class, median of 11 rounds of 200). It records scroll latency in production Chromium: from a scroll to the end of the loaded rows to the frame that draws a row of the page it read, with an immediate fetcher, over 40 reads after an unrecorded warm-up. The warm-up exists because the table reserves no space until it has measured a row, so the first scroll only moves the slice. The client fails after 10 s rather than hang.
      - **Demo host.**
        - Catalog and resources: a `pagedTable` kind (handle `rows`, `columns`) with copies of `text`'s recipes, the `tasks.log` collection, the `tasks.log` source (one token per viewer, kept in a map) and the `tasks.export` action, which takes the handle.
        - Widget and server: a `log` template widget. `POST /resources` (`readPage`) reads a million-entry log as the viewer and refuses an unissued token (403) or a bad limit or cursor (400). `verifyHandle` is passed to `surfaces.intent`.
        - Client and primitive: `view.tsx`'s `fetchPage` serves as `<Surface resources>`, and `PagedTable` reads in an effect, with `More` for the next page.
        - Fixtures and tests: the conformance manifest keeps `tasks.export`, the examples hold a `pagedTable`, and `fixtures.resources` exists. The widgets' `ui.gen.ts` files are regenerated. `tests/resources.test.ts` has `demo_log_reads_pages_of_a_handle_without_an_intent` and `demo_log_export_passes_verify_handle`.
        - The host suite skips `host_refuses_a_forged_handle`, with the reason in the file: the demo's handle argument is a literal the tree offers, so `checkOffered` refuses another value first, and no event binds one.
    - **Performance.** At load average 32: `resource page validate 200x8` was 0.218 to 0.300 ms CPU (median), under the 0.5 ms gate. Scroll latency was a median of 142.6 ms and a p95 of 200.2 ms over 40 page reads. Recorded, not gated: most of it is React Aria redrawing about 60 rows and two frames at a loaded host.
    - **Docs.**
      - Guides: `docs/sdk.md` "Lists longer than the node limit" now opens with a table of the two routes and when to use each, followed by "Window through state" (the old text) and "Read through a handle" (a `DataTable` with a select-all bulk action, the measured numbers and the test). `docs/renderer.md` points at the starter's `dataTable` as a complete page reader. `docs/host.md` adds two bullets: a bulk action names the collection, and the endpoint checks every page. `docs/conformance.md` describes the case under `resources` and `selection`.
      - Security: `docs/security.md` has a "Pages of a handle and bulk actions over them (LF-37)" audit bullet, and the `docs/security-checklist.md` handle row says what to check on every page.
      - Spec: the §7.1 long-lists rule now reads "paged, windowed or read through a handle", and the §13 bullet replaces "a later case" with the case.
      - Release docs: `docs/adopters-0.5.md` gains the LF-37, LF-44 and LF-49 rows, and the "scheduled" row drops them. The CHANGELOG LF-37 line now ends with this task, replacing "upload and the intent check follow". The demo README describes the `log` widget.
      - No declaration changed, so there is no register entry.
    - **Check.** `build`, `gen:check`, `typecheck`, `lint` and `format:check` pass. `bun run demo:test` passes: 132 tests, including the two new ones and the resource cases in the demo's browser suite. The full `bun run test` ran at load average 24 to 32 for 45 minutes: 2,909 of 2,910 pass. The one failure is `stream_patch_matches_diff_trees_in_effect` (`sdk-stream.test.ts`), at 6.8 s and again at 10.1 s alone, against its 5 s limit. It touches no code this task changed, and Tasks 3 and 5 recorded it failing the same way under load, on a clean tree too.
    - **Findings for Task 9.**
      - `host_refuses_a_forged_handle` fails an app whose only handle arguments are literals the tree offers: there is nothing to forge past `checkOffered`. The demo skips it with a reason. Should the case pass with nothing to check in that state, as the plan 051 Task 6 text first said?
      - Scroll latency of about 140 ms at load 32 is worth a quiet-host measurement before the impact analysis states it.
      - Conformance `PageSettings.pages.answers` is internal. If adopters' fixtures need later pages, it could become part of `configure`'s documented settings.

- [x] Task 9a: Execute the impact findings F1 to F3 and fix the select-all test's race (owner's approval 2026-12-08)
  - Acceptance Criteria:
    - Functional:
      - F1: `generate` imports `_Intent` and `_LocalIntent` only when the module uses them, so a catalog with no value-carrying event and no manifest generates no unused import.
      - F2: `host_refuses_a_forged_handle` also forges an offered literal handle: when no offer binds an event into a handle argument, it replaces the token of a handle an offered action holds in that argument. It fails only when neither offer exists. The demo runs the case over its `log` surface.
      - F3: the README's subpath rows, `docs/model.md` and the `liveframe-execution` skill references describe handles, page reads, view state, upload and `verifyHandle`.
      - F9 (found by the verification run): `data_table_select_all_holds_across_a_scroll` waits for the committed selection instead of reading `aria-selected` as soon as the click resolves.
    - Performance: none. The generator runs once per `liveframe gen`, and the host case is a test.
    - Code Quality: the import check is one pass over the generated text; the host case keeps one helper (`forgedHandles`) that lists bound offers first.
    - Security: law 4. The host case now proves an app whose handle arguments are only literals refuses a forged token.
  - Approach:
    - Chosen Approach: the dispositions in [`evidence/051-impact-analysis.md`](evidence/051-impact-analysis.md).
    - Files to Create/Edit: `src/sdk/gen.ts`, `src/__tests__/sdk-gen.test.ts`; `src/conformance/host.ts`, `src/__tests__/conformance-host.test.ts`, `examples/demo-host/tests/host-suite.test.ts`, `docs/conformance.md`; `README.md`, `docs/model.md`, `.agents/skills/liveframe-execution/references/{architecture,formats,renderer}.md`; `packages/starter/src/__tests__/data-table-browser.test.ts`.
  - Test Cases to Write:
    - `gen_imports_only_the_intent_types_it_uses`: fails on the old generator.
    - `host_suite_forged_handle_case_forges_a_literal_handle`: the reference host with only a literal handle offer passes, and one that skips `checkOffered` fails; fails on the old case. `host_suite_forged_handle_case_needs_a_bound_handle_offer` is renamed `..._needs_a_handle_offer`.
    - `demo_log_refuses_a_forged_handle` (demo).
  - Notes (executed 2026-12-08):
    - **F1.** `generate` keeps an aliased type import from the prelude only when the rest of the module names the alias. Every checked-in generated file uses both intent types, so `gen:check` shows no drift. The new test fails on the old generator and passes on the new one. Task 2's handle fixture keeps its `onOpen` string event, which does no harm.
      - The second full check failed `gen_prints_formatted_tagged_unions`: with two names dropped, the import fits in 120 columns and Biome prints it on one line. `generate` now joins the import onto one line when it fits, as the formatter does. `union.test.ts` passes 10 of 10 and `sdk-gen.test.ts` 12 of 12.
    - **F2.** `forgedHandles` lists bound offers, then literal ones: an action, not confirm-required, with no `bind`, `bindAll` or `fromLocal`, whose tree arguments hold a handle value in a handle argument with `of`. The literal's token is replaced with the forged one. Such a post is refused by `checkOffered`, or by `verifyHandle` in a host that skips that check. The precondition message names both shapes, and `docs/conformance.md` describes them.
      - The demo's `home` surface offers no handle action, so its suite still skips the case. The case now runs over the `log` surface (`demo_log_refuses_a_forged_handle`), with the suite's options shared through `options(placement)`.
      - The new reference-host test fails on the old case: 0 pass, 1 fail.
    - **F3.**
      - README rows: the root names `handle()` and `capabilities.resources`; `/react` names `<Surface resources viewState onViewState uploads>`; `/surface` names validated page reads, view state and uploads; `/host` names `verifyHandle`.
      - `docs/model.md` gains **D4. Rows beside the tree**, the H4a paragraph in Phase E and a **View state** paragraph.
      - The skill's renderer reference names `resource`, `view` and `upload` on the implementation and the three `src/surface/` files. The formats reference adds a handles paragraph, and the architecture reference widens the `/surface` row.
    - **F9.** The full run at load 18 to 38 failed `data_table_select_all_holds_across_a_scroll` on `expect(aria-selected).toBe("false")` for Row 150, while it passed 5 of 5 alone. Playwright's `click` resolves before React commits the selection. The test now waits up to 10 s for Row 151 to read `aria-selected="false"`, so a lost click still fails. The file passed 6 of 6, three times.
    - **Check.** `build`, `gen:check`, `typecheck`, `lint` and `format:check` pass. Tests: `sdk-gen` 12 of 12, and 131 of 131 across the docs, API-stability, portability, generator, host-conformance and handle files. `bun run demo:test` gives 133 pass and the demo's `tsc --noEmit` passes. `bun run guide:test` passes.

- [x] Task 9b: Bring `validateCapabilities` back to its plan-050 cost (F10, owner's approval 2026-12-08)
  - Acceptance Criteria:
    - Functional: no behaviour change. `handleForms` returns the same forms with the same pointers, in the same order.
    - Performance: `validateCapabilities` and `validateManifestShape` on the same document cost what they did at `0b3d3e0`, and the page-of-twelve row moves back toward parity with its base.
    - Code Quality: one internal walk; no cache and no change to what R4 re-checks per render.
    - Security: none. Every check still runs on every render.
  - Approach:
    - Why: `bindSources` (R4) validates the capabilities document and the manifest's shape on every render. Plan 051's handle checks walked every capability schema twice per entry, building a pointer at every node.
    - Options Considered: memoise `bindSources`' validation per deeply frozen object (the `installKey` precedent). Not chosen by the owner: it changes what R4 re-checks, and plan 050 F8's backlog entry owns load-path caching.
    - Chosen Approach: `handleForms` walks with a path stack and builds a pointer only for a form it finds (`findHandles`, `src/schema.ts`).
    - Files to Create/Edit: `src/schema.ts`.
  - Test Cases to Write:
    - none new. The pointers are held by the capabilities, catalog and manifest corpus cases (`handle-of-missing`, `handle-in-row`, `handle-in-action-result` and the rest) and `handle.test.ts`.
  - Notes (executed 2026-12-08):
    - **The finding.** The first host A/B (12 rounds, gated) failed `host_page_of_twelve_ms`: 1.097 [1.036, 1.161], control 0.985. A CPU profile of 4,000 pages put the difference in `bindSources`: `validateCapabilities` rose from 3.8 s to 5.6 s inclusive.
    - **Most of it was the input.** `bench/ab.ts` copies `bench/` into the base worktree but not `examples/`, so the base side validated the demo's `capabilities.json` from before Task 8. That file is 69 lines shorter, with no `tasks.log` resource and no `tasks.export` action. On the same document, `validateCapabilities` cost 58 to 61 µs at base and 63 to 65 µs at head, about 6%.
    - **After the change**, on the same document: `validateCapabilities` 45.6 / 46.3 and 46.0 / 46.3 µs (base / head, load about 7); `validateManifestShape` 5.92 / 5.53 µs over 300 rounds.
    - **The page of twelve**, with base's demo capabilities on both sides (an interleaved CPU loop of 2,000 pages a run, since `bench/ab.ts` reads each side's own `examples/`): head/base 1.025 [0.995, 1.064] over 24 pairs at load 12 to 24. That is consistent with parity and does not prove it within 2%. Plan 056's quiet run is where that can be shown.
    - **Check.** The handle, handle-source, capabilities-for, corpus, view-state, upload, host-conformance, catalog, manifest, validator-rules, corpus-replay and generator tests pass (112 of 112). The full `bun run check` result is in Task 9's notes.

- [x] Task 9: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional: `plans/evidence/051-impact-analysis.md` records each of the twelve impact areas, or `None — <reason>`. Findings go to the owner in one table with a recommended disposition; `execute` findings become tasks above this one, `backlog` findings go to `plans/backlog.md` and Further Actions.
    - Performance: the sweep lists the validator, host and arrival bench rows before and after, and the new page-validation row.
    - Code Quality: the sweep checks that every register entry has a migration or changelog line, that no existing corpus expectation changed, and that `/surface` still passes the host-API-free scan.
    - Security: the sweep states, per addition, the law it touches and the rejection test that holds it, and confirms that no event, error or log line can hold a handle token or a row.
  - Approach:
    - Skills to Use:
      - `create-plan` — "Final task: impact analysis".
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `references/liveframe.md` §5; Task 1's design and decision.
    - Options Considered:
      - none beyond the standard sweep.
    - Chosen Approach:
      - One sweep after Task 8, including the MCP tools, the demo host, the A2UI converter (no handle form exists in A2UI) and the QuickJS runner (a handle crosses the boundary as plain JSON).
    - API Notes and Examples:
      ```bash
      bun run check && bun run bench && bun run demo:test && bun run guide:test
      ```
    - Files to Create/Edit:
      - `plans/evidence/051-impact-analysis.md`; `plans/backlog.md`; `roadmap.md` §3; this plan's Compromises Made and Further Actions.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-12-08):
    - **The sweep.** [`evidence/051-impact-analysis.md`](evidence/051-impact-analysis.md) has the twelve areas, the law per addition with its rejection test, the code-quality sweep, the bench rows before and after, and twelve findings.
    - **Dispositions.** The owner approved F1 to F8 as recommended and chose to execute F10.
      - Executed: F1 to F3 and F9 (a race in this plan's own test, found by the verification run) in Task 9a; F10 in Task 9b; F12 here (see below).
      - Backlogged: F4 (P3), F6 (P4, an update), F7 (P4) and F11 (P3, found while measuring F10).
      - Folded into existing entries: F5 and F8.
    - **Code quality.**
      - Every register entry plans 051 added has a CHANGELOG line and, where a type widened, a migration note.
      - No existing corpus expectation changed; the plan only added cases.
      - `/surface` passes `portability.test.ts`.
    - **Security.**
      - Each addition names the laws it touches and the rejection test that holds it (the evidence's "Laws per addition").
      - Tokens and rows: events carry no source data; errors name a pointer and a kind, never a value; the surface logs nothing. `host_events_hold_no_handle_token` and the page-check tests hold this.
    - **Verification.**
      - First full `bun run check`, load 18 to 38: 2,896 pass, 6 skip, 8 fail.
        - F9 was one of the eight; Task 9a fixed it.
        - The other seven passed alone and went to the timing backlog entry.
      - Second full `bun run check`, after Tasks 9a and 9b, load 15 to 28, 3,283 s: 2,901 pass, 6 skip, 5 fail.
        - `gen_prints_formatted_tagged_unions` was Task 9a's own. Its fix is in 9a's notes, and `union.test.ts` now passes 10 of 10.
        - Three passed alone: `render_scenarios_returns_tree_or_errors` (`cli-mcp` 95 of 95), `each_child_is_replaced_on_its_own` (`runner-quickjs` 31 of 31) and `every_styled_state_is_reachable` (the starter's browser suite, alone in Chromium at load 43).
        - `stream_patch_matches_diff_trees_in_effect` hits its 5 s limit alone at load 15 too; Task 3 saw it fail the same way on a clean tree. All four are in the timing backlog entry.
      - After the fix, the 33 files that call the generator passed 420 of 425 at load 27; the five failures passed alone.
      - `build`, `gen:check`, `typecheck`, `lint` and `format:check` pass.
      - `bun run demo:test` gives 133 pass, and the demo's `tsc --noEmit` passes.
      - `bun run guide:test` passes in 21.4 s.
      - Benches: the evidence's "Before and after" table, with the load of each run.
      - `bun run release:gate` passes for the core, the QuickJS runner and the starter.
      - **WebKit and Firefox.** The 16 browser test files together ran past their 2,400 s limit at load 23 to 37. WebKit: 290 pass, 6 fail. Firefox: one timeout broke the shared page, and every later case failed in about 1 ms. So this plan's five browser files were rerun one at a time, at load 20 to 47, in a clean worktree at Task 9b's commit, since another session had uncommitted changes in the tree.
        - `windowed-browser` and `controls-browser` pass in both engines.
        - This plan's six resource, view and upload conformance cases pass in both engines. The starter suite passes in Firefox without `every_styled_state_is_reachable`, 36 of 36, and in WebKit 36 of 37, that case being the miss. The other failures were cases that timed out (one at 5 s, the rest at 120 to 137 s), and in Firefox the cases after them; each passes alone. All are in the timing backlog entry.
        - **F12.** `data_table_select_all_holds_across_a_scroll` failed every time in WebKit. Clicking Row 150's box made Playwright scroll the viewport about 800 px; WebKit delivered that scroll during the press, and React Aria cancels a press its scroll container scrolls under. Chromium was unaffected. The test now brings each row into view and waits two frames before clicking. The file passes 6 of 6 in WebKit three times, in Chromium and in Firefox.
    - **Files.** `plans/evidence/051-impact-analysis.md`, `plans/backlog.md`, `roadmap.md` §3, this plan and `packages/starter/src/__tests__/data-table-browser.test.ts` (F12).

## Verification (whole plan)

- `bun run check`
- `bun run bench`
- `bun test --conditions liveframe:source ./src/__tests__/corpus.test.ts ./src/__tests__/offered.test.ts ./src/__tests__/host-intent.test.ts ./src/__tests__/host-render.test.ts ./src/__tests__/conformance-renderer.test.tsx`
- `LIVEFRAME_BROWSER=webkit bun run test` and `LIVEFRAME_BROWSER=firefox bun run test`
- `bun run demo:test` and `bun run guide:test`
- `bun run release:gate`

## Compromises Made

- **No quiet host.**
  - Every bench ran at load 7 to 54, so the rows are paired ratios, not budget proofs.
  - The page-of-twelve row is 1.025 [0.995, 1.064] after Task 9b: consistent with parity, but not shown within 2%.
  - Plan 056's quiet run is where it can be.
- **Scroll latency is recorded, not gated.**
  - The median was 142.6 to 164.8 ms at load 32, mostly React Aria redrawing about 60 rows.
  - Only checking the page is gated (≤ 0.5 ms CPU).
- **`dataTable` windows by hand.**
  - It draws a slice of rows, so `aria-rowindex` counts within the slice, not the collection (F4).
- **The demo's `home` surface skips the forged-handle case.**
  - It offers no handle action. The case runs over the `log` surface instead.
- **Load-sensitive tests remain.**
  - Ten tests across the two full runs failed on time limits under load (backlog: timing).
  - `stream_patch_matches_diff_trees_in_effect` fails alone at load 15.

## Further Actions

- [Re-run the full benchmark suite on a quiet host](backlog.md#re-run-the-full-benchmark-suite-on-a-quiet-host): P1, updated (F5). It confirms the scroll latency and the page-of-twelve row within 2%.
- [Let `dataTable` announce each row's position in the whole collection](backlog.md#let-datatable-announce-each-rows-position-in-the-whole-collection): P3 (F4). Screen-reader users hear the slice position.
- [Let `bench/ab.ts` compare the same inputs on both sides](backlog.md#let-benchabts-compare-the-same-inputs-on-both-sides): P3 (F11). Without it, a bench that reads `examples/` compares different documents.
- [Move the starter's `radio` off React Aria's deprecated `Radio`](backlog.md#move-the-starters-radio-off-react-arias-deprecated-radio): P3, updated (F8). It now also covers `Checkbox`.
- [Stop browser and timing tests timing out under load in `bun run check`](backlog.md#stop-browser-and-timing-tests-timing-out-under-load-in-bun-run-check): updated with both runs' failures.
- [Make generated modules Biome-clean or exclude them from formatting](backlog.md#make-generated-modules-biome-clean-or-exclude-them-from-formatting): P4, updated (F6). It decides whether import order is enforced.
- [Document later pages in the conformance page's `configure`](backlog.md#document-later-pages-in-the-conformance-pages-configure): P4 (F7).
