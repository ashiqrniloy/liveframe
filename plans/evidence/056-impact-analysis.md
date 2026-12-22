# 0.5.0 release impact analysis

Swept on 2026-12-22 after plan 056 Tasks 1–10, against the published `0.5.0` release (`caba035` tagged `v0.5.0`; post-release close-out `a818c25`), all four packages and their registry archives, and the outsider docs. The release carries plans 043–055 and 057. It is the last plan of the family: no code changed in plan 056 beyond version and release text, so the sweep reads the whole release's source, formats, packages, archives, docs and bench records.

Evidence: [release verification](056-release.md), [adoption gate](056-adoption-gate.md), [benchmark record](056-bench.md), [acceptance log](056-acceptance.md), [release readiness review](056-release-readiness-review.md), [go decision](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md), and the impact analyses of plans [043](043-impact-analysis.md)–[055](055-impact-analysis.md) and [057](057-impact-analysis.md).

## Twelve impact areas

| Area | Impact and evidence |
|---|---|
| 1. Spec | Plans 043–057 changed no spec section without a recorded design and decision log: the v0.4.1..v0.5.0 diff spans 1,312 files and includes §5–§11, §13 and §14 for handles, view state, upload, shortcuts, drag/drop/embedding, slots, nested projection, customization records, template operators, data-bound surfaces, agent authoring/live preview and client cost. Plan 057's §11 timing/bounded-snapshot changes were decided in [2026-12-20](../../decision-logs/2026-12-20-2015-client-renderer-final-budgets-and-bounded-focus-snapshot.md); every other meaning is in the 0.5.0 design decisions linked from the plan table. `docs-spec-structure` passes (5 tests), including no release history and the four-law anchors. |
| 2. Public API and formats | Four packages at one version `0.5.0`, companions peering on `~0.5.0`; fresh registry installs match the four `scripts/release/api/0.5.0*.json` baselines with zero differences ([056-release.md](056-release.md)). The 0.5.0 registers have **396 entries**: core 263, starter 131, runner-quickjs 2, A2UI 0; changes are 246 `added`, 130 `widened` and 20 `changed` ([register-0.5.0.json](../../scripts/release/api/register-0.5.0.json) and its three siblings). Every entry is named in `CHANGELOG.md` § 0.5.0, each changed entry links an existing `docs/migration-0.5.md` heading (13 breaking headings), and all samples compile (`every_0_5_break_has_a_migration_heading_and_a_changelog_line`, `every_0_5_migration_sample_compiles` pass). `register-0.5.1*.json` remains empty and additive-only. No declaration changed after the candidate, so the baselines and registers are unchanged. |
| 3. Four laws | All 46 bullets of `docs/security.md:184-233` (§ 0.5.0 audit) were reviewed; each addition has a rejection test in the table below. `security_guide_citations_name_existing_tests`, `security_guide_corrections_each_cite_a_test` and `security_guide_csp_example_matches_url_hosts` pass. Two boundaries move inward (authoring requires explicit runner or `trustDrafts`, capture is origin/allow-list limited); no path weakens a law. The outsider audit still records the earlier exposures (a forged `confirmed`, `ServedRecord` or URL reaches `authorize`/validator before counting). |
| 4. Validation | No unvalidated arrival path was added. `validatePatched` equals whole validation on fuzzed patch streams (`validate_patched_equals_whole_validation_on_a_fuzzed_patch_stream`), a copied or foreign-validator tree is walked whole (`json_copy_of_an_accepted_tree_is_walked`, `tree_accepted_by_another_validator_is_walked`), and a handle page is checked against `row`, `limit` and `pageBytes` before any implementation reads it (`page_is_validated_before_the_implementation_reads_it`). Templates use the closed operator table and counted fuel; `check_elements`/strict output still go through the validator. `validator_rules`, `tree-rule-parity`, corpus tests and `docs-spec-structure` pass. |
| 5. Styling | Recipes grow by closed vocabularies only: layout properties, layers/densities/containers, typed gradients, named keyframe motions, compound overlays, icons, zebra state; nested projection narrows sheets. Colour authority and raw-CSS rejection hold (`gradient_stop_rejects_a_literal_colour_and_css_text`, `motion_name_and_values_never_reach_css_as_text`, `unknown_icon_name_fails_validation`, `layer_rejects_an_undeclared_name`). Forced colours still drop gradients; G29 remains declined with owner-held Windows audit. Strict style CSP still needs `style-src-attr 'unsafe-inline'` only for server-rendered surfaces; browser surfaces use CSSOM (`strict_style_csp_blocks_exactly_the_recorded_writes`), and the atomic-class route is backlog P2. |
| 6. Interaction tiers | Local arrays/membership writes stay in the browser; host rechecks posted selections/array members; `navigate` goes only to `onNavigate` and host refuses posted navigation; confirm/claims, idempotency key, emit queue, debounced/throttled events, shortcuts, drag/drop/reorder, overlays, announcements and view state all have host/offered checks. No widget gains authority. The demo host passes all suites, including `hostSuite()` 8/8 and one-emit-once across revisions; it still skips the two optional cases recorded in plan 044 F7 backlog. |
| 7. Performance | The release run [056-bench.md](056-bench.md) is a qualifying clean pass on all 30 stages at AMD EPYC 9V45 (4 logical CPUs, Bun 1.4.5, other cores ≤0.53 average, peak 0.79), built at `55feff5` (the code is unchanged at `v0.5.0`). The A/B record against `v0.4.1` confirms no `selection` 2% regression; render CPU rows are 1.14–1.43× while absolute render budgets pass (deferred with owner approval to backlog P3, [go log](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md)); validator/dom base cannot run head benches, so their fixed budgets and shadow ratios are the proof. Every budget added by plans 050–055 and 057 is listed below. Findings F1–F3 record the release-process gaps found by this sweep. |
| 8. Portability | CI carries `platforms (macos-latest, windows-latest)` for both companions from plan 049; the publish workflow and registry archive gates pass on Linux for all four packages. 0.5.0 adds browser APIs (shadow DOM, ResizeObserver, CSSOM, matchMedia) behind `/react` and `/dom`; WebKit and Firefox suites run in the plan-049 browser path and in release checks, with Chromium/Firefox/WebKit motion, overlay, shortcuts, drag, isolation and DOM tests. Core and formats import no host API (`portability.test.ts`). The cross-spawn dev advisory on Windows is not shipped code; see F2. |
| 9. Agent authoring | MCP exposes 15 tools; `open_package`/`patch_template`/`diff_packages` support hook-only reading/proposing; digest/index/kinds/strict schemas/`check_elements`, live preview (`resolvePreviewSource`, `live`), capture-local overlays and the evaluation harness ship. Agent acceptance confirmed no tool installed, placed, approved or dispatched (`/debug/log` ends `dispatchCalls: []`). Task 7's evaluation is recorded with the first-pass falls accepted as one-run variation; the deferred gaps (F1–F4, F6, F9b, style-record check) are in the go decision log and backlog. |
| 10. Docs and examples | `CHANGELOG.md` is dated 2026-12-22; `docs/migration-0.5.md`, `docs/adopters-0.5.md`, `docs/compatibility.md` § 0.5.0, `README.md`, `SECURITY.md` and the companion READMEs state the 0.5.0 release and peers. The registry getting-started guide passed (7.0 s) and the registry demo passed 158 tests (100.31 s); local demo 158 passed; all docs links and wording checks passed. The known deferred documentation/host gaps are Task 7 F1–F4/F6, plan 049 Task 11 F8/F9b and the `liveframe check` style-record gap. **Findings F1 and F2 record two release-commit carry-over items that Task 10 missed** (`no_doc_presents_later` still tests 0.5.0; cross-spawn dev advisory unlisted). |
| 11. Conformance | The four core conformance pages and suites cover the new features: resources, view state, upload, shortcuts, drag/drop/reorder, shadow/`<lf-surface>`, slots, templates, host, stores, served records, intent boundary; corpus adds 0.5.0 cases across catalog/tree/template/patch/override/hash/runner, all passing corpus tests. `056-acceptance.md` reports 772 pass / 0 pending / 0 declined / 19 n/a / 0 fail / 0 unmapped over plans 050–055 and 057; `049-acceptance.md` reports 712 pass / 15 declined / 47 n/a / 0 fail / 0 unmapped over plans 043–049. No suite or mutant weakened. |
| 12. Reference hosts | Synapta's adoption gate is met on the Liveframe side: 48 request rows and 17 raised backlog rows plus 6 boundary decisions give **64 delivered, 1 declined (G29), 0 open** ([adoption gate](056-adoption-gate.md)). The [Delivery status](../requests/synapta-0.4.0-requests.md) line links the gate table and [adopter notes](../../docs/adopters-0.5.md). Clay's bundles are unaffected except through shared core. The table is not evidence that either production host conforms; the adopter owns the checklist duties and G29's native Windows audit. The demo host and starter both pass their suites. |

