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
- A template ranks, groups and totals rows with `$sort`, `$groupBy`, `$min` and `$max`, and counts with `$len` over `$filter` (`$count` declined by Task 1). Each is typed at install, and a hostile input ends in `limit-exceeded` under the default budget.
- A filter box written with `when` finds "Ship the importer" for "ship", with no lowered copy of the text in the tree.
- `$formatNumber` and `$formatDate` apply a locale record the host answers for `context.locale` through a source (Task 1), and return the same string under Bun, the runner kit in Node `vm`, and QuickJS.
- A template package pins a template library by hash and uses its components. A swapped library is refused as a code library is.
- `ephemeralManifest({ sources })` declares what an agent's surface may read. The document binds a table to `data`, the host resolves the source as the viewer, and the rows appear without the model having written them.
- `push()` returns the errors of the nodes it dropped, with pointers into the document. The caller chooses to stop or to continue. `end()` returns what it returns today.
- A streamed node that holds a `$ref`, and a fragment, are drawn when they close.

This plan implements the template and agent-surface part of the work added to 0.5.0 in roadmap Phase 7. Every format change here is an optional addition under the existing `liveframe-template/1`, `liveframe-package/1`, `liveframe-manifest/1` and tree format ids: a document valid in 0.4.1 stays valid, which the stability rule of plan 043 requires, and a 0.4.x validator rejects the new forms fail-closed. If Task 1 finds a change that cannot stay additive, it goes back to the owner: the combined 0.5.0 allows no stored-document break against 0.4.1 (amended 2026-12-05). The library still ships no locale data and no message catalogs, and it still resolves no source: the host does. No version is bumped and nothing is published. Spec sections touched: §7.1 (determinism and `context`), §7.2 (element JSON and `streamElements`), §7.3 (package dependencies), §7.6 (templates), §8 (tree expressions), §10 (validation), §13 (generators and conformance).

### What the survey found (checked against `main` at `547a649`; citations re-checked at `9bf6528` by Task 1)

| Request claim | Found |
|---|---|
| The language has no aggregate (LF-53) | `$sum` exists (`src/template/expr/operators.ts:257-271`, `docs/templates.md:159-168`). This plan adds `$sort`, `$groupBy`, `$min` and `$max` (`$count` declined by Task 1), and leaves `$sum` as it is. |
| `$contains` is case-sensitive | Confirmed (`src/template/expr/operators.ts:131-153`). Live filters are tree expressions, so the fix must also join `TREE_OPERATORS` (`src/validate/bindings.ts:14-21`). |
| No number or date formatting | Confirmed (`docs/templates.md:178-180`, `docs/localisation.md:3-5`, `:63-75`). |
| A template package cannot declare library dependencies (`docs/adopters-0.3.md:43`) | True, but that line does not say so. The code does: a template package cannot be a library (`src/pack/libraries.ts:40`), and `pack()` seals a template draft before it reads `libraries` (`src/pack/pack.ts:77-111`). |
| `ephemeralManifest` sets `sources: {}` (`src/sdk/elements.ts:298`) | Confirmed. |
| An undeclared source is `undeclared-source` (LF-54 acceptance) | No such error kind exists. A manifest that names an undeclared source is `unknown-name` at `/sources/<key>/source` (`src/formats/manifest.ts:285`); `src/errors.ts:25-26` has `undeclared-event` and `undeclared-action` only. Task 1 settles the kind: `unknown-name` at the `$path`, with no new kind. |
| An invalid streamed node is left out and its errors discarded (`src/sdk/stream.ts:640-643`, `:694-700`) | Confirmed. The stream also collects one error per node (`new Reject(1)`, `:567`). |
| The caller learns of it at `end()` (`:613-618`, `:750-755`) | Confirmed. |
| A member after `children` stops progressive drawing (`:650-652`); `$ref` nodes draw at the end | Confirmed (`:650-652`, `:676-688`). |

## Rules for every task

1. **The four laws bound every design.** A new operator is a row in the closed operator table: no globals, no function values, counted work (spec §7.6 rule 4). A document never declares a source; the caller does, and the host resolves it as the viewer (law 4). Data reaches an expansion only after it passed the source's declared schema (law 2). Nothing runs author code in the browser (law 1).
2. **Charges follow plan 041.** `charge` already pays by size, at per-operator rates (`RATE`, `:19-38`) (`src/template/expr/types.ts:72-75`); plan 041 (LF-18) corrects that rate and charges by output size. Every new operator calls that corrected `charge`, with no pricing scheme of its own, and every task that adds one adds a hostile-cost test. That test asserts the outcome (`limit-exceeded`) and the steps spent, never elapsed time. Wall time is a row in `bench/template.bench.ts`.
3. **Format chores.** Each addition changes its TS type and JSON Schema together, adds cases under `conformance/corpus/`, adds its rejections with a test each, and updates `generateTemplateSchema`, `generateElementsSchema` and `generateDigest` where the form is authorable there (`src/sdk/gen.ts:736`, `:1222`, `:1749`). `bun run gen:check` regenerates the checked fixtures in the same task.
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

- [x] Task 1: Design the template, data-bound surface and stream-repair additions, and record the decision
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/054-template-data-stream-design.md` states, for each item, the wire form, the static type rule, the charge, the limits, the error kinds with their pointers, and the spec text. It settles at least:
        1. **Operators.** The forms of `$sort`, `$groupBy`, `$min`, `$max` and `$count`. The sort order (numbers ascending, strings by code point, never `localeCompare`; stable; an optional key and direction). The order of groups (first seen). The result of `$min` and `$max` on an empty array. Whether `$count` is a predicate form or is declined in favour of `$len` over `$filter`.
        2. **Case-insensitive matching.** One form (a `$lower` operator, or a folding variant of `$contains`), its folding rule, and how that rule gives the same answer in every engine. It names the form as a member of `TREE_OPERATORS`.
        3. **Formatting.** How `$formatNumber` and `$formatDate` stay deterministic when `Intl` is not (`docs/localisation.md:67-75`). The proposal: the library applies locale records the app declares as data (separators, grouping, digits, month and day names, patterns), selected by `context.locale`; it never calls `Intl`. Dates format in UTC or with an explicit offset operand, because IANA zones need a time-zone database the library does not ship. The design says where the records are declared, what happens when `context.locale` has no record, and the bounds on a record.
        4. **Template libraries.** How a template package exports components, how a dependent pins it (`manifest.dependencies`, `{ id, version, hash }` as for code), how `$use` names an imported component, and how `TEMPLATE_LIMITS.components` and `useDepth` (`src/template/document.ts:113-120`) count across a graph.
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
      - Spec §7.6 (rule 4 and "Rendering", `docs/spec.md:1262`, `:1295`), §7.2, §8, §14; `docs/templates.md:140-208`; `docs/localisation.md`.
      - `src/template/expr/operators.ts:65-76` (the `Eager` row), `src/template/expr/types.ts:9-16`, `:67-75` (`EXPR_LIMITS`, `tick`, and `charge`, at plan 041's `RATE` table), `src/template/expr/forms.ts:389-477` (`iterate`), `src/validate/bindings.ts:14-27`, `src/sdk/elements.ts:268-302`, `src/sdk/stream.ts:563-757`, `src/sdk/render.ts:139-306` (`StreamBuild`, `Placed.references`).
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
  - Notes (executed 2026-12-12):
    - Design: [`plans/evidence/054-template-data-stream-design.md`](evidence/054-template-data-stream-design.md). Decision: [`decision-logs/2026-12-12-1425-template-language-data-bound-surfaces-and-stream-repair.md`](../decision-logs/2026-12-12-1425-template-language-data-bound-surfaces-and-stream-repair.md). The owner approved every item as proposed. Two answers shaped the tasks: formatting uses locale records delivered as source data, and `$count` is declined in favour of `$len` over `$filter`. `onInvalid` defaults to `"continue"`.
    - Cost evidence: `plans/evidence/054-template-data-stream-cost.ts` (`timeout 300s bun --conditions liveframe:source plans/evidence/054-template-data-stream-cost.ts`). Engine probe: `plans/evidence/054-template-data-stream-probe.js`; Bun, Node and QuickJS printed identical output. At the proposed rates each operator costs no more per step than the nested-map baseline (6–10 ns/step), so the worst render under 1,000,000 steps stays near 10 ms.
    - Every change is additive and fails closed on a 0.4.x validator, so nothing went back to the owner under the 2026-12-05 amendment. No new error kind: an undeclared source is `unknown-name`, as in plan 053. Spec §7.6 rule 4 is not restated.
    - Citations re-checked at `9bf6528` and corrected in place throughout this plan (design note §11). Tasks 2–9 are amended below; each amendment cites the design rule (`A.*`, `K.*`, `N.*`, `T.*`, `D.*`, `E.*`, `P.*`).
    - No source change.
    - Verification: `bun run check` lint, format and typecheck pass. Its test stage ran while other sessions loaded the machine (a 44-minute run). The only failures were browser and runner cases that hit timeouts or closed browsers: 45 in the full run, and 16 different ones when the four affected files were rerun alone. This task changed no source. The tests that read `plans/` and `decision-logs/` pass (`docs-spec-structure`, `docs-wording`, `security-guide`, `acceptance-script`, `bench-harness`: 45 pass). Rerun `bun run check` on an idle machine before Task 2 starts.

- [x] Task 2: Add `$sort`, `$groupBy`, `$min` and `$max` to the template language (LF-53)
  - Amended by Task 1 (2026-12-12): `$count` is declined in favour of `{ "$len": { "$filter": … } }` (design question 2), so this task adds four operators. Forms, keys, order, charges and error kinds follow design rules A.1–A.7 and §2.
  - Acceptance Criteria:
    - Functional:
      - Each operator is a row in the closed table in the form Task 1 fixed: `$sort: { in, as?, by?, order? }` (`as` and `by` together or not at all; `order` a literal `"asc"` or `"desc"`), `$groupBy: { in, as, index?, key }`, `$min` and `$max` over one array of numbers. `validateTemplate` types each one: `$sort` returns the input array's type, `$groupBy` returns an array of `{ key, items }` objects with the input's `maxItems`, and `$min` and `$max` return the item type, optional (absent on an empty array). The digest and `docs/templates.md` show `$len` over `$filter` as the way to count.
      - Rejections at the template pointer: `invalid-prop` for a `$sort` key that is not a present number or string, for mixed key types (at render, when the key type is dynamic), for a non-literal `order`, for a `$groupBy` key that is not a scalar, and for `$min` or `$max` over an array that is not numbers; `invalid-document` for `as` without `by` (or the reverse) and for a bound name that reuses an existing name (the kind `iterate` gives today).
      - Sorting runs the library's own stable bottom-up merge sort (numbers ascending, `-0` ties `0`; strings by code point; `desc` reverses the comparison so ties keep input order) and never calls `Array.prototype.sort` or `localeCompare`. Groups come in first-seen order, and keys compare by type and value. The same template and inputs give byte-identical trees under `renderTemplate`, the runner kit and the QuickJS runner.
      - Every existing template fixture and corpus case renders the same tree.
      - Spec §7.6 lists the operators, their types and their charges. `docs/templates.md` updates the operator table and the operator count.
    - Performance: each operator charges under plan 041's rules with the design's formulas (§2): `$sort` `1 + 2n + 3·n·⌈log₂ n⌉` charged before sorting, plus `⌈u/6⌉` per string comparison over the `u` units it read (new `RATE.compare: 3`, `RATE.compareUnit: 1/6`); `$groupBy` `1 + 2n + 4n + ⌈Σ key units / 16⌉` (`RATE.groupItem: 4`); `$min` and `$max` `1 + ⌈n/4⌉`. The rates are provisional, and the bench calibrates them to no more per step than the nested-map baseline. A hostile-cost test per operator ends in `limit-exceeded` under default limits and asserts the steps spent. `bench/template.bench.ts` gains a row for the worst render the default budget allows with each operator, and the existing rows do not regress.
    - Code Quality: eager operators go in `EAGER` (`src/template/expr/operators.ts:86`); forms that bind a name reuse `iterate`'s binder (`src/template/expr/forms.ts:389-477`) rather than a second copy. No new module.
    - Security: law 4 is untouched; the operators read only values already in scope. Spec §7.6 rule 4 holds: each has counted work and a capped result (`MAX_ITEMS`, `src/template/scope.ts:21`). The hostile-cost tests are the rejection proof.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the template reference.
      - `lean-build` — four rows in an existing table; no abstraction beyond them.
    - Library Documentation to Check Before Implementation:
      - none; read `src/template/expr/operators.ts`, `src/template/expr/forms.ts:389-477` and plan 041's LF-18 tasks for the charge helpers as shipped.
    - Documentation Reviewed:
      - Task 1's design; spec §7.6; `docs/templates.md:159-180`; `src/template/expr/operators.ts:257-271` (`$sum`, the model for an aggregate); `src/sdk/gen.ts:845` (`operatorOperands`).
    - Options Considered:
      - Add a second `$sum` form or rename it — rejected: `$sum` exists and stored templates use it.
      - Sort with the engine's default comparator on strings — rejected: it compares UTF-16 code units, and the design fixes code points so a ported renderer has one rule.
      - `Array.prototype.sort` with a code-point comparator — rejected in Task 1: the algorithm is implementation-defined (QuickJS's is not a merge sort), so step counts and the `limit-exceeded` point would differ between engines.
      - A `$count` predicate form — declined in Task 1: `$len` over `$filter` gives the same result at the same step order.
      - A general `$reduce` — rejected: it needs a function value, which rule 4 forbids, and its cost has no static bound.
    - Chosen Approach:
      - Closed, typed rows with size-based charges, as the request proposes.
    - API Notes and Examples:
      ```json
      { "$max": { "$map": { "in": { "$path": "data.rows" }, "as": "r", "value": { "$path": "r.total" } } } }
      { "$len": { "$filter": { "in": { "$path": "data.rows" }, "as": "r", "where": { "$eq": [{ "$path": "r.status" }, "open"] } } } }
      { "$sort": { "in": { "$path": "data.rows" }, "as": "row", "by": { "$path": "row.total" }, "order": "desc" } }
      { "$groupBy": { "in": { "$path": "data.rows" }, "as": "row", "key": { "$path": "row.status" } } }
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
    - `hostile_sort_groupby_min_max_hit_limit_exceeded`: a 65,536-item input inside a loop; fails if any operator charges per call.
    - `sort_spends_the_same_steps_in_every_engine`: a string sort that ends in `limit-exceeded` under a set `limits.steps`; fails if Bun, the runner kit or QuickJS stop at a different point.
    - `collection_operators_render_identically_in_every_engine`: fails if the runner kit or QuickJS gives a different tree.
    - `existing_template_fixtures_render_the_same_tree`: fails if any existing fixture's tree changes.
  - Notes (executed 2026-12-12):
    - Code. `$min` and `$max` are `EAGER` rows (`extreme` in `src/template/expr/operators.ts`). `$sort` and `$groupBy` extend `iterate` in `src/template/expr/forms.ts` (one binder for all five forms, with a `BODY` and `RESULT` table), and `sortRun`, `mergeSort` and `compareText` sit beside it. `src/template/expr/types.ts` gains `RATE.compare` (3), `RATE.compareUnit` (1/6), `RATE.groupItem` (4) and a `numOrStr` operand kind, so a dynamic sort key is guarded like any other operand. No new module.
    - Charges are the design's §2 formulas. `u` in a string comparison is the code units read up to and including the first difference. `$groupBy` pays `2n + 4n` before it groups and `⌈Σ key units / 16⌉` after. `$min` and `$max` over a dynamic input also pay the existing array guard's `n/4`, as `$sum` does.
    - Calibration (`bench/template.bench.ts`, new rows `sortNumbers`, `sortBy`, `sortStrings`, `groupBy`, `min`, `max`). Under load from other sessions: 1.6–8.5 ns/step across 1 KiB, 64 KiB and 1 MiB inputs, against 3–10 ns/step for `map`, `filter` and `sum` and the 25 ns gate. No rate changed. So the worst render the default 1,000,000 steps allows with any of the four stays under about 10 ms. The `agent-home` and `templateRunner` gates varied between runs on both sides of the 3 µs and 5% bounds, and also with this change stashed (2.75 µs/node stashed, 2.39–2.46 with it), so those misses are load noise, not this change.
    - Generators. `operatorOperands` gains the four rows (`$sort` with `dependentRequired` for `as` and `by`, `$groupBy` through `binder("key")`). `generateTemplateSchema` describes `$len` with the counting idiom; `src/__tests__/fixtures/widgets/template.schema.json` was regenerated. The element schema and the digest list tree operators only, and none of the four is one, so they did not change. The digest criterion is therefore met by the template schema's `$len` description and `docs/templates.md`.
    - Corpus (new files only): `conformance/corpus/template/collection-operators.json` and `collection-operators-empty.json` pin the rendered tree (code-point order, stable `desc` ties, first-seen groups, absent extremes); `sort-mixed-keys.json` is a render-time rejection; `sort-objects-without-by`, `sort-as-without-by`, `sort-computed-order`, `group-by-object-key`, `min-over-strings` and `max-over-objects` are install rejections. Each has its document under `docs/`.
    - Register: no entry. No declaration in any `.d.ts` changed (`OPERATORS` stays `readonly string[]`), and no published schema lists operators (`schemas/template.json` is the transport schema). `compareApiSurface` reports a `widened` entry on an unchanged declaration as stale. The 0.5.0 register carries no corpus entries, and new corpus files need none.
    - Tests: `src/__tests__/template-collections.test.ts` holds the seven named tests. `collection_operators_render_identically_in_every_engine` and `sort_spends_the_same_steps_in_every_engine` run `templateRunner`, `inProcessRunner`, `workerRunner`, `quickjsRunner` and `renderTemplatePackage`. The step test finds the exact budget by bisection, then shows that every runner succeeds at it and fails one step below. Finding: `quickjsRunner` evaluates template packages on the host (`packages/runner-quickjs/src/index.ts:427-437`), not inside QuickJS, so the parity across engines rests on the library's own merge sort, which never calls an engine sort. `src/__tests__/template-expr.test.ts` adds accepted, rejected and sized-cost cases, and its operator count goes from 38 to 42. `existing_template_fixtures_render_the_same_tree` is covered by the existing suites, not a new test: the corpus cases, `all_runners_agree_on_template_trees` and the template/TSX parity tests all pass unchanged.
    - Docs and spec: spec §7.6 gains a "Sorting, grouping and extremes" contract bullet and a "Sorting" rendering bullet, and its names list gains `$sort` and `$groupBy`; rule 4 is not restated. `docs/templates.md` updates the operator table, the bound-names list and the operator count (42), and adds the `$sort` and `$groupBy` rules and the `$len`-over-`$filter` example. `docs/adopters-0.5.md` adds an LF-53 (collections) row and a declined `$count` row. `CHANGELOG.md` adds an Added entry. The skill references list no operators, so they did not change.
    - A literal empty array `[]` types as an array of booleans with `maxItems: 0`, so `$sort: { in: [] }` is refused at install, as `$sum: []` already is. An empty dynamic array sorts to `[]`. Later tasks are unaffected.
    - Verification: `bun run check` passed build, `gen:check`, typecheck, lint and format. Its test stage ran 3,258 tests (3,251 pass, 6 skip). The one failure was `spec_paragraphs_stay_short` on the new §7.6 bullet; that bullet was split into three, and `docs-spec-structure` and `docs-wording` then pass (13 tests). The 44-minute run happened while the machine was loaded, and no browser or runner case timed out.

