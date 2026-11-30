# Phase 7 Part AH: Carriers, Navigation and Catalog Structure

Depends on: plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md) Task 1 (the 0.5.0 scope decision, `register-0.5.0*.json`, the `docs/migration-0.5.md` and `docs/adopters-0.5.md` scaffolds) and its LF-20 work (`UrlRule.hosts`, which the navigation rule reuses); plan [044](044-Phase-7-Part-AE-Intent-Boundary.md) complete (the emit queue, the intent origin and the per-event declarations change the same files this plan edits); plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md) complete (LF-35's `validatePatched` must learn the parent rule of Task 8). Followed by plan [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md). Source: [`requests/synapta-0.4.0-requests.md`](requests/synapta-0.4.0-requests.md) LF-43 and LF-48, and the backlog entry "Let definitions declare their parent kinds" (raised to P2 by that document).

## Objectives

- Approve one design for the wider carriers, the navigation intent, URL-bound state and the parent rule before any of them is built.
- Let local state hold a bounded array of scalars, with writes that add, remove and toggle one member.
- Let an array carry fill a local array, and let an object carry with array members fill action arguments through `bindAll`.
- Give "these rows" and "every row except these" one small, bounded carrier, so a selection over a paged collection never lists the collection.
- Let a widget offer navigation as data that the app's router performs, under a URL rule the app declares.
- Let a manifest mark state keys as URL-bound, with a codec that validates on the way in.
- Let a definition name the kinds it may sit under, so a stray child is a typed error at its own pointer.

## Expected Outcome

- `plans/evidence/047-carriers-navigation-design.md` and an approved decision log fix the wire forms, limits, validation rules and spec text for every item below.
- A manifest declares `local.expanded` as an array of at most N strings. A disclosure button toggles one id in it with no request, and a `when` expression reads membership.
- A multi-select's array carry writes a local array directly. A form primitive's object carry with a `tags` array fills an action through `bindAll`.
- A table primitive raises one selection value for "all except rows 3 and 7". A bulk action sends it, and the host re-checks it against the capability schema.
- `navigate("/tasks/42")` on a row's event reaches the app's `onNavigate`, never `onIntent`. A target off the app's rule is `invalid-prop` when the tree is validated.
- A manifest's `urlState` keys round-trip through `encodeUrlState` and `decodeUrlState`. A decoded value that fails the state schema is a typed error, not state.
- A `tableCell` outside a `tableRow` fails validation with `invalid-children` at the cell, in `render()`, element JSON, templates, the arrival walk and `validatePatched`.

This plan implements the interaction-format part of the proposed 0.5.0 work in roadmap Phase 7. Every item adds optional fields to the existing `/1` formats, so a 0.4.x validator rejects documents that use them fail-closed, as 0.4.0's additions did (`docs/compatibility.md`, "0.4.0"). The shapes written into Tasks 2–8 are the proposal Task 1 puts to the owner. No version is bumped and nothing is published; plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md) releases. Two things do not ship here: the renderer conformance case for a select-all over a handle-backed table, which needs LF-37's handles and belongs to plan [051](051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md); and any router, history or page code, which stays the app's (spec §14 "layout shells"). Spec sections touched: §5 (events, children), §7.1 (manifest), §7.2 (SDK), §7.6 (templates), §7.7 (host pipeline), §8 (interaction), §9 (wire format), §10 (validation), §11 (renderer), §13 (conformance).

## Rules for every task

1. **The four laws bound every design.** Local state and its writes never reach the host as authority (law 4). A selection, an array or a URL-decoded value is data the host re-checks against the capability or state schema before `authorize` (law 4). Every new form is data the renderer evaluates under the bounded expression rules of spec §8; nothing runs widget code in the browser (law 1). Every new form has a declared bound that the validator enforces before a renderer reads it (law 2).
2. **Format chores.** Each format addition changes its TS type and its JSON Schema under `schemas/` together, adds valid and invalid cases under `conformance/corpus/`, adds each rejection to the validator with a test, and updates `generate`, `generateDefinitions`, `generateElementsSchema`, `generateTemplateSchema` and `generateDigest` where the form is authorable there (`src/sdk/gen.ts:268`, `:318`, `:539`, `:1010`, `:1457`). `bun run gen:check` stays green in the same task.
3. **Register.** Each declaration or schema change has an entry in `scripts/release/api/register-0.5.0.json` (and `register-0.5.0-starter.json` for the starter). Every entry here is expected to be `added` or `widened`. A task that turns out to need `removed` or `changed` also writes its heading in `docs/migration-0.5.md`, its CHANGELOG line and its adopter checklist in the same task.
4. **Three tree-rule implementations agree.** A rule the arrival walk enforces is also enforced by the SDK build pass and by element JSON, and `src/__tests__/tree-rule-parity.test.ts` proves it for each new rule.
5. **No wall-clock assertion in `bun run check`.** Budgets are bench rows.

## Handoffs from sibling plans

The sixteen plans of this family were drafted in parallel from one request document. These are the points the other plans' surveys raised that bear on this one. Settle each before the task it names starts. Where a sibling plan has changed since, its file wins and this list is amended.

- **One decision on the starter catalog**, made in plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md) Task 1: parent kinds on the starter (Task 8) is one of three items that narrow `starter.ui@1`, with `image.src` (plan 043) and the icon set (plan [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md)). Task 1 here takes that answer; it does not decide it again. **Decided 2026-11-24** ([decision](../decision-logs/2026-11-24-2209-release-0-5-0-scope.md)): 0.5.0 adds `starter.ui@2` with all three narrowings and leaves `starter.ui@1` exported and unchanged. Task 8 adds parent kinds to `@2` only.
- **One home for per-deployment URL narrowing.** Plan 043 (LF-20) offers `compileValidator({ urlHosts })`; Task 6 proposes `capabilities.navigation`. Use plan 043's answer and its host grammar. **Decided 2026-11-24** ([decision](../decision-logs/2026-11-24-2209-release-0-5-0-scope.md)): narrowing lives only on `compileValidator({ urlHosts })`; `capabilities.navigation` reuses the `UrlRule.hosts` grammar and carries no per-deployment list.
- **Add the `navigate` cases to the suites that exist by then.** Plan [044](044-Phase-7-Part-AE-Intent-Boundary.md)'s `hostSuite()` takes "a posted `navigate` is refused", and plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md)'s client transport takes "a `navigate` is never sent". The missing-`onNavigate` drop reuses plan 044's event kind for a missing `confirm`.
- **Fix the manifest field names in Task 1.** Plan [053](053-Phase-7-Part-AN-Layouts-As-Widgets-And-Customization-Records.md) (LF-56) reports the `navigate` opt-in as a privilege delta and `urlState` keys as a contract delta, by name. Its slot kind may also use the parent rule.
- **The selection helper is used as given by plan [051](051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md)**: its `dataTable` and the select-all conformance case define no second selection form.
- **Reserved names grow in 0.6.0.** Plan [052](052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md) adds the node fields `keys`, `drag` and `drop` to the list the backlog item on `when`, `bind` and `focus` holds.
- **Plan [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md) edits the same format files next** (`src/formats/vocabulary.ts`, `src/formats/catalog.ts`, `src/sdk/gen.ts`, `schemas/catalog.json`).
- **Stored documents** (plan 043, finding S2): every addition here is an optional field on the manifest or catalog format. Only the starter decision above can invalidate a stored tree.

## Tasks

- [x] Task 1: Design the carriers, navigation, URL-bound state and parent rule, and record the decision
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/047-carriers-navigation-design.md` states, per item, the ruled-out compositions from what ships today, the wire form, the SDK, template and element JSON forms, the validation rules with error kind and pointer, the limits, the performance budget, and the law each rule protects with its rejection test. It follows the layout of `plans/evidence/037-interaction-design.md`.
      - The design answers these open questions with a reason each:
        1. Local arrays: the item types, `maxItems` ceiling, whether members are unique, and a total size bound for `local` (today 32 scalar properties, strings to 256, `src/formats/manifest.ts:123-127`).
        2. Membership writes: the field that names the operation on `setLocal` and on a `LocalWrite`, and what `add` does at `maxItems`.
        3. Which tree-expression operators read a local array (`$contains`, `$len`, `$at` are in `TREE_OPERATORS`, `src/validate/bindings.ts:14-21`), and whether `$contains` already tests array membership.
        4. `bindAll`: whether an object carry's properties may be bounded scalar arrays (today scalars only, `src/formats/catalog.ts:116-121`).
        5. The selection carry: its value shape, its bound, the schema an action argument or state key must have to receive it, and whether `local` may hold one.
        6. Navigation: whether `navigate` is renderer-delivered (proposed) or a host intent; where the app declares the rule; whether a manifest must opt in; what happens with no `onNavigate`.
        7. URL-bound state: which state types may be URL-bound, the codec's string form, and how several placements on one page avoid key collisions.
        8. Parent rule: the field name, its meaning for a root node and for a `when`-gated node, how `classifyCatalogChange` classifies adding one, and whether the starter adopts it in `starter.ui@1` or a new catalog major (see the finding in Task 8).
      - The decision log is written with `create-decision-log` only after the owner approves the design. It lists each item as `approved`, `approved with changes` or `declined`. A declined item names who owns the problem instead, and its task below is closed as declined.
      - If the decision changes a shape, the affected task's criteria, files and tests are amended before that task starts.
    - Performance: the design sets a budget per item: `bench/validator.bench.ts` and `bench/selection.bench.ts` within 2% for documents that use none of the additions.
    - Code Quality: one design note and one decision log. No code, except confirming that `register-0.5.0.json` exists from plan 043.
    - Security: the design has a law table per item, as the 037 design has. It states that the navigation rule defaults to relative references only, and that no addition lets a widget choose a URL host the app did not list.
  - Approach:
    - Skills to Use:
      - `create-decision-log` — the closed carry list, the intent union and the catalog format grow; that needs the owner's explicit approval.
      - `liveframe-execution` — routes to `references/formats.md` and `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - none; the design uses no third-party API. The URL-state codec must not use `URL` or `URLSearchParams` (host-API-free core; `src/url.ts:10-14` avoids them for the same reason).
    - Documentation Reviewed:
      - Request LF-43, LF-48; `plans/backlog.md` "Let definitions declare their parent kinds" and "Let a scalar carry be nullable or bounded" (adjacent, not in scope).
      - `plans/evidence/037-interaction-design.md` §1 (local writes), §2 (`fromLocal`), §3 (array carries; F3.2 says array carries are invalid for `bindAll` and implicit `setLocal`); `docs/adopters-0.4.md:11`.
      - `decision-logs/2026-11-19-0154-interaction-additions-for-0-4-0.md`; `decision-logs/2026-11-07-1756-action-results-and-local-bindings.md`.
      - Spec §5, §8 (Rule 1, "One host intent per event"), §9, §14.
    - Options Considered:
      - Design each item in its own task — rejected: the selection carry, local arrays and `fromLocal` share one fit rule (`src/validate/intent.ts:29-72`), and three separate designs would each extend it differently.
      - Skip the decision and build from the request's proposal — rejected: the request says its proposals are starting points, and the carry list and intent union are closed lists the spec fixes.
    - Chosen Approach:
      - One design note and one decision before Task 2, as plan 037 Task 1 did.
    - API Notes and Examples:
      ```ts
      // Proposal put to the owner (every name is provisional).
      local: { type: "object", properties: { expanded: { type: "array", items: { type: "string", maxLength: 64 }, maxItems: 256 } }, … }
      local.toggle("expanded")                      // value: the event's carried scalar
      carries: { selection: { items: { type: "string", maxLength: 64 }, maxItems: 256 } }
      // value: { mode: "include" | "exclude", keys: string[] }
      navigate("/tasks/42")                         // { type: "navigate", to: "/tasks/42" }
      urlState: ["tab", "filter"]                   // manifest: state keys bound to the URL
      { kind: "tableCell", parents: ["tableRow"], … } // definition
      ```
    - Files to Create/Edit:
      - `plans/evidence/047-carriers-navigation-design.md`: new.
      - `decision-logs/<date>-carriers-navigation-and-parent-kinds-for-0-5-0.md`: new, after approval.
      - This plan: amended tasks, if the decision changes a shape.
  - Test Cases to Write:
    - n/a — design task. Every rejection the design names becomes a test in Tasks 2–8.
  - Notes (executed 2026-11-30):
    - The [design note](evidence/047-carriers-navigation-design.md) answers all eight questions. Its rules `A.*`, `M.*`, `C.*`, `S.*`, `N.*`, `U.*` and `P.*` are the contract for Tasks 2–8. The owner approved every item in the [decision log](../decision-logs/2026-11-30-1058-carriers-navigation-and-parent-kinds-for-0-5-0.md) and chose all three recommended options: a schema-language `uniqueItems` keyword, `initialState` for a bound key absent from the URL, and a selection held whole in `local`.
    - `register-0.5.0.json` exists from plan 043. No code changed.
    - Tasks 2, 3, 5, 6, 7 and 8 are amended below as the design's §9 lists; each amendment is marked "(Task 1 decision)". Task 4 is unchanged.
    - Field names fixed for plan 053 (LF-56): the manifest's `navigate` and `urlState`, and the catalog's `parents`.