## Adoption gate close-out

The gate has **no `open` rows**. The one `declined` row is **G29** (native Windows forced-colours and assistive-technology audit): [owner decision](../../decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md), the owner holds the gap; `CHANGELOG.md` § 0.5.0 lists it as a known limitation and the adopter notes record it. Declined or moved parts inside delivered rows live as follows:

| Part | Where it lives now |
|---|---|
| LF-23 `AbortSignal` | Declined to the app; [decision](../../decision-logs/2026-11-26-0037-intent-boundary-for-0-5-0.md); adopter notes row LF-23. |
| LF-43 larger events | Declined to the app; [decision](../../decision-logs/2026-11-30-1058-carriers-navigation-and-parent-kinds-for-0-5-0.md); adopter notes row LF-43. |
| LF-40 `@scope` mode | Declined (Baseline 2025); [decision](../../decision-logs/2026-12-08-2003-shortcuts-drag-drop-and-embedding-for-0-5-0.md); adopter notes row LF-40. |
| LF-53 `$count` | Declined in favour of `$len` over `$filter`; [decision](../../decision-logs/2026-12-12-1425-template-language-data-bound-surfaces-and-stream-repair.md); adopter notes row LF-53. |
| Atomic-class strict-CSP route | Evaluation shipped, build moved to a later minor; [gates decision](../../decision-logs/2026-12-20-2324-release-0-5-0-gates.md); backlog `Build the atomic-class route for strict style CSP` (P2) and adopter notes. |
| G29 | Declined; [owner-holds decision](../../decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md); backlog `Later-phase gaps from the Phase 0 reports` (P2); `CHANGELOG.md` known limitation; adopter notes. |

