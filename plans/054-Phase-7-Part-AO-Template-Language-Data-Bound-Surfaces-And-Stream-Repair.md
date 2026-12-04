# Phase 7 Part AO: Template Language, Data-Bound Surfaces and Stream Repair

Depends on: plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) Task 1 (the 0.5.0 scope-extension decision; `register-0.5.0*.json`, `docs/migration-0.5.md` and `docs/adopters-0.5.md` exist from plan 043); plan [041](041-Phase-7-Part-AB-Request-Scope-And-0-4-1-Security-Hardening.md) (LF-18: the charging rules every new operator follows); plan [042](042-Phase-7-Part-AC-Release-0-4-1.md) (LF-36, `bench/stream-loop.bench.ts`); plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md) (LF-63: the stored-document stability rule); plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md) (LF-36: the pull form of `streamElements`). Followed by plans [055](055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md) and [056](056-Phase-7-Part-AQ-Release-0-5-0.md). Source: [`requests/synapta-0.4.0-requests.md`](requests/synapta-0.4.0-requests.md) LF-53, LF-54 and LF-58, and the backlog items "Give live filters a case-insensitive match" and "Draw `$ref` and fragment documents progressively in `streamElements`".

## Objectives

- Approve one design for the template-language additions, data-bound ephemeral surfaces and stream repair before any of them is built.
- Let a template sort, group and aggregate the rows it was given, at a cost the step budget bounds.
- Let a template and a browser-evaluated tree expression match text without regard to case.
- Let a template format a number or a date for the viewer's locale and give the same tree in every engine.
- Let a template package reuse components from a template library.
- Let an ephemeral surface bind to data the host resolves as the viewer, so the values never pass through the model.
- Tell the caller about an invalid streamed node at the chunk that closed it, not at the end.
- Draw reference-heavy and fragment-heavy streamed documents as they arrive.

## Expected Outcome

- `plans/evidence/054-template-data-stream-design.md` and an approved decision log fix the wire forms, the types, the charges, the limits and the spec text for every item below.
- A template ranks, groups and totals rows with `$sort`, `$groupBy`, `$min`, `$max` and `$count`. Each is typed at install, and a hostile input ends in `limit-exceeded` under the default budget.
- A filter box written with `when` finds "Ship the importer" for "ship", with no lowered copy of the text in the tree.
- `$formatNumber` and `$formatDate` read the locale from `context` and return the same string under Bun, the runner kit in Node `vm`, and QuickJS.
- A template package pins a template library by hash and uses its components. A swapped library is refused as a code library is.
- `ephemeralManifest({ sources })` declares what an agent's surface may read. The document binds a table to `data`, the host resolves the source as the viewer, and the rows appear without the model having written them.
- `push()` returns the errors of the nodes it dropped, with pointers into the document. The caller chooses to stop or to continue. `end()` returns what it returns today.
- A streamed node that holds a `$ref`, and a fragment, are drawn when they close.

This plan implements the template and agent-surface part of the work added to 0.5.0 in roadmap Phase 7. Every format change here is an optional addition under the existing `liveframe-template/1`, `liveframe-package/1`, `liveframe-manifest/1` and tree format ids: a document valid in 0.4.1 stays valid, which the stability rule of plan 043 requires, and a 0.4.x validator rejects the new forms fail-closed. If Task 1 finds a change that cannot stay additive, it goes back to the owner: the combined 0.5.0 allows no stored-document break against 0.4.1 (amended 2026-12-05). The library still ships no locale data and no message catalogs, and it still resolves no source: the host does. No version is bumped and nothing is published. Spec sections touched: §7.1 (determinism and `context`), §7.2 (element JSON and `streamElements`), §7.3 (package dependencies), §7.6 (templates), §8 (tree expressions), §10 (validation), §13 (generators and conformance).

### What the survey found (checked against `main` at `547a649`)

| Request claim | Found |
|---|---|
| The language has no aggregate (LF-53) | `$sum` exists (`src/template/expr/operators.ts:224-238`, `docs/templates.md:158-167`). This plan adds `$sort`, `$groupBy`, `$min`, `$max` and `$count`, and leaves `$sum` as it is. |
| `$contains` is case-sensitive | Confirmed (`src/template/expr/operators.ts:116-133`). Live filters are tree expressions, so the fix must also join `TREE_OPERATORS` (`src/validate/bindings.ts:14-21`). |
| No number or date formatting | Confirmed (`docs/templates.md:169-171`, `docs/localisation.md:3-5`, `:62-74`). |
| A template package cannot declare library dependencies (`docs/adopters-0.3.md:35`) | True, but that line does not say so. The code does: a template package cannot be a library (`src/pack/libraries.ts:40`), and `pack()` seals a template draft before it reads `libraries` (`src/pack/pack.ts:77-88`). |
| `ephemeralManifest` sets `sources: {}` (`src/sdk/elements.ts:294`) | Confirmed. |
| An undeclared source is `undeclared-source` (LF-54 acceptance) | No such error kind exists. A manifest that names an undeclared source is `unknown-name` at `/sources/<key>/source` (`src/formats/manifest.ts:420-422`); `src/errors.ts:25-26` has `undeclared-event` and `undeclared-action` only. Task 1 settles the kind. |
| An invalid streamed node is left out and its errors discarded (`src/sdk/stream.ts:555-556`, `:657-662`) | Confirmed. The stream also collects one error per node (`new Reject(1)`, `:546`). |
| The caller learns of it at `end()` (`:693-698`) | Confirmed. |
| A member after `children` stops progressive drawing (`:613-615`); `$ref` nodes draw at the end | Confirmed (`:613-615`, `:641-652`). |

## Rules for every task

1. **The four laws bound every design.** A new operator is a row in the closed operator table: no globals, no function values, counted work (spec §7.6 rule 4). A document never declares a source; the caller does, and the host resolves it as the viewer (law 4). Data reaches an expansion only after it passed the source's declared schema (law 2). Nothing runs author code in the browser (law 1).
2. **Charges follow plan 041.** `charge` already pays by size, at one step per 64 units (`src/template/expr/types.ts:50-54`); plan 041 (LF-18) corrects that rate and charges by output size. Every new operator calls that corrected `charge`, with no pricing scheme of its own, and every task that adds one adds a hostile-cost test. That test asserts the outcome (`limit-exceeded`) and the steps spent, never elapsed time. Wall time is a row in `bench/template.bench.ts`.
3. **Format chores.** Each addition changes its TS type and JSON Schema together, adds cases under `conformance/corpus/`, adds its rejections with a test each, and updates `generateTemplateSchema`, `generateElementsSchema` and `generateDigest` where the form is authorable there (`src/sdk/gen.ts:539`, `:1010`, `:1457`). `bun run gen:check` regenerates the checked fixtures in the same task.
4. **Register.** Each declaration or schema change has an `added` or `widened` entry in `scripts/release/api/register-0.5.0.json`. A task that needs `removed` or `changed` adds its heading to `docs/migration-0.5.md`, a CHANGELOG line and an adopter checklist in the same task.
5. **Shapes are proposals.** The shapes in Tasks 2 to 9 are what Task 1 puts to the owner. If the decision changes a shape, the affected task's criteria, files and tests are amended before it starts. A decline is a valid outcome: the decision log names who owns the problem and the task closes as declined.

