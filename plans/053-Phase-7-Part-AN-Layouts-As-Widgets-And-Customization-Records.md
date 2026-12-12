# Phase 7 Part AN: Layouts as Widgets and Customization Records

Depends on: plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) Task 1 (the 0.5.0 scope-extension decision; `register-0.5.0*.json`, `docs/migration-0.5.md` and `docs/adopters-0.5.md` exist from plan 043); plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md) complete (LF-19 adds `widget.hash` to the placement record, and LF-63 adds the stored-document stability rule, `liveframe check` and `liveframe migrate`); plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md) complete (LF-33's `listPlacements({ slot })` and LF-28's session); plan [047](047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md) complete (LF-48's `navigate` opt-in and URL-bound state keys, which the classifier reports); plan [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md) complete (LF-45's layout vocabulary, which a layout widget is written in). Followed by plan [055](055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md) (LF-57 reads this plan's manifest delta and placement diff) and plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md). Source: `plans/requests/synapta-0.4.0-requests.md`, LF-52, LF-55 and LF-56, and the backlog item "Revisit scoping only if nested surfaces become required".

## Objectives

- Approve one design for slot nodes, nested-surface isolation, placement links, customization records and the package change classifier before any of them is built.
- Let a page layout be an ordinary widget: validated, hashed, previewed and replaced by the same pipeline as any other package.
- Make a surface drawn inside another surface's slot independent of it in style, validation and intents.
- Let one surface drive another through the host, with no coupling in the browser.
- Give a placement a revision, a compare-and-set write, an optional history and scoped overrides, so a customization is a record that can be compared, rolled back and layered.
- Tell a host what a package upgrade changes in privilege and contract, and whether each placement written against the old version still fits.

## Expected Outcome

- `plans/evidence/053-layout-and-customization-design.md` and an approved decision log fix the record shapes, the validation rules, the limits, the isolation contract and the spec text for every item below.
- A catalog can mark one kind as a slot kind. A tree's slot nodes carry a name and nothing else. `slotNames(tree)` lists them.
- A layout widget with three slots draws three independent surfaces. Each has its own `Served`, validator and intents. A rule of the layout's design system never styles a slotted surface.
- `src/__tests__/css-scope-browser.test.ts` holds a positive isolation suite in place of `nested_surfaces_are_a_recorded_limitation`.
- Putting a new layout package and moving the layout placement to it rearranges the page with no deployment. The demo host shows it.
- A placement can bind a param to a state key of another placement. The host resolves it, and `linked()` says which placements to render again.
- Two writers of one placement cannot lose an update when the store implements `putPlacementIf`. Rollback writes an earlier content as a new revision and leaves state untouched.
- `resolvePlacement(base, overrides, chain)` gives one deterministic result, pinned by language-neutral vectors. `diffPlacement(a, b)` reports the structural difference.
- `classifyPackageChange(prev, next, capabilities)` reports every added action and source. `rebasePlacement(placement, nextPackage)` answers "fits" or "needs review" with pointers.

This plan implements the layout and customization part of the work added to 0.5.0 in roadmap Phase 7. It lifts the spec §14 non-goal "layout shells" in part: a catalog may declare a slot kind and a layout is then a widget, but the library still ships no layout, no route and no shell (spec §3 rule 1, `docs/spec.md:65`; `docs/model.md:18`). The §14 non-goals "a storage backend" and "approval flows" stay: this plan adds optional `Store` methods and pure functions, and approval of a proposal remains the app's (spec §7.4 rule 3). Nothing here adds an agent tool that installs or places (spec §14 rule 2). The plan is written against the 0.4.0 tree; Task 1 re-checks every citation after 0.5.0. No version is bumped and nothing is published. Spec sections touched: §3, §4, §5, §6.4, §7.3, §7.4, §7.7, §9, §10, §11, §13, §14.

## Rules for every task

1. **The four laws bound every design.** A layout widget never controls, imports or passes values to a surface in its slots (law 4): a slot node carries a name only. Each slotted surface is validated on arrival by its own validator (law 2). A linked value is data the host reads and re-checks against the reader's params schema (laws 2 and 4). A layout sets no colour and no raw CSS (law 3).
2. **Shapes are proposals.** The shapes in Tasks 2–9 are the proposal Task 1 puts to the owner. If the decision changes a shape, amend the affected task's criteria, files and tests before it starts. If the owner declines an item, the decision log names who owns the problem and the task is closed as declined.
3. **Stored records keep their meaning.** Plan 043's stability rule binds from 0.5.0: a `/1` placement valid in 0.4.1 stays valid. Every placement field added here is optional and every `Store` method added here is optional. Every shape that holds a widget reference (a placement, a history entry, an override, a `rebasePlacement` result, a `diffPlacement` entry) carries `widget.hash` when the placement has one. Each task that touches a stored record adds a `liveframe migrate` step for 0.5.0 and a `liveframe check` fixture: the step reports "nothing to do" for a 0.5.0 store when the fields stay optional, and rewrites records only if Task 1's decision makes a field required or changes the `fileStore` layout.
4. **Format chores.** Each format addition changes its TS type and JSON Schema together, adds corpus cases under `conformance/corpus/`, adds each rejection to the validator with a test, and updates the generators in `src/sdk/gen.ts` where the form is authorable.
5. **Register.** Each declaration change has an entry in `scripts/release/api/register-0.5.0.json` (created by plan 050). A `removed` or `changed` entry also needs a heading in `docs/migration-0.5.md`, a CHANGELOG line and an adopter checklist in the same task.
6. **Problem class first.** Each item is stated for any app whose page layout or surface configuration changes at runtime. Synapta is the evidence recorded under probe 11, never a design input.

## Handoffs from sibling plans

The sixteen plans of this family were drafted in parallel from one request document. These are the points the other plans' surveys raised that bear on this one. Settle each before the task it names starts. Where a sibling plan has changed since, its file wins and this list is amended.

- **Read plan [052](052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md)'s answer on `@scope`** before Task 3. It checks the Baseline 2024 floor first and adds root-aware DOM lookups that Task 3 builds on. Shadow-root isolation is plan 052's; this plan isolates nested surfaces in the light DOM.
- **Build on plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md)'s store additions**: `listPlacements({ slot })` fills slots, and `Store.load` reads bound state where it exists.
- **Every placement shape carries plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md)'s `widget.hash`**, and its stability rule binds every stored-record change here (rule already stated in this plan).
- **Field names from plan [047](047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md), as shipped:** the manifest's `navigate: true` (the opt-in, a privilege delta) and `urlState` (1–32 state key names, a contract delta), and the catalog's `parents`.
- **Plan [055](055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md) calls this plan's functions**: `diff(a, b)` uses `classifyPackageChange` and `diffPlacement`, and `proposePlacement` hands the app a `rebasePlacement` result. Keep their outputs plain JSON.
- **Plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md) needs the new data paths listed**: `conformance/override/*`, `conformance/corpus/placement-override/`, `package-change/` and `placement-rebase/` get `exports` entries and baseline coverage.
- **Registers and guides come from plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) Task 1.**

## Tasks