## Four laws across every 0.5.0 surface

The outsider statement is [`docs/security.md`](../../docs/security.md) § "0.5.0 audit" (`:184-233`); every bullet is repeated here with its holding rejection test. The full test names are in that section and in each plan's impact analysis.

| Surface | Laws | Rejection test(s) |
|---|---|---|
| Content pins and `admit` (LF-19) | 2 | `pinned_placement_refuses_a_swapped_package_before_any_runner`, `admit_throw_or_non_true_fails_closed` |
| URL hosts and capture (LF-20) | 1, 2 | `url_hosts_option_rejects_an_off_list_host_the_catalog_allows`, `capture_makes_no_request_to_an_off_list_host` |
| Authoring boundary: runner/trustDrafts, capture (LF-20, LF-26) | 1, 4 | `mcp_refuses_to_start_without_runner_or_trust_drafts`, `capture_makes_no_request_to_an_off_list_host` |
| Stored documents and `liveframe check` (LF-63) | 1, 2 | `check_never_executes_package_code`, `check_skips_unknown_documents_and_never_calls_them_valid` |
| Confirmed intents, intent identity, context (LF-22, LF-23, LF-24) | 4 | `unconfirmed_confirm_required_action_is_refused_before_authorize`, `duplicate_returns_the_given_frame_and_actions`, `host_suite_catches_a_host_that_dispatches_duplicates` |
| Second emit / rates (LF-42) | 2, 4 | `held_emit_whose_offered_intent_changed_is_dropped`, `held_emit_whose_node_vanished_is_dropped_and_reported` |
| Persisted served record (LF-28) | 2 | `revive_rejects_each_untrusted_record`, `revive_never_compiles_from_the_record` |
| Shared renders (LF-29) | 2, 4 | `viewers_with_different_data_never_share_a_tree`, `a_runner_cannot_change_a_shared_tree` |
| One walk per realm (LF-31) | 2 | `forged_tree_from_a_cross_boundary_runner_is_still_rejected`, `elements_intents_and_inputs_are_still_frozen` |
| Batches, configuration per child, QuickJS pool (LF-32) | 1, 2 | `a_forged_tree_in_a_batch_is_rejected_alone`, `a_wrong_configuration_yields_a_rejected_tree` |
| Fine `prop`/`splice` patches (LF-38) | 2 | `fine_ops_cannot_bypass_the_prop_schema`, `an_intent_on_a_removed_node_is_not_found_after_an_apply` |
| Client transport (LF-62) | 2 | `frames_the_transport_refuses`, `tampered_stream_patch_is_rejected_by_validate_patched`, `a_navigate_is_never_sent_by_the_transport` |
| Incremental acceptance (LF-35) | 2 | `json_copy_of_an_accepted_tree_is_walked`, `tree_accepted_by_another_validator_is_walked`, `validate_patched_equals_whole_validation_on_a_fuzzed_patch_stream` |
| Pull stream (LF-36) | 2 | `taken_trees_fit_the_byte_budget`, `tampered_stream_patch_is_rejected_by_validate_patched` |
| Hydration and streaming SSR (LF-39) | 1, 2 | `invalid_tree_streams_the_fallback`, `server_markup_omits_portal_content`, `undeclared_implementation_cannot_read_portal` |
| Carriers, selections, parent kinds (LF-43) | 2, 4 | `emit_rejects_duplicate_keys_and_oversized_selection`, `host_rechecks_a_posted_selection`, `host_rechecks_array_members_against_the_capability`, `stray_child_is_invalid_children_at_its_own_pointer` |
| URL-bound state and navigation (LF-48) | 2, 4 | `url_state_rejects_hostile_pairs`, `navigate_reaches_on_navigate_and_never_on_intent`, `posted_navigate_is_refused_by_check_offered` |
| Layout vocabulary (LF-45) | 2, 3 | `layer_rejects_an_undeclared_name`, `overflow_rejects_values_outside_the_enum`, `place_area_rejects_a_name_outside_the_pattern` |
| Gradients, named motions, generated CSS (LF-51) | 3 | `gradient_stop_rejects_a_literal_colour_and_css_text`, `motion_name_and_values_never_reach_css_as_text` |
| Declared icon set (LF-51) | 2 | `unknown_icon_name_fails_validation` |
| Announcements (LF-50) | 1, 4 | `announcement_rejects_an_empty_or_overlong_message_and_an_unknown_priority`, `announcement_text_is_never_parsed_as_markup` |
| Overlay helpers (LF-50) | 4 | `escape_dismisses_only_the_top_overlay` |
| Pages and bulk actions over handles (LF-37) | 2, 4 | `page_is_validated_before_the_implementation_reads_it`, `select_all_bulk_action_over_a_handle_is_verified_and_checked` |
| View state (LF-44) | 2, 4 | `view_state_never_reaches_an_intent_or_origin`, `invalid_stored_view_state_is_dropped_with_an_event` |
| Uploads and handles (LF-49) | 2, 4 | `upload_result_must_be_a_declared_file_handle`, `handle_carry_rejects_a_non_handle_value`, `intent_with_an_unissued_handle_is_refused_before_authorize`, `host_suite_forged_handle_case_fails_a_mutant_host` |
| Keyboard shortcuts (LF-46) | 1, 2, 4 | `keys_chord_outside_the_grammar_is_invalid_prop`, `shortcut_on_a_confirm_event_waits_for_confirm`, `shortcut_skips_disabled_inert_composing_and_repeat`, `shortcut_does_not_fire_when_typing_in_a_nested_shadow_text_input` |
| Drag, drop, reorder (LF-47) | 2, 3, 4 | `check_offered_refuses_a_payload_no_source_offered`, `check_offered_refuses_a_reorder_naming_a_child_of_another_node`, `drag_source_reaches_only_accepting_targets_of_its_own_surface`, `drag_helpers_set_no_style_beyond_transform_and_touch_action` |
| Shadow-DOM isolation, `<lf-surface>`, DOM starter (LF-40) | 1, 2, 3 | `hostile_page_css_does_not_change_a_shadow_surface`, `shadow_mode_adds_no_sheet_to_the_document`, `invalid_tree_set_on_the_element_draws_the_fallback`, `dom_rich_text_sets_no_inner_html`, `starter_dom_files_import_no_react` |
| Slot kinds and filled slots (LF-52) | 2, 4 | `slot_kind_with_children_or_events_is_rejected`, `duplicate_slot_name_is_invalid_prop`, `intent_in_a_slotted_surface_never_reaches_the_layout` |
| Nested projection (LF-52) | 3 | `nested_surface_takes_no_rule_from_the_outer_design_system` |
| Bound params (LF-52) | 2, 4 | `bound_value_that_misses_the_params_schema_is_invalid_params` |
| Revisions, history, overrides (LF-55) | 2, 4 | `history_entry_with_a_wrong_id_is_invalid_document`, `override_with_an_unknown_set_key_is_invalid_document`, `merged_params_that_miss_the_schema_fail_the_load` |
| Package upgrades (LF-56) | 1, 4 | `every_added_action_and_source_is_reported`, `rebase_never_touches_a_store` |
| Sorting, grouping, extremes, lowering (LF-53) | 1, 2 | `hostile_sort_groupby_min_max_hit_limit_exceeded`, `hostile_lower_hits_limit_exceeded_by_length` |
| Locale records (LF-53) | 2, 4 | `format_rejects_unknown_options_and_a_record_of_another_schema_at_install`, `format_operators_never_reach_intl` |
| Template libraries (LF-53) | 2, 4 | `swapped_template_library_is_hash_mismatch_before_expansion`, `mixed_code_and_template_dependency_is_refused`, `imported_component_sees_only_its_params_and_errors_point_at_the_use` |
| Data-bound surfaces (LF-54) | 2, 4 | `document_cannot_declare_or_widen_sources`, `generators_emit_the_bound_form_and_no_row_values` |
| Stream repair and progressive references (LF-58) | 2 | `end_result_is_unchanged_by_reporting`, `every_streamed_tree_validates_with_references_and_fragments` |
| Authoring proposal hooks (LF-57) | 4 | `propose_install_passes_the_current_package_and_returns_the_apps_id`, `propose_without_a_hook_reports_not_offered`, `propose_hook_failure_returns_a_fixed_message` |
| Open installed package (LF-57) | 2, 4 | `open_refuses_a_package_whose_hash_differs_from_the_reference`, `open_accepts_sources_only_when_they_pack_to_the_same_hash`, `diff_refuses_missing_hook_unverified_package_and_missing_draft` |
| Template patches and element checks (LF-57, LF-59) | 2 | `patch_refuses_prototype_segments_and_unresolved_pointers`, `patch_over_the_operation_or_byte_bound_is_limit_exceeded_before_any_work`, `check_elements_refuses_an_undeclared_action` |
| Strict schemas (LF-59) | 2 | `strict_valid_but_catalog_invalid_document_is_still_rejected` |
| Live preview (LF-61) | 2, 4 | `live_render_draws_the_hooks_data_and_rebinds_only_for_state_changes`, `live_results_fail_closed_before_the_runner` |
| Capture-time local state (overlay capture) | 1, 4 | `capture_local_value_off_the_schema_is_refused_before_any_cell`, `initial_local_overrides_valid_keys_and_drops_invalid_values_without_an_intent` |
| Client cost work (plan 057) | 2 | `is_key_path_matches_the_grammar_for_a_seeded_stream_of_ids`, `a_child_replaced_inside_the_prefix_ends_it` |
| Strict style CSP | 3 | `strict_style_csp_blocks_exactly_the_recorded_writes` |