## Handoffs from sibling plans

The sixteen plans of this family were drafted in parallel from one request document. These are the points the other plans' surveys raised that bear on this one. Settle each before the task it names starts. Where a sibling plan has changed since, its file wins and this list is amended.

- **Read the shape plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md) gave `push()`** before Task 8. If it returns an object, `errors` is a widening. If it returns a bare boolean, Task 8 is a `changed` entry with a migration heading. **Settled by plan 046 Task 1** (`decision-logs/2026-11-29-0216-incremental-acceptance-pull-stream-and-hydration.md`): `push(chunk): Result<{ readonly changed: boolean }>`, so `errors` is a widening.
- **Price every new operator with plan [041](041-Phase-7-Part-AB-Request-Scope-And-0-4-1-Security-Hardening.md)'s corrected `charge`** (rule already stated in this plan). `$sum` exists and is not added.
- **Add rows to `bench/stream-e2e.bench.ts`**, the end-to-end gate plan 046 Task 7 created (the guide's loop, `validatePatched` and the surface core; plan [042](042-Phase-7-Part-AC-Release-0-4-1.md)'s `bench/stream-loop.bench.ts` stays as the 0.4.1 loop's record, amended by plan 046 Task 10). Create no further stream bench.
- **A data-bound surface can bind a handle** once plan [051](051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md) (LF-37) lands. Task 6 treats a handle as one more source answer and adds no second data path.
- **Plan [055](055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md) builds on Task 7's bound schema and digest forms** for its strict-mode schema and digest by kind (LF-59). Keep the generators' options additive.
- **Template libraries rely on plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md)'s placement pin** (LF-19) to cover a whole dependency graph, and its stability rule keeps every format change here additive.
- **Registers and guides come from plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) Task 1.**

## Tasks

