# Release readiness review for 0.5.0

The review uses the published candidate `0.5.0-rc.1` at commit `785564b` (tag `v0.5.0-rc.1`) and protected Publish run [51022206621](https://github.com/ashiqrniloy/liveframe/actions/runs/51022206621). The [candidate registry record](056-release-candidate.md) has the full verification. The [acceptance log](056-acceptance.md) reports 772 pass, 0 pending, 0 declined, 19 n/a, 0 fail and 0 unmapped over plans 050–055 and 057; plan 049's regenerated log reports 712 pass, 15 declined, 47 n/a, 0 fail and 0 unmapped. The [benchmark record](056-bench.md), [agent evaluation](056-agent-evaluation.md), [agent acceptance](056-agent-acceptance.md) and [adoption gate](056-adoption-gate.md) are the other inputs.

## Owner go

The owner answered both questions verbatim on 2026-12-22:

> Approve all proposed dispositions and go

1. **Deferrals and findings:** approved all proposed dispositions. Every proposed deferral below is **deferred with owner approval** and recorded in the [go decision log](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md); Task 7 F5 and F7–F10 are fixed (closed with no change required), and the two first-pass evaluation falls are accepted as one-run variation, not a release threshold. No code or threshold changes precede 0.5.0.
2. **Release:** **Go** — publish `0.5.0` from protected CI under `latest` and move `next` to `0.5.0`. Recorded in the [go decision log](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md).

No request row is open under the adoption gate (64 delivered, 1 declined, 0 open), so the gate is met.

## Release scope

The [gates decision](../../decision-logs/2026-12-20-2324-release-0-5-0-gates.md) records the scope as built: every LF item of plans 043–055 and 057 shipped; no whole item is moved out of 0.5.0. The [adoption gate](056-adoption-gate.md) has 48 request rows, 17 raised backlog rows and 6 boundary decisions: **64 delivered, 1 declined (G29), 0 open**. LF-23's `AbortSignal` was declined within a delivered row ([decision](../../decision-logs/2026-11-26-0037-intent-boundary-for-0-5-0.md)), as were LF-43's "larger events" ([decision](../../decision-logs/2026-11-30-1058-carriers-navigation-and-parent-kinds-for-0-5-0.md)), LF-40's `@scope` mode ([decision](../../decision-logs/2026-12-08-2003-shortcuts-drag-drop-and-embedding-for-0-5-0.md)) and LF-53's `$count` ([decision](../../decision-logs/2026-12-12-1425-template-language-data-bound-surfaces-and-stream-repair.md)); G29 is declined with the owner holding the Windows forced-colours and assistive-technology audit ([decision](../../decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md)); the atomic-class CSP route moves to a later minor release ([decision](../../decision-logs/2026-12-01-1343-styling-and-overlay-additions-for-0-5-0.md)). No request row is open. The four packages are `@arnilo/liveframe`, `@arnilo/liveframe-a2ui`, `@arnilo/liveframe-runner-quickjs` and `@arnilo/liveframe-starter`; LF-40 shipped as subpaths, so there is no new-package claim.

| Plan | Items | Status |
| --- | --- | --- |
| [043](../043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md) | LF-19, LF-20, LF-26 (0.5.0 half), LF-63 | Delivered. Stored-document result fixed: replay passes from v0.2.3–v0.4.1 with 0 exceptions; the 0.4.1 fixture passes `liveframe check` (11 files, 0 failed, 1 skipped) and `migrate --to 0.5.0` reports nothing to do. |
| [044](../044-Phase-7-Part-AE-Intent-Boundary.md) | LF-22, LF-23, LF-24, LF-42, LF-64; `intent-failed` backlog item | Delivered; no declined item beyond LF-23's app-owned `AbortSignal`. |
| [045](../045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md) | LF-28, LF-30, LF-33, LF-62; skipped-render and `Served.manifest` backlog items | Delivered. |
| [046](../046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md) | LF-35, LF-36 (0.5.0 half), LF-39 | Delivered; the 1.5× byte bound moved to plan 050 and passed there; every-change CPU moved to plan 057 and passed there. |
| [047](../047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md) | LF-43, LF-48; parent-kinds backlog item | Delivered; "larger events" declined to the app. |
| [048](../048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md) | LF-45, LF-50, LF-51; composition gaps; atomic-class CSP evaluation | Delivered; atomic-class build moved to a later minor. |
| [049](../049-Phase-7-Part-AJ-Release-0-5-0.md) | LF-41; benchmark/quiet-host/request budgets; macOS and Windows | Delivered; G29 declined; Tasks 12–13 moved to plan 056 and completed there. |
| [050](../050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) | LF-29, LF-31, LF-32, LF-38; runner concurrency; per-patch copies | Delivered. |
| [051](../051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md) | LF-37, LF-44, LF-49; starter meter/data table | Delivered. |
| [052](../052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md) | LF-40, LF-46, LF-47 | Delivered; `@scope` mode declined; React live `snapshot()`/`shortcut()` and `/dom` SSR stay backlog. |
| [053](../053-Phase-7-Part-AN-Layouts-As-Widgets-And-Customization-Records.md) | LF-52, LF-55, LF-56; nested-surface scoping | Delivered. |
| [054](../054-Phase-7-Part-AO-Template-Language-Data-Bound-Surfaces-And-Stream-Repair.md) | LF-53, LF-54, LF-58; live filters; progressive references | Delivered; `$count` declined in favour of `$len` over `$filter`. |
| [055](../055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md) | LF-57, LF-59, LF-60, LF-61; strict schema; overlay capture | Delivered. |
| [057](../057-Phase-7-Part-AR-Client-Renderer-Cost-And-Memory.md) | 2026-12-04 client-renderer audit items | Delivered; heap ratio recorded as 2.54–2.60× against the 2.5× audit target. |

## Open backlog P1

| Item | Status and evidence |
| --- | --- |
| [Phase 1 performance gate, 3 µs per node](../backlog.md#phase-1-performance-gate-3-µs-per-node) | **Fixed by the release record.** In [056-bench.md](056-bench.md), every render workload is 1.402–2.109 µs/node against 3 (agent-home 1.2845 ms against 2 ms; core-queue medium/large/full 0.7962/0.8766/0.9183 ms against 2 ms). Standalone validator rows are 0.633–0.962 µs/node against 1.5 (agent-home 0.873), bindings 1.013 against 1.75, slot nodes 0.891 against 1.5, and every recorded budget passed. The 2026-12-03/04 two-class rule is unchanged. |
| [Fix initially-open dialogs in the demo host](../backlog.md#fix-initially-open-dialogs-in-the-demo-host) | **Deferred with owner approval** ([go log](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md)). The demo host's primitives were fixed in plan 013 Task 5 (`isOpen={open && portal !== undefined}`), and `initially_open_dialog_is_dismissable` passes in the registry demo run (158 pass, 0 fail, Task 9). The proof primitives were optional under that task and the historical backlog note remains; no code change in this task. |
| [Make the archive gate's MCP step pass again](../backlog.md#make-the-archive-gates-mcp-step-pass-again) | **Fixed.** Plan 049 Task 6 gave the gate's generated `liveframe.config.ts` `trustDrafts: true`; `bun run release:gate` and the archive gate's `liveframe mcp over stdio` step passed in Task 9 and run 51022206621. |
| [Re-run the full benchmark suite on a quiet host](../backlog.md#re-run-the-full-benchmark-suite-on-a-quiet-host) | **Fixed/closed.** The hosted record (Task 6; run 50848448509, AMD EPYC 9V45, 30 stages) passes every stage under the decided rule; plan 049's earlier clean run closed the quiet-host entry. |

## Impact findings for plans 043–055 and 057

Every finding from the fourteen impact analyses is accounted for. `Fixed` includes executed follow-ups, amended sibling plans, reruns that passed and observations closed with no change. `Deferred` means the owner-approved backlog disposition recorded in the plan's impact analysis and approved in the [go decision log](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md).

| Plan | Fixed | Deferred with owner approval |
| --- | --- | --- |
| [043](043-impact-analysis.md) | F1–F5 fixed in Task 11a; F6 amended in plan 045. | F7 backlog P3 (valid corpus coverage); F8 backlog P3 (load timeouts); F9 backlog P4 (custom capture backend conformance). |
| [044](044-impact-analysis.md) | F1–F4 fixed in Task 11a. | F5 backlog P3 (starter text-field rate); F6 backlog P4 (event rates in digest); F7 backlog P4 (demo second viewer); F8 backlog P4 (`emitQueue` option). |
| [045](045-impact-analysis.md) | F1–F8 and F10 fixed in Task 11a; F11 fixed by plan 049 Task 6 and verified in plan 056 Task 9; F9 folded into the quiet-host entry (closed by the release record). | F9 recorded with no budget change (historical observation; quiet-host entry closed). |
| [046](046-impact-analysis.md) | F1–F8 and F10 fixed in Task 10a; F11 fixed in Task 10b; F9 folded into the quiet-host entry and all its rows pass in 056-bench. | — |
| [047](047-impact-analysis.md) | F1–F12 fixed in Task 9a; F13 closed by the hosted benchmark record (validator fixed budgets pass; base cannot run the 0.5.0 bench file, so no A/B verdict is claimed). | F14 backlog P4 (Biome/generated module formatting). |
| [048](048-impact-analysis.md) | F1–F6, F9 and F10 fixed in Task 12a; F8 folded into the quiet-host entry and CSS stage passes. | F7 backlog P3 (preview/capture density axis). |
| [049 Task 14](049-impact-analysis.md) | F1 fixed in Task 14a; F2 fixed in Task 14b; F3 fixed by the amendment to plan 056; F5 fixed in Task 14a. | F4 backlog P4 (`validateCatalog` install-time cost, 1.22× slower). |
| [050](050-impact-analysis.md) | F1–F5 fixed in Task 10a; F9 fixed by Task 6's hosted record (render/scale/runner-kit rows all pass; no budget tightened). | F6 backlog P4 (per-base index copy); F7 backlog P4 (second intent walk); F8 backlog P3 (shared-viewer load cost); F10 backlog (demo second-viewer entry). |
| [051](051-impact-analysis.md) | F1–F3 fixed in Task 9a; F5 closed by Task 6's resource-scroll stage (median 64.3 ms, p95 81.6 ms); F9 fixed in Task 9a; F10 fixed in Task 9b; F12 fixed in Task 9. | F4 backlog P3 (dataTable row announcement); F6 backlog P4 (Biome import order); F7 backlog P4 (conformance page later pages); F8 folded into React Aria deprecation entry; F11 backlog P3 (`bench/ab.ts` same inputs). |
| [052](052-impact-analysis.md) | F1–F4 fixed in Task 9a; F7 closed by Task 6 (selection A/B no 2% regression; dom fixed/shadow ratios pass; base cannot run 0.5.0 bench file). | F5 backlog P3 (React live snapshot/shortcut handle); F6 backlog P3 (starter React menuItem shortcut); F8 folded into peer-floor backlog entry. |
| [053](053-impact-analysis.md) | F1–F4 fixed in Task 9a; F5 fixed in Task 9a; F6 rerun with all 28 stages passing and 056 bench passes; F7 closed as not reproduced; F8 fixed in Task 9a. | — |
| [054](054-impact-analysis.md) | F1 fixed in Task 9a; F2 fixed in Task 9a; F7 closed after rerun at load 2.5–5 and 056 bench template pass; F8 fixed in Task 9a; F9 closed as noise and stream-e2e passes in 056 bench. | F3 backlog P4 (take-per-push margin); F4 backlog P4 (shared library-graph walk); F5 backlog P4 (progressive bound fragments/report); F6 backlog P3 (show template additions in demo host). |
| [055](055-impact-analysis.md) | F1 fixed in Task 12a; F2 fixed in Task 12a and re-measured in Task 7; F4 fixed in Task 12a; F6 fixed in Task 12a; F7 closed as checkout difference and host stage passes in 056 bench. | F3 backlog P3 (per-kind required props in strict schema); F5 backlog P3 (wire authoring hooks in demo host). |
| [057](057-impact-analysis.md) | F1 fixed in Task 10a; F2 fixed in Task 10b; F3 closed by Task 6 (surface-core/surface-cost stages pass); F4 backlog note updated as deferred to motion conformance. | F4 backlog (motion conformance case waits for the mark); F5 backlog P3 (browser/timing tests under load). |

## Task 6 budget and A/B evidence

`056-bench.md` is one clean pass of all 30 stages on a qualifying GitHub-hosted runner (run 50848448509, `55feff5`, Bun 1.4.5, Linux 7.0.0-1024-azure, AMD EPYC 9V45, 4 logical CPUs; other cores 0.02–0.53, peak 0.79); its full stage-by-stage budget table is there. One compared wall miss (`runner.bench.ts` `renderMany`, 944.2 vs 943.7 ms) passed under the head-majority rule; the base cannot reach that API. Key figures: render 1.402–2.109 µs/node; validator 0.633–0.962 µs/node; cap `render()` 14.457 ms CPU (budget 32); shared viewer 1.757 ms CPU (budget 9); runner-kit warm 1.873 ms / first 4.641 ms (budgets 10 / 25); patched accept 0.1287 ms (budget 0.75); applyPatch 0.4144 ms (budget 2); resource-scroll median 64.3 ms; surface-core first context build 0.641–0.891 µs/node and heap 940–944 B; surface-cost all budgets passed; production focus 0.3 ms (budget 0.5); production motion keyframe 1.1 ms (budget 2). Task 6's record names the figures Task 050 Task 10 left; no budget was tightened.

The A/B dispatch (`056-bench-ab-v0-4-1.md`, run 50852073588) is evidence, not the release gate:

- `selection`: no interval above 1.02; `localToggle.256` missing on v0.4.1 because that API is new.
- `render`: gated CPU rows miss the 2% bound against v0.4.1 (agent-home 1.159 [1.057, 1.320], core-queue small 1.431 [1.135, 1.537], medium 1.180, large 1.206, full 1.229, rack-module 1.137, elements 1.047). Absolute render budgets pass. **Deferred with owner approval** ([go log](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md)): backlog P3 to profile and trim the cumulative 0.5.0 `render()` cost; no threshold changes.
- `validator` and `dom`: v0.4.1 cannot run the head's bench file, so there is no A/B verdict; the fixed validator budgets pass and `dom` shadow ratios pass (mount ×0.98, update ×0.96).

## Task 7 evaluation and acceptance findings

**Agent evaluation.** The one-run comparison against plan 055 found two first-pass falls, both ordinary template/medium: `claude-haiku-5-5` 1/1 → 0/1 and `gpt-6-luna` 1/1 → 0/1, each repaired to 1/1 in one turn (`invalid-document 1`). No other cell fell; one cell improved. Totals: Haiku ordinary 5/9→5/9 first, 8/9→8/9 final; strict 3/6 and 6/6 unchanged. Luna ordinary 4/9→3/9 first, 6/9→8/9 final; strict 3/6→3/6 first, 4/6→5/6 final. **Fixed with owner approval:** recorded as one-run variation, not a release threshold; the models were current and no API spend occurred.

| Finding | Disposition |
| --- | --- |
| Acceptance F1: `generated_types` digest drops `bound` when `kinds` is set; docs silent | **Deferred with owner approval** ([go log](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md)): backlog P3 documentation/generator clarification; agent used whole/index digest for bound directives. No request row is open. |
| Acceptance F2: preview page passes no `resources` reader to `<Preview>`; live `dataTable` shows no rows though handle is issued and validated | **Deferred with owner approval** ([go log](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md)): backlog P3 document the host preview page's required resources reader and wire the demo preview page. No library law or gate failure. |
| Acceptance F3: `patch_template` keeps manifest version while hash changes; installing under same id/version is `version-conflict`; docs do not say to bump | **Deferred with owner approval** ([go log](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md)): backlog P3 documentation follow-up; no tool installs/approves, and adding version bump to patch would change behavior. |
| Acceptance F4: template `action` needs `args` even when `fromLocal` fills every argument | **Deferred with owner approval** ([go log](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md)): backlog P3 documentation example clarification; validation remains fail-closed. |
| Acceptance F5: host `tasks.archive` shape differs from SDK Audit example | **Fixed — closed, no change required:** host/documentation example mismatch, not a library defect; acceptance host matches its own `list_capabilities`. |
| Acceptance F6: capture widths fixed by host page and only learnable from error (same as 049 Task 11 F8) | **Deferred with owner approval** ([go log](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md)): backlog P3 — list declared widths in the error or expose them before capture. |
| Acceptance F7: upgrade response omits stored revision; first `PUT` leaves no revision/history | **Fixed — closed, no change required:** host response observation; acceptance documented `expected + 1` and history behavior. |
| Acceptance F8: bound `check_elements` count 3 without data vs 17 with sample data / 87 streamed | **Fixed — closed, no change required:** documented guaranteed-node count vs expansion. |
| Acceptance F9: `demo.tasks` lacks `owner` | **Fixed — closed, no change required:** fixture data observation; fixed document uses `task.id`. |
| Acceptance F10: local selection bounds follow action (16×32) rather than table (256×128) | **Fixed — closed, no change required:** chosen local selection matches the narrower action; documented bounds follow the action. |

## Plan 049 Task 11 open findings and Task 7 carried items

| Finding | Status |
| --- | --- |
| 049 Task 11 F8 — capture widths hard to discover; proposed error lists widths or discovery method | **Deferred with owner approval** ([go log](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md)) to backlog P3 (same as Task 7 F6); the tool's behavior is unchanged and documented in the acceptance evidence. |
| 049 Task 11 F9b — `pack_draft` accepts an undeclared icon (render rejects it), and digest Intents omits local intents when local hidden | **Deferred with owner approval** ([go log](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md)) to backlog P4 documentation note / close as designed: packing checks the package, rendering checks the tree, generated types reject the icon, and digest local omission matches the requested local-free digest. |
| 049 Task 11d gap — without `--catalog`/`--capabilities`, `liveframe check` passes a style record on its own fields while its body goes unchecked; a bare theme fails | **Deferred with owner approval** ([go log](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md)) to backlog P3 / 0.5.1 behavior follow-up; `docs/compatibility.md` and the CLI guide now state the flags needed, and Task 9 verified the fixture with both flags. |
| 049 Task 11 F1–F7, F9a | Fixed in plan 049 Tasks 11a–11g; F9a by design (no change). |
| 049 Task 11d — CLI docs for `--catalog`/`--capabilities` | Fixed in Task 11d (documentation). |
| 049 Task 11e–11g, 11h | Fixed in Tasks 11e–11h. |

## Adoption gate and four laws

The [adoption gate](056-adoption-gate.md) has **64 delivered, 1 declined, 0 open**: no open row is put to the owner, so the gate is met. G29's declined row is owned by the owner (`decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md`); declined parts remain inside delivered rows. The table is not evidence that either Synapta or Clay production host conforms.

| Law | Review against the 0.5.0 rows |
| --- | --- |
| 1. Widget code never runs in the browser | No draft code in preview/archive captures (`preview_bundle_has_no_draft_code`, browser bundle scan), `/dom` evaluates no strings or `innerHTML`, template operators are a closed library table, and the artifact browser checks in every release gate passed. |
| 2. The UI tree is validated data | Validator fails closed; patched/whole parity, tree-rule parity and fuzz cases pass; bound pages validate before a reader sees them; strict normalisers feed the validator; `liveframe check` and replay only validate; capture/static checks pass (acceptance 772 pass). |
| 3. Widgets never set colours or raw CSS | Colour authority and raw-CSS rejection tests pass across plans 048 and 051–054; forced-colour/gradient checks pass; no surface gained a widget-controlled style path; nested projection narrows only. |
| 4. Widgets never hold authority | Confirm/claims/idempotency, host recheck of offers/selections/handles, `verifyHandle` before upload, no MCP install/place/approve/dispatch, authoring hooks only propose, slots cannot steer nested surfaces; agent acceptance `/debug/log` ends with `dispatchCalls: []`; archive/host suites pass. |

## Task 9 candidate registry verification

`0.5.0-rc.1` is published under `next` for all four packages; `latest` remains `0.4.1`. [Candidate registry record](056-release-candidate.md): all four archive gates passed; fresh installed APIs match the four `0.5.0*.json` baselines with zero differences; installed `liveframe check` on the stored-0.4.1 fixture reports 11 files, 0 failed, 1 skipped; registry getting-started guide passed in 3.0 s; registry demo passed 158 tests; `npm audit signatures --include-attestations` with an empty cache reports `invalid: []`, `missing: []`, two bundles per package; SLSA provenance names `ashiqrniloy/liveframe`, `.github/workflows/publish.yml`, `refs/tags/v0.5.0-rc.1` and commit `785564b`.