## Budgets added by plans 050–055 and 057

Every row is from the clean release run [`056-bench.md`](056-bench.md) at `55feff5` unless named; the full stage outputs and limits are there. A `wall` or `ratio` row was judged under plan 049's rule; every stage passed and other cores stayed at or below 0.53.

| Plan | Budget and stage | Budget / class | Recorded figure |
|---|---|---|---|
| 050 | `code_r9_recorded_ms`, host T2 | ≤ 0.05 ms CPU | 0.000333 ms (`r9.recordedMs`) |
| 050 | `scale.viewers.sharedPerViewerCpuMs` and one render for 1,000 viewers, scale T3 | ≤ 9 ms CPU; 1 runner call | 1.757 ms CPU; 1 runner call |
| 050 | QuickJS held render at concurrency 2, runner T6 | under 250 ms wall | 65.6 ms |
| 050 | `renderMany` vs 12×`render` twelve-widget page, runner T5 | not slower wall | `none` 944.2 vs 943.7 ms (initial miss; 0/3 head comparison misses, base cannot run); `package` 449.0 vs 462.6 ms |
| 050 | QuickJS throughput, concurrency 4 over 1, runner T7 | ≥ 2× ratio when host ≥ 8 CPUs | not gated on 4 CPUs; renders/s at 1/4/16: `none` smallest 25.7/54.1/40.4, `none` agent-home 12.9/28.5/22.3, `package` smallest 1629.2/1577.4/709.6, `package` agent-home 26.3/56.7/45.9 |
| 050 | `runner_kit_warm_render_within_budget`, runner-kit T7 | ≤10 ms warm, ≤25 ms first CPU | 1.873 ms warm, 4.641 ms first |
| 050 | `runner_kit_bundle_matches_source_within_10_percent`, runner-kit T7 | ≤1.10× warm CPU ratio | 0.969× |
| 050 | `patched.accept4900.cpuMs`, patched T9 | <0.75 ms CPU (tightened from 1) | 0.1287 ms |
| 050 | Chart one-point fine patch bytes, validator T8 | fine ≤ 1/10 set bytes | 207 B vs 2,648 B |
| 050 | `applyPatch.ops200rows5000.cpuMs`, validator T9 | ≤ 2 ms CPU | 0.4144 ms |
| 050 | `applyPatch.chain100at4900` index count, validator T9 | one index map | 2.6420 ms CPU total; one index map |
| 050 | `streamE2e.4003.perFrame.patchBytesRatio`, stream-e2e T8 | ≤ 1.5× (tightened from 2.5×) | 1.34× |
| 050 | Owner-confirmed rows from Task 10: render 3 µs/node; cap `render()` | ≤ 3 µs/node wall; ≤ 32 ms CPU | 1.402–2.109 µs/node; 14.457 ms CPU |
| 051 | `resource page validate 200x8.cpuMs`, resource-scroll T8 | ≤ 0.5 ms CPU | 0.126 ms CPU (0.122 ms wall); scroll latency recorded 64.30 ms median / 81.60 ms p95, no gate |
| 051 | Starter content rows (recorded, no budget): `dataTable64ColumnsRenderMs`, `meterUploadRenderMs`, mounts | recorded | 5.810 ms, 0.159 ms; largest fixture React 4.100 → DOM 1.350 ms; dataTable React 16.350 → DOM 0.200 ms |
| 052 | `checkOffered` drop vs scalar, host T4 | ≤ 2× scalar CPU | 0.002667 vs 0.002833 ms = 0.94× |
| 052 | Chromium production shadow mount ratio, dom T6 | ≤ 1.10× | 0.98× (95% 0.96–1.02) |
| 052 | Chromium production shadow patch ratio, dom T6 | ≤ 1.05× | 0.96× (95% 0.94–1.00) |
| 052 | Recorded rows without budgets: keys 0.931 vs 0.896 µs/node, drag 1.064 vs 0.901 µs/node, 200-item reorder 0.035 ms/move (Chromium prod) | recorded | as listed |
| 053 | `slots.withUsPerNode`, validator T9a | ≤ 1.5 µs/node | 0.891 µs/node (32 slot nodes, 711 nodes) |
| 053 | `browserSwitch.threeNested.maxMs`, css T3 | ≤ 16.67 ms wall | **figure not printed in 056-bench.md**; stage passed. Finding F3. |
| 054 | `template.operator.worstNsPerStep`, template T2/T4 | ≤ 25 ns/step | 18.29 ns/step (worst: `$formatDate` at 1 MiB) |
| 054 | `streamE2e.4003.boundPerFrame.ms`, stream-e2e T7 | <500 ms wall | 18.9 ms |
| 054 | `streamE2e.4003.referencePerFrame` and `.fragmentPerFrame`, stream-e2e T9 | <500 ms wall; bytes <1.5× | 61.9 ms / 1.17×; 35.9 ms / 1.33× |
| 054 | `template.bound.usPerNode`, template T6 | ≤ 3 µs/node | 1.056 µs/node |
| 055 | No bench-stage budget added. Generator character budgets (not Task 6): proof index 10,000, starter and starter-v2 index 12,000, 3-kind slice 4,000 | gen:check | 7,669; 7,984 / 8,179; 1,378 / 1,474; whole starter digests 23,801 / 23,992 under 24,000 |
| 057 | `surface-core`: first context build; `slot("root")`; core heap | ≤1.6 µs/node; ≤0.06 µs/call; ≤1,150 B/node | 0.641 / 0.891 µs/node; 0.0074 / 0.0072 µs/call; 940 / 944 B |
| 057 | `surface-cost`: heap per node `<Surface>` / `/dom`; mount ratio; update ratio; heap ratio | ≤2,700 / 1,450 B; ≤3×; ≤4×; ≤3× | 2,371/2,098 and 1,261/1,129 B; 1.55/1.62× and 1.34/1.47×; 2.00× all; 2.48/2.54× and 1.32/1.37× |
| 057 | `surface-cost`: cap `<Surface>` mount, update, focused update; Chromium `validateTree` | ≤170 ms; ≤4 ms; ≤4 ms; ≤3 µs/node wall | 68.9 ms; 1.6 ms; 1.5 ms; 1.233 / 1.035 µs/node |
| 057 | `streamE2e.4003.everyChange.cpuMs` | ≤500 ms CPU | 251.1 ms CPU (median wall 157.4 ms) |
| 050/057 carried rows rechecked: `focus.host5000.diffMs` ≤0.5 ms (production), `motion.chromium.keyframeCommitAddedMs` ≤2 ms (production) | existing wall budgets | 0.3 ms; 1.1 ms | pass |

