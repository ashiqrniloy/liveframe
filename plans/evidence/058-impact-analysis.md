# Plan 058 impact analysis: the catalog's structure table

Swept on 2026-12-26 after Tasks 1 to 6 (commits 330a6a8 to b4baaa3, and the test fix in this task; "before" is 232aef3). Nothing is released and no version is bumped.

## Three questions

**1. Does spec §6.2 still draw one clear line between look and structure?** Yes, and it is now checked. Recipes own the look, the table owns how a part is built, and a node's style prop still wins. The recipe grammar and the table share no CSS property (`structure_and_recipes_share_no_property`), so neither has to beat the other. One line is new: between the table and app CSS. App CSS keeps what has no word: a transform, a pointer's shape, an overlay's distance, layers, `[open] > summary`, and tracks that may go below the longest word (F4).

**2. What must Clay do to adopt the table?**
- Name four parts its catalog leaves out: the tab strip's band, an option's label, a meter's track and a meter's reading. An entry for an undeclared slot is `unknown-name`. Adding a slot is a minor catalog change, and each design system must then give it a `rest` recipe.
- Move the look that only its component CSS holds (colour, padding, gap, borders) into recipes. The table refuses those words.
- Write the table, load `structureCss(catalog)` after the base sheet and before its own CSS, and delete what the table now says. `proof/scripts/compare-sheets.ts` shows a way to prove that no box moved; it is not published.
- Have its examples draw every described part, or the new conformance case fails.

**3. What would a renderer without CSS still miss?**
- The resolved table: `resolveStructure` and `combineStates` are internal, so it would repeat the cascade.
- State names, their order, what counts as each state, and that disabled and pending cancel hover and press.
- The same for recipes: the key a node resolves to.
- The element tree inside a primitive. The table says how a part is built, not which part sits in which.
- The few rules left in app CSS, and text measurement.

Plan 059 plans the first three. The other two belong to the app.

## Twelve impact areas

| Area | Impact and evidence |
|---|---|
| 1. Spec | §5 (the table), §6.2 (the boundary), §6.4 (the sheet, states, nested form, two majors on a page) and §13 (the conformance case) describe what was built. The review found one gap, now stated in §6.4: words that share a property are restated together by a state (F5). |
| 2. Public API and formats | Added: `Catalog.structure`, `Structure`, `StructureEntry`, `structureCss`. Widened: the starter's `primitiveCss`, from its literal text to `string`. All are in `register-0.5.1.json` and `register-0.5.1-starter.json`, with no `changed` or `removed` entry. A stored `/1` catalog stays valid with the same meaning. A 0.5.0 validator refuses a catalog that has the table (F2). |
| 3. The four laws | See below. |
| 4. Validation | The table is closed, and every refusal has a pointer; eleven corpus cases cover the kinds of refusal. The review found that a hostile catalog within every bound took 13.9 s of CPU to check. It now takes 0.13 s (`a_check_costs_what_the_table_says`). Tree validation never reads the table. |
| 5. Styling | One more sheet, empty for a catalog without a table. The base, theme and design-system sheets keep their bytes. No box moved in the proof, the starter or the demo host ([comparison](058-structure-comparison.md)). |
| 6. Interaction tiers | None. |
| 7. Performance | See "Budgets". The starter's sheet is above its line (F1). |
| 8. Portability | `src/formats/structure.ts` and `src/css/structure.ts` import no host API (`portability.test.ts`). The sheet and the conformance case pass in Chromium, Firefox and WebKit. |
| 9. Agent authoring | None: digests, schemas and generated types ignore the table (`generated_output_ignores_structure`). A widget cannot write it. |
| 10. Docs and examples | `docs/formats.md`, `styling.md`, `renderer.md`, `model.md`, `conformance.md`, the root, starter and demo READMEs, the changelog and the skill references. `docs/adopters-0.5.md` waits for the release choice. |
| 11. Conformance | Both page helpers load the sheet. `parts_are_built_as_the_catalog_says` runs only for a catalog with a table, so every other app gets the same case list. The corpus gained twelve cases and changed none. |
| 12. Reference hosts | Synapta: nothing to do unless it adds a table, takes parts out of the starter's catalog, or runs the browser suites on it (F2). Clay: question 2. |

## The laws

| Law | What could go wrong | Test that holds it |
|---|---|---|
| 1. Widget code never runs in the browser | The table is data and the projection is pure | `portability.test.ts` |
| 2. The tree is validated data | A tree is judged by the table, or skips a check | `generated_output_ignores_structure`; no file of `src/validate/` changed |
| 3. No colours or raw CSS from a widget | A value carries CSS text into a sheet | `structure_refuses_each_malformed_entry_at_its_pointer` (with injection attempts), `css-csp-browser.test.ts` |
| 4. A widget holds no authority | Nothing here names an action or capability | unchanged |