- [ ] Task 1: Design the template, data-bound surface and stream-repair additions, and record the decision
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/054-template-data-stream-design.md` states, for each item, the wire form, the static type rule, the charge, the limits, the error kinds with their pointers, and the spec text. It settles at least:
        1. **Operators.** The forms of `$sort`, `$groupBy`, `$min`, `$max` and `$count`. The sort order (numbers ascending, strings by code point, never `localeCompare`; stable; an optional key and direction). The order of groups (first seen). The result of `$min` and `$max` on an empty array. Whether `$count` is a predicate form or is declined in favour of `$len` over `$filter`.
        2. **Case-insensitive matching.** One form (a `$lower` operator, or a folding variant of `$contains`), its folding rule, and how that rule gives the same answer in every engine. It names the form as a member of `TREE_OPERATORS`.
        3. **Formatting.** How `$formatNumber` and `$formatDate` stay deterministic when `Intl` is not (`docs/localisation.md:66-74`). The proposal: the library applies locale records the app declares as data (separators, grouping, digits, month and day names, patterns), selected by `context.locale`; it never calls `Intl`. Dates format in UTC or with an explicit offset operand, because IANA zones need a time-zone database the library does not ship. The design says where the records are declared, what happens when `context.locale` has no record, and the bounds on a record.
        4. **Template libraries.** How a template package exports components, how a dependent pins it (`manifest.dependencies`, `{ id, version, hash }` as for code), how `$use` names an imported component, and how `TEMPLATE_LIMITS.components` and `useDepth` (`src/template/document.ts:100-106`) count across a graph.
        5. **Data-bound surfaces.** Whether the bound form is the template node grammar rendered by `renderTemplate`, as the request proposes, or element JSON with expression values. Who declares sources (the caller, never the document). The error kind for a source the manifest does not declare: a new `undeclared-source`, or today's `unknown-name`. What the model sees (schemas and paths, never rows).
        6. **Stream repair.** The shape `push()` returns on plan 046's pull form, the pointer rule for a dropped node, the bound on reported errors, the name and default of the stop-or-continue option, and proof that `end()` is unchanged.
        7. **Progressive references.** When a node holding a `$ref` may draw (its anchor has closed), how fragments draw, and whether a member after `children` still ends progressive drawing.
      - The design states that every change is additive under the existing format ids (plan 043, LF-63). A change that is not additive goes back to the owner: the combined 0.5.0 allows no stored-document break against 0.4.1, even one a `liveframe migrate` step could carry (amended 2026-12-05, [decision](../decision-logs/2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md)).
      - The decision log is written with `create-decision-log` and created only after the owner approves. It records each item as approved, changed or declined. For a declined item it names who owns the problem (for formatting, the host's sources, `docs/localisation.md` "Let the host format").
      - Every `file:line` in this plan is re-checked against the tree after plan 049. Tasks 2 to 9 are amended where a citation moved or an approach no longer fits, before Task 2 starts.
      - `docs/spec.md` §7.6 rule 4 is restated only if the decision changes its meaning; otherwise the spec changes in the task that ships each item.
    - Performance: the design gives each operator's charge as a formula of input and output size, and the worst render the default `limits.steps` then allows, measured with a throwaway script and recorded in the design note.
    - Code Quality: one design note and one decision log. No source change in this task.
    - Security: the design has a law table: per item, the law it touches and the rejection that holds it. It states that a document cannot widen its own sources and that locale records are validated data, not code.
  - Approach:
    - Skills to Use:
      - `create-decision-log` — the closed operator table grows, element JSON gains a data path, and the library takes on formatting it has refused until now.
      - `liveframe-execution` — routes to the format and SDK references.
      - `karpathy-guidelines` — surface assumptions; the smallest design that meets each acceptance bullet.
    - Library Documentation to Check Before Implementation:
      - none third-party. Read ECMA-262 `String.prototype.toLowerCase` (locale-independent, but tied to the engine's Unicode version) and ECMA-402's note that locale data is implementation-defined, and cite the editions in the design note.
    - Documentation Reviewed:
      - Request LF-53, LF-54, LF-58; `plans/backlog.md` "Give live filters a case-insensitive match" and "Draw `$ref` and fragment documents progressively in `streamElements`".
      - Spec §7.6 (rule 4 and "Rendering", `docs/spec.md:1098`, `:1129`), §7.2, §8, §14; `docs/templates.md:140-185`; `docs/localisation.md`.
      - `src/template/expr/operators.ts:51-62` (the `Eager` row), `src/template/expr/types.ts:9-16`, `:45-54` (`EXPR_LIMITS`, `tick`, and `charge`, which pays one step per 64 units until plan 041 corrects the rate), `src/template/expr/forms.ts:387-468` (`iterate`), `src/validate/bindings.ts:14-27`, `src/sdk/elements.ts:267-298`, `src/sdk/stream.ts:542-699`, `src/sdk/render.ts:135-220` (`StreamBuild`, `Placed.references`).
      - `decision-logs/2026-11-07-1200-template-widgets.md`, `decision-logs/2026-11-19-2034-agent-ui-additions-for-0-4-0.md`.
    - Options Considered:
      - Format with `Intl` and document the limit — rejected: LF-53's acceptance asks for the same tree in every engine, and ECMA-402 does not give that.
      - Ship CLDR data in the library — rejected as the proposal: it is megabytes of locale data in a library that "ships no formatter and no message catalogs" (`docs/localisation.md:3`), and it would need its own update cadence.
      - Decide each item in its own task — rejected: the operators, the bound form and the stream share one expression engine and one schema generator, so the shapes must agree first (plan 037 Task 1 did the same).
    - Chosen Approach:
      - One design note and one decision before any build, with the citation re-check in the same task because this plan was written against 0.4.0 code.
    - API Notes and Examples:
      ```json
      { "$sort": { "in": { "$path": "data.rows" }, "as": "row", "by": { "$path": "row.total" }, "order": "desc" } }
      { "$groupBy": { "in": { "$path": "data.rows" }, "as": "row", "key": { "$path": "row.status" } } }
      { "$contains": [{ "$lower": { "$path": "self.title" } }, { "$lower": { "$path": "local.q" } }] }
      { "$formatNumber": [{ "$path": "row.total" }, { "style": "decimal", "digits": 2 }] }
      ```
    - Files to Create/Edit:
      - `plans/evidence/054-template-data-stream-design.md`: new.
      - `decision-logs/<date>-template-language-data-bound-surfaces-and-stream-repair.md`: new, after approval.
      - This plan: Tasks 2 to 9, amended to the decision and the re-checked citations.
  - Test Cases to Write:
    - n/a — design task. The throwaway cost script is named in the design note with the command that runs it.

- [ ] Task 2: Add `$sort`, `$groupBy`, `$min`, `$max` and `$count` to the template language (LF-53)
  - Acceptance Criteria:
    - Functional:
      - Each operator is a row in the closed table with the form Task 1 fixed. `validateTemplate` types each one: the result of `$sort` is the input array's type, `$groupBy` returns an array of `{ key, items }` objects, `$min` and `$max` return the item type or nothing, `$count` returns an integer.
      - Rejections, each `invalid-prop` or `unknown-name` at the template pointer: a `$sort` key that is not a number or a string; mixed key types; a `$groupBy` key that is not a scalar; `$min` over an array that is not numbers; a bound name that reuses an existing name.
      - Sorting is stable and never calls `localeCompare`. The same template and inputs give byte-identical trees under `renderTemplate`, the runner kit and the QuickJS runner.
      - Every existing template fixture and corpus case renders the same tree.
      - Spec §7.6 lists the operators, their types and their charges. `docs/templates.md` updates the operator table and the operator count.
    - Performance: each operator charges by size under plan 041's rules; `$sort` pays for `n · ⌈log₂ n⌉` comparisons. A hostile-cost test per operator ends in `limit-exceeded` under default limits. `bench/template.bench.ts` gains a row for the worst render the default budget allows with each operator, and the existing rows do not regress.
    - Code Quality: eager operators go in `EAGER` (`src/template/expr/operators.ts:72`); forms that bind a name reuse `iterate`'s binder (`src/template/expr/forms.ts:387-468`) rather than a second copy. No new module.
    - Security: law 4 is untouched; the operators read only values already in scope. Spec §7.6 rule 4 holds: each has counted work and a capped result (`MAX_ITEMS`, `src/template/scope.ts:21`). The hostile-cost tests are the rejection proof.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the template reference.
      - `lean-build` — five rows in an existing table; no abstraction beyond them.
    - Library Documentation to Check Before Implementation:
      - none; read `src/template/expr/operators.ts`, `src/template/expr/forms.ts:387-468` and plan 041's LF-18 tasks for the charge helpers as shipped.
    - Documentation Reviewed:
      - Task 1's design; spec §7.6; `docs/templates.md:158-176`; `src/template/expr/operators.ts:224-238` (`$sum`, the model for an aggregate); `src/sdk/gen.ts:645-703` (`operatorOperands`).
    - Options Considered:
      - Add a second `$sum` form or rename it — rejected: `$sum` exists and stored templates use it.
      - Sort with the engine's default comparator on strings — rejected: it compares UTF-16 code units, and the design fixes code points so a ported renderer has one rule.
      - A general `$reduce` — rejected: it needs a function value, which rule 4 forbids, and its cost has no static bound.
    - Chosen Approach:
      - Closed, typed rows with size-based charges, as the request proposes.
    - API Notes and Examples:
      ```json
      { "$max": { "$map": { "in": { "$path": "data.rows" }, "as": "r", "value": { "$path": "r.total" } } } }
      { "$count": { "in": { "$path": "data.rows" }, "as": "r", "where": { "$eq": [{ "$path": "r.status" }, "open"] } } }
      ```
    - Files to Create/Edit:
      - `src/template/expr/operators.ts`, `src/template/expr/forms.ts`, `src/template/expr/types.ts`: the rows, the binding forms, a comparison charge.
      - `src/sdk/gen.ts`: `operatorOperands`; regenerate `src/__tests__/fixtures/widgets/template.schema.json`.
      - `conformance/corpus/template/`: valid and invalid cases per operator (new files only).
      - `bench/template.bench.ts`: worst-case rows.
      - `docs/spec.md` §7.6, `docs/templates.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json`.
      - `.agents/skills/liveframe-execution/references/` template reference (tentative — only if it lists operators).
  - Test Cases to Write:
    - `sort_orders_numbers_and_strings_by_code_point_and_is_stable`: fails if the comparator is locale-aware or unstable.
    - `group_by_keeps_first_seen_order`: fails if groups come out in key order.
    - `min_max_of_empty_array_is_absent`: fails if an empty array returns `Infinity` or throws.
    - `collection_operators_are_typed_at_install`: one rejection per operator; fails if `validateTemplate` accepts a wrong operand.
    - `hostile_sort_groupby_min_max_count_hit_limit_exceeded`: a 65,536-item input inside a loop; fails if any operator charges per call.
    - `collection_operators_render_identically_in_every_engine`: fails if the runner kit or QuickJS gives a different tree.
    - `existing_template_fixtures_render_the_same_tree`: fails if any existing fixture's tree changes.

- [ ] Task 3: Match text without regard to case in templates and tree expressions (LF-53; backlog "Give live filters a case-insensitive match")
  - Acceptance Criteria:
    - Functional:
      - The form Task 1 chose (the proposal: `$lower`) is in the template table and in `TREE_OPERATORS`, so `when` and `bind` may use it in a tree, in a template and in element JSON.
      - A `when` of `{ "$contains": [{ "$lower": … }, { "$lower": { "$path": "local.q" } }] }` shows "Ship the importer" for `q = "ship"` in both adapters, with no host round trip.
      - The folding rule is the one the design fixed, and a table of test strings (ASCII, Latin-1, `İ`, `ß`, a surrogate pair) gives the same result under Bun, Node `vm`, QuickJS and each browser the suites run.
      - The catalog digest and the elements schema list the operator. The backlog item is closed.
      - Spec §8 lists the operator in the tree-expression table and gives the folding rule.
    - Performance: the operator charges by input length. The tree-expression fuel of 256 steps (`src/surface/bindings.ts:14`) still bounds one evaluation. `bench/validator.bench.ts` and the selection bench do not regress.
    - Code Quality: one row and one set member; `src/surface/bindings.ts` compiles tree expressions through `compileExpression` (`:81`), so no renderer code changes. The count of tree operators in the docs is updated in every place that states it.
    - Security: law 1: the operator is data the renderer evaluates under the existing restriction (`TREE_EXPRESSION`, `src/validate/bindings.ts:27`). A 0.4.x validator rejects a tree that uses it, fail-closed, which a corpus case records.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the formats and renderer references.
      - `surgical-patch` — a table row, with the cross-engine test first.
    - Library Documentation to Check Before Implementation:
      - none third-party; the folding rule and its ECMA-262 citation come from Task 1.
    - Documentation Reviewed:
      - `src/validate/bindings.ts:14-27`; `src/surface/bindings.ts:77-81`; `src/sdk/gen.ts:493-519` (`treeExpressionDefs`), `:1384-1414` (`digestExpressions`); `plans/evidence/039-impact-analysis.md` F7; `docs/sdk.md` (the live-filter example).
    - Options Considered:
      - A third operand on `$contains` — rejected as the proposal: it changes an existing operand list, and `$lower` also serves `$eq` and `$sort` keys.
      - Record in the digest that no folding exists — rejected: the backlog item was raised to P2 because the filter-box complaint is the usual one.
    - Chosen Approach:
      - One folding operator shared by the template and tree tables.
    - API Notes and Examples:
      ```json
      { "kind": "row", "when": { "$contains": [{ "$lower": { "$path": "self.title" } }, { "$lower": { "$path": "local.q" } }] } }
      ```
    - Files to Create/Edit:
      - `src/template/expr/operators.ts`, `src/validate/bindings.ts`: the row and the set member.
      - `src/sdk/gen.ts`: tree-expression schema, template schema and digest; regenerate the checked schema and digest fixtures (the starter digest's `--budget 24000` and the proof digest's `--budget 20000` in `package.json` are raised only if the new line needs it, with the new size in the task notes).
      - `src/conformance/` renderer cases shared by `/conformance/react` and `/conformance/dom`: a case-insensitive live filter.
      - `conformance/corpus/ui-tree/`, `conformance/corpus/template/`, `conformance/corpus/elements/`: new cases.
      - `docs/spec.md` §8 and §7.6, `docs/templates.md`, `docs/sdk.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json`, `plans/backlog.md` (close the item).
  - Test Cases to Write:
    - `lower_folds_the_same_in_every_engine`: the string table; fails if an engine's result differs from the recorded one.
    - `live_filter_ignores_case_without_a_host_intent` (renderer suites, both adapters): fails if the row stays hidden or an intent is emitted.
    - `tree_with_lower_is_rejected_by_the_0_4_validator_shape`: a corpus case; fails if an unknown tree operator is accepted.
    - `digest_and_schemas_list_lower` (`gen:check` drift): fails if a generator omits the operator.

- [ ] Task 4: Format numbers and dates deterministically from `context` (LF-53)
  - Acceptance Criteria:
    - Functional:
      - `$formatNumber` and `$formatDate` take a value and a closed options object, read the locale from `context.locale`, and apply the locale record the app declared, as Task 1 fixed. They never call `Intl`, `toLocaleString` or `Date` parsing of free text.
      - Install rejections: an option outside the closed set; a manifest whose `context` schema has no `locale` when a template formats; a value that is not a number, or not the date form the design fixed.
      - Render outcomes: a locale with no record falls back as the design says, or is a typed error at the template pointer; a non-finite number is `invalid-prop`.
      - A template renders the same tree in every engine for a fixed locale: one fixture per shipped test locale, compared byte for byte under Bun, the runner kit in Node `vm` and QuickJS.
      - `docs/localisation.md` says when to use the operators and when the host should still format (IANA zones, plurals, messages). Spec §7.1 and §7.6 state the determinism rule for them. `docs/templates.md` drops "no locale formatting" from its list.
      - If the owner declines this item, the task closes as declined and `docs/localisation.md` keeps "Let the host format" as the answer, with the decision log linked.
    - Performance: each call charges by output length. A hostile-cost test formats inside a loop and ends in `limit-exceeded`. `bench/template.bench.ts` records one formatted-table row.
    - Code Quality: one module for the pure formatting arithmetic, host-API-free and covered by the portability scan. Locale records are a validated document with a JSON Schema and a TS type from one source. The library ships no locale data beyond test fixtures.
    - Security: law 2: a locale record is data, validated and bounded before any template reads it; a record cannot carry markup or a pattern the formatter interprets as code. Law 3 is untouched. `renderKey` already hashes `context`, so a locale change changes the key.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — formats and the template reference.
      - `typescript-advanced-types` — only if the options type is derived from the schema.
    - Library Documentation to Check Before Implementation:
      - none third-party. The task uses no `Intl` API; the test fixtures' expected strings are written by hand from CLDR's published patterns, with the CLDR version cited in the fixture.
    - Documentation Reviewed:
      - Task 1's design; `docs/localisation.md:8-74`; spec §7.1; `docs/adopters-0.3.md:71` (L1); `src/template/expr/operators.ts:208-223` (`$round`, the existing deterministic rounding).
    - Options Considered:
      - Call `Intl` in the host and pin one runtime — rejected: it breaks the cross-engine acceptance and a `renderKey` cache shared between runtimes.
      - Ship CLDR — rejected in Task 1.
      - Keep formatting only in sources — the fallback if the owner declines; it stays documented either way.
    - Chosen Approach:
      - Pure arithmetic over app-declared locale records, selected by `context.locale`.
    - API Notes and Examples:
      ```json
      { "$formatDate": [{ "$path": "row.due" }, { "date": "medium" }] }
      ```
    - Files to Create/Edit:
      - `src/template/format.ts` (new, tentative name): number and date formatting over a locale record.
      - `src/template/expr/operators.ts`: the two rows.
      - The document that declares locale records, with its schema under `schemas/` and its validator (tentative — the home is Task 1's decision).
      - `src/sdk/gen.ts`: template schema operands; regenerate fixtures.
      - `conformance/corpus/template/`: valid, invalid and per-locale cases.
      - `src/__tests__/template-expr.test.ts`, `src/__tests__/template-render.test.ts`, `packages/runner-quickjs/src/__tests__/engine.test.ts`.
      - `docs/spec.md` §7.1 and §7.6, `docs/localisation.md`, `docs/templates.md`, `docs/formats.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `format_number_and_date_match_the_fixture_in_every_engine`: fails if any engine's string differs.
    - `format_operators_never_reach_intl`: runs with `Intl` removed from the global; fails if the formatter needs it.
    - `format_rejects_unknown_options_and_missing_locale_at_install`: fails if `validateTemplate` accepts either.
    - `format_with_unknown_locale_follows_the_declared_fallback`: fails if it throws untyped or picks a runtime default.
    - `hostile_format_loop_hits_limit_exceeded`: fails if formatting is charged per call.
    - `locale_record_is_validated_and_bounded`: fails if an oversized or malformed record installs.

