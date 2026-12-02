# Plan 048 impact analysis: layout vocabulary, recipes, icons and overlays

Swept on 2026-12-03 after Tasks 1 to 12. The sweep covers the root export (`styleProps`, `states`, `recipeProperties`, `Vocabulary`, `str`, `ContrastFinding`), the formats (catalog `vocabulary.layers`, `densities` and `icons`, the `icon` string form; design-system `densities`, `motions`, `backgroundGradient`, `animation`, the `alternate` state and compound overlay keys; eight new or widened style props), `/css`, `/surface` (`announce`, `speak`), `/dom` (`openOverlay`, `disposeOverlays`, the live regions and the breakpoint observer that `/react` also imports), `/react`, `/preview/react`, the conformance suites, `liveframe gen` and the authoring MCP server, the starter, the A2UI converter, the demo host, the `liveframe-execution` skill references, and plans 049 to 056 as readers of what this plan delivered. "Before" is `f8226cc` (plan 047's end; Task 1 changed no code). "After" is `970c1c9` (Task 12). Nothing is released: plan 049 publishes 0.5.0.

## Twelve impact areas

| Area | Impact and evidence |
|---|---|
| 1. Spec | Each task edited the sections it changed: §5 (icon strings), §6.2 (densities, gradients, motions, `alternate`, compound overlays), §6.3 (the eight props), §6.4 (portal breakpoints, CSS nesting in the Baseline 2024 floor, the "Outside this projection" list), §6.5 (`layers`, `densities`, `icons`), §10 (the icon bullet), §11 (`density`, `openOverlay`, `announce`, live regions, portal text) and §13 (the `/dom` row and the four new cases). The exclusion list now reads "shadow-DOM isolation, print styles, `::before`/`::after` decoration, background images (other than typed `backgroundGradient`), scrollbar thumb states and geometry, `prefers-contrast` selection and an atomic-class CSP route": compound variants, keyframes and `:nth-child` left it with Tasks 6–8, and the atomic route stays outside because Task 12 built nothing. The state list in §6.2 matches `states` in `src/formats/fixed.ts` (13, `alternate` second). One inaccuracy: §13's starter bullet says `starter.ui@1` "stays unchanged", but Task 5 added `vocabulary.layers` and four `tableCell` style props to it, an additive minor change (F6). |
| 2. Public API and formats | `register-0.5.0.json` gained or extended 27 entries, `register-0.5.0-starter.json` 45. The new names are all `added` (`openOverlay`, `disposeOverlays`, `OverlayOptions`, `OverlayHandle`, `AnnouncePriority`, `Speaker`). Formats, schemas and types are `widened` (`styleProps`, `states`, `recipeProperties`, `Vocabulary`, `Recipe`, `ResolvedRecipe`, `DesignSystem`, `str`, `ContrastFinding`, `surfaceAttributes`, `NodeContext`, `DomNode`, `catalog.json`, `design-system.json`, and the starter's components through `position`, `basis` and `TableCell`). Four `changed` entries name existing headings: `SurfaceCoreOptions`, `createRenderer`, `ImplementationProps`, and `designSystemCss`, whose behaviour-only break has the heading "Overlay responsive values follow the surface", a CHANGELOG "Changed" line, an adopter checklist and the regression test `overlay_responsive_values_follow_the_surface`. Nothing is `removed`. Every format addition is optional on a `/1` format, so a 0.4.x validator refuses a document that uses one, fail-closed. `git diff --diff-filter=MDR f8226cc HEAD -- conformance/` is empty: 99 corpus files were added and none changed. Gaps: the CHANGELOG has no line for Tasks 2–8 and does not name six registered symbols (F1). |
| 3. Four laws | See "Laws per addition" below. Law 1: the new code that runs in the browser is library code (`openOverlay`, the live regions, the breakpoint observer), and no widget code runs there. Law 2: every new form has a bound the validator or install check enforces before a renderer reads it. Law 3: every value that reaches CSS is an enum, a declared name, a bounded number or an identifier matched by an anchored pattern. Colours stay theme roles (gradient stops go through `checkColour`), and motion names are generated (`lf_k_<digest>_<i>`), never author text. Law 4: an announcement is not an intent and reaches no host, and overlay dismissal calls the implementation's `onDismiss` and never emits. |
| 4. Validation | Every new input fails closed with a typed error at its own pointer. Style props give `invalid-prop` at `/props/<prop>`: `layer` is undeclared without `layers`, `overflow` and `container` are outside their enums, `placeArea` is outside its pattern or a CSS-wide keyword, spans are not integers in 1–12, and `basis` is `fit`/`fr`. Catalog errors: `layers` 1–8 unique, `densities` 2–4 unique, `icons` 1–1,024 unique and well-formed, all `invalid-document` at `/vocabulary/<field>`; an `icon` form without `icons`, beside `enum`/`pattern`/`url` or in an event's carries is `invalid-document` at the form's `icon`. Design-system errors: densities are `unknown-name` or `invalid-document` at `/densities/<name>`; gradients are `colour-outside-theme` at the stop, or `invalid-document` for order, range or form; motions are `invalid-document` for keyframe order and closed fields, `unknown-name` for an undeclared `animation`, and `invalid-document` for `animation` with a preset `motion` on root rest; compound keys are `unknown-name` or `invalid-document` at `/recipes/<key>`. In a tree, an icon name outside the set is `invalid-prop`, and its `expected` lists up to three nearest names. At runtime, an undeclared `density` throws `RendererError`, and a malformed announcement throws `RendererError`. `classifyCatalogChange` grades `layers`, `densities`, `icons` and the `icon` keyword (Tasks 2, 4, 9). |
| 5. Styling | Theme authority holds: gradients and density overlays take only roles, and `alternate`, motions and compound overlays add no colour path. Completeness is unchanged: overlays, densities, `alternate` and motions are optional, so a new axis value, density or state never makes a system incomplete (§6.2). Projection: an unused addition projects the same bytes. Each sheet grew only by the eight props' responsive rules (L.5, G.*, Q.*) and Task 11's portal copy (P.1–P.3), within the design's §14 budgets ("Sheet bytes" below). Forced colours drop gradients (`background-image:none`) and keep the edge; reduced motion disables named animations; `alternate` has no forced-colours cue (Z.2). The contrast audit checks text against every gradient stop (`contrast_audit_checks_every_gradient_stop`). |
| 6. Interaction tiers | None of the three tiers changed: no task added an intent, a carry or a write. Two browser-only paths sit beside them and are not tiers: `announce` (queued in the core, spoken through the live regions, never sent) and overlay dismissal (the helper calls `onDismiss`; the implementation decides whether to emit). A density switch is a surface attribute, like a theme or design-system switch, and re-renders no widget (`density_overlay_swaps_tokens_without_a_widget_render`). |
| 7. Performance | See "Before and after" below. A tree with none of the additions pays nothing new per node. The style table gained entries and has no per-prop branch, an icon form compiles to a separate `iconCheck`, and density and motion are sheet-time costs. The quiet-host re-run that Tasks 2–4 and 9 deferred to this task could not be had: the host sat at load 7–15 from other work (F8). |
| 8. Portability | `src/surface/announce.ts` uses no timer global: timers come through `SurfaceCoreOptions.timers`. `portability.test.ts` scans every file under `src/surface/` (host `none`) and `src/dom/` (DOM only), so it covers the new files. The keyframe digest is pure-JS SHA-256, with no `crypto` global, so `/css` stays host-API-free. The new DOM helpers take the root from the node: `openOverlay` uses `getRootNode()` for listeners, `activeElement` and the overlay stack, and `ownerDocument` only for the scroll lock and `defaultView`, as plan 052's shadow-root handoff asked. Browser tests ran in Chromium, Firefox and WebKit in each task (Tasks 5–7, 10–12). |
| 9. Agent authoring | `liveframe gen` emits `_Layer` (only when the catalog declares `layers`), `_Basis`, `_Icon` and the icon props typed as `_Icon`. The elements and template schemas spell icon forms as `enum`. The digest lists `layer` values and the "Icons" section, which shrinks to the count and the first sixteen names when the budget is tight. An unknown icon name's error lists the nearest declared names. The elements and template schemas give style props no value schema, as before, so `layer` gets no `enum` there (departure from L.6; F2). Densities, motions, gradients and compound overlays are design-system data that the app writes, not the agent. Gap: `<Preview>` and `createPreview` switch scenario, width, theme and design system but not density, so an author cannot preview or capture a compact density (F7). |
| 10. Docs and examples | Changed with their tasks: `docs/styling.md`, `docs/formats.md`, `docs/renderer.md` ("Keep overlays scoped and accessible", "Overlay responsive values follow the surface", "Announcements", the CSP split), `docs/migration-0.5.md`, `docs/adopters-0.5.md` (LF-45, LF-50, LF-51), `CHANGELOG.md` (Tasks 9–11 only), and `packages/starter/README.md` (the pinned column). The demo host uses none of the additions, but its generated widget types went stale with Task 3's `_Basis` (F10). Gaps: see F1 (CHANGELOG); F2 (the design note has no record of what shipped differently); F3 (the skill references still list eight states and no gradient, motion, density, layer, icon or overlay helper); F4 (`docs/conformance.md` does not say what the new cases require of an app's fixtures); F5 (`disposeOverlays` is undocumented in the guide, and the A2UI README says the starter has no icon primitive); F6 (`starter.ui@1` is called unchanged). |
| 11. Conformance | `catalogSuite` gains `icon_props_refuse_an_undeclared_name`. `designSystemSuite` covers densities, gradients with `alternate`, and named motions, including the keyframe rule and the reduced-motion guard. `rendererBrowserSuite()` and `domRendererBrowserSuite()` gain `announcement_is_spoken_once_in_order` and `overlay_responsive_values_follow_the_surface`. The overlay cases (`overlay_keeps_surface_scope`, `overlay_exit_finishes_before_unmount`, `open_overlay_locks_scroll_and_makes_background_inert`) pass on a dialog built on `openOverlay` alone, in both adapters (`helper_dialog_passes_the_overlay_conformance_cases_in_react` / `_in_dom`). The mutant subjects `scope`, `no-lock` and `instant-exit` still fail. `every_styled_state_is_reachable` exempts `alternate`. The corpus gains 99 files. The starter, the proof host and the demo host pass every suite. |
| 12. Reference hosts | Synapta: the LF-45, LF-50 and LF-51 rows of `docs/adopters-0.5.md` are filled, and the overlay responsive-values break has a checklist. The handle-backed `dataTable` (plan 051) pins its column with the same props, and starts a windowed row range at an even index (design Z.3). Clay: unaffected. Every addition is opt-in per catalog or design system; `starter.ui@1` keeps every prop type; the overlay change affects only responsive values inside a portal. |

## LF-45, LF-50 and LF-51 acceptance

| Expected outcome | Test | Status |
|---|---|---|
| Relative or inline-sticky position, `layer`, `overflow`, grid spans, `basis` tokens, each rejected when malformed with a projection and a browser test | `css-style-props.test.ts` (`layer_rejects_an_undeclared_name`, `overflow_rejects_values_outside_the_enum`, `place_area_rejects_a_name_outside_the_pattern`, `column_span_rejects_zero_fractions_and_thirteen`, `basis_number_keeps_px_and_basis_token_projects_a_variable`); `css-browser.test.ts` (`grid_child_spans_two_tracks` and Task 2's two) | met |
| Query containers below the surface and a density axis | `responsive_value_follows_the_nearest_container`, `density_overlay_swaps_tokens_without_a_widget_render` (both adapters), `uncovered_density_falls_back_to_the_default`, `density_recipe_overlay_survives_a_state_rule` | met |
| The starter's table keeps its first column in view | `starter_table_pins_a_column`, `pinned_cell_is_opaque` (three engines, `ltr` and `rtl`) | met |
| Gradient, named motion, compound overlay, zebra rule, each with injection tests | `gradient_stop_rejects_a_literal_colour_and_css_text`, `gradient_follows_a_theme_switch`, `motion_name_and_values_never_reach_css_as_text`, `animation_runs_only_in_the_state_that_names_it`, `compound_overlay_applies_after_single_axis_overlays`, `compound_overlay_with_an_undeclared_value_or_misordered_axes_is_rejected`, `alternate_recipe_styles_even_children_and_yields_to_hover`; corpus `gradient-css-string`, `compound-axis-injection`, `overflow-injection`, `place-area-injection`, `container-injection` | met |
| `vocabulary.icons` rejects an undeclared icon name | `unknown_icon_name_fails_validation`, `starter_rejects_an_unknown_icon_name`, `generated_types_reject_an_undeclared_icon_name` | met |
| A helper-only dialog passes the three overlay cases in both adapters | `helper_dialog_passes_the_overlay_conformance_cases_in_react` / `_in_dom` | met |
| Announcements, and overlay responsive values follow the surface | `announcement_reaches_the_live_region_in_order_and_repeats_speak_again`, `announcement_is_spoken_while_a_modal_is_open`, `overlay_responsive_values_follow_the_surface` (unit, browser and both conformance suites) | met |
| Strict-CSP evaluation answered by the owner | `plans/evidence/048-strict-csp-evaluation.md`; owner chose "build" on 2026-12-03 | met; the build is backlogged ("Build the atomic-class route for strict style CSP") |

## Laws per addition

| Addition (task) | Laws | What a forged or wrong input can do | Rejection or injection test that holds it |
|---|---|---|---|
| `relative`, inline insets, `layer`, `overflow` (T2) | 2, 3 | Nothing outside an enum, a declared layer name or a `space.*` token reaches CSS; `layer` projects only its index. | `layer_rejects_an_undeclared_name`, `overflow_rejects_values_outside_the_enum` (`css-style-props.test.ts`); corpus `ui-tree/overflow-injection`, `ui-tree/layer-undeclared` |
| `placeArea`, spans, `basis` (T3) | 2, 3 | An area name is an anchored identifier, never a CSS-wide keyword; spans are integers 1–12. | `place_area_rejects_a_name_outside_the_pattern`, `column_span_rejects_zero_fractions_and_thirteen`; corpus `ui-tree/place-area-injection`, `-keyword`, `basis-fit-rejected` |
| `container`, densities (T4) | 2, 3 | `container` is a two-value enum. A density overlay takes only `values` literals and recipes under `checkRecipe`, with colours from roles; a density name on a surface is checked against the catalog. | `container_style_prop_projects_and_rejects_invalid_values`, `density_overlay_rejects_a_value_of_the_wrong_kind`, `design_system_naming_an_undeclared_density_is_unknown_name`, `surface_attributes_checks_density_name_grammar`; corpus `ui-tree/container-injection`, `design-system/density-colour-outside-theme` |
| Starter pinned column (T5) | 3 | Style props only; no new kind, prop or CSS. | `pinning_a_table_column_uses_style_props_and_is_a_minor_catalog_change` |
| `backgroundGradient`, `alternate` (T6) | 3 | Stops are roles or `none`; raw strings, literals and unordered stops are refused; `alternate` is a fixed selector. | `gradient_stop_rejects_a_literal_colour_and_css_text`; corpus `gradient-literal-colour`, `gradient-css-string`, `gradient-stops-unordered`, `gradient-angle-out-of-range` |
| Named motions (T7) | 1, 3 | Closed keyframe fields with bounded numbers; the emitted name is a digest, so no author text reaches the sheet. | `motion_rejects_a_property_outside_the_closed_list`, `motion_name_and_values_never_reach_css_as_text`, `recipe_naming_an_undeclared_motion_is_unknown_name`, `reduced_motion_disables_named_animations` |
| Compound overlays (T8) | 3 | Keys follow an anchored grammar; bodies are ordinary recipes; no class or combination is added. | `compound_overlay_with_an_undeclared_value_or_misordered_axes_is_rejected`, `compound_overlay_adds_no_class`; corpus `compound-axis-injection` |
| Icon sets (T9) | 2 | A name outside the declared set is `invalid-prop` before a renderer draws it; without a set the form accepts nothing. | `unknown_icon_name_fails_validation`, `icon_form_without_declared_icons_is_invalid_document`, `icon_form_is_refused_outside_definition_props`; corpus `catalog/icons-malformed-name`, `ui-tree/icon-undeclared` |
| `openOverlay` (T10) | 1, 4 | Library code an app primitive calls; dismissal calls `onDismiss` and never emits; unmounting releases everything. | `escape_dismisses_only_the_top_overlay`, `scroll_lock_and_inertness_are_removed_when_the_surface_unmounts_with_an_open_overlay` |
| Announcements, portal breakpoints (T11) | 2, 4 | Text is bounded (≤ 256 code points, ≤ 8 queued) and written as `textContent`; not an intent. `data-lf-bp` holds only design-system breakpoint names. | `announcement_text_is_never_parsed_as_markup`, `announcement_queue_drops_the_oldest_with_an_event_when_full`, `overlay_responsive_values_follow_the_surface` |
| Strict-CSP evaluation (T12) | 3 | Nothing shipped; the measured atomic route keeps every law (evidence §4). | `css-csp-browser.test.ts` records the policy behaviour |

`portability.test.ts` still covers `/surface` (path `surface`, host `none`), now including `announce.ts`.

## Code-quality sweep

- **Register and CHANGELOG.** Every plan 048 entry is `added` or `widened`, or extends a `changed` entry whose heading exists. The API and migration gates pass inside `bun run check`. A script over both registers found seven entries whose symbol the CHANGELOG never names: `styleProps`, `Vocabulary`, `surfaceAttributes`, `OverlayOptions`, `OverlayHandle`, `AnnouncePriority` and `Speaker`. The CHANGELOG has no line at all for Tasks 2–8 (F1).
- **Breaks.** One: `designSystemCss` (overlay responsive values). It has a migration heading, before/after, a parsed sample, an adopter checklist and a CHANGELOG "Changed" line. The icon set narrows only the new `starter.ui@2`, so it is not a registered break (Task 9's finding).
- **§6.4 exclusion list.** Matches what shipped (area 1).
- **Corpus.** Additions only: 99 files, none modified, deleted or renamed against `f8226cc`.
- **Departures from the design.** These are recorded in task notes and not in the design note: L.6 (no `layer` enum in the element and template schemas), P.2 (breakpoint widths declared as `--lf-v-<name>` and read from computed style), P.3 (one nested block per breakpoint, with CSS nesting named in the floor), O (no `portal` option; `content` is the whole layer, backdrop included; focus is restored in a microtask) and A (the regions carry `data-live-announcer` for React Aria) (F2).

## Sheet bytes

`bun --conditions liveframe:source <scratch>/sheets.ts <root>` at each commit. It runs the starter's `styles()` and `designSystemCss` over the proof catalog with each proof system, and reports `Bun.gzipSync` sizes.

| Sheet | Before (`f8226cc`) | After (`970c1c9`) | Change | Budget (design §14) |
|---|---|---|---|---|
| Starter design system (`styles().designSystem`) | 205,811 B / 10,163 B gzip | 226,013 B / 11,251 B gzip | +20,202 B / +1,088 B gzip | ≤ +24 KB / +2.5 KB gzip with Task 11 |
| Starter base (`styles().base`) | 1,287 B / 493 B | 1,457 B / 561 B | +170 B: `isolation` for `layers` (L.3) and the hidden live-region rule (A) | named in L.3 and A |
| Proof certified | 152,457 B / 8,068 B | 172,711 B / 9,126 B | +20,254 B / +1,058 B | same rules |
| Proof rack | 164,425 B / 8,268 B | 184,549 B / 9,301 B | +20,124 B / +1,033 B | same rules |
| Proof base | 1,287 B / 493 B | 1,406 B / 553 B | +119 B: the live-region rule | named in A |

## Before and after

Host: AMD Ryzen 9 PRO 7940HS, 16 logical CPUs, Bun 1.4.5, Linux 7.3.5-2-cachyos. Base was a `git worktree` at `f8226cc` running its own `bench/`, so new rows show only on the head. The runs went base/head, head/base, base/head, three rounds per bench, each with `--json`, at load 7 to 19 from unrelated work. The quiet host that Tasks 2–4 and 9 asked for was not available, and three samples give a median, not an interval, so these rows show direction only (F8). Medians of three:

### `bench/validator.bench.ts` (load 7–12)

| Row | Before | After | After/before |
|---|---|---|---|
| `agent-home.compiledCpuMs` | 1.150 | 1.203 | 1.046 |
| `agent-home.compiledUsPerNode` (gate 1.5) | 1.650 | 1.803 | 1.093 |
| `core-queue.full.compiledCpuMs` | 0.912 | 0.889 | 0.974 |
| `git-status.compiledCpuMs` | 0.171 | 0.172 | 1.005 |
| `synthetic-queue.compiledCpuMs` | 0.522 | 0.529 | 1.013 |
| `rack-module.compiledCpuMs` | 0.270 | 0.273 | 1.010 |
| `bindings.withUsPerNode` (gate 1.75) | 2.010 | 2.016 | 1.003 |
| `parents.withUsPerNode` | 1.129 | 1.149 | 1.018 |
| `compileValidator.reusedMedianMs` (gate 0.25) | 0.241 | 0.254 | 1.056 |
| `compileValidator.firstCompileCpuMs` (≤ 20) | 1.919 | 2.805 | 1.462 |
| `validateCatalog.cpuMs` (≤ 5) | 0.435 | 0.522 | 1.200 |
| `icons.patternUsPerNode` / `icons.setUsPerNode` (new; set ≤ 1.5) | — | 0.828 / 0.850 | — |

The per-node CPU rows sit within 5% (git-status, synthetic-queue, rack and core-queue within 1.5%), which is inside the noise three samples show at this load. `agent-home` and `bindings` miss their absolute gates on both sides. First compile and `validateCatalog` do more work per catalog (eight more style props, `layers`, `densities`, `icons`, icon forms), and both are install-time costs far inside their budgets.

### `bench/css.bench.ts` (load 10–19)

| Row | Before | After | After/before |
|---|---|---|---|
| `styleDeclarations.usPerNode` | 0.743 | 0.680 | 0.915 |
| `rackDesignSystemValidateResolve.cpuMs` (≤ 50) | 15.78 | 15.79 | 1.001 |
| `certifiedThemeValidate.cpuMs` (≤ 2) | 0.144 | 0.118 | 0.820 |
| `certified-design-system.msPerSheet` | 17.31 | 18.17 | 1.050 |
| `rack-design-system.msPerSheet` | 18.98 | 19.84 | 1.045 |
| `base.msPerSheet` | 0.423 | 0.417 | 0.986 |
| `browserSwitch.agent-home.maxMs` (≤ 16.67; per run) | 6.8 / 9.7 / 6.2 | 12.2 / 10.5 / 6.7 | — |
| `browserSwitch.git-status.maxMs` (per run) | 5.4 / 4.7 / 4.3 | 8.2 / 7.8 / 3.7 | — |
| `browserSwitch.starter.maxMs` (per run) | 9.0 / 9.1 / 8.8 | 24.2 / 10.9 / 7.1 | — |
| `browserSwitch.starterDensity.maxMs` (new, per run) | — | 17.4 / 10.3 / 10.0 | — |

Sheet generation grows about 5% with the sheets (about 13%). The switch maxima rose in the first two head runs (load 15–19) and match the base in the third (load 11); `starter` missed 16.67 ms once, at 24.2 ms. During `bun run check` the starter's switch test read a warm max of 6.5 ms and its density switch 5.0 ms. So the evidence leans to load, but it does not rule out a cost from the portal copy, which the switch's style recalculation must match (F8).

### `bench/motion.bench.ts` (development build, load 9–12)

| Row | Before | After |
|---|---|---|
| `motion.chromium.totalAddedMs` | 3.0 | 2.9 |
| `motion.webkit.totalAddedMs` / `motion.firefox.totalAddedMs` | 4.0 / 4.0 | 4.0 / 4.0 |
| `motion.chromium.plainCommitMs` | 2.4 | 2.6 |
| `motion.<engine>.keyframeTotalAddedMs` (new; ≤ 2 ms added commit) | — | Chromium 0.2, WebKit 2.0, Firefox 2.0 |

The preset motion rows are unchanged. An infinite named motion on 70 rows stays within the existing budget.

### `bench/dom.bench.ts` (development build, load 8–11)

| Row | Before | After | After/before |
|---|---|---|---|
| `dom.chromium.dom.mountMs` / `patchMs` | 10.70 / 0.561 | 10.55 / 0.553 | 0.986 / 0.986 |
| `dom.webkit.dom.mountMs` / `patchMs` | 26.0 / 0.58 | 27.5 / 0.57 | 1.058 / 0.983 |
| `dom.firefox.dom.mountMs` / `patchMs` | 21.0 / 0.89 | 23.0 / 0.86 | 1.095 / 0.966 |
| `dom.<engine>.ratio.mountMs` (`/dom` over `/react`) | 0.456 / 0.753 / 0.356 | 0.416 / 0.747 / 0.373 | — |
| `overlay.pad0` / `pad5000` `openMs` (new, Chromium / WebKit / Firefox) | — | 3.65 / 11 / 4 and 3.80 / 11 / 5 | — |
| `overlay.*.closeMs` (new) | — | 0.1 / 0 / 0 | — |

Mount and patch are unchanged within the engines' timer resolution (WebKit and Firefox report whole milliseconds). Opening an overlay costs the same with 5,000 extra page elements, as design O.6 requires.

## Findings and dispositions

| ID | Finding | Recommended | Disposition |
|---|---|---|---|
| F1 | The CHANGELOG had no line for Tasks 2–8 (the eight style props, `layers`, `densities` and surface density, gradients and `alternate`, named motions, compound overlays, the starter's pinned column), and named none of `styleProps`, `Vocabulary`, `surfaceAttributes`, `OverlayOptions`, `OverlayHandle`, `AnnouncePriority` and `Speaker`. | execute | Executed in Task 12a: six Added lines; the overlay and announcement lines name the types. The register script now finds every entry named. |
| F2 | The design note recorded none of the departures Tasks 2–12 made (L.6, R.1, the overlay API, O.4, A.3, P.2, P.3). | execute | Executed in Task 12a: design note §19 "As shipped". |
| F3 | The `liveframe-execution` references still listed eight states, and named no gradient, motion, density, compound overlay, layer, icon set, `openOverlay` or new `src/dom/` file. `styling.md` also missed `extensionVar`. | execute | Executed in Task 12a: `styling.md`, `formats.md`, `sdk.md`, `architecture.md`, `renderer.md`. |
| F4 | `docs/conformance.md` did not say what the new cases need from an app: live regions left audible under its overlays, a portal that is no query container, an example that sets each icon prop, and no state fixture for `alternate`. | execute | Executed in Task 12a. |
| F5 | `docs/renderer.md` never named `disposeOverlays`. The A2UI README said the starter has no `Icon` primitive. | execute | Executed in Task 12a. |
| F6 | Spec §13, the CHANGELOG, the starter README and three adopter rows called `starter.ui@1` "unchanged", though Task 5 added `layers` and four `tableCell` style props to it. | execute | Executed in Task 12a: "keeps every prop type" or, where the sentence is about a narrowing, what `@1` lacks. The register's historical reasons are left as written. |
| F7 | `<Preview>`, `createPreview` and capture have no density axis, so an author cannot preview a compact density. | backlog P3 | Backlog: [Let previews and captures switch density](../backlog.md#let-previews-and-captures-switch-density). |
| F8 | The quiet-host re-run that Tasks 2–4 and 9 deferred could not be had. At load 7–19 the validator's absolute gates miss on base and head alike, and the CSS bench's switch maxima rose in two of three loaded head runs (once past 16.67 ms) and matched the base in the quietest. | backlog (fold into "Re-run the full benchmark suite on a quiet host") | Backlog: an update on that entry, and plan 049's handoff list names the rows for its Task 10. |
| F9 | Sibling plans: plan 052's example called `surface.announce` (shipped as each node's `announce`) and did not have the delivered helper API. Plan 049's security review and Task 10 rows omitted plan 048's additions. | execute | Executed in Task 12a: a plan 049 handoff and its Task 8 security list; a plan 052 handoff and its example. |
| F10 | Found while verifying: Task 3's `_Basis` prelude was regenerated into the proof and starter files but not into the demo host's five `widgets/*/ui.gen.ts`, so `bun run demo:test` failed its `liveframe gen --check` step. | execute (a gate this plan broke) | Executed in Task 12a: regenerated; `demo:test` passes. The `sdk.md` reference now says `demo:test` checks those files (F3). |

The owner approved every recommended disposition for F1–F9 on 2026-12-03: "As recommended (Recommended)". F10 came up after that answer. It restores a release gate that this plan broke, so it was executed under the same `execute` rule and reported to the owner with the result.

## Verification

- **Benches.** The four named benches ran before and after (above). The chained `bun run bench` was not run: its validator stage exits on absolute gates that miss on base and head alike at this load, and `&&` stops every later stage (plan 046 F9).
- **`bun run check`** at `970c1c9` (load about 8) passed: build, `gen:check`, typecheck, lint, format, and 2,689 tests passed, 6 skipped, 0 failed. After Task 12a, at load 12–17, build through format passed again. The tests had 2,679 pass, 6 skip and 10 fail with 4 errors, all in `proof/tests/preview-capture.test.ts` (30–120 s page-open timeouts and one "browser has been closed") plus a knock-on error logged during `proof/tests/host.test.ts`. Task 12a changed no code that either file runs. Both files then passed on their own: 25 of 25.
- **Doc tests** after Task 12a: `api-stability`, `conformance-guide`, `docs-links`, `docs-spec-structure`, `docs-wording`, `migration-guide`, `readme-guide`, `renderer-guide` and `packages/a2ui`, 127 of 127.
- **`bun run demo:test`** failed at `970c1c9` (F10) and passed after Task 12a: 108 tests across 13 files. **`bun run guide:test`** passed.
- **`bun run release:gate`** failed at "liveframe mcp over stdio" (`SdkError: Connection closed`), the known plan 045 F11, which is backlogged P1 for plan 049. The core's earlier steps passed, and so did the starter's gate.
- **Not run here:** `LIVEFRAME_BROWSER=webkit|firefox bun run test`. Tasks 5–7 and 10–12 ran their browser tests in Chromium, Firefox and WebKit, and Task 12a changed no browser code. The engines run again as plan 049's release stages.
- **Sheet bytes:** measured with a scratch script, described above.
