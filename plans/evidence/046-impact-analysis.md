# Plan 046 impact analysis: incremental validation, streaming and hydration

Swept on 2026-11-30 after Tasks 1 to 9. The sweep covers the root export (the acceptance record and `validatePatched`), `/sdk` (`streamElements`), `/surface` (the core and `createTransport`), `/react`, `/dom`, `/conformance/react`, the demo host, the starter, the proof, the outsider docs, the MCP and authoring surfaces, and plans 048 to 055 as readers of what this plan delivered. "Before" is `2c67f25` (Task 1, design only, no code; its `src/` equals plan 045's end). "After" is `acf27d5` (Task 9). Nothing is released: plan 049 publishes 0.5.0.

## Twelve impact areas

| Area | Impact and evidence |
|---|---|
| 1. Spec | Each task edited the section it changed. §7.2 has the pull form, the take bounds and the stream's own patches. §9.1 replaces "no incremental validation" with the `validatePatched` contract and says stream patches round-trip without being byte-identical to `diffTrees`. §10 has "Accepted trees" and the incremental path. §11 has the arrival skip, "Transport patches", "Reuse by identity", the portal declaration, single-draw hydration, streaming server rendering, Suspense and the overlay statement. §13 adds `validatePatched` to the root row and the two React-only suite cases. These match `src/validate/accepted.ts`, `patched.ts`, `src/sdk/stream.ts`, `src/surface/core.ts` and `src/react/renderer.tsx` as shipped. Task 9 found that its own premise, that `/conformance/react` may import `node:stream`, was wrong. §13 lists `/conformance/react` as a browser subpath ("may use DOM globals") and `portability.test.ts` allows it React and relative imports only, so the spec stays as it is. The skill's paraphrase reads otherwise (F4). |
| 2. Public API and formats | `register-0.5.0.json` has seven entries from this plan: `added` `validatePatched` (T3) and `PortalProps` (T8); `changed` `ElementStream` (T5, widened in place by T6), `ImplementationProps`, `implement` and `Implementation` (T8); and the extended `TransportOptions` (T4: `validator`, `limits`). Each `changed` entry names an existing heading ("streamElements: push reports a change, take builds the tree", "implement: declare portal use"), each has a behaviour test, and its host action appears in `docs/adopters-0.5.md`. No stored format changed. `git diff 2c67f25 acf27d5 -- conformance/` is empty: no corpus case, hash vector or patch vector changed. The stream emits only the four existing patch operations, so `validateTreePatch` and every port accept its patches. `ConformancePageApi` gains `hydrate`'s optional fourth argument and `draws()`, recorded under Added. Gaps: the README's root and `/react` rows and its streaming example (F1). |
| 3. Four laws | See "Laws per addition" and "Where a walk is skipped" below. Law 1 is untouched: only app implementations run, on the server and the client. Law 2 has one new mechanism: the record that lets a walk be skipped. Only the compiled walk and `validatePatched` write it, it is keyed by object identity and by the validator's facts entry, and no export reaches it. Laws 3 and 4 are untouched: no styling path, and `checkOffered` still runs before `authorize`. |
| 4. Validation | Every new input fails closed with the walk's own typed errors. `validatePatched` never produces an error of its own: any failure, double claim or thrown error on the incremental path returns `applyPatch` then `validateTree`'s result (`validate_patched_equals_whole_validation_on_a_fuzzed_patch_stream`). A take past `limits.bytes` or the expression bound returns `undefined`, and the limit is reported once the nodes close. A transport patch whose tree is invalid is `patch-failed` with the walk's errors. A stream patch is data, checked on the client by `validatePatched`. |
| 5. Styling | None. No task touched themes, recipes, design systems or CSS projection. The starter's five overlay implementations changed only their `implement` call. |
| 6. Interaction tiers | Local: the context build reuses an in-place child's context only when it was built under the same local-state object (Task 4), and `local_state_and_focus_survive_the_portal_mount` proves a `setLocal` write made in the hydration commit survives the portal mount (Task 8). `setState` and action: unchanged. `checkOffered` reads the record as membership, so an intent on a tree the host validated under larger limits is no longer walked again and rejected (`check_offered_reads_a_tree_its_validator_accepted_under_larger_limits`, CHANGELOG "Changed"). The Suspense browser case proves an intent raised after hydration carries the accepted revision. |
| 7. Performance | See the tables below. Gated and met: `patched.accept4900.cpuMs` 0.61 ms (budget 1), `streamE2e.4003.perFrame` 134 ms and 2.26 times (budgets 500 ms and 2.5 times), and the hydration render count (682 = 681 + 1 declared, in every run). Whole-tree arrival rows are unchanged (validation 1.6 ms either side). The every-change stream row (635 ms) is recorded, not gated, by the owner's choice, and plan 050 Task 9 owns it. Three budgets this plan does not own missed on the base and the head alike at load 8 to 9 (F9). In the 0.4.1 loop's bench, the coalesced client costs more per update while the totals are equal (F10). |
| 8. Portability | `src/validate/accepted.ts` and `patched.ts` import no host API (`accepted.ts` imports no values), and `/sdk`'s stream and `/surface` stay host-API-free (`portability.test.ts`). The streaming suite uses `renderToReadableStream`, which Node, Bun and browsers all run, and the pipeable form is proved in `react-ssr.test.tsx`. `validatePatched` is in `/validator.bundle.js` through the root re-export, with two foreign-realm cases in `validator-bundle.test.ts`. A port may omit the incremental path; one that has it must give the whole walk's results (`docs/conformance.md`). WebKit and Firefox: see Verification. |
| 9. Agent authoring | `liveframe gen`, the digest and the MCP tools are unchanged: `src/sdk/gen.ts` names no `portal`, and `src/mcp` and `src/authoring` do not call `streamElements`, `applyPatch` or `diffTrees`. `scripts/agent-acceptance/digest-run.ts` moved to `take()`. The portal break is a compile error, not a silent `undefined` (`undeclared_implementation_cannot_read_portal`), and the stream guide's loop runs from the guide's text (`sdk_guide_stream_loop_runs`). Gap: the guide's loop leaves `validator`, `llm` and `send` undefined, and two sentences are stale (F2). |
| 10. Docs and examples | Changed with their tasks: `docs/formats.md` (patch example), `docs/renderer.md` (patch prose, transport, the field table, overlays, "Server rendering and hydration", "Stream the server render"), `docs/security.md` (Arrival), `docs/conformance.md`, `docs/model.md` (Performance), `docs/sdk.md` (the loop), the migration and adopter notes, the CHANGELOG, and the skill's `references/renderer.md`. The demo host's client and its tests use `validatePatched` through one `validatorFor`, and its overlay primitives declare `portal`. Gaps: the README (F1); the stream guide (F2); `docs/security.md` does not say a tree changed after acceptance is not walked again (F3); the skill's host-API line (F4); stale text in plans 049, 050 and 054 (F5 to F7); the design note does not record what shipped differently (F8). |
| 11. Conformance | `rendererSuite()` gains `surface_streams_inside_suspense_with_the_same_markup`, and `rendererBrowserSuite()` gains `surface_hydrates_inside_suspense_without_recoverable_errors`. A throwing mutant and a `server-portal` mutant fail them. The starter, the proof and the demo host pass both unchanged. `/conformance/dom` defines neither case, since `/dom` has no server rendering. `conformancePage()` and `rendererSuite()` keep the portal declaration when they rebuild bindings. No corpus case changed, and the tree-patch cases still run `applyPatch` then a whole validation, which `validatePatched` must equal. `tree-rule-parity.test.ts` still names three implementations (the arrival walk, `renderElements`, `streamElements`). `validatePatched` is not a fourth: it calls the walk's own functions (`walk`, `checkReferences`, `checkFocus`, `seededWalk`, `frameChildren`), and the differential and mutation tests in `patched.test.ts` hold it to the walk. |
| 12. Reference hosts | Synapta: LF-35, LF-36 and LF-39 each have a filled `docs/adopters-0.5.md` row. What remains of LF-36 is in plan 050: the 1.5 times byte bound through a multi-node insert, and the every-change row. Synapta must keep an arriving tree's state inside the surface's own Suspense boundary, because state held above a pending sibling makes React client-render that sibling with no error (`docs/renderer.md`). Any adopter wrapper that rebuilds bindings must keep `{ portal: true }` (migration checklist). Clay: unaffected beyond the portal declaration for any overlay implementation it owns. |

## Laws per addition

| Addition (task) | Laws | What a forged or wrong input can do | Rejection test that holds it |
|---|---|---|---|
| Acceptance record (T2) | 2 | Nothing from data: the map is module-private and keyed by object and facts entry. A copy, another realm, another or wrapped validator, or totals past the limits in use are all walked. | `json_copy_of_an_accepted_tree_is_walked`, `tree_accepted_by_another_validator_is_walked`, `wrapped_validator_is_unknown`, `known_tree_over_the_cores_limits_is_rejected_with_the_walks_error`, `a_rejected_tree_is_not_recorded` (`accepted.test.ts`) |
| `validatePatched` (T3, T4) | 2 | A patch is accepted only when the base was accepted by this validator and every touched node passed the walk's checks; anything else is walked whole. | `validate_patched_equals_whole_validation_on_a_fuzzed_patch_stream`, `validate_patched_falls_back_for_an_unknown_base`, `unknown_kind_and_forbidden_child` and the other rejection cases (`patched.test.ts`); the two foreign-realm cases (`validator-bundle.test.ts`) |
| Transport on `validatePatched` (T4) | 2 | A patch whose tree is invalid is `patch-failed` and asks for the tree; the last valid view stays drawn. | `a_patch_whose_tree_the_validator_rejects_is_reported_and_asks_for_the_tree`, `a_patched_tree_is_drawn_without_a_second_walk` (`surface-transport.test.ts`); `patched_tree_with_an_invalid_row_draws_the_fallback` (`react-surface.test.tsx`, `dom-browser.test.ts`) |
| Reuse by identity in the core (T4, T7) | 2 | Nothing new reaches the renderer: reuse applies only to the accepted tree's own objects, and never while a node is recorded as failed. | `a_failed_node_still_blocks_reuse_of_its_ancestors`, `accepting_a_patched_tree_visits_only_the_touched_path` (`surface-core-work.test.ts`) |
| Pull stream and its bounds (T5) | 2 | A take past `limits.bytes` or the expression bound returns `undefined`; taken trees are not recorded as accepted. | `taken_trees_fit_the_byte_budget` (`sdk-stream.test.ts`), `stream_counts_open_shells_against_the_tree_expression_bound` (`elements-bindings.test.ts`), `tree-rule-parity.test.ts` |
| Stream patches (T6) | 2 | A tampered stream patch is rejected on the client. | `tampered_stream_patch_is_rejected_by_validate_patched` (`sdk-stream.test.ts`) |
| Portal declaration, single-draw hydration (T8) | 1 (untouched), 2 | An undeclared implementation cannot read `portal` (a compile error). The renderer still validates on the server and the client. | `undeclared_implementation_cannot_read_portal` (`react-types.test.tsx`), `hydration_reports_no_recoverable_error` (`react-browser.test.tsx`) |
| Streaming server rendering, Suspense (T9) | 2 (server half) | An invalid tree streamed inside a boundary draws the fallback and calls no implementation. Portal content drawn on the server fails hydration. This case is where law 2's server half and the portal rule meet adopters. | `invalid_tree_streams_the_fallback`, `server_markup_omits_portal_content` (`react-ssr.test.tsx`); the suite case's invalid variant; `suspense_hydration_case_passes_with_an_overlay_and_catches_portal_content_on_the_server` (`conformance-renderer-browser.test.tsx`) |

## Where a walk is now skipped

Writers: the compiled walk, on `ok` (`src/validate/tree.ts:138`), and `validatePatched` on an incremental accept (`src/validate/patched.ts:43`). Nothing else writes the record.

| Site | Record read that allows the skip | Reached from |
|---|---|---|
| The surface core's `check` (`src/surface/core.ts:1118`) | `acceptedWithin(input, knownFacts(core)?.key, limits)`: this core's validator recorded this very object, with totals within the core's limits. | `<Surface>`, `/dom` `mount`, `createTransport`'s draw, `<Preview>` |
| `checkOffered` (`src/validate/offered.ts:36`) | `acceptedBy(tree, facts)`, membership only. It ignores the totals, because a host may have accepted the tree under larger limits. | `handleIntent` (`src/host/intent.ts:481`) with `served.validator`, and so `createSession` |
| `validatePatched` (`src/validate/patched.ts:37`) | `acceptedWithin(base, key, options.limits)`. Only the untouched part of the base is skipped: touched nodes run the walk's checks, and any failure walks the result whole. | `createTransport`'s `patched` step, the demo client, `bench/stream-e2e.bench.ts`, adopters |

Side effect for plan 050 (LF-31): R9's `validator.validateTree` (`checkTree`, `src/host/render.ts:198`) is the compiled walk, so it writes the record, and the first `checkOffered` on a tree `renderPlacement` served no longer walks it. Plan 050 Task 2 assumed otherwise and has been amended (F6).

## Code-quality sweep

- **Register.** Every `changed` entry has its migration heading, a behaviour test, a CHANGELOG line and its host action in the adopter notes. The `added` entries (`validatePatched`, `PortalProps`) have CHANGELOG lines. The API gate passed inside `bun run check` at each task.
- **Corpus and vectors.** Unchanged: no diff under `conformance/` between `2c67f25` and `acf27d5`.
- **Three implementations.** `tree-rule-parity.test.ts:15-18` still names the arrival walk, the SDK build pass and the stream build, and gives all three one verdict. Task 5 put back its check that each taken tree passes the walk under the same limits.
- **One owner per structure.** `src/validate/accepted.ts` owns the record, `src/validate/patch.ts` the node index and its carry (`indexTree`, `keepIndex`), and `src/validate/tree.ts` the limits comparison (`acceptedWithin`) beside `DEFAULT_LIMITS`.
- **Departures from the design note** are now listed in its "As shipped" section (F8).

## Before and after

Host: AMD Ryzen 9 PRO 7940HS, 16 logical CPUs, Bun 1.4.5, Linux 7.3.5-2-cachyos. One run per side, sequential, at load 7 to 12, so every wall-clock row is indicative. Before runs the base commit's own `bench/` and `src/` in a worktree. After runs the head's. Under `--json` a missed budget is reported, not thrown.

### Patched accept (`bench/patched.bench.ts`, new in Task 4; CPU ms per one-row `set` at 4,900 nodes)

| Row | Before (`2c67f25`) | After (`acf27d5`) |
|---|---|---|
| apply, accept and context build (gate under 1 ms) | 9.3 ms: Task 1's M1 on this pipeline at 4,903 nodes (apply 1.0, validate 5.4 to 5.6, reuse 0.9, context build 1.6); the bench did not exist | 0.610 ms CPU, 0.457 ms wall |

### Stream end to end at 4,003 nodes, 4-character chunks

| Row | Before | After |
|---|---|---|
| `bench/stream-e2e.bench.ts` per frame (gates 500 ms, 2.5 times) | none (new in Task 7) | 133.7 ms, client 88.3, 226 updates, 2.26 times |
| `bench/stream-e2e.bench.ts` every change (recorded) | none | 635.2 ms, client 544.8, 4,002 updates, 4.36 times |
| 1,003 nodes, per frame / every change | none | 21.6 ms / 78.1 ms |
| The request's reproduction (Synapta, 0.4.0 loop) | 16.0 s, 3 times the document | — |
| `bench/stream-loop.bench.ts` per tree (the 0.4.1 client: `applyPatch` then a whole walk) | 15,559 ms (host 5,363, client 10,196), 5.48 times | 10,811 ms (host 305, client 10,506), 4.33 times |
| `bench/stream-loop.bench.ts` coalesced, three runs | 80 / 160 / 120 ms; client 27 / 83 / 50 over 4 / 6 / 5 updates | 117 / 112 / 121 ms; client 65 / 66 / 73 over 4 updates each (F10) |
| `bench/stream-elements.bench.ts`, agent-home (budget 3 times) | a tree per change: 2.66 times `renderElements` | a take per push 2.77 times, one take 2.00 times |

### Whole-tree arrival (`bench/streaming.bench.ts`, agent-home, ms per arrival)

| Row | Before dev / prod | After dev / prod |
|---|---|---|
| `validationMs` | 1.6 / 1.6 | 1.6 / 1.6 |
| `reuseMs` | 0.3 / 0.3 | 0.3 / 0.3 |
| `reactWorkMs` | 2.1 / 1.1 | 2.2 / 1.0 |
| `validationAndReactMs` | 3.7 / 2.6 | 3.7 / 2.5 |

### Patched arrival (`bench/streaming.bench.ts --patches --production`)

| Row | Before | After |
|---|---|---|
| `applyMs` (before: `applyPatch`; after: `validatePatched`) | 0.4 | 0.3 |
| `validationMs` (the surface's walk) | 1.3 | 0 (the record answers) |
| `reactWorkMs` | 1.0 | 0.9 |
| `endToEndMs` | 2.8 | 1.2 |

### Hydration (`bench/streaming.bench.ts`)

The before tree is agent-home, 679 nodes. Task 8 added one open dialog to the bench's mount tree, so the after tree has 681 nodes, one of them declared.

| Row | Before dev / prod | After dev / prod |
|---|---|---|
| `hydrateRoot` renders | 1,358 (679 + 679) / 1,358 | 682 (681 + 1) / 682 |
| `hydrateRoot` wall ms | 67.3 / 14.6 | 23.0 / 7.2 |
| `createRoot` renders | 679 / 679 | 681 / 681 |
| `createRoot` wall ms | 22.1 / 13.6 | 22.0 / 11.2 |
| `declaredRedraws` | — | 1 / 1 |

### Validator (`bench/ab.ts 2c67f25 bench/validator.bench.ts`)

`bun bench/ab.ts 2c67f25 bench/validator.bench.ts --runs 5 --threshold 1.05 --gate agent-home.compiledCpuMs core-queue.full.compiledCpuMs git-status.compiledCpuMs synthetic-queue.compiledCpuMs`: 10 rounds at load 8 to 46 (unrelated work on the host). Verdict **inconclusive**: no gated interval lies wholly above 1.05, and every control interval is as wide as the head's. The bindings budget (`bindings: 50 when`, 1.75 µs/node) failed every run on both sides, which is F9.

| Row | head/base [95%] | control/base [95%] |
|---|---|---|
| `agent-home.compiledCpuMs` | 1.085 [0.919, 1.214] | 1.071 [0.886, 1.144] |
| `core-queue.full.compiledCpuMs` | 0.995 [0.577, 1.130] | 0.927 [0.683, 1.084] |
| `git-status.compiledCpuMs` | 1.003 [0.743, 1.395] | 0.932 [0.673, 1.061] |
| `synthetic-queue.compiledCpuMs` | 0.972 [0.846, 1.186] | 1.040 [0.769, 1.227] |

The walk's added work is the depth compare and the `skip` check per node, plus one frozen record and one `WeakMap` write per tree. A quiet-host run is still owed (F9).

## Findings and dispositions

| ID | Finding | Recommended | Disposition |
|---|---|---|---|
| F1 | `README.md`'s streaming example still applies a patch with `applyPatch` and says `<Surface>` "validates the whole tree on arrival". The root row omits `validatePatched`, the `/react` row omits the portal declaration, and the `/sdk` row omits `renderElements` and `streamElements` (that last gap predates this plan). | execute | Executed in Task 10a. |
| F2 | `docs/sdk.md`'s stream guide still says `<Surface tree={shown}>`, though the loop no longer keeps `shown`. `end()`'s comment says "the same result" although its revision is one past the last take. `validator`, `llm` and `send` are undefined. The backlog entry "Make the streaming guide's loop self-contained and exact" names plan 046, and only its A3 had shipped (Tasks 5 and 6). | execute | Executed in Task 10a; the backlog entry is closed. |
| F3 | `docs/security.md` does not say that a validator remembers each tree object it accepted, so a tree changed in place afterwards is not walked again by `<Surface>`, the core, `checkOffered` or `validatePatched`. The spec calls it a caller error (§10). | execute | Executed in Task 10a. |
| F4 | The `liveframe-execution` skill's "Host-API-free core" line lists `/conformance/react` beside `/store/fs` as if each could import `node:`. That misled Task 9's premise. | execute | Executed in Task 10a. |
| F5 | Plan 049 names `bench/stream-loop.bench.ts` as plan 046's stream gate and "patch bytes under 1.5 times" as its budget. It also says `hydrateRoot` draws twice, and its `hydration_renders_each_node_once_in_production` does not allow the declared redraw. | execute (amend plan 049) | Executed in Task 10a. |
| F6 | Plan 050 Task 2 says `renderPlacement` never writes the record, so the first intent walks again. R9's compiled walk writes it now. It also proposes a limits field, which the totals make unnecessary. Its Task 9 and handoff say the index carry lives in the record, but it lives in `patch.ts`'s cache (Task 2's deviation), and they describe the 0.4.0 `applyPatch`. | execute (amend plan 050) | Executed in Task 10a. |
| F7 | Plan 054 names `bench/stream-loop.bench.ts` as "gated by plan 046" in its handoff, Tasks 7 and 9, its files, its impact task and its verification. The gate is `bench/stream-e2e.bench.ts`. | execute (amend plan 054) | Executed in Task 10a. |
| F8 | The design note states the planned forms where Tasks 2 to 9 shipped otherwise: the record's id set, two walked nodes per `set`, the sibling passes, the transport's validator, the take bounds, the per-frame-only gate, H.5 unreachable, and the readable stream in the suite. | execute ("As shipped" section) | Executed in Task 10a. |
| F9 | At load 8 to 9, three budgets this plan does not own missed on the base and on the head alike: `bindings: 50 when` (2.06 against 1.75 µs/node), the `stream-elements` expressions row (1.41 and 1.35 times against 1.3) and production focus continuity (0.7 against 0.5 ms). Tasks 2 and 3 each asked for a quiet-host validator A/B, and the take-per-push margin is thin (2.77 against 3 times). | backlog (fold into "Re-run the full benchmark suite on a quiet host") | Backlog: an update on [Re-run the full benchmark suite on a quiet host](../backlog.md#re-run-the-full-benchmark-suite-on-a-quiet-host); the margin is its own P4 entry, [Widen the take-per-push margin](../backlog.md#widen-the-take-per-push-margin-of-benchstream-elementsbenchts). |
| F10 | In `bench/stream-loop.bench.ts`'s coalesced loop at 4,003 nodes (the 0.4.1 guide's client: `applyPatch` then a whole walk), the client costs about 16 to 18 ms per update after, against 7 to 14 before, with equal totals, because the host side fell. The cause is unverified; the first suspect is a per-insert slice of one long child array within one patch, which plan 050 Task 9 removes. | execute (amend plan 050 Task 9 to measure the row) | Executed in Task 10a, as part of F6's amendment. |
| F11 | Found while running the plan's verification. With `LIVEFRAME_BROWSER=webkit`, Task 9's two progressive-stream cases fail every time: React's async module bootstrap is fetched but not run while the response is open, so the guide's "hydrates beside a pending boundary" did not hold in WebKit. Firefox passes the whole suite. | execute | Executed in Task 10b: an inline IIFE bootstrap, timer-polled waits, a pinned module-bootstrap case, and the WebKit statement in `docs/renderer.md`, spec §11 and the CHANGELOG. |

The owner approved every recommended disposition on 2026-11-30: "Execute all (Recommended)" for F1 to F8, and "As recommended (Recommended)" for F9 and F10, and "Execute as Task 10b (Recommended)" for F11.

## Carried to later plans

- **Plan 048.** Its overlay helpers use the `{ portal: true }` declaration (LF-50).
- **Plan 049.** Runs `bench/streaming.bench.ts --production` as a stage, gates the hydration count on the cap tree, confirms `bench/patched.bench.ts` and `bench/stream-e2e.bench.ts` in the stage list, and runs F9's quiet-host benches.
- **Plan 050.** Task 2 builds on the record, Task 8 adds the multi-node insert and the 1.5 times gate, and Task 9 extends the index carry, owns the every-change row and measures F10's row.
- **Plan 052.** Its DOM registry's overlay kinds use the declaration.
- **Plan 053.** Nested surfaces under server rendering build on Task 9's Suspense result.
- **Plan 054.** Adds `errors` to `push()`'s `{ changed }` as a widening, and adds its rows to `bench/stream-e2e.bench.ts`.
- **Plan 055.** Its overlay capture builds on the declaration.

## Verification

- **Benches.** The rows above, run stage by stage at `2c67f25` and at `acf27d5` (`bench/streaming.bench.ts` plain, `--production` and `--patches --production`; `stream-loop` three times per side; `stream-elements` once per side), plus `patched`, `stream-e2e` and `validator` on the head. The validator A/B is reported above. The chained `bun run bench` was not run as one command, because its first stage, `validator`, exits on the `bindings` budget that fails on both sides (F9), and `&&` would stop every later stage. Every plan-owned gate passed: `patched.accept4900.cpuMs`, `streamE2e.4003.perFrame.ms` and `.patchBytesRatio`, the hydration and `createRoot` render counts, and `stream-elements`' 3 times ratios.
- **`bun run check`.** The first run, after Task 10a at load 16, passed build, gen, typecheck, lint and format. Its tests had 2,452 pass, 6 skip and 55 fail, all in `react-browser.test.tsx`: one 5 s timeout (`implementation_failed_event_names_node`) closed the browser context and the rest cascaded. That file passed alone, 69 of 69, at load 27. A second run after Task 10b failed typecheck on the fixture's `string | undefined` bundle, which is now fixed. The third run, at load 19, passed whole: 2,508 pass, 6 skip, 0 fail.
- **`bun run demo:test`** passed (99), and **`bun run guide:test`** passed.
- **`bun run release:gate`** fails at "liveframe mcp over stdio" (`SdkError: Connection closed`), after the starter's steps pass. This is plan 045's F11, backlogged P1 as "Make the archive gate's MCP step pass again" for plan 049, and it predates this plan.
- **Other engines.** `LIVEFRAME_BROWSER=firefox bun run test`: 2,506 pass, 7 skip, 0 fail. `LIVEFRAME_BROWSER=webkit bun run test`: 2,498 pass, 13 skip, and 2 fail, Task 9's progressive cases (F11). After Task 10b, `react-browser.test.tsx` passes whole in WebKit (70) and in Firefox (70), and the three stream cases pass in Chromium too. The whole WebKit suite was not run again, since Task 10b touched only that file and the docs.
- **The plan's named test list** (`patched`, `patch-differential`, `tree-rule-parity`, `sdk-stream`, `react-ssr`, `conformance-renderer-browser`) runs inside `bun run check`. The plan lists `validate-patched.test.ts`; the file is `patched.test.ts`.