- [x] Task 2: Let local state hold bounded arrays of scalars (LF-43)
  - Acceptance Criteria:
    - Functional:
      - A manifest's `local` property may be `{ type: "array", items: <scalar schema>, maxItems, uniqueItems: true }`: non-nullable scalar items, string items at most 256 characters, `maxItems` 1–256 (Task 1 decision, A.1). `initialLocal` supplies the starting array and is checked against it.
      - The schema language gains optional `uniqueItems: true` on an array of scalars, checked by `compileSchema` in one linear pass, so capabilities, state, carries and the host's re-check enforce it (Task 1 decision). A `uniqueItems` on an array of non-scalars is `invalid-document`.
      - The local capacity, Σ (`maxItems` or 1) × (string `maxLength`, else 16), is at most 65,536 (Task 1 decision, A.2).
      - `validateManifest` rejects, with a test each: an array of arrays or objects, a nullable item, a string item with no `maxLength` or one over the local string bound, `maxItems` absent or over the ceiling, a missing `uniqueItems: true`, a `url` rule on an item, a non-required array property, and a `local` whose capacity exceeds the total bound (`limit-exceeded` at `/local`).
      - `when` and `bind` expressions read a local array with the operators Task 1 lists. An expression that reads a local array where a scalar is required is `invalid-prop` at the expression, as a type error is today.
      - `fromLocal` fills an array action argument or array state key from a local array under the array fit rule (`arrayFits`, `src/validate/intent.ts:44-49`). The host re-checks the completed value against the capability or state schema.
      - A surface resets a local array to `initialLocal` on a new `surfaceId` or validator, as it does a scalar.
      - `validateLocal` (the element JSON caller's `local`, `src/formats/manifest.ts:434-451`) accepts the same form.
    - Performance: `bench/validator.bench.ts` and the local-binding rows of `bench/selection.bench.ts` stay within 2% for manifests with no local array. A node that reads a 256-member array is rebuilt only when that array's identity changes (`build`, `src/surface/core.ts:688-715`, compares by identity).
    - Code Quality: `checkLocal` gains one branch for the array form; the scalar branch is unchanged. The fit rule stays one function used by `bind`, `setState`, `setLocal` and `fromLocal`.
    - Security: law 2 — every array has an item bound and a count bound checked at install, and the renderer never grows one past `maxItems`. Law 4 — a local array is browser state; a value read from it through `fromLocal` is re-validated by `checkOffered` and the capability schema. Law 3 — a local array cannot bind to a style prop or `variant` (the existing rule for `local`, restated in a test).
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md` for the manifest format chores.
      - `typescript-advanced-types` — `LocalWriteFor<L>` and the generated `local` types must infer `readonly T[]` for an array key (`src/sdk/intents.ts:14-20`).
    - Library Documentation to Check Before Implementation:
      - none; read `src/formats/manifest.ts:120-177`, `src/validate/bindings.ts:36-133`, `src/surface/bindings.ts`.
    - Documentation Reviewed:
      - Spec §7.1 (manifest `local`), §8 (local bindings, expression limits: 16 levels, 64 nodes, 256 steps); Task 1's design.
      - `src/formats/manifest.ts:123-127` (32 properties, 256 characters, four scalar types) and `:133-162` (`checkLocal`); `src/validate/intent.ts:64-72` (`localFits` is scalar-only); `src/surface/core.ts:744-752` (`revertedLocal`).
    - Options Considered:
      - Encode a set as a comma-joined local string — rejected: 256 characters, no per-item type, and it breaks on a member that contains the separator (the same reason the 037 design rejected it for carries).
      - Allow any JSON in `local` — rejected: every local key is a typed expression root; an unbounded shape cannot be checked statically or bounded for law 2.
    - Chosen Approach:
      - One bounded array-of-scalars form, required like every local key, with a total size bound.
    - API Notes and Examples:
      ```json
      { "local": { "type": "object", "required": ["expanded"], "additionalProperties": false,
          "properties": { "expanded": { "type": "array", "maxItems": 256, "items": { "type": "string", "maxLength": 64 } } } },
        "initialLocal": { "expanded": [] } }
      ```
    - Files to Create/Edit:
      - `src/formats/manifest.ts`: `checkLocal`, the limits, `validateLocal`.
      - `src/schema.ts` (`ArraySchema`), `src/formats/language.ts` (the array form), `src/validate/schema.ts` (the array check): `uniqueItems` (Task 1 decision).
      - `schemas/manifest.json`: the `local` form, if the schema narrows it (tentative — today `local` is a language schema checked in code).
      - `src/validate/bindings.ts`, `src/surface/bindings.ts`: array-typed `local` paths.
      - `src/validate/intent.ts`: `localFits` and `checkLocalKeyFit` for array targets.
      - `src/validate/offered.ts`: `fromLocal` completion for arrays (`extractActionFromLocal`).
      - `src/sdk/intents.ts`, `src/sdk/gen.ts` (`manifestIntentPrelude` `:223`, `treePathOperand` `:483`, `digestExpressions` `:1384`), `src/template/document.ts`.
      - `conformance/corpus/`: manifest cases, valid and invalid.
      - `docs/spec.md` §7.1, §8; `docs/formats.md`; `docs/sdk.md`; `docs/adopters-0.5.md`; `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `local_array_of_scalars_is_accepted_with_bounds`: fails if `checkLocal` still rejects every array.
    - `local_array_rejects_nested_unbounded_and_oversized_forms`: one row per rejection above; fails if any bound is dropped.
    - `local_total_size_is_bounded`: fails if 32 arrays at the item ceiling pass.
    - `unique_items_rejects_a_duplicate_scalar`: fails if `compileSchema` ignores `uniqueItems` in a capability argument, a state key or a local array.
    - `when_reads_local_array_membership`: fails if the expression checker or evaluator treats the array as a scalar.
    - `from_local_fills_an_array_argument_and_host_rechecks`: fails if `checkOffered` accepts an array over the capability's `maxItems`.
    - `local_array_never_binds_style_or_variant`: fails if the law 3 rule is lost for arrays.
    - `generated_local_types_infer_array_keys` (type-level): fails to compile if `local.set("expanded", "x")` is allowed.
  - Notes (executed 2026-11-30):
    - Schema language: `ArraySchema` and `arr()` take `uniqueItems?: true`; `checkSchemaKeywords` refuses it on non-scalar items (`invalid-document` at `/uniqueItems`); `checkValue` and `compileSchema` check it in one `Set` pass (`firstDuplicate`, `src/schema.ts`), reporting the first repeated item at its own pointer and only once the items are otherwise valid. `languageForms` admits `uniqueItems: literal(true)`, so `schema-language.json`, `catalog.json`, `capabilities.json`, `manifest.json` and `template.json` widen (regenerated). `formSchema` emits it, the digest writes `T[≤n unique]`, and `compareArraySchema` calls adding it major and removing it minor.
    - `checkLocal` (`src/formats/manifest.ts`) splits into `checkLocalScalar` (the unchanged scalar rule, reused for items) and `checkLocalArray`, then sums the A.2 capacity (`localWeight`; an `enum` string weighs its longest value, not its `maxLength`). Two choices beyond the design's text: a nullable local array is refused (`/nullable`), since Task 3's membership writes need an array to act on; and a missing `uniqueItems` is reported at the property pointer, not `/uniqueItems`, so the 0.4 corpus case `manifest/local-not-scalar.json` keeps its error unchanged under the stored-document rule.
    - Expressions needed no change: the binding scope is built from the local schema, so `local.<array>` is already array-typed for `$contains`, `$len` and `$at`, and a scalar position already refuses it. `localFits` (`src/validate/intent.ts`) gains the array branch (items fit under the scalar rule), which `fromLocal` on actions and `setState` and the template checker all use. `checkOffered` already re-checks completed args against the capability schema, `uniqueItems` included. The surface core, `initialLocal` reset and the generated `_Local` types needed no change (they already handle JSON arrays and `ReadonlyArray<T>`).
    - Tests: `src/__tests__/local-arrays.test.tsx` (every listed case, plus `unique_items_holds_in_capabilities_state_and_local` and `local_array_resets_on_a_new_surface`), `unique_items_rejects_a_duplicate_scalar` and two Ajv-agreement schemas in `schema.test.ts`, two `uniqueItems` rows in `catalog.test.ts`. Corpus: `manifest/local-array-valid`, `-duplicate-initial`, `-nullable-items`, `-max-items-over` and `local-capacity-exceeded`.
    - Spec §5 (the `uniqueItems` keyword), §7.1 (local arrays and capacity), §8 (array reads in expressions, array `fromLocal` fit, and the array-carry line no longer says `local` holds scalars only); `docs/formats.md`, `docs/sdk.md`, the LF-43 row of `docs/adopters-0.5.md`, `CHANGELOG.md`, and `register-0.5.0.json` (`arr`, `LanguageSchema` widened; the five schema entries extended). `Manifest`'s declaration did not change, so it has no entry.
    - Performance: `bun bench/ab.ts HEAD bench/validator.bench.ts --runs 7` on a loaded host (load average 10–13): no gated row failed; two passed and seven were inconclusive, with medians within 0.93–1.03 of base (the highest, `core-queue.full.compiledCpuMs`, 1.026 [1.001, 1.043]). The only hot-path change for documents without `uniqueItems` is one flag test per array value. An earlier 5-run attempt at load average 15 reported `fail` with control intervals of ±15%, so it was not usable. Plan 047 Task 9 repeats the comparison on a quiet host. `bench/selection.bench.ts` gets its toggle row in Task 3.
    - `bun run check` passes except browser cases that time out only under full-suite load (a different case each run: `reference_fixture_passes_arrival_and_interaction_browser_cases`, `renderer_that_draws_a_hidden_node_fails_its_rule`, `proof_host_passes_the_overlay_and_text_cases`); each passes when run alone.
    - For Task 3: an event still cannot fill a local array (`checkSetLocal` compares the carry with `"array"`), and an explicit `local.set(key, [...])` is the only write today. For Task 4: `docs/sdk.md` no longer says `local` holds scalars only, but still says an array carry cannot fill `local`.

- [x] Task 3: Add, remove and toggle one member of a local array (LF-43)
  - Acceptance Criteria:
    - Functional:
      - `setLocal` and a `LocalWrite` inside a host intent's `local` take `op?: "set" | "add" | "remove" | "toggle"`; absent is `set`, as today (Task 1 decision, M). With no `value`, the member is the event's carried scalar. An op other than `set` on a selection key is `invalid-prop` at `/op`.
      - Validation rejects, with a test each: an operation other than set on a scalar key (`invalid-prop` at the operation), a member whose type does not fit the array's items (`invalid-prop` at `/value`), an event with no fitting carry and no `value`, and an unknown operation.
      - The renderer applies the write in the surface core: add is a no-op when the member is present, remove when it is absent, toggle flips. An add at `maxItems` is rejected with `emit-rejected`, reason `invalid-local`; nothing changes and nothing is sent (Task 1 decision, M.3).
      - A membership write with `until: "revision"` reverts to the array held before the write when the next revision is accepted, as a scalar write does (`src/surface/core.ts:539-560`).
      - A membership write never reaches `onIntent`, and `checkOffered` refuses a posted one, as for `setLocal` today (`src/validate/offered.ts:51`).
      - The SDK has `local.add`, `local.remove` and `local.toggle`; templates and element JSON take the same field; the digest's writing section names them.
    - Performance: a membership write on a 256-member array is one array copy and one rebuild of the nodes that read that key. `bench/selection.bench.ts` gains a row for a toggle; scalar rows stay within 2%.
    - Code Quality: one resolved-write type in the core (`ResolvedWrite`, `src/surface/core.ts:517`) carries the next whole value, so `commitLocalWrites` does not change. The operation is resolved in `resolveLocalWrites`.
    - Security: law 4 — the write is renderer-only and stripped by `complete()` before `onIntent`. Law 2 — the result is checked against the local schema before `core.local` changes; a failed write changes nothing and raises no intent.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md` for the surface core's write path.
    - Library Documentation to Check Before Implementation:
      - none; read `src/surface/core.ts:517-578`, `src/validate/intent.ts:128-135`, `:219-228`, `:336-365`.
    - Documentation Reviewed:
      - 037 design §1 (F1.1–F1.4: closed field sets, emit order, revert, host check); spec §8, §9; `src/formats/tree.ts:9-43`.
    - Options Considered:
      - Compute the next array with a `bind`-style expression in the write's `value` — rejected: it needs array-building operators in the tree expression language, a much larger surface than three fixed operations.
      - Three new intent types (`addLocal`, `removeLocal`, `toggleLocal`) — rejected: every site that tests `type === "setLocal"` (63 symbols, `graft grep "setLocal"`) would need three more branches.
    - Chosen Approach:
      - One optional operation field on the two existing write forms.
    - API Notes and Examples:
      ```tsx
      <Disclosure onToggle={local.toggle("expanded", row.id)} />
      <Checkbox onChange={state.set("done", true, { local: [local.add("busy", row.id, { until: "revision" })] })} />
      ```
    - Files to Create/Edit:
      - `src/formats/tree.ts`: `localFields`, `localWriteFields`, `LocalWrite`, `LocalIntent`.
      - `schemas/ui-tree.json`, `schemas/tree-patch.json`.
      - `src/validate/intent.ts`: `checkSetLocal`, `checkLocalWriteFields`, `checkLocalWriteEntry`.
      - `src/surface/core.ts`: `resolveLocalWrites`, `writeLocal`.
      - `src/sdk/intents.ts` (`setLocal` `:172-197`, `normalizeLocalWrites` `:75-97`), `src/sdk/bindings.ts` (tentative — where `local.set` is exported).
      - `src/sdk/gen.ts`: `prelude` `:132`, `intentSchemas` `:334`, `templateIntent` `:786`, `digestWriting` `:1339`.
      - `src/template/document.ts:581-593`, `src/template/render.ts:383-450`.
      - `conformance/corpus/`: tree and template cases.
      - `docs/spec.md` §8, §9; `docs/sdk.md`; `docs/templates.md`; `docs/renderer.md`; `docs/adopters-0.5.md`; `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `toggle_adds_then_removes_a_member`: fails if toggle is not its own inverse.
    - `add_is_idempotent_and_remove_of_absent_is_a_no_op`: fails if a duplicate member appears or a listener fires with no change.
    - `add_at_max_items_changes_nothing_and_reports`: fails if the array grows past `maxItems`.
    - `membership_write_on_scalar_key_is_invalid_prop`: fails if the validator accepts it.
    - `membership_write_until_revision_reverts_the_array`: fails if the revert restores a single member instead of the prior array.
    - `membership_write_never_reaches_on_intent` and `posted_membership_write_is_refused`: fail if law 4's strip or `checkOffered`'s refusal is lost.
    - `sdk_template_and_element_json_agree_on_membership_writes`: fails if one authoring path emits a different wire form.
  - Notes (executed 2026-11-30):
    - Wire form: `LOCAL_OPS` and `LocalOp` in `src/formats/tree.ts`; `op` is an optional field of `localFields` and `localWriteFields`, so `ui-tree.json`, `tree-patch.json` and `template.json` widen (regenerated), and `LocalIntent`, `LocalWrite` and `TemplateLocalWrite` gain `op?`.
    - Validator (`src/validate/intent.ts`): one `checkLocalWriteValue` serves `checkSetLocal` and `checkLocalWriteEntry` (M.1). Each local key carries a compiled `member` check when it is an array; an unknown `op`, or one other than `set` on a non-array key, is `invalid-prop` at `/op`; a member that does not fit, or no `value` and no fitting carried scalar, is `invalid-prop` at `/value`. The template walk (`localValue`, `src/template/document.ts`) applies the same rule; `write` there is now state-only, and template `setLocal` keeps its `invalid-prop` for an unknown key.
    - Core (`src/surface/core.ts`): `resolveLocalWrites` resolves `add`, `remove` and `toggle` with `membership` into the next whole array, acting on what an earlier write in the same list left (`latest`), then checks it against the local schema; `ResolvedWrite` and `commitLocalWrites` are unchanged (M.2, M.3). An unchanged array is returned as itself, so `commitLocalWrites` notifies no one. `until: "revision"` already captured the whole prior value (M.4).
    - SDK: `local.add`, `local.remove`, `local.toggle` (`MemberWrite`, `src/sdk/intents.ts`) share `localWrite` with `local.set`; `LocalWriteFor<L>` admits a membership write with one member on an array key. Generated `_ManifestLocalWrite` adds the same branch; the element and template schemas take `op`; the digest names the operations only when `local` declares an array, so no committed digest changed.
    - The selection-key part of M.1 is not testable yet: a selection key arrives in Task 5, whose `local` form is not an array, so the `/op` rule already refuses it. Task 5 adds the test.
    - Tests: `src/__tests__/local-membership.test.tsx` (every listed case, plus `writes_in_one_list_compose` and a template `/op` rejection); one generated-type assertion in `local-arrays.test.tsx` gained `op?: "set"`. Corpus: `ui-tree/local-op-valid`, `-on-scalar`, `-unknown`, `-member-mismatch`, `-no-member`, `-compound-on-scalar`, over the new `common/local-array-manifest.json`.
    - Performance: `bench/selection.bench.ts` gains `localToggle.256.medianMs`, an in-process toggle on a 255-member array with one reader (about 0.017 ms locally). The scalar path adds one `op` test per write. Task 9 repeats the A/B comparison on a quiet host.
    - Spec §8 (the membership rule, the types, TSX), §9 (types, fail-closed list), §11 (core); `docs/formats.md`, `docs/sdk.md`, `docs/templates.md`, `docs/renderer.md`, the LF-43 row of `docs/adopters-0.5.md`, `CHANGELOG.md`, and ten `widened` entries in `register-0.5.0.json` (`template.json` extended).
    - For Task 4: an array carry still fills only `set` (`checkLocalWriteValue` uses `carriesFits` for the no-value case); widening it there to `eventFits` for a `set` on an array key is the change Task 4 needs.

- [x] Task 4: Let array carries fill local arrays and `bindAll` (LF-43)
  - Acceptance Criteria:
    - Functional:
      - An event with an array carry may be bound to an implicit `setLocal`, or to a `LocalWrite` with no `value`, when the local key is an array whose items take the carried scalar. Today this is `invalid-prop` at `/value` (037 design F3.2); it stays `invalid-prop` for a scalar key.
      - An object carry's properties may be bounded scalar arrays, within the same 32-property bound. `bindAll` spreads them into array action arguments under `objectFits` (`src/validate/intent.ts:75-97`). An array carry itself with `bindAll` stays `invalid-prop` at `/bindAll`: `bindAll` spreads named members, and an array has none.
      - `emit` checks an object carry's array members against their bounds and throws on a violation (`emit-rejected`, `invalid-value`), as it does for an array carry (`src/surface/core.ts:424`).
      - `checkOffered` and the capability schema re-check every array the host receives.
      - `classifyCatalogChange` reports a changed array member of an object carry as major and an added event as minor, as for other carries.
      - `docs/adopters-0.4.md`'s F3 limit ("Array carries cannot feed `bindAll` or a local write") is superseded by a line in `docs/adopters-0.5.md`; the 0.4 note is not edited.
    - Performance: scalar and scalar-object carries compile and check as today; `bench/validator.bench.ts` within 2%.
    - Code Quality: the catalog's carry schema branch for objects widens its member rule in one place (`src/formats/catalog.ts:106-125`), and the TS `Definition` type follows.
    - Security: law 2 — every array member has `maxItems` and bounded items, checked at catalog install and at emit. Law 4 — the host re-validates; the renderer's check is never the authority.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md` (catalog chores).
      - `typescript-advanced-types` — `Emit<D>` in `src/react/implement.ts` and `src/dom/implement.ts` must type an object carry's array member as `readonly T[]`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/formats/catalog.ts:84-162`, `src/formats/events.ts` (`carriesValue`, `carriesSchema`), `src/validate/intent.ts:99-119`.
    - Documentation Reviewed:
      - 037 design §3 (F3.1–F3.4); spec §5 (events), §8; `docs/adopters-0.4.md:11`.
    - Options Considered:
      - Let `bindAll` on an array carry fill the action's single array argument — rejected: that is what `bind` already does, and it would give `bindAll` two meanings.
      - Nested objects in an object carry — rejected: no request needs it, and it reopens the unbounded-shape question.
    - Chosen Approach:
      - Widen the two fit rules that the 0.4.0 design closed, and nothing else.
    - API Notes and Examples:
      ```json
      { "onSubmit": { "description": "…", "carries": { "object": { "type": "object", "required": ["title", "tags"], "additionalProperties": false,
          "properties": { "title": { "type": "string", "maxLength": 120 },
                          "tags": { "type": "array", "maxItems": 16, "items": { "type": "string", "maxLength": 32 } } } } } } }
      ```
    - Files to Create/Edit:
      - `src/formats/catalog.ts`: the object-carry member rule, `Definition`, `compareDefinition`.
      - `schemas/catalog.json`.
      - `src/formats/events.ts`; `src/validate/intent.ts` (`eventFits`, `objectFits`, `checkSetLocal`, `checkLocalWriteEntry`); `src/surface/core.ts` (`specsFor` `:184`).
      - `src/react/implement.ts`, `src/dom/implement.ts`: `Emit<D>`.
      - `src/sdk/gen.ts`: `bindMember` `:176`, `digestCarries` `:1204`; `src/template/document.ts` (`checkBind`).
      - `conformance/corpus/`: catalog and tree cases.
      - `docs/spec.md` §5, §8; `docs/formats.md`; `docs/adopters-0.5.md`; `CHANGELOG.md`; `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `array_carry_sets_a_local_array`: fails if implicit `setLocal` on an array key is still rejected.
    - `array_carry_to_scalar_local_is_invalid_prop`: fails if the fit rule is loosened too far.
    - `bind_all_spreads_an_array_member_into_an_array_argument`: fails if `objectFits` ignores array members.
    - `bind_all_on_an_array_carry_stays_invalid`: fails if `bindAll` gains a second meaning.
    - `emit_rejects_an_object_carry_whose_array_member_exceeds_max_items`: fails if emit checks only scalar members.
    - `host_rechecks_array_members_against_the_capability`: fails if `checkOffered` trusts the renderer.
    - `object_carry_member_change_is_a_major_catalog_change`: fails if `classifyCatalogChange` misses it.
  - Notes (executed 2026-11-30):
    - Validator (`src/validate/intent.ts`): `checkLocalWriteValue` fills a value-less write with `eventFits(carries, target.schema)` instead of `carriesFits` (each local `member` now keeps its `schema`), so an array carry fits `set` on a local array whose items take it, and still fails a scalar key or a membership write at `/value` (C.1). `objectFits` compares each property with `localFits`, which already holds the array rule, plus the nullable check (C.2). The template walk (`localValue`, `src/template/document.ts`) uses `eventFits` the same way; its `bindAll` path reuses `objectFits`.
    - Catalog (`src/formats/catalog.ts`, `schemas/catalog.json` regenerated): an object carry's property may be `type: "array"` with scalar `items` and `maxItems` 1–256; nested arrays, arrays of objects and `maxItems` over 256 stay `invalid-document`. `Definition`, `Emit<D>`, `compareDefinition`, `bindMember` and `digestCarries` needed no change: the object carry was already typed as an object schema, `Infer` gives `ReadonlyArray<T>`, every carry change is already major (C.4), and the digest already prints array members.
    - Core (`src/surface/core.ts`): `resolveLocalWrites` stores a `frozenJsonCopy` of a `set` value, so a primitive that later mutates the array it emitted cannot change local state. The local schema (bounds, `uniqueItems`) is checked on the value as before; a duplicate from a carry that allows one is `emit-rejected`, `invalid-local`. `emit` already checks an object carry's array members through its compiled schema (C.3).
    - Tests: `src/__tests__/array-carry-fills.test.tsx` (every listed case, plus `array_carry_written_to_local_is_checked_against_the_local_schema` and `templates_apply_the_local_array_fit_rule`); `object_carry_array_member_emit_type` in `react-types.test.tsx`, over an inline definition and the generated `Carries` (its fixture's `onSubmit` gains an optional `tags` array, regenerated); `object_carries_must_be_closed_and_bounded` now refuses nested, object-item and over-long arrays instead of every array. Corpus: `catalog/object-carry-array-member`, `-max-items-over`, `-nested`; `ui-tree/array-set-local-array-valid`, `array-local-membership-rejected`, `object-carry-set-local-array-rejected`, over new `common/array-object-catalog.json` and `common/array-local-manifest.json` (the released `array-*` commons are hash-pinned, so they are not edited).
    - Spec §5 (object carries may hold bounded scalar arrays; split into its own bullet to keep paragraphs short), §8 (`bindAll` array members; array carries into local arrays and how they are checked); `docs/formats.md`, `docs/sdk.md`, the LF-43 row of `docs/adopters-0.5.md` (lifts 0.4's F3 limit; `docs/adopters-0.4.md` unedited, C.5), `CHANGELOG.md`, and the `catalog.json` entry of `register-0.5.0.json` extended.
    - Performance: `bun bench/ab.ts HEAD bench/validator.bench.ts --runs 5` at load average 49: verdict inconclusive, no gated row failed. Scalar paths change only in which fit function is called. Task 9 repeats it on a quiet host.
    - `bun run check`: build, gen, typecheck, lint and format pass; the test run had 2531 pass and 5 load-only failures (`cli_prints_report` and four `controls-browser` chromium cases), each passing when run alone, as in Tasks 2 and 3.
    - For Task 5: a selection carry is an object, so `eventFits` and `objectFits` must not treat it as an object carry; `bindAll` on it must stay `invalid-prop` (the `"object" in carries` test in `checkBindAll` already refuses it as long as the selection branch uses a different key).

- [x] Task 5: A selection carry: include these, or all except these (LF-43)
  - Acceptance Criteria:
    - Functional:
      - A definition's event may declare a selection carry with a scalar item schema and `maxItems`. Its value is `{ mode: "include" | "exclude", keys: [...] }` with unique keys. "Select all" over any collection is `{ mode: "exclude", keys: [] }`.
      - Item schemas are a string (`maxLength` at most 256) or an integer; `maxItems` is 1–256 (Task 1 decision, S).
      - The root export adds `selectionSchema(items, maxItems)`, which builds the closed form `{ mode: enum ["include", "exclude"], keys: array with uniqueItems: true }`, so a capability argument, a state key, a local key and a carry agree by construction. A selection carry fits a target only when the target has that form (recognised by structure) and its `keys` items take the carry's items. `maxItems` and uniqueness are checked on the value, as for array carries (Task 1 decision, S.1).
      - A selection carry fills an action argument through `bind`, a state key through implicit `setState`, and a local key declared with the same form through implicit `setLocal`, written whole (approved by Task 1, S.3). The local selection counts `maxItems` × item weight toward the local capacity. `fromLocal` then sends a held selection with a bulk action.
      - Validation rejects, with a test each: a selection carry with no `maxItems` or one over the ceiling, a non-scalar item, `bindAll` on a selection carry, a target that is a plain array, a value with duplicate keys, a `mode` outside the two values, and `keys` over `maxItems`.
      - The library never expands a selection. `exclude` is meaningful only against a collection the app defines; the host guide says the action's `dispatch` resolves it, as the viewer.
      - `rendererSuite` and `rendererBrowserSuite` gain a case, in both adapters, in which a primitive raises a selection and a bulk action sends it complete. The select-all case over a handle-backed table is plan [051](051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md)'s (LF-37), and this task's notes say so in `docs/adopters-0.5.md`.
    - Performance: a selection value is at most `maxItems` keys regardless of the collection's size; a test asserts the bound, and `bench/validator.bench.ts` stays within 2% for catalogs with no selection carry.
    - Code Quality: the selection is one more branch of `Carries` and one compiled schema per event. It adds no selection logic to the renderer: the primitive owns how rows become keys.
    - Security: law 2 — bounded at catalog install, at emit and on arrival at the host. Law 4 — `exclude` could name rows the viewer may not act on; the docs and the adopter checklist state that the app resolves a selection against what the viewer may see, and the library gives it no authority. Probe 4 — a selection is a value shape, not a table component.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md`.
      - `typescript-advanced-types` — `Emit<D>` and the generated `bind` types for the selection value.
    - Library Documentation to Check Before Implementation:
      - none; read `src/formats/catalog.ts:98-155`, `src/validate/intent.ts:26-61`, `src/formats/language.ts` (discriminated unions and `uniqueItems`).
    - Documentation Reviewed:
      - Request LF-43 ("a selection carry of the form include-these or all-except-these"); 037 design §3; spec §5, §8; `docs/sdk.md:353-411` (the windowing recipe a selection must work with).
    - Options Considered:
      - Raise the array carry's `maxItems` ceiling above 256 — rejected: a selection of a million rows is still a million keys; the request's point is that the value must not grow with the collection.
      - Two events, `onSelect` with keys and `onSelectAll` with a boolean — rejected: the two can disagree in flight, and "all except two" needs both in one value.
      - A product-shaped `selection` prop pair on the starter table only — rejected: it solves one catalog; the carrier is the general form.
    - Chosen Approach:
      - One new carry form with a fixed value shape and a schema helper.
    - API Notes and Examples:
      ```ts
      // capabilities: the argument is built by the same helper the carry uses.
      args: obj({ rows: selectionSchema({ type: "string", maxLength: 64 }, 256) })
      // widget
      <Table onSelectionChange={local.set("picked")} … />
      <Button onPress={action("tasks.archive", {}, { fromLocal: { rows: "picked" } })} />
      ```
    - Files to Create/Edit:
      - `src/formats/catalog.ts`: the carry branch, `Definition`, `compareDefinition`; `schemas/catalog.json`.
      - `src/formats/events.ts`: `carriesSchema`, `carriesValue`; the exported helper (root export; name set by Task 1).
      - `src/validate/intent.ts`: `eventFits`, `describeCarries`, a `selectionFits`.
      - `src/formats/manifest.ts`: the local selection form (approved by Task 1).
      - `src/surface/core.ts`: `specsFor`; `src/react/implement.ts`, `src/dom/implement.ts`: `Emit<D>`.
      - `src/sdk/gen.ts`: `bindMember`, `generateDefinitions`, `digestCarries`; `src/template/document.ts`.
      - `src/conformance/renderer/browser.ts`, `src/conformance/renderer/structure.ts`, `src/conformance/fixture.ts`; the fixtures in `src/__tests__/fixtures/conformance-browser.tsx`, `conformance-dom.ts` and `examples/demo-host/tests/conformance-fixtures.ts`.
      - `conformance/corpus/`; `docs/spec.md` §5, §8, §13; `docs/formats.md`; `docs/host.md`; `docs/conformance.md`; `docs/adopters-0.5.md`; `CHANGELOG.md`.
      - `package.json` `exports`: unchanged (root export only). `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `selection_carry_validates_with_bounds`: one row per rejection above.
    - `select_all_is_one_small_value`: fails if "all" is encoded by listing keys.
    - `selection_fits_only_the_helper_schema`: fails if a plain array or a different object target is accepted.
    - `emit_rejects_duplicate_keys_and_oversized_selection`: fails if emit trusts the primitive.
    - `host_rechecks_a_posted_selection`: fails if `checkOffered` or the capability check is skipped.
    - `bulk_action_sends_the_selection` (renderer suites, both adapters): fails a renderer that sends a partial or incomplete selection.
    - `selection_carry_emit_type` (type-level): fails to compile if `emit("onSelectionChange", ["a"])` is allowed.
  - Notes (executed 2026-11-30):
    - Helper and recogniser (`src/formats/events.ts`, root export): `selectionSchema(items, maxItems)` and the `SelectionItems` type; `selectionItems(schema)` recognises selection form by structure (annotations `description` and `deprecated` allowed, `required` in either order, `mode.maxLength` at least 7; `nullable`, `minItems` or any other keyword is not selection form). `carriesSchema` returns the helper's schema, so `emit`, `checkOffered` and the compiled checks use one schema. The helper builds its literal without the schema builders, because `src/schema.ts` imports `events.ts`.
    - Catalog (`src/formats/catalog.ts`, `schemas/catalog.json` regenerated): a fourth `carries` branch, `{ selection: { items, maxItems } }`, with `items` a non-nullable `string` (`maxLength` ≤ 256) or `integer` and `maxItems` 1–256. `compareDefinition` now compares carries schemas only when both carries have the same form, so a selection turned into an object carry of the same shape is major.
    - Fit rule (`src/validate/intent.ts`): `selectionFits(items, target)`; `eventFits` takes the selection branch (so `bind`, implicit `setState`, implicit `setLocal`, a value-less `set` write and the template walk all apply S.1), and `localFits` accepts a local selection against a selection target (so `fromLocal` does too). `bindAll` and membership `op`s needed no change: `checkBindAll` tests `"object" in carries`, and a selection key has no `member`, so `/op` already refuses it.
    - Manifest (`src/formats/manifest.ts`): a local property in selection form is checked as a local array at `/properties/keys` and weighs its `keys` toward the capacity (S.3). The surface core, `Emit<D>` (`src/surface/implementation.ts`, one more branch) and the generated `_Local` types handle the object value as they do any JSON; the core already stores a frozen copy of a `set` value.
    - Digest: `selection of T[≤n unique]`. `docs/formats.md`'s "Object events" sentence still said "no nested objects or arrays" after Task 4; corrected here.
    - Renderer suites: `bulk_action_sends_the_selection` is one shared intent case (`src/conformance/renderer/intents.ts`), so `rendererBrowserSuite()` and `domRendererBrowserSuite()` both run it; it needs the new optional `selection` fixture only when a catalog event carries a selection, as `debounced` does. `rendererSuite()` gets no case: it renders server markup and raises no events, so a selection cannot be raised there (deviation from the criterion's wording). The shared fixture catalog's `button` gains `onSelectionChange`, and the fixture manifest moved into `conformance-intents.ts` so the DOM page does not import the React fixture. A `partial-selection` subject (the bulk action sent with its keys dropped) fails the case in both adapters. The demo host's fixtures are unchanged: `starter.ui@*` declares no selection carry, so the case passes with nothing to check. The handle-backed select-all stays plan 051's (LF-37), as the LF-43 row of `docs/adopters-0.5.md` says.
    - Tests: `src/__tests__/selection-carry.test.tsx` (every listed case, plus `selection_schema_is_closed_and_recognised_by_structure`, `a_held_selection_is_sent_by_a_bulk_action`, `a_row_reads_its_selected_state_with_existing_operators`, `templates_apply_the_selection_fit_rule`, `local_selection_is_bounded_and_counted`, `selection_carry_change_is_a_major_catalog_change` and `the_digest_names_a_selection_carry`); `selection_carry_emit_type` in `react-types.test.tsx`, over an inline definition and the generated `Carries` (its fixture gains `onSelectionChange`, regenerated). Corpus: `catalog/selection-carry-valid`, `-max-items-over`, `-boolean-items`; `ui-tree/selection-bind-valid`, `selection-set-local-valid`, `selection-plain-array-rejected`, `selection-bind-all-rejected`, `selection-membership-rejected`; `manifest/local-selection-valid`; over new `common/selection-catalog.json`, `selection-capabilities.json` and `selection-manifest.json`.
    - Spec §5 (selection carries and selection form), §7.1 (local selection and capacity), §8 (where a selection fits, how it is checked, the row idiom), §13 (the browser case); `docs/formats.md`, `docs/sdk.md`, `docs/host.md` ("Resolve a selection as the viewer"), `docs/conformance.md` (the `selection` fixture), the LF-43 row and checklist of `docs/adopters-0.5.md`, `CHANGELOG.md`, and `register-0.5.0.json` (`selectionSchema` and `SelectionItems` added; `Definition`, `catalog.json` and both `BrowserFixtures` entries extended).
    - Performance: a selection holds at most `maxItems` keys (asserted in `select_all_is_one_small_value`). Paths without a selection carry gain one `"selection" in carries` test per object-carry fit and one structural test per object-typed local key at install. No A/B bench run here; Task 9 repeats `bench/ab.ts HEAD bench/validator.bench.ts` on a quiet host, as for Tasks 2–4.
    - `bun run check` passes (2553 tests). An earlier full run had load-only failures (`dom_law_4_…`, `dom_state_case_…`, `react_tolerates_the_kept_element`, `system_without_motion_…`, `preview_session_packs_…`), each passing when run alone, as in Tasks 2–4.

- [x] Task 6: A navigation intent the app's router performs (LF-48)
  - Acceptance Criteria:
    - Functional:
      - A node's event may hold `{ type: "navigate", to }`, where `to` is a string of bounded length. The SDK has `navigate(to)`; templates and element JSON take the same form.
      - `to` is 1–2,048 characters (Task 1 decision, N).
      - The app declares the navigation rule as a `UrlRule`, including plan 043's `hosts`, at `capabilities.navigation`. Absent means no widget may navigate, and `compileValidator({ urlHosts })` narrows it. A manifest opts in with `navigate: true`, so installing a widget shows that it navigates (Task 1 decision, N).
      - Validation, with a test each: a `to` that fails the rule is `invalid-prop` at the event's `/to`; a `navigate` in a tree whose manifest did not opt in is `invalid-prop` at the intent's `/type`; a manifest with `navigate: true` under capabilities with no `navigation` is `unknown-name` at `/navigate` when installed; `local`, `bind` or `fromLocal` on a `navigate` is `invalid-prop` (Task 1 decision, N.1–N.2).
      - The renderer hands the intent to a new `onNavigate(to, origin)` option of the surface core, `<Surface>` and the DOM adapter. It never calls `onIntent`. Like `setLocal`, it is not held by the emit queue or delayed by event rates. With no `onNavigate`, the emit is dropped and `onEvent` receives `emit-rejected` with the new reason `no-navigate`, as for `no-confirm`; a thrown or rejected `onNavigate` is reported as `intent-failed` (Task 1 decision, N.3).
      - `checkOffered` refuses a posted `navigate`, as it refuses `setLocal` (`src/validate/offered.ts:51-61`), and `handleIntent` never authorises or dispatches one. `Intent` stays "exactly what a host can dispatch" (`src/formats/tree.ts:37-43`); `navigate` joins `TreeIntent`.
      - Spec §8 says navigation is renderer-delivered data, not a fourth host tier, and that Rule 1 ("One host intent per event") is unchanged. Spec §14 keeps routes and shells with the app.
    - Performance: a tree with no `navigate` validates as today (`bench/validator.bench.ts` within 2%). The rule is compiled once per validator, not per node.
    - Code Quality: one `checkUrl` call (`src/url.ts:15`) validates `to`; no second URL parser. The emit path branches once on the intent type before `raise` (`src/surface/core.ts:327`).
    - Security: law 4 — a widget cannot navigate anywhere the app's rule does not allow, and the default with no rule is no navigation. Law 2 — `to` is checked before the renderer can emit it. The exfiltration path LF-20 names (viewer data in a URL to another host) is closed by the rule's `hosts`; a test navigates to an off-list host and expects `invalid-prop`.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md` and `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - none in the library. The React and DOM adapters only forward a callback; the app's router (React Router or any other) is called by the app inside `onNavigate`, so no router API is used here.
    - Documentation Reviewed:
      - Request LF-48 and LF-20; plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md) (LF-20: `UrlRule.hosts`, `compileValidator({ urlHosts })`); `src/url.ts:1-32`; `src/formats/capabilities.ts:34-57`; `src/formats/manifest.ts:35-56`; spec §8, §9, §11, §14; `docs/model.md:18`.
    - Options Considered:
      - An app-defined action such as `app.open` — rejected as the general answer: it costs a host round trip to change a URL, each app names it differently, and an agent cannot learn it from the catalog. It stays available.
      - A host intent `navigate` that `handleIntent` dispatches — rejected as the proposal: the router lives in the browser, and `Intent` would stop meaning "what a host dispatches". Task 1 may still choose it.
      - Only the starter's `link` kind with a `url` prop — rejected: a row, a menu item or a button cannot navigate, and the app cannot intercept for client-side routing.
      - A `to` built in the browser from the carried value — rejected for this release: the server already knows the row when it renders, and a computed target could not be checked against the rule on arrival.
    - Chosen Approach:
      - A renderer-delivered intent with a static, pre-validated target, mirroring `setLocal`'s place outside `Intent`.
    - API Notes and Examples:
      ```tsx
      <Row onPress={navigate(`/tasks/${task.id}`)} />
      <Surface tree={tree} onIntent={post} onNavigate={(to) => router.navigate(to)} />
      ```
    - Files to Create/Edit:
      - `src/formats/tree.ts`: `navigateFields`, `NavigateIntent`, `TreeIntent`; `schemas/ui-tree.json`, `schemas/tree-patch.json`.
      - `src/formats/capabilities.ts` and `schemas/capabilities.json`; `src/formats/manifest.ts` and `schemas/manifest.json`: the rule and the opt-in (per Task 1).
      - `src/validate/intent.ts` (`compileIntents`), `src/validate/offered.ts`, `src/validate/compile.ts`.
      - `src/surface/core.ts` (`SurfaceCoreOptions`, `SurfaceEvent`, the emit path); `src/react/renderer.tsx`; `src/dom/renderer.ts`.
      - `src/sdk/intents.ts`, `src/sdk/index.ts` (tentative — where intents are exported); `src/sdk/gen.ts` (`prelude`, `intentSchemas`, `templateIntent`, `digestWriting`, `digestCapabilities`); `src/template/document.ts`, `src/template/render.ts`; `src/sdk/elements.ts`, `src/sdk/stream.ts`.
      - `src/preview/` and `src/cli/mcp.ts`: the intent log records a navigation and performs none (tentative — confirm where preview logs intents).
      - `examples/demo-host/`: one widget that navigates, and the client's `onNavigate`.
      - `conformance/corpus/`; `docs/spec.md` §8, §9, §10, §11, §14; `docs/formats.md`; `docs/sdk.md`; `docs/renderer.md`; `docs/host.md`; `docs/security.md`; `docs/adopters-0.5.md`; `CHANGELOG.md`; `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `navigation_off_the_rule_is_invalid_prop`: the request's acceptance; fails if `to` is not checked against the rule.
    - `navigation_to_an_off_list_host_is_invalid_prop`: fails if `hosts` is ignored for navigation.
    - `navigate_without_a_rule_or_manifest_opt_in_is_refused`: fails if navigation is on by default.
    - `navigate_reaches_on_navigate_and_never_on_intent`: fails a core that sends it to the host.
    - `navigate_without_on_navigate_is_dropped_with_an_event`: fails if the emit throws or vanishes silently.
    - `posted_navigate_is_refused_by_check_offered`: fails if the host would dispatch one.
    - `navigate_takes_no_local_bind_or_from_local`: fails if the closed field set is opened.
    - `sdk_template_and_element_json_emit_the_same_navigate`: fails if one path differs; `tree-rule-parity.test.ts` gains the rule.
    - Renderer suites, both adapters: `navigate_is_delivered_to_the_app` — fails a renderer that forwards it to `onIntent`.
  - Notes (executed 2026-11-30):
    - Formats: `NavigateIntent` (`{ type: "navigate", to }`, `to` 1–2,048 code points, `MAX_NAVIGATE_TO`) is the fourth branch of the tree's intent union (`src/formats/tree.ts`) and joins `TreeIntent`, not `Intent`; the root and `/sdk` export the type. `capabilities.navigation` reuses `urlRule` (now exported from `src/formats/language.ts`); an empty `schemes` without `relative: true` is `invalid-document` at `/navigation/schemes`. The manifest gains `navigate: true` (`const: true` in the schema). `validateManifest` and `capabilitiesFor` report an opt-in under capabilities with no rule as `unknown-name` at `/navigate` (N.1), and `capabilitiesFor` keeps `navigation` only for a manifest that opts in. The action-list check became `checkCapabilityUse`, which also holds the navigate check (keeps `validateManifest` under the complexity limit). `schemas/ui-tree.json`, `tree-patch.json`, `template.json`, `capabilities.json` and `manifest.json` regenerated.
    - Validator (`src/validate/intent.ts`): `compileNavigate` is built once per `compileIntents(capabilities, manifest, urlHosts)` (N.2): without the opt-in and rule every `navigate` is `invalid-prop` at `/type`; otherwise the closed field set, then one `checkUrl` against the rule and, with `urlHosts`, one against `narrowUrl(rule, urlHosts)`, each `invalid-prop` at `/to` with `urlExpected` / `deploymentExpected` text. `compile.ts` passes `work.urlHosts`. The "intent type" expected text names `navigate` only when it is allowed. `checkOffered` refuses a posted `navigate` and any intent posted against an event offered as `navigate` (N.4).
    - Delivery (`src/surface/core.ts`, N.3): `SurfaceCoreOptions.onNavigate(to, origin)`; `emit` branches once on the type after the carry check and before confirmation, the queue and rates, minting the origin as for a host emit. No `onNavigate` is `emit-rejected` (`no-navigate`); a throw or rejection is `intent-failed`. `reoffered` treats a held emit against a `navigate` offer as `not-offered`. `EventMeta.type` and `Events<D>` gain `"navigate"`. `<Surface onNavigate>` and `/dom` `mount({ onNavigate })` forward it through the same getters as `confirm`.
    - Authoring: SDK `navigate(to)` (frozen, `TypeError` on a bad target). Element JSON and `streamElements` needed no change (they defer intents to the validator); `ephemeralManifest` takes `navigate: true`. Templates: `to` is an expression (template schema, `Walk.navigate` binds it to a string and refuses a manifest without the opt-in, `Compiler.intent` builds it). Generated code: the prelude adds `_Navigate`, accepted by every event prop (all `*.gen.ts` regenerated; this widens each starter `./ui` component, registered). `generateElementsSchema({ navigation })` adds a `navigate` branch whose `to` carries `urlPattern(rule)`; the template schema offers it when the manifest opts in (or, with no manifest, when the capabilities declare a rule); the digest's writing section names it when the capabilities declare a rule.
    - Preview and MCP (N.5): `<Preview onNavigate>` forwards to each cell, so an author logs a navigation and the preview performs none. The MCP `set_state` tool already refuses every intent but `setState`, so it performs none; nothing else in `src/cli/mcp.ts` needed a change.
    - Demo host: `capabilities.json` gains `navigation: { schemes: [], relative: true }`; `hello` opts in and gains a `Tasks` button (`navigate("?placement=tasks")`); `view.tsx` and `client.tsx` pass `onNavigate` (`location.assign`). `widgets/hello/ui.gen.ts` was regenerated: it predated 0.4's `when`/`bind`/`setLocal` types too, so the diff is larger than navigation alone. The other demo `ui.gen.ts` files are also stale and unchecked; left as they are.
    - Conformance: `navigate_is_delivered_to_the_app` is one shared intent case (`src/conformance/renderer/intents.ts`), so both browser suites run it when the manifest has `navigate: true`; it needs a new `navigation` fixture (`{ tree, act, targets }`) and checks that nothing reaches `onIntent`, that `onNavigate` gets the targets in order, and that each origin names the accepted surface and revision. Pages expose `navigations()`. The shared fixture capabilities and manifest now navigate; a `forward-navigate` subject (navigation sent to the host) fails the case in both adapters. `hostSuite()` gains `host_refuses_a_posted_navigate` (handoff from plan 044). Plan 045's transport only sees what reaches `onIntent`, so a navigation is never sent; `a_navigate_is_never_sent_by_the_transport` proves it. Corpus: `capabilities/navigation-valid`, `navigation-relative-missing`; `manifest/navigate-valid`, `navigate-without-rule`; `ui-tree/navigate-valid`, `-absolute-valid`, `-off-list-host-rejected`, `-scheme-rejected`, `-not-opted-in-rejected`, `-from-local-rejected`, over new `common/navigation-capabilities.json` and `navigation-manifest.json`.
    - Tests: `src/__tests__/navigate.test.tsx` (every listed case, plus `navigation_rule_and_opt_in_are_checked_as_documents`, `a_failing_on_navigate_is_reported_as_intent_failed`, `navigate_is_not_held_by_the_emit_queue`, `a_navigate_is_never_sent_by_the_transport`, `sdk_navigate_checks_its_target`, `a_template_navigates_only_when_the_manifest_opts_in` and `generated_schemas_and_digest_name_navigate_only_under_a_rule`); `tree-rule-parity.test.ts` gains `navigate` (walk, build and stream agree); the §10 matrix gains a `navigate` row (`validator-baseline.json` extended). Finding: `render()` reports a node's error at a tree pointer (`/root/events/onPress/to`) and `renderElements` at a node-relative one (`/events/onPress/to`), both with `nodeId`; pre-existing, recorded in the test, not changed.
    - Spec §7.1 (`navigation`, `navigate`), §8 (Rule 1 wording, the navigation block), §9 (`NavigateIntent`), §10 (a new bullet), §11 (delivery, `no-navigate`, `intent-failed`, `EventMeta`), §7.7 (`checkOffered`), §13 (both suites, `hostSuite()`), §14 (routing stays the app's); `docs/formats.md`, `docs/sdk.md`, `docs/renderer.md` ("Navigate with the app's router"), `docs/host.md` ("Let widgets navigate"), `docs/security.md`, `docs/conformance.md`, the LF-48 row of `docs/adopters-0.5.md` (navigation half; Task 7 adds URL-bound state), `CHANGELOG.md`, `examples/demo-host/README.md`, and both registers (all entries `added` or `widened`).
    - Finding (source compatibility): widening `TreeIntent` breaks code that narrows it by ruling out `setLocal` alone (`proof/tests/agent-home.test.ts`, `examples/demo-host/tests/host.ts`, fixed here). Registered as `widened` like the earlier union additions; the LF-48 checklist in `docs/adopters-0.5.md` tells adopters to rule out `navigate` too. Task 9 should weigh whether `docs/migration-0.5.md` needs a heading for it.
    - Performance: a tree with no `navigate` pays nothing new per node (the branch is reached only for `type: "navigate"`); the rule is compiled once per validator. No A/B bench run here; Task 9 repeats `bench/ab.ts HEAD bench/validator.bench.ts` on a quiet host, as for Tasks 2–5.
    - `src/__tests__/fixtures/mcp-texts.json` updated: the MCP `generate` result embeds the generated module (now with `_Navigate`), and the harness draft's pack hash covers it.
    - `bun run check` passes (2572 tests) and `bun scripts/demo-test.ts` passes. An earlier full run had load-only failures (browser cases timing out under load, then failing fast after a dangling browser), each passing when its file ran alone, as in Tasks 2–5.

- [x] Task 7: URL-bound state with a validating codec (LF-48)
  - Acceptance Criteria:
    - Functional:
      - A manifest may list state keys as URL-bound in `urlState`, an array of 1–32 top-level state property names. `validateManifest` rejects a name that is not a state property (`unknown-name`), a duplicate, a property that is not a scalar (`string` including `enum`, `number`, `integer`, `boolean`, optionally nullable) or an array of non-nullable scalars, and a nullable string or string-item array whose schema admits `""` (Task 1 decision, U.1).
      - Text forms: a string is itself; a number is `String(n)`, decoded under the JSON number grammar and required finite; a boolean is `true` or `false`; `null` is the empty text; an array is one pair per member in order, and `[]` is one pair with the empty text. Pairs are unescaped strings; the app's query serialiser percent-encodes them (Task 1 decision, U.2).
      - `encodeUrlState(manifest, state, options?)` returns the bound keys as ordered string pairs. A key whose value equals `initialState` is omitted, so a default view has a clean URL.
      - `decodeUrlState(manifest, pairs, current, options?)` returns a `Result` holding the next state: unbound keys from `current`, each bound key from its pair, and a bound key with no pair from `initialState` (removed if `initialState` lacks it), so the URL fully describes the bound keys and going back to a clean URL resets them (Task 1 decision, U.4). A scalar key given twice or unparseable text is `invalid-prop` at `/state/<key>`. The whole next state is validated against `manifest.state`. A value that fails is a typed error at `/state/<key>` and never becomes state. Pairs for unbound or unknown keys are ignored.
      - `decode(encode(state))` equals `state` on the bound keys for every valid state (the request's round-trip acceptance), including strings with reserved characters, empty strings, `null` where nullable, and arrays.
      - `options.prefix`, 0–32 characters of `[A-Za-z0-9._~-]` (anything else throws `TypeError`), namespaces the pairs, so several placements on one page do not collide (Task 1 decision, U.5).
      - The codec is pure and host-API-free: it takes and returns pairs, uses neither `URL` nor `URLSearchParams`, and never touches history. The host guide shows the app reading its router's query into `decodeUrlState` before `renderPlacement`, and writing `encodeUrlState` after a `setState`.
      - Decoded state is an ordinary state write for authority: the guide says to pass it through the same `authorize` the app applies to `setState`.
    - Performance: encode and decode are linear in the bound keys' size; no render-path cost when a manifest has no `urlState`.
    - Code Quality: two functions beside `bindSources` in the root export. No router adapter, no hook, no `/react` code.
    - Security: law 2 and law 4 — a URL is attacker-controlled input; the decoded state is validated against the state schema and is refused whole on a failure. A test feeds an over-long string, a wrong type, a `__proto__` key and a duplicate key. Nothing in a URL can name a state key the manifest did not bind.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md` (manifest chores) and `references/storage.md` (state and the host pipeline).
    - Library Documentation to Check Before Implementation:
      - none. The codec exchanges unescaped pairs and leaves percent-encoding to the app's query serialiser, so it calls neither `encodeURIComponent` nor `decodeURIComponent` (Task 1 decision, U.2).
    - Documentation Reviewed:
      - Request LF-48 ("the library gives the app a codec for them, and the app owns the router"); spec §7.1 (state, `initialState`), §7.4, §7.7; `docs/host.md` (state per placement and scope); `src/formats/manifest.ts:394-428` (`bindSources`, the precedent for a pure request-time manifest helper); `src/host/intent.ts:185-265` (`withKey`, `applyState`).
    - Options Considered:
      - One opaque base64 blob of the bound state — rejected: links are unreadable and a person cannot edit a filter in the address bar.
      - The library writes history itself in `<Surface>` — rejected: routes are the app's (spec §14), and server rendering has no history.
      - Bind `local` to the URL instead of state — rejected: the server must render the linked view on the first GET, and it never sees `local`.
    - Chosen Approach:
      - A manifest list and a pure pair codec, validated by the existing state schema check.
    - API Notes and Examples:
      ```ts
      const next = decodeUrlState(pkg.manifest, [...url.searchParams], stored.state, { prefix: "q." });
      if (!next.ok) return badRequest(next.errors);
      // after a setState:
      const pairs = encodeUrlState(pkg.manifest, handled.state, { prefix: "q." });
      ```
    - Files to Create/Edit:
      - `src/formats/manifest.ts`: the field, its checks; `schemas/manifest.json`.
      - `src/formats/url-state.ts`: new, the codec; `src/index.ts`: exports.
      - `src/pack/` (tentative — only if `classify` or `checkPackages` should report a changed `urlState`; plan [053](053-Phase-7-Part-AN-Layouts-As-Widgets-And-Customization-Records.md) LF-56 owns package classification).
      - `src/sdk/gen.ts`: the digest's manifest section (tentative).
      - `examples/demo-host/server.ts` and one widget: a URL-bound tab or filter.
      - `conformance/corpus/`: manifest cases and codec vectors (tentative — a new `conformance/url-state/` only if the vectors do not fit `corpus/`).
      - `docs/spec.md` §7.1, §7.7; `docs/formats.md`; `docs/host.md`; `docs/security.md`; `docs/adopters-0.5.md`; `CHANGELOG.md`; `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `url_state_round_trips_for_every_bound_type`: property-style over scalars, enums, nullable values, empty and non-empty arrays and reserved characters, through `URLSearchParams` in the test; fails on any lossy encoding.
    - `url_state_absent_key_takes_initial_state`: fails if a bound key missing from the URL keeps `current`'s value.
    - `url_state_is_validated_on_the_way_in`: the request's acceptance; an invalid value is a typed error and `current` is not changed.
    - `url_state_ignores_unbound_and_unknown_keys`: fails if a URL can write a key the manifest did not bind.
    - `url_state_omits_initial_values`: fails if a default view encodes pairs.
    - `url_state_prefix_isolates_two_placements`: fails if two manifests' keys collide.
    - `url_state_rejects_hostile_pairs`: over-long, wrong type, `__proto__`, duplicate key.
    - `manifest_rejects_unknown_duplicate_and_unbindable_url_state_keys`: one row per rejection.
    - `url_state_codec_is_host_api_free`: the portability scan covers the new file.
  - Notes (executed 2026-11-30):
    - Formats (`src/formats/manifest.ts`): optional `urlState`, 1–32 unique strings (`minItems`/`uniqueItems` in `manifest.json`). `checkUrlState` runs in both `validateManifest` and `validateManifestShape` (it needs no catalog or capabilities), so the codec's shape check enforces U.1: `unknown-name` at `/urlState/<i>` for a non-property; `invalid-document` there for a non-flat schema or a reserved-text clash. The duplicate is reported by the structure check at `/urlState/<j>` (the later index). Decision taken here: a **nullable array** is refused too, since `null` and `[]` would share the empty text; U.1 named only nullable items, and "an array of non-nullable scalars" is read as covering the array itself.
    - Codec (`src/formats/url-state.ts`, root export `encodeUrlState`, `decodeUrlState`, `UrlStateOptions`, `UrlStatePair`): exactly U.2–U.5. Bound keys are looked up in a `Map` of `prefix + key`, so no pair can name an unbound key or `__proto__`; the next state is built with `Object.fromEntries`, so a state property literally named `__proto__` stays an own data property. The manifest's shape check, the bound schemas and the compiled state check are cached per manifest object in a `WeakMap` (encode and decode are then linear in the pairs and the bound values); a malformed manifest throws `LiveframeFailure`, a bad prefix `TypeError`. `encodeUrlState` also throws `LiveframeFailure` at `/state/<key>` for a bound value its schema refuses, and `TypeError` for a non-object state; `decodeUrlState` refuses a non-object `current` as `invalid-prop` at `/state`. Neither calls `encodeURIComponent`, `URL`, `URLSearchParams` or history.
    - Round-trip limit (recorded in spec §7.1): a bound key that is optional, absent from `state` but present in `initialState` has no text form for "absent", so it decodes to the `initialState` value. Round-trip holds whenever each bound key is present, or absent from both.
    - `src/pack/` and `src/sdk/gen.ts`: unchanged. The digest has no manifest-state section, and package classification of a changed `urlState` belongs to plan 053 (LF-56), which already names it a contract delta.
    - Conformance corpus: four manifest cases (`url-state-valid`, `-unknown-key`, `-not-flat`, `-duplicate`). The codec vectors live in `src/__tests__/url-state.test.ts`, not the corpus: the corpus runner checks documents against validators, and a codec case would need a new runner kind for one function pair.
    - Demo host: the `queue` manifest binds `cursor`. `/surfaces/:id?url=<page query>` decodes the page query (prefix `<placement id>.`) and stores it only after `mayWriteState`, the same policy `authorize` now uses for `setState`; a refused query is 400 and stores nothing. Without `url` the stored state is used as before, because existing tests reload a surface and expect a paged cursor kept. A `setState` frame (published or final) carries `query: encodeUrlState(...)`, read from the package the served record names (a `ServedRecord` holds no manifest); `client.tsx` pushes it with `history.pushState` and reloads every placement on `popstate`. Tests: `demo_url_state_links_and_follows_a_page` (browser: link to page 2, `Next` moves the URL, back returns, clean URL resets) and `demo_url_state_refuses_a_hostile_link`.
    - Docs: spec §7.1 (manifest bullet), §7.7 rule 7, §13 root export row; `docs/formats.md` (manifest section, the text-form table), `docs/host.md` ("Bind state to the URL"), `docs/security.md` (host pipeline bullet), the LF-48 row of `docs/adopters-0.5.md`, `CHANGELOG.md`, `examples/demo-host/README.md`; `register-0.5.0.json` (four `added`, `Manifest` and `manifest.json` `widened`).
    - Tests: `src/__tests__/url-state.test.ts` holds every listed case (round trip through `URLSearchParams`, reserved characters, `""`, `null`, arrays, `1e21`) plus `manifest_accepts_url_state` and `url_state_needs_a_valid_manifest_and_state`; `exports.test.ts` lists the two functions. The host-API scan reads the source with comments and string literals stripped, since messages say "URL".
    - Performance: nothing on the render or arrival path changed; a manifest without `urlState` costs one absent-field check at install.
    - `src/__tests__/host-guide.test.ts`: the guide gains an eleventh `ts` block, so the positional indices move (revive `[6]`, session `[7]`), and `host_guide_url_state_example_authorises_before_it_stores` runs the new block: a valid query is stored then rendered, a policy refusal and a schema refusal store nothing.
    - `bun run check`: build, `gen:check`, typecheck, lint and format pass. The full test run had 12 failures: 4 were this task's (the spec bullet over 160 words, split into three; the guide block indices) and are fixed, and 8 were load-only in `conformance-renderer-browser.test.tsx`, which passes 38/38 run alone, as in Tasks 2–6. `bun scripts/demo-test.ts` passes (104 tests).

- [x] Task 8: Let definitions declare their parent kinds (backlog "Let definitions declare their parent kinds")
  - Acceptance Criteria:
    - Functional:
      - A definition may list the kinds it may be a direct child of in `parents`, 1–256 unique declared kinds. Absent means any parent, as today (Task 1 decision, P).
      - `validateCatalog` rejects an undeclared or duplicate parent kind, a parent whose `children` is `"none"`, and a parent with child rules that do not admit the kind (`invalid-document` or `unknown-name` at `/definitions/<i>/parents/<j>`).
      - A node whose parent's kind is not listed is `invalid-children` at the node's own pointer, with `expected` naming the allowed parents. A root node of a kind with `parents` is the same error. The check uses the tree parent, whether or not the node is `when`-gated.
      - The rule is enforced identically by the arrival walk (`src/validate/tree.ts:405-442`), the SDK build pass (`src/sdk/render.ts:840-852`), element JSON and its stream (`src/sdk/elements.ts`, `src/sdk/stream.ts`), template expansion, tree patches, and plan 046's `validatePatched` for an inserted or moved node.
      - `classifyCatalogChange` reports adding `parents` to a kind, or removing an entry, as major, and removing `parents`, or adding an entry, as minor (Task 1 decision, P.4; `src/formats/catalog.ts:465-490`). A node drawn into a portal keeps its tree parent (P.2).
      - The generators carry it: `generateDefinitions` emits it, the elements and template schemas keep accepting valid trees, and the digest's kind section says where the kind may sit, so an agent can repair the error from the catalog alone.
      - **Settled by the 2026-11-24 scope decision and confirmed by Task 1: the starter adopts `parents` on `starter.ui@2` only.** The starter's `radio`, `tableRow` and `tableCell` are the motivating kinds, but adding `parents` to them makes trees that are valid today invalid. Under the catalog rules that is a catalog major (`docs/compatibility.md`: "Removing a kind or changing a prop type requires a catalog major such as `starter.ui@2`"). The decision is one of: ship the rule in the format and leave `starter.ui@1` unchanged; or publish `starter.ui@2` with the rules, a migration heading and an adopter checklist. `stray_radio_is_contained` (`packages/starter/src/__tests__/controls-browser.test.ts:118`) changes only under the second.
    - Performance: catalogs with no `parents` validate with no added per-node work; with it, one set lookup per node. `bench/validator.bench.ts` within 2%, with a row for a table tree whose cells declare a parent.
    - Code Quality: the rule lives in `CompiledStructure` (`src/validate/structure.ts:28-47`) as one method beside `forbidsChildren`, and each walk calls it. No walk re-derives it from the catalog.
    - Security: law 2 — a tree with a misplaced node is rejected before the renderer reads it, instead of being contained at draw time. No authority changes. Probe 4 — a structural rule, not a component.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md` (catalog chores, catalog evolution).
      - `safe-refactor` — one rule reaches several walks; the parity test brackets the change.
    - Library Documentation to Check Before Implementation:
      - none; read `src/validate/structure.ts`, `src/validate/tree.ts:405-442`, `src/sdk/render.ts:840-852`, `src/__tests__/tree-rule-parity.test.ts`.
    - Documentation Reviewed:
      - `plans/backlog.md` "Let definitions declare their parent kinds" (source: plan 039 Task 7, `plans/evidence/039-impact-analysis.md` F8); spec §5 (children rules), §10; `src/formats/catalog.ts:20-21`, `:182-196`, `:409-434`; plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md) (LF-35).
      - `graft callers compileStructure --depth all` before the change (probe 6).
    - Options Considered:
      - Express it only through the parent's child rules — rejected: a `stack` with `children: "any"` cannot say "anything but a `tableCell`", and listing every other kind breaks whenever a kind is added.
      - Ancestor rules ("somewhere under a `table`") — rejected: a direct-parent rule covers the three known kinds with one lookup; ancestors need a path walk and complicate patches.
      - Leave it to per-node error containment — rejected: the failure is a fallback node at draw time, not a typed error an author or agent can repair.
    - Chosen Approach:
      - An optional direct-parent list, compiled into the structure table every walk already uses.
    - API Notes and Examples:
      ```json
      { "kind": "tableCell", "parents": ["tableRow"], "children": "any", … }
      ```
      ```json
      { "kind": "invalid-children", "pointer": "/root/children/0", "expected": "a child of tableRow", "message": "tableCell may not be a child of stack" }
      ```
    - Files to Create/Edit:
      - `src/formats/catalog.ts`: `definitionFields`, `Definition`, `checkDefinitionReferences`, `compareDefinition`; `schemas/catalog.json`.
      - `src/validate/structure.ts`; `src/validate/tree.ts`; `src/validate/patch.ts`; the file plan 046 adds for `validatePatched`.
      - `src/sdk/render.ts`; `src/sdk/elements.ts`; `src/sdk/stream.ts`; `src/template/document.ts` (static check where the parent is known) and `src/template/render.ts`.
      - `src/sdk/gen.ts`: `generateDefinitions`, `digestKind` `:1416`.
      - `src/__tests__/tree-rule-parity.test.ts`; `conformance/corpus/`: catalog and tree cases; `src/conformance/catalog.ts` (a `catalogSuite` case, tentative).
      - `packages/starter/src/catalog.v2.json`, its generated files, `implementations.tsx` and `controls-browser.test.ts` (layout settled by plan 043 Task 9: `starter.ui@2` lives in `catalog.v2.json` with `ui.v2.gen.ts`, `ui.v2.definitions.gen.ts` and `catalog.v2.digest.md`, all in `gen:check`; add the narrowing to `catalog.v2.json` only, rebind the narrowed kinds in the `narrowed` map of `implementations.tsx` so `implementationsV2` follows, and list it in the `narrowings` table of `starter_v2_differs_from_v1_only_by_its_listed_narrowings` in `packages/starter/src/__tests__/suites.test.ts`); `scripts/release/api/register-0.5.0-starter.json`.
      - `docs/spec.md` §5, §10; `docs/formats.md`; `docs/adopters-0.5.md`; `docs/migration-0.5.md` (only if the starter changes); `CHANGELOG.md`; `scripts/release/api/register-0.5.0.json`.
      - `plans/backlog.md`: close the entry.
  - Test Cases to Write:
    - `stray_child_is_invalid_children_at_its_own_pointer`: fails if the error points at the parent or is only a draw-time fallback.
    - `root_of_a_parented_kind_is_rejected`: fails if a root node skips the rule.
    - `catalog_rejects_unknown_duplicate_and_impossible_parents`: one row per rejection.
    - `parent_rule_agrees_across_walk_build_and_elements` (parity): fails if any implementation accepts what another rejects.
    - `patch_inserting_under_a_wrong_parent_is_rejected`: for `applyPatch` plus validation and for `validatePatched`, with equal errors.
    - `adding_parents_is_a_major_catalog_change`: fails if `classifyCatalogChange` calls it minor.
    - `digest_names_allowed_parents`: fails if an agent cannot read the rule from the digest.
  - Notes (executed 2026-11-30):
    - Formats (`src/formats/catalog.ts`): optional `parents` on a definition, `arr(token, { minItems: 1, maxItems: 256, uniqueItems: true })`, so an empty list or a duplicate is `invalid-document` from the shape check (the duplicate at `/parents/<j>`, the later index). `checkParents` runs after the per-definition reference checks: an undeclared kind is `unknown-name`, and a parent whose `children` is `"none"`, or whose child rules do not name the kind with `max > 0`, is `invalid-document`, each at `/definitions/<i>/parents/<j>` (P.1). `compareParents` gives P.4's classification (`kind <k> parents added` / `parents removed` / `parent <p> added|removed`). `schemas/catalog.json` regenerated.
    - Rule (`src/validate/structure.ts`, P.2, P.3): the check lives inside `CompiledStructure.node`, not in a separate method beside `forbidsChildren` as the Code Quality bullet proposed. Every walk already calls `node` with the tree parent's kind and the depth for each node, the root included (the arrival walk, `render()`'s builder and `streamBuild`, template static placement, `validatePatched`'s inserted, rebuilt and re-placed kept nodes), so one line there reaches all of them and no walk changed. A kind's parents compile once into a `Set` plus its `expected` text; a catalog without `parents` pays one `Map.size` read per node. The error has no suffix, so it lands at the node's own pointer: `/root/children/1` in the walk, `/children/0` in element JSON (node-relative, as for every other node error), `/root` (or `""` in element JSON) for a parented root. A `when`-gated node is checked against its tree parent; a portal changes nothing at validation time.
    - Generators (`src/sdk/gen.ts`, P.5): `generateDefinitions` emits `parents` with no change (it prints the whole definition). The digest's kind section gains `- parents: only directly inside <kinds>; never the root`, and the digest example no longer picks a parented container, or a parented leaf outside its parent, so its sample stays valid. The elements and template schemas do not encode placement, so they are unchanged and still accept every valid tree.
    - Starter (P.6): `catalog.v2.json` declares `radio` → `radioGroup`, `tableRow` → `table`, `tableCell` → `tableRow`; `ui.v2.definitions.gen.ts` and `catalog.v2.digest.md` regenerated (`ui.v2.gen.ts` is unchanged: placement is not in the prop types). A renderer requires an implementation's definition to equal its catalog's (`src/surface/registry.ts`), so the three views were extracted (`RadioView` in `controls.tsx`, `TableRowView` and `TableCellView` in `content.tsx`, internal, not exported from the package) and rebound in the `narrowed` map of `implementations.tsx`. `starter.ui@1` is unchanged, so `stray_radio_is_contained` still holds for it; the new `starter_v2_refuses_a_stray_radio_and_table_cell_v1_still_takes` shows the split. `starter_v2_differs_from_v1_only_by_its_listed_narrowings` now lists definition-level narrowings too. No `docs/migration-0.5.md` heading: `starter.ui@2` is new and unreleased in 0.5.0, and `@1` did not change.
    - Tests: `src/__tests__/parent-kinds.test.ts` (every listed case except parity, plus `a_when_gated_node_is_checked_against_its_tree_parent`, `a_catalog_without_parents_takes_the_same_trees_as_before`, `a_template_places_its_nodes_under_the_parent_rule` (static check and `renderTemplate`) and `the_digest_example_never_uses_a_parented_kind_out_of_place`); `patch_inserting_under_a_wrong_parent_is_rejected` covers an insert and a kept child whose parent's kind changed, with `validatePatched` equal to `applyPatch` plus the walk. `tree-rule-parity.test.ts` gains `parent_rule_agrees_across_walk_build_and_elements` (stray, gated stray and root; walk, build and stream agree). Corpus: `catalog/parents-valid`, `-unknown-kind`, `-duplicate`, `-not-admitted`; `ui-tree/parents-valid`, `-stray-rejected`, `-root-rejected` over the new `common/parents-catalog.json` (the parity test replays the tree cases through all three). No `catalogSuite` case (the plan marked it tentative): the rule is a format rule, held by the corpus, which every validator implementation replays.
    - Performance: `bench/validator.bench.ts` gains a `parents` row, a 4,501-node table under `starter.ui@1` and `starter.ui@2` (rows and cells parented); one run on a loaded host (load ≈ 13 on 16 cores) read 1.84 and 2.00 µs/node. The existing per-node gate rows failed in that same run under the load. `bench/ab.ts HEAD bench/validator.bench.ts` (load 12–16) was `inconclusive`, with no row failing and the catalog-without-`parents` rows inside noise, so it is not evidence for the 2% budget; Task 9 repeats it on a quiet host, as for Tasks 2–7.
    - Docs: spec §5 (`parents` bullet) and §10 (the children check); `docs/formats.md` (definitions section and the catalog-change rules); a Backlog row in `docs/adopters-0.5.md`; `CHANGELOG.md`; both registers (`Definition`, `catalog.json`, `catalogV2`, `implementationsV2` and the three `./v2/definitions` entries, all still `added` or `widened`). `plans/backlog.md` entry closed.
    - The §10 failing-case matrix (`validator-rules.test.ts`) follows the edited §10 bullet and gains a `parent kind restricted` row; `fixtures/validator-baseline.json` gains its entry.
    - `bun run check`: build, `gen:check`, typecheck, lint and format pass. The full test run had 2 failures out of 2,603: the §10 matrix (fixed above) and `capture_returns_png_snapshot_and_errors_per_cell` (`proof/tests/mcp-capture.test.ts`), a load-only browser timeout that passes 10/10 run alone, as in Tasks 2–7.
    - Finding: running `biome check --write` over `packages/starter/src` reformats `ui.gen.ts` and `ui.v2.gen.ts` (a blank line before the `_NodeRef` import), which `gen:check` then reports as drift; restored. Format generated files only through `liveframe gen`.

- [x] Task 9a: Close the impact-analysis findings F1–F12
  - Acceptance Criteria:
    - Functional: each `execute` finding of [`plans/evidence/047-impact-analysis.md`](evidence/047-impact-analysis.md) is done as its row says. F3: the MCP `elementsSchema` module passes the server's `capabilities.navigation`, and `liveframe gen --elements-schema` takes `--capabilities`, so the elements schema offers `navigate` wherever the digest does. F4: the generated `_ExplicitIntent` takes `op` on `setLocal`. F5: the demo preview shows a requested navigation and performs none. F7: the demo `ui.gen.ts` files are current and `scripts/demo-test.ts` checks them against the packed `liveframe gen`. F1, F2, F6, F8–F12: the texts named in the table.
    - Performance: n/a — no hot path changed (one `navigation` lookup per generated elements schema).
    - Code Quality: one `elementsSchema` helper in the CLI beside `digest` and `templateSchema`; no new flag beyond `--capabilities`, which `--elements-schema` now shares with them.
    - Security: F3 narrows nothing and widens nothing: the schema is generated from the rule the validator already enforces.
  - Approach:
    - Chosen Approach: the owner approved the recommended dispositions on 2026-12-01 ("As recommended"). Code first (F3–F7) with a test each, then the docs and plans.
    - Files to Create/Edit: `src/authoring/index.ts`, `src/cli/liveframe.ts`, `src/sdk/gen.ts`, `src/template/document.ts`; every `*.gen.ts` that carries `_ExplicitIntent` (starter, fixtures, demo widgets) and `src/__tests__/fixtures/mcp-texts.json`; `examples/demo-host/preview-client.tsx`, `examples/demo-host/tests/preview.test.ts`, `scripts/demo-test.ts`; `docs/spec.md`, `docs/migration-0.5.md`, `docs/adopters-0.5.md`, `docs/model.md`, `CHANGELOG.md`; `.claude/skills/liveframe-execution/references/formats.md` and `renderer.md`; `plans/evidence/047-carriers-navigation-design.md`; plans 044, 045, 049, 051, 052 and 053.
  - Test Cases to Write:
    - `elements_schema_offers_navigate_under_the_servers_rule` (`authoring.test.ts`): fails if the module drops the rule.
    - `elements_schema_cli_takes_the_capabilities_navigation_rule` (`cli-mcp.test.ts`): fails if `--elements-schema --capabilities` is a usage error or its output differs from `generateElementsSchema(catalog, { navigation })`.
    - `generated_explicit_intent_takes_a_membership_write` (`local-membership.test.tsx`, type-level): fails to compile if a literal `op` is refused, or if an unknown `op` is accepted.
    - `preview_shows_a_navigation_and_never_performs_it` (demo host, browser): fails if the preview drops the navigation or follows it.
  - Notes (executed 2026-12-01):
    - Done as the criteria say. The tree validator's intent texts already name only the allowed intents (`intentNames`), so `validator-baseline.json` is unchanged; only the template walk's fixed texts changed.
    - `bun run check`: build, `gen:check`, typecheck, lint and format pass; tests 2,598 pass and 2 fail, both this task's doc wording (an adopter link into the unshipped `decision-logs/`, and "from 0.5.0" in the spec), reworded and then passing in the doc tests. `bun run demo:test` (105) and `bun run guide:test` pass.

- [x] Task 9: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional: `plans/evidence/047-impact-analysis.md` records each of the twelve impact areas, or `None — <reason>`. It checks every Acceptance bullet of LF-43 and LF-48 against a named test, lists the LF-43 handle-backed case as handed to plan 051, and confirms the backlog entry is closed. Findings go to the owner in one table with a recommended disposition; `execute` findings become tasks above this one, `backlog` findings go to `plans/backlog.md` and Further Actions.
    - Performance: the sweep lists the validator, emit-path and arrival-path bench rows before and after.
    - Code Quality: the sweep checks that every register entry has a CHANGELOG line (and a migration heading where it is a break), that no existing corpus file changed without a break entry, and that the MCP tools (`src/cli/mcp.ts`), the preview intent log and the A2UI converter still handle every member of `TreeIntent`.
    - Security: the sweep states, per addition, the law it touches and the rejection test that holds it.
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
      - One sweep after Task 8, including the demo host, the authoring MCP server and both companion packages that read intents (`@arnilo/liveframe-starter`, `@arnilo/liveframe-a2ui`).
    - API Notes and Examples:
      ```bash
      bun run check && bun run bench && bun run demo:test && bun run guide:test
      ```
    - Files to Create/Edit:
      - `plans/evidence/047-impact-analysis.md`; `plans/backlog.md`; `roadmap.md` §3; this plan's Compromises Made and Further Actions.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-12-01):
    - [Impact analysis](evidence/047-impact-analysis.md): all twelve areas, the LF-43 and LF-48 acceptance table (every bullet met by a named test, except the handle-backed select-all, which is plan 051 Task 8's), the laws per addition, the code-quality sweep and the before and after benches. The backlog entry "Let definitions declare their parent kinds" is closed.
    - Fourteen findings. The owner approved the recommended dispositions on 2026-12-01: F1–F12 executed in Task 9a; F13 (the 2% budget, unproved on a loaded host) folded into "Re-run the full benchmark suite on a quiet host" and named in plan 049 Task 10; F14 (Biome reformats generated modules) backlogged P4.
    - Benches against `09cd978` at load 7–20: the validator A/B was inconclusive over 14 rounds (`agent-home` passed at 0.911; no gated row failed); the selection and streaming A/Bs showed every row inside its control interval.
    - Plans 049, 051, 052 and 053 are untracked drafts in this checkout; their Task 9a amendments are in the working tree, not in a commit.

## Verification (whole plan)

- `bun run check`
- `bun run bench`
- `bun test --conditions liveframe:source ./src/__tests__/manifest.test.ts ./src/__tests__/catalog.test.ts ./src/__tests__/offered.test.ts ./src/__tests__/local-bindings.test.tsx ./src/__tests__/host-intent.test.ts ./src/__tests__/tree-rule-parity.test.ts ./src/__tests__/url.test.ts ./src/__tests__/sdk-gen.test.ts ./src/__tests__/conformance-renderer.test.tsx ./src/__tests__/conformance-renderer-browser.test.tsx ./src/__tests__/conformance-dom-browser.test.ts`
- `LIVEFRAME_BROWSER=webkit bun run test` and `LIVEFRAME_BROWSER=firefox bun run test`
- `bun run demo:test` and `bun run guide:test`
- `bun run release:gate`

## Compromises Made

- **The 2% performance budget is not proved.** Tasks 2–8 deferred their validator A/B to Task 9, and Task 9 ran it on a loaded host, so the record is evidence of no large regression, not of the 2% budget. It is folded into the backlog entry "Re-run the full benchmark suite on a quiet host", and plan 049 Task 10 names the rows (F13).
- **`rendererSuite()` has no selection or navigation case.** It renders server markup and raises no events; both cases run in the two browser suites (Task 5, Task 6).
- **The browser cases check nothing for an app without the feature.** `bulk_action_sends_the_selection` and `navigate_is_delivered_to_the_app` return early when the catalog declares no selection carry or the manifest does not navigate, so the starter and the demo host pass them vacuously; the conformance fixture catalog and its mutant subjects hold them.
- **The handle-backed select-all is not proved here.** It needs LF-37's handles and is plan 051 Task 8's.
- **"Larger events" (LF-43's title) are declined**, in favour of a selection whose value never grows with the collection (decision, option 7; F12).
- **A `urlState` key absent from `state` but present in `initialState` decodes to its `initialState` value**, so round trip holds only when each bound key is present, or absent from both (spec §7.1).

## Further Actions

- **Re-run the validator and selection benches on a quiet host** (P1, folded into [Re-run the full benchmark suite on a quiet host](backlog.md#re-run-the-full-benchmark-suite-on-a-quiet-host); plan 049 Task 10): paired against `09cd978`, with the new `parents` and `localToggle.256.medianMs` rows. Why: the 2% budget for documents that use none of the additions is unproved (F13).
- **Make generated modules Biome-clean or exclude them from formatting** (P4, [backlog](backlog.md#make-generated-modules-biome-clean-or-exclude-them-from-formatting)). Why: `biome check --write` over a source directory breaks `gen:check` (F14).
