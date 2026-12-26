# Phase 7 Part AS: Catalog Structure

Depends on: nothing open; 0.5.0 is released. Implements [the catalog states how each element is built](../decision-logs/2026-12-26-1302-catalog-states-how-each-element-is-built.md), "the decision" below.

## Objectives

- Let a catalog say how each part of a primitive is built, as closed, validated data.
- Write the structure CSS from that data, under today's slot classes, with no change to implementations.
- Move the proof, starter and demo-host structure into their catalogs, and prove that nothing moves on screen.
- Give renderers a conformance case that fails when a host does not honour the table.

## Expected Outcome

- `validateCatalog` accepts an optional `structure` table and refuses every malformed or unknown entry with a typed error at its pointer.
- `structureCss(catalog, { nested? })` returns a deterministic sheet, and an empty one for a catalog without the table.
- The proof, the starter and the demo host draw the same boxes as before from their catalogs. App CSS keeps only what the table cannot say, listed in one evidence file.
- A catalog without `structure` validates, generates and projects byte-identically to 0.5.0.

This plan implements a gap reported by the evaluation of a native renderer for Clay, in roadmap Phase 7. Spec sections touched: §5 (catalog fields and versioning), §6.2 (the boundary), §6.4 (the sheets) and §13 (exports and conformance). It ships no renderer without CSS, no change in Clay or Synapta, no container queries, and no release: no version is bumped, and the owner decides which release carries it. Every change here is additive, so it fits the 0.5.x promise; the entries go in `register-0.5.1*.json`, which today's gate reads.

## Rules for every task

1. **The words are fixed.** The decision's table is the whole vocabulary. A word it lacks is a finding for the owner, never an improvised field.
2. **Unchanged input, unchanged output.** Existing sheets, generated modules, digests and corpus expectations keep their bytes for a catalog without `structure`.
3. **No structure in a recipe, no look in the table.** Law 3 and the decision's refusals hold in both directions.
4. **Register.** Each declaration or schema change has an `added` or `widened` entry in the task that makes it. A task that needs `changed` or `removed` stops and asks the owner.

## Tasks

