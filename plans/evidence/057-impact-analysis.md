# Plan 057 impact analysis: client renderer cost and memory

Swept on 2026-12-20 after Tasks 1 to 10. Tasks 10a and 10b executed findings F1 and F2. The sweep covers what the plan changed at runtime:
- `src/css/surface.ts`: the responsive memo and `noteResponsive`.
- `src/surface/core.ts`: the shared frozen empty values, the per-catalog slot classes, the one `records` table, the in-place prefix in `drawnItems` and `subtreeOf`, and Task 10b's shared `emit` and `resource`.
- `src/surface/share.ts` (`shareNode`).
- `src/react/renderer.tsx`: `Node` removed.
- `src/dom/motion.ts`: the motion question first, and the mark after a frame.
- `src/dom/focus.ts` and `src/dom/overlay.ts`: the bounded focus snapshot.
- `src/dom/renderer.ts` (`cssStyle`).
- `src/validate/structure.ts` and `tree.ts` (`isKeyPath`), and `src/validate/patch.ts` and `patched.ts` (`inPlacePrefix`).

It also covers the two new bench stages, the starter, the demo host and the conformance pages. "Before" is `5f1b717` (plan 049 Task 14, the tree Task 1 measured). "After" is Task 10b. Nothing is released: plan 056 publishes 0.5.0.

## Twelve impact areas