- [ ] Task 5: Let a template package depend on template libraries (LF-53)
  - Acceptance Criteria:
    - Functional:
      - A template package may list `manifest.exports` (component names) and so be a library. A template package may list `manifest.dependencies` pins and `$use` a component its library exports, in the form Task 1 fixed.
      - `pack()` checks a template draft against the supplied `libraries` and records the pins. `verifyPackage` checks each pin as it does for code: `not-found`, `hash-mismatch`, a name the library does not export, a graph deeper than the limit (`src/pack/verify.ts:87-129`).
      - Rejections with a test each: a template that depends on a code library, and a code package that depends on a template library, unless the design allows one; a `$use` cycle across packages; a component count or `$use` depth over `TEMPLATE_LIMITS` across the graph; an imported component that reads anything but its own params.
      - `loadPlacement`, `templateRunner()`, the reference runners, the runner kit, the QuickJS runner, `createPreview`, `createAuthoring`, the MCP `pack_draft` and `checkPackages` all render a dependent template package. Trees are byte-identical across runners.
      - A template package with no dependencies has the same hash as today.
      - Spec §7.3 and §7.6 describe template libraries. `docs/packages.md` and `docs/templates.md` show one.
    - Performance: a library's components compile once per package object, as templates do today (`docs/templates.md:181-186`). `bench/pack-libraries.bench.ts` gains a template-library row; `bench/template.bench.ts` does not regress.
    - Code Quality: the graph walk is the existing one in `src/pack/libraries.ts` and `src/pack/verify.ts`, not a second walk. The QuickJS runner keeps using the shared walk if the backlog item "Share the library-graph walk between the core and the QuickJS runner" has landed; otherwise this task says which copy it extended.
    - Security: content addressing holds: a swapped library fails `hash-mismatch` before any expansion, and with plan 043's placement pin (LF-19) a placement can pin the whole graph. A library component sees only its params, so a dependent cannot read another widget's scope. The expanded node count is bounded while emitting under plan 041's LF-18 rules, across the graph.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the packages and storage references.
      - `lean-build` — reuse the code-library path.
    - Library Documentation to Check Before Implementation:
      - none; read `src/pack/libraries.ts`, `src/pack/pack.ts:37-105`, `src/pack/verify.ts:87-129`, `src/template/document.ts` (`$use` resolution and `TEMPLATE_LIMITS`).
    - Documentation Reviewed:
      - Task 1's design; spec §7.3 (dependencies), §7.6; `docs/packages.md:426`; `docs/adopters-0.3.md:43` (W6a); plan 030 (content-addressed dependencies); plan 043 (LF-19).
    - Options Considered:
      - Inline library components at pack time — rejected: a fix to the library would not reach its dependents, which is the reason libraries exist (W6a), and the hash would hide the dependency.
      - A separate template-library format — rejected: `liveframe-package/1` already carries `exports` and `dependencies`, and a new format id breaks the stability rule's simplest path.
    - Chosen Approach:
      - The code-library mechanism with a template body: pins by hash, exports by name.
    - API Notes and Examples:
      ```json
      { "$use": "acme.rows/TaskRow", "params": { "task": { "$path": "task" } } }
      ```
    - Files to Create/Edit:
      - `src/pack/libraries.ts` (`:40`, the rejection), `src/pack/pack.ts`, `src/pack/verify.ts`, `src/pack/check.ts`.
      - `src/template/document.ts`, `src/template/render.ts`: resolve and compile imported components; graph limits.
      - `src/preview/` (`templateRunner` and the reference runners), `src/runner-kit/`, `packages/runner-quickjs/src/`: pass libraries to the template path.
      - `src/sdk/gen.ts`: `$use` names with a library prefix when libraries are given (tentative — depends on the `$use` form).
      - `conformance/corpus/package/`, `conformance/corpus/template/`: new cases; `conformance/hash/` gains a vector for a dependent template package (new file only).
      - `bench/pack-libraries.bench.ts`.
      - `docs/spec.md` §7.3 and §7.6, `docs/packages.md`, `docs/templates.md`, `docs/mcp.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `template_package_uses_a_template_library_component`: fails if `$use` of an exported component does not render.
    - `swapped_template_library_is_hash_mismatch_before_expansion`: fails if a different library under the same pin renders.
    - `template_library_graph_limits_are_enforced`: cycle, depth and component count; fails if any passes.
    - `mixed_code_and_template_dependency_is_refused` (or accepted, per the design): fails on the opposite outcome.
    - `dependent_template_renders_identically_in_every_runner` (`runnerSuite`): fails if a runner cannot load the graph.
    - `template_package_without_dependencies_keeps_its_hash`: fails if an existing hash vector changes.

- [ ] Task 6: Let an ephemeral manifest declare sources, and a surface document bind to `data` (LF-54)
  - Acceptance Criteria:
    - Functional:
      - `ephemeralManifest({ sources })` returns a manifest whose `sources` are the caller's. The manifest is checked against the capabilities as every manifest is, so a source the capabilities do not declare is refused at install.
      - A surface document may hold expressions over `data`, in the bound form Task 1 fixed, and is rendered through the template engine with the ephemeral manifest. A plain element JSON document renders exactly as today through `renderElements`.
      - A document that reads a source the manifest does not declare fails with the kind Task 1 fixed (`undeclared-source`, at the pointer of the read), and nothing is rendered. A document can never add or change a source: there is no field for it, and a test proves an attempt is `invalid-document`.
      - The host resolves the sources with `bindSources` and its own resolver, as the viewer, exactly as for an installed widget. The library resolves nothing.
      - A surface that binds a table to a source draws rows that appear nowhere in the document text.
      - Spec §7.2 describes data-bound ephemeral surfaces and says the caller declares sources. `docs/sdk.md` has a worked example with a host resolver.
    - Performance: a bound document pays the template engine's cost (`renderTemplate`, about 2.1 µs per node as recorded for plan 028) and the same step budget. `bench/template.bench.ts` gains a bound-surface row. `renderElements` for a plain document does not regress in `bench/render.bench.ts`.
    - Code Quality: one engine. The bound form reuses `renderTemplate` and `validateTemplate`; no second expression evaluator and no second document checker. `ephemeralManifest` gains one optional field.
    - Security: law 4: the document names data, the host decides who may read it; a source runs as the viewer and never as the agent that wrote the document. Law 2: resolved data is checked against the source's declared result schema before expansion, and a failed or pending source follows the existing outcome envelope. The model receives schemas and paths only; a test asserts no generator output contains a row value.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the SDK and host references.
      - `lean-build` — reuse the template path.
    - Library Documentation to Check Before Implementation:
      - none; read `src/sdk/elements.ts:267-298`, `src/template/render.ts:498-533`, `src/formats/manifest.ts:404-430` (`bindSources`).
    - Documentation Reviewed:
      - Task 1's design; request LF-54; spec §7.2, §7.6, §7.7; `docs/sdk.md` (element JSON); `decision-logs/2026-11-19-2034-agent-ui-additions-for-0-4-0.md` (the caller owns `local`; the same rule for sources).
    - Options Considered:
      - Let the document carry its own `sources` block — rejected: the author of the document is a model, and a model must not choose what a viewer's session reads (law 4).
      - Teach `renderElements` its own `$path` evaluation — rejected: two evaluators must then agree for ever, and plan 036's parity work exists because three already had to.
      - Have the host substitute values into the JSON before rendering — rejected: that is the literal-copy path with the host doing the copying; the tree could not be re-rendered when data changes.
    - Chosen Approach:
      - The request's own framing: a data-bound ephemeral surface is a template document rendered against a caller-built manifest.
    - API Notes and Examples:
      ```ts
      const manifest = ephemeralManifest({
        catalogId: catalog.id,
        actions: [],
        sources: { rows: { source: "sales.byRegion", params: {} } },
      });
      const calls = bindSources(manifest, capabilities, { context });
      const data = await resolveAsViewer(calls.value, viewer); // the app's resolver
      const tree = renderBound(document, { data, context }, { validator, surfaceId, revision }); // name is Task 1's
      ```
    - Files to Create/Edit:
      - `src/sdk/elements.ts`: `ephemeralManifest({ sources })`; the bound render entry point (tentative name and home — `/sdk` or `/template`, per Task 1).
      - `src/template/document.ts`, `src/template/render.ts`: accept the bound form if it differs from a template document.
      - `src/errors.ts`: the `undeclared-source` kind, if the design adds it (additive).
      - `conformance/corpus/elements/`, `conformance/corpus/manifest/`: new cases.
      - `src/__tests__/sdk-elements.test.ts`, `src/__tests__/elements-bindings.test.ts`.
      - `examples/demo-host/`: one bound ephemeral surface (tentative — only if the demo's agent page exists after plan 049).
      - `docs/spec.md` §7.2, `docs/sdk.md`, `docs/security.md` (who resolves, what the model sees), `docs/adopters-0.5.md`, `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `bound_surface_draws_rows_the_document_never_held`: fails if the tree's rows are not the resolver's.
    - `document_reading_an_undeclared_source_is_refused`: fails if the read renders or returns another kind.
    - `document_cannot_declare_or_widen_sources`: fails if a `sources` member in the document is accepted.
    - `ephemeral_manifest_with_an_unknown_capability_source_is_refused`: fails if the manifest installs.
    - `bound_data_is_checked_against_the_source_schema_before_expansion`: fails if malformed data reaches a prop.
    - `plain_element_json_renders_byte_identically`: fails if any existing elements fixture changes.

