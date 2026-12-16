# Plan 049 impact analysis: the 0.5.0 gates, benches and documentation

Swept on 2026-12-17 after Tasks 1–11h, with Tasks 12 and 13 moved to plan 056 ([decision](../../decision-logs/2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md)). The sweep covers plans 043–049's work on `main` (`5835b7b`, which also holds plans 050–055), the locally packed archives and the outsider docs. Nothing was published, so there are no registry archives. Plan 049 changed no format, export or spec meaning. It changed benches (`bench/`, `scripts/bench.ts`, `scripts/bench-quiet.ts`), CI (`.github/workflows/ci.yml`, `bench.yml`, `.gitattributes`), Windows-safe scripts and tests, the release docs, the demo host's served store (Task 11a), and spec wording in §7.7 (Task 11b) and §13 (Task 11g). Plan 056 sweeps the combined release.

## Twelve impact areas

| Area | Impact and evidence |
|---|---|
| 1. Spec | Two wording changes, no change in meaning. §7.7 H2b and the session-intents paragraph say a claim holds "within one revision", and a **Claims and revisions** bullet names the idempotency key as the guard across revisions (Task 11b). §13's CLI paragraph says what no command or an unknown one prints (Task 11g). The spec says nothing about the benchmark gate rule or the recorded run, and need not: they are release process, recorded in [decision 2026-12-03](../../decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md) and the two 2026-12-04 decisions. §12 rule 3's budgets (3 µs/node, 16.67 ms switch) are unchanged and held in the recorded run. `docs-spec-structure` passes. |
| 2. Public API and formats | None — plan 049 added no export, subpath or format field. `budget()`'s required `BudgetClass` is in `bench/metrics.ts`, which is not published. The release-level checks pass on `5835b7b`: `every_0_5_break_has_a_migration_heading_and_a_changelog_line` (every register name is in `CHANGELOG.md` § 0.5.0, and every `changed` or `removed` entry links a `docs/migration-0.5.md` heading), `every_0_5_migration_sample_compiles`, and the API gate against the `0.4.1*.json` baselines through `register-0.5.0*.json` (`bun test` over `migration-guide`, `docs-wording`, `api-stability`, `acceptance-script`, `bench-harness` and `docs-links`: 63 pass, 0 fail). The rc baselines and `register-0.5.1*.json` were deleted when the bump was reverted (`220c295`). |
| 3. Four laws | Plan 049 added no runtime path. Its law evidence is measured: 1,000 viewers with different data get different trees (`bench/scale.bench.ts`, the law 4 assertion plan 050's render cache had to keep), and the other eleven of twelve surfaces refuse every patch for another surface with `stale-patch` and render nothing (`bench/page.bench.ts`, 220 of 220, `count`). The agent acceptance run held law 4 (no MCP tool dispatched; a swapped package was `hash-mismatch` with no runner call; an unconfirmed archive never reached `dispatch`). Across the 0.5.0 surfaces of plans 043–048, every addition has a rejection test in its plan's laws table (plans [044](044-impact-analysis.md), [046](046-impact-analysis.md), [047](047-impact-analysis.md), [048](048-impact-analysis.md) and the "Laws per addition" below). The outsider audit in `docs/security.md` § "0.5.0 audit" has no bullet for seven of them (F1). |
| 4. Validation | None — no new input. `scripts/bench.ts --only` refuses an unknown stage name (`bench_script_exits_non_zero_when_a_stage_fails`). `fileServedStore` (demo host, Task 11a) rejects a key outside 1–512 code points at `/key`; `servedSuite()` caught its missing check before it passed. |
| 5. Styling | None — no style path changed. The G29 native forced-colours audit was declined again ([`049-g29-audit.md`](049-g29-audit.md)); `CHANGELOG.md` § 0.5.0 lists it as a known limitation. |
| 6. Interaction tiers | No tier changed. The demo host's `dispatch` now runs one operation per emit and shares a kept promise for concurrent repeats (Task 11b); `docs/host.md` "Double submits" says what a claim at an older revision does. Behaviour of the library is unchanged. |
| 7. Performance | See "Budgets added in Tasks 3–5" and "Baselines plan 050 inherited" below. The recorded run is [`049-bench.md`](049-bench.md): a clean pass, all 26 stages on a qualifying first run, on a GitHub-hosted Intel Xeon 6975P-C ([decision](../../decision-logs/2026-12-04-0150-recorded-benchmark-run-on-a-github-hosted-runner.md)). Open: `validateCatalog` is 1.22× slower than at `09cd978` (F4); the A/B job of `bench.yml` cannot run browser stages or QuickJS rows (F2); `pack-libraries` and `streamElements` hold their ratio budgets with little margin on some runners (F3). |
| 8. Portability | Task 6 added the `platforms` job: the three companion packages' tests and archive gates pass on macOS and Windows (runs 47104284949 and 47114031438), including the QuickJS kill-and-recover cases, so the runner README claims all three platforms. Four Windows defects were in scripts and tests only (URL pathnames, `\` globs, GNU tar, CRLF; `.gitattributes` now checks out LF). No platform branch was added to `src/` or `packages/*/src`. Core-only tests still use `new URL(…).pathname`; `bun run check` stays Linux, so this is not a defect. |
| 9. Agent authoring | The agent acceptance run ([`049-agent-acceptance.md`](049-agent-acceptance.md)) found F1–F9. F1–F7 were executed (Tasks 11a–11g). F8 (capture widths are hard to discover), F9b (digest and pack gaps) and Task 11d's gap (`liveframe check` without `--catalog` passes a style record whose body is broken) are open and already listed in plan 056's handoffs for its Task 10 readiness review. No new finding. |
| 10. Docs and examples | Changed with their tasks: `CHANGELOG.md` § 0.5.0 (generated register block, known limitations), `docs/migration-0.5.md`, `docs/adopters-0.5.md` (LF-41 row, "Not delivered"), `docs/compatibility.md` § 0.5.0, `docs/security.md` § "0.5.0 audit", `docs/host.md`, `docs/demo-agent.md`, `docs/mcp.md`, `docs/cli.md`, the three companion READMEs (platforms). `SECURITY.md` still names 0.4.x, which is true until 0.5.0 ships; plan 056 moves it. Gaps: F1 (`docs/security.md`) and F5 (`docs/compatibility.md` still says "a clean quiet-host benchmark pass" for the 1.0 criterion, and its "Release process" has no step for the recorded run). |
| 11. Conformance | None — plan 049 added no surface to a suite. The demo host still skips two `hostSuite()` cases (plan 044 F7, backlog "Pass the two skipped `hostSuite()` cases on the demo host"). `servedSuite()` now also runs against the demo host's `fileServedStore` (Task 11a). |
| 12. Reference hosts | Synapta: LF-41 is filled in `docs/adopters-0.5.md` with the adopter-scale budgets (5,000-node cap, burst, re-sort, twelve surfaces, 1,000 viewers, 5 ms store latency, production hydration). The "Not delivered" table lists LF-36's 1.5× bound (moved to plan 050, which delivered it), LF-43's larger events (declined) and G29 (declined, the owner holds it). Clay: unaffected. A host that restarts with an in-memory served store and a durable claim store refuses every intent until the revision passes the claim (Task 11 F1); the demo host now persists both, and `docs/host.md` says served revisions must last as long as claims. |

## Laws per 0.5.0 surface of plans 043–048

The outsider audit (`docs/security.md` § "0.5.0 audit") is the release's statement. This table checks it against the plans' laws tables.

| Item (plan) | Laws | Rejection test | In `docs/security.md` § 0.5.0 audit |
|---|---|---|---|
| LF-19 pins and `admit` (043) | 2 | `pinned_placement_refuses_a_swapped_package_before_any_runner`, `admit_throw_or_non_true_fails_closed` | yes |
| LF-20 URL hosts (043) | 2 | `url_hosts_option_rejects_an_off_list_host_the_catalog_allows` | yes |
| LF-26 explicit authoring runner (043) | 1 | `mcp_refuses_to_start_without_runner_or_trust_drafts` | yes |
| LF-63 stored-document check (043) | 2 | `check_never_executes_package_code`, `check_skips_unknown_documents_and_never_calls_them_valid` (`cli-check.test.ts`) | **no** (F1) |
| LF-22, LF-23, LF-24 confirm, identity, context (044) | 4 | `unconfirmed_confirm_required_action_is_refused_before_authorize`, `concurrent_duplicates_dispatch_once` | yes |
| LF-42 emit queue (044) | 2, 4 | `held_emit_whose_offered_intent_changed_is_dropped`, `held_emit_whose_node_vanished_is_dropped_and_reported` | **no** (F1) |
| LF-64 `hostSuite()` (044) | 4 | `host_suite_catches_a_host_that_skips_check_offered` | yes, inside the LF-23 bullet |
| LF-28 served record (045) | 2 | `revive_rejects_each_untrusted_record`, `revive_never_compiles_from_the_record` | yes |
| LF-30, LF-33 store paging and tenancy (045) | — | the store is the app's; "Tenancy is one store per tenant" | yes, in the earlier "Stores are untrusted input" section |
| LF-62 transport (045) | 2 | `frames_the_transport_refuses` | yes |
| LF-35 incremental acceptance (046) | 2 | `validate_patched_equals_whole_validation_on_a_fuzzed_patch_stream`, `json_copy_of_an_accepted_tree_is_walked`, `tree_accepted_by_another_validator_is_walked` | **no** (F1) |
| LF-36 pull stream (046) | 2 | `taken_trees_fit_the_byte_budget`, `tampered_stream_patch_is_rejected_by_validate_patched` | partly: the transport bullet cites the second test |
| LF-39 hydration and streaming SSR (046) | 1, 2 | `undeclared_implementation_cannot_read_portal`, `invalid_tree_streams_the_fallback`, `server_markup_omits_portal_content` | **no** (F1) |
| LF-43 wider carriers, selection, parent kinds (047) | 2, 4 | `emit_rejects_duplicate_keys_and_oversized_selection`, `host_rechecks_a_posted_selection`, `posted_membership_write_is_refused`, `stray_child_is_invalid_children_at_its_own_pointer` | **no** (F1) |
| LF-48 navigation and URL state (047) | 2, 4 | `url_state_rejects_hostile_pairs`, `posted_navigate_is_refused_by_check_offered` | yes |
| LF-45 layout vocabulary (048) | 2, 3 | `layer_rejects_an_undeclared_name`, `place_area_rejects_a_name_outside_the_pattern`, `overflow_rejects_values_outside_the_enum` | **no** (F1) |
| LF-50 announcements and overlays (048) | 1, 4 | `announcement_text_is_never_parsed_as_markup`, `escape_dismisses_only_the_top_overlay` | yes |
| LF-51 gradients, motions, icons (048) | 2, 3 | `gradient_stop_rejects_a_literal_colour_and_css_text`, `motion_name_and_values_never_reach_css_as_text`, `unknown_icon_name_fails_validation` | yes |

Every row has a rejection test. Plan 056 Task 4 reviews `docs/security.md` for plans 050–057 only, so the seven missing bullets would reach the release unwritten unless F1 is executed here.

## Budgets added in Tasks 3–5, with the recorded run's figure

Recorded run: [`049-bench.md`](049-bench.md), `5a34577`, Intel Xeon 6975P-C, 4 CPUs, run 47217756890. Every row below passed.

**Task 3, `bench/host.bench.ts` (20 rows of `034-baseline.md` §4, all `cpu`).** The record's `host.bench.ts` JSON gives the request-time pipeline figures it gates. Highlights against their limits: `memoryStore.renderVerifiedMs` 5.50 ms (20), `renderUncachedMs` 21.05 (60), `skippedMs` 2.30 (8), `loadVerifiedMs` 1.49 (5), `split.runnerMs` 2.45 (5), `split.validateTreeMs` 0.74 (5), `split.diffTreesMs` 0.40 (2.5), `split.verifyUncachedMs` 6.29 (25). The three loaded misses of Task 3 (`code_render_verified_ms`, `code_split_runner_ms`, `code_load_verified_ms`) read well inside their limits here, which confirms they were load.

**Task 4, `bench/scale.bench.ts` (20 rows: 8 `cpu`, 8 `count`, 4 `wall`).**

| Row | Budget | Recorded |
|---|---:|---:|
| Cap `validateTree`, 4,994 nodes | 15 ms | 6.63 ms |
| Cap `render()` | 32 ms | 12.35 ms |
| Cap `renderKey` | 2 ms | 0.75 ms |
| Burst `applyPatch` per patch | 1.5 ms | 0.70 ms |
| Burst `validatePatched` per patch | 0.7 ms | 0.34 ms |
| Largest one-row patch | 256 B | 216 B |
| Re-sort `diffTrees` | 7 ms | 2.44 ms |
| Re-sort operations / bytes | 713 / 40,000 B | 712 / 36,916 B |
| Re-sort `applyPatch` | 9 ms | 3.24 ms |
| 1,000 viewers, CPU per viewer | 18 ms | 7.34 ms |
| Retained heap per `Served` | 512 KiB | 404.5 KiB |
| Rounds: one placement / page of twelve / `setState` / session | 1 / 1 / 2 / 4 | 1 / 1 / 2 / 4 |
| Wall at 5 ms latency: one / page / `setState` / session | 20 / 180 / 30 / 90 ms | 8.5 / 76.6 / 13.2 / 34.3 ms |

**Task 5, `bench/page.bench.ts` (12 rows: 4 `count`, 8 `wall`).**

| Row | Budget | Recorded |
|---|---:|---:|
| Twelve surfaces mount, median | 400 ms | 88.9 ms |
| One-row patch to one of twelve, p95 | 16.67 ms | 1.5 ms |
| Renders of the other eleven / patches they refused | 0 / 220 | 0 / 220 (`stale-patch`) |
| Cap arrival, median | 220 ms | 55.4 ms |
| Cap one-row patch at 10/s and unpaced, p95 | 16.67 ms | 1.7 / 1.1 ms |
| Cap re-sort, median | 40 ms | 9.1 ms |
| Hydration renders, agent-home / cap | 682 / 4,997 | 682 / 4,997 |
| `hydrateRoot` agent-home / cap, median | 35 / 300 ms | 4.2 / 39.9 ms |

The `streaming-production` focus row that read 0.500 ms against `< 0.5` at load (Task 5) passed in the record.

## Baselines plan 050 inherited

| Baseline (this plan) | Plan 050's result ([impact analysis](050-impact-analysis.md)) |
|---|---|
| 1,000 viewers, CPU per viewer, no render shared: 8.4–8.9 ms (workstation), 7.34 ms (record) | `renderCache()` shares one render for 1,000 viewers: 5.5–6.3 ms per viewer, gated `sharedPerViewerCpuMs` ≤ 9 ms (T3). Not proved on a qualifying host; plan 056 Task 6 records it. |
| Runner throughput: QuickJS `none` agent-home 84.3 ms, `package` 43.1 ms median, one child (record) | `QuickJsRunnerOptions.concurrency` and `renderMany`: concurrency 4 over 1 at 2.3–4.9×, gated ≥ 2 (T7). Not proved on a qualifying host; plan 056 Task 6 records it. |
| Chained `applyPatch` ≈ 2× `validatePatched` at the cap (Task 4 finding; per-patch index copy) | Taken as plan 050 Task 9's requirement: the result takes the base's index and id sets. |
| `reviveServed` 45–49% of a skipped session render | Re-read by plan 050; no revive cache added. |
| Every-change stream row superlinear (plan 046 Task 7, moved by the owner) | Plan 050 Task 9 owned it; 965 ms against 500 at load, F5 moved to plan 057. |

## Findings

| # | Area | Finding | Evidence | Recommended |
|---|---|---|---|---|
| F1 | 3, 10 | `docs/security.md` § "0.5.0 audit" has no bullet for LF-35, LF-39, LF-42, LF-43, LF-45 and LF-63, and covers LF-36 only through the transport bullet. Each has a rejection test (table above). Plan 056 Task 4 reviews only plans 050–057's additions. | `docs/security.md:184-226`; the laws tables of plans 044, 046, 047, 048 | execute (Task 14a) |
| F2 | 7 | `bench.yml`'s `ab` job installs no browsers and builds nothing, and `bench/ab.ts` does not build its base worktree. So every browser stage (`selection`, `css`, `dom`, `motion`, `page`) exits 1 on both sides, and the QuickJS rows are not emitted. That is why `localToggle.256.medianMs` was never settled. Plan 052 F7 hands its 2% A/B gates on `selection` and `dom` to plan 056 Task 6, which would hit the same wall. | `.github/workflows/bench.yml:51-73` (compare the record job, `:36-38`); `bench/ab.ts:93-95`; [`049-bench-ab-09cd978.md`](049-bench-ab-09cd978.md) "run 1–5 … exit 1" | execute (Task 14b) |
| F3 | 7 | Plan 056 Task 6 and its Verification still name `bun scripts/bench-quiet.ts --out plans/evidence/056-bench.md` on the workstation. Since 2026-12-04 the recorded run is a dispatch of `bench.yml` (`--base v0.4.1`), judged by the two later rules. Two budgets have little margin on some runners: `pack-libraries` (`v0.4.1` 1.057, head 1.071 against 1.05 on the Xeon 6975P-C) and `streamElements` a take per push (2.64× against 3× after Task 10a). | `plans/056-…md` Task 6 and Verification; decisions 2026-12-04 01:50, 03:00, 03:53; [`049-bench-ab-v0-4-1-pack-libraries.md`](049-bench-ab-v0-4-1-pack-libraries.md) | execute (amend plan 056's handoffs; text only) |
| F4 | 7 | `validateCatalog` is 1.218× [1.155, 1.963] slower than at `09cd978` (0.306 → 0.374 ms; control 0.989), on the hosted runner. It is install time, once per catalog, and no budget gates it. The likely cause is plan 048's catalog checks (layers, densities, icons); unconfirmed. | [`049-bench-ab-09cd978.md`](049-bench-ab-09cd978.md) line 88 | backlog P4 |
| F5 | 10 | `docs/compatibility.md`'s 1.0 criteria still say "a clean quiet-host benchmark pass". Decision 2026-12-03 redefined it as a clean pass under the two-class rule, and 2026-12-04 moved the run to a hosted runner. Its "Release process" has no step for the recorded run. | `docs/compatibility.md:46`, `:262` | execute (with Task 14a) |

Already handed elsewhere, so not findings here: the CI `check` job at 72.5–75.8 of 75 minutes (plan 056 Task 1); the `cross-spawn` dev advisory, `SECURITY.md`'s supported line and the later-release wording pattern (plan 056's handoffs); Task 11 F8, F9b and the Task 11d style-record gap (plan 056 Task 10); G29 (declined, backlog P2); the demo host's two skipped `hostSuite()` cases (plan 044 F7, backlog).

## Owner dispositions

Put to the owner on 2026-12-17 in one question set. The owner chose the recommended disposition for each:

| # | Answer | Where |
|---|---|---|
| F1 | "Execute as Task 14a" | Plan 049 Task 14a: seven bullets in `docs/security.md` § "0.5.0 audit", with every cited name checked by `security_guide_citations_name_existing_tests` |
| F2 | "Execute as Task 14b" | Plan 049 Task 14b: browsers and a build in `bench.yml`'s `ab` job; `bench/ab.ts` builds its base; `ab_job_installs_browsers_and_builds_both_sides` |
| F3 | "Amend plan 056 now" | Plan 056: a handoff "The recorded benchmark run is a hosted dispatch", with Task 6's command and the Verification line corrected |
| F4 | "Backlog P4" | `plans/backlog.md` "Attribute the rise in `validateCatalog`'s cost since plan 047" |
| F5 | Executed with F1 ("Execute as Task 14a") | Plan 049 Task 14a: `docs/compatibility.md`'s 1.0 criterion and release checklist step 2 |