No existing check was weakened. Recipe keys and the table share one key check, and recipe messages are unchanged. These existing tests changed: those that swap a catalog's `definitions` drop its `structure`; `mcp-capture` imports this checkout and not the published package; the demo's shadow-sheet count is 6, was 5; and one starter fixture gained a heading.

## Budgets

| Budget | Limit | Result | Load (16 CPUs) |
|---|---|---|---|
| Install without the table, against 232aef3 | 1.02× | 1.00× (identical code: 0.95×) | about 30 |
| `validateCatalog`, proof catalog with the table | 1.5 ms CPU | 0.84 ms | about 30 |
| `structureCss`, proof, plain and nested | 3 ms CPU | 2.2 ms | 31 |
| Proof structure sheet | 16 KB | 3,382 B, 695 B gzip | – |
| Certified parity | as recorded | 10,545 / 7,921 / 5,802 px, equal to `proof/PARITY.md` | – |
| Starter `primitiveCss`, gzip | +10% | **+18.4%** (1,818 to 2,153 B): F1 | – |
| New conformance case, proof | 10% of the suite | 4.7% (6.6 of 141 s) | 40 |

`bun run bench --only css,format-install,validator` at load 31 to 34: every stage exited 0. `structureCss` took 1.25 ms a sheet and 0.89 ms nested; `validateCatalog` on the proof catalog 0.84 ms. Seven wall-clock rows missed their limit under this load (six validator rows and the starter's density switch, 24.7 ms against 16.67), as seven did in the baseline before any change. They say nothing either way; the quiet-host run belongs to the release plan.

## Verification

All on 2026-12-26, at load 20 to 55 on 16 CPUs, from other work.

| Check | Result |
|---|---|
| `check:static` | passes |
| Every test in `src`, `proof` and `packages`, in four parallel runs | 3,500 pass, 6 skipped, 33 failed. 27 were one real miss: `css-browser.test.ts` narrows the proof catalog and kept its table (F2 again); fixed, and it passes in three engines. The other 6 were time limits; 5 pass when rerun. |
| `stream_patch_matches_diff_trees_in_effect` | Misses bun's 5 s limit on this host, on 232aef3 too; passes with 40 s |
| `compare-structure.ts` | 0 boxes moved in 49,764 elements |
| `parity.ts` | equal to the recorded counts |
| `demo:test` | 161 pass |
| `guide:test`, `release:gate` | Each failed first on 100 ms render limits, and passed on a later run. The base commit's gate failed 1 of 2 at the same load. The runner bundle grew 2.1% (224,524 to 229,337 B), and its evaluation costs the same CPU (minimum 22.3 ms, base 23.5). |


## Findings

| # | Finding | Recommendation |
|---|---|---|
| F1 | The starter's `primitiveCss` grew by 335 bytes gzipped, 18% against a line of 10%. Each class carries its own scope, where the hand-written sheet joined classes. | **Accept.** It is a third of a kilobyte once per page. Shorter selectors would change specificity or the projection's one form. |
| F2 | The starter's new table can stop a host on upgrade. A host that takes a kind, variant or slot out of the starter's catalog gets `unknown-name`; one that runs the browser suites on it gets a new case; and a 0.5.0 package refuses the catalog. All three are documented. | **Accept, and let it decide the release:** a minor (0.6.0) says this more honestly than a patch. |
| F3 | The starter peers on `@arnilo/liveframe ~0.5.0`, which includes 0.5.0, and that version has no `structureCss`. | **The release plan raises the peer range** to the version that carries this work. Nothing to do before. |
| F4 | `1fr` keeps the longest word in the table and may go below it in the `columns` style prop, so the callout's tracks stay in app CSS. The switch's thumb stays there too. | **Accept as is.** Both are documented, and changing the meaning would amend the decision. |
| F5 | Two states that name different words of one group (`arrange` and `hug`; `cover`, `place` and `holds`; `lines` and `overflow`) do not combine; the later starts from `rest`. | **Accept.** The alternative is a rule per combination of states. Plan 059 should export `combineStates` with the resolver. |
| F6 | `value` is in the format, and no catalog here uses it. | **Keep.** The decision names it, a browser test holds it, and the proof of use is a meter's fill. |
| F7 | `export-formats.ts` would drop `locale` from the committed `agent-home.manifest.json`. This is older than the plan. | **Backlog, P3.** |
| F8 | Tests that write a config to the temp folder can load the last published package from Bun's cache. The four in `mcp-capture` did, and are fixed. No check prevents another. | **Backlog, P3.** |

## Disposition

The owner accepted every recommendation on 2026-12-26 ([decision](../../decision-logs/2026-12-26-1739-release-the-structure-table-as-0-6-0.md)). F1 to F6 are accepted; F3 goes to the release plan. F7 and F8 are P3 in the [backlog](../backlog.md). **0.6.0 carries this work.**
