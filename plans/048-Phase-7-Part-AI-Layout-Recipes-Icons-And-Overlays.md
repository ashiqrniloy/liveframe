# Phase 7 Part AI: Layout Vocabulary, Recipes, Icons and Overlays

Depends on: plan [041](041-Phase-7-Part-AB-Request-Scope-And-0-4-1-Security-Hardening.md) Task 1 (the scope decision places these items in 0.5.0) and plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md) Task 1 (the 0.5.0 register, `docs/migration-0.5.md` and `docs/adopters-0.5.md` exist). Runs after plan [047](047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md), which also edits the catalog format and the generators. Followed by plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md) (the 0.5.0 release). Source: [`requests/synapta-0.4.0-requests.md`](requests/synapta-0.4.0-requests.md) LF-45, LF-50 and LF-51, and the backlog items "Composition surface gaps from the parity re-proof", G26 (app-owned icon sets, in "Later-phase gaps from the Phase 0 reports") and "Evaluate an atomic-class route for strict style CSP".

## Objectives

- Approve one design for every addition to the closed style-prop and recipe lists before any of them is built.
- Give authors the layout tools dense product UI needs: pinned edges, stacking order, overflow control, grid child placement, flex bases in tokens, query containers below the surface and a density axis.
- Give design systems a typed gradient, named keyframe motions, compound variant overlays and a zebra rule, with colour authority still held by theme roles.
- Let an app declare its icon names, so an unknown name is a validation error and not a placeholder glyph.
- Give an app that writes its own primitives the overlay lifecycle (focus, scroll lock, inertness, dismissal, exit) and an announcement queue without a behaviour library.
- Measure whether layout can be drawn under a CSP that forbids inline style attributes, and recommend.

## Expected Outcome

- `plans/evidence/048-styling-and-overlay-design.md` and an approved decision log fix the names, value forms, limits, projection and spec text of every item below.
- A node can be `position: "relative"` or sticky to an inline edge, take a declared `layer`, clip its overflow, span grid tracks and set `basis` to a token. Each new prop is rejected by the validator when malformed and has a projection test and a browser test.
- The starter's table keeps its first column in view while the rest scrolls sideways.
- A design system declares a gradient from theme roles, a named motion that runs only in the states its recipes name, an overlay for one combination of two axis values, and an alternate-row look. Injection tests hold for each.
- A catalog that declares `vocabulary.icons` rejects a tree whose icon prop names an icon outside the list.
- A dialog built on the overlay helpers alone passes `overlay_keeps_surface_scope`, `overlay_exit_finishes_before_unmount` and `open_overlay_locks_scroll_and_makes_background_inert` in both adapters.
- An implementation can announce a message through the surface, and responsive values inside an overlay follow the surface's width.
- `plans/evidence/048-strict-csp-evaluation.md` holds the measured comparison and a recommendation the owner has answered.

This plan implements the styling and overlay part of the proposed 0.5.0 work in roadmap Phase 7. Spec sections touched: §5 (definitions), §6.2 (recipes), §6.3 (style props), §6.4 (projection, including its "Outside this projection" list), §6.5 (vocabulary), §10 (validation), §11 (renderer and overlays) and §13 (conformance). Tasks 2–9 add optional fields and values to the existing `/1` formats; an older validator rejects documents that use them. Two tasks change behaviour that exists today and are breaks: the icon-set contract in the starter (Task 9) and overlay responsive values (Task 11). The library still ships no primitives, no design system and no icon set. No version is bumped and nothing is published here. Shadow-DOM isolation (LF-40), print styles and `::before`/`::after` decoration stay outside the projection.

## Rules for every task

1. **Law 3 bounds every design.** No addition accepts a colour literal, a CSS string or a property name from a widget or a design system. Colours are theme roles, `none` or `{ role, alpha }`. Every new value form has an injection test: a value carrying `;`, `}`, `url(`, `var(`, a quote or a comment marker is `invalid-document` or `invalid-prop`, and the projected sheet contains no byte of it.
2. **Format chores.** Each addition changes its TS type and the published JSON Schema together (`schemas/catalog.json`, `schemas/design-system.json`, `schemas/ui-tree.json`), adds corpus cases under `conformance/corpus/` (valid and rejected), adds each rejection to the validator with a named test, and updates `generate`, `generateDefinitions`, `generateElementsSchema`, `generateTemplateSchema` and `generateDigest` in `src/sdk/gen.ts` where the form is authorable there. `bun run gen:check` passes in the same task.
3. **Three projections stay in step.** A style prop is checked in `src/validate/style.ts`, projected in `src/css/style-props.ts` and typed in the generators. A recipe property is typed in `src/formats/design-system.ts`, projected in `src/css/recipe.ts` and `src/css/design-system.ts`, and covered by `src/css/forced-colours.ts` and the contrast audit in `src/formats/audit.ts` where it paints.
4. **Register.** Each declaration or schema change has an entry in `scripts/release/api/register-0.5.0.json` (or `register-0.5.0-starter.json`). A break also gets its heading in `docs/migration-0.5.md`, a CHANGELOG line and an adopter checklist in the same task.
5. **Existing output is byte-identical.** A catalog, design system or tree that uses none of the additions projects the same CSS, classes and inline styles as on 0.4.0, proved by the existing snapshot tests, except where a task names the changed bytes.
6. **Shapes are proposals.** The shapes in Tasks 2–11 are what Task 1 puts to the owner. If the decision changes a shape, the affected task's criteria, files and tests are amended before it starts. A decline is a valid outcome: the decision log names who owns the problem and the task closes as declined.

## Handoffs from sibling plans

The sixteen plans of this family were drafted in parallel from one request document. These are the points the other plans' surveys raised that bear on this one. Settle each before the task it names starts. Where a sibling plan has changed since, its file wins and this list is amended.

- **One decision on the starter catalog**, made in plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md) Task 1: the declared icon set (Task 9) is one of three items that narrow `starter.ui@1`. Task 1 here takes that answer. **Decided 2026-11-24** ([decision](../decision-logs/2026-11-24-2209-release-0-5-0-scope.md)): the icon set goes on a new `starter.ui@2`; `starter.ui@1` stays exported and unchanged, so Task 1 question 6 is settled as the catalog major.
- **Write the overlay helpers to work under any root.** Plan [052](052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md) (LF-40) finds that `src/dom/focus.ts` and `src/dom/motion.ts` look up through `ownerDocument` and so fail inside a shadow root. New helpers in Tasks 10 and 11 take the root from the node (`getRootNode()`), so plan 052 does not rewrite them. The home Task 1 chooses for shared DOM helpers binds plan 052 and plan [055](055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md)'s overlay capture. **Decided 2026-12-01:** `src/dom/overlay.ts`, exported from `/dom`, with no new subpath.
- **Use plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md)'s `portal` declaration** (LF-39) in the primitive Task 10 builds on the helpers alone.
- **The pinned column and the zebra rule reach plan [051](051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md).** Its handle-backed `dataTable` pins a column with Task 5's props, and a windowed collection flips `:nth-child` parity when its first drawn row is odd. Task 6 says how a windowed collection keeps the pattern, or records the limit. **Decided 2026-12-01** (design Z.3): parity follows DOM position; a windowed collection starts its drawn window at an even index and draws no leading spacer as a sibling of the rows.
- **Close backlog bullets in the task that delivers them.** Tasks 2, 3 and 9 edit `plans/backlog.md` themselves (`position: relative`, `basis`, G26), and Task 12 records its result on the CSP entry.
- **Plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md) needs two headings from this plan**: the icon set, and overlay responsive values moving from the viewport to the surface. The second is a behaviour-only break the API register cannot see, so Task 11 leaves regression evidence. **Amended 2026-12-02 (Task 9):** the icon set narrows only `starter.ui@2`, which is new against the 0.4.1 baseline, so it is not a registered break; its guidance sits under "Other changes to check" and joins plan 049's one starter heading.
- **Stored documents** (plan 043, finding S2): new style props, recipe properties, motions and gradients are optional additions to trees and design systems. Only the icon set can invalidate a stored tree.

## Tasks

- [x] Task 1: Design the styling and overlay additions and record the decision (LF-45, LF-50, LF-51)
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/048-styling-and-overlay-design.md` states, for each item of Tasks 2–11: the name, the value form and its bounds, the validation rules and error kinds with pointers, the projected CSS, the forced-colours and reduced-motion behaviour, the spec text, and whether the change is `added`, `widened` or `changed`.
      - The note settles these open questions, each with the evidence it used:
        1. **Compound variants.** `decision-logs/2026-11-02-2208-multiple-variant-axes-for-0-3-0.md` says "Compound variants are not offered", and `2026-11-07-0108-catalog-wide-axis-combination-limit.md` caps a catalog at 512 combinations. The note says whether LF-51 reverses the first, and shows that a compound overlay adds no class and no combination, because every combination already has its own class (`lf_<kind>_<variant>__<v1>__<v2>_<slot>`).
        2. **Where overlay helpers live.** LF-50 asks for them "in `/surface`". `/surface` is host-API-free (`src/surface/index.ts:1`, roadmap §1, `src/__tests__/portability.test.ts`), and focus, inertness and scroll lock need the DOM. The shared DOM code of both adapters already lives in `src/dom/` (`src/react/renderer.tsx:26-28` imports `../dom/focus.ts`, `../dom/motion.ts`, `../dom/switching.ts`). The note picks the home; the proposal is `/dom` for the DOM helpers and `/surface` for the announcement queue's data.
        3. **Density.** A surface-level axis the app declares, resolved by design-system value overlays, by recipe overlays, or both; and whether it counts against the 512-combination limit.
        4. **The zebra rule under windowing.** `:nth-child` follows DOM position. A windowed collection whose first drawn row is odd flips the pattern. The note says whether parity comes from DOM position or from a row index.
        5. **Scrolling overflow.** Whether `overflow` may create a scroll container outside the `scroll` kind, which owns keyboard access and the range event.
        6. **The starter's icon names.** Narrowing `icon.name` from a pattern to a set changes a prop type, which `docs/compatibility.md` says needs a starter catalog major.
        7. **Overlay responsive values.** Which mechanism carries the surface's width to portal content, and its measured cost.
      - `decision-logs/<date>-styling-and-overlay-additions-for-0-5-0.md` is written with `create-decision-log` only after the owner approves the note. It lists each item as approved, changed or declined, and for a declined item who owns the problem.
      - `docs/spec.md` §6.4 "Outside this projection" is edited in the task that delivers each lifted exclusion, not here.
    - Performance: the note states a budget for each projection change: design-system sheet bytes before and after on the starter and proof systems, and `bench/css.bench.ts` and `bench/validator.bench.ts` rows that must not regress.
    - Code Quality: one design note and one decision log. No code. No shape is designed for one adopter's catalog.
    - Security: the note states, per item, how law 3 holds and which injection test proves it. It states that no helper in Task 10 gives a widget authority (law 4) or runs widget code in the browser (law 1).
  - Approach:
    - Skills to Use:
      - `create-decision-log` — the closed lists grow and one earlier decision is revisited.
      - `liveframe-execution` — routes to `references/styling.md` and `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - MDN (`/mdn/content`, checked 2026-11-22): container size queries accept range syntax, `@container (10em <= width <= 20em)`; `HTMLDialogElement.showModal()` puts a dialog in the top layer and makes the rest of the document inert. Confirm each CSS feature the note uses against the spec's Baseline 2024 floor (§6.4, `docs/spec.md:556`).
    - Documentation Reviewed:
      - `src/formats/fixed.ts:99-141` (41 style props), `:143-175` (31 recipe properties); `src/validate/style.ts:83-125`; `src/css/style-props.ts:42-96`, `:150-180` (the responsive chain, `@container lf (min-width: …)` at `:172`); `src/formats/design-system.ts:46-82`; `src/css/design-system.ts:261-285` (`motionRules`); `docs/spec.md:416-462` (§6.3), `:558` (exclusions); `docs/renderer.md:630-655` (portal, overlay lifecycle owed by the implementation).
      - `plans/backlog.md` "Composition surface gaps from the parity re-proof", "Later-phase gaps from the Phase 0 reports" (G26), "Evaluate an atomic-class route for strict style CSP".
    - Options Considered:
      - Build each item from the request's wording and decide as it comes up — rejected: Tasks 4, 8 and 10 each meet a recorded decision or a library rule, and a shape chosen in one task constrains the next.
      - One decision log per item — rejected: the items share one question (how far the closed lists grow) and one answer keeps them consistent.
    - Chosen Approach:
      - One design note, one decision, before any code, as plan 037 Task 1 did.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `plans/evidence/048-styling-and-overlay-design.md`: new.
      - `decision-logs/<date>-styling-and-overlay-additions-for-0-5-0.md`: new, after approval.
      - This plan: amended tasks where the decision changes a shape.
  - Test Cases to Write:
    - n/a — design task.
  - Notes (executed 2026-12-01):
    - `plans/evidence/048-styling-and-overlay-design.md` holds the design: rules `L.*`, `G.*`, `Q.*`, `D.*`, `T.*`, `R.*`, `Z.*`, `K.*`, `X.*`, `I.*`, `O.*`, `A.*` and `P.*`, with per-item spec text, classification, budgets (§14) and the law-and-test table (§15). `decision-logs/2026-12-01-1343-styling-and-overlay-additions-for-0-5-0.md` records the owner's approval. Every item is approved and none is declined. The owner chose:
      - compound overlays, reversing the 0.3.0 refusal for overlays only;
      - the attribute route for portal breakpoints at the measured cost;
      - density overlays of both values and recipes;
      - `overflow: visible | clip`.
    - Measured at `f8226cc`:
      - The starter sheet is 205,811 B (10,163 B gzip). Certified is 152,457 B and rack is 164,425 B.
      - The responsive layer is 26,871 B on a two-breakpoint system, about 655 B per style prop.
      - The portal copy of the `sm`/`md` blocks adds 18,463 B raw and 1,902 B gzip to the starter sheet.
    - Findings applied to the tasks below:
      - Recipes project resolved literal dimensions (`src/css/recipe.ts:43-45`), so density needs recipe overlays (Task 4).
      - `basis` numbers are bounded 0–100 today, so `basis: 240` is already invalid (Task 3).
      - The starter has one design system, and `tableCell`'s recipe has no background (Task 5).
      - A modal inerts the wrapper, so live regions go in the portal (Task 11).
      - A top-layer `<dialog>` keeps its DOM ancestry and scope. The reason not to rely on `showModal()` alone is what it lacks (Task 10).
      - Question 6 was already settled on 2026-11-24 (`starter.ui@2`).
    - No code changed. The measurement scripts were scratch files and are described in the design note §18.