- [x] Task 1: Settle the details the decision leaves open, and record the baseline
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/058-structure-design.md` answers each question below, with a reason and the test that will hold it:
        1. **Overlays.** Recipe keys also allow `axis:value` and compound overlays (`src/formats/axes.ts:16`). Does the table accept them with the recipe cascade of spec §6.2? Proposed: yes, by the same grammar and the same order, so there is one key language.
        2. **Edges in right-to-left text.** Proposed: `left` and `right` mean inline start and end, as `borderLeftWidth` and `insetLeft` already do.
        3. **Two catalog majors on one page.** Design-system sheets are separated by `data-lf-ds` (spec §6.4 rule 4), but the slot class alone cannot tell `button` of one major from the other's. Choose between an optional list of design-system identities to scope the sheet by, and a documented limit. App primitive CSS has this limit today.
        4. **`value`.** The custom property an implementation sets, its name (the trial used `--lf-value`), its unit, what an unset value means, and how the base sheet keeps a page's own property out (`src/css/base.ts:30`).
        5. **Hidden parts.** The rule that keeps `[hidden]` hidden, its specificity, and `hidden="until-found"`, which must not become `display:none`.
        6. **States.** Which selectors and hover guards the table shares with recipes, and that a state emits only what differs from `rest`.
        7. **Meaningless combinations**, such as `columns` without `grid`, `justify` in a `flow`, or `cover` with `place`. Each is refused or ignored, in one stated way.
        8. **`grid` without `rows`** packs its rows at the start (`align-content:start`), as the trial needed.
        9. **Bounds:** the most entries, the largest number per unit, and the most declarations a catalog can project.
      - The note maps every declaration of the three sheets (`proof/renderer/primitives/base.ts`, `packages/starter/src/styles.ts`, `examples/demo-host/primitives/css.ts`) to a word, or to "stays in app CSS" with a reason. This replaces the decision's approximate count.
      - If an answer changes a word or a value of the decision, the owner approves it before Task 2, and the affected tasks are amended.
    - Performance: the note records `bench/css.bench.ts`, `bench/format-install.bench.ts` and `bench/validator.bench.ts` before the change, with the machine's load, and sets the budgets of Tasks 2 and 3.
    - Code Quality: one evidence file; no source change.
    - Security: the note names, for each of the four laws, the check that holds it. The table is app-owned catalog data; widget code cannot write it (law 3).
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/styling.md` and `references/formats.md`.
    - Library Documentation to Check Before Implementation:
      - MDN, through `find-docs`: `hidden="until-found"`, `min-width:auto` in flex and grid, logical inset properties.
    - Documentation Reviewed:
      - The decision; spec §5, §6.2, §6.3, §6.4; `docs/styling.md` "App primitive CSS" and "Two catalog majors on one page".
      - `src/formats/axes.ts:16-40`, `src/resolve.ts:89-205`, `src/css/design-system.ts:46-111`, `src/css/scope.ts`.
      - [`evidence/058-structure-proof-table.json`](evidence/058-structure-proof-table.json): the trial's table for the proof catalog, a starting point and not a result.
    - Options Considered:
      - Settle these while coding — rejected: 1, 2, 4 and 7 are format meanings that a stored catalog will depend on.
      - Reopen the vocabulary — rejected: it is approved and was tried on two catalogs.
    - Chosen Approach:
      - A short design note, then code.
    - API Notes and Examples:
      ```json
      {
        "structure": {
          "tab.*.root.rest": { "arrange": "row", "hug": true, "align": "center", "minHeight": "2.25rem" },
          "switch.*.track.selected": { "justify": "end" }
        }
      }
      ```
    - Files to Create/Edit:
      - `plans/evidence/058-structure-design.md`: new.
      - this plan: amendments, if an answer needs one.
  - Test Cases to Write:
    - none; each answer names the test a later task writes.
  - Notes (executed 2026-12-26):
    - [`evidence/058-structure-design.md`](evidence/058-structure-design.md) answers the nine questions, maps every declaration of the three sheets, and records the baseline and budgets. No answer changes a word or a value of the decision.
    - Two proposals changed. A state writes the words it names, not only what differs from `rest`, because two states can hold at once. In the nested form only state rules are scoped, because a scoped `rest` rule would beat app CSS.
    - Findings for later tasks: the conformance pages load library sheets after app CSS (Task 6 must put structure first); `box.callout` tracks, the switch's thumb and `[open] > summary` stay in app CSS (Tasks 4 and 5); `structure` must not enter the catalog schema's `$defs`, which the MCP output schemas copy (Task 2).
    - The machine was loaded (39–47 on 16 CPUs), so Task 2's 2% rule is judged with interleaved runs.
    - Checked: documents only, no source change.