| Area | Impact and evidence |
|---|---|
| 1. Spec | Three sentences of §11 changed meaning, each in its task. Task 6: "Motion" reads `--lf-motion` before the first commit that changes the drawn tree, and without motion and with nothing exiting compares no trees. Task 7: the mark is set in a frame callback once a frame that followed no commit has styled the tree, reading no style, and no tree drawn before it animates in. Task 9b: "The focus snapshot is bounded" gives the 32 candidates per side and the fallback through the nearest surviving ancestor. Every other task is an optimisation with no change of meaning: §6.3, §6.4 and §10 still describe what ships. `docs-spec-structure` passes, including `spec_paragraphs_stay_short`. |
| 2. Public API and formats | None. No export, subpath, format field or schema changed, and `register-0.5.0.json` has no plan 057 entry (rule 6). The internal names (`noteResponsive`, `hasResponsiveStyle`, `inPlacePrefix`, `isKeyPath`, `NEAR`, `FocusSnapshot`) are not exported from any subpath; `api-stability.test.ts` passes. Two observable changes are identity and timing, not shape: the shared frozen empty `style` and `events` (Task 3; Task 10b adds a shared `emit` and `resource` of the same kind), and the mark's timing (Task 7). Each has a CHANGELOG line and a migration bullet under "Other changes to check". So does Task 5's dev-build freeze of an item, added by Task 10a (F1). |
| 3. Four laws | See "Laws per task" below. Law 2: no arrival check was removed. The validator diff swaps the `keyPath` regular expression for an equivalent in-place test, and lets `validatePatched` skip only base child objects that an application kept at the same position. Law 3: `styleDeclarations` still runs for every node that carries `style`. Laws 1 and 4: untouched. Task 10b's shared `emit` raises nothing, as the per-node one did for a node without events. |
| 4. Validation | Every tree the validator accepted or rejected before, it accepts or rejects now, with identical errors. `validator_errors_match_the_parent_commit_for_a_seeded_stream_of_broken_trees` compares 375 errors against `fixtures/broken-ids-baseline.json` captured at `f0112ec`. `is_key_path_matches_the_grammar_for_a_seeded_stream_of_ids` checks 20,000 ids against the kept regular expression. The corpus, `tree-rule-parity`, the `validatePatched` differential and the fuzzed stream all pass unchanged. A copy of a tree made outside `applyPatch` finds no prefix record and gets the whole walk (`a_copy_of_the_result_finds_no_prefix`). |
| 5. Styling | The scope class `lf_container` is computed as before, now once per accepted tree. The core notes the answer as it reads subtrees, and `surfaceAttributes` walks a tree only when the core did not accept it. `an_equal_copy_of_a_tree_gets_its_own_answer`, `a_responsive_value_under_a_hidden_node_still_counts`, and the add and remove cases in both adapters hold it. Slot class strings are cached per catalog object, and `slot_returns_the_same_classes_as_before_for_every_kind_variant_and_axis` pins every combination of the axes catalog. `docs/renderer.md` § "What a surface costs" says to pass one catalog object. Motion projection is unchanged; only when the adapter reads it changed (area 1). |
| 6. Interaction tiers | None in meaning. Local writes, `setState` and actions take the same path. Task 10b's shared `emit` serves only nodes with no `events`, whose own `emit` returned before any check. The surface-core, local-bindings, local-membership and renderer suites pass unchanged. |
| 7. Performance | See "Before and after" below. Every budget of the 13 verification stages passed on this sweep's run. The `wall` and `ratio` budgets were read at load 4 to 28, not under plan 049's quiet rule (F3, carried to plan 056). |
| 8. Portability | The core changes (`src/css/surface.ts`, `src/surface/`, `src/validate/`) import no host API. `portability.test.ts` passes. `requestAnimationFrame` and DOM walking stay in `src/dom/`, which `/react` and `/dom` import. A surface without frames (the server, a detached document) is marked at once (`server_and_detached_documents_are_marked_at_once`). The motion and focus suites pass in Chromium, Firefox and WebKit (Tasks 7, 8 and 9b). Task 9 changed no engine-specific code: one path serves V8 and JavaScriptCore, and both gained (0.86–0.91×). |
| 9. Agent authoring | None. No generated type, schema, digest or MCP tool changed, and every validator error keeps its kind, pointer and text (area 4). |
| 10. Docs and examples | Done in Task 10: `docs/model.md` "What a surface costs in the browser" (copied from the stage's `--out` record), `docs/renderer.md` "What a surface costs", and `docs/adopters-0.5.md` § "Client cost", one row per task. Done in Tasks 3, 6, 7 and 9b: `docs/spec.md` §11, `docs/renderer.md` and `docs/styling.md` on motion, read-only props and the bounded snapshot. The sweep found two gaps (F1), executed in Task 10a. The CHANGELOG had no line for Task 5's observable change, and the renderer skill reference stated none of the plan's invariants. Task 10b adds its row to the "Client cost" table. Examples: the starter and the demo host need no change (area 12). |
| 11. Conformance | None. `git diff 5f1b717 HEAD -- conformance/ src/conformance/` is empty: no corpus case, hash vector, runner fixture or suite case changed. The one file under `conformance/` that existed before plan 050 and changed since, `conformance/runner/fixtures.json` (+244 lines), is plan 054 Task 5's, recorded in its impact analysis. The renderer suites test an app's implementations through the library's adapters. Focus continuity, the motion mark and the bounded snapshot are adapter duties, tested by `dom-browser`, `react-browser` and the two motion browser suites in three engines. The existing backlog item "Add a motion case to the renderer conformance suites" gains Task 7's timing (F4). |
| 12. Reference hosts | Synapta: long operator lists and several surfaces on one page gain every row below, with nothing to change, unless an implementation assigns into `style` or `events`, or a test reads `data-lf-motion` synchronously after mount. Both are named in the migration guide. Clay: a streamed agent surface gains Task 9a's prefix skip (`streamE2e.4003.everyChange` 759.7 → 381 ms CPU). `@arnilo/liveframe-starter`: its `/dom` implementations read `node.style` through `applyStyle`, which writes only the element's own `style`. Its React implementations pass `node.style` to React, and none reads `data-lf-motion`; every cache it keeps is keyed by `Element`, never by a context value that is now shared. Task 5 fixed a race in its selection browser fixture. The demo host: no implementation of its own touches these; `demo:test` and `guide:test` pass. `@arnilo/liveframe-a2ui`: unaffected. `@arnilo/liveframe-runner-quickjs` validates through `validatorFor`, so it gains Task 9's id check. No gap for either host. Plans 051 to 053 gave each context `keys`, `drag`, `drop`, `resource`, `upload` and `view` before Task 1 measured. None was added since, and Task 10b shares `resource` for a kind without a handle prop (F2). |

## Laws per task

| Task | Law | What could go wrong | Test that holds it |
|---|---|---|---|
| 2 responsive memo | 2 | A copied or forged tree gets a cached answer | `an_equal_copy_of_a_tree_gets_its_own_answer`, `surface_attributes_walks_a_tree_once` |
| 3 shared values, slot cache | 3, 2 | A styled node skips its projection check; a cached class answers an undeclared slot | `an_invalid_style_value_still_throws_at_the_projection`, `undeclared_slot_throws`, `slot_returns_the_same_classes_as_before_for_every_kind_variant_and_axis` |
| 4 one record per node | 2 | The responsive note is written for a tree the core did not accept, or goes stale after a patch | `accepting_a_patched_tree_visits_only_the_touched_path`, `a_patch_that_adds_the_first_responsive_value_adds_the_container_class`, `a_patch_that_removes_the_last_one_drops_it`, `a_failed_node_still_blocks_reuse_of_its_ancestors` |
| 5 no pass-through | 2 | A throwing implementation is no longer contained at its node | `throwing_implementation_falls_back_at_that_node`, `implementation_failed_event_names_node`, `an_implementation_mounts_directly_under_its_boundary` |
| 6 motion question first | none | — | `a_design_system_without_motion_diffs_nothing_on_an_update`, the motion browser suites |
| 7 mark after a frame | none | — | `first_tree_plays_no_enter`, `the_first_commit_reads_no_computed_style`, `an_unmount_before_the_mark_sets_nothing` |
| 8, 9b focus snapshot | none (scope) | A candidate from the host page or a nested surface receives focus | `the_snapshot_equals_the_position_compare_for_every_focus_place` (a nested surface's button filtered out), `a_removal_past_the_kept_candidates_moves_focus_into_the_nearest_surviving_ancestor` |
| 9 `isKeyPath` | 2 | An id the grammar refuses is accepted | `is_key_path_matches_the_grammar_for_a_seeded_stream_of_ids`, `validator_errors_match_the_parent_commit_for_a_seeded_stream_of_broken_trees`, corpus |
| 9a in-place prefix | 2 | A base child placed twice, or an equal copy inside the prefix, is trusted | `a_base_child_inserted_again_after_itself_is_placed_twice`, `a_child_replaced_inside_the_prefix_ends_it` (both sets of passes), the differential and fuzz tests |
| 10b shared `emit`, `resource` | 4, 2 | A node without events raises an intent; a reader is made for an undeclared prop | `a_node_without_events_or_handles_shares_emit_and_resource` |

No arrival check and no style check was removed: the diff of `src/validate/` deletes only the regular expression `isKeyPath` replaces and the loops that now start after the prefix, and `context()` still calls `styleDeclarations` for every node with `style`.

## Code-quality sweep

- **One per-node table.** The core holds one `WeakMap<UiNode, NodeRecord>` (`records`, `src/surface/core.ts`), where it held three (`entries`, `compiled`, `subtrees`). The `failed` `WeakSet<UiNode>` predates the plan and holds only nodes that failed. Task 9a's two `WeakMap`s in `src/validate/patch.ts` are keyed by children arrays and their source numbers, not by node.
- **`Node` is gone.** `src/react/renderer.tsx` keeps `Boundary`, `PortalNode` and `SlotNode`. `an_implementation_mounts_directly_under_its_boundary` fails if a pass-through returns.
- **Conformance.** No file under `conformance/` changed in this plan (area 11).
- **Register.** No entry: no declaration changed.
- **Tests and fixtures.** The tests added are listed per task in the plan. `packages/starter/src/__tests__/browser-fixtures.ts` gained a retry for a pre-existing race (Task 5). `src/__tests__/fixtures/broken-ids-baseline.json` is a golden from `f0112ec`.

## Before and after

Host: AMD Ryzen 9 PRO 7940HS, 16 logical CPUs, Bun 1.4.5, Chromium 156.0.8078.4, Playwright 1.64.1, React 19.3.1 production. "Task 1" is the baseline at load 30 to 61, and "Closing" is Task 10's record at load 2.4 to 3. "Sweep" is this task's run of the verification stages. It ran at load 4 at the start and up to 28 by `surface-cost`, from another project, so it does not meet plan 049's quiet rule. Its `wall` rows are read beside the closing record, not instead of it. Every stage passed: a `wall` miss under load is judged by the gate rule, not counted (two misses, named below).

```bash
bun run bench --only surface-core,surface-cost,patched,selection,streaming,streaming-production,stream-e2e,motion,motion-production,dom,dom-production,page,validator
```

| Row | Task 1 | Closing (Task 10) | Sweep | Budget |
|---|---:|---:|---:|---|
| First context build, CPU µs per node, 675 / 4,994 | 1.318–2.106 / 1.189–1.642 | 0.662 / 0.484 | 1.267 / 0.794 (load 5–19) | 1.6, `cpu` (pass) |
| `slot("root")`, CPU µs per call, 675 / 4,994 | 0.154–0.302 / 0.191–0.301 | 0.0076 / 0.0104 | 0.0141 / 0.0149 | 0.06, `cpu` (pass) |
| Core heap per node, 675 / 4,994 | 1,409 / 1,428 B | 991 / 994 B | 991 / 994 B | 1,150 B, `count` (pass) |
| `<Surface>` heap per node, 675 / 4,994 | 2,848 / 2,563 B | 2,415 / 2,142 B | 2,414 / 2,145 B | 2,700 B, `count` (pass) |
| `/dom` heap per node, 675 / 4,994 | 1,394 / 1,288 B | 1,304 / 1,177 B | 1,305 / 1,177 B | 1,450 B, `count` (pass) |
| `<Surface>` cap mount, style and layout | 229.6 ms | 84.0 ms | 83.7 ms (load 28) | 170 ms, `wall` (pass) |
| `<Surface>` cap one-row update | 5.4 ms | 1.7 ms | 2.5 ms | 4 ms, `wall` (pass) |
| `<Surface>` cap update, focus inside | 18.0 ms | 1.8 ms | 2.4 ms | 4 ms, `wall` (pass) |
| Mount / update / heap ratio, `<Surface>` cap | 2.29× / 3.00× / 3.10× | 1.69× / 1.42× / 2.60× | 1.23× / 1.92× / 2.60× | 3× / 4× / 3×, `ratio` (pass) |
| `validateTree` in Chromium, µs per node, agent-home / cap | 3.777 / 2.395 | 1.425 / 1.215 | 1.670 / 1.422 | 3, `wall` (pass) |
| `validateTree` in Bun, agent-home (`validator` stage) | 2.1–3.4 (load 14) | 1.300 | 1.338 | 1.5, `wall` (pass); `core-queue.large` read 1.707 against 1.5, a `wall` miss under load |
| `streamE2e.4003.everyChange.cpuMs` | 759.7 ms | 306.2 ms | 381.2 ms | 500, `cpu` (pass) |
| `focus.host5000.diffMs`, production | 1.800 ms | 0.200 ms | 0.500 ms | 0.5, `wall` (pass, at the limit) |
| `motion.chromium.keyframeCommitAddedMs`, production | 1.6 ms (Task 7) | 1.5 ms | 2.5 ms | 2, `wall`: missed under load |

**Plan 050 Task 9's rows** (the one-row update shares them):

| Row | Plan 050 after Task 9 (load 15–37) | Sweep |
|---|---:|---:|
| `patched.accept4900.cpuMs` | 0.465 ms | 0.163 ms (budget 0.75, `cpu`; Task 9a 0.759×) |
| `applyPatch.chain100at4900.cpuMs` | 8.0 ms | 3.45 ms |
| `applyPatch.ops200rows5000.cpuMs` (chained) | 1.32–2.59 ms | 0.743 ms (budget 2) |
| `applyPatch.ops200rows5000.sameBaseCpuMs` | 4.6 ms | 1.362 ms (recorded) |

**Proved on a qualifying host:** none of the `wall` or `ratio` budgets. The host never met plan 049's quiet rule in this plan: another project held 1.2 to 2 cores at the quietest. The `cpu` and `count` budgets are enforced on any host and passed. The two `wall` misses (the keyframe commit at 2.5 ms and the validator's `core-queue.large`) came at load 16 to 28. Both passed on the closing record at load 3, so they go with the rest to plan 056's hosted run (F3).

**Task 10b** (F2): see its notes in the plan, and the rows after it in [the baseline](057-baseline.md#after-task-10b-2026-12-20).

## Findings and dispositions

| ID | Finding | Recommended | Disposition |
|---|---|---|---|
| F1 | Docs: `CHANGELOG.md` § 0.5.0 had no line for Task 5's observable change (one component fewer per node; a development build freezes the item a parent reads from `items`). The renderer skill reference stated none of the plan's invariants (one per-node record, shared frozen values, the responsive memo, the in-place prefix, the mark's timing, the bounded snapshot), so a later plan could add a per-node table unknowingly. | execute | Executed in Task 10a. |
| F2 | The `<Surface>` heap ratio did not improve on the audit's (2.60× against 2.5×). Besides the per-node `Boundary` that §11 keeps, every context allocated `slot`, `emit`, `announce`, `resource` and `upload` closures, even where `emit` could do nothing (a node without events) and `resource` could only refuse (a kind without a handle prop). | backlog P4 | Owner chose execute; done in Task 10b. |
| F3 | The `wall` and `ratio` budgets of `surface-core` and `surface-cost`, and the rows handed to Task 10, were never read under plan 049's quiet rule. This sweep missed two `wall` rows at load 16 to 28. | carry to plan 056 | Carried: plan 056's hosted bench record covers plan 057 (handoff in this plan). |
| F4 | The backlog's "Add a motion case to the renderer conformance suites" predates Task 7. A case must now wait for the mark, which arrives a frame after the first tree is styled. | update backlog | Updated. |
| F5 | Full `bun run check` runs in Tasks 2 to 9a failed browser and timing tests under load 8 to 74 (closed browsers, `stream_patch_matches_diff_trees_in_effect`, one `conformance-dom-browser` slot case). Each passed alone, and the parent failed the same way. This sweep's full run passed at load 4 to 11. | update backlog | Updated: "Stop browser and timing tests timing out under load in `bun run check`". |

The owner gave the dispositions on 2026-12-20: F1 execute. F2 execute (recommended backlog). F3 carry to plan 056's hosted run. F4 and F5 update the existing entries.

## Carried to later plans

- **Plan 056 (Release 0.5.0):** prove the `wall` and `ratio` budgets of `bench/surface-core.bench.ts` and `bench/surface-cost.bench.ts` on its quiet hosted runner. Read there too `motion.chromium.keyframeCommitAddedMs` (Task 7's finding; the alternative is to read the motion question in the mark's frame callback), `focus.host5000.diffMs` and `streamE2e.4003.everyChange.cpuMs`. Its impact sweep covers plan 057 as it covers plans 050 to 055.

## Verification

- `bun run check`: 3,422 pass, 6 skip, 0 fail across 251 files in 54 minutes, at load 4 to 11, on `05e152e` (Task 10). Tasks 10a and 10b ran `check:static` and their tests; see their notes.
- The bench stages above: every stage passed.
- `bun run demo:test` at load 24: 157 pass, 1 fail. The failure, `demo_preview_captures_every_cell`, reported one render error in each of the eight capture cells. Its file, `examples/demo-host/tests/preview.test.ts`, passes alone 5 of 5 at load 30 against the same packed archive. That archive includes Task 10b.
- `bun run guide:test` passes (15.4 s), and `bun run release:gate` passes all three steps.
- Task 10b, after the sweep's bench run: see its notes and [the baseline](057-baseline.md#after-task-10b-2026-12-20). Core heap 940–944 B per node in Bun. `<Surface>` 2,098 B and `/dom` 1,129 B per node at the cap in Chromium. The `<Surface>` heap ratio is 2.54×.