The Task 6 record has the full stage table, including `bench/page.bench.ts`, `bench/stream-e2e.bench.ts`, `bench/host.bench.ts` and the other pre-existing rows; this table lists the budgets those plans added or left for the record.

## Findings for the owner (approved)

The sweep found three items that were not on Task 10's approved list. None changes the published 0.5.0 archives. The recommended and owner-approved disposition for each is **backlog P3**; no `execute` task is proposed because the release is already tagged.

| # | Area | Finding | Evidence | Recommended |
|---|---|---|---|---|
| F1 | 10 | `no_doc_presents_a_later_release_item_as_shipped` still matches `0.(5|6).0` as a "later release", although 0.5.0 is now shipped. Plan 049 Task 13 and plan 056 Task 1 require the regexp to move past 0.5.0 (e.g. `0.(6|7).0`); it passes only because no current shipped-doc paragraph says "in 0.5.0" outside the stripped tables. | `src/__tests__/docs-wording.test.ts:131-145` (regexp line 142); plan [049](../049-Phase-7-Part-AJ-Release-0-5-0.md) Task 13 acceptance; plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md) Task 1 handoff line 48. | Backlog P3: move the pattern to releases after 0.5.0 and add a regression fixture. |
| F2 | 8, 10 | The `cross-spawn@7.0.6` dev advisory (GHSA-ghv9-86vm-4v8m, critical, plus GHSA-m6qr-m48x-3xhh and GHSA-w3gc-668g-rf8f high) remains through dev dependency `@modelcontextprotocol/client@2.4.0`; it is Windows batch-file code in a repository-only client, not shipped code (`bun audit --prod` and bundled audit pass; no runtime package or SBOM entry). Plan 056 Task 1 handed it to the release commit to be fixed or deferred; Task 10's readiness review omitted it. `bun audit` currently reports 1 critical and 2 high. | `package.json:203-206` (devDependencies); `bun.lock:134,208`; `bun audit` output (3 vulnerabilities, 1 critical, 2 high); `.github/workflows/publish.yml:40-47`; plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md):48 and plan [049](../049-Phase-7-Part-AJ-Release-0-5-0.md):1052. | Backlog P3: update the lock to `cross-spawn@7.1.2` within `@modelcontextprotocol/client`'s `^7.0.5` range (or bump the client) in 0.5.1; verify `bun audit` clean and re-run the client tests. Approved backlog P3; dev-only, so defer is safe. |
| F3 | 7, 10 | `bench/css.bench.ts` gates `browserSwitch.threeNested.maxMs` at 16.67 ms and records it with `metric()`, but prints no value; the Task 6 record reports the css stage pass with no `threeNested` figure. Plan 053's impact analysis still says the row is "not gated". Task 11's performance criterion asks for each added budget with its figure in the Task 6 record. | `bench/css.bench.ts:141-154`; `plans/evidence/056-bench.md:126-145`; `plans/evidence/053-impact-analysis.md:56`. | Backlog P3: print the `browserSwitch` metric in the stage output, reconcile the plan 053 statement, and include its figure in the next bench record; no threshold change. |