- [x] Task 2: Add `structure` to the catalog format
  - Acceptance Criteria:
    - Functional:
      - `Catalog.structure` is optional. Its keys follow the recipe-key grammar and its values are the decision's words, closed.
      - Refused, each with its pointer under `/structure/<key>`: an unknown kind, variant, slot, state, axis or axis value (`unknown-name`); a word outside the table, a value of the wrong form, `calc()`, a URL, CSS text, a negative or oversize number, an edge without `place`, an empty entry or track list, and `null` (`invalid-document`); a `space.*` name the vocabulary lacks (`unknown-name`).
      - `classifyCatalogChange` reports any difference in `structure` as minor, one reason per key, and `none` when the tables are equal whatever their key order.
      - One internal resolver turns the table into the parts of each kind, variant and slot, by the cascade Task 1 fixed.
      - The TS type and `schemas/catalog.json` change together, and the drift and Ajv-agreement tests cover the field.
      - Generated types, element and template schemas, digests and the MCP `list_primitives` and `list_vocabulary` results are byte-identical with and without the field.
    - Performance: installing the proof catalog without the field stays within 2% of Task 1's baseline; with it, within the budget Task 1 set. Tree validation never reads the table.
    - Code Quality: `src/formats/structure.ts` holds the words, their value rules and the resolver, built on `src/schema.ts` and `src/formats/axes.ts`. The kind, variant, slot, state and axis check now in `checkRecipe` (`src/formats/design-system.ts:344`) becomes one shared function, not a copy. No host API.
    - Security: law 3. No value reaches a sheet as free text: every accepted string is a listed word, a declared name, or a number with a listed unit. The tests include injection attempts such as `1px;background:url(x)`.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md`; `typescript-advanced-types` — the entry type.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `src/formats/catalog.ts:74` (`catalogFields`), `:267` (`catalogSchema`), `:497` (`validateCatalog`), `:828` (`classifyCatalogChange`); `src/formats/design-system.ts:344` (`checkRecipe`); `src/resolve.ts:102` (`axisLayers`).
    - Options Considered:
      - A `structure` object inside each definition — rejected: the decision keys the table as recipes are keyed.
      - Export the resolved table from the root — deferred: no TypeScript consumer outside `/css` needs it. A second renderer can ask for it.
      - Call a structure change major — rejected: no tree or package becomes invalid.
    - Chosen Approach:
      - One optional top-level field, checked after definitions and vocabulary are known.
    - API Notes and Examples:
      ```ts
      validateCatalog({ ...catalog, structure: { "tab.*.root.rest": { width: "calc(1px + 2px)" } } });
      // { ok: false, errors: [{ kind: "invalid-document", pointer: "/structure/tab.*.root.rest/width", … }] }
      ```
    - Files to Create/Edit:
      - `src/formats/structure.ts`: new.
      - `src/formats/catalog.ts`, `src/formats/design-system.ts`, `src/index.ts`: the field, the shared key check, the exported type.
      - `schemas/catalog.json`: regenerated by `scripts/schemas.ts`.
      - `conformance/corpus/catalog/`: valid and invalid cases.
      - `docs/spec.md` §5 (the field, its words, versioning) and §6.2 (the boundary sentence, citing the decision).
      - `docs/formats.md`: the field and a row in the change table.
      - `docs/compatibility.md`: a 0.5.0 validator refuses a catalog that has the field.
      - `.agents/skills/liveframe-execution/references/styling.md` and `references/formats.md`: the boundary and the field.
      - `scripts/release/api/register-0.5.1.json`; `CHANGELOG.md`.
  - Test Cases to Write (`src/__tests__/structure.test.ts` unless named):
    - `structure_accepts_every_word_of_the_decision`: fails if a word or value form is missing.
    - `structure_refuses_each_malformed_entry_at_its_pointer`: one case per refusal above; fails if any is accepted or misplaced.
    - `structure_cascade_follows_the_recipe_order`: `*`, variant, axis, compound, state; fails if a later layer loses.
    - `structure_change_is_minor` (`catalog.test.ts`): fails if classed major or unnoticed, or if key order matters.
    - `generated_output_ignores_structure`: fails if a digest, type or agent schema changes.
    - The existing schema-drift, Ajv and corpus suites, extended with the new cases.
  - Notes (executed 2026-12-26):
    - `src/formats/structure.ts` holds the words, their schema, the checks and `resolveStructure`. `checkRecipeKey` in `src/formats/axes.ts` is the key check recipes and the table share; recipe messages are unchanged.
    - The root also exports the types `Structure` and `StructureEntry`. The schema is inline in `catalog.json`, not in `$defs`, because the MCP output schemas copy `$defs`.
    - Eleven corpus cases and one valid one cover each kind of refusal; none of the existing cases changed.
    - Performance, CPU time, 160 alternating batches of the 232aef3 code and this one in one process: 1.00 times without the field (a control of identical code measured 0.95). With the trial's table 0.84 ms, budget 1.5 ms.
    - Ran: `check:static`, and the structure, catalog, design-system, schema, corpus, export, portability, API, bundle, MCP and docs suites. Three `cli-mcp` tests missed fixed time limits (100 ms a render, 5 s a capture) at a load of 30 on 16 CPUs; two of them also miss on the untouched commit. They run again in the full check at the plan's end.

- [x] Task 3: Project the table with `structureCss`
  - Acceptance Criteria:
    - Functional:
      - `structureCss(catalog, { nested? })` returns `Result<string>`: rules under `:where([data-lf-ds])` and the slot classes, in state order. It is empty when the catalog has no table.
      - The sheet loads after the base sheet and before app primitive CSS. A recipe, and app CSS, win over it at equal specificity; a node's style prop wins over all three.
      - The decision's renderer rules 1 to 5 and 8 hold in Chromium, Firefox and WebKit. Rules 6 and 7 are an implementation's work in a browser; the docs say so.
      - A hidden part stays hidden, and `hidden="until-found"` still works.
      - `nested: true` keeps a surface's structure, including its state rules, out of surfaces nested in its slots.
      - Other sheets keep their bytes, except the base sheet if Task 1 adds the unset `value` property. That change is registered in the changelog.
    - Performance: within Task 1's budget per sheet. The bench records the proof sheet's bytes, raw and gzip. The warm-switch budget (≤ 16.67 ms) still holds.
    - Code Quality: `src/css/structure.ts` reuses `slotClass`, `valueVar`, `stateSelectorsFor`, `selector` and `nestedRules`. The state selectors have one definition.
    - Security: laws 2 and 3. The function validates the catalog first and returns errors with no partial sheet. Its output passes the CSP suite without `unsafe-inline`.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/styling.md`; `find-docs` — the MDN pages of Task 1.
    - Library Documentation to Check Before Implementation:
      - Playwright, at the repository's pinned version: computed style and bounding boxes in three engines.
    - Documentation Reviewed:
      - `src/css/base.ts:10`, `src/css/design-system.ts:96` (`selector`) and `:435` (`stateRules`), `src/css/scope.ts` (`nestedRules`), `src/css/names.ts`.
    - Options Considered:
      - Emit from `designSystemCss` — rejected in the decision (alternative 5).
      - Emit from `baseCss` — rejected: a host that adds a table would change the sheet every host loads, and the base sheet knows no app kinds.
    - Chosen Approach:
      - A fourth pure function beside the three that exist.
    - API Notes and Examples:
      ```ts
      import { baseCss, structureCss } from "@arnilo/liveframe/css";
      const sheets = [baseCss(catalog), structureCss(catalog)]; // then app primitive CSS, themes, design systems
      ```
    - Files to Create/Edit:
      - `src/css/structure.ts`: new. `src/css/index.ts`: the export. `src/css/design-system.ts`: share `selector`.
      - `src/css/base.ts`: the unset property, if Task 1 says so.
      - `bench/css.bench.ts`: rows for the new sheet.
      - `docs/spec.md` §6.4 (a fourth sheet and the order) and §13 (the export); `docs/styling.md` ("App primitive CSS" and the sheet list).
      - `scripts/release/api/register-0.5.1.json`; `CHANGELOG.md`.
  - Test Cases to Write (`src/__tests__/css-structure.test.ts` and `css-structure-browser.test.ts`):
    - `structure_sheet_is_deterministic_and_empty_without_a_table`: fails on key-order dependence or stray rules.
    - `each_word_projects_its_declarations`: fails if a word is dropped or mistranslated.
    - `recipe_app_css_and_style_prop_win_in_order`: fails if structure outranks any of them.
    - `renderer_rules_hold_in_three_engines`: one box check per rule; fails if, say, a gap appears in a `flow`.
    - `hidden_parts_stay_hidden`: fails without the hidden rule.
    - `nested_structure_stops_at_the_inner_surface` (`css-nested.test.ts`): fails if a state rule crosses.
    - `right_to_left_mirrors_edges`: fails if edges are physical.
    - `exports.test.ts`, `portability.test.ts`: cover the new file and export.
  - Notes (executed 2026-12-26):
    - `structureCss` is in `src/css/structure.ts`. It shares `selector`, `stateSelectorsFor` and the state constants with the design-system projection. The base sheet did not change: the structure sheet unsets `--lf-value` itself.
    - In the nested form only state rules are scoped (Task 1's finding), so app CSS that overrides a structure state on such a page needs more than one class. `docs/styling.md` and spec §6.4 say so.
    - Recipes and the table share no CSS property, so a recipe never has to beat one; `structure_and_recipes_share_no_property` holds that. App CSS and style props are tested in the browser.
    - The trial's proof table projects to 4,000 bytes (808 gzip) in 1.80 ms CPU, 1.87 ms nested; budgets 16 KB and 3 ms. The bench rows measure the real sheet from Task 4, when the proof catalog has a table.
    - Ran: `check:static`; the structure, CSS, nested, CSP, scope, export, portability, API, bench and docs suites; `css-structure-browser` in Chromium, Firefox and WebKit.

- [x] Task 4: Move the proof's structure into its catalog
  - Acceptance Criteria:
    - Functional:
      - The proof catalog carries the table. `primitiveCss` keeps only what Task 1's map marked as app CSS.
      - Every element of every proof scenario and of the primitive gallery has the same box, within 0.1 px, and the same computed styles as before, under both design systems, at 1,000, 600 and 360 px. Any style difference with no visible effect is listed with its reason. Any box difference is fixed, or put to the owner.
      - Certified parity stays within its recorded results (0.72% / 0.75% / 0.97%).
    - Performance: the warm-switch tests pass unchanged.
    - Code Quality: the table has one source, `proof/catalog/`, exported by the existing scripts. The comparison is one script, reused by Task 5. `src/` imports nothing from `proof/`.
    - Security: none — no new input; the validator of Task 2 checks the table.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/proof.md`.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `proof/renderer/primitives/base.ts`, `proof/css/sheets.ts:32`, `proof/host/server.ts:25`, `proof/scripts/export-catalog.ts`, `proof/scripts/export-formats.ts`, `proof/scripts/parity.ts`; `graft grep "primitiveCss"` for every user of the sheet.
    - Options Considered:
      - Leave the proof as it is — rejected: it is the only place where two design systems and a pixel bar test the claim that nothing moves.
      - Compare screenshots only — rejected: the trial missed one planted mistake until computed styles were compared too.
    - Chosen Approach:
      - Capture boxes and computed styles before and after, then compare. Start from the trial's table.
    - API Notes and Examples:
      ```bash
      timeout 60s bun proof/scripts/export-formats.ts --out src/__tests__/fixtures/proof
      bun proof/scripts/parity.ts --out evidence/parity
      ```
    - Files to Create/Edit:
      - `proof/catalog/structure.ts`: new. `proof/scripts/export-catalog.ts`, `proof/renderer/primitives/base.ts`, `proof/css/sheets.ts`, `proof/host/server.ts`.
      - `proof/scripts/compare-structure.ts`: new.
      - `src/__tests__/fixtures/catalog.json`, `src/__tests__/fixtures/proof/catalog.json`: regenerated.
      - Every test that builds a page from `primitiveCss`: `css-csp-browser`, `css-scope-browser`, `dom-isolation-browser`, `react-browser`, `fixtures/motion-browser`, and the proof's own.
      - `plans/evidence/058-structure-comparison.md`: results, and the mistakes planted to test the script.
      - `docs/styling.md`: the paragraph on the proof host.
  - Test Cases to Write:
    - `proof_structure_draws_the_same_boxes`: fails if any table entry is dropped or altered. Prove it with at least five planted mistakes, one of which changes no box.
    - The existing proof, parity and switch suites, unchanged.
  - Notes (executed 2026-12-26):
    - `proof/catalog/structure.ts` is the one source; the two exporters write it into the fixtures. `primitiveCss` keeps four rules: the callout's columns, the switch thumb's transform, the summary's pointer, and the margin on an open disclosure's own summary.
    - No box moved in about 50,000 comparisons. One computed style changed (`text-align: left` is `start` on ghost buttons). Results and planted mistakes: `plans/evidence/058-structure-comparison.md`.
    - Differences from the trial's table: `switch.*.track.selected` is out (it moved the thumb 2 px); `grid` and `box.callout` state `rows: ["fit"]`, so a grid taller than its content still stretches; the callout's columns stay in app CSS, because the table's `1fr` keeps the longest word.
    - Parity equals the counts in `proof/PARITY.md` to the pixel (0.78 / 0.84 / 1.007%, accepted 2026-10-31). The figures in this plan are older.
    - **Found:** four `mcp-capture` tests wrote their config to the temp folder and imported `@arnilo/liveframe/preview/worker` by name. Bun resolved that to the published 0.5.0 in its cache, so they tested the last release. They now import this checkout by path.
    - **Found:** a document that replaces a catalog's `definitions` must drop or replace `structure` too, or it is refused. Four tests did this; an app that derives a smaller catalog will meet it. Put to Task 7.
    - `agent-home.manifest.json` was not regenerated: the committed file has a `locale` the exporter does not write, from before this plan. Put to Task 7.
    - The proof's sheet is 3,382 bytes (695 gzip); `structureCss` takes 2.2 ms CPU at the median, plain or nested (budget 3 ms), beside 1.3 ms for `validateCatalog` alone, at load 31 on 16 CPUs.
    - Two tests failed on this host in the same way on the untouched base: `stream_patch_matches_diff_trees_in_effect` (5 s limit) and, at times, `capture_returns_png_snapshot_and_errors_per_cell` (100 ms render limit).

- [x] Task 5: Move the starter's and the demo host's structure into their catalogs
  - Acceptance Criteria:
    - Functional:
      - `starter.ui@1`, `starter.ui@2` and the demo catalog carry tables. Task 4's comparison finds no box difference for any starter kind in React and `/dom`, in every fixture state, nor for the demo pages, including the layout page that nests surfaces.
      - The starter's public exports keep their names. `primitiveCss` still holds all the structure a host needs, so a host that loads `styles()` or `primitiveCss` changes nothing.
      - The demo host loads `structureCss(catalog, { nested: true })` between its base and primitive sheets, as the worked example.
      - A kind whose catalog lacks a needed part name keeps that rule in CSS. No slot is added in this plan.
    - Performance: the starter sheet's size, raw and gzip, is recorded. Growth above 10% gzip goes to the owner.
    - Code Quality: the generated part and the hand-written rest are separate constants; no rule appears in both.
    - Security: none — app-owned data, checked by Task 2's validator.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/styling.md` and `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - React Aria Components, at the starter's pinned version: which parts set inline structure or `hidden`.
    - Documentation Reviewed:
      - `packages/starter/src/styles.ts:8-108`, `packages/starter/src/catalog.ts`, `packages/starter/archive-smoke.ts`, `examples/demo-host/styles.ts`, `examples/demo-host/primitives/css.ts`.
    - Options Considered:
      - Make hosts load the new sheet themselves — rejected: a host on `primitiveCss` would lose its layout on upgrade.
      - Leave the starter alone — rejected: it is what new hosts copy, and the only sheet with sliders, tables and charts.
    - Chosen Approach:
      - Build `primitiveCss` from `structureCss(catalogV2)` plus the rest, after proving that both majors give the same structure.
    - API Notes and Examples:
      ```ts
      export const primitiveCss = `${valid("structure sheet", structureCss(catalogV2))}\n${rest}`;
      ```
    - Files to Create/Edit:
      - `packages/starter/src/catalog.json`, `catalog.v2.json`, `styles.ts`, `README.md`; the packed-archive smoke tests.
      - `examples/demo-host/catalog.json`, `styles.ts`, `primitives/css.ts`, `README.md`, and the two conformance tests that import `primitiveCss`.
      - `scripts/release/api/register-0.5.1-starter.json`, if a declaration changes; `CHANGELOG.md`.
  - Test Cases to Write:
    - `starter_structure_draws_the_same_boxes`: React and `/dom`; fails if a kind moves.
    - `starter_majors_share_one_structure`: fails if the two tables differ, which one sheet could not serve.
    - `starter_primitive_css_is_complete`: a page with only `primitiveCss` and the library sheets matches 0.5.0; fails if a rule is lost.
    - `demo_nested_surfaces_keep_their_structure`: fails if an outer surface restyles an inner one.
  - Notes (executed 2026-12-26):
    - `starter.ui@1` and `@2` carry the same table. `primitiveCss` is generated from it plus the rules it has no word for, so a host that loads it needs nothing new. Where a host adds a variant or tone the table does not name, `styles.ts` keeps a fallback rule, as 0.5.0's prefix selectors did.
    - No box moved in the starter (React and `/dom`) or the demo host; the three computed values that changed are in `plans/evidence/058-structure-comparison.md`. The comparison library is `proof/scripts/compare-sheets.ts`; `compare-structure.ts` is its command line.
    - The starter's structure sheet grows 18% gzipped (1,818 to 2,153 bytes), above the plan's 10% line. **For the owner.**
    - **For the owner:** a host that filters the starter's `definitions` but keeps the rest of the catalog now gets `unknown-name`, because the table names kinds that are gone. Two of the starter's own tests did this. Documented in `docs/formats.md`, the starter README, the changelog and the register.
    - The declared type of `primitiveCss` widened from its literal text to `string` (register entries for `.` and `./dom`).
    - React Aria Components 1.22.1: its overlays are placed inline and its disclosure panels use `hidden="until-found"`; the table sets neither.

- [x] Task 6: Check the table in the conformance suites
  - Acceptance Criteria:
    - Functional:
      - `conformancePage()` and `domConformancePage()` load `structureCss(catalog)` after the base sheet, so an app needs no new option.
      - A renderer case, `parts_are_built_as_the_catalog_says`, checks each drawn part that has an entry: its display form, its fixed sizes, its placement, and that a hidden part is not shown. It compares computed style in the page and names the kind, part and word that differ. It adds nothing for a catalog without a table.
      - An implementation that ignores a slot class, or app CSS that contradicts the table, fails the case.
    - Performance: the case reads each fixture once and adds less than 10% to the browser suite's time on the proof catalog.
    - Code Quality: one definition, run by both adapters (spec §13).
    - Security: none — the suite runs on the app's own page and fixtures.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - none beyond Task 3's.
    - Documentation Reviewed:
      - `src/conformance/react/page.tsx:86`, `src/conformance/dom/page.ts:104`, `src/conformance/renderer/structure.ts:130`, `src/conformance/design-system.ts:114`; spec §13.
    - Options Considered:
      - Compare exact boxes — rejected: fonts and content differ per app, so it would be flaky.
      - No case — rejected: a host that forgets the sheet, or a second renderer, would then drift silently, which is the problem the decision solves.
    - Chosen Approach:
      - Computed-style facts that follow from the table alone. App CSS that overrides an entry on purpose must change the entry.
    - API Notes and Examples:
      ```ts
      // tab.default.root: "minHeight" is 2.25rem in the catalog, 0px on the page
      ```
    - Files to Create/Edit:
      - `src/conformance/react/page.tsx`, `src/conformance/dom/page.ts`, `src/conformance/renderer/` (tentative: the file that fits the browser cases).
      - `docs/spec.md` §13; `docs/conformance.md`; `docs/adopters-0.5.md` (tentative: the owner's release choice decides which notes carry it); `CHANGELOG.md`.
  - Test Cases to Write:
    - `conformance_catches_ignored_structure`: a planted implementation without its class, and planted app CSS, each fail the case.
    - `conformance_without_structure_is_unchanged`: same case list and results as 0.5.0.
    - The proof, starter and demo conformance suites pass with their tables.
  - Notes (executed 2026-12-26):
    - The case is in `src/conformance/renderer/parts.ts`. The page only reads computed styles; the test process judges them, with the structure sheet's own selectors and `combineStates`, so the case and the sheet cannot disagree about a state.
    - `structureCss` goes in its own `<style>` before everything in the head (in `<lf-surface>`, after the base sheet), so app CSS still wins as it does on a host's page.
    - A part with an entry that no example or fixture draws fails the case, because a forgotten class looks the same. The starter's fixture gained a heading for it.
    - **An adversarial review of the whole change found thirteen real defects, all fixed.** One was in Task 2: checking a hostile catalog within every bound took 13.9 s of CPU, and now takes 0.13 s. Two were in Task 3: a state could lose its value to an earlier one that had set the property back, and the spec did not say that words sharing a property are restated together. Eight were false failures of the new case, for example a selected stack around an unselected one, padding wider than a fixed size, or an open modal dialog. The rest were upgrade notes. `conformance-parts-browser.test.ts` holds them, with every pair of states that share a property, in Chromium, Firefox and WebKit.
    - Time on the proof catalog: 6.6 s of the suite's 141 s, 4.7% (budget 10%), at load 40 on 16 CPUs.
    - Ran: `check:static`; the proof, starter (React and `/dom`), demo and reference conformance suites. On this loaded host the reference suite's longest test once passed its 120 s limit and passed on the next run.

- [x] Task 7: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional: `plans/evidence/058-impact-analysis.md` records all twelve impact areas. It answers three questions by name: does spec §6.2 still draw one clear line between look and structure; what must Clay do to adopt the table (four part names, and look that only its component CSS holds); and what would a renderer without CSS still miss. Every finding is put to the owner with a recommended disposition, and the answer is recorded.
    - Performance: every budget of Tasks 2 to 6 is listed with its result and the machine's load.
    - Code Quality: roadmap §3, `plans/README.md`, the backlog, Compromises Made and Further Actions match what was delivered.
    - Security: the sweep names the test that holds each law, and confirms that no existing check was weakened.
  - Approach:
    - Skills to Use:
      - `create-plan` — "Final task: impact analysis".
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `.agents/skills/create-plan/references/liveframe.md` §5; the decision; Task 1's note.
    - Options Considered:
      - none beyond the standard sweep.
    - Chosen Approach:
      - One sweep after Task 6. It ends by asking the owner which release carries this work.
    - API Notes and Examples:
      ```bash
      bun run check && bun run bench --only css,format-install,validator
      ```
    - Files to Create/Edit:
      - `plans/evidence/058-impact-analysis.md`; `plans/backlog.md`; `roadmap.md` §3; this plan.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-12-26):
    - [`evidence/058-impact-analysis.md`](evidence/058-impact-analysis.md) holds the twelve areas, the three answers, the laws, the budgets with their load, the verification and eight findings. The owner accepted every recommendation, and chose **0.6.0** as the release ([decision](../decision-logs/2026-12-26-1739-release-the-structure-table-as-0-6-0.md)).
    - The full test run found one miss of Tasks 4 to 6: `css-browser.test.ts` narrows the proof catalog and kept its table. Fixed here.
    - Every check of "Verification" passes, with one exception on this loaded machine: `stream_patch_matches_diff_trees_in_effect` misses its 5 s limit, as it does on the commit before this plan, and passes with a longer one. `guide:test` and `release:gate` needed a second run, for the same reason.

## Verification (whole plan)

- `bun run check`
- `bun run bench --only css,format-install,validator` (record the machine's load with the run)
- `bun proof/scripts/compare-structure.ts` and `bun proof/scripts/parity.ts --out evidence/parity`
- `bun run demo:test` and `bun run guide:test`
- `bun run release:gate`

## Compromises Made

- The starter's `primitiveCss` is 18% larger gzipped, over this plan's 10% line. The owner accepted it.
- The callout's tracks and the switch's thumb stay in app CSS. The table's `1fr` keeps a part's longest word, and the thumb would move by up to 2 px.
- Two states do not combine words that share a CSS property; the later one starts from `rest` (spec §6.4).
- Two surfaces of different catalog majors on one page mix their structure when their tables differ.
- The conformance case compares display form, placement and fixed sizes. It does not compare alignment, overflow, or sizes that depend on content.
- Everything was measured on a busy machine, so budgets are judged in CPU time.

## Further Actions

- **0.6.0 release plan (next):** rename the 0.5.1 registers, raise the starter's peer range, and write the adopter and migration notes.
- **Plan 059:** the resolved table, `combineStates` and the state order as public values, for a renderer without CSS.
- **P3, backlog:** the exporter that drops `locale`; a check that keeps tests off the published package.
- **Clay's own work:** name four parts in its catalog, and move the look its component CSS holds into recipes.