- [x] Task 3: Match text without regard to case in templates and tree expressions (LF-53; backlog "Give live filters a case-insensitive match")
  - Amended by Task 1 (2026-12-12): the form is `$lower: <string>` and the rule is ECMA-262 `String.prototype.toLowerCase`: Unicode default lowercase mapping, not case folding (design K.1–K.5).
  - Acceptance Criteria:
    - Functional:
      - `$lower` (`single`, a string to a string) is in the template table and in `TREE_OPERATORS` (24 → 25 operators), so `when` and `bind` may use it in a tree, in a template and in element JSON.
      - A `when` of `{ "$contains": [{ "$lower": … }, { "$lower": { "$path": "local.q" } }] }` shows "Ship the importer" for `q = "ship"` in both adapters, with no host round trip.
      - The rule is `toLowerCase` (K.2): `İ` → `i̇`, `ẞ` → `ß`, `ß` unchanged, and a word-final `Σ` → `ς`. A table of test strings gives the same result under Bun, Node `vm`, QuickJS and each browser the suites run. The table is design §3's probe set: ASCII, Latin-1, `İ`, `ß`/`ẞ`, a Deseret surrogate pair, final sigma, `ǅ`, the Kelvin sign, Cherokee, `ᲀ`, all from Unicode 15.0 or earlier. The spec states the residual rule: results agree for characters encoded with the same case mapping in every engine's Unicode version.
      - The catalog digest and the elements schema list the operator. The backlog item is closed.
      - Spec §8 lists the operator in the tree-expression table and gives the folding rule.
    - Performance: the operator charges `1 + ⌈a/6⌉ + ⌈(len − a)/2⌉`, where `a` is the length of the leading ASCII run (K.4; new `RATE.lowerAscii: 1/6`, `RATE.lowerOther: 1/2`). Its output is capped by `MAX_STRING`. `docs/sdk.md` states the text length a live filter fits in the fuel: about 1,200 ASCII or 400 non-ASCII units. A hostile-cost test lowers a 1 MiB string and asserts the steps spent. The tree-expression fuel of 256 steps (`src/surface/bindings.ts:15`) still bounds one evaluation. `bench/validator.bench.ts` and the selection bench do not regress.
    - Code Quality: one row and one set member; `src/surface/bindings.ts` compiles tree expressions through `compileExpression` (`:81`), so no renderer code changes. The count of tree operators in the docs is updated in every place that states it.
    - Security: law 1: the operator is data the renderer evaluates under the existing restriction (`TREE_EXPRESSION`, `src/validate/bindings.ts:27`). A 0.4.x validator rejects a tree that uses it, fail-closed, which a corpus case records.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the formats and renderer references.
      - `surgical-patch` — a table row, with the cross-engine test first.
    - Library Documentation to Check Before Implementation:
      - none third-party; the rule and its citations (ECMA-262 16th edition, `String.prototype.toLowerCase`; Unicode Stability Policies) are in design §3 and §16.
    - Documentation Reviewed:
      - `src/validate/bindings.ts:14-27`; `src/surface/bindings.ts:77-81`; `src/sdk/gen.ts:683` (`treeExpressionDefs`), `:1638` (`digestExpressions`); `plans/evidence/039-impact-analysis.md` F7; `docs/sdk.md` (the live-filter example).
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
    - `hostile_lower_hits_limit_exceeded_by_length`: fails if non-ASCII text is charged at the ASCII rate.
    - `live_filter_ignores_case_without_a_host_intent` (renderer suites, both adapters): fails if the row stays hidden or an intent is emitted.
    - `tree_with_lower_is_rejected_by_the_0_4_validator_shape`: a corpus case; fails if an unknown tree operator is accepted.
    - `digest_and_schemas_list_lower` (`gen:check` drift): fails if a generator omits the operator.
  - Notes (executed 2026-12-13):
    - Code. `$lower` is one `EAGER` row (`src/template/expr/operators.ts`) with `RATE.lowerAscii` (1/6) and `RATE.lowerOther` (1/2) in `src/template/expr/types.ts`; the leading ASCII run is found with `/[\u0080-\uffff]/` and the result is capped by `MAX_STRING` (a run of `İ` doubles, so it can hit the cap). `$lower` joins `TREE_OPERATORS` (`src/validate/bindings.ts`) and `ex` gains `lower` (`src/sdk/bindings.ts`). No renderer code changed.
    - Corrections to the design. `TREE_OPERATORS` held 27 names, not 24, so it goes from 27 to 28 (no doc stated the count). A 0.4.x validator rejects an unknown tree operator as `invalid-prop` ("Unknown operator"), not `unknown-name` (K.5); `ui-tree/when-operator-unknown.json` records that shape and the spec says `invalid-prop`. The measured fuel fit is 1,086 ASCII or 444 non-ASCII title units for the two-sided filter with a four-unit query, so the docs say about 1,000 and 440, not 1,200 and 400. A `when` that runs out of fuel draws the node's fallback and reports a binding failure; it does not hide the row. The probe's "Kelvin sign" row holds ASCII `K`, Greek `Ω` and Latin `Å`, so the test table adds U+212A, U+2126 and U+212B. The design's `aad6a14a…` is the MD5 of the probe's whole output line and reproduces under Bun. The design note carries these corrections.
    - Charges: `1 + ⌈a/6⌉ + ⌈(len − a)/2⌉`, plus the usual step for reading the operand. Text after the first non-ASCII unit pays 1/2 even when it is ASCII.
    - Generators. `operatorOperands` gains `$lower`; the digest's expression section shows the lowered filter. Only `src/__tests__/fixtures/widgets/template.schema.json` drifted: no checked element schema or digest fixture is generated with `local`, so `digest_and_schemas_list_lower` asserts the operator in `generateElementsSchema(catalog, { local })`, `generateDigest(catalog, { local })` and the template schema directly. Digest budgets were not raised.
    - Renderer suites. `live_filter_ignores_case_without_a_host_intent` is a shared case after `from_local_intent_arrives_complete`. It always runs and needs a new optional `filter: { tree, act, match, miss }` fixture (missing → "Missing filter fixture"). All five in-repo suppliers add one bound to their existing `local.title` string (`src/__tests__/fixtures/conformance-browser.tsx`, `proof/tests/fixtures/conformance.ts`, `examples/demo-host/tests/conformance-fixtures.ts`, `packages/starter/src/__tests__/browser-fixtures.ts`); `act` fills "SHIP" and blurs, because some fields write on blur. The `stale-children` mutant fails the case. `lower_folds_the_table_the_same_in_the_browser` draws the table through `bind` in the selected browser (`LIVEFRAME_BROWSER`).
    - Tests: `src/__tests__/template-lower.test.ts` holds `lower_folds_the_same_in_every_engine` (Bun through the operator, QuickJS evaluating `toLowerCase` itself, since every template runner evaluates on the host, and all five template render paths), `hostile_lower_hits_limit_exceeded_by_length` (exact steps for ASCII, non-ASCII, mixed and late-non-ASCII 1 MiB strings; three lowerings of 1 MiB fit the default budget in ASCII and exhaust it otherwise; the `İ` cap), `live_filter_ignores_case_without_a_host_intent` (the surface core) and `digest_and_schemas_list_lower`. The table is `src/__tests__/fixtures/lower-table.ts`. `template-expr.test.ts` adds accepted, rejected and sized cases; its operator count goes from 42 to 43.
    - Corpus (new files only): `ui-tree/when-lower-valid`, `ui-tree/when-lower-not-string`, `ui-tree/when-operator-unknown`, `elements/expressions-lower-valid`, `template/lower` (pinned render: `i̇stanbul οδος ß`) and `template/lower-number`.
    - Register: `./sdk ex` `widened` (054 T3). The `BrowserFixtures` `changed` entries for `/conformance/react` and `/conformance/dom` extend their reason with the `filter` fixture; their `hostAction` must appear verbatim in `docs/adopters-0.5.md`, so it is unchanged, and the LF-53 (case) row and the migration checklist name the fixture.
    - Bench: `bench/template.bench.ts` gains `lowerAscii`, `lowerOther` and `lowerMixed`; over three runs they measured 8.9–9.9, 12.1–12.3 and 0.9–1.1 ns per step, all under the 25 ns gate.
    - Docs and spec: spec §7.6 gains a "Lowering" bullet and §8 lists `$lower` with a "Case" bullet. `docs/templates.md` updates the Text row, the filter example, the operator count (43) and the folding rule; `docs/sdk.md` updates the live-filter example and states the length; `docs/conformance.md` and `docs/migration-0.5.md` describe the `filter` fixture; `docs/adopters-0.5.md` adds an LF-53 (case) row; `CHANGELOG.md` adds an entry. The backlog item is closed.
    - Verification: `bun run check` passed build, `gen:check`, typecheck, lint and format. Its test stage ran 3,266 tests (3,225 pass) during a 55-minute run, while another session's e2e job loaded the machine. All 35 failures were timeouts, closed browsers or the 100 ms render limit, in `css-scope-browser` (17), `cli-mcp` (14), `sdk-gen`, `archive`, `preview-libraries` and the QuickJS runner (one each). Rerun alone, those six files pass (169 tests). The React and DOM renderer conformance files pass when run separately (55 and 43 tests); run together they share a browser that closes under load.

