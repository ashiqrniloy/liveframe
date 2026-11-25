# Plan 043 impact analysis — 0.5.0 scope, stored documents and content integrity

Swept on 2026-11-25 after Tasks 1–10. The sweep covers the core, the starter companion (`starter.ui@2`), the CLI (`liveframe check`, `liveframe migrate`, `liveframe mcp`, `liveframe preview capture`), the release scripts and the outsider docs. "Before" is `c80afa3` (Task 4 complete, before the content-integrity and URL work of Tasks 5–8). "After" is `3b14a49` (Task 10). Nothing is released: plan 049 publishes 0.5.0.

## Twelve impact areas

| Area | Impact and evidence |
|---|---|
| 1. Spec | Every task edited the section it changed: §5 "URL strings" (`hosts`, the relative-only rule, `urlHosts`), §7.4 (the placement's `widget.hash` and "Content pins"), §7.5 (the capture allowlist, matcher and backend contract), §7.7 (rules 5–8: `admit`, install `urlHosts`), §10 (the `urlHosts` bullet and the failing-case row), the error-kind table (`not-admitted`) and §13 (rule 5, the stored-document rule; the `check`, `migrate` and `mcp` CLI bullets; what the package ships). One gap: §13's `AuthoringConfig` field list left out `captureAllowHosts` and `exposeMeta`, and the config had no `urlHosts` (F4, executed). |
| 2. Public API and formats | `register-0.5.0.json` holds 24 entries: 4 `added`, 18 `widened` and 2 `changed` (`AuthoringConfig`, `capture`). `register-0.5.0-starter.json` holds 72 `added` (`catalogV2`, `implementationsV2` and the `./v2/*` exports); the QuickJS and A2UI registers are empty. Schemas changed: `placement.json` (`widget.hash`) and the five schemas that carry the `url` keyword (`hosts`, `schemes: []` beside `relative: true`). Every format change is optional, so every 0.4.1 document keeps its meaning. The archive gains `scripts/release/api/register-*[0-9].json` for `liveframe check`'s break table. |
| 3. Four laws | See the table below. Every addition fails closed, and each has a rejection test. |
| 4. Validation | New inputs are validated with typed errors: `widget.hash` (`invalid-document` at `/widget/hash`), a rule's `hosts` (`invalid-document` at the prop schema), `urlHosts` (`/urlHosts[/<i>]` on `compileValidator`, `createPreview`, `createAuthoring` and now `liveframe mcp`), `allowHosts` (`CaptureError("unknown-name")` at `/allowHosts` before a page opens), `captureAllowHosts`, `trustDrafts` (exactly `true`, else exit 2 at `/runner`), and the CLI's usage errors (exit 2). `liveframe check` fails closed on a format it cannot decide without the install, and never calls an unknown file valid. |
| 5. Styling | None — no task touched themes, recipes, design systems or CSS projection. `starter.ui@2` reuses the starter's themes, design system and styles unchanged. |
| 6. Interaction tiers | With `admit`, an action now loads and admits the stored placement before `authorize` and `dispatch` (spec §7.7 rules 5 and 8), so an action costs one more placement load and two admissions. Without `admit`, the action path is unchanged (`no_admit_hook_changes_nothing`). `setState` admits after its existing load, before the write. Local interaction is unchanged. |
| 7. Performance | See the bench table below. No regression attributable to the plan: every moved row moves within the noise seen on this host at load 7–10, and no gate changed. The `agent-home` ≤ 1.5 µs/node, reused-catalog and bindings gates fail on this host before and after. Tasks 5, 7 and 8 each asked for a quiet-host rerun; plan 049 Task 10 owns it (backlog "Re-run the full benchmark suite on a quiet host"). |
| 8. Portability | The core stays host-API-free. `src/url.ts` adds no `URL` global and no regular expression in the checker. `captureRequestAllowed` (`src/preview/capture/index.ts:143`) parses the browser's already-normalised request URL with the standard `URL` global, which Bun, browsers and other runtimes have; only `playwright.ts` touches Playwright. `src/store/migrations.ts` imports only a type. File access lives in `src/cli/check.ts` and `src/cli/migrate.ts`. |
| 9. Agent authoring | `liveframe gen` digests print `; hosts …` and `url≤2048(relative)`, and `invalid-prop` names the hosts it expected (`on host …`, or the deployment's list). `liveframe mcp` refuses a config that names neither a runner nor `trustDrafts: true` with one error naming both options and the exact QuickJS line. An MCP server could not check drafts against the deployment's `urlHosts` in a typed config (F4, executed). |
| 10. Docs and examples | Guides changed with their tasks: compatibility (stored documents, the 0.5.0 gate, check and migrate, criteria for 1.0), packages, host (admit, URL narrowing), security (pins, admit, the browser policy), formats, preview, MCP, getting started (runs `liveframe check`), migration-0.5 and adopters-0.5. Gaps found: the checklist's MCP row described the pre-Task 10 default and the authorship row did not name `admit` (F1); the CHANGELOG put the capture break under "Added:" (F2); the adopters LF-20 row repeated sentences (F3); and the docs did not say how to recover from a crash during `migrate --write` (F5). All executed. |
| 11. Conformance | `storeSuite` gains `store_round_trips_a_pinned_placement` (22 cases, 23 with `reopen`). `catalogSuite` is unchanged; `starter.ui@2` passes it and the renderer server suite. Corpus additions only: `placement/valid-pinned.json`, `placement/invalid-hash.json`, `catalog/url-hosts.json`, `catalog/url-hosts-malformed.json`, `catalog/url-relative-only.json`, `catalog/url-schemes-empty.json`, `ui-tree/url-hosts-valid.json`, `ui-tree/url-hosts-off-list.json` and `common/url-hosts-catalog.json`. No existing case or hash vector changed. The corpus replay from `v0.2.3` passed with 0 exceptions. Valid coverage per stored format is thin (F7, backlog). A custom `CaptureBackend` has no conformance check (F9, backlog). |
| 12. Reference hosts | Synapta's 0.4.0 evaluation is the source of LF-19, LF-20, LF-26 (0.5.0 half) and LF-63, each with a filled `docs/adopters-0.5.md` row. Signatures, allowlists and revocation stay Synapta's, behind `admit`. Clay is unaffected: no styling or renderer change. |

## Laws per addition

| Addition (task) | Laws | Rejection test that holds it |
|---|---|---|
| Corpus replay (T2) | 2 | `replay_fails_when_a_once_valid_case_is_now_invalid`, `replay_exception_needs_a_register_break_entry` (`corpus-replay.test.ts`) |
| `liveframe check` (T3) | 1, 2 | `check_never_executes_package_code`, `check_skips_unknown_documents_and_never_calls_them_valid` (`cli-check.test.ts`) |
| `liveframe migrate` (T4) | 2 | `migrate_write_validates_before_it_writes`, `migrate_never_rewrites_a_package` (`cli-migrate.test.ts`) |
| `widget.hash` pin (T5) | 1, 4 | `pinned_placement_refuses_a_swapped_package_before_any_runner`, `pinned_placement_refuses_on_a_warm_verified_cache`, `placement_hash_must_be_a_package_hash` (`store-load.test.ts`) |
| `HostWiring.admit` (T6) | 1, 4 | `admit_false_refuses_the_load_and_no_runner_runs`, `admit_throw_or_non_true_fails_closed` (`host-render.test.ts`), `admit_refuses_an_intent_before_dispatch` (`host-intent.test.ts`), `admit_is_called_for_each_library` (`runner-dependencies.test.ts`) |
| `url.hosts` (T7) | 2, 4 | `url_hosts_case_table`, `url_pattern_agrees_with_check_url_on_hosts`, `tree_with_off_list_image_is_invalid_prop_at_the_prop`, `url_rule_rejects_a_malformed_host_entry_at_install` (`url.test.ts`) |
| `urlHosts` (T8, T11a) | 2, 4 | `url_hosts_option_never_widens_a_catalog_rule`, `two_url_hosts_lists_do_not_share_a_cached_validator`, `empty_url_hosts_blocks_every_absolute_url` (`validator-rules.test.ts`), `host_pipeline_rejects_a_runner_tree_with_an_off_list_image` (`host-render.test.ts`), `mcp_config_url_hosts_reach_authoring` (`cli-mcp.test.ts`) |
| Relative-only rule and `starter.ui@2` (T9) | 2 | `relative_only_rule_refuses_every_scheme_and_says_so` (`url.test.ts`), `starter_image_src_follows_the_decision` (`packages/starter`) |
| Capture allowlist (T9) | 4 | `capture_makes_no_request_to_an_off_list_host`, `capture_refuses_a_malformed_allowlist_before_opening`, `capture_request_matcher_allows_the_origin_and_listed_hosts_only` (`preview-capture.test.ts`), `capture_of_a_tree_with_an_off_list_image_makes_no_request` (`proof/tests/preview-capture.test.ts`) |
| `trustDrafts` (T10) | 1 (at authoring time) | `mcp_refuses_to_start_without_runner_or_trust_drafts`, `mcp_trust_drafts_must_be_exactly_true` (`cli-mcp.test.ts`) |

## `docs/security.md` against what shipped

Re-read against the source at `3b14a49`:

- **The pin.** `:8` and `:107` say a pin is compared before verification and before the cache, that a record without a string `hash` is refused, and that an unpinned placement accepts a recomputed hash. This matches `src/store/load.ts` and the Task 5 tests.
- **`admit`.** `:8` and `:106` say the hook gets verified identities before any runner call, state write or `dispatch`, that only `true` admits, and that the text is fixed. This matches `loadAdmitted` in `src/host/render.ts` and its three call sites.
- **`hosts` and `urlHosts`.** `:78` and `:108` match `checkUrl`, `narrowUrl` and the compile sites. They name `compileValidator`, `Installs`, `createPreview` and `createAuthoring`; `liveframe mcp` reaches `createAuthoring` (F4).
- **Capture.** `:96` matches `playwrightBackend` and `captureRequestAllowed`. The guide does not say that `data:` and `blob:` URLs are allowed. Neither leaves the page, so this is not a misstatement.
- **`trustDrafts`.** `:134` matches `mcp()`. The checklist's MCP row did not (F1).

## Code-quality sweep

- **CHANGELOG.** Every `register-0.5.0*.json` entry has a CHANGELOG line, including the starter's `./v2/*` exports, which share one bullet. The capture break sat under "Added:" (F2, executed).
- **Breaks.** Each of the two `changed` entries has a heading in `docs/migration-0.5.md` with before, after and an adopter checklist ("Capture blocks requests off the preview page's origin", "liveframe mcp needs a runner or trustDrafts"). Each has a behaviour test and a host action quoted in `docs/adopters-0.5.md` (`register_host_actions_appear_in_adopter_notes`).
- **Survey findings S1–S7.** All are closed in task notes:
  - S1 and S2: Task 1 (the rule binds from 0.5.0) and Task 2 (empty exception list).
  - S3: Task 10.
  - S4: Task 1 (`starter.ui@2`) and Task 9 (built).
  - S5: Task 7 (one pass, a differential test).
  - S6: Task 8 (the cache key).
  - S7: Task 9 (`open(url, { allowHosts })`).
- **Corpus and hashes.** No existing corpus file or hash vector changed.

## Benches before and after

Host: AMD Ryzen 9 PRO 7940HS, 16 logical CPUs, Bun 1.4.5. Each stage ran once per side, base first, at the load shown, so every wall-clock row is load-sensitive.

| Stage | Row | Before (`c80afa3`) | After (`3b14a49`) |
|---|---|---|---|
| host (load 7.8 / 7.8) | pipeline overhead (gate 0.2 ms) | 0.1024 ms | 0.1033 ms |
| | intent pipeline | 0.0232 ms | 0.0134 ms |
| | `renderPlacement` verified hit, `memoryStore` | 9.30 ms | 8.99 ms |
| | `renderPlacement` uncached, `memoryStore` | 24.52 ms | 27.19 ms |
| | `loadPlacement` verified hit, `memoryStore` | 4.10 ms | 3.64 ms |
| | `loadPlacement` uncached, `memoryStore` | 11.05 ms | 10.71 ms |
| | HTTP `setState` CPU | 0.665 ms | 0.875 ms |
| | `checkPackages` per package | 0.813 ms | 0.907 ms |
| validator (load 7.4 / 9.3) | `agent-home` compiled, µs/node (gate 1.5) | 1.802 (failed) | 1.726 (failed) |
| | `core-queue.full`, µs/node | 1.805 | 1.901 |
| | `compileValidator` reused-catalog hit (gate 0.25 ms) | 0.2514 ms (failed) | 0.2297 ms |
| | `compileValidator` first compile | 1.551 ms | 0.952 ms |
| | 64 cached pairs: hit / miss with the cache full | 0.2596 / 0.8406 ms | 0.2669 / 0.7319 ms |
| | bindings, 50 `when`, µs/node (gate 1.75) | 2.215 (failed) | 1.959 (failed) |
| | CPU: compile first / catalog / manifest | 0.906 / 0.320 / 0.024 ms | 0.847 / 0.351 / 0.026 ms |
| | `url-hosts`: one 2,048-character URL with `hosts` | — | 4.791 µs |

The uncached render (+11%), HTTP `setState` CPU and `checkPackages` rows rose. The pin and `admit` add work only for a pinned placement or a wiring with `admit`, and neither appears in `bench/host.bench.ts`. The URL work adds one `rule.hosts === undefined` test per URL value with a scheme. Other rows of the same stage fell by similar amounts, so this is noise at load 8. Task 7's interleaved A/B (`bench/ab.ts`) was inconclusive for the same reason. Plan 049's quiet-host pass decides.

## Findings and dispositions

| ID | Finding | Disposition |
|---|---|---|
| F1 | `docs/security-checklist.md` "Agent drafts under `liveframe mcp`" row still said that without `config.runner` drafts run with the process's permissions and the server warns. It cited `default_runner_warns_on_stderr`. The "Package authorship" row did not name `admit`. | Executed in Task 11a. |
| F2 | `CHANGELOG.md` listed the capture default, a `changed` register entry with a migration heading, under "Added:". | Executed in Task 11a: moved under "Changed:". |
| F3 | The LF-20 row of `docs/adopters-0.5.md` repeated sentences and had stray "None." fragments. The cause: register `hostAction` strings began "None. …", and `CaptureOptions` repeated `capture`'s action. | Executed in Task 11a: the strings and the row are rewritten. |
| F4 | `AuthoringConfig` had no `urlHosts`, so a typed `liveframe mcp` config could not check drafts against the deployment's hosts (`createAuthoring` could). Spec §13's config list also left out `captureAllowHosts` and `exposeMeta`. | Executed in Task 11a. |
| F5 | The docs did not say that a crash part-way through `liveframe migrate --write` can leave some files migrated and that rerunning finishes the job. Only Task 4's notes said so. | Executed in Task 11a: `docs/compatibility.md`. |
| F6 | Plan 045 Task 2 said the pin and `admit` both run in `loadPlacement`, but `admit` runs in the host's `loadAdmitted`. | Amended in plan 045 during this sweep. |
| F7 | Valid corpus coverage is thin (12 once-valid cases at `v0.2.3`, 46 at `v0.4.1`), so the replay proves little per stored format. | Backlog P3: [Add valid corpus cases for every stored format](../backlog.md#add-valid-corpus-cases-for-every-stored-format). |
| F8 | Browser and timing tests time out under load in full `bun run check` (Tasks 3, 8 and 9; this sweep: `dom_law_4_a_renderer_that_forwards_set_local_fails_only_its_rule`, a `goto` timeout, 23/23 alone). | Backlog P3: [Stop browser and timing tests timing out under load](../backlog.md#stop-browser-and-timing-tests-timing-out-under-load-in-bun-run-check). |
| F9 | No conformance check proves that a custom `CaptureBackend` enforces `allowHosts`. | Backlog P4: [Give custom capture backends a conformance check](../backlog.md#give-custom-capture-backends-a-conformance-check-for-allowhosts). |

The owner approved every recommended disposition on 2026-11-25: "Approve all (Recommended)".

## Carried to later plans

- **Plan 045.**
  - Any new load path (`Store.load`) keeps the pin inside `loadPlacement`. `admit` keeps running after it in `loadAdmitted` (F6 amendment).
  - After `deletePackage`, the pin is the only protection against a new hash under an old version.
  - `liveframe-served/1` joins `liveframe check` and the corpus replay (045's handoff at line 44).
  - A revived `Served` does not skip `admit`'s action-time load.
- **Plan 053.** Every placement shape and `placementHistory` record carries `widget.hash`. The stored-document rule binds the revision and rebase fields from their first release (053's handoffs at lines 32 and 43).
- **Plan 049.**
  - The quiet-host bench pass covers Tasks 5, 7 and 8's open reruns.
  - The `--registry` guide run needs a published release with `liveframe check`.
  - Its CHANGELOG rule ("`Changed` entries that link each break's heading") now holds for both 0.5.0 breaks.

## Verification

- `bun run check` before Task 11a: build, gen:check, typecheck, lint and format clean. Tests: 2,273 pass, 6 skip, 1 fail (`dom_law_4_a_renderer_that_forwards_set_local_fails_only_its_rule`, `goto` timeout, load 8–10, 1,848 s). That file passed alone, 23 of 23.
- `bun --conditions liveframe:source scripts/release/corpus-replay.ts --from v0.2.3`: 4 tags, 0 exceptions, 0.4 s.
- `bun src/cli/liveframe.ts check packages/starter/src`: exit 0 (2 files, 0 failed, 0 skipped). `bun src/cli/liveframe.ts migrate packages/starter/src --to 0.5.0`: "nothing to migrate", exit 0.
- `bun run check` after Task 11a: build, gen:check, typecheck, lint and format clean. Tests: 2,265 pass, 6 skip, 10 fail at load 12–17, all browser or timing cases in `conformance-renderer-browser`, `proof/tests/conformance-browser`, `proof/tests/mcp-capture` and `validator-bundle`. Each file passed alone (49 of 49), so this is F8.
- The before-and-after runs of `bench/host.bench.ts` and `bench/validator.bench.ts` above.