- [x] Task 2: Add `relative` position, inline insets, a layer token and overflow control (LF-45; backlog "Composition surface gaps")
  - Acceptance Criteria:
    - Functional:
      - `position` accepts `relative`. `insetLeft` and `insetRight` take `space.*` and project to `inset-inline-start` and `inset-inline-end`, following the existing rule that `Left`/`Right` mean inline start and end (§6.3).
      - `vocabulary.layers` is an optional ordered list of app-declared names (proposal: at most 8). The `layer` style prop takes one name and projects to `z-index` by the name's position. An undeclared name is `invalid-prop` at `/style/layer`.
      - `overflow` takes `visible` or `clip` only (design L.4, decided: `hidden` creates a scroll container that captures sticky descendants; `auto` and `scroll` stay with the `scroll` kind).
      - `layer` projects `z-index` as the name's 1-based position. A catalog that declares `layers` gets `:where([data-lf-ds]).lf_surface{isolation:isolate}` in its base sheet; a catalog without `layers` keeps base-sheet bytes (design L.2–L.3).
      - Each prop accepts a responsive map. A definition lists the props it allows, as today; a prop a definition does not list stays `invalid-prop`.
      - Spec §6.3's table gains the rows. The backlog entry's `position: relative` bullet is closed.
    - Performance: `bench/validator.bench.ts` stays within 1.5 µs per node. The design-system sheet grows by one responsive rule set per new prop; the task records the byte delta on the starter system and `bench/css.bench.ts` holds its budget.
    - Code Quality: four entries in `styleProps`, the `scalar` map and `mappings`; `layer` reuses `choices(...)`. No per-prop special case in `styleDeclarations`.
    - Security: law 3. Values are enums and declared names; no number or string reaches CSS unchecked. The validator re-checks them on the output tree (law 2).
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/styling.md`, `references/formats.md`.
      - `typescript-advanced-types` — the generated style-prop types narrow `layer` to the declared names.
    - Library Documentation to Check Before Implementation:
      - none; read `src/validate/style.ts:83-125` and `src/css/style-props.ts:42-96`.
    - Documentation Reviewed:
      - `src/validate/style.ts:107` (`position: choices(["static", "sticky"])`), `:99-100` (`insetTop`, `insetBottom`); `src/css/style-props.ts:82-84`; `src/formats/vocabulary.ts:73-81` (`Vocabulary`); the backlog entry (`position` has no `relative`, "no visual effect today": it gains one with `layer` and insets).
    - Options Considered:
      - A numeric `zIndex` prop — rejected: an unbounded number lets one widget paint over the host's own chrome; a short declared ladder keeps stacking an app decision.
      - `insetStart`/`insetEnd` names — rejected: every other inline prop uses `Left`/`Right` with logical projection, and two conventions in one list is worse than one imperfect one.
    - Chosen Approach:
      - Extend the three tables in step; the vocabulary owns the layer ladder.
    - API Notes and Examples:
      ```tsx
      <Box style={{ position: "sticky", insetLeft: "space.0", layer: "layer.pinned", overflow: "clip" }} />  // design L.*
      ```
    - Files to Create/Edit:
      - `src/formats/fixed.ts`, `src/formats/vocabulary.ts`, `src/validate/style.ts`, `src/css/style-props.ts`, `src/sdk/gen.ts`: the props and `layers`.
      - `schemas/catalog.json`, `schemas/ui-tree.json` (tentative — only if style values are enumerated there); `conformance/corpus/catalog/`, `conformance/corpus/ui-tree/`: cases.
      - `docs/spec.md` §6.3, §6.5; `docs/styling.md`; `docs/formats.md`; `scripts/release/api/register-0.5.0.json`; `plans/backlog.md`: close the `position: relative` bullet of "Composition surface gaps from the parity re-proof".
      - `src/__tests__/css-style-props.test.ts`, `src/__tests__/css-browser.test.ts`, `src/__tests__/vocabulary.test.ts`.
  - Test Cases to Write:
    - `position_relative_and_inline_insets_validate_and_project`: fails if `relative` is rejected or `insetLeft` projects to a physical `left`.
    - `layer_rejects_an_undeclared_name`: fails if any string reaches `z-index`.
    - `overflow_rejects_values_outside_the_enum`: fails on `overflow: "scroll; color:red"`.
    - `sticky_inline_inset_holds_under_rtl` (browser): fails if the pinned edge is the wrong side under `dir="rtl"`.
    - `layer_orders_two_positioned_siblings` (browser): fails if paint order ignores the ladder.
    - `a_catalog_without_layers_projects_the_same_bytes`: rule 5.
    - `isolation_applies_only_when_layers_are_declared`.
  - Notes (executed 2026-12-01):
    - What changed:
      - `styleProps` gains `insetLeft`, `insetRight`, `layer` and `overflow`, and `position` takes `relative`. Each prop has one entry in `scalar` (`src/validate/style.ts`), `mappings` (`src/css/style-props.ts`) and `styleTypes` (`src/sdk/gen.ts`), with no per-prop branch in `styleDeclarations`.
      - `vocabulary.layers` is optional: 1–8 unique names in the vocabulary name grammar. `layer` uses `choices(vocabulary.layers ?? [])`, so a catalog without `layers` accepts no `layer` value. It projects `zIndex` as `indexOf + 1`.
      - `baseCss` adds `:where([data-lf-ds]).lf_surface{isolation:isolate}` only when `layers` is declared.
      - `classifyCatalogChange` calls removing a layer major, and adding or reordering one minor (`compareLayers` in `src/formats/catalog.ts`).
      - Generators: `_Layer` is emitted only when the catalog declares `layers` or a definition lists `layer`, so existing generated files change only by `position`'s widened union. The digest lists `layer` values when declared.
    - Design L.6 says the element and template schemas emit an `enum` for `layer`. They emit no value schema for any style prop today (`{}` and `expr`), so nothing was added there. The narrowing lives in the TS types and the digest. `schemas/ui-tree.json` is unchanged for the same reason. Only `schemas/catalog.json` changed.
    - Corpus:
      - `catalog/layers{,-duplicate,-too-many}`.
      - `ui-tree/layer-insets-valid`, `ui-tree/layer-undeclared` and `ui-tree/overflow-injection`, over the new `common/layers-proof-catalog.json`.
    - Tests:
      - All seven named tests: the first five and the last two in `css-style-props.test.ts`, and the two browser tests in `css-browser.test.ts`.
      - `layers_are_one_to_eight_unique_names` and `layer_ladder_changes_are_classified` (`vocabulary.test.ts`).
      - `style_table_covers_every_fixed_prop_and_bounds` now covers the new props and their rejections.
    - Rule 5: tree style output and the base sheet of a catalog without `layers` are byte-identical. Every design-system sheet grows by the four props' responsive rules (design L.5):
      - starter 205,811 → 208,102 B (+2,291 raw, +241 gzip);
      - certified 152,457 → 154,772 B;
      - rack 164,425 → 166,680 B.

      That is within §14's ≤ +6 KB for Tasks 2–4, leaving about 3.7 KB for Tasks 3–4. The `css-design-system.test.ts` baseline hashes were updated with that reason.
    - Performance, measured under a host load average of about 22–27 from other workloads, A/B against `HEAD` in a scratch worktree:
      - Validator agent-home: 1.645/1.718 µs/node on `HEAD` against 1.650/1.704 with the change. That is unchanged, but both fail the absolute 1.5 µs gate at this load.
      - `styleDeclarations`: 0.560 vs 0.563 µs/node. Sheet times are within noise.
      - The browser switch gate in `bench/css.bench.ts`, outside `bun run check`: it passed once on `HEAD`. With the change it failed in 3 of 3 runs, at 18.6–19.4 ms against 16.67 ms. It is load-sensitive (G33), and these runs do not show whether the change caused it.
      - **Re-run `bench/validator.bench.ts` and `bench/css.bench.ts` on an idle machine before Task 13 closes.**
    - Starter: `./ui` components widen through `position`. Their entries are in `register-0.5.0-starter.json` (34 symbols). `docs/adopters-0.5.md`'s LF-45 row now has Task 2's part; Tasks 3–5 extend it.
    - Spec: §6.3 table rows and the logical-sides sentence, and §6.5 `layers` with its paragraph. Also `docs/styling.md`, `docs/formats.md`, and the backlog `position: relative` bullet (closed).
    - No finding changes a later task.

- [x] Task 3: Place and span grid children, and let `basis` take a dimension (LF-45; backlog "Composition surface gaps")
  - Acceptance Criteria:
    - Functional:
      - `placeArea` takes one area name with the pattern of `area` rows (`src/validate/style.ts:73`) and projects to `grid-area`. `columnSpan` and `rowSpan` take an integer from 1 to 12, the bound `columns` already uses, and project to `grid-column: span N` and `grid-row: span N`.
      - `basis` also accepts `space.*`, `size.*`, `fill` and bounded `ch` and `%`, but not `fit` (design G.3: `flex-basis` has no portable fit-content form). A bare number still means px within today's 0–100 bound, so existing trees keep their bytes. `fr` stays `invalid-prop`.
      - `placeArea` also rejects `auto`, `span` and the CSS-wide keywords, case-insensitively (design G.1).
      - Spec §6.3 gains the rows. The backlog entry's `basis` bullet is closed.
    - Performance: as Task 2: validator budget held, sheet byte delta recorded.
    - Code Quality: `basis` becomes a union check built from the existing `number` and `dimension` checks; no new dimension parser.
    - Security: law 3. An area name is matched by the existing anchored pattern and emitted as an identifier, never quoted text. A span is an integer check, not a string.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/styling.md`.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `src/validate/style.ts:73-78` (`areaRow`, `area`), `:116` (`basis: number`); `src/css/style-props.ts:75` (`${value}px`), `:76-78` (grid tracks and areas); `docs/spec.md:432`.
    - Options Considered:
      - Line-based placement (`columnStart`, `columnEnd`) — rejected for now: areas and spans cover dashboards and forms, and explicit lines couple a child to its parent's track count. Task 1 may add them.
      - A separate `basisSize` prop — rejected: one prop with a widened type is what the backlog entry asks for and breaks nothing.
    - Chosen Approach:
      - Three child props and one widening.
    - API Notes and Examples:
      ```tsx
      <Box style={{ columns: ["1fr", "1fr", "1fr"] }}>
        <Box style={{ columnSpan: 2 }} />
        <Box style={{ basis: "size.sidebar", grow: 0 }} />
      </Box>
      ```
    - Files to Create/Edit:
      - The files of Task 2, plus `src/__tests__/css-style-props.test.ts` and `src/__tests__/css-browser.test.ts`.
  - Test Cases to Write:
    - `place_area_rejects_a_name_outside_the_pattern`: fails on `"a / span 99"`.
    - `column_span_rejects_zero_fractions_and_thirteen`.
    - `basis_number_keeps_px_and_basis_token_projects_a_variable`: fails if an existing `basis: 80` changes bytes (design G.4: numbers are bounded 0–100, so `240` is already invalid).
    - `grid_child_spans_two_tracks` (browser): fails if the child's width equals one track.
  - Notes (executed 2026-12-01):
    - What changed:
      - `styleProps` gains `placeArea`, `columnSpan` and `rowSpan` (48 props total; `schemas/catalog.json` updated to `maxItems: 48` and enum entries).
      - `src/validate/style.ts`: `placeArea` matches `^[a-zA-Z][a-zA-Z0-9_-]*$` (≤ 64 chars) and rejects `auto`, `span` and the CSS-wide keywords (`inherit`, `initial`, `unset`, `revert`, `revert-layer`, `default`) case-insensitively (design G.1); `columnSpan` and `rowSpan` share an integer `1–12` check (design G.2); `basis` shares the existing `number` and `isDimension(..., false)` checks without `fit` or `fr` (design G.3–G.4).
      - `src/css/style-props.ts`: `placeArea` projects `gridArea` as an unquoted identifier, `columnSpan`/`rowSpan` project `gridColumn`/`gridRow: span N`, and `basis` keeps `${value}px` for numbers and uses `dimension(value)` for tokens/`fill`/`ch`/`%`.
      - `src/sdk/gen.ts`: adds `_Basis = number | _Length | "fill" | `${number}ch` | `${number}%`` in `prelude`, maps `basis: "_Basis"`, `placeArea: "string"`, `columnSpan: "number"`, `rowSpan: "number"`, and adds the `basis` value set in the digest. Regenerated proof, reference and starter `.gen.ts`/digest files and updated `src/__tests__/fixtures/mcp-texts.json` (both `generated_types` and the packed `ui.gen.ts` hash).
    - Corpus:
      - `common/grid-child-catalog.json`, `catalog/grid-child-props`, `ui-tree/grid-child-basis-valid`, `ui-tree/place-area-injection`, `ui-tree/place-area-keyword`, `ui-tree/column-span-out-of-range`, `ui-tree/basis-fit-rejected` and `ui-tree/basis-fr-rejected`.
    - Tests:
      - All four named tests (`place_area_rejects_a_name_outside_the_pattern`, `column_span_rejects_zero_fractions_and_thirteen`, `basis_number_keeps_px_and_basis_token_projects_a_variable` in `css-style-props.test.ts`; `grid_child_spans_two_tracks` in `css-browser.test.ts`).
      - `every_style_prop_maps` and `style_table_covers_every_fixed_prop_and_bounds` cover all three new props and widened `basis`.
      - Full verification: `build`, `gen:check`, `typecheck`, `lint`, `format:check`, `api-stability`, `migration-guide`, `cli-mcp`, `conformance-renderer-browser` (38/38) and the full `src`/`proof`/`packages` test suite all pass (2,598 pass + 38 conformance-renderer-browser + 1 cli-mcp, 0 fail).
    - Rule 5 / sheet byte deltas: numeric `basis` and base sheets are byte-identical. Design-system sheets grow by the three new props' responsive rules:
      - starter: 208,102 → 209,746 B (+1,644 raw, +208 gzip; cumulative Tasks 2–3: +3,935 raw / +449 gzip, within §14's ≤ +6 KB budget for Tasks 2–4);
      - certified: 154,772 → 156,434 B (+1,662 B);
      - rack: 166,680 → 168,297 B (+1,617 B).
      The `css-design-system.test.ts` baseline hashes were updated accordingly.
    - Performance (measured under host load average ~18–24):
      - `bench/css.bench.ts` passed all gates (`style_declarations_per_node`: 1.303 µs/node; `validateTheme` 0.183/0.246 ms; `validateDesignSystem + resolveRecipes` 21.242 ms ≤ 50 ms).
      - `bench/validator.bench.ts` hit the same host-load slowdown as Task 2 (load ~18–24; agent-home 2.607 µs/node vs 1.5 µs gate). **Carry forward Task 2's note: re-run `bench/validator.bench.ts` and `bench/css.bench.ts` on an idle machine before Task 13 closes.**
    - Docs and registers: updated `docs/spec.md` §6.3, `docs/styling.md`, `docs/adopters-0.5.md`, `scripts/release/api/register-0.5.0.json`, `scripts/release/api/register-0.5.0-starter.json` (34 `./ui` symbols widened via `basis`), and closed the `basis` bullet (and the whole "Composition surface gaps from the parity re-proof" entry) in `plans/backlog.md`.
    - No finding changes a later task.

- [x] Task 4: Query containers below the surface, and a density axis (LF-45)
  - Acceptance Criteria:
    - Functional:
      - A `container` style prop (`none` or `inline`, design Q.1–Q.4; responsive maps allowed) marks a node as a query container. Responsive values on its descendants follow its width, not the surface's. A widget placed in a narrow column of a wide surface lays out for the column.
      - Task 1 decides whether a responsive map may also be keyed by a maximum width or a block size. The proposal is no: a value already holds at every wider breakpoint (§6.3), so a maximum is expressible, and block-size queries need `container-type: size`, which removes intrinsic height.
      - `vocabulary.densities` is an optional list of 2 to 4 app-declared names; the first is the default. `<Surface density>` and the DOM adapter's `MountOptions.density` set `data-lf-density` on the wrapper and the portal. A design system may give per-density overlays of both `values` and `recipes` (`densities: { "<name>": { values?, recipes? } }`, design D.1–D.2, decided: recipes project resolved literals, so values alone would not reach recipe padding). The projection emits one variable block per density and, for each `(class, state)` whose resolved declarations differ, one rule directly after the default rule, so a switch re-renders no widget.
      - A density a design system does not cover falls back to the default. A design system that names an undeclared density is `unknown-name`; an overlay for the default density is `invalid-document`. The adapter throws `RendererError` for an undeclared density, and `surfaceAttributes` checks the name grammar (design D.3–D.5).
      - Density does not multiply classes and does not count against the 512-combination limit.
    - Performance: a density switch stays within the 16.67 ms warm switching budget, measured in `packages/starter/src/__tests__/switch.test.tsx`'s bench counterpart. Nested containers add no per-node work in `styleDeclarations`.
    - Code Quality: the container prop is an ordinary two-property mapping. `Mapping` gains an optional `className`, which `container` (`lf_query`) and `fill` (`lf_fill`, same bytes) use, replacing the `prop === "fill"` branch in `styleDeclarations` (design Q.2). Density reuses `tokenVariables` (`src/css/design-system.ts:86-97`) for values and `resolveRecipes` once per covered density for recipes.
    - Security: law 3: a density overlay holds the same typed design values as `values`, checked by the same literal schemas. Density names are identifiers, emitted through `cssString`.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/styling.md`, `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - MDN container queries (checked 2026-11-22): a query matches the nearest ancestor container with the queried name; `container-type: inline-size` is required for width queries.
    - Documentation Reviewed:
      - `src/css/style-props.ts:150-180` (the chain resets every responsive variable to `initial` per node, so a nested container does not inherit an ancestor's overrides); `src/css/surface.ts:30` (only the surface gets `lf_container`); `src/css/design-system.ts:288-304` (breakpoints are sorted min-widths).
      - `decision-logs/2026-11-07-0108-catalog-wide-axis-combination-limit.md`.
    - Options Considered:
      - Density as a definition axis on every kind — rejected: it multiplies every kind's combinations and puts a page-level choice into each node's props.
      - Density as value overlays only — rejected in Task 1: recipe dimensions are projected as literals, so it would not reach control or cell padding.
      - Max-width keys in responsive maps — see the criterion; rejected unless Task 1 finds a layout the min-width ladder cannot express.
    - Chosen Approach:
      - A container prop, and density as a surface attribute over value and recipe overlays.
    - API Notes and Examples:
      ```tsx
      <Surface {...props} density="compact" />
      // design system: { "densities": { "compact": { "values": { "space.3": { "kind": "spacing", "value": { "value": 6, "unit": "px" } } } } } }
      ```
    - Files to Create/Edit:
      - `src/formats/fixed.ts`, `src/formats/vocabulary.ts`, `src/formats/design-system.ts`, `src/validate/style.ts`, `src/css/style-props.ts`, `src/css/design-system.ts`, `src/css/surface.ts`, `src/react/renderer.tsx`, `src/dom/renderer.ts`, `src/sdk/gen.ts`.
      - `schemas/catalog.json`, `schemas/design-system.json`; `conformance/corpus/catalog/`, `conformance/corpus/design-system/`.
      - `src/conformance/design-system.ts`: the completeness check accepts overlays.
      - `docs/spec.md` §6.2–§6.5, §11; `docs/styling.md`; `docs/renderer.md`; `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `responsive_value_follows_the_nearest_container` (browser): fails if a child in a 300 px container inside a 1,200 px surface takes the wide value.
    - `density_overlay_swaps_tokens_without_a_widget_render`: fails if an implementation renders on a density switch.
    - `design_system_naming_an_undeclared_density_is_unknown_name`.
    - `density_overlay_rejects_a_value_of_the_wrong_kind`.
    - `uncovered_density_falls_back_to_the_default`.
    - `density_recipe_overlay_survives_a_state_rule`: fails if a hovered control under `compact` draws the default padding.
    - `a_system_without_densities_projects_the_same_bytes`.
  - Notes (executed 2026-12-01):
    - What changed:
      - `styleProps` gains `container` (49 props total; `schemas/catalog.json` updated to `maxItems: 49` and enum entry). `src/validate/style.ts` checks `choices(["none", "inline"])` with responsive map support; `src/sdk/gen.ts` maps `container` to `"none" | "inline"` (no prelude alias needed, so existing generated files are unchanged and `bun run gen:check` passes).
      - `src/css/style-props.ts`: `Mapping` gains optional `className?: string`; `fill` moves `"lf_fill"` onto `Mapping.className` (replacing the `prop === "fill"` branch in `styleDeclarations`), and `container` maps `containerType` (`normal` / `inline-size`) and `containerName` (`none` / `lf`) with `className: "lf_query"` (design Q.1–Q.4). Responsive maps stay min-width only (Q.5).
      - `src/formats/vocabulary.ts`: adds optional `densities` (2–4 unique names in the vocabulary name grammar, index 0 default) and exports internal `isVocabularyName`. `src/formats/catalog.ts` adds `compareDensities` (adding a density is minor; removing one or changing index 0 is major).
      - `src/formats/design-system.ts`: adds optional `densities?: Record<string, { values?, recipes? }>` (`schemas/design-system.json` references `#/properties/values` and `#/properties/recipes`, `maxProperties: 3`). Validates undeclared density names as `unknown-name` at `/densities/<name>`, default density overlays as `invalid-document` at the same pointer, malformed density names as `invalid-document`, and validates values, colours, shadows, references, extensions and cascades across `extends` inheritance (design D.1, D.3).
      - `src/css/design-system.ts`: resolves each covered density once via `cascadeRecipes`; emits `:where([data-lf-ds=…][data-lf-density=…])` variable blocks for changed `space.*`/`radius.*`/`size.*` tokens and, directly after each default `(class, state)` rule, one scoped rule for each `(class, state)` whose resolved declarations differ (including `:hover` `@media (hover:hover)`, `open` `@starting-style`, `::placeholder`, reduced-transparency and forced-colours). Uncovered densities emit nothing and fall back to default; systems without `densities` project byte-identical output (D.2, D.4, D.7).
      - `src/css/surface.ts`, `src/surface/registry.ts`, `src/react/renderer.tsx`, `src/dom/renderer.ts`: `surfaceAttributes` accepts optional `density`, checks the vocabulary name grammar (throwing `LiveframeFailure` when malformed) and writes `data-lf-density`. Shared `resolveDensity(catalog, density)` checks against `vocabulary.densities`, throwing `RendererError` on undeclared names and omitting the attribute for absent/default density. Both `<Surface density>` and DOM `MountOptions.density` / `set({ density })` update wrapper and portal through the §6.4 switching sequence without re-rendering widgets (D.5–D.6).
      - `src/conformance/design-system.ts`: accepts density overlays and verifies density overlay extensions reach the sheet.
    - Corpus:
      - `common/densities-catalog.json`, `catalog/densities{,-too-few,-too-many,-duplicate}`, `design-system/densities`, `design-system/density-{undeclared,default-overlay,value-wrong-kind,colour-outside-theme}`, and `ui-tree/container-{valid,injection}`.
    - Tests:
      - All seven named tests: `responsive_value_follows_the_nearest_container` (`css-browser.test.ts`), `density_overlay_swaps_tokens_without_a_widget_render` (`dom-browser.test.ts` and `react-browser.test.tsx`), `design_system_naming_an_undeclared_density_is_unknown_name` and `density_overlay_rejects_a_value_of_the_wrong_kind` (`design-system.test.ts`), `uncovered_density_falls_back_to_the_default` (`css-design-system.test.ts` and `css-browser.test.ts`), `density_recipe_overlay_survives_a_state_rule` (`css-design-system.test.ts` and `css-browser.test.ts`), and `a_system_without_densities_projects_the_same_bytes` (`css-design-system.test.ts`).
      - Plus unit tests for `container` projection/rejection and `surfaceAttributes` density grammar (`css-style-props.test.ts`), `vocabulary.densities` bounds and classification (`vocabulary.test.ts`), default/injection/inheritance (`design-system.test.ts`), `designSystemSuite` density coverage (`conformance-design-system.test.ts`), React SSR/RendererError (`react-surface.test.tsx`), and `starter_density_switch_within_budget` (`packages/starter/src/__tests__/switch.test.tsx`, wired into `bench/css.bench.ts`).
      - Full verification: `build`, `gen:check`, `typecheck`, `lint`, `format:check`, `api-stability`, `migration-guide`, `bench-json`, and all 2,630 active tests across 205 files pass (the 8 tests in `conformance-renderer-browser.test.tsx` that timed out at 5 s under parallel full-suite load passed 8/8 on standalone re-run).
    - Rule 5 / sheet byte deltas:
      - Systems without `densities` are byte-identical apart from `container`'s responsive rule:
        - starter: 209,746 → 210,800 B (+1,054 raw; cumulative Tasks 2–4: +4,989 B raw / +558 B gzip, within §14's ≤ +6 KB budget);
        - certified: 156,434 → 157,494 B (+1,060 B);
        - rack: 168,297 → 169,342 B (+1,045 B).
      - Two-density starter fixture (`space.1`–`space.4` + `button`/`tableCell` overlays): 210,800 → 325,701 B raw (+2,674 B gzip); single-kind `tableCell` overlay adds 1 rule (+476 B raw).
      - Updated `css-design-system.test.ts` baseline hashes accordingly.
    - Performance:
      - `bench/css.bench.ts --json`: `styleDeclarations` 0.986–1.400 µs/node, `validateTheme` 0.221/0.235 ms CPU (≤ 2 ms), `validateDesignSystem + resolveRecipes` (rack) 24.883 ms CPU (≤ 50 ms), `browserSwitch.starterDensity.maxMs` 9.20–15.00 ms (≤ 16.67 ms warm switch budget). `browserSwitch.starter.maxMs` spiked to 20.60 ms under load (15.40 ms on standalone run); carry forward Tasks 2–3's quiet-host bench re-run note for Task 13.
    - Docs and registers: updated `docs/spec.md` §6.2–§6.5, §11, `docs/styling.md`, `docs/renderer.md`, `docs/formats.md`, `docs/adopters-0.5.md`, and `scripts/release/api/register-0.5.0.json`.
    - No finding changes a later task.

- [x] Task 5: Pin a column in the starter's table (LF-45 acceptance)
  - Acceptance Criteria:
    - Functional:
      - The starter's `tableCell` definition gains `insetLeft`, `insetRight`, `layer` and `surface` (it already lists `position`); the starter vocabulary declares `layers: ["layer.pinned"]`. The pinned cell is made opaque with the existing `surface` style prop, so scrolled cells do not show through. The one starter design system is unchanged (design T.1–T.4: `tableCell`'s recipe has no background, and adding one would change every cell's bytes and hide row zebra backgrounds).
      - A table inside the starter's `scroll` keeps a cell with `position: "sticky"` and `insetLeft` in view while the row scrolls sideways, in left-to-right and right-to-left text.
      - No `pinned` prop and no grid-shaped kind is added: pinning is the style props of Tasks 2–3 on an existing primitive.
    - Performance: `bench/starter-content.bench.ts` holds its budget.
    - Code Quality: a catalog and design-system change plus a guide example; `packages/starter/src/content.tsx:170-175` keeps native table markup.
    - Security: n/a beyond Tasks 2–3 — no new format surface. Law 3 holds because the cell's background is a recipe, not a widget value.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `packages/starter/src/catalog.json:2015-2140` (`table`, `tableRow`, `tableCell`); `packages/starter/src/content.tsx:170-175`; `packages/starter/src/__tests__/content-browser.test.ts`; `docs/compatibility.md` (starter catalog rules: additive props and style props need no catalog major).
    - Options Considered:
      - A `pinned` boolean on `tableCell` — rejected: it is a product-shaped shortcut for two style props (probe 4).
    - Chosen Approach:
      - Allow the style props on the cell and prove the result in a browser.
    - API Notes and Examples:
      ```tsx
      <TableCell style={{ position: "sticky", insetLeft: "space.0", layer: "layer.pinned", surface: "surface.raised" }}>{row.name}</TableCell>
      ```
    - Files to Create/Edit:
      - `packages/starter/src/catalog.ts`, `catalog.json`, `catalog.v2.json`, `ui.gen.ts`, `ui.definitions.gen.ts`, `ui.v2.gen.ts`, `ui.v2.definitions.gen.ts`, `catalog.digest.md`, `catalog.v2.digest.md` (generated).
      - `packages/starter/src/__tests__/content-browser.test.ts`; `packages/starter/README.md` (tentative — if it lists style props per kind); `scripts/release/api/register-0.5.0-starter.json`.
  - Test Cases to Write:
    - `starter_table_pins_a_column` (browser): fails if the pinned cell's left edge moves when the scroll container scrolls 400 px, in `ltr` and `rtl`.
    - `pinned_cell_is_opaque`: fails if a scrolled cell is visible under the pinned one.
  - Notes (executed 2026-12-01):
    - What changed:
      - `packages/starter/src/catalog.json` (`starter.ui@1`) and `packages/starter/src/catalog.v2.json` (`starter.ui@2`): declared `vocabulary.layers: ["layer.pinned"]` and added `insetLeft`, `insetRight`, `layer` and `surface` to `tableCell`'s `styleProps` (design T.1–T.3). No `pinned` prop, no new kind, and no change to `packages/starter/src/design-system.ts` or `packages/starter/src/content.tsx` (native `<table>`, `<tr>`, `<th>`, `<td>` markup unchanged).
      - Regenerated `packages/starter/src/ui.gen.ts`, `ui.definitions.gen.ts`, `catalog.digest.md`, `ui.v2.gen.ts`, `ui.v2.definitions.gen.ts` and `catalog.v2.digest.md`; `bun run gen:check` passes.
      - Starter design-system sheet is byte-identical to Task 4 (210,800 B raw / 10,721 B gzip); `styles().base` gains `:where([data-lf-ds]).lf_surface{isolation:isolate}` per L.3 (1,338 B).
    - Tests:
      - `starter_table_pins_a_column` and `pinned_cell_is_opaque` in `packages/starter/src/__tests__/content-browser.test.ts` — both pass across Chromium, Firefox and WebKit (verifying 400 px horizontal scroll in `ltr` and `rtl`, `z-index: 1`, `isolation: isolate`, hit-testing over an overlapping scrolled cell, transparent unpinned cells, and theme-switched `var(--lf-c-surface_raised)` opacity).
      - `pinning_a_table_column_uses_style_props_and_is_a_minor_catalog_change` in `packages/starter/src/__tests__/generic.test.ts` — verifies minor change classification, absence of a `pinned` prop, and type-level layer narrowing on `TableCell`.
      - Full verification: `build`, `gen:check`, `typecheck`, `lint`, `format:check`, `api-stability`, `migration-guide`, `sdk-digest`, all starter suites (`suites.test.ts`, `generic.test.ts`, `content-browser.test.ts`) and 2,633 active tests across 205 files pass (`proof/tests/preview-capture.test.ts`'s `capture_writes_png_snapshot_and_index_per_cell` hit a transient navigation failure under full-suite load and passed on standalone re-run).
    - Performance: `bench/starter-content.bench.ts` holds (`richText` 4,000 chars parse: 0.809 ms; `chart` 4 × 100 bars production server render: 2.473 ms vs 16 ms frame budget).
    - Docs and registers: added the pinned-column TSX example and design T.4 `alternate` note to `packages/starter/README.md`, extended the LF-45 row in `docs/adopters-0.5.md`, and updated `scripts/release/api/register-0.5.0-starter.json` (`./definitions` `TableCell` widened; `./ui`, `./v2/definitions` and `./v2/ui` `TableCell` entries updated).
    - No finding changes a later task.

- [x] Task 6: Add a typed gradient value and a zebra rule (LF-51)
  - Acceptance Criteria:
    - Functional:
      - A recipe property `backgroundGradient` (proposal) takes `{ type: "linear", angle: 0–360, stops: 2–8 × { color, at: 0–100 } }`. Each `color` is a theme role, `none` or `{ role, alpha }`, checked by the existing `checkColour`. Stops must be in ascending `at` order.
      - The projection emits `background-image: linear-gradient(...)` from `var()` colour references only. Under `forced-colors: active` the gradient is dropped and the slot keeps its `backgroundColor` rule.
      - `auditContrast` checks text against every stop of a gradient the slot paints.
      - A zebra rule lets a recipe style alternate children of a collection: a library structural state `alternate`, ordered directly after `rest`, whose condition is `:nth-child(even)` on the kind's root element; non-root slots are reached through the root only. Parity comes from DOM position. A windowed collection starts its drawn window at an even index and draws no leading spacer sibling (handed to plan 051). `alternate` is exempt from the app styled-state fixture requirement; the library suite reaches it with two siblings (design Z.1–Z.5).
      - Spec §6.2 and `docs/formats.md` gain the rows; §6.4's exclusion list drops `:nth-child`.
    - Performance: `bench/css.bench.ts` holds its budget; systems that use neither feature project the same bytes.
    - Code Quality: one property kind (`gradient`) in `propertyKinds`, one projector entry in `src/css/recipe.ts`. The zebra state joins the ordered state list, not a new selector path.
    - Security: law 3. No gradient string is accepted: a `stops[].color` of `"red"`, `"#fff"` or `"url(x)"` is `invalid-document` at its pointer, and `angle` is a bounded number. The sheet never contains a literal colour.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/styling.md`.
    - Library Documentation to Check Before Implementation:
      - none; gradients and `:nth-child` are inside the Baseline 2024 floor.
    - Documentation Reviewed:
      - `src/formats/design-system.ts:46-82` (`propertyKinds`), `:182-190` (`checkColour`), `:545-549` (`checkShadowRoles`, the model for a structured value holding roles); `src/css/recipe.ts:25-74`; `src/css/design-system.ts:47-54` (state selectors), `:143-208` (`slotRules`); `src/css/forced-colours.ts`; `src/formats/audit.ts`.
    - Options Considered:
      - Gradient as a `values` design value referenced by name — rejected: design values hold no colours today, and stops must stay theme roles so a theme switch recolours them.
      - A general `nthChild(an+b)` recipe key — rejected: it is a selector language; alternate rows is the only case raised.
    - Chosen Approach:
      - One structured property modelled on `shadow`, and one structural state.
    - API Notes and Examples:
      ```json
      { "card.default.root.rest": { "backgroundGradient": { "type": "linear", "angle": 135,
          "stops": [{ "color": "surface.raised", "at": 0 }, { "color": { "role": "identity.accent", "alpha": 0.2 }, "at": 100 }] } },
        "tableRow.default.root.alternate": { "backgroundColor": "surface.sunken" } }
      ```
    - Files to Create/Edit:
      - `src/formats/fixed.ts`, `src/formats/design-system.ts`, `src/formats/vocabulary.ts` (tentative — if the zebra state is listed there), `src/formats/audit.ts`, `src/css/recipe.ts`, `src/css/design-system.ts`, `src/css/forced-colours.ts`.
      - `schemas/design-system.json`; `conformance/corpus/design-system/`; `src/conformance/design-system.ts` (injection and completeness).
      - `docs/spec.md` §6.2, §6.4; `docs/styling.md`; `docs/formats.md`; `scripts/release/api/register-0.5.0.json`.
      - `src/__tests__/design-system.test.ts`, `css-design-system.test.ts`, `css-browser.test.ts`, `conformance-design-system.test.ts`.
  - Test Cases to Write:
    - `gradient_stop_rejects_a_literal_colour_and_css_text`: the injection test; fails if any stop text reaches the sheet.
    - `gradient_follows_a_theme_switch` (browser): fails if the computed gradient keeps the old theme's colours.
    - `gradient_is_dropped_in_forced_colours`.
    - `contrast_audit_checks_every_gradient_stop`.
    - `alternate_recipe_styles_even_children_and_yields_to_hover` (browser).
  - Notes (executed 2026-12-01):
    - What changed:
      - `src/formats/fixed.ts`: added `backgroundGradient` to `recipeProperties` and `alternate` directly after `rest` in `states` (13 library states; `vocabulary.ts` automatically forbids an app state from colliding with `alternate`).
      - `src/formats/dtcg.ts` and `src/formats/design-system.ts`: added `gradientStop`, `GradientStop`, `LinearGradient`, `gradient` schema (`type: "linear"`, `angle: 0–360`, `stops: 2–8 × { color, at: 0–100 }`), `propertyKinds.backgroundGradient = "gradient"` (never a string reference), `checkGradient` (stop colours checked via `checkColour`, allowing `none`, plus non-decreasing `at` order), and `gradientReferences` inside `checkAlphaReferences` for stop `{ role, alpha }` precision and opacity-token references. Regenerated `schemas/design-system.json`. Note: matching `backgroundColor`, `shadow` and colour extensions, `checkColour` rejects literal colours and CSS strings in `stops[].color` with `colour-outside-theme` at `/recipes/<key>/backgroundGradient/stops/<i>/color` (or `/role`), while raw gradient strings, bad `type`, out-of-range `angle`/`at`, unordered stops and extra fields fail with `invalid-document`.
      - `src/resolve.ts`: resolves named opacity alpha values in gradient stops and rewrites gradient stop roles through axis `roles` aliases while keeping `none` and `alpha` (design R.5).
      - `src/formats/audit.ts` and `src/conformance/design-system.ts`: `auditContrast` checks text (`textColor`, `placeholderColor`) against every stop of a gradient the slot paints (or inherits from `root` when it sets no own `backgroundColor`), compositing translucent or `none` stops over the underlying backdrop/contrast base without applying `backgroundOpacity` (design R.4, R.6). `ContrastFinding` gains optional 0-based `stop?: number`, formatted as `<key> (stop <i>)` in `designSystemSuite`.
      - `src/css/recipe.ts`, `src/css/design-system.ts` and `src/css/forced-colours.ts`: projects `backgroundGradient` as `background-image:linear-gradient(<angle>deg,<c1> <at1>%,…)` from `colourValue()` only; recovers stop alpha modifiers under reduced transparency (`prefers-reduced-transparency: reduce` and `[data-lf-transparency=reduced]`); emits `background-image:none` under `@media (forced-colors:active)` for any slot that uses a gradient in any state (including density overlays) while keeping `backgroundColor` and emitting the inward `CanvasText` edge outline when borderless (design R.2–R.3). Adds `alternate: ":nth-child(even)"` right after `rest` in `stateSelectors`, passing `rootOnly = state === "alternate"` in `selector(...)` so non-root slots match only through `:where(<root>:is(:nth-child(even))) <slot>`, and emits no forced-colours cue for `alternate` (design Z.1–Z.2).
      - `src/conformance/renderer/states.ts`: exempts `alternate` from `requiredStates` in `every_styled_state_is_reachable` (design Z.4).
    - Corpus:
      - `conformance/corpus/design-system/gradient-and-alternate.json` (valid, covering `backgroundGradient` with role, named alpha, numeric alpha, `none`, hard-edge equal `at`, and `alternate` recipes), plus rejected cases `gradient-literal-colour`, `gradient-css-string`, `gradient-stops-unordered` and `gradient-angle-out-of-range`.
    - Tests:
      - All five named tests: `gradient_stop_rejects_a_literal_colour_and_css_text` (`design-system.test.ts`), `gradient_is_dropped_in_forced_colours` (`css-design-system.test.ts`, plus `alternate_orders_after_rest_and_scopes_non_root_slots_through_root`), `contrast_audit_checks_every_gradient_stop` (`contrast-audit.test.ts`), `gradient_follows_a_theme_switch` and `alternate_recipe_styles_even_children_and_yields_to_hover` (`css-browser.test.ts`, verified in Chromium, Firefox and WebKit).
      - `design_system_suite_covers_gradients_and_alternate` (`conformance-design-system.test.ts`), and `stateCase` (`conformance-renderer-browser.test.tsx`) proves `alternate` is exempt from requiring a state fixture.
      - Updated resolved-recipe count expectations for 13 fixed states (`resolve.test.ts` 48 → 52; `design-system.test.ts`, `proof-formats.test.ts` and `bench/css.bench.ts` 948 → 1027) and regenerated `src/__tests__/fixtures/proof/{certified,rack}.resolved-recipes.json`.
      - Full verification: `build`, `gen:check`, `typecheck`, `lint`, `format:check`, `api-stability`, `migration-guide`, `docs-spec-structure`, `corpus`, and all 2,640 active tests across 205 files pass (0 fail; 6 pre-existing skips).
    - Rule 5 & performance:
      - Design-system sheets for systems using neither feature are 100% byte-identical: starter `210,800 B` (`10,721 B` gzip), certified `157,494 B`, rack `169,342 B` (baseline SHA-256 hashes unchanged).
      - `bench/css.bench.ts` passes all budgets: `style_declarations_per_node` `0.894 µs/node`, `validateTheme` `0.216 / 0.224 ms CPU` (≤ 2 ms), `validateDesignSystem + resolveRecipes (rack)` `21.311 ms CPU` (≤ 50 ms).
    - Docs and register: updated `docs/spec.md` §6.2 and §6.4 (dropping `:nth-child` from "Outside this projection"), `docs/formats.md`, `docs/styling.md`, `docs/adopters-0.5.md` (LF-51), and `scripts/release/api/register-0.5.0.json` (`states`, `recipeProperties`, `Recipe`, `ResolvedRecipe`, `ContrastFinding`, `design-system.json`).
    - No finding changes a later task.

- [x] Task 7: Declare named keyframe motions as design-system data (LF-51)
  - Acceptance Criteria:
    - Functional:
      - A design system may declare `motions` (proposal: at most 16), each `{ keyframes: 2–8 × { at: 0–100, opacity?, translateX?, translateY?, scale?, rotate? }, duration, easing, iterations: 1–16 | "infinite" }`. The keyframe properties are a closed list of compositor-friendly properties; no colour and no layout property.
      - A recipe property `animation` (proposal) names one motion. It is valid in any slot and state, so a motion can run only while a state such as `pending` holds.
      - The projection emits one `@keyframes` rule per used motion, named `lf_k_<digest of id@version>_<sorted index>`, and `animation` declarations that reference it. Under `prefers-reduced-motion: reduce` every such animation is `none`, through a rule in the design-system sheet emitted only when a motion is used, so the base sheet is unchanged (design K.5–K.6).
      - A resolved root `rest` recipe that sets both `animation` and a `motion` other than `none` is `invalid-document` (design K.4).
      - A recipe naming an undeclared motion is `unknown-name`. A motion no recipe uses emits nothing.
      - The existing four `motion` presets (`docs/formats.md:955`) keep their meaning and bytes. Spec §6.4's exclusion list drops "keyframes".
    - Performance: a `bench/motion.bench.ts` row records commit and frame time with an infinite motion on 70 rows; it must stay within the existing motion budget.
    - Code Quality: keyframe values reuse the design-value literal schemas (`spacing` for translate, `opacity`). The emitter sits beside `motionRules`.
    - Security: law 3 and law 1. A motion is data: no CSS string, no property name outside the list, no colour. Keyframe names are generated, never author text. The injection test covers a motion name and every value field.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/styling.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/css/design-system.ts:261-285` and `src/dom/motion.ts`.
    - Documentation Reviewed:
      - `src/formats/design-system.ts:80` (`motionKind`), `:23-34` (literal schemas); `src/css/recipe.ts:72` (`--lf-m` marker); `src/css/base.ts:33` (reduced motion); `decision-logs/2026-11-19-1143-rendering-additions-for-0-4-0.md` (CSS-driven motion, no View Transitions).
    - Options Considered:
      - More presets (`pulse`, `spin`) — rejected: every design system wants a different working indicator, and presets push look into the library.
      - Free `@keyframes` text — rejected: raw CSS from a document (law 3).
    - Chosen Approach:
      - Typed keyframes over a closed property list, referenced by name.
    - API Notes and Examples:
      ```json
      { "motions": { "working": { "keyframes": [{ "at": 0, "opacity": 0.4 }, { "at": 100, "opacity": 1 }],
          "duration": "duration.slow", "easing": "easing.standard", "iterations": "infinite" } },
        "recipes": { "progress.default.indicator.pending": { "animation": "working" } } }
      ```
    - Files to Create/Edit:
      - `src/formats/fixed.ts`, `src/formats/design-system.ts`, `src/css/recipe.ts`, `src/css/design-system.ts` (keyframes and the reduced-motion rule).
      - `schemas/design-system.json`; `conformance/corpus/design-system/`; `src/conformance/design-system.ts`.
      - `bench/motion.bench.ts`; `docs/spec.md` §6.2, §6.4; `docs/styling.md`; `docs/formats.md`; `scripts/release/api/register-0.5.0.json`.
      - `src/__tests__/design-system.test.ts`, `css-design-system.test.ts`, `react-motion-browser.test.tsx`, `dom-motion-browser.test.ts`.
  - Test Cases to Write:
    - `motion_rejects_a_property_outside_the_closed_list`: fails on `{ "at": 0, "background": "red" }`.
    - `motion_name_and_values_never_reach_css_as_text`: the injection test.
    - `animation_runs_only_in_the_state_that_names_it` (browser, both adapters).
    - `reduced_motion_disables_named_animations` (browser).
    - `recipe_naming_an_undeclared_motion_is_unknown_name`.
    - `unused_motion_emits_no_keyframes`.
    - `animation_with_preset_motion_on_root_rest_is_rejected`.
  - Notes (executed 2026-12-02):
    - What changed:
      - `src/formats/fixed.ts`: added `animation` to `recipeProperties`.
      - `src/formats/dtcg.ts` and `src/formats/design-system.ts`: added `motionName` (`^[a-z][a-zA-Z0-9]{0,31}$`), `motionKeyframe` (`at` 0–100 plus optional `opacity` 0–1, `translateX`/`translateY` signed dimensions, `scale` 0–4, `rotate` −360..360 deg, `additionalProperties: false`), `motionDefinition` (`keyframes` 2–8, `duration` as `motion-duration` ref/literal, `easing` as `easing` ref/literal, `iterations` integer 1–16 or `"infinite"`), optional top-level `DesignSystem.motions` (up to 16 entries, merged by name across `extends` with child winning and still capped at 16), and `propertyKinds.animation = "animation"` (valid in any slot and state, never a `values` reference). Added `checkMotions` (first keyframe at 0, last at 100, strictly increasing `at`) and `checkMotionReferences` (validates `duration`/`easing` value references and checks recipe `animation` names against merged `motions`, including density overlays, rejecting undeclared names with `unknown-name`). Regenerated `schemas/design-system.json`.
      - `src/resolve.ts`: keeps `animation` out of `ds.values` lookup and rejects resolved `root` `rest` recipes that combine `animation` with a preset `motion` other than `none` as `invalid-document` at `/recipes/<kind>.<variant>.root.rest/animation` (design K.4).
      - `src/css/recipe.ts` and `src/css/design-system.ts`: `recipeDeclarations` and `stateDeclarations` accept optional `animations` map so `designSystemCss` projects `animation:lf_k_<digest>_<i> <duration> cubic-bezier(…) <iterations|infinite>` while callers without the map (such as renderer state detection) still observe `animation:<name>`. Added `keyframeRules` beside `motionRules` using pure-JS `sha256(utf8("<id>@<version>")).slice(0, 8)` (host-API-free) and sorted used-motion index across default and covered density tables, emitting one `@keyframes lf_k_<digest>_<i>` rule per used motion and `@media (prefers-reduced-motion:reduce){:where([data-lf-ds=…]) *{animation:none !important}}` only when a motion is used (leaving unused motions and the base sheet untouched; design K.5–K.6).
      - `src/conformance/design-system.ts`: `designSystemSuite` checks that every used named motion projects to a `@keyframes lf_k_…` rule and that the reduced-motion `animation:none !important` guard is present.
    - Corpus:
      - `conformance/corpus/design-system/motions-valid.json`, `motion-disallowed-property.json`, `motion-unknown-name.json`, `motion-keyframes-unordered.json` and `motion-animation-preset-conflict.json` (plus `docs/` files).
    - Tests:
      - All seven named tests: `motion_rejects_a_property_outside_the_closed_list`, `motion_name_and_values_never_reach_css_as_text`, `recipe_naming_an_undeclared_motion_is_unknown_name`, `animation_with_preset_motion_on_root_rest_is_rejected` (`design-system.test.ts`); `unused_motion_emits_no_keyframes` (`css-design-system.test.ts`, plus `every_recipe_property_projects` updated for `animation`); `animation_runs_only_in_the_state_that_names_it` and `reduced_motion_disables_named_animations` (`motion-browser.ts`, running in both `react-motion-browser.test.tsx` and `dom-motion-browser.test.ts` across Chromium, Firefox and WebKit — 60/60 pass).
      - `design_system_suite_covers_named_motions` (`conformance-design-system.test.ts`).
      - Verification: `schemas --check`, `build`, `gen:check`, `typecheck`, `lint`, `format:check`, `portability`, `corpus`, `api-stability`, `migration-guide`, `docs-spec-structure`, `authoring`, `cli-mcp`, and the full 205-file test suite (2,650 active tests) all pass (`authoring_results_match_mcp_json` hit a one-off load glitch during the parallel full run and passed cleanly on standalone re-run).
    - Rule 5 & performance:
      - Design-system sheets without used motions (including starter, certified and rack, and a system declaring unused `motions`) and `baseCss` are 100% byte-identical (baseline hashes unchanged).
      - `bench/motion.bench.ts --production` (70-row commit removing 20 and reversing 50, budget ≤ 2 ms added commit in Chromium):
        - Chromium: preset `motion` commit `+0.400 ms` / frame `+4.700 ms`; infinite `keyframe` commit `+0.000 ms` (`1.000 → 1.000 ms`) / frame `+0.300 ms` (`0.000 → 0.300 ms`), total `+0.300 ms`.
        - WebKit: preset `motion` commit `+1.000 ms` / frame `+7.000 ms`; infinite `keyframe` commit `+1.000 ms` (`3.000 → 4.000 ms`) / frame `+1.000 ms`, total `+2.000 ms`.
        - Firefox: preset `motion` commit `+1.000 ms` / frame `+7.000 ms`; infinite `keyframe` commit `+0.000 ms` (`2.000 → 2.000 ms`) / frame `+2.000 ms`, total `+2.000 ms`.
    - Docs and register: updated `docs/spec.md` §6.2 and §6.4 (dropping "keyframes" from "Outside this projection"), `docs/formats.md`, `docs/styling.md`, `docs/adopters-0.5.md` (LF-51), and `scripts/release/api/register-0.5.0.json` (`DesignSystem`, `design-system.json`, `recipeProperties`, `Recipe`, `ResolvedRecipe`).
    - No finding changes a later task.

- [x] Task 8: Allow a recipe overlay for a combination of axis values (LF-51)
  - Acceptance Criteria:
    - Functional:
      - Task 1's decision (`2026-12-01-1343`) reverses "Compound variants are not offered" for overlays only and supersedes that clause of `2026-11-02-2208`, so this task runs.
      - Cascade (design X.3): compound rest overlays follow the single-axis rest overlays, and compound state overlays follow the single-axis state overlays; two-part before three-part, then by declared axis order. A compound overlay may carry `roles`, merged after the single-axis maps of its layer (design X.5).
      - A recipe key may name two or three axis values of one kind (proposal: `<kind>.<axis>:<value>+<axis>:<value>.<slot>.<state>`, axes in the definition's declared order). The resolver applies it after every single-axis overlay of the same state layer.
      - An overlay naming an undeclared axis or value, the same axis twice, or axes out of order is `invalid-document` at the recipe key.
      - No class name changes and no combination is added: the combination already has its own class. The 512-combination limit is unchanged.
      - Spec §6.2 states the cascade order; §6.4's exclusion list drops "compound variants".
    - Performance: `resolveRecipes` cost on the starter and proof systems is recorded before and after; a system with no compound overlay resolves in the same time and projects the same bytes.
    - Code Quality: the key grammar and expansion stay in `src/formats/axes.ts`; the projection is untouched because it reads the resolved table.
    - Security: law 3. A compound overlay holds an ordinary recipe, checked by `checkRecipe`. The key is parsed by an anchored grammar; a key with CSS text is `invalid-document`.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/styling.md`.
      - `typescript-advanced-types` — `RecipeKey`'s template-literal type gains the form.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `src/formats/axes.ts` (`variantKeys`, overlay expansion); `src/formats/design-system.ts:265-270` (`declaresAxisValue`), `:282-313` (`checkRecipe`); `docs/spec.md:314-315`; `plans/evidence/022-variant-axes-design.md`; `src/__tests__/variant-axes.test.tsx`.
    - Options Considered:
      - Keep refusing compound variants and tell design systems to add a variant — rejected only if Task 1 agrees: a primary button that is also critical then needs a product variant per pair, which is the duplication axes removed.
      - Selector-level compounding in CSS — rejected: resolve-time expansion keeps the projection and its byte guarantees unchanged.
    - Chosen Approach:
      - One more overlay layer in the resolver.
    - API Notes and Examples:
      ```json
      { "button.emphasis:ghost+intent:critical.root.hover": { "backgroundColor": { "role": "status.critical", "alpha": 0.12 } } }
      ```
    - Files to Create/Edit:
      - `src/formats/axes.ts`, `src/formats/design-system.ts`; `schemas/design-system.json` (the recipe key pattern); `conformance/corpus/design-system/`.
      - `docs/spec.md` §6.2, §6.4; `docs/styling.md`; `docs/formats.md`; `scripts/release/api/register-0.5.0.json`.
      - `src/__tests__/variant-axes.test.tsx`, `design-system.test.ts`.
  - Test Cases to Write:
    - `compound_overlay_applies_after_single_axis_overlays`.
    - `compound_overlay_with_an_undeclared_value_or_misordered_axes_is_rejected`.
    - `a_system_without_compound_overlays_projects_the_same_bytes`.
    - `compound_overlay_adds_no_class`.
  - Notes (executed 2026-12-02):
    - What changed:
      - `src/formats/axes.ts`: added the anchored recipe key grammar (`recipeKeyPattern`, `recipeKeyMaxLength = 584` for up to three 64-char `axis:value` pairs), `parseAxisOverlay`, `checkAxisOverlay` (rejecting undeclared axis/value with `unknown-name` matching single-axis keys per design X.1, and duplicate axis, misordered axes or malformed syntax with `invalid-document`, all at `/recipes/<key>`), and `axisOverlays` (returning single-axis overlays in declared order, then 2-part in declared axis order, then 3-part).
      - `src/formats/design-system.ts`: replaced `declaresAxisValue` and the inline `keyName` pattern with `checkAxisOverlay`, `recipeKeyPattern` and `recipeKeyMaxLength` from `axes.ts`; compound keys still set `overlay = true` so `roles` is allowed on them and checked by `checkRoles` (design X.5), and recipe bodies remain checked by `checkRecipe` (law 3). `RecipeKey` (`${string}.${string}.${string}.${string}`) already accepts 2-part and 3-part compound keys without narrowing or changing the published type declaration; its JSDoc was updated and a type-level assignment proves it. Regenerated `schemas/design-system.json`.
      - `src/resolve.ts`: `axisLayers` now reads `axisOverlays(axes, values)` so compound rest overlays apply in layer `(3c)` after single-axis rest overlays and compound state overlays apply in layer `(6c)` after single-axis state overlays, with `roles` merging in the same order (design X.2–X.3, X.5). `src/css/` is completely untouched: no class name changes and no combination is added (design X.4).
    - Corpus:
      - `conformance/corpus/common/compound-axes-catalog.json`, `conformance/corpus/design-system/compound-axes.json` (valid 2-part rest with `roles`, 2-part hover, 3-part rest), and rejected cases `compound-axis-misordered`, `compound-axis-duplicate`, `compound-axis-unknown-value` and `compound-axis-injection` (with their `docs/` files).
    - Tests:
      - All four named tests in `src/__tests__/variant-axes.test.tsx`: `compound_overlay_applies_after_single_axis_overlays` (full 3-axis rest and state cascade, 2-part tie-breaking, compound `roles`, `extensions` merge, `extends` inheritance and `RecipeKey` type proof), `compound_overlay_with_an_undeclared_value_or_misordered_axes_is_rejected` (undeclared axis/value, duplicate axis, misordered axes, 4-part key, malformed syntax, CSS injection, literal colour rejection, and inherited `/registry/<parent>` alias error pointer), `a_system_without_compound_overlays_projects_the_same_bytes`, and `compound_overlay_adds_no_class`.
      - `compound_overlays_validate_against_schema_and_densities` in `src/__tests__/design-system.test.ts` (AJV strict schema agreement and compound overlays inside `densities`).
      - Verification: `schemas --check`, `build`, `gen:check`, `typecheck`, `lint`, `format:check`, `api-stability`, `migration-guide`, `portability`, `docs-spec-structure`, `conformance-design-system`, `corpus`, and all 2,655 active tests across 205 files pass (0 fail, 6 pre-existing skips; `conformance-renderer-browser.test.tsx` hit our shell timeout under host load ~28.6 during the single full-suite pass and passed all 38/38 on standalone re-runs).
    - Rule 5 & performance (measured under host load ~20–28):
      - `resolveRecipes` before vs after (50 runs, 10 warmup):
        - starter: median `7.147 ms` (mean `8.861 ms`) → median `7.045 ms` (mean `8.857 ms`);
        - certified: median `6.169 ms` (mean `6.509 ms`) → median `6.780 ms` (mean `7.112 ms`);
        - rack: median `6.585 ms` (mean `7.622 ms`) → median `7.337 ms` (mean `8.209 ms`).
      - Design-system sheets without compound overlays are 100% byte-identical: base `1,287 B`, starter `210,800 B`, certified `157,494 B`, rack `169,342 B` (baseline SHA-256 hashes unchanged).
      - `bench/css.bench.ts --runs 20`: `style_declarations_per_node` `0.807 µs/node`.
    - Docs and register: updated `docs/spec.md` §6.2 and §6.4 (dropping "compound variants" from "Outside this projection"), `docs/formats.md`, `docs/styling.md`, `docs/adopters-0.5.md` (LF-51), and `scripts/release/api/register-0.5.0.json` (`design-system.json`).
    - No finding changes a later task.

- [x] Task 9: Let an app declare its icon set, and reject unknown names (LF-51; backlog G26)
  - Acceptance Criteria:
    - Functional:
      - `vocabulary.icons` is an optional list of 1 to 1,024 unique names, each matching `^[a-zA-Z0-9][a-zA-Z0-9._-]*$` and at most 128 characters. The schema language gains `{ "type": "string", "icon": true }` (`str({ icon: true })`, as `url` was added), allowed in catalog definition props only and not combinable with `enum`, `pattern` or `url` (design I.1).
      - `classifyCatalogChange`: adding an icon name is minor; removing one, or adding the form to an existing prop, is major (design I.6).
      - A tree whose icon prop names an icon outside the list is `invalid-prop` at the prop, with up to three nearest declared names by edit distance in `expected`. `catalogSuite` covers the case.
      - A catalog that uses the form without declaring `vocabulary.icons` is `invalid-document`.
      - Generated types narrow the prop to the declared names; the elements and template schemas emit an `enum`; the digest lists the names within its budget.
      - The starter declares its eleven glyph names and its `icon`, `button` and other icon props use the form, so an unknown name fails validation instead of drawing `◇` (`packages/starter/src/implementations.tsx:78-91`). This narrows a prop type, so it goes on `starter.ui@2` only (decided 2026-11-24); `icon.name`, `button.icon` and `menuItem.icon` use the form there. The migration heading says how an app that drew its own names through the starter keeps them.
      - The library ships no icons and no icon registry.
    - Performance: the check is one set lookup per icon prop; `bench/validator.bench.ts` holds 1.5 µs per node.
    - Code Quality: the form compiles like `url`: one closure per vocabulary, no pattern run at validation.
    - Security: law 2. An icon name is data checked against a closed set before the renderer reads it, so an implementation can index its registry without a fallback path that hides typos. An agent gets a typed error it can repair.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md`.
      - `typescript-advanced-types` — catalog-derived prop types.
    - Library Documentation to Check Before Implementation:
      - none; read how `url` was added (plan 027 Task 6).
    - Documentation Reviewed:
      - `packages/starter/src/catalog.json:815-830` (`icon.name` is a pattern string); `packages/starter/src/implementations.tsx:78-91`; `src/formats/vocabulary.ts:73-81`; `src/formats/language.ts` (string forms); `plans/backlog.md` "Later-phase gaps from the Phase 0 reports" (G26 moved to Phase 7); `docs/compatibility.md` ("changing a prop type requires a catalog major such as `starter.ui@2`").
    - Options Considered:
      - An `enum` on each icon prop — rejected: every kind with an icon prop repeats the list, and a new icon edits every definition.
      - Keep the placeholder and add a renderer diagnostic — rejected: the request's acceptance is a validation error, and a draw-time fallback is not something an agent can repair before publishing.
    - Chosen Approach:
      - One vocabulary list and one schema form.
    - API Notes and Examples:
      ```ts
      const vocabulary = { ...base, icons: ["check", "close", "alert"] };
      const icon = definition({ kind: "icon", props: obj({ name: str({ icon: true }) }, ["name"]) });
      ```
    - Files to Create/Edit:
      - `src/formats/vocabulary.ts`, `src/formats/language.ts`, `src/formats/catalog.ts`, `src/validate/schema.ts`, `src/validate/compile.ts`, `src/sdk/gen.ts`.
      - `schemas/schema-language.json`, `schemas/catalog.json`; `conformance/corpus/catalog/`, `conformance/corpus/ui-tree/`; `src/conformance/catalog.ts`.
      - `packages/starter/src/catalog.v2.json`, `implementations.tsx`, the `@2` generated files (layout settled by plan 043 Task 9: `starter.ui@2` lives in `catalog.v2.json` with `ui.v2.gen.ts`, `ui.v2.definitions.gen.ts` and `catalog.v2.digest.md`, all in `gen:check`; add the narrowing to `catalog.v2.json` only, rebind the narrowed kinds in the `narrowed` map of `implementations.tsx` so `implementationsV2` follows, and list it in the `narrowings` table of `starter_v2_differs_from_v1_only_by_its_listed_narrowings` in `packages/starter/src/__tests__/suites.test.ts`); `packages/a2ui/src/index.ts` (tentative — if its mapping emits icon names).
      - `docs/spec.md` §5, §6.5, §10; `docs/formats.md`; `docs/migration-0.5.md`; `docs/adopters-0.5.md`; `CHANGELOG.md`; both registers; `plans/backlog.md`: close G26 in "Later-phase gaps from the Phase 0 reports".
  - Test Cases to Write:
    - `unknown_icon_name_fails_validation`: fails if the tree validates.
    - `icon_form_without_declared_icons_is_invalid_document`.
    - `generated_types_reject_an_undeclared_icon_name`: a type-level test.
    - `starter_rejects_an_unknown_icon_name`: fails if the placeholder path is reachable.
    - `catalog_suite_covers_the_icon_form`.
  - Notes (executed 2026-12-02):
    - What changed:
      - `src/schema.ts`: `StringOptions` gains `icon?: true`; `checkSchemaKeywords` refuses `icon` beside `enum`, `pattern` or `url` (`invalid-document` at `icon`); new `iconForms(schema, pointer)` lists every icon form's pointer.
      - `src/formats/language.ts`: `languageForms(pattern, icon = false)`. Only the catalog's `$defs` take `languageForms(true, true)`, so `schema-language.json`, capabilities, manifests, templates, `isLanguageSchema` and `checkValue` refuse the keyword structurally (I.1). `schemas/schema-language.json` is therefore unchanged; `schemas/catalog.json` gains `icons` and `icon`.
      - `src/formats/vocabulary.ts`: optional `icons` (1–1,024 unique names, `^[a-zA-Z0-9][a-zA-Z0-9._-]*$`, ≤ 128). `src/formats/catalog.ts`: an icon form in a catalog without `icons` (I.2), or in an event's carried schema (I.1), is `invalid-document` at the form's `icon`; `classifyCatalogChange` compares `icons` (add minor, remove major) and the `icon` keyword (adding major, removing minor) (I.6). `compareVocabulary`'s skip list became the `comparedApart` set (lint complexity).
      - `src/validate/schema.ts`: `compileSchema(schema, urlHosts?, icons?)`; an icon form compiles to `iconCheck` (length bounds, then one `Set.has`), and only a failure runs `iconExpected` (bounded edit distance ≤ 2, up to three names, nearest first, else "a declared icon name") (I.3, I.4). Without a set the form accepts nothing (fail closed). `src/validate/compile.ts` builds one `Set` per catalog.
      - `src/sdk/gen.ts`: `generate` emits `type _Icon = …` and types icon props as `_Icon`; `iconEnums` spells icon forms as `enum` for the elements and template schemas; the digest types the prop `icon` and adds an "Icons" section that, over budget, shrinks to the count and first sixteen names before the budget throws (I.5).
      - `src/conformance/catalog.ts`: new case `icon_props_refuse_an_undeclared_name` (probes every example icon prop with an undeclared name and expects `invalid-prop` at it; a catalog using the form needs an example that sets one; a catalog without the form passes).
      - Starter (I.7): `catalog.v2.json` declares the eleven glyph names and puts `icon.name`, `button.icon` and `menuItem.icon` on the form; `implementations.tsx` extracts `IconView`, `ButtonView` and `MenuItemView` and rebinds them in `narrowed` (the old `icon` helper is now `iconGlyph`); `@2` generated files regenerated; `starter.ui@1` untouched.
      - `packages/a2ui/src/index.ts`: no change — its mapping emits no icon names (it refuses `svgPath`).
    - Corpus: `catalog/icons`, `icons-undeclared`, `icons-beside-pattern`, `icons-duplicate`, `icons-malformed-name`, `icons-in-event-carries`; `common/icons-proof-catalog.json`; `ui-tree/icon-valid`, `icon-undeclared`.
    - Tests: `unknown_icon_name_fails_validation`, `icon_form_without_declared_icons_is_invalid_document`, plus `icon_form_is_refused_outside_definition_props`, `icon_changes_classify_catalog_changes` and `icon_form_narrows_generated_types_schemas_and_digest` (`src/__tests__/icons.test.ts`); `generated_types_reject_an_undeclared_icon_name` (type-level, on the starter's `ui.v2.gen.ts`) and `starter_rejects_an_unknown_icon_name` (validation plus server markup of every declared name with no `◇`) in `packages/starter/src/__tests__/icons.test.tsx`; `catalog_suite_covers_the_icon_form` (`conformance-catalog.test.ts`); the `narrowings` table of `starter_v2_differs_from_v1_only_by_its_listed_narrowings` lists the three props and `vocabulary.icons`; the §10 matrix gains the `icon` row and `validator-baseline.json` its entry.
    - Performance: `bench/validator.bench.ts` gains an `icons` row (1,001 nodes, `starter.ui@1` pattern vs `starter.ui@2` set) with a 1.5 µs/node budget on the set. Measured under host load average ~19: `starter.ui@1` (pattern) `0.856 µs/node`, `starter.ui@2` (declared set) `0.813 µs/node`. In the same run the proof-tree rows (`agent-home` `1.744 µs/node`, `core-queue.*`) and `bindings` missed their gates; those trees use no icon form and their string checks are the unchanged closure (an icon form compiles to a separate `iconCheck`), so the miss is load, to re-measure on a quiet host at plan end.
    - Docs and register: `docs/spec.md` §5 (icon strings), §6.5 (`icons` in the contract and an "Icons" paragraph), §10 (new bullet); `docs/formats.md`; `docs/adopters-0.5.md` (LF-51 row); `docs/migration-0.5.md` and `CHANGELOG.md`; `register-0.5.0.json` (`str` widened, `Vocabulary`, `catalog.json`) and `register-0.5.0-starter.json` (`catalogV2`, `implementationsV2`, the `@2` `Icon`, `Button`, `MenuItem`); `plans/backlog.md` closes G26.
    - Finding (affects plan 049 and this plan's handoff list): against the 0.4.1 baseline `starter.ui@2` is wholly new, so its icon narrowing is not a registered break and `migration-guide.test.ts` refuses a "Breaking changes" heading no register entry names. The guidance (how an app that drew its own names keeps them) sits under "Other changes to check" in `docs/migration-0.5.md` and in the `starter.ui@2` CHANGELOG line; plan 049's one starter heading (its handoff "One migration heading for the starter catalog") folds it in. The handoff "Plan 049 needs two headings from this plan" therefore reduces to the overlay responsive-values heading of Task 11.
    - Verification: `build`, `gen:check`, `typecheck`, `lint`, `format:check` and `schemas --check` pass; the full suite ran 2,673 tests across 207 files with 2,661 passing; the 6 failures were all in `conformance-renderer-browser.test.tsx` (browser timeouts under load), which then passed 38/38 standalone.
    - Full-suite note: under host load average ~35, `conformance-dom-browser.test.ts` and `conformance-renderer-browser.test.tsx` hit browser timeouts ("Target page, context or browser has been closed") in the parallel run; both pass standalone.

- [x] Task 10: Ship the overlay lifecycle as framework-free helpers (LF-50)
  - Acceptance Criteria:
    - Functional:
      - A helper (proposal: `openOverlay(content, options)` exported from `/dom`, per Task 1 question 2) gives an implementation: initial focus and a focus trap while modal, focus restoration to the opener or its nearest surviving sibling, scroll lock, an inert background (the portal's siblings, as the hand-written fixture does at `src/__tests__/fixtures/conformance-dom.ts:151-155`), dismissal by Escape and by outside press, a stack so only the top overlay dismisses, and a `close()` that marks the content `data-lf-exiting` and waits for its finite animations and transitions (`getAnimations({ subtree: true })`; infinite ones are excluded) before the caller unmounts. Under reduced motion `close()` resolves at once and still cleans up. The helper finds its root with `getRootNode()`, uses `tabbableNow` and `focusSnapshot`/`restoreFocus` from `src/dom/focus.ts`, writes the scroll lock through CSSOM, reference-counts locks and `inert`, and never inerts `[data-lf-live]` (design O.1–O.7).
      - A dialog primitive built on the helper and no other library passes `overlay_keeps_surface_scope`, `overlay_exit_finishes_before_unmount` and `open_overlay_locks_scroll_and_makes_background_inert` (`src/conformance/renderer/overlays.ts:68`, `:99`, `:177`) in `/conformance/react` and `/conformance/dom`. The DOM fixture's hand-written dialog is replaced by one that uses the helper; a React fixture is added beside the React Aria one.
      - The starter keeps `react-aria-components`. The helper is an alternative, not a replacement.
      - `docs/renderer.md`'s "Your implementation owes the complete lifecycle" paragraph says the helper pays it and lists what the implementation still owes: accessible naming and the trigger's `aria-expanded`.
    - Performance: opening an overlay does no work proportional to the document outside the surface: inertness is set on the portal's siblings, not by walking the page. A row in `bench/dom.bench.ts` records open and close cost.
    - Code Quality: one file, `src/dom/overlay.ts`, beside `focus.ts`, `motion.ts` and `switching.ts`. It imports nothing from React. It reuses the focus-candidate code in `src/dom/focus.ts` instead of a second tabbable query. `/surface` stays host-API-free and `portability.test.ts` proves it.
    - Security: law 1: the helper is library code run by the app's primitive; it never evaluates tree data. Law 4: dismissal calls the implementation's callback, which emits an offered event or nothing. The helper never emits an intent itself.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - MDN (`/mdn/content`, checked 2026-11-22): `HTMLDialogElement.showModal()` gives top layer, `::backdrop` and document inertness. Confirm the `inert` attribute's focus and accessibility-tree behaviour in the three engines the suites run.
    - Documentation Reviewed:
      - `docs/renderer.md:630-655`; `src/css/base.ts:30-31` (portal box); `src/dom/focus.ts` (focus snapshot and candidates); `src/react/renderer.tsx:218-257` (`portal` reaches the implementation); `src/conformance/renderer/overlays.ts:7-21` (`LifecycleFixtures`); `packages/starter/src/implementations.tsx:417-446` (the React Aria dialog).
    - Options Considered:
      - Put the helpers in `/surface`, as the request words it — rejected: `/surface` imports no DOM (roadmap §1). Task 1 may instead approve a new `/dom/overlay` subpath if tree-shaking the DOM renderer away matters.
      - Native `<dialog>` and `showModal()` only — rejected as the whole answer. A top-layer element keeps its DOM ancestry, so it keeps the surface scope (corrected in Task 1, design O.8). But `showModal()` gives no scroll lock, no exit wait, no outside-press dismissal, no stack across non-dialog overlays and no restore to a surviving neighbour, and it inerts the whole document. An implementation may put a `<dialog>` inside the content; the helper never calls `showModal()`.
      - A React hook in `/react` — rejected: `/dom` adapters and other frameworks would rebuild it.
    - Chosen Approach:
      - One DOM helper both adapters' primitives call, proved by the existing conformance cases.
    - API Notes and Examples:
      ```ts
      import { openOverlay } from "@arnilo/liveframe/dom";
      const overlay = openOverlay(content, { portal, modal: true, restoreFocus: trigger, onDismiss: () => emit("onClose") });
      await overlay.close(); // resolves after the exit motion; then remove `content`
      ```
    - Files to Create/Edit:
      - `src/dom/overlay.ts`: new. `src/dom/index.ts`: export (no new subpath, decided in Task 1).
      - `src/__tests__/fixtures/conformance-dom.ts`, `src/__tests__/fixtures/conformance-browser.tsx`: helper-built dialogs.
      - `src/__tests__/dom-overlay-browser.test.ts`: new. `src/__tests__/conformance-dom-browser.test.ts`, `conformance-renderer-browser.test.tsx`: run the overlay cases on the new fixtures.
      - `bench/dom.bench.ts`, `bench/dom-client.tsx`; `docs/renderer.md`; `docs/spec.md` §11, §13; `docs/adopters-0.5.md`; `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `helper_dialog_passes_the_overlay_conformance_cases_in_react` and `…_in_dom`: fail if any of the three cases fails with no behaviour library loaded.
    - `tab_cycles_inside_a_modal_overlay` and `escape_dismisses_only_the_top_overlay`.
    - `focus_returns_to_the_opener_or_its_nearest_sibling`: fails when the opener was removed by the revision that closed the overlay.
    - `close_resolves_after_exit_motion_and_at_once_under_reduced_motion`.
    - `scroll_lock_and_inertness_are_removed_when_the_surface_unmounts_with_an_open_overlay`: the leak test.
  - Notes (executed 2026-12-02):
    - `src/dom/overlay.ts` (new, exported from `/dom`): `openOverlay(content, options)` returns `{ close() }`, and `disposeOverlays(portal)` releases what is still open in a portal. `OverlayOptions` is `modal` (default true), `restoreFocus`, `initialFocus`, `dismiss: { escape, outsidePress }` and `onDismiss`.
      - The design-note API has no `portal` option, and the plan's example had one. The helper takes the portal as `content.parentElement` and the wrapper as the portal's previous sibling, which is how both adapters draw them. `content` is the whole layer, backdrop included, so the exit wait covers the backdrop's animation.
      - `close()` releases the trap, listeners, scroll lock and inertness at once. It restores focus in a microtask, after the commit that closed the overlay, which may also have removed the opener. Then it marks `data-lf-exiting`, waits a frame and awaits the finite animations. Under reduced motion it neither marks nor waits.
      - The restore candidates exclude the exiting content.
    - `src/dom/focus.ts`:
      - exports `tabbableNow`, plus a new `tabbables(root)` built on the same selector and check;
      - `focusSnapshot` takes an optional `focused`;
      - the candidate loop of `restoreFocus` became the exported `focusNearest`, which checks success with `:focus` and not `document.activeElement`. Its behaviour is the same in the light DOM.
    - Adapters: `/dom`'s `dispose()` calls `disposeOverlays(portal)` after disposing its nodes. `<Surface>` calls it in a layout-effect cleanup keyed on the portal.
    - Fixtures:
      - The DOM conformance dialog is rebuilt on the helper, and its `scope`, `no-lock` (now `modal: false`) and `instant-exit` mutants still fail their cases.
      - The React fixture gains a `helper` subject (`HelperDialog`: `createPortal` into `portal`, kept mounted until `close()` resolves) beside the React Aria one.
      - The shared `exitCss` matches `[data-exiting]` or `[data-lf-exiting]`.
    - Tests:
      - `helper_dialog_passes_the_overlay_conformance_cases_in_react` and `…_in_dom`.
      - `src/__tests__/dom-overlay-browser.test.ts` (client `fixtures/dom-overlay-client.tsx`), which passes in Chromium, Firefox and WebKit:
        - `tab_cycles_inside_a_modal_overlay`, which also checks inertness, the exempt live region and the scroll lock;
        - `escape_dismisses_only_the_top_overlay`, which also checks outside press and nested reference counts;
        - `focus_returns_to_the_opener_or_its_nearest_sibling`;
        - `close_resolves_after_exit_motion_and_at_once_under_reduced_motion`, which has no wall-clock assertion: the exit animation's `playState` and a frame flag;
        - `scroll_lock_and_inertness_are_removed_when_the_surface_unmounts_with_an_open_overlay`, which covers both adapters with an implementation that never closes. It fails if `disposeOverlays` does nothing.
    - Performance: `bench/dom.bench.ts` records `dom.<engine>.overlay.pad{0,5000}.{openMs,closeMs}`. The rows are recorded, not gated. Development build, with agent-home behind the overlay:

      | Engine | Open, 0 / 5,000 extra page elements | Close, 0 / 5,000 extra page elements |
      | --- | --- | --- |
      | Chromium | 3.75 / 3.80 ms | 0.10 / 0.10 ms |
      | WebKit | 14 / 13 ms | ≈0 / ≈0 ms |
      | Firefox | 10 / 7.5 ms | ≈0 / ≈0 ms |

      The open cost is the style recalculation of the inerted surface and the initial focus, and it does not grow with the page.
    - Docs and register:
      - `docs/renderer.md` now says the helper pays the lifecycle, and that the implementation still owes the accessible name and the trigger's `aria-expanded`.
      - `docs/spec.md` §11 gains a new `openOverlay` bullet beside the overlay scope bullet, which was split to stay under the paragraph limit. §13 gains the `/dom` table row and an overlay-cases bullet.
      - `docs/adopters-0.5.md` LF-50 row, which Task 11 extends with the announcement queue.
      - `CHANGELOG.md` Added.
      - `register-0.5.0.json`: `openOverlay`, `disposeOverlays`, `OverlayOptions` and `OverlayHandle`, all `added`.
    - The starter is unchanged and keeps `react-aria-components`.
    - The `dom_export_surface` (`exports.test.ts`) and `dom_adapter_sets_no_inner_html_and_evaluates_nothing` (`dom.test.ts`) lists now include the new exports and file.
    - Verification:
      - The full `bun run check` ran 2,680 tests across 208 files, and 2,672 passed.
      - Its only failures were those two lists, which then passed. `build`, `gen:check`, `typecheck`, `lint` and `format:check` pass.
    - Finding for Task 11: the helper never inerts `[data-lf-live]`, so the live regions Task 11 draws as the portal's first children stay audible under a modal opened with the helper. The browser test checks this with a hand-placed region.

- [x] Task 11: Add a surface announcement queue, and size overlay content by the surface (LF-50)
  - Acceptance Criteria:
    - Functional:
      - An implementation receives `announce(message, { priority })` (proposal: `polite` or `assertive`; message at most 256 code points; at most 8 queued, oldest dropped with a `SurfaceEvent`). Each adapter draws one visually hidden live-region pair (`[data-lf-live]`, `aria-atomic="true"`) as the first children of the surface's **portal**, not the wrapper: a modal inerts the wrapper, which would silence a region inside it (design A.4). It speaks queued messages in order, clearing between them (proposal: a 150 ms gap through `SurfaceCoreOptions.timers`) so a repeated message is spoken again. A full queue raises `{ type: "announcement-dropped", nodeId, reason: "queue-full" }` with no message text.
      - A visible toast stays a primitive the app writes; the queue is the accessible half it shares. The library ships no toast.
      - Responsive values inside the portal follow the surface wrapper's width, not the viewport. This reverses the behaviour `docs/renderer.md:636-640` documents and is a `changed` behaviour: it has a migration heading, a CHANGELOG line and regression evidence, because the declaration comparison cannot see it.
      - The mechanism (decided, design P.1–P.7): the portal drops `lf_container`; one `ResizeObserver` on the wrapper writes the matched breakpoint names to `data-lf-bp` on the portal, only when the set changes; the projection repeats the non-base responsive blocks as `:where([data-lf-ds=…][data-lf-portal][data-lf-bp~=…]) .lf_r_<prop>{…}:not(:where(.lf_query *))`, so a nested `container` inside an overlay keeps `@container` resolution. The portal's fixed, viewport-sized box does not change, so overlay positioning is unaffected. Measured in Task 1: +18,463 B raw and +1,902 B gzip on the starter sheet; this task re-measures with the real projection and holds it under the design note §14 budget.
      - Server rendering draws no portal and therefore no live regions. Regions are created when the portal mounts, and messages queued before that wait until a frame after insertion (design A.5).
    - Performance: one `ResizeObserver` per surface with a responsive tree, attribute writes only when a breakpoint boundary is crossed. The design-system sheet's byte growth stays within the design note §14 budget (≤ +24 KB raw / +2.5 KB gzip on the starter including Tasks 2–4's props); `bench/css.bench.ts` and the switching budget hold.
    - Code Quality: the queue's state is in the surface core (host-API-free data); drawing is in each adapter. `NodeContext` gains one function.
    - Security: law 4: an announcement is text an app primitive chooses to speak; it is not an intent and reaches no host. Law 2: the message is bounded and set as text content, never as markup.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`, `references/styling.md`.
    - Library Documentation to Check Before Implementation:
      - MDN ARIA live regions (`/mdn/content`): `aria-live="polite"` and `"assertive"` regions must exist in the DOM before their text changes. Look it up before implementing; the three ctx7 calls for this plan were spent in Task 1's survey.
    - Documentation Reviewed:
      - `docs/renderer.md:636-640`; `src/css/base.ts:29-31`; `src/css/style-props.ts:150-180`; `src/surface/core.ts` (`NodeContext`, `SurfaceEvent`); `src/react/renderer.tsx:218-257`; `src/dom/renderer.ts:136-159`, `:197-237`; grep found no `aria-live` or `announce` in `src/surface`, `src/react`, `src/dom` or the starter's implementations.
    - Options Considered:
      - Give the portal the wrapper's width so container queries work unchanged — rejected: the portal must stay viewport-sized for fixed positioning and backdrops.
      - Leave viewport sizing and document it — rejected by the request; it is the fallback if Task 1 finds the attribute route costs more than its budget.
      - A `toast` kind in the library — rejected: the library ships no components.
    - Chosen Approach:
      - A core queue drawn by adapters, and attribute-keyed breakpoints for portal content.
    - API Notes and Examples:
      ```tsx
      implement(Toast, ({ props, announce }) => { useEffect(() => announce(props.message, { priority: "polite" }), [props.message]); … });
      ```
    - Files to Create/Edit:
      - `src/surface/core.ts`, `src/surface/implementation.ts`, `src/react/implement.ts`, `src/react/renderer.tsx`, `src/dom/implement.ts`, `src/dom/renderer.ts`.
      - `src/css/style-props.ts`, `src/css/base.ts`, `src/css/design-system.ts`: the portal chain and the hidden-region rule.
      - `src/conformance/renderer/overlays.ts`: cases `announcement_is_spoken_once_in_order` and `overlay_responsive_values_follow_the_surface`.
      - `docs/renderer.md`; `docs/spec.md` §6.4, §11, §13; `docs/migration-0.5.md`; `docs/adopters-0.5.md`; `CHANGELOG.md`; `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `announcement_reaches_the_live_region_in_order_and_repeats_speak_again` (browser, both adapters).
    - `announcement_queue_drops_the_oldest_with_an_event_when_full`.
    - `announcement_text_is_never_parsed_as_markup`.
    - `overlay_responsive_values_follow_the_surface` (browser): a 400 px surface in a 1,400 px viewport draws the narrow value inside a dialog; fails on today's behaviour.
    - `overlay_position_is_unchanged_by_surface_width`: fails if the portal box stops covering the viewport.
    - `announcement_is_spoken_while_a_modal_is_open`: fails if a live region is inert.
    - `nested_container_in_an_overlay_keeps_container_resolution`.
  - Notes (executed 2026-12-02):
    - Announcement queue:
      - `src/surface/announce.ts` (new) holds the queue as data: at most 8, 1 to 256 code points, `polite` (default) or `assertive`. A bad message throws `RendererError`. A full queue drops the oldest and raises `announcement-dropped` (`nodeId` of the dropped message, `reason: "queue-full"`, no text).
      - `NodeContext.announce` and `SurfaceCore.speak(speaker)` are the two additions to the core (`src/surface/core.ts`); `refusedCore` gets a no-op `speak`. `AnnouncePriority` and `Speaker` are exported from `/surface`.
      - Timing through `SurfaceCoreOptions.timers`: write, clear after 150 ms, then a 150 ms gap before the next, so a repeat is spoken again. Without timers each message is written at once.
      - `src/dom/live.ts` (new, shared by both adapters) prepends the `[data-lf-live]` pair (`aria-live`, `aria-atomic="true"`) to the portal and calls `core.speak` two frames later (A.5). `/dom` draws it at `mount`; `<Surface>` in a layout effect keyed on the core and the portal, so the server draws none.
      - Finding: React Aria's modal (`ariaHideOutside`) sets `aria-hidden` on everything outside the dialog except `[data-live-announcer]` and `[data-react-aria-top-layer]` (`react-aria/dist/private/overlays/ariaHideOutside.mjs:67`). The new conformance case failed the React Aria reference dialog until the regions carried `data-live-announcer="true"`. The spec now says overlays must leave the regions audible, and the conformance case checks for `inert` and `aria-hidden`.
      - The base sheet gains the visually hidden rule for `[data-lf-live]`. Implementations receive `announce` (`ImplementationProps`, `DomNode`, the `Announce` type in `src/surface/implementation.ts`).
    - Portal breakpoints:
      - The portal's class is always `lf_surface` in both adapters (P.1: the adapters drop the class; `surfaceAttributes` is unchanged).
      - `src/dom/breakpoints.ts` (new) `observeBreakpoints(wrapper, portal, names)`: one `ResizeObserver` on the wrapper compares `contentRect.width` with the breakpoint widths and writes `data-lf-bp` only when the set changes. Deviation from P.2: the adapter has only the design system's id, so `designSystemCss` now declares each breakpoint width as `--lf-v-<name>` on the scope and the observer reads it from the wrapper's computed style (rem converted with the root font size, not the 16px shortcut `breakpoints()` uses for ordering). It is re-created when the scope changes; it starts from the attribute already written, so a design-system switch writes nothing unless the set changes (the proof switch test still counts zero mutations).
      - `responsiveRules(dsAttr, breakpoints)` now emits the portal copy after the `@container` blocks. Deviation from P.3: the plain per-rule form cost 29.6 KB raw over the §14 baseline, above the 24 KB budget, because the 100-byte prelude repeated on 98 rules. Each breakpoint's copy is one nested block instead: `:where([data-lf-ds=…][data-lf-portal][data-lf-bp~="bp.sm"]) :not(:where(.lf_query *)){&.lf_r_padding{…}…}`. `&` adds no specificity, so every rule keeps one class. CSS nesting (Baseline December 2023) is added to the platform floor in spec §6.4 and `docs/styling.md`.
      - Measured with the real projection: Task 11 adds 15,213 B raw and 530 B gzip to the starter sheet (`starter.ui@2`); against the §14 baseline (205,811 / 10,163) the sheet is 226,013 / 11,251, +20,202 raw and +1,088 gzip with Tasks 2–4, within ≤ +24 KB / +2.5 KB. The proof sheets grow to 172,711 (certified) and 184,549 (rack) bytes; their hashes in `css-design-system.test.ts` are updated, and the selector-specificity test reads `:not(:where())` and a leading `&` as zero.
    - Behaviour change (registered `changed` on `./css designSystemCss`, migration heading "Overlay responsive values follow the surface", behaviour test `overlay_responsive_values_follow_the_surface`). `react-browser.test.tsx`'s `portal_takes_no_grid_track_and_overlay_responsive_value_tracks_viewport` asserted the old behaviour and became `…_tracks_the_surface`: 4px at a 300px surface, 16px at 1,000px, and unchanged when only the viewport shrinks.
    - Tests:
      - `src/__tests__/surface-announce.test.ts` (unit): order and clearing, `announcement_queue_drops_the_oldest_with_an_event_when_full`, bounds and priority, stop-and-resume, no timers.
      - `src/__tests__/surface-live-browser.test.ts` (client `fixtures/surface-live-client.tsx`, both adapters, passes in Chromium, Firefox and WebKit): `announcement_reaches_the_live_region_in_order_and_repeats_speak_again`, `announcement_text_is_never_parsed_as_markup`, `announcement_is_spoken_while_a_modal_is_open`, `overlay_responsive_values_follow_the_surface` (400px surface in a 1,400px viewport; then 800, 300 and 500px), `overlay_position_is_unchanged_by_surface_width`, `nested_container_in_an_overlay_keeps_container_resolution` and `breakpoint_observer_and_live_regions_leave_with_the_surface`.
      - Conformance (`src/conformance/renderer/overlays.ts`): `announcement_is_spoken_once_in_order` (regions not inert or `aria-hidden` under each open overlay fixture; three announcements heard in order) and `overlay_responsive_values_follow_the_surface` (the portal stays a fixed, viewport-sized box, is no query container, and names the breakpoints the wrapper reaches). Both pages gain `announce(message, priority?)` on `window.liveframeConformance`; the DOM page's `structure()` leaves out the live regions, which are the library's, not the tree's.
      - Updated for the new behaviour: `dom.test.ts` (file list), `react-surface.test.tsx` (`lf_container` on the wrapper only), `dom-browser.test.ts` (the portal's non-region children), `react-browser.test.tsx` (scope sibling check by attribute, hydration container count), the suite name lists in both conformance browser tests.
    - Docs and register: `docs/renderer.md` (a "Overlay responsive values follow the surface" subsection replacing the viewport paragraph, an "Announcements" section, `announce` in both props tables and the adapter rules); `docs/spec.md` §6.4 (portal breakpoints, nesting in the floor), §11 (`announce`, the portal text, an Announcements bullet, the observability list, `/dom`'s node), §13 (the two cases); `docs/styling.md`; `docs/migration-0.5.md` (the heading plan 049 needs); `docs/adopters-0.5.md` LF-50 row; `CHANGELOG.md`; `register-0.5.0.json` (`NodeContext`, `SurfaceCore`, `DomNode` widened; `AnnouncePriority`, `Speaker` added; `SurfaceEvent`, `SurfaceCoreOptions`, `ImplementationProps` reasons extended; `designSystemCss` changed); the `liveframe-execution` renderer reference.
    - Verification:
      - `bun run check` ran 2,694 tests across 210 files on a loaded machine (2,466 s). 2,687 passed. `spec_paragraphs_stay_short` failed on the new Announcements bullet, which was split in two and then passed. The other six were timeouts or knock-on failures from them; each passes on its own, and so do `proof/tests/host.test.ts` and `proof/tests/conformance.test.ts` as whole files. `build`, `gen:check`, `typecheck`, `lint` and `format:check` pass.
      - Both conformance browser files pass in full except one load-timed run of `overlay_exit_finishes_before_unmount`, which passes twice on its own.
      - Switch budget: `bench/css.bench.ts` misses 16.67 ms on this machine at `HEAD` too (17.7 ms; a CPU row at 60 ms against 50 ms). Three runs each of `proof/tests/switch.test.ts`: `HEAD` max 7.4–8.4 ms (agent-home) and 4.9–18.7 ms (git-status); this task 6.8–9.7 ms and 3.6–5.1 ms. No regression; Task 13's sweep records the rows on a quiet machine.

- [x] Task 12: Evaluate drawing layout without inline style attributes (backlog "Evaluate an atomic-class route for strict style CSP")
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/048-strict-csp-evaluation.md` compares today's inline output with at least two class-and-sheet routes for scalar and responsive style props, on the 679-node agent-home tree and one tree at the 5,000-node cap: markup and sheet bytes, determinism across runs, cacheability across revisions, server-render cost, client apply cost and the behaviour of a one-node patch.
      - A browser test under `Content-Security-Policy: style-src 'self' 'nonce-…'` with no `style-src-attr` records exactly what is blocked today: server-rendered `style` attributes, React's and `/dom`'s client-side style writes, and the responsive custom properties. The evaluation does not assume the answer.
      - Each route keeps colour authority and the injection tests: a class is derived from a validated value, never from author text.
      - The file ends with a recommendation (build, with a proposed API and release; or do not build, with the reason) and the owner's answer. If the answer is build, the work is a new backlog entry or a later plan, not this plan. The backlog entry records the result.
    - Performance: the evaluation is the measurement. Its benches live in `bench/`, not in `bun run check`.
    - Code Quality: prototype code stays under `bench/` or the scratch evidence script; nothing is exported and `src/css/` is unchanged.
    - Security: the evaluation states whether a strict policy is reachable with every law intact, and that the current requirement (`style-src-attr 'unsafe-inline'`, `docs/styling.md:97-99`) lets a host-page injection set inline styles, which is the risk the stricter policy removes.
  - Approach:
    - Skills to Use:
      - `investigate-first` — measure before proposing an API.
      - `liveframe-execution` — `references/styling.md`.
    - Library Documentation to Check Before Implementation:
      - MDN `Content-Security-Policy: style-src-attr` and `style-src-elem`, and constructable stylesheets (`adoptedStyleSheets`): look up which style writes each directive governs before writing the browser test.
    - Documentation Reviewed:
      - `plans/backlog.md` "Evaluate an atomic-class route for strict style CSP" (P3, plan 007 F4); `docs/styling.md:94-99`; `docs/spec.md:558`; `src/css/style-props.ts:113-148` (`styleDeclarations` returns `style` and `classes`).
    - Options Considered:
      - Build an atomic-class projection now — rejected: the backlog entry asks for a comparison first, and the roadmap adds an optimisation only when a measurement calls for it.
      - Close the item as "not needed" — rejected: an adopter's CSP cannot be tightened while the requirement stands.
    - Chosen Approach:
      - A measured evaluation with a recorded recommendation.
    - API Notes and Examples:
      ```bash
      bun --conditions liveframe:source bench/css-csp.bench.ts
      ```
    - Files to Create/Edit:
      - `plans/evidence/048-strict-csp-evaluation.md`: new.
      - `bench/css-csp.bench.ts`, `bench/css-csp-client.tsx`: new, not added to `bun run bench` unless the recommendation is to build.
      - `src/__tests__/css-csp-browser.test.ts`: the policy test, asserting what is blocked today.
      - `docs/styling.md`: one sentence correcting or confirming what the policy blocks, if the test shows the current wording is imprecise.
  - Test Cases to Write:
    - `strict_style_csp_blocks_exactly_the_recorded_writes` (browser): fails if a later change alters what a strict policy blocks without the evaluation being updated.
  - Notes (executed 2026-12-03):
    - `plans/evidence/048-strict-csp-evaluation.md` holds the evaluation. `src/__tests__/css-csp-browser.test.ts` (fixture `src/__tests__/fixtures/css-csp-client.tsx`) records the policy behaviour in Chromium, WebKit and Firefox. `bench/css-csp.bench.ts` with `bench/css-csp-client.tsx` measures the routes; neither is in `bun run bench`. `src/css/` is unchanged and nothing is exported.
    - What the policy blocks: only attribute writes. Server-rendered `style` attributes are blocked, and `hydrateRoot` never reapplies them; a later revision writes only the properties it changes. React's client style writes, `/dom`'s `element.style.setProperty` (responsive `--lf-r-*` included), nonced sheets, `insertRule` and adopted constructed sheets all apply. `style.cssText` also applies in all three engines, although MDN lists it as blocked. A browser-rendered surface therefore runs under the strict policy today.
    - `docs/styling.md` now says that server-rendered layout needs `style-src-attr 'unsafe-inline'` and that browser-only surfaces do not. Spec §6.4's sentence ("Inline style attributes require …") stays accurate and is unchanged.
    - Routes on agent-home and at 5,000 nodes: atomic classes keep every law, shrink gzipped bytes at 5,000 nodes (9.9 KB against 16.9 KB inline), share one sheet across the proof trees (143 atoms, 8,070 B), and mount 1.1–3× faster than inline; per-node rules are ruled out by their patch cost. Computed styles match inline in every engine.
    - Recommendation: do not build now; build the atomic route (evidence §4) when a server-rendering adopter needs the policy. Owner's answer (2026-12-03): **build**. Per this task's criteria the work is not in this plan: the backlog entry is renamed "Build the atomic-class route for strict style CSP" and left open for a later plan, as an additive minor release whose first task decides evidence §4's obligations and API.

- [x] Task 12a: Close the impact-analysis findings F1–F6, F9 and F10
  - Acceptance Criteria:
    - Functional: each `execute` finding of `plans/evidence/048-impact-analysis.md` is closed as its row says: the CHANGELOG, the design note's "As shipped" record, the skill references, `docs/conformance.md`, `docs/renderer.md`, the A2UI README, the `starter.ui@1` wording, plans 049 and 052, and the demo host's generated widget types.
    - Performance: n/a. No code changes; generated files only.
    - Code Quality: every plan 048 register entry's symbol appears in the CHANGELOG; `bun run demo:test` passes its `liveframe gen --check` step.
    - Security: n/a. No validation, projection or renderer code changes.
  - Approach:
    - Skills to Use:
      - `karpathy-guidelines` — surgical documentation edits only.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - The impact analysis; Tasks 2–12's notes.
    - Options Considered:
      - Fold the fixes into Task 13's commit — rejected: the skill keeps executed findings in their own task, as plan 047's Task 9a did.
    - Chosen Approach:
      - One pass over the listed files, plus regenerating the five demo widget types with the checkout's `liveframe gen`.
    - API Notes and Examples:
      ```bash
      cd examples/demo-host && bun ../../src/cli/liveframe.ts gen catalog.json --out widgets/<name>/ui.gen.ts
      ```
    - Files to Create/Edit:
      - `CHANGELOG.md`; `plans/evidence/048-styling-and-overlay-design.md`; `.agents/skills/liveframe-execution/references/{styling,formats,sdk,architecture,renderer}.md`; `docs/conformance.md`; `docs/renderer.md`; `docs/spec.md` §13; `docs/adopters-0.5.md`; `packages/starter/README.md`; `packages/a2ui/README.md`; `plans/049-…`; `plans/052-…`; `examples/demo-host/widgets/{cards,hello,queue,summary,welcome}/ui.gen.ts`.
  - Test Cases to Write:
    - none new. The existing doc tests (`docs-links`, `docs-wording`, `docs-spec-structure`, `migration-guide`, `api-stability`, the guide tests) and `demo:test` cover the edits.
  - Notes (executed 2026-12-03):
    - F1: six CHANGELOG Added lines: the layout props, declared layers and densities, gradients and `alternate`, named motions, compound overlays, and the starter's pinned column. The overlay and announcement lines now name `OverlayOptions`, `OverlayHandle`, `AnnouncePriority` and `Speaker`. A script over both registers finds every plan 048 symbol named.
    - F2: design note §19 "As shipped": L.6, R.1, the overlay API, O.4, A.3, P.2, P.3, the §14 result and Task 12.
    - F3: the skill references now list the thirteen states, the paint and motion data, compound and density overlays, the layout props, `extensionVar`, portal breakpoints, the vocabulary's `layers`/`densities`/`icons`, the `src/dom/` helper files, `openOverlay` and `density`, and the demo's generated files.
    - F4: `docs/conformance.md` states the icon-example need, the `alternate` exemption, the audible live regions and the non-container portal.
    - F5: `docs/renderer.md` names `disposeOverlays`; the A2UI README says how to map `Icon` onto an app's declared icon set.
    - F6: "unchanged" became "keeps every prop type" (spec §13, CHANGELOG, starter README, adopter notes), or "declares no parents" / "keeps its icon-name pattern" where the sentence is about a narrowing. The register's historical reasons are left as written.
    - F9: plan 049 gains a handoff (Task 10's rows, Task 8's security review, the `@1` wording) and its Task 8 security list cites it. Plan 052 gains a handoff with the delivered helper API, and its example reads `node.announce`.
    - F10: the five demo `widgets/*/ui.gen.ts` regenerated (`_Basis`); `bun run demo:test` passed (108 tests).
    - While editing the backlog for Task 13, Task 12's leftover What/Why lines on "Build the atomic-class route for strict style CSP" were replaced by one current Why.

- [x] Task 13: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional: `plans/evidence/048-impact-analysis.md` records each of the twelve impact areas, or `None — <reason>`. Findings go to the owner in one table with a recommended disposition; `execute` findings become tasks above this one, `backlog` findings go to `plans/backlog.md` and Further Actions.
    - Performance: the sweep lists `bench/css.bench.ts`, `bench/validator.bench.ts`, `bench/motion.bench.ts` and `bench/dom.bench.ts` rows before and after, and the sheet byte totals for the starter and proof systems.
    - Code Quality: the sweep checks that every register entry has a changelog line, every break has a migration heading and an adopter checklist, that §6.4's exclusion list matches what shipped, and that no existing corpus expectation changed.
    - Security: the sweep states, per addition, the law it touches and the rejection or injection test that holds it, and confirms `portability.test.ts` still covers `/surface`.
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
      - One sweep after Task 12, including the starter, the demo host, the A2UI converter's mapping and the `liveframe-execution` skill references for styling and the renderer.
    - API Notes and Examples:
      ```bash
      bun run check && bun run bench && bun run demo:test && bun run guide:test
      ```
    - Files to Create/Edit:
      - `plans/evidence/048-impact-analysis.md`; `plans/backlog.md`; `roadmap.md` §3; this plan's Compromises Made and Further Actions.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-12-03):
    - `plans/evidence/048-impact-analysis.md` records the twelve areas, the LF-45/50/51 acceptance table, the law and test for each addition, the code-quality sweep, sheet bytes and before/after bench rows against `f8226cc`, and ten findings.
    - Code-quality sweep: every break has its heading and adopter checklist; §6.4's exclusion list matches what shipped; the corpus has 99 additions and no modified, deleted or renamed file; `portability.test.ts` scans all of `src/surface/`. Seven register symbols and Tasks 2–8 had no CHANGELOG line (F1).
    - Sheets: starter 205,811 → 226,013 B (+1,088 B gzip), certified 152,457 → 172,711 B, rack 164,425 → 184,549 B, all inside design §14.
    - Benches: three interleaved rounds per side at load 7–19, so the rows show direction only. Validator per-node CPU is within about 5%; its absolute gates miss on both sides. Motion and `/dom` are unchanged. The new keyframe and overlay rows are within budget. The CSS switch maxima rose in two loaded head runs (`starter` 24.2 ms once) and matched the base in the quietest (F8).
    - Dispositions, approved by the owner on 2026-12-03 ("As recommended"): F1–F6 and F9 executed in Task 12a; F7 backlogged P3 ("Let previews and captures switch density"); F8 folded into "Re-run the full benchmark suite on a quiet host", with plan 049's handoff naming the rows. F10 (stale demo `ui.gen.ts`, which broke `demo:test`) came up while verifying, after the owner's answer. It restores a release gate this plan broke, so it was executed in Task 12a under the same rule and reported.
    - Verification: `bun run check` passed at `970c1c9`. After Task 12a it passed through format; under load, `proof/tests/preview-capture.test.ts` timed out in the full run, and it and `host.test.ts` then passed on their own. The doc tests, `demo:test` and `guide:test` pass. `release:gate` fails only at the known MCP step (plan 045 F11, backlogged for plan 049).
    - Plans 049 and 052 were amended in the working tree (F9). They are untracked files the owner has not yet committed, so this task's commit leaves them out.

## Verification (whole plan)

- `bun run check`
- `bun run bench`
- `bun test --conditions liveframe:source ./src/__tests__/css-style-props.test.ts ./src/__tests__/css-design-system.test.ts ./src/__tests__/design-system.test.ts ./src/__tests__/variant-axes.test.tsx ./src/__tests__/vocabulary.test.ts ./src/__tests__/conformance-design-system.test.ts ./src/__tests__/conformance-catalog.test.ts ./src/__tests__/portability.test.ts`
- `bun test --conditions liveframe:source ./src/__tests__/css-browser.test.ts ./src/__tests__/dom-overlay-browser.test.ts ./src/__tests__/conformance-renderer-browser.test.tsx ./src/__tests__/conformance-dom-browser.test.ts ./packages/starter/src/__tests__/content-browser.test.ts`
- `LIVEFRAME_BROWSER=webkit bun run test` and `LIVEFRAME_BROWSER=firefox bun run test`
- `bun run demo:test` and `bun run guide:test`
- `bun run release:gate`

## Compromises Made

- **Every responsive design-system sheet carries a portal copy of its breakpoint blocks** (Task 11). The starter sheet grew 205,811 → 226,013 B (+1,088 B gzip), the proof sheets by about 20 KB raw each, inside design §14's budget. The owner chose this attribute route at its measured cost in Task 1.
- **The element and template schemas give `layer` no `enum`** (design L.6 as shipped). No style prop has a value schema there. The TS types, the digest and the validator narrow it.
- **`alternate` follows DOM position.** A windowed collection must start its drawn window at an even index and draw no leading spacer sibling (design Z.3; plan 051 inherits it).
- **Server-rendered layout still needs `style-src-attr 'unsafe-inline'`** (Task 12). Browser-rendered surfaces run under a strict policy today. The owner chose to build the atomic route, and a later plan does it.
- **The benches ran on a loaded host** (Task 13 F8). Three interleaved samples per side at load 7–19 show direction only. The switch maxima rose in two loaded head runs, and the quiet-host proof stays with plan 049 Task 10.

## Further Actions

- **Build the atomic-class route for strict style CSP** (P2, backlog): the owner's answer to Task 12; an additive minor release whose first task decides evidence §4's obligations and API.
- **Let previews and captures switch density** (P3, backlog; F7): add a density axis to `<Preview>`, `createPreview` and capture, so a compact density can be seen before a host ships it.
- **Re-run the full benchmark suite on a quiet host** (existing entry, updated; F8): record plan 048's validator, switch, keyframe and overlay rows, and settle whether the portal copy costs anything on a switch.