### Owner dispositions

Put to the owner on 2026-12-22 in one table with the recommended dispositions above. The owner answered verbatim: "Approve all three backlog P3 dispositions". All three are approved as **backlog P3** and added to [`plans/backlog.md`](../backlog.md) and this plan's Further Actions: `Move the docs-wording later-release test past 0.5.0` (F1), `Update cross-spawn to clear the dev advisory` (F2), and "Print the CSS bench browserSwitch metrics" (F3). No task was added above this one and no shipped package or threshold changed.

## Verification

- `bun run check:static` passed (build, generated checks, typecheck, lint, format) on the post-release close-out tree; the tagged `v0.5.0` commit passed the full Publish run `bun run check` 3,440 pass / 6 skip / 0 fail ([056-release.md](056-release.md)).
- `docs-spec-structure`, `docs-links`, `docs-wording`, `security-guide`, `migration-guide` and `adoption-gate`: 34 pass, 0 fail (against the post-release tree).
- Corpus replay: 4 tags, 0 exceptions; register/changelog gate passed for all 396 entries ([056-release.md](056-release.md)).
- No library source, exported surface, format or threshold changed in plan 056; the `0.5.0*.json` baselines and `register-0.5.1*.json` registers are unchanged and the registry API comparisons returned zero differences.