- [x] Task 4: Format numbers and dates deterministically from a locale record the host supplies (LF-53)
  - Amended by Task 1 (2026-12-12): the owner chose locale records as source data (design N.1–N.10). The record is the operators' last operand. The host selects it from `context.locale` through a source binding and picks its own fallback, so the library has no locale string, no fallback rule and no unknown-locale error. The "context has no `locale`" rejection and the declared-fallback test are replaced below.
  - Acceptance Criteria:
    - Functional:
      - `$formatNumber: [value, options, record]` and `$formatDate: [value, options, record]` apply the record with pure arithmetic. They never call `Intl`, `toLocaleString`, `Date` or `Date.parse`.
      - The library exports `localeRecordSchema` (a `LanguageSchema`, from the root) and publishes `schemas/locale-record.schema.json` from the same source. The record has the N.8 shape: `number`, `calendar`, `date`, `time` and `dateTime`. Parts are discriminated on `part` with closed `field` enums, and every string and array is bounded. A full record is under 8 KiB.
      - Number options `{ style?: "decimal" | "percent", minFraction?: 0–6, maxFraction?: 0–6, grouping?: boolean }` default to decimal, 0, 3 and true (percent defaults `maxFraction` to 0). Digits come from `Math.abs(x).toFixed(maxFraction)` (with `percent`, after × 100). Trailing zeros are trimmed to `minFraction`, an all-zero result has no minus sign, and grouping uses `primary` then `secondary`. Digits, separators, the minus sign and the percent parts come from the record (N.4–N.5).
      - Date values are exactly `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SS[.fff]Z` (years 0001–9999), parsed by fixed width. Options are `{ date?: "short" | "medium" | "long" | "full", time?: "short" | "medium", offset?: <integer expression, −840..840 minutes> }`, at least one of `date` and `time`. Civil dates and weekdays come from integer day arithmetic (N.6–N.7).
      - Install rejections, each `invalid-prop` at its operand or member: a record operand whose static schema is not `localeRecordSchema` (canonical JSON with `description` and `deprecated` removed; a narrowed `ok` envelope value qualifies; a dynamic type does not); an option outside the closed set; a non-literal style member; `minFraction > maxFraction`; a value that is not a number (`$formatNumber`) or not a string (`$formatDate`).
      - Render outcomes, each `invalid-prop` at the template pointer: a non-finite number or `|x| ≥ 1e21`; a date string outside the two forms or out of range; `time` on a calendar date; an offset out of range; a part misplaced in the record (for example `{ part: "date" }` outside `dateTime`).
      - A template renders the same tree in every engine for a fixed record: one fixture per test locale (at least `en-US`, `de-DE` and one with non-Latin digits and secondary grouping, such as `hi-IN`), compared byte for byte under Bun, the runner kit in Node `vm` and QuickJS.
      - `docs/localisation.md` shows the pattern: declare the locale source with `result: localeRecordSchema`, bind `locale` to `context.locale`, and have the host's resolver answer a record with its own fallback. It also says when the host should still format: IANA zones (or one list across a daylight-saving change), plurals, messages and currency. Spec §7.1 and §7.6 state the determinism rule. `docs/templates.md` drops "no locale formatting" from its list.
    - Performance: `$formatNumber` charges `1 + 32 + ⌈2·out/32⌉` and `$formatDate` `1 + 12 + ⌈2·out/32⌉` (N.9; new `RATE.formatNumber: 32`, `RATE.formatDate: 12`, calibrated by the bench). A hostile-cost test formats inside a loop and ends in `limit-exceeded`. `bench/template.bench.ts` records one formatted-table row.
    - Code Quality: one module for the pure formatting arithmetic, host-API-free and covered by the portability scan. The schema and the TS type of a record come from one source. The library ships no locale data beyond test fixtures.
    - Security: law 2: a record is source data, validated by the source's `result` schema before expansion. Closed enums mean it cannot carry markup or a pattern the formatter interprets. Law 4: the host resolves the record as the viewer. Law 3 is untouched. `renderKey` covers `data`, so a changed record changes the key.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — formats and the template reference.
      - `typescript-advanced-types` — only if the options type is derived from the schema.
    - Library Documentation to Check Before Implementation:
      - none third-party. The task uses no `Intl` API. The test records and expected strings are written by hand from CLDR's published data, with the CLDR version cited in the fixture. ECMA-262 `Number.prototype.toFixed` is the rounding rule (design §16).
    - Documentation Reviewed:
      - Task 1's design (§4); `docs/localisation.md:8-75`; spec §7.1; `docs/adopters-0.3.md:71` (L1); `src/template/expr/operators.ts:241-256` (`$round`); `src/pack/hash.ts:483-502` (`renderKey`).
    - Options Considered:
      - Call `Intl` in the host and pin one runtime — rejected: it breaks the cross-engine acceptance and a `renderKey` cache shared between runtimes.
      - Ship CLDR — rejected in Task 1.
      - Records in the capabilities document — rejected in Task 1: `renderKey` would not cover them.
      - Records in each manifest — rejected in Task 1: every package would duplicate host data.
      - Keep formatting only in sources — still documented for what the operators do not cover.
    - Chosen Approach:
      - Pure arithmetic over a locale record that arrives as source data, selected by the host from `context.locale`.
    - API Notes and Examples:
      ```json
      "sources": { "locale": { "source": "app.locale", "params": { "locale": { "from": "context", "path": "locale" } } } }
      { "$formatDate": [{ "$path": "row.due" }, { "date": "medium" }, { "$path": "data.locale" }] }
      { "$formatNumber": [{ "$path": "row.total" }, { "maxFraction": 2, "minFraction": 2 }, { "$path": "data.locale" }] }
      ```
    - Files to Create/Edit:
      - `src/template/format.ts` (new, tentative name): number and date formatting over a record, and `localeRecordSchema`.
      - `src/template/expr/operators.ts`, `src/template/expr/types.ts`: the two rows and their rates.
      - `src/index.ts` (the root export) and `schemas/locale-record.schema.json` (generated from the same source, checked by the schema drift test).
      - `src/sdk/gen.ts`: template schema operands; regenerate fixtures.
      - `conformance/corpus/template/`: valid, invalid and per-locale cases.
      - `src/__tests__/template-expr.test.ts`, `src/__tests__/template-render.test.ts`, `packages/runner-quickjs/src/__tests__/engine.test.ts`.
      - `docs/spec.md` §7.1 and §7.6, `docs/localisation.md`, `docs/templates.md`, `docs/formats.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `format_number_and_date_match_the_fixture_in_every_engine`: fails if any engine's string differs.
    - `format_operators_never_reach_intl`: runs with `Intl` and `Date` removed from the global; fails if the formatter needs either.
    - `format_rejects_unknown_options_and_a_record_of_another_schema_at_install`: fails if `validateTemplate` accepts either.
    - `format_reads_only_the_record_it_was_given`: two records for one `context.locale`; fails if the output does not follow the record.
    - `format_rounds_with_to_fixed_and_drops_negative_zero`: 1.005, ±2.5, 0.125, −0.0001; fails on any other digits.
    - `hostile_format_loop_hits_limit_exceeded`: fails if formatting is charged per call.
    - `locale_record_is_validated_and_bounded`: fails if an oversized or malformed record reaches the operator (the source schema check).
  - Notes (executed 2026-12-13):
    - Code. `src/template/format.ts` (new, host-API-free, imports only `src/schema.ts`) holds `localeRecordSchema`, `LocaleRecord` (`Infer` of it, so schema and type have one source), `isLocaleRecordSchema` (canonical JSON without `description` and `deprecated`, walked by schema structure, so a property named `description` is kept) and the pure `formatNumber` and `formatDate`. Dates use H. Hinnant's `days_from_civil` and `civil_from_days`. `$formatNumber` and `$formatDate` are special forms in `src/template/expr/forms.ts` (`format`, `formatOptions`, `formatOptionsAgree`), not `EAGER` rows, because the options operand is a literal object that is not analysed as an expression; only `offset` is an expression (`int`, literal range checked at install, value at render). `RATE.formatNumber` and `RATE.formatDate` are in `src/template/expr/types.ts`.
    - Prerequisite (noted). The schema-language → JSON Schema converter moved from `src/sdk/gen.ts` to the new core module `src/schema-json.ts` (`languageJsonSchema`), so the root registry publishes `schemas/locale-record.json` from `localeRecordSchema` without importing `/sdk`. The generators call it unchanged and every checked fixture is byte-identical.
    - Decisions within the design. The published file is `schemas/locale-record.json` (`urn:liveframe:locale-record:1`), the registry's naming, not `locale-record.schema.json`. A `secondary` of 0 repeats `primary`. An omitted `maxFraction` is never below `minFraction` (so `{ minFraction: 5 }` alone is five digits); both given out of order is `invalid-prop` at `minFraction`. An `offset` on a calendar date is ignored (a calendar date has no zone). A date the offset moves outside 0001–9999 is `invalid-prop` at the value. Render failures point at the operand: `/0` the value, `/1/time` and `/1/offset`, `/2` a misplaced record part.
    - Calibration (changes N.9). Under load (load average 30–66), interleaved with the reference rows in one run, the provisional rates cost about 1.4× (`$formatNumber`, Devanagari digits) and 2.8× (`$formatDate`, full date and medium time) the `lowerAscii` row's ns/step. Both rates are now 48, so each call charges `1 + 48 + ⌈2·out/32⌉`. In the same run the format rows then measured within 1.2× of `lowerAscii` (about 11 ns/step on an idle machine, against Task 3's 8.9–9.9), under the 25 ns gate. The default budget formats about 19,000 values, not 25,000. The spec, `docs/templates.md`, `docs/adopters-0.5.md` and the design note carry 48. `bench/template.bench.ts` gains `formatNumber` and `formatDate` rows, a formatted column each over the hi-IN record.
    - Fixtures. `src/__tests__/fixtures/locales/{en-US,de-DE,hi-IN-u-nu-deva}.json`, written by hand from CLDR 48 (ICU 78.3). Bun's `Intl` was used once, in a scratch script outside the repo, to check them: every number and date matched except the design's own rules (no minus on zero, `toFixed` on 1.005) and en-US times, where JSC prints a space and CLDR has U+202F before AM/PM; the fixture keeps U+202F. hi-IN uses `-u-nu-deva` for non-Latin digits with 3,2 grouping. Each is under 2.2 KiB.
    - Tests. `src/__tests__/template-format.test.ts` holds the seven named tests and `format_render_outcomes_are_invalid_prop_at_the_operand`. `format_number_and_date_match_the_fixture_in_every_engine` renders through `templateRunner`, `inProcessRunner` (the runner kit in Node `vm`), `workerRunner`, `quickjsRunner` and `renderTemplatePackage` against pinned strings, and, because every template runner evaluates on the host (Task 2's finding), also evaluates the bundled `format.ts` inside QuickJS and compares it byte for byte with Bun. `format_operators_never_reach_intl` runs the compiled operators with `Intl` and `Date` deleted and `toLocaleString` and `localeCompare` trapped, and runs the QuickJS bundle with `Intl` and `Date` deleted. It cannot go through a runner, because `templateRunner` reads `Date.now()` for its timeout. `template-expr.test.ts` adds three rejection rows, raises the operator count from 43 to 45, exempts the two from its dynamic-scope "accepted" check (a dynamic record is refused by design), and adds `format.ts` to its host-API scan. `format-schema-differential.test.ts` gains a `locale-record` checker, `format-structure.test.ts` counts 15 formats, and `schemas.test.ts` copies the two new modules for its drift check, and `exports.test.ts` lists `localeRecordSchema`.
    - Generators. `operatorOperands` gains both rows as a list of three expressions whose description names the options; a `prefixItems` form was tried and dropped, because `structuredSubset` does not walk it and the structured-output APIs it was checked against do not list it. Only `src/__tests__/fixtures/widgets/template.schema.json` changed. The element schema and digest list tree operators only, and neither is one.
    - Corpus (new files only): `common/format-capabilities.json`, `common/format-manifest.json`; `template/format-locale-en-US`, `-de-DE` and `-hi-IN` (one document, three records and offsets 0, 60 and 330 minutes, pinned trees, including a leap-day rollover); `format-record-not-locale` and `format-unknown-option` (install); `format-date-time-on-calendar-date` (render).
    - Register: `.` `localeRecordSchema` and `LocaleRecord` `added`, `./schemas/*` `locale-record.json` `added` (054 T4).
    - Docs and spec: spec §7.1 states the determinism rule in a new "Formatting is runtime-independent" bullet (the locale bullet would have passed `spec_paragraphs_stay_short`'s 160 words) and §7.6 gains "Formatting", "Number formatting" and "Date formatting" bullets. `docs/localisation.md` gains "Format in the template from a locale record" (the source, the binding, the host's fallback, the record table, and when the host should still format). `docs/templates.md` adds a Formatting row, the rules and an example, drops "no locale formatting", and counts 45 operators. `docs/formats.md` describes `schemas/locale-record.json`. `docs/adopters-0.5.md` adds an LF-53 (formatting) row, and `CHANGELOG.md` an entry. The design note carries the corrections.
    - Verification: `bun run check` passed build, `gen:check`, typecheck, lint and format. Its test stage ran 3,283 tests in 49 minutes under load (3,273 pass, 4 fail, no timeouts). The four were this task's: `root_export_surface` (the new export), `every_0_5_break_has_a_migration_heading_and_a_changelog_line` (the CHANGELOG entry did not name `LocaleRecord` and `locale-record.json`), `spec_paragraphs_stay_short` (the §7.1 bullet) and `structured_subset_drops_constraint_keywords_and_keeps_the_shape` (the `prefixItems` rows). After the fixes above, build, `gen:check`, typecheck, lint and format pass again, and the 16 affected test files pass (347 tests), including corpus, schema drift, the schema differential, `sdk-gen`, portability, migration guide and every template suite.

- [x] Task 5: Let a template package depend on template libraries (LF-53)
  - Amended by Task 1 (2026-12-12): design T.1–T.6. `$use: "<libraryId>/<Component>"` (the pattern widens to `^(?:[a-z][a-zA-Z0-9.-]{0,127}/)?[A-Z][A-Za-z0-9]{0,63}$`, `maxLength` 192). Code and template libraries do not mix. The 64-component bound applies per package and to the components reachable from one root. A `$use` passes arguments in `with`, not `params` (the example is corrected).
  - Acceptance Criteria:
    - Functional:
      - A template package may list `manifest.exports` (component names) and so be a library. A template package may list `manifest.dependencies` pins and `$use` a component its library exports, in the form Task 1 fixed. An `exports` name that is not in `template.components` is `unknown-name` at `/manifest/exports/<i>`. A library still has a `root` and renders its own scenarios. `validateWidgetPackageShape` stops refusing `exports` and `dependencies` on a template package (`src/formats/package.ts:102-105`), and `indexLibraries` stops refusing a template library (`src/pack/libraries.ts:40`).
      - `pack()` checks a template draft against the supplied `libraries` and records the pins ascending by id: one per library id its prefixed `$use` names name (two supplied versions of one id is `invalid-document` at `/manifest/dependencies`, as `pinsFor` says today). A `$use` of a name the library does not export is `unknown-name` at the `$use` pointer. `verifyPackage` checks each pin as it does for code: `not-found`, `hash-mismatch`, a name the library does not export, a graph deeper than the limit (`src/pack/verify.ts:93-135`).
      - Rejections with a test each: a template that pins a code library and a code package that pins a template library (`invalid-document` at `/manifest/dependencies/<i>`); a library with another `catalogId` (`catalog-mismatch` at the same pointer); a `$use` cycle across packages; more than 64 components reachable from one root, own and imported together (`limit-exceeded`); a `$use` chain over 16 hops across packages; an imported component that reads anything but its own params. An error inside an imported component is reported at the dependent's `$use` pointer, with the library pointer in the message (T.4).
      - `loadPlacement`, `templateRunner()`, the reference runners, the runner kit, the QuickJS runner, `createPreview`, `createAuthoring`, the MCP `pack_draft` and `checkPackages` all render a dependent template package. Trees are byte-identical across runners.
      - A template package with no dependencies has the same hash as today.
      - Spec §7.3 and §7.6 describe template libraries. `docs/packages.md` and `docs/templates.md` show one.
    - Performance: a library's components compile once per package object, as templates do today (`docs/templates.md:204-208`). `bench/pack-libraries.bench.ts` gains a template-library row; `bench/template.bench.ts` does not regress.
    - Code Quality: the graph walk is the existing one in `src/pack/libraries.ts` and `src/pack/verify.ts`, not a second walk. The QuickJS runner keeps using the shared walk if the backlog item "Share the library-graph walk between the core and the QuickJS runner" has landed; otherwise this task says which copy it extended. At Task 1 it had not landed, so the copy in `packages/runner-quickjs/src/load.ts` is the one to extend. `validateTemplate`'s `Context` gains optional `libraries` (by `id@version`).
    - Security: content addressing holds: a swapped library fails `hash-mismatch` before any expansion, and with plan 043's placement pin (LF-19) a placement can pin the whole graph. A library component sees only its params, so a dependent cannot read another widget's scope. The expanded node count is bounded while emitting under plan 041's LF-18 rules, across the graph.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the packages and storage references.
      - `lean-build` — reuse the code-library path.
    - Library Documentation to Check Before Implementation:
      - none; read `src/pack/libraries.ts`, `src/pack/pack.ts:37-111`, `src/pack/verify.ts:93-135`, `src/template/document.ts` (`$use` resolution and `TEMPLATE_LIMITS`).
    - Documentation Reviewed:
      - Task 1's design; spec §7.3 (dependencies), §7.6; `docs/packages.md:426`; `docs/adopters-0.3.md:43` (W6a); plan 030 (content-addressed dependencies); plan 043 (LF-19).
    - Options Considered:
      - Inline library components at pack time — rejected: a fix to the library would not reach its dependents, which is the reason libraries exist (W6a), and the hash would hide the dependency.
      - A separate template-library format — rejected: `liveframe-package/1` already carries `exports` and `dependencies`, and a new format id breaks the stability rule's simplest path.
    - Chosen Approach:
      - The code-library mechanism with a template body: pins by hash, exports by name.
    - API Notes and Examples:
      ```json
      { "$use": "acme.rows/TaskRow", "with": { "task": { "$path": "task" } } }
      ```
    - Files to Create/Edit:
      - `src/pack/libraries.ts` (`:40`, the rejection), `src/pack/pack.ts`, `src/pack/verify.ts`, `src/pack/check.ts`.
      - `src/template/document.ts`, `src/template/render.ts`: resolve and compile imported components; graph limits.
      - `src/preview/` (`templateRunner` and the reference runners), `src/runner-kit/`, `packages/runner-quickjs/src/`: pass libraries to the template path.
      - `src/template/schema.ts`: the widened `$use` pattern. `src/formats/package.ts`: `exports` and `dependencies` allowed on a template package.
      - `src/sdk/gen.ts`: `$use` names with a library prefix when libraries are given.
      - `conformance/corpus/package/`, `conformance/corpus/template/`: new cases; `conformance/hash/` gains a vector for a dependent template package (new file only).
      - `bench/pack-libraries.bench.ts`.
      - `docs/spec.md` §7.3 and §7.6, `docs/packages.md`, `docs/templates.md`, `docs/mcp.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `template_package_uses_a_template_library_component`: fails if `$use` of an exported component does not render.
    - `swapped_template_library_is_hash_mismatch_before_expansion`: fails if a different library under the same pin renders.
    - `template_library_graph_limits_are_enforced`: cycle, depth and component count; fails if any passes.
    - `mixed_code_and_template_dependency_is_refused`: both directions; fails if either installs.
    - `old_validator_shape_refuses_a_dependent_template`: a corpus case; fails if a 0.4.x-shaped check accepts a prefixed `$use` or template `exports`.
    - `dependent_template_renders_identically_in_every_runner` (`runnerSuite`): fails if a runner cannot load the graph.
    - `template_package_without_dependencies_keeps_its_hash`: fails if an existing hash vector changes.
  - Notes (executed 2026-12-13):
    - Code. New core module `src/template/link.ts` (host-API-free): `libraryUses` lists a template's prefixed library ids, `linkTemplate` copies every imported component the template reaches into its component table as `<id>@<version>/<Component>` (library-internal `$use` names rewritten the same way, prefixed ones through the library's own pins) and `relocate` moves errors inside an imported component to the dependent's `$use`, with the library and its pointer in the message. Because the linked name contains `@`, which the widened `$use` pattern refuses, an author can never name a library's internals. `validateTemplate` links first when its `Context` has `libraries` (by `id@version`) and then runs the unchanged `Walk`, so the existing component-graph check covers cycles, the 16-hop bound and the node minimum across packages. Without `libraries` (the "opaque" mode) a prefixed `$use` is checked only against the pins and its `with` values only as expressions. `renderTemplate` takes `libraries` (an array), reads the pins from the validator (new internal `CompiledBuild.dependencies`), links before compiling, caches once linking succeeds (pins are hashes, so the result depends only on template and validator; a link failure such as a missing library is not cached) and relocates render-time errors too.
    - Pack and verify. `validateWidgetPackageShape` no longer refuses `exports`/`dependencies` on a template, and `indexLibraries` accepts template libraries. `checkLinks` gains a template branch (`checkTemplateLinks`): the pins must equal the library ids the template uses, and each export must be one of its components (`unknown-name` at `/manifest/exports/<i>`). `pack()` for a template draft resolves one supplied library per used id (`not-found` at `/template…/$use`, two versions `invalid-document`), records the pins through the existing `pinsFor`, checks the template against the pins, runs the existing `checkLibraries` walk, then checks the template again with the libraries. `verifyPackage` does the same: the template link check runs before the hash (so the shipped corpus case `package/template-with-dependencies.json` keeps its outcome, `invalid-document` at `/manifest/dependencies`, now because the pin is unused), and after the graph walk `validatePackageInputs` runs again with the libraries. `checkDependencies` gained `pinnedLibrary`, which adds the mixed-body rule (`invalid-document` at `/manifest/dependencies/<i>`). A library for another catalog fails its own manifest check inside the walk and surfaces as `catalog-mismatch` at that pointer with no new code. `validatePackageInputs` now passes `validateTemplate` an explicit context, so a caller's `libraries` array never reaches it.
    - Decision within the design (T.5, recorded in the design note): the 64-component bound counts all of the package's own components plus every imported component the template reaches, not only those reachable from one root. It is stricter only for own components that no root reaches, and it needs no second walk. Without `libraries`, `verifyPackage` checks a dependent template only against its pins (T.3 settled), because `loadPlacement` verifies a package before it reads the libraries; `loadPlacement` itself did not change.
    - Runners. `RenderModuleOptions` gains `libraries`, passed to `renderTemplate`. `templateRunner()` now runs `collectLibraries` (pins, hashes, graph bounds) before rendering a template; `inProcessRunner` and `workerRunner` already collected and forwarded them. The QuickJS runner extends its own copy of the walk: `collect` in `packages/runner-quickjs/src/load.ts` is now exported and run for template packages (the backlog item "Share the library-graph walk…" has not landed). `checkPackages` gains `libraries`. `createPreview`, `createAuthoring` and MCP `pack_draft` already passed the host's libraries to `pack()` and the runner, so they needed no change. `liveframe check-packages` still verifies without libraries, as it does for code. `LibrarySummary.specifier` stays the code import form, and `docs/mcp.md` says a template does not use it. `generateTemplateSchema(catalog, { libraries })` lists each exported name as an allowed `$use` value; without libraries the checked fixtures are byte-identical.
    - Tests. `src/__tests__/template-libraries.test.ts` holds the seven named tests plus `imported_component_sees_only_its_params_and_errors_point_at_the_use` and `authoring_session_packs_and_renders_a_dependent_template` (9 tests; each rejection was checked to fail for its intended reason, not another one). `dependent_template_renders_identically_in_every_runner` compares `templateRunner`, `inProcessRunner`, `workerRunner`, `quickjsRunner` and `renderTemplatePackage` byte for byte. `old_validator_shape_refuses_a_dependent_template` checks the 0.4.1 `$use` form against a prefixed name and shows a linked `<id>@<version>/…` name is never authorable. `runnerSuite` gains three `runner_loads_libraries` probes of kind `template` (renders with the library; a swapped library under the pinned version is `hash-mismatch`; one not supplied is `not-found`), so every runner that accepts templates must load template libraries. `pack-dependencies.test.ts`'s `template_with_dependencies_rejected` keeps its name, because the acceptance map cites it, and now asserts the new rules (an unused pin is refused, an export must be a component, a valid export packs).
    - Corpus and vectors (new files only): `template/use-library-not-pinned` (`unknown-name`), `template/use-linked-name` (`invalid-document`), `package/template-library-valid`, `package/template-dependent-valid`; `conformance/hash/template-library-packages.json` (a library and its dependent, read by `hash-vectors.test.ts`). `conformance/runner/fixtures.json` changed (regenerated by `scripts/runner-fixtures.ts`). `schemas/template.json` was regenerated for the widened `$use`.
    - Register: `./pack` `pack` and `checkPackages`, `./sdk/gen` `TemplateSchemaOptions`, `./template` `TemplateRenderOptions` and `validateTemplate` are `widened`. The `template.json` and `RenderModuleOptions` entries extend their reasons. `./conformance/runner/*` `conformance/runner/fixtures.json` is `changed`: a third-party runner that renders templates must now pass `libraries`. It has the migration heading "Runners pass libraries to a template package", a CHANGELOG Changed line and an adopter checklist, and its host action appears verbatim in `docs/adopters-0.5.md`.
    - Bench. `bench/pack-libraries.bench.ts` gains `render_template_own_ms` and `render_template_library_ms`: the same two 41-node components declared locally or in a template library, rendered warm through `templateRunner()` in A-B-B-A blocks, gated at 10%. At load average 31, a first single-order version of the row measured the library 59% slower, but a scratch alternating run showed the two sides trading places from run to run (collecting the libraries costs about 2 µs). With A-B-B-A blocks, two runs measured 0.811 vs 0.816 ms and 0.364 vs 0.313 ms. In the same runs the existing code-library render gate missed (7.5% over its 5%, per-process ratios 0.93–1.32); this task did not touch that path, so it is load noise.
    - Docs and spec. Spec §7.1 (library fields on a template), §7.3 ("Template libraries", "Template library checks", `checkPackages` `libraries`, the hash vector list) and §7.6 ("Imported components", "Imported component bounds and errors", "Linking libraries"). `docs/packages.md` gains "Share template components between widgets"; `docs/templates.md`, `docs/mcp.md`, `docs/conformance.md`, `docs/migration-0.5.md`, `docs/adopters-0.5.md` (LF-53 template libraries row), `CHANGELOG.md`, the skill's storage reference and the design note (T.3–T.6 settlements) are updated.
    - Later tasks: Task 6's bound document is a template node with no `$use`, so linking does not reach it. `renderTemplate`'s `libraries` option is additive for Task 7's generators.
    - Verification: `bun run check` passed build, `gen:check`, typecheck, lint and format. Its test stage ran 3,292 tests in 53 minutes at load average around 30 (3,282 pass, 6 skip, 4 fail). All four failures were this task's: the acceptance map cited the renamed test (name restored), a `src/` comment cited the plan id, the adopters row did not match the register's host action word for word, and the corpus case above reached the hash check first (template link check moved ahead of the hash). After the fixes, the 11 affected test files pass (99 tests), and build, `gen:check`, typecheck, lint and format pass again.

- [x] Task 6: Let an ephemeral manifest declare sources, and a surface document bind to `data` (LF-54)
  - Amended by Task 1 (2026-12-12): design D.1–D.4. The bound document is a template node (no `components`, no `$use`) rendered by `renderBound(input, { data, state?, context? }, options)` in `/sdk`. An undeclared source is `unknown-name` at the `$path`; no `undeclared-source` kind is added.
  - Acceptance Criteria:
    - Functional:
      - `ephemeralManifest({ sources })` returns a manifest whose `sources` are the caller's. The manifest is checked against the capabilities as every manifest is, so a source the capabilities do not declare is refused at install.
      - A bound surface document is a template node: `kind`, `key`, `props`, `children`, `when`, `bind`, intents and the directives `$let`, `$if` and `$each`, with expressions over `data`, `state` and `context`. `renderBound` wraps it as `{ format: "liveframe-template/1", root }` and renders it through `renderTemplate` with the validator's (ephemeral) manifest, `params: {}`, and `state` defaulting to the manifest's `initialState`. A `$use` in it is `invalid-document`. A plain element JSON document renders exactly as today through `renderElements`.
      - A document that reads a source the manifest does not declare fails with `unknown-name` at the `$path` pointer (`No property "<alias>" on "data"`, as `resolvePath` reports today), and nothing is rendered. A document can never add or change a source: there is no field for it, and a test proves an attempt is `invalid-document`.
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
      - none; read `src/sdk/elements.ts:268-302`, `src/template/render.ts:511-589`, `src/formats/manifest.ts:427-470` (`bindSources`).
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
      const tree = renderBound(document, { data }, { validator, surfaceId, revision });
      ```
    - Files to Create/Edit:
      - `src/sdk/elements.ts`: `ephemeralManifest({ sources })` and `renderBound` (exported from `/sdk`).
      - `src/template/document.ts`, `src/template/render.ts`: accept the bound form if it differs from a template document.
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
  - Notes (executed 2026-12-13):
    - Code. `ephemeralManifest` gains optional `sources` (the manifest's `sources` shape, copied); `compileValidator` refuses one the capabilities lack as `unknown-name` at `/sources/<alias>/source`, unchanged code. `renderBound(input, { data, state?, context? }, options)` and the type `BoundInputs` are new in `src/sdk/elements.ts` and exported from `/sdk`. It wraps the node as `{ format: "liveframe-template/1", root }`, runs `validateTemplateShape` (so a `sources` or any unknown member is `invalid-document`, the node schema being closed), refuses every `$use` reachable through `children` as `invalid-document` at its pointer, and renders through the template engine with `params: {}`, `context` defaulting to `{}` and `state` to the manifest's `initialState`. Template errors point under `/root`; `renderBound` strips that prefix, so pointers point into the bound document, and input errors keep `/data/<alias>/…`. One engine: no second evaluator or checker.
    - Prerequisites (small, internal). `renderTemplate` now delegates to an internal `renderTemplateAs(…, ephemeral)` and `renderExpansion` takes an optional `ephemeral` flag, so a bound surface keeps element JSON's slot-kind rule (`unknown-component`, spec §7.2). `CompiledBuild` gains `initialState` (frozen), the default state; the manifest was not otherwise reachable from a validator. A frozen bound document keeps one frozen wrapper in a `WeakMap`, so the compile cache (keyed on frozen templates) hits and the shape check runs once; without this, every render recompiled.
    - Tests. The six named tests are in `src/__tests__/sdk-elements.test.ts` (the full host loop: `bindSources`, a resolver as the viewer, `renderBound`; the undeclared-source message; `sources` at the root and nested and `$use` refused; the unknown capability source; malformed data refused at `/data/rows/<i>/…` and a `sourceOutcome` source showing `failed`; every elements fixture byte-identical through `renderElements`). `exports.test.ts` lists `renderBound`.
    - Corpus (new files): `elements/bound-valid`, `bound-undeclared-source` (`unknown-name`), `bound-sources-member` and `bound-use` (`invalid-document`), `bound-data-mismatch` (`invalid-prop`), on `common/bound-capabilities.json` and `common/bound-manifest.json`; `manifest/sources-unknown-capability` (`unknown-name` at `/sources/rows/source`). The corpus case format gains an optional `bound: { data, state?, context? }` on `elements` cases (`src/__tests__/corpus-cases.ts`, `docs/conformance.md`).
    - Bench. `bench/template.bench.ts` gains `template.bound.usPerNode` (a frozen 200-row bound table, 601 nodes, through `renderBound`), gated at the agent-home bar of 3 µs/node: 2.74 µs/node at load average 14–20, where the agent-home row itself measured 4.0 µs/node and the operator gate missed (load; this task did not touch either path). `renderElements` runs no changed code (`renderPrepared` is untouched), so `bench/render.bench.ts` was not rerun.
    - Docs and spec. Spec §7.2 gains "Data-bound ephemeral surfaces" and the `sources` argument; `docs/sdk.md` "Bind an agent surface to data" (worked example with a host resolver) and the export list; `docs/security.md` "Data-bound agent surfaces"; `docs/adopters-0.5.md` LF-54 row; `CHANGELOG.md` Added line; register `./sdk` `renderBound` and `BoundInputs` `added`, `ephemeralManifest` `widened` (reason and task extended).
    - Not done here. The "no generator output contains a row value" assertion belongs to Task 7, which adds the bound generators (`generators_emit_the_bound_form_and_no_row_values`); this task changed no generator. `examples/demo-host` has no agent page after plan 049, so the tentative demo item is skipped.
    - `/sdk` now bundles the template engine (`renderBound` imports it; no cycle, still host-API-free). `sdk_bundles_for_browser_without_host_apis` matched Bun's bundle comment `// src/template/document.ts` as `document.`; the test now strips `// …` bundle comment lines before scanning, as the pack-bundle scan in the same file already did. Code is scanned as before.
    - Verification: build, `gen:check`, typecheck, lint (13 infos, none new) and format pass. A first full test run at load average 47 hit the one-hour timeout, with browser timeouts and two real failures: the CHANGELOG line must name `` `renderBound` `` and `` `BoundInputs` `` bare (`every_0_5_break_has_a_migration_heading_and_a_changelog_line`), and the new spec paragraph was over the length bound (`spec_paragraphs_stay_short`). Both fixed. A second full run at load average about 10: 3,291 pass, 6 skip, 1 fail (the bundle scan above, fixed; `portability.test.ts` 20 pass afterwards).
    - Later tasks: Task 7's stream expands closed directive nodes "through the compiled template engine"; `renderTemplateAs` with `ephemeral: true` and the frozen-wrapper cache are the pieces to reuse, and `end()` must equal `renderBound` (including the `/root` pointer rewrite).

- [x] Task 7: Stream a data-bound document, and emit the bound form from the generators (LF-54)
  - Amended by Task 1 (2026-12-12): design D.5–D.6. The stream option is `bound: { data, state?, context? }`. Open element shells evaluate their own expressions in the root scope. A directive node and its subtree wait until the directive closes, then expand whole. The bound form comes from `generateTemplateSchema(…, { bound: true })` and `generateDigest(…, { bound: true })`. `generateElementsSchema` is unchanged, because element JSON carries no expressions.
  - Acceptance Criteria:
    - Functional:
      - A streamed surface that binds a table to a source draws rows the model never emitted: `streamElements({ …, bound })` (plan 046's pull form) reads the bound form with the same reader. Each tree it builds holds the open element shells, with their prop expressions evaluated (element nodes bind no names, so the root scope suffices), and the closed nodes. A `$let`, `$if` or `$each` node and everything under it is expanded through the compiled template engine when it closes and emitted with `build.whole` (zero or more elements).
      - `end()` returns what the non-streamed bound render of Task 6 returns for the whole text.
      - `generateTemplateSchema(catalog, { manifest, capabilities, bound: true })` emits a schema whose top level is a bound node (no `components`, no `$use`), and `generateDigest(catalog, { capabilities, manifest, bound: true })` lists the `data` paths with their schemas and the expression grammar. In both, `$path` values enumerate the declared `data` paths from the capabilities' result schemas (`knownPaths`, `src/sdk/gen.ts:929`), and nothing in the output is a row value.
      - `liveframe gen` takes the sources through its existing `--manifest` and `--capabilities` flags plus a new `--bound` flag (`--template-schema --bound`, `--digest --bound`), with `--check` drift tests for each generated form. `generateElementsSchema` and its fixtures do not change. The MCP `generated_types` returns the bound schema.
    - Performance: `bench/stream-e2e.bench.ts` (plan 046's gate) gains a bound-document row inside the same end-to-end budget. No new bench file. `bench/stream-elements.bench.ts`'s ratio gate still passes.
    - Code Quality: the stream calls the same expansion Task 6 uses; the reader in `src/sdk/stream.ts:140-540` does not change. Generator code for paths is shared with the template schema, not copied.
    - Security: law 2: every streamed tree is validated as today. Law 4: the stream receives `data` from the caller and resolves nothing. A source that changes mid-stream is the host's to handle: the docs say to resolve once per stream or restart it.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the SDK reference.
      - `safe-refactor` — only if the stream's build hooks (`StreamBuild`, `src/sdk/render.ts:144-176`) must take an expansion step.
    - Library Documentation to Check Before Implementation:
      - none; read `src/sdk/stream.ts:563-757` as changed by plan 046, and `src/sdk/gen.ts:736`, `:1222`.
    - Documentation Reviewed:
      - Task 1's design; plan 046 (the pull form and append patches); plan 042 (`bench/stream-loop.bench.ts`, `plans/evidence/042-stream-loop-baseline.md`); `docs/sdk.md` "Draw agent JSON while it streams".
    - Options Considered:
      - Draw bound nodes only at `end()` — rejected: the acceptance is a streamed surface, and a table is usually the last and largest node.
      - A second stream type for bound documents — rejected: Task 1 found the two grammars share a reader. One `streamElements` with an optional `bound` keeps one loop for hosts.
      - Emit the bound form from `generateElementsSchema` — rejected in Task 1: element JSON has no expressions, so the template schema generator owns the form.
    - Chosen Approach:
      - Expand each closed bound node through the template engine inside the existing stream.
    - API Notes and Examples:
      ```sh
      liveframe gen catalog.json --template-schema --bound --manifest ephemeral.manifest.json --capabilities capabilities.json --out bound.schema.json --check
      ```
    - Files to Create/Edit:
      - `src/sdk/stream.ts`, `src/sdk/render.ts`: bound nodes in the stream.
      - `src/sdk/gen.ts`, `src/cli/liveframe.ts` (`--bound`), `src/cli/mcp.ts` (`generated_types` gains `bound`): the bound schema and digest.
      - `package.json` `gen:check`: one new checked fixture per generated form; the fixtures under `src/__tests__/fixtures/widgets/`.
      - `bench/stream-e2e.bench.ts`.
      - `src/__tests__/sdk-stream.test.ts`, `src/__tests__/sdk-digest.test.ts`.
      - `docs/sdk.md`, `docs/mcp.md`, `docs/spec.md` §7.2 and §13, `docs/adopters-0.5.md`, `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `streamed_bound_table_draws_resolver_rows_before_end`: fails if rows appear only at `end()` or come from the text.
    - `bound_stream_end_equals_the_whole_text_render`: fails if the two results differ.
    - `generators_emit_the_bound_form_and_no_row_values`: fails if a generated schema or digest contains fixture row data or omits `data` paths.
    - `bound_schema_fixtures_do_not_drift` (`gen:check`): fails when a generator changes without its fixture.
  - Notes (executed 2026-12-13):
    - Stream. `StreamElementsOptions` gains optional `bound: BoundInputs`, and `limits` is now `TemplateLimits` (`steps` bounds a bound document; it is stripped before the element build). The reader (`src/sdk/stream.ts` `Reader`) is unchanged; only the `Stream` driver changed. With `bound`, `childrenStart` skips a node carrying `$let`, `$if` or `$each` (it is not opened, so its subtree is not live) and otherwise expands the shell (the object without `children`) through the template engine, which must give exactly one element, then `build.open` as before. `closed` expands a closed node through the same engine into zero or more elements and passes each to `build.whole` in order (the root must give exactly one). `end()` takes `build.finish` when the stream stayed clean and `checkBound` accepts the whole text (each node was shape-checked alone, so cross-node rules such as depth are checked once there); otherwise it returns `renderBound(text)`. Inputs or a step limit that fail `renderBound`'s checks leave the stream with no build: nothing is drawn and `end()` reports through `renderBound`.
    - One engine. `src/template/render.ts`: `expand`'s body moved into `emitRoot`, which spends from an `ExpansionBudget` (`{ steps, nodes }`); the new internal `expandPart(template, owned, options, budget, pointers)` compiles a node as a template root and returns its elements without the one-root check. The nodes of one stream share one budget, so per-node expansions tick the same steps and count the same template nodes a whole render would (an element node ticks once on entry and an opened shell is never expanded again). `src/sdk/render.ts` gains the internal `checkedInputs`, the input check `renderExpansion` runs; `src/sdk/elements.ts` gains the internal `boundExpander` (inputs checked once, `state` defaulting as in `renderBound` through the shared `boundInputs`, template pointers under `/root` rebased to the node's pointer in the document) and exports `checkBound` internally. A scratch spy confirmed a clean bound stream ends without calling `renderTemplateAs`.
    - Generators. `generateTemplateSchema(…, { bound: true })`: the document is `{ $schema, $id: "urn:liveframe:bound-schema:1", title, $ref: "#/$defs/node", $defs }`, with the `$use` alternative and the `component`, `paramsSchema` and `schemaNode` definitions left out and the slot kind removed (`ephemeralKinds`); the non-bound output is byte-identical (`gen:check` passed before the new fixtures). `generateDigest(…, { manifest, bound: true })` adds "## Bound data": the directives, the full template operator table grouped by operand shape, `data.<alias>: <type>` per declared source, the `state` paths and the step limit; `bound` without `manifest` throws `TypeError`. Paths are shared: `dataSchemas(manifest, capabilities)` feeds both `knownPaths` and the digest. `operandText` now prints an object operand's members (`{in, as, index?, where}`) instead of `x`; no existing digest changed, because no tree operator takes an object operand.
    - CLI and MCP. `liveframe gen --template-schema --bound` and `--digest --bound` need `--manifest` (and so `--capabilities`); `--bound` elsewhere or without a manifest exits 2. The flag reading moved into `readGenFlags`, and both modes share `genInputs`, to keep `genFlags` under the complexity bound. `generated_types` takes `bound` (`generatedManifest` in `src/authoring/index.ts`): `bound` without `manifest` is `invalid-document` at `/manifest`, with another module at `/bound`; other modules still ignore `manifest`.
    - Fixtures. `gen:check` gains `src/__tests__/fixtures/widgets/bound.schema.json` and `bound.digest.md`, generated from the proof catalog and `conformance/corpus/common/bound-manifest.json` and `bound-capabilities.json` (Task 6's corpus inputs). `generateElementsSchema` and its fixture are unchanged.
    - Tests. `src/__tests__/sdk-stream.test.ts`: `streamed_bound_table_draws_resolver_rows_before_end` (4-character chunks; a tree taken before the trailing sibling holds the resolver's rows under a `menu` shell whose label is the evaluated `state.title`; every tree validates) and `bound_stream_end_equals_the_whole_text_render` (seven documents, including a root `$if`, an undeclared source, data failing its schema, `$each` after `children` and a `$use`, at chunk sizes 1, 4, 64 and whole; `end()` equals `renderBound`). `src/__tests__/sdk-digest.test.ts`: `generators_emit_the_bound_form_and_no_row_values` (row values rendered by `renderBound` appear in neither output; Ajv accepts the bound document and refuses the template wrapper, a `$use` and an undeclared path; the digest lists `data.rows` with its schema) and `bound_schema_fixtures_do_not_drift` (both fixtures `--check` clean, a stale copy reports drift, `--bound` without a manifest or with `--elements-schema` exits 2). `src/__tests__/authoring.test.ts`: `generated_types_returns_the_bound_form`.
    - Bench. `bench/stream-e2e.bench.ts` gains `streamE2e.<nodes>.boundPerFrame`: `streamLoopDocument`'s tree from a bound document (302 characters; rows from `data.rows` through one `$each`), through the guide's loop with `bound` passed to `streamElements`, ending on the same root as the element document, gated at 4,003 nodes under the same 500 ms. At load average 4.6: 8.6 ms at 1,003 nodes and 28.6 ms at 4,003 (perFrame element rows 13.3 and 62.4 ms). `bench/stream-elements.bench.ts` still passes its ratio gates (2.51× with a take per push, 2.07× with one take, budget 3×).
    - Docs and spec. Spec §7.2 (two paragraphs under "Data-bound ephemeral surfaces": the stream and the generated bound form; `bound?` in the `streamElements` signature), §7.2 emitters line, §13 CLI line and `generated_types`. `docs/sdk.md` "Bind an agent surface to data" (streaming and generating the bound form), `docs/mcp.md` (`generated_types` `bound`), the `streamElements` doc comment, `docs/adopters-0.5.md` LF-54 row, `CHANGELOG.md` Added line. Register: `./sdk` `StreamElementsOptions`, `./sdk/gen` `DigestOptions` and `./authoring` `createAuthoring` `widened`; `./sdk/gen` `TemplateSchemaOptions` reason and task extended.
    - Verification: `bun run check` at load average about 4: build, `gen:check`, typecheck, lint (13 infos, none new) and format passed; tests 3,292 pass, 6 skip, 5 fail, all this task's. `stream_e2e_bench_smoke` listed the bench's metric keys, so it now expects the four `boundPerFrame` keys. Four host-API scans (`src_is_host_api_free`, `compiled_output_is_host_api_free`, `sdk_bundles_for_browser_without_host_apis`, `host_api_free_subpaths_bundle_clean: authoring`) matched "the document." in a new `src/sdk/elements.ts` comment and in a digest line in `src/sdk/gen.ts`; both are reworded and `bound.digest.md` regenerated. After the fixes, `portability.test.ts`, `bench-json.test.ts` and `sdk-digest.test.ts` pass (33 tests), and build, `gen:check`, typecheck, lint and format pass again.
    - Later tasks: Task 8 reports a dropped node's errors from `push()`. In bound mode a failed expansion currently drops the node with no errors kept (`boundExpander` returns undefined); Task 8 must return the expansion's errors (already relocated to document pointers by `rebase` for elements, but template errors still point under `/root` of the node and need the node's pointer prefixed) alongside the build's. Task 9's reference holding applies to bound nodes unchanged, since they pass through `build.whole`.

- [x] Task 8: Report dropped nodes from `push()` and let the caller stop or continue (LF-58)
  - Amended by Task 1 (2026-12-12): design E.1–E.6. `push(chunk): Result<{ changed; errors?; lateMember? }>`, a widening of plan 046's object. The option is `onInvalid: "continue" | "stop"`, default `"continue"` (the owner's choice; today's behaviour). `lateMember` is Task 9's report (P.6).
  - Amended by Task 7 (2026-12-13): a bound stream (`bound`) also drops a node whose template expansion fails (`boundExpander` in `src/sdk/elements.ts` returns undefined and keeps no errors). `push()` reports those too: return `expandPart`'s errors with `/root` replaced by the node's document pointer, as `renderBound` would give them for the whole text. Add a bound case to `reported_pointer_and_kind_match_render_elements` (compared against `renderBound`).
  - Acceptance Criteria:
    - Functional:
      - `push()` returns `{ changed, errors? }`, with `errors` present only when non-empty: the errors of the nodes this chunk dropped that the stream itself checked (conversion errors from `convertShell` and `convertElement`, and the new slice of the build's errors from `build.open`, `build.whole` and `build.close`). A node under a dropped node is not checked, so `push()` does not report it; `end()` does. References resolve at the end, so `not-found` comes only from `end()`. Each error has the kind and the JSON pointer `renderElements` would give for the same node in the whole document, and the `nodeId` where one exists.
      - A stream with one bad node reports it at the chunk that closed the node, and the final result is unchanged: `end()` returns exactly what it returns today for the same text.
      - `onInvalid: "continue" | "stop"` (default `"continue"`). Under `"stop"`, the first push that reports errors returns `{ ok: false, errors }`, and so do every later push and `end()`, as for malformed JSON. Under `"continue"`, nothing about drawing or `end()` changes.
      - Reported errors are bounded by `maxErrors` (default 20) over the whole stream, then `addBoundMarker` once. Reporting never changes what is drawn. The build keeps its own bound and fails the stream when it stops, as today.
      - A node dropped by the build (`build.open`, `build.whole`, `src/sdk/stream.ts:638-639`, `:664-670`) reports the validator's errors, not only conversion errors.
      - Spec §7.2 and `docs/sdk.md` describe the report and show a loop that feeds an error back to the model mid-generation.
    - Performance: the reporting path adds no work for a valid document. `bench/stream-e2e.bench.ts` stays inside the budgets plan 046 gates, and `bench/stream-elements.bench.ts`'s ratio gate still passes.
    - Code Quality: the errors come from the `Reject` and the build the stream already runs; `checked()` (`:694-700`) returns them instead of clearing them. The stream's `Reject(1)` bound (`:567`) is replaced by the caller's `maxErrors`. No second validation pass.
    - Security: law 2: a dropped node is still never drawn; reporting does not relax any check. Error text follows the existing error format and carries no input values beyond what `renderElements` errors carry today.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the SDK reference.
      - `surgical-patch` — the errors exist and are thrown away; return them.
    - Library Documentation to Check Before Implementation:
      - none; read `src/sdk/stream.ts:563-757` and `src/sdk/render.ts:139-306` as they stand after plan 046.
    - Documentation Reviewed:
      - Task 1's design; request LF-58; spec §7.2; `docs/adopters-0.3.md` W2b; `src/sdk/stream.ts:640-643`, `:694-700`, `:613-618`.
    - Options Considered:
      - A callback option (`onError`) — rejected as the proposal: the request asks for the return value, and a pull-form stream already hands the caller one object per chunk.
      - Re-run `renderElements` on the partial text to find errors — rejected: quadratic, which LF-36 exists to remove.
    - Chosen Approach:
      - Return what the stream already computed, under a policy flag.
    - API Notes and Examples:
      ```ts
      const stream = streamElements({ validator, surfaceId, onInvalid: "continue" });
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
    - `stop_policy_end_returns_the_stop_failure`: fails if `end()` under `"stop"` returns anything but the failure `push()` returned.
    - `build_rejections_are_reported_too`: a node with a valid shape and an invalid prop; fails if only conversion errors are returned.
  - Notes (executed 2026-12-13):
    - Stream. `push(chunk)` returns `Result<StreamStep>`, `StreamStep = { changed; errors? }` (new export from `/sdk`), `errors` present only when non-empty. `StreamElementsOptions` gains `onInvalid?: "continue" | "stop"` (default `"continue"`). In `src/sdk/stream.ts`, `Stream` keeps a per-push `report`. `checked()` passes a failed conversion's `Reject` errors to `note()` before clearing them. `dropped(build)` reports the build's new slice (`build.errors` past `buildSeen`; the build's errors only grow) at the two drop sites, a refused `open` in `childrenStart` and a refused close or whole in `closed`. `note()` keeps at most `maxErrors` (default 20) over the stream, then `addBoundMarker` once. The stream's `Reject(1)` is now `Reject(maxErrors)`, so a bad node's conversion collects what `renderElements`'s would. Under `"stop"`, `stopped()` turns a non-empty report into the stream's `result` after the push (and in `end()`, after `reader.finish()`), so every later push and `end()` return that same object and `take()` returns undefined. Under `"continue"`, the drawing state machine and `conclude()` are untouched. `StreamBuild` needed no change: `open`, `whole` and `close` already kept their errors in `build.errors`.
    - Bound. `boundExpander` (`src/sdk/elements.ts`) returns `Result<readonly Element[]>` instead of `undefined`. `checkBound`'s errors (already relative to the node) get the node's pointer prefixed, and `expandPart`'s errors are `unwrap`ped from `/root` and then prefixed (`moved`), so they equal `renderBound`'s for the whole text. `Stream.expanded` reports them. A shell that does not expand to exactly one element is still dropped silently, and `end()` reports it.
    - Not reported by `push`, as designed (E.2): nodes under a dropped node, `not-found`, `stray()` values in `children`, and nodes after a late member (poisoned). There is no corpus case: the conformance runner does not cover streams.
    - Tests (`src/__tests__/sdk-stream.test.ts`, 8 new, 36 in the file pass): `bad_node_is_reported_at_the_chunk_that_closed_it` (the 4-character chunk holding the node's closing brace, reported once); `reported_pointer_and_kind_match_render_elements` (five element documents covering a build error, a conversion error, a refused open shell, a nested node and a duplicate key, at chunk sizes 1, 4 and whole, equal to `renderElements`'s errors; two bound documents, an undeclared source and an unknown operator in an open shell, equal to `renderBound`'s errors with `end()` equal to `renderBound`); `end_result_is_unchanged_by_reporting` (every `conformance/corpus/elements` case, bound ones with their `bound` inputs, at chunk sizes 1, 7 and whole: default and explicit `"continue"` give the same `changed`, the same taken trees and the same `end()`, which equals the whole-text render); `stop_policy_ends_the_stream_at_the_first_error`; `stop_policy_end_returns_the_stop_failure`; `continue_policy_keeps_drawing_valid_nodes`; `stream_errors_are_bounded_by_max_errors` (build errors with `maxErrors` 5 and the default 20, where the build's own bound fails the stream with the same count plus marker; conversion errors with `maxErrors` 4 report 4 plus the marker and leave the stream ok); `build_rejections_are_reported_too`.
    - Docs and spec. Spec §7.2 streamed element JSON: `onInvalid?` in the signature, `{ changed, errors? }` from `push`, and two paragraphs, one on what is reported, its pointers and its bound, and one on the policy (split to keep `spec_paragraphs_stay_short`). `docs/sdk.md` "Draw agent JSON while it streams": the return, "Invalid nodes" and "Stop or continue" bullets, and a loop that stops generation and feeds the errors back to the model. The `streamElements` doc comment, `docs/adopters-0.5.md` LF-58 row, `CHANGELOG.md` Added line. Register: `./sdk` `StreamStep` `added`; `StreamElementsOptions` reason extended (task `054 T7, 054 T8`); the `ElementStream` `changed` entry from 046 T5 names `StreamStep`. This is a widening against 0.5.0's `push` object, so no migration heading. `plans/evidence/049-acceptance-map.json` quoted the old spec sentence (`returns { changed }`); updated to the new one.
    - Bench (load average about 12, after a spike to 34 from other work on the machine): `bench/stream-elements.bench.ts` 2.43× with a take per push and 1.76× with one take (budget 3×); `bench/stream-e2e.bench.ts` perFrame 14.1 ms at 1,003 nodes and 65.9 ms at 4,003 (budget 500 ms), bytes 1.34× (budget 1.5×), boundPerFrame 30.7 ms at 4,003. These match Task 7's figures: a valid text takes no new path.
    - Verification: build, `gen:check`, typecheck, lint (13 infos, none new) and format pass. The full `bun run check` test step ran while other work held the machine at load average 14–34. Every non-browser failure from that run passes when rerun alone (`authoring`, `conformance-catalog`, `acceptance-script` after the map fix, `docs-spec-structure` after the paragraph split), as do `css-browser` (35) and `react-browser` (71). `conformance-dom-browser` and `packages/starter` `browser.test.ts` time out their first case and then fail every later one after the browser closes. Clean HEAD with this task stashed fails the starter file the same way at the same load, so the cause is the load, not this task. Rerun both browser files on a quiet machine before the release gate.
    - Later tasks: Task 9 adds `lateMember?` to `StreamStep` (now an exported type, so its register entry widens) and reports P.4's failed ancestor close through `dropped(build)`, which already reports a refused close.

- [x] Task 9: Draw `$ref` and fragment documents progressively (LF-58; backlog "Draw `$ref` and fragment documents progressively in `streamElements`")
  - Amended by Task 1 (2026-12-12): design P.1–P.7. A late member still ends progressive drawing, and `push()` reports it as `lateMember: <pointer>`. A held node holds its later siblings so every patch stays an append. Bracket matching proceeds only past a 2.5× ratio.
  - Acceptance Criteria:
    - Functional:
      - A node that holds a `$ref` marker or a relation prop naming a node is drawn once, for each target, the target node has been accepted by the build, along with every ancestor of it that is not an ancestor of the referencing node, and the target is ungated (P.1). A backward reference therefore draws when its node closes. A forward reference draws when the anchor's subtree below their common ancestor closes. The build resolves an anchored `$ref` as soon as that holds (P.2). A held node holds its later siblings in the same parent, so every patch stays an append (P.3). A drawn node whose target a failed ancestor close later removes ends progressive drawing for the rest of the stream, and the failed close is reported through Task 8 (P.4). A reference that never resolves is `not-found` at `end()`, as today.
      - A fragment under an element opens a transparent frame once its `key` is in, and its children are drawn as they close, under the fragment's id scope as `emitFragment` emits them. A root fragment still draws at close (P.5).
      - A member after `children` still ends progressive drawing, and the push that meets it returns `lateMember` set to that element's JSON pointer, once (P.6). The shell is not recovered.
      - Every tree the stream returns is valid, and `end()` equals `renderElements` for the whole text, including documents that mix references, fragments and late members.
      - The backlog item is closed. Its second part (finding element objects by bracket matching) is done only if `bench/stream-elements.bench.ts` shows a ratio against `renderElements` above 2.5× after this task (P.7); otherwise it stays in the backlog with the measured ratio.
      - Spec §7.2 and the `streamElements` doc comment (`src/sdk/stream.ts:820-833`) state the new drawing rules.
    - Performance: `bench/stream-elements.bench.ts` keeps its ratio gate against `renderElements` (3× today). `bench/stream-e2e.bench.ts` gains a reference-heavy and a fragment-heavy row inside the budget plan 046 gates.
    - Code Quality: reference resolution reuses the build's reference list (`src/sdk/render.ts:327`, `:677-705`) rather than a second resolver. The `Placed.references` flag (`:139`) is replaced by what the stream needs to know: which target ids a placed node still waits for, and `shell` stops refusing a shell that has references.
    - Security: law 2: a node is drawn only once its references resolve to an anchor in the same tree, so no tree ever carries a dangling id. The incremental validation of plan 046 (LF-35) still sees every drawn node.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the SDK reference.
      - `safe-refactor` — the stream's hold-back logic changes shape; bracket the change with the differential test.
    - Library Documentation to Check Before Implementation:
      - none; read `src/sdk/stream.ts:634-690`, `src/sdk/render.ts:184-306`, `:677-705`, `:1237-1265`.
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
    - `held_reference_keeps_patches_appends`: fails if a released node is drawn after a later sibling or a patch is not an append.
    - `late_member_is_reported_once_and_ends_drawing`: fails if `lateMember` is missing, repeated, or drawing continues.
  - Notes (executed 2026-12-14):
    - Build (`src/sdk/render.ts`). `Placed` is `{ nodes, refs, checks }`: the spans of the build's reference list and deferred node checks that the placed nodes made, replacing the `references` flag. New `StreamBuild` methods: `pending(span)` (unsettled reference indexes), `target(index)` (the id a reference names now, undefined for an unregistered anchor), `settle(placed)` and `drawable(node)`. `fragment(element, parent)` returns a keyed fragment's id scope; `emitFragment` was split so `fragmentScope` holds its checks. `settle` refuses a gated target, sets an anchored prop to the value `resolveReferences` will set (marking the entry `settled`), and checks the deferred nodes against a scratch sink (marking them `checked`). The bytes and expression nodes it adds early go into the counts `tree()` uses, so a drawn tree never undercounts. `resolveReferences` and the deferred checks still run at the end unchanged, so `finish` and its errors are byte for byte what `renderElements` gives. A shell's own references resolve into a `drawnProps` copy, never into the record, because the record's bytes are counted at close with the placeholder. `OpenNode` gains `referenceEnd`, `deferredStart` and `drawnProps`; `shell` stops refusing a shell with references once it is `drawable`.
    - Stream (`src/sdk/stream.ts`). Each opened element keeps `held` units (placed nodes, their ids, and for a closed element its drawn part) and `waiting` (reference indexes no drawn or held node satisfies yet). A placed child with no references and nothing held before it goes straight to `shown` (the fast path; a reference-free document pays nothing new). Otherwise it is held, and the whole held run is settled and drawn the moment `waiting` empties. The run is checked incrementally on each append: placements only reach the chain's top, so what references may name changes only there, and a prefix that failed once stays failed. P.1's ancestor rule follows from that: a target counts only once it is drawn or held in the same element, so its own ancestors below the shared one have closed. `visible` (the ids references may name) is built from the drawn children the first time a reference is checked, and a failed close removes the ids under it. A shell draws only once its own references name drawn nodes outside its open child. An element with a held child draws its shown children and then only the held child's drawn part, never its open child, so every take is an append. A closed element whose unit is held keeps drawing as it was (the partial), so it never vanishes and reappears. A unit whose settle fails marks the element `stuck`: nothing more is drawn under it, and `end()` reports why.
    - P.4 needed no extra code. A target counts only after its own ancestors below the shared one have closed successfully, so a later failed close can only be of a shared ancestor, which removes the referencing node with the target. `forget` keeps `visible` honest after a failed close. The failed close is reported through `dropped` (Task 8).
    - P.5. A fragment frame under an opened element opens through `convertShell`, which now converts a fragment's own fields with `rejectFragmentFields` (the same errors, in the same order, as `convert`), then `build.fragment`. Its children are placed into the nearest opened element under the fragment's scope. A root fragment draws at close, as designed. A fragment in a bound document also still draws at close: the bound expander has no fragment-shell path, and the spec says so.
    - P.6. `late()` poisons on an opened element or an opened fragment, and sets `lateMember` to the frame's pointer once. `push` returns it on that push only (`StreamStep.lateMember`).
    - P.7. At load 20–30 the measured ratio was 2.51–2.77× after the reference work, and HEAD gave 2.53–2.74× in interleaved runs. The owner chose to implement bracket matching (2026-12-14). The reader matches the brackets of an element object in a `children` array (`ELEMENT` token), watching only its own member names. When it closes without `children` it is `JSON.parse`d and reported as one `element` and `closed`. A member named `children`, a member name with an escape, nesting past the bound, or text `JSON.parse` refuses makes the reader read the buffered text again from the first brace (`again`), member by member, so the sink calls and error offsets are the same. Each character is read at most twice, so it stays linear. Measured with one take (CPU time, interleaved, agent-home): 1.68–1.72× `JSON.parse` + `renderElements` with it, 1.83–1.96× without, 1.81× at HEAD. With a take per push the bench stays at 2.4–2.7× (gate 3×). There, building one tree per push dominates rather than reading, so the backlog's estimate of 2× would need cheaper takes.
    - Bench. `bench/stream-e2e.bench.ts` gains `referencePerFrame` (each even row names the anchored odd row after it, each odd row names the title) and `fragmentPerFrame` (rows in keyed fragments of ten), both gated at 4,003 nodes under 500 ms and 1.5× bytes. They read 378 ms and 157 ms at load ~20, with bytes at 1.17× and 1.33×. `src/__tests__/bench-json.test.ts` lists their metric keys. A first version of the reference row chained every row to the next, so nothing could draw until the end. That is correct, but it exposed a quadratic rescan of the held run, now fixed by the incremental `waiting` (chain of 4,000: 220 ms, from 1,872 ms). At 4,000 references, about 75% of the reference row is the client's `validatePatched`, which rechecks every reference on each patch (326 ms over 379 patches), not the stream (112 ms). `bench/stream-elements.bench.ts` is unchanged: its gate holds.
    - Tests (`src/__tests__/sdk-stream.test.ts`, 44 pass). New: `backward_reference_draws_when_its_node_closes`, `forward_reference_draws_when_its_anchor_closes`, `fragment_children_draw_as_they_close`, `every_streamed_tree_validates_with_references_and_fragments` (27 mixed documents covering references to an uncle, a nephew, itself, an ancestor, a string id, a missing anchor, a duplicate anchor, a dropped target, shells with references, nested and keyed fragments, a bad fragment, a root fragment and late members, plus the elements corpus; every tree is validated and every patch applied), `stream_end_equals_render_elements_for_reference_and_fragment_documents`, `unresolved_reference_is_not_found_at_end`, `held_reference_keeps_patches_appends` (no diff fallback, no remove, ids extend in order), `late_member_is_reported_once_and_ends_drawing` and `bracket_matched_elements_read_as_member_by_member` (escaped member names, `children` after a leaf, `__proto__`, malformed leaves at chunk sizes 1, 5 and whole, deep nesting). Changed: `references_draw_when_the_text_ends` gave way to the two reference tests above. `stream_patch_falls_back_for_a_ref_document_and_a_late_member` became `stream_patch_falls_back_for_a_late_member_only`, because a reference document now draws as appends (`plans/evidence/049-acceptance-map.json` and `049-acceptance.md` were renamed to match). `taken_trees_equal_the_trees_the_old_push_returned` no longer pins `git-status`, the one corpus document with fragments, which now draws its fragment children as they close (103 trees at 7-character chunks against 0.4's 16). Its entry was removed from `fixtures/stream-0.4-trees.json`, and the other seven documents still match the 0.4 recording.
    - Docs and spec. Spec §7.2 gives the new `push` return, the reference drawing rule, the held-siblings rule and the no-dangling-id argument (law 2), fragments and `lateMember`, and drops "a `$ref` resolved at the end" from the patch fallback. `docs/sdk.md`, the `streamElements` and `StreamStep` doc comments, the `docs/adopters-0.5.md` LF-58 row, a `CHANGELOG.md` Added line, and the register's `StreamStep` entry (reason widened, task `054 T8, 054 T9`) all follow. `plans/backlog.md` closes the item with the measured ratios.
    - Verification: build, `gen:check`, typecheck, lint (13 infos, none new) and format pass. The full test step ran at load 20–40 and was cut off by the 40-minute timeout inside `packages/starter`: 3,277 pass. The failures were `stream_e2e_bench_smoke` (fixed: the new metric keys), the starter `browser.test.ts` cascade Task 8 recorded under load (first case times out, every later one fails after the browser closes), and `starter_overlays_open_in_the_surface_portal_after_hydration`. `packages/` rerun alone at load ~2: 370 pass, 0 fail, including the starter browser files. `src/` and `proof/` had finished in the cut-off run with only the smoke failure.
    - Later tasks: Task 10 should weigh two findings. First, `validatePatched` rechecks every reference per patch, which dominates a reference-heavy stream on the client. Second, `take()` builds one tree per push, which dominates the stream-elements ratio with a take per push. Both are candidates for the backlog.

- [x] Task 9a: Execute impact findings F1, F2 and F8 (owner's approval 2026-12-14)
  - Acceptance Criteria:
    - Functional:
      - F1: `docs/security.md`'s 0.5.0 audit gains entries for LF-53 (operators and lowering, locale records, template libraries), LF-54 and LF-58, each with the law it touches and a rejection test. `docs/security-checklist.md` gains a row for the data an agent's surface reads. The CHANGELOG summary names LF-53, LF-54 and LF-58. The adopters "Not delivered" row stops listing them. The README's root and `/sdk` rows name `localeRecordSchema` and `renderBound()`. `docs/templates.md` "When to choose TSX instead" stops sending all formatting to TSX. The architecture and SDK skill references name the new modules and the agent-written UI path.
      - F2: `validatePatched`'s incremental path checks only the references a patch can break: every new reference, and each kept reference whose target left (by id, even if it arrived again) or gained a `when` on it or an ancestor. Its result and errors still equal the whole walk's on the tree-patch corpus and the seeded patch streams.
      - F8: `RATE.formatNumber` and `RATE.formatDate` rise from 48 to 64. The spec, `docs/templates.md`, `docs/adopters-0.5.md`, the design note and the step-count test say 64.
    - Performance: on a 4,000-row tree where every row holds a reference, 399 ten-row append patches cost what they cost with no references (scratch measure below). `bench/stream-e2e.bench.ts`'s `referencePerFrame` row drops accordingly. The template bench's worst operator stays clearly under its 25 ns gate (F8).
    - Code Quality: no new module and no API change. `checkReferences` takes an optional list, `Changes` exposes the ids it added, and `seedFrom` copies its lists rather than filtering them when nothing left.
    - Security: law 2 holds. A reference skipped on the incremental path passed on the base, and its node and target are unchanged. Any doubt still goes to the whole walk, which reports every error.
  - Approach:
    - Skills to Use:
      - `surgical-patch` — the narrowest change in `acceptTouched`, bracketed by the differential tests.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `plans/evidence/054-impact-analysis.md` (F1, F2); `src/validate/patched.ts` (`acceptTouched`, `seedFrom`, `Changes`); `src/validate/tree.ts` (`checkReferences`); `src/validate/bindings.ts` (`isGated`); spec §10.
    - Options Considered:
      - Index kept references by target, so a removal checks only the references that name it — rejected: a second structure to carry in the record, when a patch that removes nothing (every stream patch) already skips the scan, and a removal's scan is a set lookup per reference.
    - Chosen Approach:
      - Profile the client side of the reference row, then skip what an accepted base already proves.
    - API Notes and Examples:
      - none; internal.
    - Files to Create/Edit:
      - `src/validate/patched.ts`, `src/validate/tree.ts`, `src/__tests__/patched.test.ts`, `docs/spec.md` (§10, the incremental path)
      - `src/template/expr/types.ts`, `src/__tests__/template-format.test.ts`, `docs/spec.md` (§7.6 "Date formatting"), `docs/templates.md`, `docs/adopters-0.5.md`, `plans/evidence/054-template-data-stream-design.md` (N.9)
      - `docs/security.md`, `docs/security-checklist.md`, `CHANGELOG.md`, `docs/adopters-0.5.md`, `README.md`, `docs/templates.md`, `.claude/skills/liveframe-execution/references/architecture.md`, `.claude/skills/liveframe-execution/references/sdk.md`
  - Test Cases to Write:
    - `kept_reference_is_rechecked_only_when_its_target_is_touched`: a kept reference fails when an ancestor of its target gains a `when` or its target is replaced by a gated node. An append that names an existing node, and a move of a target, are accepted with no whole walk. It fails if kept references are never rechecked (checked with that mutant).
  - Notes (executed 2026-12-14):
    - Profile (`bun --cpu-prof`, scratch script, not committed): inside `validatePatched`, the work that grew with the reference count was `Changes.has` and `isGated` from `checkReferences` over every kept reference, plus `seedFrom`'s five `filter` copies. Measured over 399 ten-row append patches on a 4,000-row tree: 108–122 ms with a reference on every row against 47–50 ms without, before; 37 ms against 34 ms after.
    - Code. `acceptTouched` notes how many references the seed kept before the arriving walk appends to the same list. `touchedReferences` returns only the new ones when nothing left and no gate was added, and otherwise filters by the rule above. `Changes.added()` gives the gated ids the patch added. `seedFrom` slices when nothing left. A first version read the kept count after the walk, so it took new references for kept ones; `validate_patched_equals_whole_validation_on_a_fuzzed_patch_stream` caught it at step 209.
    - Bench (load 4–6). `bun bench/ab.ts eacf428 bench/stream-e2e.bench.ts --runs 3`: `4003.referencePerFrame.ms` 0.690 [0.668, 0.784] (152.5 → 105.3 ms) and 0.741 [0.646, 0.748] (168.7 → 126.2 ms) in two runs, with cpuMs at 0.848 and 0.858, pass. The run's verdict was "fail" on `1003.everyChange.cpuMs` (1.204). A 12-round gated rerun (`--runs 6 --max-runs 12 --gate streamE2e.1003.everyChange.cpuMs`) reads 1.040 [0.950, 1.102], control 1.020, inconclusive; the 4,003-node row reads 0.971. Closed as noise (impact analysis F9).
    - F8. The rerun at load 2.5–5 put `$formatNumber` and `$formatDate` at 23.5–24.3 ns/step for 1 MiB inputs against the 25 ns gate. At 64 two runs read 19.0/19.8 and 13.7/16.1 ns/step at 1 MiB (worst 19.8–20.9). The default budget now formats about 14,500 values, not 19,000.
    - Docs. F1 as listed. Spec §10's incremental-path paragraph states the reference rule.
    - Verification: `patched`, `sdk-stream`, `surface-core-work`, `offered`, `parent-kinds` and `slot-kinds` pass (107 tests), as do `docs-spec-structure`, `docs-wording`, `security-guide`, `migration-guide` and `api-stability` (48), and `template-format`, `template-expr` and `corpus` after F8 (223, with the docs tests). `bun run demo:test` (158) and `bun run guide:test` pass. `bun run check` passed (recorded in Task 10).

- [x] Task 10: Analyze architectural impact and dispose of every finding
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
  - Notes (executed 2026-12-14):
    - Sweep: [`plans/evidence/054-impact-analysis.md`](evidence/054-impact-analysis.md). It covers all twelve areas (styling `None`: no addition reads or writes a theme, recipe, style prop or projected CSS), a law table per addition with the rejection test that holds each, the code-quality sweep and the bench rows before and after.
    - Dispositions (owner, 2026-12-14): F1 executed. F2 executed (recommended backlog). F3–F6 to the backlog: two existing entries updated, two new. F7: the first bench run (load 11–62) was discarded and rerun at load 2.5–5. F8, raised from that rerun, executed (recommended backlog): the format rates went from 48 to 64. F9, an A/B row that read 1.204 in three rounds, read 1.040 [0.950, 1.102] in twelve and is closed as noise. F1, F2 and F8 landed in Task 9a.
    - Code quality: 21 register entries carry a plan 054 task (6 `added`, 12 `widened`, 3 `changed`), and `api-stability` and `migration-guide` pass. `git diff --diff-filter=MDR 9bf6528 HEAD -- conformance/` touches only `conformance/runner/fixtures.json`, with 244 lines added and none removed. 65 files were added, and no existing corpus expectation or hash vector changed. Every format change is additive under the existing ids.
    - Performance: the template, stream-elements and stream-e2e stages ran twice, interleaved, against a `9bf6528` worktree. No existing row moved beyond the run-to-run spread. The worst render under the default budget with the new operators is about 15 ms (`$sort` over strings) and about 20 ms (formatting at rate 64).
    - MCP, demo host and QuickJS runner: `generated_types` takes `bound`, and `pack_draft` and `render_scenarios` handle a dependent template. The demo host is unchanged and shows none of the additions (F6). The QuickJS runner's own walk covers template packages (F4).
    - Verification: `bun run check` passed: build, `gen:check`, typecheck, lint and format, then 3,314 tests pass, 6 skip, 0 fail across 247 files in 44 minutes. `bun run demo:test` (158 pass) and `bun run guide:test` pass. The browser-engine runs (`LIVEFRAME_BROWSER=webkit|firefox bun run test`) and `bun run release:gate` from the whole-plan verification were not run here; they belong to plan 056's release run.

## Verification (whole plan)

- `bun run check`
- `bun run bench` (includes `bench/template.bench.ts`, `bench/stream-elements.bench.ts`, `bench/pack-libraries.bench.ts`, `bench/stream-loop.bench.ts` and `bench/stream-e2e.bench.ts`)
- `bun test --conditions liveframe:source ./src/__tests__/template-expr.test.ts ./src/__tests__/template-render.test.ts ./src/__tests__/template-package.test.ts ./src/__tests__/sdk-elements.test.ts ./src/__tests__/sdk-stream.test.ts ./src/__tests__/sdk-digest.test.ts ./src/__tests__/corpus.test.ts ./packages/runner-quickjs/src/__tests__/engine.test.ts`
- `LIVEFRAME_BROWSER=webkit bun run test` and `LIVEFRAME_BROWSER=firefox bun run test` (the case-insensitive filter in both adapters)
- `bun run demo:test` and `bun run guide:test`
- `bun run release:gate`

## Compromises Made

- `$count` is declined: `$len` over `$filter` counts the same rows at the same cost (Task 1, decision 2026-12-12).
- Formatting covers numbers (decimal and percent) and dates in UTC or at a fixed offset, from a record the host supplies. IANA time zones, plurals, currency and messages stay the host's (`docs/localisation.md`). The library ships no locale data; the three test records were written by hand from CLDR 48.
- `$lower` is the Unicode default lowercase mapping (`toLowerCase`), not case folding. Engines agree for characters whose case mapping their Unicode versions share; the spec states that residual rule.
- Every template runner, `quickjsRunner` included, evaluates templates on the host. Cross-engine parity for templates therefore rests on the library's own sort and format arithmetic, which the tests also run inside QuickJS.
- The 64-component bound counts all of a package's own components plus every imported one the template reaches (T.5). This is stricter only for own components that no root reaches.
- `liveframe check-packages` verifies a dependent template package against its pins only, without libraries, as it does for code.
- In a bound stream a fragment draws at close, and `push()` drops a shell that does not expand to exactly one element without an error; `end()` reports it (F5, backlog).
- Streams have no conformance corpus or suite, because the library's `streamElements` is the only implementation. `end_result_is_unchanged_by_reporting` runs it over every `elements` corpus case instead.
- `git-status` left the 0.4 stream recording (`src/__tests__/fixtures/stream-0.4-trees.json`): its fragment children now draw as they close.
- The take-per-push ratio stays at 2.2–2.7× against its 3× gate, because `take()` builds one tree per push (F3, backlog).

## Further Actions

- **Widen the take-per-push margin of `bench/stream-elements.bench.ts`** (P4; backlog, updated): build each taken tree from the last one so that the unchanged spine is shared. Why: reading is no longer the cost.
- **Share the library-graph walk between the core and the QuickJS runner** (P4; backlog, updated): the runner's copy now also covers template packages. Why: two copies of a security bound drift.
- **Draw fragments progressively in a bound stream, and report a shell that does not expand to one element** (P4; backlog, new). Why: parity with element streams, and `push()` errors complete mid-generation.
- **Show the plan 054 template additions in the demo host** (P3; backlog, new). Why: no running example shows a locale source, a library pin and a live filter together.
- **Plan 056:** list the new corpus and vector paths and `schemas/locale-record.json` in the baseline coverage, and recheck the format rows (F8), `1003.everyChange.cpuMs` (F9) and the take-per-push margin on the quiet hosted bench.