- [ ] Task 7: Stream a data-bound document, and emit the bound form from the generators (LF-54)
  - Acceptance Criteria:
    - Functional:
      - A streamed surface that binds a table to a source draws rows the model never emitted: the stream (plan 046's pull form) accepts the bound form, and each tree it builds holds the bound nodes that have closed, expanded over the `data` the caller supplied.
      - `end()` returns what the non-streamed bound render of Task 6 returns for the whole text.
      - `generateElementsSchema`, `generateTemplateSchema` and `generateDigest` emit the bound form when given the ephemeral manifest's sources: `$path` values enumerate the declared `data` paths from the capabilities' result schemas (`knownPaths`, `src/sdk/gen.ts:729-746`), and nothing in the output is a row value.
      - `liveframe gen` takes the sources through its existing `--manifest` and `--capabilities` flags, with `--check` drift tests for each generated form. The MCP `generated_types` returns the bound schema.
    - Performance: `bench/stream-e2e.bench.ts` (plan 046's gate) gains a bound-document row inside the same end-to-end budget. No new bench file. `bench/stream-elements.bench.ts`'s ratio gate still passes.
    - Code Quality: the stream calls the same expansion Task 6 uses; the reader in `src/sdk/stream.ts:121-521` does not change. Generator code for paths is shared with the template schema, not copied.
    - Security: law 2: every streamed tree is validated as today. Law 4: the stream receives `data` from the caller and resolves nothing. A source that changes mid-stream is the host's to handle: the docs say to resolve once per stream or restart it.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the SDK reference.
      - `safe-refactor` — only if the stream's build hooks (`StreamBuild`, `src/sdk/render.ts:137-163`) must take an expansion step.
    - Library Documentation to Check Before Implementation:
      - none; read `src/sdk/stream.ts:542-699` as changed by plan 046, and `src/sdk/gen.ts:539-614`, `:1010-1130`.
    - Documentation Reviewed:
      - Task 1's design; plan 046 (the pull form and append patches); plan 042 (`bench/stream-loop.bench.ts`, `plans/evidence/042-stream-loop-baseline.md`); `docs/sdk.md` "Draw agent JSON while it streams".
    - Options Considered:
      - Draw bound nodes only at `end()` — rejected: the acceptance is a streamed surface, and a table is usually the last and largest node.
      - A second stream type for bound documents — rejected unless Task 1 finds the two grammars cannot share a reader; one `streamElements` with an optional `data` keeps one loop for hosts.
    - Chosen Approach:
      - Expand each closed bound node through the template engine inside the existing stream.
    - API Notes and Examples:
      ```sh
      liveframe gen catalog.json --elements-schema --manifest ephemeral.manifest.json --capabilities capabilities.json --out elements.schema.json --check
      ```
    - Files to Create/Edit:
      - `src/sdk/stream.ts`, `src/sdk/render.ts`: bound nodes in the stream.
      - `src/sdk/gen.ts`, `src/cli/liveframe.ts` (tentative — flags), `src/cli/mcp.ts`: the bound schema and digest.
      - `package.json` `gen:check`: one new checked fixture per generated form; the fixtures under `src/__tests__/fixtures/widgets/`.
      - `bench/stream-e2e.bench.ts`.
      - `src/__tests__/sdk-stream.test.ts`, `src/__tests__/sdk-digest.test.ts`.
      - `docs/sdk.md`, `docs/mcp.md`, `docs/spec.md` §7.2 and §13, `docs/adopters-0.5.md`, `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `streamed_bound_table_draws_resolver_rows_before_end`: fails if rows appear only at `end()` or come from the text.
    - `bound_stream_end_equals_the_whole_text_render`: fails if the two results differ.
    - `generators_emit_the_bound_form_and_no_row_values`: fails if a generated schema or digest contains fixture row data or omits `data` paths.
    - `bound_schema_fixtures_do_not_drift` (`gen:check`): fails when a generator changes without its fixture.

- [ ] Task 8: Report dropped nodes from `push()` and let the caller stop or continue (LF-58)
  - Acceptance Criteria:
    - Functional:
      - `push()` returns, with whatever plan 046's pull form already returns, the errors of the nodes that chunk dropped. Each error has the kind and the JSON pointer `renderElements` would give for the same node in the whole document, and the `nodeId` where one exists.
      - A stream with one bad node reports it at the chunk that closed the node, and the final result is unchanged: `end()` returns exactly what it returns today for the same text.
      - A policy option chooses between stopping at the first error (the stream returns the failure from then on, as it does for malformed JSON) and continuing while reporting. The default is the one Task 1 fixed.
      - Errors are bounded by `maxErrors` over the whole stream, with the bound marker `renderElements` uses.
      - A node dropped by the build (`build.open`, `build.whole`, `src/sdk/stream.ts:603-608`, `:632-638`) reports the validator's errors, not only conversion errors.
      - Spec §7.2 and `docs/sdk.md` describe the report and show a loop that feeds an error back to the model mid-generation.
    - Performance: the reporting path adds no work for a valid document. `bench/stream-e2e.bench.ts` stays inside the budgets plan 046 gates, and `bench/stream-elements.bench.ts`'s ratio gate still passes.
    - Code Quality: the errors come from the `Reject` and the build the stream already runs; `checked()` (`:657-662`) returns them instead of clearing them. The stream's `Reject(1)` bound (`:546`) is replaced by the caller's `maxErrors`. No second validation pass.
    - Security: law 2: a dropped node is still never drawn; reporting does not relax any check. Error text follows the existing error format and carries no input values beyond what `renderElements` errors carry today.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the SDK reference.
      - `surgical-patch` — the errors exist and are thrown away; return them.
    - Library Documentation to Check Before Implementation:
      - none; read `src/sdk/stream.ts:542-699` and `src/sdk/render.ts:135-220` as they stand after plan 046.
    - Documentation Reviewed:
      - Task 1's design; request LF-58; spec §7.2; `docs/adopters-0.3.md` W2b; `src/sdk/stream.ts:555-556`, `:657-662`, `:693-698`.
    - Options Considered:
      - A callback option (`onError`) — rejected as the proposal: the request asks for the return value, and a pull-form stream already hands the caller one object per chunk.
      - Re-run `renderElements` on the partial text to find errors — rejected: quadratic, which LF-36 exists to remove.
    - Chosen Approach:
      - Return what the stream already computed, under a policy flag.
    - API Notes and Examples:
      ```ts
      const stream = streamElements({ validator, surfaceId, onInvalid: "continue" }); // option name is Task 1's
      const step = stream.push(chunk);
      if (step.errors?.length) tellTheModel(step.errors); // pointers into the document so far
      ```
    - Files to Create/Edit:
      - `src/sdk/stream.ts`: the report, the policy, the error bound.
      - `src/sdk/render.ts`: expose a dropped node's build errors from `StreamBuild` (tentative — only if `open` and `whole` do not already return them).
      - `src/__tests__/sdk-stream.test.ts`; `conformance/corpus/elements/` (a streamed-error case, if the corpus runner covers streams after plan 046).
      - `docs/spec.md` §7.2, `docs/sdk.md`, `docs/adopters-0.5.md`, `docs/migration-0.5.md` (only if the return type changes rather than widens), `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `bad_node_is_reported_at_the_chunk_that_closed_it`: 4-character chunks; fails if the error arrives later or at `end()` only.
    - `reported_pointer_and_kind_match_render_elements`: fails if a streamed error differs from the whole-document error for the same node.
    - `end_result_is_unchanged_by_reporting`: differential over the elements corpus; fails if `end()` differs from today's result.
    - `stop_policy_ends_the_stream_at_the_first_error`; `continue_policy_keeps_drawing_valid_nodes`: fail on the opposite behaviour.
    - `stream_errors_are_bounded_by_max_errors`: fails if a document of bad nodes returns more than the bound.
    - `build_rejections_are_reported_too`: a node with a valid shape and an invalid prop; fails if only conversion errors are returned.

- [ ] Task 9: Draw `$ref` and fragment documents progressively (LF-58; backlog "Draw `$ref` and fragment documents progressively in `streamElements`")
  - Acceptance Criteria:
    - Functional:
      - A node that holds a `$ref` is drawn when it closes if its anchor has already closed. A forward reference is drawn when its anchor closes. A reference that never resolves is `not-found` at `end()`, as today.
      - A fragment's children are drawn as they close.
      - A member after `children` follows the rule Task 1 fixed: either the stream recovers the shell, or progressive drawing still ends there and `push()` says so through Task 8's report.
      - Every tree the stream returns is valid, and `end()` equals `renderElements` for the whole text, including documents that mix references, fragments and late members.
      - The backlog item is closed. Its second part (finding element objects by bracket matching) is done only if `bench/stream-elements.bench.ts` shows the margin Task 1 set as worth it; otherwise it stays in the backlog with the measured ratio.
      - Spec §7.2 and the `streamElements` doc comment (`src/sdk/stream.ts:701-717`) state the new drawing rules.
    - Performance: `bench/stream-elements.bench.ts` keeps its ratio gate against `renderElements` (3× today). `bench/stream-e2e.bench.ts` gains a reference-heavy and a fragment-heavy row inside the budget plan 046 gates.
    - Code Quality: reference resolution reuses the build's reference list (`src/sdk/render.ts:281`, `:476-490`) rather than a second resolver. The `Placed.references` flag (`:135`) is replaced by what the stream needs to know: which anchors a placed node still waits for.
    - Security: law 2: a node is drawn only once its references resolve to an anchor in the same tree, so no tree ever carries a dangling id. The incremental validation of plan 046 (LF-35) still sees every drawn node.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the SDK reference.
      - `safe-refactor` — the stream's hold-back logic changes shape; bracket the change with the differential test.
    - Library Documentation to Check Before Implementation:
      - none; read `src/sdk/stream.ts:597-652`, `src/sdk/render.ts:163-220`, `:418-490`.
    - Documentation Reviewed:
      - Task 1's design; `plans/backlog.md` "Draw `$ref` and fragment documents progressively in `streamElements`"; plan 028 Task 7; `plans/evidence/022-node-reference-design.md` (anchors and post-walk `not-found`).
    - Options Considered:
      - Draw a referencing node at once with an empty reference and patch it later — rejected: the tree would be invalid between the two frames (a missing required relation prop), which law 2 forbids.
      - Leave references to `end()` and only fix fragments — rejected: the backlog item was raised with LF-58 because a reference-heavy document shows nothing until the end.
    - Chosen Approach:
      - Hold a node only while an anchor it names is still open or unseen; release it the moment that anchor closes.
    - API Notes and Examples:
      ```json
      { "kind": "stack", "children": [
        { "kind": "hint", "$anchor": "help", "props": { "text": "Use your work email." } },
        { "kind": "textField", "props": { "label": "Email", "describedBy": { "$ref": "help" } } }
      ] }
      ```
      The `textField` draws when it closes, because `help` closed before it.
    - Files to Create/Edit:
      - `src/sdk/stream.ts`, `src/sdk/render.ts`: per-node pending anchors; fragment children; the late-member rule.
      - `src/__tests__/sdk-stream.test.ts`; `bench/stream-e2e.bench.ts`, `bench/stream-elements.bench.ts` (rows only).
      - `docs/spec.md` §7.2, `docs/sdk.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, `plans/backlog.md` (close or re-scope the item).
  - Test Cases to Write:
    - `backward_reference_draws_when_its_node_closes`: fails if the node waits for `end()`.
    - `forward_reference_draws_when_its_anchor_closes`: fails if it draws earlier (an invalid tree) or only at `end()`.
    - `fragment_children_draw_as_they_close`: fails if a fragment holds its children back.
    - `every_streamed_tree_validates_with_references_and_fragments`: fuzzed chunk sizes over the elements corpus; fails on any invalid intermediate tree.
    - `stream_end_equals_render_elements_for_reference_and_fragment_documents`: fails if the final results differ.
    - `unresolved_reference_is_not_found_at_end`: fails if the error kind or pointer changes.

- [ ] Task 10: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional: `plans/evidence/054-impact-analysis.md` records each of the twelve impact areas, or `None — <reason>`. Findings go to the owner in one table with a recommended disposition; `execute` findings become tasks above this one, `backlog` findings go to `plans/backlog.md` and Further Actions.
    - Performance: the sweep lists the template, stream-e2e and stream-elements bench rows before and after, and the worst render the default step budget allows with the new operators.
    - Code Quality: the sweep checks that every register entry has a changelog line, that no existing corpus expectation or hash vector changed, and that every format change is additive under the stability rule of plan 043.
    - Security: the sweep states, per addition, the law it touches and the rejection test that holds it, including the claim that a document cannot widen its sources and that no generator output holds row data.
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
      - One sweep after Task 9, including the MCP tools (`src/cli/mcp.ts`), the demo host and the QuickJS runner as agent-authoring, example and engine surfaces.
    - API Notes and Examples:
      ```bash
      bun run check && bun run bench && bun run demo:test && bun run guide:test
      ```
    - Files to Create/Edit:
      - `plans/evidence/054-impact-analysis.md`; `plans/backlog.md`; `roadmap.md` §3; this plan's Compromises Made and Further Actions.
  - Test Cases to Write:
    - none new.

## Verification (whole plan)

- `bun run check`
- `bun run bench` (includes `bench/template.bench.ts`, `bench/stream-elements.bench.ts`, `bench/pack-libraries.bench.ts`, `bench/stream-loop.bench.ts` and `bench/stream-e2e.bench.ts`)
- `bun test --conditions liveframe:source ./src/__tests__/template-expr.test.ts ./src/__tests__/template-render.test.ts ./src/__tests__/template-package.test.ts ./src/__tests__/sdk-elements.test.ts ./src/__tests__/sdk-stream.test.ts ./src/__tests__/sdk-digest.test.ts ./src/__tests__/corpus.test.ts ./packages/runner-quickjs/src/__tests__/engine.test.ts`
- `LIVEFRAME_BROWSER=webkit bun run test` and `LIVEFRAME_BROWSER=firefox bun run test` (the case-insensitive filter in both adapters)
- `bun run demo:test` and `bun run guide:test`
- `bun run release:gate`

## Compromises Made

- To be filled after tasks are completed and tests pass.

## Further Actions

- To be filled after task completion with improvements, rationale, and priority.