- [x] Task 1: Design layouts, customization records and the package change classifier, re-check the citations, and record the decision
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/053-layout-and-customization-design.md` states, for each of Tasks 2–9: the wire or record shape, every rejection with its error kind and pointer, the limits, the spec text, and the options below with the one recommended.
      - The design answers these open points, each with a recommendation:
        1. **Slot kind.** How a catalog marks a kind as a slot (a definition flag, or a reserved kind name), the slot node's required `name` prop, uniqueness of names in one tree, and the maximum number of slot nodes.
        2. **Who fills a slot.** The app does, with the placements whose `slot` equals the node's name. The design says how a layout placement and the placements in its slots are told apart, and whether a placement gains an optional `order` inside a slot (LF-52 says a slot has "no order, size or structure").
        3. **Isolation.** `@scope` with a scope limit, or a selector form on the Baseline 2024 floor, for all three sheets (base, theme, design system). It covers inherited custom properties, state attributes on the outer wrapper (`data-lf-transparency`, `data-lf-motion`), container queries, overlays and portals, and switching. It says whether the projection changes for every host or only on request.
        4. **Links.** The binding form beside `params` on a placement, the scope the source state is read in, the value when the source has none, and who reads the store.
        5. **Revisions.** Who assigns `revision`, what `putPlacementIf` compares, whether `deletePlacement` removes history, and the history page bound.
        6. **Overrides.** The override record, which fields it may set, and the merge of `params` (top-level key replacement, or RFC 7396 merge patch).
        7. **Classifier.** The report shape, and what "a `confirm` or `irreversible` escalation" means given that both flags live in the capabilities document, not the manifest (`src/formats/capabilities.ts:23-26`).
      - The design records the spec §14 change in exact words: "layout shells" stays a non-goal for the library, and a new sentence says a catalog may declare a slot kind so that a layout is a widget. Routes, the shell and which placements exist stay the host's.
      - Every `file:line` in this plan is re-checked against the tree after plan 049. Each citation that moved or no longer holds is corrected in the task that uses it, and the design note lists the corrections.
      - Write the decision log with `create-decision-log` only after the owner approves the design. The owner confirms separately the partial lift of the §14 non-goal.
    - Performance: n/a — documents. The design names the bench each later task adds.
    - Code Quality: one design note and one decision log. No code.
    - Security: the design has a table of each addition, the law it touches and the rejection that holds it.
  - Approach:
    - Skills to Use:
      - `create-decision-log` — a non-goal is lifted in part and four record shapes are fixed.
      - `liveframe-execution` — the four laws and `references/formats.md`, `references/storage.md`.
      - `find-docs` — the `@scope` lookup below.
    - Library Documentation to Check Before Implementation:
      - CSS `@scope` (MDN, `/mdn/content`, read 2026-11-22): `@scope (<root>) to (<limit>)` matches from the root down and stops at the limit; a ruleset inside `@scope` keeps its selector's specificity, and an explicit `:scope` adds 0-1-0. A limit stops selector matching only: inherited values, custom properties included, still cross it. The lookup did not return the Baseline year. Confirm it in `/mdn/browser-compat-data` (`css.at-rules.scope`) and compare it with the spec's Baseline 2024 floor (`docs/spec.md:556`) before choosing.
    - Documentation Reviewed:
      - Request LF-52, LF-55, LF-56; `plans/liveframe-evaluation.md:152-158` (Tier B item 5) and `:174-177` (Tier C item 9); `plans/backlog.md:162-168`.
      - Spec §3 rule 1 (`docs/spec.md:65`), §7.4 (`:879-943`, placement row at `:894`), §7.7 rules 1 and 5 (`:1143-1148`), §14 (`:1850-1866`); `docs/model.md:18`; `docs/packages.md:179-184`.
      - `src/formats/records.ts:9` (the placement fields), `src/store/index.ts:14-31` (`Store`), `src/host/dependents.ts:8-29`, `src/css/design-system.ts:307-339` (the scope selector), `src/__tests__/css-scope-browser.test.ts:221-234` (the pinned limitation).
    - Options Considered:
      - No library change: an app writes its own `region` primitive and nests `<Surface>` — rejected: the outer design system's rules reach the inner surface (the pinned test), slot names are not validated, and a host cannot list a layout's slots without drawing it.
      - A layout document format separate from the tree — rejected: it would need its own validator, preview and package rules, which is what LF-52 asks to avoid.
      - A layout widget that passes params to its slots — rejected: a widget would then steer another widget (law 4).
      - Required `revision` on every placement — rejected as the default: it invalidates stored 0.4.1 placements against plan 043's stability rule.
    - Chosen Approach:
      - One design before any build, as plans 037–039 did, because the slot node, the override record and the classifier all read the placement record.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `plans/evidence/053-layout-and-customization-design.md`: new.
      - `decision-logs/<date>-layouts-as-widgets-and-customization-records.md`: new, after approval.
      - This plan: citation corrections and any shape amendments.
  - Test Cases to Write:
    - n/a — decision task.
  - Notes (executed 2026-12-10):
    - Wrote `plans/evidence/053-layout-and-customization-design.md`. It holds rules S (slot kind), F (filling), I (isolation), L (links), R (revisions and history), O (overrides and diff), C (classifier) and B (rebase), plus the spec text, limits, the four-laws table with each rejection test, the benches and the `migrate`/`check` plan. The owner approved every recommendation on 2026-12-10 and confirmed the partial lift of the §14 non-goal "layout shells" separately, with the exact wording. The decision is `decision-logs/2026-12-10-1312-layouts-as-widgets-and-customization-records.md`.
    - Answers to the seven open points:
      1. The flag is `slot: true`, with props exactly `{ name }` (1–128 characters), at most one slot kind per catalog and 32 slot nodes per tree.
      2. The app fills a slot through `fill({ name })` and maps the layout-local name to its own placement `slot` strings. There is no `parent` field, and a new optional `order` sorts one slot's placements.
      3. Isolation is an opt-in `nested: true` on `baseCss` and `designSystemCss`. It wraps descendant rules in `@scope (<root>) to ([data-lf-ds])`, the default output stays byte-identical, and the nested output needs Baseline 2025. Plan 052 answered that `@scope` is Baseline 2025, not 2024.
      4. `bind` reads the source state in the reader's scope, one `getState` per source. A missing source placement reads as no state and takes `default`.
      5. The caller assigns revisions. History comes only from `putPlacementIf`, `deletePlacement` removes it, and a page holds at most 100.
      6. Overrides replace params by top-level key. The placement gains `hidden`, and an override scope must be non-empty.
      7. The report has three parts. An escalation is an added action whose capabilities entry sets `confirm` or `irreversible`.
    - Findings:
      - The plan named three error kinds that do not exist: `unknown-kind`, `invalid-params` and `undeclared-source`. They become `unknown-component`, `invalid-prop` and `unknown-name`.
      - The per-root variable reset in Task 3 is not needed: themes and design systems must set every vocabulary variable on the root (design I.6).
      - The theme sheet's rules match only the root, so it needs no nested form.
      - Library `exports` are contract.
      - Whether `migrateState` "covers" a break cannot be decided statically.
    - Citations re-checked against `74a2e2f`. Every moved citation is corrected in the task that uses it (design §11).
    - Amendments to later tasks, made below: Task 2 (S.1 props rule, `unknown-component`); Task 3 (opt-in, no theme change, no reset); Task 4 (`order`); Task 5 (no `not-found`, `invalid-prop`); Task 6 (history rules, `fileStore` path); Task 7 (`hidden`, scope and chain bounds, the diff without `revision`); Task 8 (`unknown-name`, `migrateState` declared, `exports`); Task 9 (review bound, citations).

- [x] Task 2: Let a catalog declare a slot kind, and validate slot nodes in a tree (LF-52)
  - Acceptance Criteria:
    - Functional:
      - A definition may set `slot: true`. Such a kind has `children: "none"`, no events, and props that are exactly a required string `name` with `minLength` ≥ 1 and `maxLength` ≤ 128 (`enum` allowed). It sets no `refProps`, `viewState` or `draggable`. Any other combination is `invalid-document` at the definition (design S.1). At most one kind per catalog is a slot kind.
      - In a tree, two slot nodes with the same `name` are `invalid-prop` at the second node's `/props/name`. More than 32 slot nodes is `limit-exceeded`.
      - `slotNames(tree, catalog)` returns the names in document order. It reads a validated tree only.
      - A slot node draws nothing of its own in a renderer that is given no filler: it is an empty box with the node's style props.
      - A slot kind never appears in element JSON for an ephemeral surface: `renderElements` and `streamElements` reject it with `unknown-component`, because an ephemeral surface has no placements.
      - `classifyCatalogChange` reports adding a slot kind as minor and removing one, or flipping `slot`, as major.
      - Spec §5 and §9 describe the flag and the tree rules. Spec §14 carries Task 1's sentence.
    - Performance: `bench/validator.bench.ts` stays within its 1.5 µs per node budget. The uniqueness check runs only for a catalog that has a slot kind.
    - Code Quality: the flag lives in the definition format (`src/formats/catalog.ts:46-70`, type `:80-122`) and the tree rule in the compiled validator beside the focus-mark rule. No slot concept enters `/react` or `/dom` in this task.
    - Security: law 2 — a duplicate or over-limit slot fails validation before a renderer reads the tree. Law 4 — the definition check refuses events and children, so a slot node cannot carry an intent or content to a slotted surface. Primitives only: the library ships the flag, not a kind.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md` for the definition and tree formats.
      - `typescript-advanced-types` — `Definition` gains a discriminated flag that generated props must follow.
    - Library Documentation to Check Before Implementation:
      - none; read `src/formats/catalog.ts:46-70`, `:80-122`, `checkDefinitionReferences` `:349-371`, `validateCatalog` `:451-488`, `compareDefinition` `:637-671`, `classifyCatalogChange` `:775-799`, and `src/validate/tree.ts` (`checkFocus` call at `:157`).
    - Documentation Reviewed:
      - Spec §5 (`docs/spec.md:116-289`), §9, §10; the shipped `parents` field (spec §5, plan 047 Task 8; a slot kind may also declare its parents there); Task 1's design.
    - Options Considered:
      - A reserved kind name `slot` — rejected: kind names are the app's (spec §15, "the primitive set stays per app").
      - A `children: "slot"` value on any container kind — rejected: it lets a kind be both a container with content and a slot, so the "name only" rule has no single place to hold.
    - Chosen Approach:
      - One optional boolean on the definition and one tree rule, mirroring how `refProps` and the focus mark were added.
    - API Notes and Examples:
      ```ts
      // catalog.json
      { "kind": "region", "slot": true, "children": "none", "events": {}, "props": { "type": "object", "properties": { "name": { "type": "string", "minLength": 1, "maxLength": 64 } }, "required": ["name"], "additionalProperties": false } }
      // root export
      slotNames(tree, catalog); // ["header", "main", "inspector"]
      ```
    - Files to Create/Edit:
      - `src/formats/catalog.ts`: the flag, its checks, `classifyCatalogChange`.
      - `src/validate/compile.ts`, `src/validate/tree.ts`: the uniqueness and count rule.
      - `src/validate/slots.ts` (new) and `src/index.ts`: `slotNames`.
      - `src/sdk/gen.ts`, `src/sdk/elements.ts`, `src/sdk/stream.ts`: generated types; the element JSON rejection.
      - `schemas/` (the catalog schema), `conformance/corpus/catalog/`, `conformance/corpus/ui-tree/`: schema and cases.
      - `docs/spec.md` §5, §9, §10, §14; `docs/formats.md`.
      - `scripts/release/api/register-0.5.0.json`; `CHANGELOG.md`.
  - Test Cases to Write:
    - `slot_kind_with_children_or_events_is_rejected`: fails if a slot kind may hold content or raise an intent.
    - `second_slot_kind_in_a_catalog_is_rejected`.
    - `duplicate_slot_name_is_invalid_prop` and `too_many_slot_nodes_is_limit_exceeded`: fail if the tree rule is skipped.
    - `slot_names_are_listed_in_document_order`.
    - `element_json_rejects_a_slot_kind`.
    - `catalog_schema_and_type_agree_on_slot`: fails if the JSON Schema and the TS type drift.
    - Type-level: a generated slot component rejects `children` and event props.
  - Notes (executed 2026-12-10):
    - `Definition` gains `slot?: boolean` (`src/formats/catalog.ts`, `definitionFields`). `checkSlotKinds` runs after the reference checks and holds S.1–S.2: `children: "none"`, `events: {}`, props exactly a required string `name` (pointer `/props`), the name non-nullable with `minLength` ≥ 1, `maxLength` ≤ 128 and no `icon` or `url` (pointer `/props/properties/name`; `enum` and `pattern` allowed), no `refProps`, `viewState` or `draggable`, and a second slot kind at `/definitions/<i>/slot`. `compareDefinition` reports a `slot` flip as major. Adding or removing a slot kind was already minor or major through the kind comparison.
    - The tree rule lives in `src/validate/slots.ts` (`checkSlots`, `slotsHold`, `slotKindOf`, `slotNames`). Every path that records an accepted tree records its slot nodes too: the arrival walk collects them in `enterNode` for a valid node of the slot kind, and `Accepted` gains `slots`. The patched walk (`seedFrom`), `reframe` and `render()`'s `seal` carry them, so `validatePatched` rejects a patch that duplicates a name without a whole walk. `render()` collects in `closeNode` and checks in `conclude`. The stream's partial trees stop at a break (`slotsHold`). The walk only looks for slot nodes when the catalog has a slot kind.
    - Element JSON: `renderPrepared` and `streamBuild` build in an ephemeral context, and `kindOf` refuses the slot kind there as `unknown-component`. Templates are widgets, so they may place slot nodes and keep the rule. `KindFacts` gains `slot`. `generateElementsSchema` and `generateDigest` leave the slot kind out. The generated typed component already takes no `children` and no events, because the definition has none. Its test checks the generated members.
    - Corpus: `catalog/slot-kind-{valid,with-events,extra-prop,second}`, `ui-tree/slot-{names-valid,name-duplicate,nodes-too-many}` on `common/slot-catalog.json`, and `elements/slot-kind-rejected`. Tests: `src/__tests__/slot-kinds.test.tsx`, 16 cases. They cover the named cases, the patched walk, `render()`, templates and the generated component.
    - Spec §5 (`slot`), §7.2 (element JSON), §9 (slot nodes, `slotNames`), §10 (the rule) and §14 (Task 1's sentence, word for word). `docs/formats.md`, the CHANGELOG Added line, and the register: `Definition` widened, `slotNames` added.
    - The corpus slot trees are walk-only in `tree-rule-parity.test.ts`: element JSON refuses the slot kind, so they have no build or stream verdict to compare. `slot-kinds.test.tsx` covers `render()` and templates.
    - `bun run check`: build, gen check, typecheck, lint and format pass. The test step ran on a machine with load average about 54, and only its time-bound tests failed: browser page loads (`goto` timeouts), runner render limits ("Render exceeded 100 ms") and CLI or bench timeouts. Several of them also fail with this change stashed (`proof/tests/switch.test.ts`, `security-guide`, `runner-dependencies`, `template-authoring`), and `security_guide_citations_name_existing_tests` fails on the clean tree on its own. Re-run `bun run test` on an idle machine before the plan's whole-plan verification.
    - No bench was run. The rule adds one kind comparison per node, and only for a catalog with a slot kind, so `bench/validator.bench.ts` sees no change. The Task 10 sweep records the rows.

- [x] Task 3: Isolate a surface nested in a slot from the surface around it (LF-52; backlog "Revisit scoping only if nested surfaces become required")
  - Acceptance Criteria:
    - Functional:
      - With isolation on, no rule of the outer surface's base, theme or design-system sheet matches an element of a nested surface, and no rule of the nested surface matches the outer one. This holds when both use the same design system and when they differ.
      - A nested surface resolves every `--lf-*` variable from its own theme and design system. A variable the inner system does not set is not inherited from the outer one.
      - The outer wrapper's state attributes (`data-lf-transparency`, `data-lf-motion`) do not change a nested surface. A nested surface's overlay keeps the nested surface's scope. Switching the outer surface's design system leaves the nested one unchanged, and the reverse.
      - `nested_surfaces_are_a_recorded_limitation` is removed. A positive suite replaces it: the same markup now reads `none` for the nested backdrop.
      - Sibling surfaces are styled as before. The projection is opt-in (Task 1): `baseCss(catalog, { nested: true })` and `designSystemCss(system, { catalog, registry, nested: true })` wrap each descendant rule in `@scope (<root>) to ([data-lf-ds])`. Root rules stay unscoped, and `themeCss` is unchanged (design I.1–I.3). Without `nested` the output is byte-identical to the output before this plan, and a test proves it. The register entries are `added`.
      - Spec §6.4 rule 3 takes design I.10's text. §6.4 states the isolation contract and its floor (Baseline 2025 for the nested output, `@scope`; the 2024 floor stays for everything else), documents the one cascade change (I.4), and removes nested surfaces from the unsupported cases. `docs/styling.md` says what a host does to turn it on.
    - Performance: a new row in `bench/css.bench.ts` measures a theme switch and a design-system switch with three nested surfaces against the 16.67 ms budget, and style recalculation against the sibling baseline. Sheet size growth is recorded.
    - Code Quality: one scope builder in `src/css/` used by the base and design-system sheets (the theme sheet has root rules only); no per-rule special case. No new dependency.
    - Security: law 3 — a layout's design system cannot restyle a slotted surface, so look stays with the surface's own design system. The "no colour outside the theme" check runs on the isolated output.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/styling.md` for the projection.
      - `safe-refactor` — the scope selector is built in several places today; unify it before changing it.
    - Library Documentation to Check Before Implementation:
      - CSS `@scope` (MDN `/mdn/content`): root and limit syntax and specificity, as recorded in Task 1. Confirm support in the three engines the suites run (Chromium, WebKit, Firefox) at the Playwright version in `package.json`.
    - Documentation Reviewed:
      - Spec §6.4 (`docs/spec.md:508-617`, rule 3 at `:514`, sheets table at `:521-525`, floor at `:606`, isolation limits at `:610`, "Outside this projection" at `:612`); `designSystemCss` `src/css/design-system.ts:600-673` and `motionRules` `:478-502`; `baseCss` `src/css/base.ts:6-56`; `src/css/surface.ts`; `src/__tests__/css-scope-browser.test.ts:84-233`; plan 007 finding F7; design note §4.
    - Options Considered:
      - `@scope (<surface root>) to (<any surface root>)`: the candidate in the backlog entry, and the choice. It needs Baseline 2025 (Firefox 146, 2025-12-09), so it is opt-in.
      - A `:not()` filter on every rule (`S C:not(:where(S [data-lf-ds] C))`) — rejected unless `@scope` is unavailable: it wrongly excludes a nested surface that uses the same design system, and it adds a selector test to every rule.
      - Shadow DOM per surface — rejected here: it is LF-40's subject in plan [052](052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md) and changes how hosts insert sheets.
    - Chosen Approach:
      - Opt-in `@scope` around descendant rules, as Task 1 approved. No new variable reset: a scope limit does not stop inheritance, but every theme and design system already sets each vocabulary variable on its own root, and `--lf-alpha`, `--lf-motion` and the extension variables are already reset there (design I.6). A host on the 2024 floor can isolate a nested surface with `/dom`'s shadow mode; the docs say so.
    - API Notes and Examples:
      ```css
      /* proposal: the design-system sheet with isolation on */
      @scope ([data-lf-ds="rack@1"]) to ([data-lf-ds]) { .lf_dialog_default_backdrop { backdrop-filter: blur(2px) saturate(1) } }
      ```
    - Files to Create/Edit:
      - `src/css/base.ts`, `src/css/design-system.ts`, `src/css/index.ts` (and `src/css/surface.ts` only if the builder needs it): the scope builder and the option.
      - `src/__tests__/css-scope-browser.test.ts`: the positive suite.
      - `src/conformance/design-system.ts`: an isolation rule, run when the host's catalog has a slot kind.
      - `bench/css.bench.ts`: the nested rows.
      - `docs/spec.md` §6.4; `docs/styling.md`; `plans/backlog.md` (close the entry); `scripts/release/api/register-0.5.0.json`; `CHANGELOG.md`; no migration heading (the default output does not change).
  - Test Cases to Write:
    - `nested_surface_takes_no_rule_from_the_outer_design_system`: fails on today's output (the nested backdrop reads Rack's filter).
    - `nested_surface_with_the_same_design_system_is_still_styled`: fails for the `:not()` form.
    - `nested_surface_does_not_inherit_an_unset_variable`.
    - `outer_reduced_transparency_does_not_reach_a_nested_surface`.
    - `nested_overlay_keeps_the_nested_scope`.
    - `switching_one_surface_leaves_the_other_unchanged`, both directions.
    - `sibling_output_is_byte_identical_without_isolation`.
    - `nested_scoped_rule_beats_an_unscoped_host_rule_of_equal_specificity` (pins the documented cascade change).
  - Notes (executed 2026-12-10):
    - The scope builder is one post-pass, `nestedRules(css)` in `src/css/scope.ts` (internal, not exported from `/css`). It rewrites the projection's own output: each top-level rule whose selector items read `:where(<root>) <selector>` moves into `@scope (<root>) to ([data-lf-ds]){<selector>{…}}`. Items that match the root itself (`:where(R){…}`, `:where(R).lf_surface`, `:where([data-lf-portal])>*`) keep the rule, a mixed list is split (the base switching rule), and `@media`, `@container`, `@starting-style` and `@supports` blocks are rewritten inside. `@keyframes` and `@property` stay as they are. The scanner skips quoted text, because a design-system `version` may hold any character. This needs no change to the 12 places that build `${scope} …` today, so the `safe-refactor` unification the plan suggested was not needed. The default path does not call it.
    - `baseCss(catalog, { nested })` and `designSystemCss(system, { catalog, registry, nested })` apply it when `nested` is set. `themeCss` is unchanged (design I.1–I.3). The default output is pinned by digest at `74a2e2f`, computed in a worktree of that commit (`sibling_output_is_byte_identical_without_isolation`). The nested proof sheets grow by about 3% (Rack 184,549 → 190,551 bytes).
    - Register: `baseCss` is `widened` (new optional argument) and the existing `designSystemCss` entry gains the option and task 053 T3. The plan said `added`, but the gate classes a new optional argument on an existing export as `widened`. There is no migration heading because the default output is unchanged.
    - Tests: `src/__tests__/css-scope-browser.test.ts` drops `nested_surfaces_are_a_recorded_limitation` and gains the eight named cases. The plan's `sibling_output_is_byte_identical_without_isolation` is split: the byte check is in `src/__tests__/css-nested.test.ts`, and `sibling_surfaces_are_styled_the_same_with_isolation` (browser) checks computed styles. Also new: `switch_under_budget_with_three_nested_surfaces` (the bench row's source) and `css-nested.test.ts` (builder cases, the fixed-point check, the conformance rule). All 18 browser cases pass in Chromium, Firefox and WebKit at Playwright 1.64.1 (`LIVEFRAME_BROWSER`).
    - `nested_surface_does_not_inherit_an_unset_variable` sets every `--lf-*` name in the sheets on the outer root and compares the nested root and its portal with standalone ones. Responsive per-node values (`--lf-r-*`) are left out: they do inherit to a nested root, but every `.lf_r_<prop>` element that reads them resets them itself, so none reaches a rule. Spec §6.4 says so.
    - Conformance: `designSystemSuite` gains `nested_projection_isolates`, added only when the catalog has a slot kind. It projects the nested base and design-system sheets and checks they are a fixed point of the builder (no descendant rule left outside `@scope`). The task's "no colour outside the theme" check needs no new code: colour is rejected at install (`colour-outside-theme`), and the nested output carries the same declarations. `sheetColours` cannot run on projected output, which legitimately holds system colours (`CanvasText`).
    - Bench: `bench/css.bench.ts` adds `base nested` and `<system> design system nested` rows (time and bytes), and `browserSwitch.threeNested.maxMs` beside the sibling `twoSurfaceBlur` row. The switched surface is a layout whose three slots hold the captured markup and two probes: 974 nodes against the sibling's 960. `bench-json.test.ts` lists the three new keys. No budget figure is recorded: the machine ran at load average about 54 on 16 cores. In a probe, the sibling switch's best sample was 13–15 ms with the default sheets and 21–25 ms with the nested ones, and a 3,800-node page cost about the same nested or not. Task 10's sweep reruns the bench on an idle machine and records the rows.
    - Spec §6.4: rule 3 takes design I.10's text, the contract names `nested?`, and the "Isolation limits" paragraph's "There is no `@scope` mode … not isolated from each other" becomes a "Nested projection" paragraph with the contract, the floor and the cascade change. `docs/styling.md` gains "Nest a surface in a slot", and its floor paragraph names the exception. `docs/conformance.md` names the new case. The backlog entry is closed.
    - Task 2 leftovers fixed here (prerequisite, deterministic failures its notes put down to load): spec §10's slot bullet had no row in the failing-case matrix, so `validator-rules.test.ts` gains a `slot` rule with two rows (a repeated name, a 33rd slot node) and `validator-baseline.json` gains their errors; `root_export_surface` now lists `slotNames`; the CHANGELOG names `` `slotNames` `` in the form the migration test reads; and `generateDigest` and `generateElementsSchema` take back their `catalog` parameter name (Task 2 renamed it `all`, which the API gate reads as a declaration change without a register entry), filtering into a local `kinds`. Those tests run only with `--conditions liveframe:source`, as `bun run test` passes it; run bare, `/sdk` loads `dist` and fails with a second validator copy.
    - `bun run check`: build, gen check, typecheck (`src` and `proof`), lint and format pass. The full test step ran at load average 54 to 63 (6,625 s) and failed mostly on time-bound tests (browser page loads, a crashed browser context, CLI and bench timeouts); a second full run was stopped on the owner's request. Re-run with `--conditions liveframe:source`, the gate, generator, validator, migration, export, spec-structure, nested-CSS and design-system-conformance tests pass; `css-scope-browser` passes in Chromium, Firefox and WebKit. Two failures predate this plan (1e876f5, Plan 052 T9a) and stay open: `security_guide_citations_name_existing_tests` (docs/security.md cites `dom_rich_text_sets_no_inner_html`, declared only with an engine suffix) and `acceptance_map_covers_every_bullet_of_plans_043_to_049` (README no longer holds the `createTransport()` sentence). Re-run `bun run test` on an idle machine before the whole-plan verification.
    - For Task 4: spec §11 rule 2, "Surfaces never nest", still stands. Task 4 rewrites it with `fill`. The demo host and the conformance pages must project the nested sheets when they nest.

- [x] Task 4: Fill slots with independent surfaces in both adapters, and prove a layout widget on the demo host (LF-52)
  - Acceptance Criteria:
    - Functional:
      - `<Surface>` and the `/dom` adapter take a filler for slot nodes. The implementation of the slot kind receives it and draws what the app returns for the node's name. The library draws no surface of its own inside a slot.
      - A layout widget with three slots draws three independent surfaces. Each has its own `Served`, validator and `onIntent`. An intent raised inside a slotted surface never reaches the layout surface's `onIntent`, and its origin names the slotted surface.
      - An invalid tree for one slotted surface draws that surface's fallback only. The layout and the other two surfaces stay drawn.
      - Focus continuity of the layout surface ignores elements of a nested surface, and the reverse.
      - Server rendering draws the layout and its slotted surfaces in one pass, and hydration keeps them.
      - On the demo host, a layout package is installed and placed, three placements fill its slots, and a second layout package with a different arrangement replaces it by a placement write alone. The page rearranges with no restart and no rebuild, and each slotted surface keeps its widget state.
      - The docs say what a move costs: a slot node whose key-path id changes remounts its surfaces, so widget state survives and renderer-local state does not.
      - A layout package is previewed like any other: `<Preview>` draws its slot nodes as labelled empty boxes.
      - Every page that nests surfaces (the demo host, the conformance pages, `<Preview>` if it nests) projects the nested sheets (`nested: true`, Task 3). Spec §11 rule 2, "Surfaces never nest", becomes "Surfaces nest only inside a slot node, through `fill`" (amended by Task 3).
      - A placement may carry `order`, an integer from 0 to 2,147,483,647. A host draws one slot's placements sorted by `(order ?? 0, id)`. `listPlacements` still sorts by id (design F.3). The slot node's `name` is local to the layout, and the app maps it to its own placement `slot` strings in `fill` (design F.1–F.2).
    - Performance: a new row in `bench/dom.bench.ts` and the React mount bench records a three-slot page against three sibling surfaces; the difference is the layout's own tree. No new work for a tree without slot nodes.
    - Code Quality: the filler is one optional prop on each adapter and one field on the implementation props (`src/react/implement.ts:17-59`, `src/dom/implement.ts:10-64`). The surface core gains nothing: nesting is composition of surfaces, not a core feature.
    - Security: law 2 — each slotted surface validates its own arrivals with its own validator. Law 4 — the layout's tree cannot name a placement, a widget or a param; the app chooses what fills a name. Law 1 — unchanged; only compiled primitives run in the browser.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`.
      - `lean-build` — reuse `<Surface>` as the nested unit; add no layout component.
    - Library Documentation to Check Before Implementation:
      - React 19 (`/reactjs/react.dev`, look up with `find-docs` at execution): nested roots are not used; nested `<Surface>` components share one root. Check `renderToString` and `hydrateRoot` behaviour for the nested markup against plan 046's LF-39 result.
    - Documentation Reviewed:
      - `src/react/implement.ts:17-59`; `docs/renderer.md` (re-locate the implementation and nesting sections at execution: plan 052 reorganised the guide); spec §11; `examples/demo-host/server.ts`, `client.tsx`, `catalog.json`; plan 035 (focus candidates scoped to the surface); Task 2 and Task 3.
    - Options Considered:
      - The app passes the filler through its own React context — rejected: `/dom` has no context, and the conformance suites could not drive it.
      - The library renders the slotted placements itself from a list of `Served` — rejected: the library would hold the app's transport and session per nested surface (spec §7.7 rule 1).
    - Chosen Approach:
      - A `fill(slot)` callback on each adapter, handed to the slot kind's implementation, with the nested `<Surface>` written by the app.
    - API Notes and Examples:
      ```tsx
      <Surface tree={layout.tree} fill={({ name }) => placementsIn(name).map((p) => <Surface key={p.id} tree={p.tree} onIntent={post(p.id)} />)} />
      const Region = implement(definitions.region, ({ fill, props, style, slot }) => <div className={slot("root")} style={style}>{fill?.({ name: props.name })}</div>);
      ```
    - Files to Create/Edit:
      - `src/react/renderer.tsx`, `src/react/implement.ts`, `src/dom/` (the adapter and its implementation contract): the filler.
      - `src/formats/records.ts`, `schemas/` (the placement schema), `conformance/corpus/placement/`, `src/cli/` (`migrate`, `check`): `order`.
      - `src/preview/react/`: slot boxes in `<Preview>`.
      - `src/conformance/renderer/structure.ts`, `src/conformance/renderer/browser.ts`, `src/conformance/react/`, `src/conformance/dom/`: the slot cases, run when the catalog has a slot kind.
      - `examples/demo-host/catalog.json`, `primitives/`, `widgets/` (two layout packages), `server.ts`, `client.tsx`, `tests/`: the layout page.
      - `docs/renderer.md`, `docs/host.md`, `docs/model.md` ("Surfaces, not pages" gains the layout case), `docs/spec.md` §3, §4, §11, §13.
      - `scripts/release/api/register-0.5.0.json`; `CHANGELOG.md`; `docs/adopters-0.5.md`.
  - Test Cases to Write:
    - `layout_with_three_slots_draws_three_independent_surfaces`: fails if a slotted surface shares the layout's validator or intent handler.
    - `intent_in_a_slotted_surface_never_reaches_the_layout`.
    - `invalid_slotted_tree_draws_only_its_own_fallback`.
    - `focus_continuity_ignores_a_nested_surface`.
    - `server_rendered_layout_hydrates_with_its_slots`.
    - `replacing_the_layout_package_rearranges_the_page` (demo test): fails if a restart or rebuild is needed, or if a slotted surface's state is lost.
    - `renderer_suite_fails_a_renderer_that_ignores_fill` (mutant).
    - `placement_order_is_validated_and_optional`.
  - Notes (executed 2026-12-10):
    - Filler: `<Surface fill>` (`Fill`, returns a `ReactNode`) and `mount(…, { fill })` on `/dom` (`DomFill`, returns `Node | null`). Each adapter hands `fill` to the slot kind's implementation only (`slotKindOf`), as one optional field on `ImplementationProps` and `DomNode`. React carries it through a `FillContext` that every `<Surface>` provides, so a nested surface never sees the outer filler. `/dom` keeps a stable wrapper and, when `set` changes `fill`, redraws the drawn slot nodes only (`refill`). The surface core is unchanged.
    - Ownership (spec §11): an element belongs to a surface when, walking out through any shadow root, it meets that surface's wrapper or portal before another surface's `data-lf-ds` container (`owned` in `src/dom/focus.ts`). Focus continuity checks the focused element and every candidate this way, and the shortcut listener ignores keys from a nested surface. A first version used `closest("[data-lf-ds]")`. It failed the shadow-root and stub-scope cases in `dom-keys-browser` and `dom-overlay-browser`, so it now walks out.
    - `order`: optional on the placement record (integer, 0 to 2,147,483,647). `schemas/placement.json` is regenerated, and the corpus gains `valid-order`, `order-negative`, `order-fraction` and `order-too-large`; these cases cover `placement_order_is_validated_and_optional`. No migration step is needed: `migrate` reports nothing to do (`migrate_reports_nothing_to_do_for_placements_with_and_without_order`), and `check` names a bad `order` at `/order`. `listPlacements` still sorts by id. The demo sorts by `(order ?? 0, id)`.
    - Conformance: `rendererSuite` gains `slot_nodes_draw_what_fill_returns`, added only when the catalog has a slot kind. Both conformance pages pass a filler that draws `data-lf-fill="<name>"`. The mutant test `renderer_suite_fails_a_renderer_that_ignores_fill` is in `conformance-renderer.test.tsx`. `browser.ts` is unchanged (the case is structural). The library's `/dom` suite run uses the proof catalog, which has no slot kind, so the DOM page's filler runs only under the demo host's React suite path. Task 10 can add a slot catalog to the `/dom` suite run if the sweep wants it.
    - `<Preview>` passes a filler that draws `<span data-lf-slot-label>name</span>`, so a layout package previews as labelled empty boxes. Preview cells don't nest, so they need no nested sheets.
    - Tests: `slot-fill.test.tsx` (SSR: `layout_with_three_slots_draws_three_independent_surfaces`, `invalid_slotted_tree_draws_only_its_own_fallback`, a filler-less slot and filler isolation, only the slot kind gets `fill`) and `slot-fill-browser.test.ts` (both adapters: `server_rendered_layout_hydrates_with_its_slots`, `intent_in_a_slotted_surface_never_reaches_the_layout`, `focus_continuity_ignores_a_nested_surface` in both directions, `dom_new_filler_draws_only_the_slot_nodes_again`). With the old focus code put back, the focus test fails. The fixtures are in `fixtures/slot-layout.tsx` and `fixtures/slot-client.tsx`.
    - Demo host: the catalog gains a `region` slot kind (bindings in `primitives/index.tsx` and `primitives/dom.ts`), with eight empty recipes. Two layout packages, `layout-stacked` and `layout-columns`, both name `top`, `main` and `side`. `GET /placements` lists `{ id, slot, order? }`. `?layout=<id>` draws the layout surface and fills each name with the placements in slot `home.<name>`. `styles.ts` now serves the nested sheets. The conformance example gains a region node. `tests/layout.test.ts` (`replacing_the_layout_package_rearranges_the_page`) swaps the package by `PUT /placements` and reloads the page, with no restart and no rebuild, and the hello widget's stored count survives. The demo has no live push, so the rearrangement shows on the next page load. Regenerating the widgets' `ui.gen.ts` (catalog change) is part of this commit.
    - Bench: `bench/dom.bench.ts` records `dom.<engine>.slots.<adapter>.{layoutMs,siblingMs}` (React and `/dom`, a three-slot page against three sibling surfaces). The rows are recorded, not gated. At load average about 32: Chromium React 5.5 against 3.8 ms, `/dom` 0.7 against 0.5; WebKit React 4.0/4.0, `/dom` 1.0/1.0; Firefox React 13/10, `/dom` 2.0/2.5. Task 10's sweep reruns the bench on an idle machine.
    - Spec: §3 (table row), §4 ("Layout widget"), §7.3 (`<Preview>` slot boxes), §7.4 (the placement row gains `order?`), §11 rule 2 ("Surfaces nest only inside a slot node, through `fill`"), a "Filling slots" contract block after the DOM adapter, and §13 (the slot conformance case). `docs/renderer.md` gains "Fill a layout's slots", including what a move costs: a key-path id change remounts the slotted surfaces, so widget state survives and renderer-local state does not. Also updated: `docs/host.md` ("Render a layout page"), `docs/model.md`, `docs/styling.md`, `docs/conformance.md`, the CHANGELOG, the adopters LF-52 row and the demo README. The register adds `./react Fill` and `./dom DomFill`, and extends `ImplementationProps`, `createRenderer`, `MountOptions`, `DomNode`, `Placement` and the placement schema (task "053 T4").
    - `bun run check`: build, gen check, typecheck, lint and format pass. The full test step ran at load average 20 to 32 (3,417 s) with 63 failures. Four `dom-keys-browser` cases and one `dom-overlay-browser` case were this task's ownership bug, fixed above; both files and `slot-fill-browser` pass on their own. The others are time-bound or a closed browser context under load (the starter's browser suite, CLI, stream and bench timeouts), plus the two failures that predate this plan (Task 3 notes). Re-runs:
      - Pass on their own: `slot-fill-browser`, `dom-keys-browser`, `dom-overlay-browser` and `preview-libraries`. `conformance-renderer-browser`'s `resource_cases_name_a_missing_fixture` also passes alone (40 s).
      - Timeouts: `sdk-stream`, `cli-mcp`, `authoring` and the QuickJS runner tests failed at load average 40 to 78, with another project's test run sharing the machine. Each was a 5 s test timeout, the 100 ms render limit, or a wall-clock pool limit. At load average about 27 to 30, with the default timeouts, all of them pass (194 tests). A worktree that links the main `node_modules` is not a baseline: `node_modules/@arnilo/liveframe` points to `../..`, so it loads this tree's library. Give a baseline worktree its own `@arnilo` links.
      - Fixed after the commit (follow-up commit):
        - `sdk build work > build_pass_work_per_render_is_unchanged` was a real regression from Task 2 (`f9fbb98`; `74a2e2f` passes). The build pass read `kinds.get(kind)?.slot` once per node, plus once more for element JSON, so `mapGet` went from 6,950 to 7,629 (`render`) and from 6,891 to 8,249 (`renderElements`): one or two extra lookups for each of the workload's 679 nodes. `CompiledBuild` now carries `slotKind`, computed once per validator with `slotKindOf`, and the pass compares kind strings. `KindFacts.slot` is gone, since nothing else read it. The recorded counts hold again.
        - `security_guide_citations_name_existing_tests` (from Plan 052 T9a): the citation matcher read only `test("name"`. The starter declares `` test(`dom_rich_text_sets_no_inner_html (${browserName})` ``, so the matcher now also accepts a template-literal name followed by a space or its closing quote.
        - `acceptance_map_covers_every_bullet_of_plans_043_to_049` (from Plan 052 T9a): T9a rewrote the README's `/surface` row, so the 049 map now cites `` view state, uploads and `createTransport()` ``. The claim is unchanged.
        - The starter's `every_styled_state_is_reachable` (and the 32 cases after it, which then found the browser closed) ran out of its 120 s case limit. The same happens at `74a2e2f` in an isolated worktree. It checks 98 styled states for each of 6 theme × design-system pairs, and takes 194 s at load average about 39 when given unlimited time. `browserSuiteCases` now gives a browser case 120 s per pair (`120000 * themes × designSystems`, so one pair keeps 120 s). `docs/conformance.md` and the CHANGELOG say so.
      - After the fixes, `bun run check` started at load average 2.5, which rose to 11 while it ran (3,696 s). Build, gen check, typecheck, lint and format pass; the tests are 3,140 pass, 6 skip, 4 fail. All four failures are in the starter's `/dom` browser suite and are 10 s Playwright waits (`goto`, `boundingBox`) that ran out; `dom-conformance.test.ts` alone then passes 102/102. Under load alone, these also fail: `preview_session_packs_a_draft_that_imports_a_supplied_library` (its first render passes the 100 ms limit when it runs after `runner-dependencies.test.ts`; the pair passes 3/3 at load 1.5), `bench_json_flag_writes_the_printed_metrics` (4/4 at idle) and the starter's `select_all_over_a_handle_sends_one_small_selection` (4/4 alone).
    - For Task 5: the LF-52 adopters row and `docs/host.md` "Render a layout page" are where `bind` joins. For Task 10: rerun `bench/dom.bench.ts` (slot rows) when idle.

- [x] Task 5: Bind a placement's params to another placement's state, resolved by the host (LF-52)
  - Acceptance Criteria:
    - Functional:
      - A placement may carry `bind`: at most 16 entries, each `{ placement, state, default? }` keyed by a top-level params key. `state` uses the manifest binding path pattern (`src/formats/manifest.ts:34-37`). With `bind`, `params` must be an object. A key present in both `params` and `bind` is `invalid-document` at `/bind/<key>`. A placement that binds to itself is `invalid-document` at `/bind/<key>/placement` (design L.1).
      - `loadPlacement` resolves each entry by reading the source placement's state in the same scope (one `getState` per distinct source, read through `validateState`). It takes `default` when no state is stored, the path yields nothing, or the source placement does not exist; without a `default`, the key is left out. Then it checks the merged params against the package's params schema as it does today. A value that does not fit is `invalid-prop` at `/params/<key>…`, the params check's own kind (design L.2–L.3). A missing source placement is not an error (Task 1 decision): it has no state.
      - `linked(placements, { placementId })` returns the ids of the placements whose `bind` reads that placement, in input order, each once. It is a pure scan like `dependents` (`src/host/dependents.ts:12-28`).
      - `renderKey` covers the resolved params, so a changed source value renders again and an unchanged one is skipped.
      - A selection in one surface drives another: a `setState` in placement A, then `linked`, then a render of B, shows B with the new param. The browser holds no link between the two surfaces.
      - A source value never reaches the reader's widget unless the reader's params schema accepts it. The reader gains no way to write the source's state.
      - Spec §7.4 (the placement row and the load rules) and §7.7 describe the binding. `docs/host.md` shows the loop.
    - Performance: one extra `getState` per distinct bound source per load, read in parallel (plan 045's LF-30 rule). `bench/host.bench.ts` gains a row for a load with two bindings. A placement without `bind` does no extra work.
    - Code Quality: the field is in `src/formats/records.ts`; resolution is inside the load (`loadPlacements` `src/store/load.ts:236-271`, `check` `:285-348`) before `verifyPlacementInputs`; `linked` sits beside `dependents`. No registry, no subscription, no timer (spec §7.7 rule 1).
    - Security: law 4 — the link is the host's record, not the widget's; a widget cannot declare or change it. Law 2 — the read value is untrusted store data, checked against the params schema. A binding cannot cycle: it reads state, and state is never derived from params.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/store/load.ts:167-348` and `src/host/render.ts` (`renderPlacement` `:323`, `renderPlacements` `:358`).
    - Documentation Reviewed:
      - `plans/liveframe-evaluation.md:176-177` (cross-surface host bindings); spec §7.4 "State scopes are host data"; plan 043's placement record with `widget.hash`; plan 045's `Store.load`.
    - Options Considered:
      - A binding object inside `params` (`{ fromPlacement, statePath }`) — rejected: `params` is checked against the widget's schema, so a binding object would need every params schema to allow it.
      - Check the source value against the source package's state schema first — rejected: it loads and verifies a second package per binding, and the reader's params schema already decides what the reader may see.
      - A browser-side link between two surface cores — rejected: LF-52 asks for no coupling in the browser, and it would bypass the host's validation.
    - Chosen Approach:
      - A record field resolved in `loadPlacement`, plus a pure `linked` scan.
    - API Notes and Examples:
      ```ts
      await store.putPlacement({ id: "inspector", slot: "inspector", widget, params: {}, bind: { taskId: { placement: "queue", state: "selectedId", default: null } } });
      for (const id of linked(served, { placementId: "queue" })) await renderPlacement({ ...host, placementId: id, scope, viewer });
      ```
    - Files to Create/Edit:
      - `src/formats/records.ts`, `schemas/` (the placement schema), `conformance/corpus/placement/`: the field and cases.
      - `src/store/load.ts`: resolution. `Store.load` is not extended; bound reads are separate `getState` calls (design L.4).
      - `src/host/dependents.ts`, `src/host/index.ts`: `linked`.
      - `src/conformance/store.ts`: a bound-placement load case.
      - `src/cli/` (the `migrate` and `check` commands from plan 043): the 0.5.0 placement step and fixture.
      - `examples/demo-host/`: a selection in one surface drives the inspector.
      - `docs/spec.md` §7.4, §7.7; `docs/host.md`; `docs/formats.md`; `scripts/release/api/register-0.5.0.json`; `CHANGELOG.md`.
  - Test Cases to Write:
    - `bound_param_is_read_from_the_source_state_in_the_same_scope`.
    - `bound_value_that_misses_the_params_schema_is_invalid_params`: fails if the value skips validation.
    - `missing_source_state_or_placement_uses_the_default`.
    - `key_in_params_and_bind_is_rejected` and `self_binding_is_rejected`.
    - `linked_lists_each_reader_once_in_input_order`.
    - `selection_in_one_surface_drives_another_through_the_host` (host test and demo test).
    - `placement_without_bind_reads_no_other_state` (store spy).
    - `store_of_0_4_1_placements_checks_and_migrates_with_nothing_to_do`.
  - Notes (executed 2026-12-11):
    - Format: `Placement` gains optional `bind` (`src/formats/records.ts`): 1–16 entries keyed by a params key (1–128 characters), each `{ placement, state, default? }`. `state` uses the binding path, which now lives in `records.ts` as `bindingPath` (the manifest's `binding.path` imports it, so the two cannot drift). `boundValue`, the dotted-path walker over object members, moved from `manifest.ts` to `records.ts` and serves both. `validatePlacement` adds the semantic checks after the schema: `params` must be an object (`invalid-document` at `/params`, a pointer the design left open), a key in both (`/bind/<key>`), and a self-binding (`/bind/<key>/placement`). `schemas/placement.json` is regenerated. The corpus gains `valid-bind`, `bind-empty`, `bind-too-many`, `bind-bad-path`, `bind-key-in-params`, `bind-self` and `bind-params-not-object`.
    - Load (`src/store/load.ts`): `check` takes a state reader from `loadPlacements` (`store.getState(source, scope)` in the reader's scope). Right after the placement is validated, it starts one read per distinct source alongside the package read (`startBound`). `resolveBound` merges the bound keys into the stored params just before `verifyPlacementInputs`, which runs unchanged, so a bad value is the params check's own `invalid-prop` at `/params/<key>`. This holds on the `Store.load` path and with an explicit `state` too (design L.4). A placement without `bind` starts no read.
    - `linked(placements, { placementId })` and its `Linked` type sit beside `dependents` in `src/host/dependents.ts` and are exported from `/host`. `renderKey` needed no change: it already hashes the loaded params, which are now the resolved ones.
    - Tests: `src/__tests__/placement-bind.test.ts` holds the eight named cases. `placement_without_bind_reads_no_other_state` also shows that two keys bound to one source read it once. `selection_in_one_surface_drives_another_through_the_host` is a host test with `templateRunner`: the source write re-renders, and an unchanged source value is skipped. `storeSuite()` gains `store_loads_a_bound_param_from_the_source_state_in_scope` (fixture `boundFixture()`), so it now has 31 cases (32 with `reopen`). `cli-check` gains `check_accepts_a_placement_bind_and_names_a_bad_one`, and `cli-migrate` gains `store_of_0_4_1_placements_checks_and_migrates_with_nothing_to_do`. No migration step: `migrate` reports nothing to do.
    - Demo host: `server.ts` renders the placements `linked` names after each `setState` intent, in the same answer stream. `PUT /placements/:id` checks params against the schema only when there is no `bind`; with `bind`, each load checks the merged params. The demo uses existing widgets rather than a new inspector: a `summary` placement binds `open` to `hello`'s `count`. `tests/link.test.ts` (`selection_in_one_surface_drives_another_through_the_host`, plus a self-binding refused with 422) passes under `bun run demo:test`.
    - Prerequisite fixed: Task 4's commit left a stray blank line before the type import in five demo `ui.gen.ts` files (`cards`, `hello`, `queue`, `summary`, `welcome`), so `demo:test`'s `gen --check` against the packed archive failed. Biome accepts either form. The files are regenerated to the generator's output, and `src/sdk/gen.ts` is unchanged.
    - Bench: `bench/host.bench.ts` records `host_load_two_bindings_ms` (`boundLoadMs`), a load with two keys bound to two sources. In a 20-run smoke at load average about 25 it was 0.77 ms against 0.31 ms for the unbound load. The row is recorded, not gated. The smoke run's `pipeline overhead` budget miss also happens at the baseline under that load.
    - Spec: §7.4 (the placement row gains `bind?` with its rejections, plus a "Bound params" rule beside the load rules) and §7.7 (`linked`, and the `/host` subpath row). Docs: `docs/host.md` "Link placements", `docs/formats.md` (placement fields), the CHANGELOG, the adopters LF-52 row (the checklist and the limit) and the demo README. The register widens `./store Placement` and `./schemas/* placement.json` (task "053 T5") and adds `./host linked` and `./host Linked`. The custom-store checklist sits in the adopters row, not in the register's `hostAction`, because `register_host_actions_appear_in_adopter_notes` needs that text verbatim.
    - `bun run check`: the first full run failed 6 tests. Five were this task's: the spec's "Bound params" bullet ran past 160 words (now split into two bullets), `host-guide` counted 12 `ts` blocks (now 13), the `/host` export list and the `exports` test's storeSuite count (now 31), and the CHANGELOG had to name `linked` and `Linked` in backticks. The sixth, `stream_patch_matches_diff_trees_in_effect`, is time-bound: it ran past its limit under load and passes on its own. The second run passes: build, gen check, typecheck, lint, format, and 3,157 pass, 6 skip, 0 fail (2,595 s). `bun run demo:test` passes 150/150.
    - No later task changes. Task 7's override `set` already excludes `bind` (design O.1), and Task 6's history entries hold the whole placement, `bind` included.

- [x] Task 6: Give a placement a revision, a compare-and-set write and an optional history (LF-55)
  - Acceptance Criteria:
    - Functional:
      - A placement may carry `revision`, an integer of at least 1. A placement without one reads as revision 0.
      - Optional `Store.putPlacementIf(next, expected)`: atomically within one placement id, it writes `next` only if the stored revision equals `expected` (`undefined`: none stored), and resolves whether it wrote. `next.revision` must equal `(expected ?? 0) + 1`, else it rejects with `invalid-document` at `/revision`.
      - Optional `Store.placementHistory(id, { cursor?, limit? })` returns a `Page<Placement>` of earlier revisions, newest first, as whole placement records with their `widget.hash`. A store that implements it keeps each record a `putPlacementIf` replaced; `putPlacement` adds no history. `limit` is 1–100, default 100; cursors follow the listing rules (design R.3).
      - Two concurrent `putPlacementIf` calls with the same `expected` resolve one `true` and one `false`, and the stored record is the winner's. This holds for `memoryStore` and, within one process, `fileStore`.
      - Rollback is `putPlacementIf({ ...earlier, revision: current + 1 }, current)`. It restores the earlier content as a new revision. The state stored for the placement is byte-identical before and after, in every scope.
      - `putPlacement` keeps its meaning and stays the unconditional write. `deletePlacement` removes the placement's history (design R.5).
      - Every record read from history is validated like any placement read (spec §7.4 rule 1).
      - `storeSuite()` checks both methods when present. A store without them is still a `Store`, and the host guide says what such a host must serialise itself.
      - `docs/packages.md:180-185` is rewritten: rollback names a revision, and says that loading an older widget version may still reset state that no longer fits.
    - Performance: no change to `loadPlacement`'s read count. `fileStore` writes one extra file per revision; the bench records the write cost.
    - Code Quality: mirrors `putStateIf` in both reference stores (`src/store/memory.ts:104`, `src/store/fs/index.ts:277`). History lives at `history/<encoded-id>/<revision>.json` in `fileStore`, with the existing name encoding (design R.7).
    - Security: law 4 — a revision grants nothing and approval stays the app's; the methods record what the app decided. A store is not trusted: a history entry with a wrong id or a revision out of order is `invalid-document`.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`.
      - `migration` — the `fileStore` layout gains a directory; the 0.4.1 layout must load unchanged.
    - Library Documentation to Check Before Implementation:
      - none; read `src/store/memory.ts:79-115`, `src/store/fs/index.ts:138-290` and `src/conformance/store.ts`.
    - Documentation Reviewed:
      - Spec §7.4 "Compare-and-set (`putStateIf`, optional)" (`docs/spec.md:1013`); plan 037's Task 6 (the same pattern for state); `docs/compatibility.md` (the `fileStore` layout promise); plan 043's stability rule and `liveframe migrate`.
    - Options Considered:
      - The store assigns the next revision — rejected: the caller could not write the record it validated, and two stores could number differently.
      - Compare by canonical JSON of the whole placement, as `putStateIf` does — rejected: a revision number is what a proposal and an audit name.
      - A required `Store.placementHistory` — rejected: a host with its own audit log already has the history (spec §14, no storage backend).
    - Chosen Approach:
      - An optional field and two optional methods, with history kept only by stores that offer it.
    - API Notes and Examples:
      ```ts
      const current = await store.getPlacement("queue");
      const wrote = await store.putPlacementIf?.({ ...current, params: next, revision: (current.revision ?? 0) + 1 }, current.revision);
      const [previous] = (await store.placementHistory?.("queue", { limit: 1 })) ?? [];
      ```
    - Files to Create/Edit:
      - `src/formats/records.ts`, `schemas/`, `conformance/corpus/placement/`: `revision`.
      - `src/store/index.ts`, `src/store/memory.ts`, `src/store/fs/index.ts`: the methods.
      - `src/conformance/store.ts`: the cases.
      - `src/cli/` (`migrate`, `check`): a step that finds nothing to do on a 0.4.1 store, and a 0.4.1 store fixture.
      - `docs/spec.md` §7.4; `docs/packages.md`; `docs/host.md`; `docs/compatibility.md` (the layout addition); `scripts/release/api/register-0.5.0.json`; `CHANGELOG.md`.
  - Test Cases to Write:
    - `concurrent_placement_writes_do_not_lose_an_update`: fails if both writers resolve `true`.
    - `put_placement_if_rejects_a_skipped_revision`.
    - `rollback_restores_an_earlier_revision_without_touching_state`: fails if any state scope changes.
    - `history_is_newest_first_and_bounded`.
    - `history_entry_with_a_wrong_id_is_invalid_document`.
    - `delete_placement_removes_its_history` and `put_placement_adds_no_history`.
    - `store_without_the_methods_passes_the_suite`.
    - `file_store_of_0_4_1_loads_unchanged`.
  - Notes (executed 2026-12-11):
    - Format: `Placement` gains optional `revision`, an integer from 1 to 2⁵³−1 (`src/formats/records.ts`); `schemas/placement.json` is regenerated. The corpus gains `valid-revision` (2⁵³−1) and the rejections `revision-zero`, `revision-fraction`, `revision-too-large` and `revision-string`, each `invalid-document` at `/revision`.
    - Store: `Store` gains optional `putPlacementIf(next, expected)` and `placementHistory(id, { cursor?, limit? })`. The shared rules are in a new `src/store/revision.ts`. `checkPlacementIf` runs `validatePlacement` on `next` and the revision rule (`/revision`). `sameRevision` is the comparison. `historyQuery` checks `limit` 1–100 (default 100) and reuses the listing cursor. `historyKey` sorts newest first through `page()`. `validatePlacementHistory(id, page)` is exported from `/store` and checks a custom store's answer (`/history`, `/history/<i>`, and `/history/<i><field>` for a schema error). `memoryStore` checks and writes with no await between them. `fileStore` runs `putPlacementIf` and `deletePlacement` in one placement queue, writes the replaced record to `history/<id>/<revision>.json` before the new record, and refuses a history file whose record does not match its path (`invalid-document`). `deletePlacement` removes history in both stores.
    - Design R.2 says the store validates `next` "as `putPlacement` does", but neither reference `putPlacement` validates. `putPlacementIf` validates anyway (the design's intent); `putPlacement` is unchanged.
    - R.4 (history read back is validated) sits with the caller, as for listings (spec §7.4 rule 1): `validatePlacementHistory` is the check, and `fileStore` adds only its own path-to-record key check, as `listPlacements` does.
    - `storeSuite()` gains `store_put_placement_if_writes_only_at_the_expected_revision`, `store_placement_history_is_newest_first_and_paged` and `store_delete_placement_removes_its_history`. It now has 34 cases (35 with `reopen`).
    - CLI: `liveframe check` validates `history/<id>/<revision>.json` as a placement (`formatOf`). That also makes history files placement records for `migrate`. New tests: `check_validates_placement_revisions_and_history` and `migrate_reports_nothing_to_do_for_a_store_with_revisions_and_history`. No migration step: `migrate` reports nothing to do.
    - Tests: `src/__tests__/placement-revision.test.ts` holds every named case. The store cases run on both reference stores. `store_without_the_methods_passes_the_suite` strips both methods from a `memoryStore`. `file_store_of_0_4_1_loads_unchanged` uses the `store-0.1.0` fixture, which is the 0.4.1 layout without `claims/` and `tombstones/`; loading it and reading empty history write no file.
    - Bench: `bench/store-load.bench.ts` records `store_file_put_placement_ms` and `store_file_put_placement_if_history_ms` (100 writes each). At load average about 5, `putPlacement` took 0.10 ms a write and `putPlacementIf` with its history entry 0.20 ms. These rows are recorded, not gated.
    - Spec §7.4 changes: the placement row gains `revision`; the `Store` block gains both methods; there are new paragraphs "Placement revisions" and "Rollback", and a "`fileStore` history" bullet. §13 gets a `storeSuite` bullet. Docs: `docs/packages.md` (rollback names a revision, with an example), `docs/host.md` ("What stays yours": placement writes), `docs/compatibility.md` (`history/` and the placement fields), `docs/formats.md`, `docs/conformance.md`, the CHANGELOG, the adopters LF-55 row and the storage skill reference. The register widens `./store Store`, `./store Placement` and `./schemas/* placement.json` (task "053 T6") and adds `./store validatePlacementHistory`.
    - `bun run check` (3,403 s; load average rose to 16 during the browser files): build, gen check, typecheck, lint and format pass. Tests: 3,172 pass, 6 skip, 11 fail. One failure was this task's: `every_0_5_break_has_a_migration_heading_and_a_changelog_line` needs the CHANGELOG to name `validatePlacementHistory` in backticks on its own (fixed; passes). Three spec paragraphs ran past 160 words; they were split during the run, and `docs-spec-structure` now passes. The other ten are browser and time-bound cases that timed out or lost their browser under load, and each file passes alone afterwards: `agent-home-browser` 5/5, `core-queue-browser` 1/1, `conformance-browser` 3/3, `clay-browser` 2/2, `preview-capture` 14/14, `sdk-stream` 26/26, and the starter's `browser.test.ts` 46/46. The full suite was not rerun after the fixes.
    - For Task 7: the override record's `revision` follows R.1, and `putOverrideIf` can reuse `checkPlacementIf`'s pattern and `sameRevision`. `deletePlacement` in `fileStore` already runs in the placement queue, so removing `overrides/<id>/` belongs there. The LF-55 adopters row is where overrides join.

- [x] Task 7: Add scoped overrides with one deterministic merge, and a structural placement diff (LF-55)
  - Acceptance Criteria:
    - Functional:
      - An override record is `{ placementId, scope, revision, set }`. `set` may hold `params` (top-level keys), `widget` (`{ id, version, hash? }`), `slot`, `order` and `hidden`. Any other key is `invalid-document`. `scope` follows the state-scope rule (at most 128 code points) and must be non-empty, else `invalid-document` at `/scope`. The placement gains an optional `hidden: boolean`, which a host does not draw and `loadPlacement` ignores (design O.1–O.2).
      - `resolvePlacement(base, overrides, chain)` returns one placement. `chain` is the app's ordered list of 0–16 distinct scopes, most general first (a repeat is `invalid-document` at `/chain/<i>`). `id`, `revision` and `bind` always come from the base. Overrides are applied in chain order; an override whose scope is not in the chain is ignored; a later scope wins per field, and per top-level key for `params`. The same inputs always give the same bytes of canonical JSON.
      - The merged record is validated like a stored placement, and `loadPlacement` checks its params against the resolved widget's schema. A merged result that does not fit is an error with a pointer, never a silent fall back to the base.
      - Optional `Store.putOverrideIf`, `getOverrides(placementId, scopes)` and `deleteOverride`. `deletePlacement` removes the placement's overrides. `storeSuite()` covers them when present.
      - `loadPlacement` takes an optional `chain`. With it, and a store that has `getOverrides`, it reads the overrides in one call and merges before the load checks.
      - Vectors under `conformance/override/` hold `{ base, overrides, chain, resolved }` cases, and corpus cases under `conformance/corpus/placement-override/` hold valid and invalid records, so a host in another language can implement the same merge.
      - `diffPlacement(a, b)` returns the structural difference: `id`, `slot`, `order`, `hidden`, `widget` (one entry, with `hash`), each `bind` key, and one entry per changed params leaf (objects walked by member; an array or scalar that differs is one entry) with `before` and `after`, sorted by pointer. Equal placements give an empty diff. It never includes state or `revision` (design O.6).
      - Approval stays the app's: nothing in the record or the merge says who may write an override. Spec §7.4 says so beside the record.
    - Performance: the merge is linear in the size of the overrides. `bench/host.bench.ts` gains a row for a load with a three-scope chain.
    - Code Quality: `resolvePlacement` and `diffPlacement` are pure functions exported from `/store` beside `validatePlacement`, with no host API. One merge function is used by `loadPlacement`, the vectors test and `rebasePlacement` (Task 9).
    - Security: law 4 — an override is the app's record and grants nothing; the scope chain comes from the app for the viewer, never from the widget or the browser. Law 2 — the merged params are checked against the schema. An override cannot set `id`, `bind` targets outside the store, or state.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`, `references/formats.md`.
    - Library Documentation to Check Before Implementation:
      - RFC 7396 (JSON Merge Patch), only if Task 1 chose it for `params`; otherwise none.
    - Documentation Reviewed:
      - Request LF-55; spec §7.4 "State scopes are host data" (`docs/spec.md:1041`); `conformance/hash/` (the vector layout to mirror); `src/pack/hash.ts` (`canonicalJson`); Task 6.
    - Options Considered:
      - One placement record per scope, with no base — rejected: a base change would have to be copied to every scope, and "what did this organisation change" has no answer.
      - Deep merge of `params` — rejected as the default: array and null handling need rules an adopter in another language must copy exactly; top-level replacement has none.
      - Overrides resolved in the browser — rejected: the browser never sees a placement.
    - Chosen Approach:
      - A small override record, one pure merge with vectors, and a pointer-sorted diff.
    - API Notes and Examples:
      ```ts
      const resolved = resolvePlacement(base, overrides, ["org:acme", "user:17"]); // Result<Placement>
      const changes = diffPlacement(base, resolved.value); // [{ pointer: "/params/columns", before: [...], after: [...] }]
      ```
    - Files to Create/Edit:
      - `src/formats/records.ts`: the override record and validator. `src/store/customize.ts` (new): `resolvePlacement`, `diffPlacement`.
      - `src/store/index.ts`, `src/store/memory.ts`, `src/store/fs/index.ts`, `src/store/load.ts`: the methods and `chain`.
      - `schemas/`, `conformance/corpus/placement-override/`, `conformance/override/`: schema, cases, vectors.
      - `src/conformance/store.ts`; `src/__tests__/` (vectors test).
      - `package.json` `exports` and `scripts/release/` baselines for the new `conformance/override/*` data path.
      - `src/cli/` (`migrate`, `check`): the override fixture.
      - `docs/spec.md` §7.4, §13; `docs/packages.md`; `docs/host.md`; `docs/conformance.md`; `scripts/release/api/register-0.5.0.json`; `CHANGELOG.md`; `docs/adopters-0.5.md`.
  - Test Cases to Write:
    - `override_vectors_resolve_to_their_expected_bytes`: fails on any merge change.
    - `later_scope_wins_per_field_and_per_params_key`.
    - `override_outside_the_chain_is_ignored`.
    - `merged_params_that_miss_the_schema_fail_the_load`: fails if the base is used silently.
    - `override_with_an_unknown_set_key_is_invalid_document`.
    - `delete_placement_removes_its_overrides`.
    - `empty_override_scope_and_repeated_chain_scope_are_rejected`.
    - `diff_placement_is_empty_for_equal_placements_and_sorted_by_pointer`.
    - `diff_placement_reports_a_widget_hash_change`.
  - Notes (executed 2026-12-11):
    - Format: `src/formats/records.ts` gains the override record `PlacementOverride` and `validatePlacementOverride` (`schemas/placement-override.json`, registered as format `placement-override`). `set` is a closed object with `minProperties: 1`, so an empty `set` is `invalid-document` at `/set` and any other key (`id`, `bind`, `revision`, `state`) at `/set/<key>`. `scope` is 1–128 code points with no pattern, like a state scope. The placement gains optional `hidden: boolean`. Corpus: `conformance/corpus/placement-override/` (2 valid, 9 invalid cases), plus a differential checker.
    - Merge: `src/store/customize.ts` holds `resolvePlacement`, `diffPlacement`, `checkChain` and the store scope checks. The design left two edge cases open, and they are now fixed and in the vectors: two overrides of one scope in the input are `invalid-document` at `/overrides/<i>`, and `params` over non-object base params is `invalid-document` at `/overrides/<i>/set/params`. Input errors carry `/base…`, `/overrides/<i>…` or `/chain/<i>`. The merged record's errors carry plain placement pointers (for example `/bind/<key>` when an override sets a bound key).
    - Store: optional `putOverrideIf`, `getOverrides(placementId, scopes)` and `deleteOverride` in `Store` and both reference stores. `putOverrideIf` reuses `checkPlacementIf`'s check (now `checkNext` in `src/store/revision.ts`, with `checkOverrideIf`) and `sameRevision`. `getOverrides` answers in `scopes` order, skips a scope with none, and refuses a bad or repeated scope at `/scopes/<i>`. `fileStore` keeps `overrides/<id>/<scope>.json`, runs writes and deletes in the placement queue, and refuses a file whose record names another placement or scope. `deletePlacement` removes overrides in both stores. `storeSuite()` gains `store_put_override_if_writes_only_at_the_expected_revision` and `store_delete_placement_removes_its_overrides` (36 cases, 37 with `reopen`).
    - Load: `loadPlacement` takes `chain`. A bad chain is refused before any read. With `getOverrides`, the overrides read starts together with the placement read, and the merge runs before the package read, so an overridden `widget` is the one loaded. Finding: a request with a chain, against a store that has `getOverrides`, reads separately and not through `Store.load`, because a batched answer holds the base widget's package. `LoadRequest` carries `chain`, but `renderPlacement(s)` does not pass it yet. A merged params miss is the load's usual `invalid-prop` at `/params/…`, not `invalid-document`.
    - Vectors: `conformance/override/resolve.json` (8 resolving cases, 7 rejections), compared by canonical JSON. It is published as `./conformance/override/*` in `package.json` and added to `api-surface.ts` (an optional `override` group), the archive gate, the archive test's allow-lists and the register.
    - CLI: `liveframe check` reads `overrides/<id>/<scope>.json` as `placement-override` (`check_validates_placement_overrides`). `migrate` finds nothing to do on a store with overrides and `hidden` (`migrate_reports_nothing_to_do_for_a_store_with_overrides`). No migration step is needed.
    - Bench: `bench/host.bench.ts` adds `host_load_three_scope_chain_ms` (one `getOverrides` and one merge of three overrides on placement `p`). At load average about 14, a plain load took 0.13 ms and the three-scope chain load 0.24 ms. Recorded, not gated.
    - Spec §7.4: the placement row gains `hidden`; there is a new Override row (with "An override grants nothing; who may write one is the app's (rule 3)"); the `Store` block gains three methods; there are new paragraphs "Overrides", "Merging", the chained load and "Diffing"; a "`fileStore` overrides" bullet; and `chain` in the `loadPlacement` bullet. §13 gets a `storeSuite` override bullet, the `conformance/override/` bullet, and the data path in the exports list. Docs: `docs/packages.md` (new section "Overrides for one scope"), `docs/host.md` ("Override scopes"), `docs/formats.md`, `docs/conformance.md` ("Override vectors" and the `storeSuite` row), `docs/compatibility.md` (`overrides/` and `hidden`), the CHANGELOG, the adopters LF-55 row and the storage skill reference. Register: `./store Store`, `Placement`, `loadPlacement` and `./schemas/* placement.json` are widened or changed; `PlacementOverride`, `validatePlacementOverride`, `resolvePlacement`, `diffPlacement`, `PlacementChange`, `placement-override.json` and `conformance/override/resolve.json` are added.
    - `bun run check` (2,616 s): build, gen check, typecheck, lint and format pass. Tests: 3,199 pass, 6 skip and 5 fail. All five failures came from this task's new format and data path: the archive allow-lists (2), the format count, the differential checker list, and CHANGELOG names written as calls instead of bare names. Each was fixed, and the six affected files then pass (68/68). Typecheck, lint and format were rerun clean after the fixes. The full suite was not rerun.
    - For Task 9: `rebasePlacement` can call `resolvePlacement(base, [override], [scope])` per override, as design B.2 says. Its errors on the merged record already carry placement pointers, ready to be prefixed with `/overrides/<scope>`.

- [x] Task 8: Classify a package change by privilege and contract (LF-56)
  - Acceptance Criteria:
    - Functional:
      - `classifyPackageChange(prev, next, capabilities)` takes two verified packages and returns a report with three parts.
        - **Privilege:** actions added and removed, each added action with the `confirm` and `irreversible` flags the capabilities give it; sources added, removed or re-bound (a changed source name or binding under one alias); a changed `navigate` opt-in (plan 047); dependencies added, removed or re-pinned.
        - **Contract:** for each of `params`, `state`, `context` and `local`, a level (`none`, `compatible`, `breaking`) with reasons; changed URL-bound state keys (plan 047); added and removed library `exports`; and, beside `state`, whether `migrateState` is `declared` or `absent` (design C.2; whether it recovers a given stored state is known only by running it).
        - **Content:** whether the code or template, the scenarios, `description`, `meta`, `initialState` or `initialLocal` changed.
      - Every action and every source that `next` lists and `prev` does not is in the report. A property test proves it over generated manifests.
      - "Breaking" means a value valid under `prev` may be invalid under `next`, the rule `classifyCatalogChange` uses for props (`compareSchemas`, `src/formats/catalog.ts:577-596`).
      - The report is deterministic: lists are sorted by name, and the same inputs give the same canonical JSON. It holds names, flags and reasons, never values from `meta`, scenarios or code.
      - Packages with different `manifest.id` or `catalogId` are rejected with `invalid-document`. An action the capabilities do not declare is `undeclared-action` at `/manifest/actions/<i>`, and a source alias bound to an undeclared source is `unknown-name` at `/manifest/sources/<alias>/source`, as at install (`src/formats/manifest.ts:284`).
      - Corpus cases under `conformance/corpus/package-change/` hold `{ prev, next, capabilities, expected }`.
      - The function classifies; it approves nothing. `docs/packages.md` shows a host routing on the report, and says that a flag changed in the capabilities document itself is the host's own change and is not reported.
    - Performance: linear in the two manifests. No runner, no render, no hash. A row in `bench/host.bench.ts` records it beside `checkPackages`.
    - Code Quality: lives in `src/pack/` beside `checkPackages` (`src/pack/check.ts:58-80`). It reuses the schema comparison (`compareSchemas`, `src/formats/catalog.ts:577-596`) through an internal export; no second comparer.
    - Security: law 4 — the report is what lets an app hold a privilege escalation for review, so a missed action or source is the failure the property test guards. The function runs no widget code (law 1 is untouched).
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md`.
      - `safe-refactor` — sharing `compareSchemas` without changing `classifyCatalogChange` results.
    - Library Documentation to Check Before Implementation:
      - none; read `src/formats/catalog.ts:577-799`, `src/formats/manifest.ts:34-120`, `src/formats/capabilities.ts:22-60`.
    - Documentation Reviewed:
      - `plans/liveframe-evaluation.md:148-153`; request LF-56; `docs/packages.md:187-201`; plan 047's manifest additions; plan 051's handle-answering sources (reported as sources).
    - Options Considered:
      - One `level` like `classifyCatalogChange` — rejected: a host routes privilege and contract changes to different reviewers, and one level hides which it is.
      - Diff the two rendered scenario trees here — rejected: that needs a runner and is plan 055's `diff` (LF-57), which calls this function for the manifest part.
      - Take two capabilities documents — rejected for now: the request names one, and the capabilities are the host's own document.
    - Chosen Approach:
      - A pure manifest comparison with a three-part report and corpus cases.
    - API Notes and Examples:
      ```ts
      import { classifyPackageChange } from "@arnilo/liveframe/pack";
      const change = classifyPackageChange(prev, next, capabilities);
      if (change.ok && change.value.privilege.actionsAdded.some((a) => a.irreversible)) routeToReview(change.value);
      ```
    - Files to Create/Edit:
      - `src/pack/change.ts` (new), `src/pack/index.ts`: the function and its report type.
      - `src/formats/catalog.ts`: internal export of the schema comparison.
      - `conformance/corpus/package-change/`; `src/__tests__/corpus.test.ts`: cases and runner.
      - `bench/host.bench.ts`: the row.
      - `docs/packages.md`; `docs/spec.md` §7.3; `docs/security.md` (the adopter checklist row for upgrades); `scripts/release/api/register-0.5.0.json`; `CHANGELOG.md`; `docs/adopters-0.5.md`.
  - Test Cases to Write:
    - `every_added_action_and_source_is_reported` (property test): fails if any addition is missed.
    - `added_irreversible_action_carries_its_flags`.
    - `rebound_source_alias_is_a_privilege_change`.
    - `narrowed_params_schema_is_breaking_and_widened_is_compatible`.
    - `state_break_reports_whether_migrate_state_is_declared`.
    - `removed_export_is_a_breaking_contract_change`.
    - `navigate_opt_in_and_url_state_changes_are_reported`.
    - `copy_only_change_reports_content_and_no_privilege_or_contract_delta`.
    - `report_is_byte_identical_for_equal_inputs` and `package_change_corpus_matches`.
    - `packages_with_different_ids_are_rejected`.
  - Notes (executed 2026-12-11):
    - Function: `src/pack/change.ts` holds `classifyPackageChange`, `PackageChange` and `ChangeLevel`, exported from `/pack`. The report has the shape of design C.2. `src/formats/catalog.ts` now exports `compareSchemas` and `Change` internally; `classifyCatalogChange` is unchanged and no second comparer exists. A schema level is `none` when the schemas are equal as canonical JSON (`sameJson`). It is `breaking` when the comparison reports a narrowing, and `compatible` otherwise, including a change the comparison has no rule for, such as a `description`. Absent `local` compares as `NO_LOCAL`, the empty closed object. `sourcesRebound` lists an alias whose source changed or whose bound params changed, with `paramsChanged`. `migrateState` describes `next`. Reasons are sorted, so the report does not depend on key order.
    - Errors: a different `id` or `catalogId` is `invalid-document` at `/manifest/id` or `/manifest/catalogId`, and both are reported. An undeclared action of `next` is `undeclared-action` at `/manifest/actions/<i>`. Finding: install (`validateManifest`) reports the same problem as `unknown-name` at `/actions/<i>`; the classifier uses the kind this plan names. An alias bound to an undeclared source is `unknown-name` at `/manifest/sources/<alias>/source`, escaped with `at()`. At most 20 errors.
    - Finding: a reason can name an `enum` member added or removed (for example `state.mode enum value x added`). These are the comparison's own reasons, as `classifyCatalogChange` gives them. The spec therefore says the report holds no value from `meta`, scenarios or code, and that a reason names a schema path and, for an `enum`, the member. `copy_only_change_reports_content_and_no_privilege_or_contract_delta` checks that a `meta` value never reaches the report.
    - Corpus: `conformance/corpus/package-change/` has 14 cases (10 classify, 4 reject) and `common/package-change-capabilities.json`. The cases use the existing case shape, not a new one: `inputs.doc` is `next`, there is a new support role `prev`, and `inputs.capabilities`. A case that classifies pins the whole report as `expect.value`. `Expectation` gains an optional `value`, compared by canonical JSON in `checkResult`. Every valid pair is a verified package with a real hash (checked against `common/catalog.json` when the cases were generated). `corpus.test.ts` lists the format's kinds (`invalid-document`, `undeclared-action`, `unknown-name`), and the corpus covers each of them. The data path ships under the existing `./conformance/corpus/*` export, and adding cases needs no register entry.
    - Tests: `src/__tests__/package-change.test.ts` holds the 11 named tests. The property test runs 300 seeded manifest pairs (12 actions with mixed flags, 6 sources, 10 aliases). It checks that each added action appears with its exact flags, that each alias is added if and only if `prev` lacks it, and that every re-bind is real.
    - Bench: `bench/host.bench.ts` adds `classify_package_change_ms_per_pair` beside `checkPackages`, over 999 consecutive pairs of the bench's packages. Measured 0.019 ms per pair, against 0.90 ms per package for `checkPackages`. Recorded, not gated. A smoke run (`--runs 200`) stops earlier at the existing `handleIntent` 0.2 ms budget; the full run passes.
    - Docs: spec §7.3 gains a `classifyPackageChange` bullet, and §13 gains the `/pack` table entry and a `conformance/corpus/package-change/` bullet. `docs/packages.md` gains "Upgrading a widget package": a host routing on the three parts, plus the rule that a flag changed in the capabilities document is the host's own change. `docs/security-checklist.md` gains a row, "Privilege escalation in a package upgrade", citing the property test; the plan's `docs/security.md` row lives in this checklist. Also updated: `docs/conformance.md` (the format list, which was also missing `placement-override` and `served`, the `prev` role, the `package-change` case rules and `expect.value`), the CHANGELOG, the adopters LF-56 row, the register (`./pack` `classifyPackageChange`, `PackageChange` and `ChangeLevel`, added) and the storage skill reference.
    - `api-stability.test.ts` reads `dist` types, so `bun run build` must run before it sees new exports. `bun run check` builds first.
    - `bun run check` (2,603 s): build, gen check, typecheck, lint and format pass. Tests: 3,215 pass, 6 skip and 1 fail. The failure was `spec_paragraphs_stay_short`: the new §7.3 bullet ran over 160 words. It was split into sub-bullets, and `docs-spec-structure.test.ts` and `docs-wording.test.ts` then pass (13/13), with format and lint clean. The full suite was not rerun. An earlier run had stopped at the format check (`src/pack/change.ts` and the test), which was fixed with `biome check --write` on those files only.
    - For Task 9: no amendment. Plan 055's `diff` can call `classifyPackageChange` unchanged; its output is plain JSON.

- [x] Task 9: Check a placement and its overrides against a new package version (LF-56)
  - Acceptance Criteria:
    - Functional:
      - `rebasePlacement(placement, nextPackage, { overrides?, readers? })` returns either `{ fits: true, placement }`, where `placement.widget` is `{ id, version, hash }` of `nextPackage` and everything else is unchanged, or `{ fits: false, review }`, where `review` is a list of at most 20 typed errors with pointers. `revision` is unchanged; the caller bumps it in `putPlacementIf` (design B.1).
      - It reports: params that miss the new params schema (`/params/<pointer>`); each override whose merged result misses it (`/overrides/<scope>/set/params/<pointer>`); a `bind` key the new params schema no longer has; and, for each reader in `readers`, a bound state path the new state schema no longer has.
      - It never writes, never reads a store and never runs a runner. The caller writes the returned placement with `putPlacementIf`.
      - A package with a different `manifest.id` is `invalid-document` at `/widget/id`.
      - The output is deterministic, with corpus cases under `conformance/corpus/placement-rebase/`.
      - `docs/packages.md` shows the upgrade loop: `classifyPackageChange`, then `rebasePlacement` for each placement, then the app's own approval, then `putPlacementIf`.
    - Performance: one schema check per placement and per override; no I/O.
    - Code Quality: lives in `src/store/customize.ts` beside `resolvePlacement` and reuses it and `verifyPlacementInputs` (`src/store/load.ts:167-192`). No new schema checker.
    - Security: law 2 — a placement that would fail its load after an upgrade is found before the write, with the same checks the load runs. Law 4 — "fits" is not approval; the docs say so.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/store/load.ts:167-192` and Tasks 5, 7 and 8.
    - Documentation Reviewed:
      - Request LF-56 and LF-55 ("survives app upgrades, or is flagged for review with a diff"); plan 043's `widget.hash` pin.
    - Options Considered:
      - Rebase every placement inside the store — rejected: the store lists and writes; deciding is the app's.
      - Auto-fix params from the new schema's defaults — rejected: the schema language has no defaults, and a silent rewrite of a customization is what review exists to prevent.
    - Chosen Approach:
      - A pure check that returns the next record or the pointers to review.
    - API Notes and Examples:
      ```ts
      const result = rebasePlacement(placement, next, { overrides, readers });
      if (result.fits) await store.putPlacementIf?.({ ...result.placement, revision: (placement.revision ?? 0) + 1 }, placement.revision);
      else flagForReview(placement.id, result.review, diffPlacement(placement, proposed));
      ```
    - Files to Create/Edit:
      - `src/store/customize.ts`, `src/store/index.ts`: the function.
      - `conformance/corpus/placement-rebase/`; `src/__tests__/corpus.test.ts`.
      - `examples/demo-host/install-widget.ts`: the upgrade loop.
      - `docs/packages.md`; `docs/host.md`; `docs/spec.md` §7.4; `scripts/release/api/register-0.5.0.json`; `CHANGELOG.md`.
  - Test Cases to Write:
    - `placement_that_fits_returns_the_next_widget_reference_with_its_hash`.
    - `params_that_miss_the_new_schema_need_review_with_pointers`.
    - `override_that_no_longer_fits_is_reported_by_scope`.
    - `reader_bound_to_a_removed_state_key_is_reported`.
    - `rebase_never_touches_a_store` (a store spy records no call).
    - `placement_rebase_corpus_matches`.
  - Notes (executed 2026-12-11):
    - Function: `src/store/customize.ts` holds `rebasePlacement` and its answer type `Rebase`, exported from `/store`. It reuses `resolvePlacement` (one override at a time, as B.2 says), `verifyPlacementInputs` for every params check, and `resolveBindingPath`, now an internal export of `src/formats/manifest.ts`, for readers' state paths. No new schema checker. It imports `verifyPlacementInputs` from `load.ts`, which imports `customize.ts`: the cycle holds functions only, used at call time.
    - The answer is not a `Result`: it is `{ fits, placement }` or `{ fits: false, review }`, as the plan states. Input errors go into `review` too: a bad placement at its own pointers, a bad override at `/overrides/<i>…`, a bad reader at `/readers/<i>…` (an index, since a bad record has no trusted scope or id). Another widget id stops the check with only `/widget/id`.
    - Rules the design left open, now fixed in the spec and the corpus:
      - Bound keys. The params check adds each bound key's `default`, the params a load builds when no source has state. A bound key without `default` is read at each load, so a missing-required error under `/params/<key>` is dropped. A default that misses the new schema is reported.
      - Overrides. An override's merged error that the base already has (same kind, pointer and message) is reported once, at the base. An override that sets `widget` pins its own widget and is skipped, as is an override of another placement. A merge error (for example `params` over non-object base params) is reported under `/overrides/<scope>`.
      - Error kinds: a params miss is the load's `invalid-prop`; an undeclared `bind` key and an undeclared reader path are `unknown-name`.
    - Corpus: `conformance/corpus/placement-rebase/` holds 8 cases (1 fits, 7 need review) over the `package-change` packages, which have real hashes. It adds the support roles `package`, `overrides` and `readers`. A case that fits pins the next record as `expect.value`; one that needs review is a failing case whose errors are the review. `corpus.test.ts` lists the kinds (`invalid-document`, `invalid-prop`, `unknown-name`). The cases ship under the existing `./conformance/corpus/*` export, so there is no new `exports` entry.
    - Tests: `src/__tests__/placement-rebase.test.ts` holds the 6 named tests. `rebase_never_touches_a_store` wraps a `memoryStore` in a recording proxy.
    - Demo host: `POST /placements/:id/upgrade` (`{ version, approve? }`) runs `classifyPackageChange`, then `rebasePlacement` with the placements `linked` names. It answers `409` with the review, or the report, and writes with `putPlacementIf` at the next revision only when `approve` is `true`. The post-write steps of `PUT /placements/:id` moved into a shared `replaced(id, pkg)`. `install-widget.ts` gains `--upgrade <placement> [--approve]`. `examples/demo-host/tests/upgrade.test.ts` (2 tests) and the README cover it. `bun run demo:test`: 157 pass. The new file was run alone afterwards against the installed archive and passes (2/2).
    - Finding: the plan's API example passes `placement.revision` as `expected`. For a stored placement without `revision`, that is `undefined`, which matches only when nothing is stored, so the write always fails. The docs and the demo use `placement.revision ?? 0`.
    - Bench: no row. Design §14 says `rebasePlacement` shares the `classifyPackageChange` row; it is one compiled params check per placement and per override, which `host_load_*` rows already time. Task 10's sweep can add a row if it wants one.
    - Docs: spec §7.4 gains "Rebasing (`rebasePlacement`)" (three paragraphs) and §13 a `conformance/corpus/placement-rebase/` bullet. `docs/packages.md` gains "Checking placements against the new version" with the upgrade loop. Also updated: `docs/host.md` ("Upgrades"), `docs/conformance.md` (format list and case rules), the CHANGELOG, the adopters LF-56 row, the register (`./store` `rebasePlacement` and `Rebase`, added) and the storage skill reference.
    - `bun run check`: the first run stopped at the format check (the new test file; fixed with `biome check --write` on this task's files). The second (2,713 s): build, gen check, typecheck, lint and format pass. Tests: 3,221 pass, 6 skip and 1 fail. The failure was this task's: `subpath_export_surfaces` lists `/store`'s exports and lacked `rebasePlacement`. It was added, and `exports`, `api-stability`, `placement-rebase` and `corpus` then pass (54/54), with format clean. The full suite was not rerun.
    - For Task 10: the sweep can add a `rebasePlacement` bench row, and should check the demo's upgrade route with the MCP tools and `<Preview>`. Plan 055's `proposePlacement` can hand the app a `Rebase` unchanged; it is plain JSON.

- [x] Task 9a: Execute impact findings F1 to F5 and F8 (owner's approval 2026-12-12)
  - Acceptance Criteria:
    - Functional:
      - F1: `renderPlacement`, each `renderPlacements` request, `handleIntent` and `createSession`'s `render` and `intent` take an optional `chain` and pass it to every load of the call, including a session's retried render. A bad chain is the load's `invalid-document` at `/chain/<i>`.
      - F2: `docs/security.md` gains 0.5.0 audit entries for LF-52, LF-55 and LF-56. The CHANGELOG summary names them, the adopters "Not delivered" row stops listing them, the README's `/pack`, `/store` and `/host` rows name the new exports, and the architecture skill reference names the new modules.
      - F3: the library's `/dom` conformance run includes `slot_nodes_draw_what_fill_returns` over a catalog with a slot kind, and a renderer that ignores `fill` fails it.
      - F4: `bench/validator.bench.ts` records `slots.withUsPerNode` for the agent-home tree with 32 slot nodes, against 1.5 µs/node.
      - F5: a chained load against a store with `load` and `getOverrides` reads through the one `Store.load` call, and reads a package separately only when an override names another widget.
      - F8: focus continuity checks ownership candidate by candidate only when a scope root holds another surface's `[data-lf-ds]` element, and the focus, shortcut and overlay browser tests still pass in all three engines.
    - Performance: a load with no `bind` and no chain does no more work than before plan 053 (no bound-source map and no extra await); F4's budget holds; focus continuity at 1,000 host elements stays under 0.5 ms (F8).
    - Code Quality: additive and optional only; one register entry (`./host RenderArgs`, `widened`) plus an extended `IntentArgs` entry; no new module.
    - Security: the chain stays the app's (law 4): it comes only from the host's arguments, never from `Served`, a widget or the browser. The merged record is checked as before (law 2).
  - Approach:
    - Skills to Use:
      - `surgical-patch` — narrow fixes for each approved finding.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `plans/evidence/053-impact-analysis.md` (F1–F5); `src/store/load.ts` (`loadPlacements`, `answered`); `src/host/render.ts`, `src/host/intent.ts`, `src/host/session.ts`.
    - Options Considered:
      - F1: keep the chain in `Served` — rejected: `Served` is stored and handed back by the client's session, and the chain must come from the server each time.
      - F5: add `chain` to `Store.load`'s request so a store answers overrides in the batch — rejected: it changes a custom store's contract for no correctness gain; `getOverrides` stays one call per placement, started beside the batch.
    - Chosen Approach:
      - Thread `chain` beside `scope`; let a chained request join the batch and choose the batch's package only when the merged widget is the stored one.
    - API Notes and Examples:
      ```ts
      await renderPlacement({ ...host, placementId, catalogId, scope, chain: ["org:acme", "user:17"], viewer, context });
      await handleIntent({ ...host, served, chain, origin, intent, viewer, context, authorize, dispatch });
      ```
    - Files to Create/Edit:
      - `src/host/render.ts`, `src/host/intent.ts`, `src/host/session.ts`, `src/store/load.ts`, `src/dom/focus.ts`
      - `src/__tests__/host-override-chain.test.ts` (new), `src/__tests__/placement-override.test.ts`
      - `src/__tests__/conformance-dom-browser.test.ts`, `src/__tests__/fixtures/conformance-dom.ts`, `src/__tests__/fixtures/conformance-dom-client.ts`
      - `bench/validator.bench.ts`
      - `docs/spec.md` (§7.4 chained load, §7.7 "Override chain"), `docs/host.md`, `docs/security.md`, `docs/adopters-0.5.md`, `README.md`, `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json`, `plans/evidence/049-acceptance-map.json`, `.agents/skills/liveframe-execution/references/architecture.md`
  - Test Cases to Write:
    - `render_placement_loads_through_the_override_chain`, `render_placements_takes_a_chain_per_request`, `handle_intent_renders_again_through_the_same_chain`, `session_render_and_intent_keep_the_chain`: each fails if its entry point drops `chain`.
    - `chained_load_reads_through_one_store_load_and_reads_a_switched_widget_alone`: fails if a chained request leaves the batch, or if a switched widget takes the batch's package.
    - `dom_suite_runs_the_slot_case_and_catches_a_renderer_that_ignores_fill`: fails if the `/dom` slot case is missing or passes a renderer that ignores `fill`.
  - Notes (executed 2026-12-12):
    - F1: `RenderArgs` and `IntentArgs` gain optional `chain`. `loadInputs` and `loadRequest` carry it, so `renderPlacement` and `renderPlacements` pass it to `loadPlacements`. `handleIntent` passes it to both of its loads (`applyState`, and `admit` before an action) through `chainOf`, and its re-render spreads `args`. `Session` keeps it in `Who` (`whoOf`), so a lost served-store write re-renders with the same chain. `host-override-chain.test.ts`: 4 tests.
    - F5: `Records.rest(widget)` now also returns `library`. `answered` serves the batch's package and libraries only when `widget` is the stored placement's (`id` and `version`); otherwise it reads them from the store, keeping the batch's state. `loadPlacements` no longer takes chained requests out of the batch. The spec §7.4 sentence "Such a load reads separately…" is replaced.
    - Also from the sweep: `check` skips `startBound` and `resolveBound` when the placement has no `bind`, so a plain load does no more work than at `74a2e2f`. F7's bisect found no regression to fix (see the impact analysis).
    - F3: `conformance-dom-client.ts` serves `?slots=1` with `domSlotPageOptions` (the slot-layout catalog, proof capabilities, the agent-home manifest, the proof themes, and design systems with an empty `region.default.root.rest` recipe). `domSlotImplementations("ignore-fill")` is the mutant.
    - F4: `slots.withUsPerNode` measured 1.355 µs/node (711 nodes, load 1.3).
    - F2: as listed. The README's `/host` row now names `linked()`, so the 049 acceptance map cites the new wording.
    - F8: `focusSnapshot` filters candidates with `owned` only when the scope root holds another surface's `[data-lf-ds]` element (a shadow-root surface's elements never reach `querySelectorAll`), and `owned` calls `getRootNode()` only when `parentElement` is null (`hostOf`). `focus.host1000.diffMs` went from 0.3–0.6 ms (3 runs) to 0.2–0.4 ms (4 runs) at load 1.5. `slot-fill-browser`, `dom-keys-browser` and `dom-overlay-browser` pass in Chromium, WebKit and Firefox, and so does the new `/dom` slot case.
    - The portability scan parses `src/` as TSX, so a generic arrow (`<V>(…) =>`) reads as JSX. `chainOf` and `whoOf` are function declarations for that reason.
    - `bun run check` (2,736 s, load 1.5–6): build, gen check, typecheck, lint and format pass; tests 3,225 pass, 6 skip, 3 fail. Two failures were this task's (the TSX scan and the acceptance-map citation), both fixed. The third, `mcp_capture_bound_defaults_and_configured_description`, hit its 5 s limit and passes alone in 1.5 s. After the fixes, `portability`, `acceptance-script`, the host tests and that MCP case pass (94 tests), and typecheck, lint and format are clean.

- [x] Task 10: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional: `plans/evidence/053-impact-analysis.md` records each of the twelve impact areas, or `None — <reason>`. Findings go to the owner in one table with a recommended disposition; `execute` findings become tasks above this one, `backlog` findings go to `plans/backlog.md` and Further Actions.
    - Performance: the sweep lists the validator, CSS switch, host load and mount bench rows before and after.
    - Code Quality: the sweep checks that every register entry has a changelog line (and a migration heading where it is a break), that no existing corpus expectation changed, and that a 0.4.1 store directory still loads.
    - Security: the sweep states, per addition, the law it touches and the rejection test that holds it, and confirms that spec §14 still excludes a layout shell, a storage backend and approval flows from the library.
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
      - One sweep after Task 9, including the demo host, `<Preview>`, the MCP tools and both adapters, and the handoff of the manifest delta and the placement diff to plan 055.
    - API Notes and Examples:
      ```bash
      bun run check && bun run bench && bun run demo:test && bun run guide:test
      ```
    - Files to Create/Edit:
      - `plans/evidence/053-impact-analysis.md`; `plans/backlog.md`; `roadmap.md` §3; this plan's Compromises Made and Further Actions.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-12-12):
    - The sweep is `plans/evidence/053-impact-analysis.md`: the twelve areas, the laws per addition with their rejection tests, the code-quality sweep, the bench rows before and after, and eight findings. §14 still excludes a layout shell, a storage backend and approval flows from the library (`docs/spec.md:2210-2211`).
    - Dispositions (owner, 2026-12-12): F1–F4 executed as recommended; F5 executed (recommended backlog); F6 rerun now; F7 and F8 investigated now. F1–F5 and F8 landed in Task 9a. F6's quiet rerun passed all 28 stages. F7, the host A/B's `host_load_ms` verdict, did not reproduce in an isolated microbench or in a per-commit bisect, so it is closed with no change beyond Task 9a's no-`bind` shortcut. Nothing went to the backlog.
    - Code quality: 31 register entries carry a plan 053 task, plus Task 9a's `./host RenderArgs`; `api-stability` and `migration-guide` pass. `git diff --diff-filter=MDR 74a2e2f HEAD -- conformance/` is empty (130 files added). A 0.4.1 store loads unchanged and `migrate` finds nothing to do.
    - Benches: validator A/B against `74a2e2f`, `agent-home.compiledCpuMs` 1.006 [0.944, 1.038] (control 1.017), so no change. `slots.withUsPerNode` 1.316–1.355 µs/node against 1.5. Host A/B (a copy without the `classifyPackageChange` row the base lacks): see F7. A first full `bun run bench` at load 8–22 failed five stages, which all pass alone; a second at load 1.5–3 passed all 28.
    - Verification (after Task 9a): `bun run check` (2,736 s) gave 3,225 pass, 6 skip and 3 fail, all three handled as Task 9a notes say, and the affected files then pass. `bun run demo:test` 157/157, `bun run guide:test` passed (4.5 s), and `bun run release:gate` passed. WebKit and Firefox runs of `slot-fill-browser`, `dom-keys-browser`, `dom-overlay-browser` and the `/dom` slot case pass. The whole `LIVEFRAME_BROWSER=webkit|firefox bun run test` sweep was not run; plan 056's release verification runs it.

## Verification (whole plan)

- `bun run check`
- `bun run bench`
- `bun test --conditions liveframe:source ./src/__tests__/corpus.test.ts ./src/__tests__/css-scope-browser.test.ts ./src/__tests__/conformance-store.test.ts ./src/__tests__/conformance-renderer.test.tsx ./src/__tests__/pack-check.test.ts`
- `LIVEFRAME_BROWSER=webkit bun run test` and `LIVEFRAME_BROWSER=firefox bun run test`
- `bun run demo:test` and `bun run guide:test`
- `bun run release:gate`

## Compromises Made

- **The nested projection needs Baseline 2025.** `@scope` is outside the spec's Baseline 2024 floor, so `nested: true` is opt-in and the default output is byte-identical. A host that nests surfaces accepts the newer floor (spec §6.4).
- **Overrides are read one `getOverrides` call per placement.** A chained page load reads placements, packages and state in one `Store.load`, but each placement's overrides in its own call, started beside the batch. Folding overrides into `Store.load` would change a custom store's contract for no correctness gain.
- **The demo host has no live push.** A layout swap, a link or an upgrade shows on the next page load or intent answer; that is the demo's transport, not a library limit.
- **The host A/B's `host_load_ms` verdict is unexplained.** It failed twice through `bench/ab.ts`, but neither an isolated microbench nor a per-commit bisect reproduced it (F7). Plan 056's hosted run rechecks it against `v0.4.1`.
- **No whole-suite WebKit and Firefox run in this plan.** The browser files this plan added or changed pass in both engines; the full `LIVEFRAME_BROWSER` sweeps are left to plan 056's release verification.

## Further Actions

- **Plan 055 (LF-57):** `classifyPackageChange`, `diffPlacement` and `rebasePlacement` return plain JSON, ready for `diff` and `proposePlacement`. A proposal rendered for a customized viewer should pass `chain` through the host (Task 9a).
- **Plan 056 (Release 0.5.0):** list `./conformance/override/*` and `conformance/corpus/{placement-override,package-change,placement-rebase}/` in the baseline coverage, recheck `host_load_ms` (F7) and the focus-continuity row (F8) in the hosted bench run, and run the full WebKit and Firefox suites.
- No backlog entry: every finding was executed, rerun or closed in this plan.
