# Backlog

Follow-ups handed off from plans. One entry per item; update an entry with the same source and title instead of duplicating it.

Plans 023–025 handoff (2026-11-05): [final impact analysis](evidence/025-impact-analysis.md) consolidates the existing quiet-host proof, dist-tag repair, 0.3.0 migrations, draft-read/session-limit and measured-optimization entries (F2–F6). Completed release-environment setup and publication are not open follow-ups; Task 8 performance proof and Task 10 `next` repair remain open.

## Phase 1 performance gate: 3 µs per node

- Disposition: existing P1 retained by the owner on 2026-10-25 (plan 002 Task 9 carry-over F2; plans/evidence/002-impact-analysis.md).
- Closed 2026-10-31 (plan 021 Task 14): the WebKit switching budget is met. `deferOffscreen` on the agent-home rows, the primitive CSS in the fixtures and the span-A statement in spec §6.4/§12 bring WebKit span A to max 10 ms (CSS) and 11–13 ms (Surface) over three consecutive runs on a quiet machine; both tests assert ≤ 16.67 ms in every engine. Evidence: `plans/evidence/021-task-14-switching.md`; decision: `decision-logs/2026-10-31-1438-webkit-switching-cost-remedies.md`. The deferral below is historical.
- Release-specific deferral (2026-10-30, plan 020 Task 8 R1): owner answered, verbatim, "Fix the migration guide omissions. Defer the webkit switching budget issue". Headless WebKit on Linux measured 18–22 ms for switching; its tests permit 25.1 ms and therefore do not prove the normative ≤16.67 ms budget. Investigate and remeasure this path under controlled conditions before claiming the budget is met; retain the 16.67 ms specification and existing Chromium gate. Evidence: `plans/evidence/019-engines.md`, `plans/evidence/020-release-readiness-review.md`; decision: `decision-logs/2026-10-30-0430-webkit-switching-budget-deferral.md`. The 0.2.0 changelog discloses the limitation; this deferral is not final release approval.
- Section: Phase 1 (spec §10, §12)
- Priority: P1
- Source: plans/002-Phase-0-Parity-Re-Proof.md (G32), plans/004-Phase-1-Part-B-Compiled-Validator.md, plans/005-Phase-2-Part-A-SDK.md Task 8, plans/014-Phase-7-Part-A-Release-Scope-Packaging-And-Schema-Language.md Task 8 (F1), plans/015-Phase-7-Part-B-Events-Manifests-Capabilities-And-State.md Task 9 (F1), plans/016-Phase-7-Part-C-Styling-Paint-Alpha-Contrast-And-Native-Parts.md Task 9
- Measured (2026-12-04, plan 049 Task 10; closes plan 036 F12 and plan 037 F5): the whole suite passed cleanly in one recorded run, [record](evidence/049-bench.md), on a quiet GitHub-hosted runner (Intel Xeon 6975P-C). On that CPU the validator's absolute µs/node gates (`agent-home`, `core-queue.*`, `bindings`) miss, but `v0.4.1` misses them as often on the same runner (attempt 3, Xeon 8370C: 3 of 3 each side), so under the 2026-12-04 rule they are no regression. The 1.5 µs/node figure itself still reflects the Ryzen it was set on.
- Measured (2026-11-20, plan 039 Task 7 F4): each of the 15 `bun run bench` scripts run alone at load 4.7–9.3 (the host shared its cores with other projects' builds and two VMs). `render`, `css`, `template`, `stream-elements`, `host`, `a2ui` and `starter-content` passed; `validator` failed in three runs (load 9.3, 4.8, 4.7) and passed in a fourth at load 6 (`core-queue.full` 1.480, agent-home 1.336): `core-queue.large`/`full` 1.50–1.60 µs/node against 1.5, agent-home 1.37–1.38. The generic comparison path, unchanged by plan 039, read 1.49–1.56 in the same runs, so the host was slow, not the compiled path. No run isolates plan 039, because plans 033–039 are uncommitted together. Rows in `plans/evidence/039-impact-analysis.md` §1 area 7. Run the whole bench once on a host under load 3; thresholds unchanged.
- Measured (2026-11-21, plan 040 Task 5): [best attempt](evidence/040-bench-attempt-best.md). The validator's large and full core queues took 1.520 and 1.751 µs/node against 1.5 on a stage averaging 13.1% host CPU. Plan 036 F12 and plan 037 F5 remain open for the plan 040 Task 8 readiness review.
- Measured (2026-11-19, plan 038 Task 7): each of the 13 `bun run bench` scripts run alone at load 3.5–5.7 passed, including the three rows plan 037 recorded as failing: `validator` `core-queue.large`/`full` 1.485/1.492 µs/node, `template` `validateTemplate` agent-home 4.725 ms CPU, `runner` QuickJS recovery 245.1 ms. Plan 038 changed none of these paths; the pass reflects a quieter host, so the entry stays open until a whole `bun run bench` passes on a quiet machine.
- Measured (2026-11-19, plan 037 Task 9 F5): each script run alone at load 4.0–9.3. `validator` failed `core-queue.large`/`full` narrowly (1.502/1.507 µs/node against 1.5); the 50-`when` bindings row passed (1.612). `template` failed `validateTemplate` agent-home CPU in two of three runs (5.657, 5.034, 4.348 ms against 5; no earlier value recorded). `runner` failed QuickJS recovery (304.4 ms against 300). `render` (agent-home 2.348, `core-queue.full` 2.780, elements 2.783 µs/node), `css`, `streaming`, `stream-elements`, `host`, `pack-libraries`, `hash` and `selection` passed. No base ref isolates plan 037, because plans 033–037 are uncommitted together. Rows in `plans/evidence/037-impact-analysis.md` §1 area 7. Run the whole bench once on a host under load 3; thresholds unchanged.
- Measured (2026-11-18, plan 036 Task 7 F12): no pass of the whole `bun run bench` this plan; the host was shared with another project's test runs. `bun run bench` stops at its first failing script, so each script was run alone. At load 5.6–6.0, `validator` failed `core-queue.large`/`full` (1.628/1.669 µs/node against 1.5) and the 50-`when` bindings row (1.751 against 1.75), `render` failed `core-queue.full` (4.719 against 3; the other seven rows 2.20–2.82) and `agent-home elements` (3.108), `template` failed the `templateRunner` overhead (5.03% against 5%) and `runner` failed QuickJS recovery (362.8 ms against 300). `css`, `streaming`, `stream-elements`, `host`, `pack-libraries`, `hash` and `selection` passed. Plan 036's per-task evidence (equal work counts against the base, in-process A/B within the control's spread) is in `plans/evidence/036-impact-analysis.md` §1 area 7. Run the whole bench once on a host under load 3; thresholds unchanged.
- Measured (2026-10-29, plan 018 Task 8 F4): at load 6.0–6.4 from the host virtual machine, `bun run bench` failed the validator gate twice (`core-queue.full` 1.570 and 1.540 µs/node against 1.5; every other fixture ≤ 1.46 in the first run). The unmodified baseline `05d6b7c` (before plan 018) failed the same gate at load 6.33 (`core-queue.large` and `core-queue.full`, full 1.507), and `git diff 05d6b7c..HEAD` touches no validator, format or render code, so plan 018 did not cause it. Render (≤ 2.484 µs/node, agent-home 1.406 ms) and CSS passed in the same state. No threshold changed; output in `plans/evidence/018-task-8/`. This is the load-sensitive pattern already recorded below, not a resolution.
- Measured (2026-10-28–29, plan 014 Task 8 F1): initial pinned-Bun 1.4.2 validator run overlapping the full check failed at 1.546 µs/node on agent-home and up to 1.608 on queues. A subsequent sequential whole bench on the isolated delivered commit `ec088e0` passed: standalone validation 0.908–1.472 µs/node, render 1.718–2.572 µs/node, agent-home 1.3138 ms, mixed tagged feed 0.0389 ms/500 elements. Render's separate validation diagnostic measured medium/large/full at 1.708/1.642/1.789 µs/node; this is not an in-render profile. Retain the existing owner-approved P1 investigation, strict thresholds and plan 020 release gates. Both runs, machine/load and commands are recorded in `plans/evidence/014-impact-analysis.md` and `plans/evidence/014-task-8/`; no new timing exception or resolved-cause claim.
- Status: reopened 2026-10-24 for the standalone validator gate (plan 005 Task 10, F8). The full SDK render gate remains delivered. Plan 012 Task 13 stabilised the render bench's verdict (median of 5 batches of ≥ 50 ms). Thresholds are unchanged: the 2026-10-25 readiness run measured `core-queue.small` at 3.006 µs/node with one 1,000-run batch; on 2026-10-26 the same machine, Bun and threshold measured 2.075 / 2.180 / 2.023 µs/node in three full `bun run bench` runs.
- Current evidence: `plans/evidence/005-impact-analysis.md` records two failing Bun 1.4.4 validator runs under concurrent machine load: large/full queues at 1.602/1.670 µs/node initially, agent-home at 1.513 on the follow-up. Validator code and its benchmark are unchanged; contention and the Bun upgrade are hypotheses, not proved causes. SDK rendering still passes every ≤3 µs/node and required ≤2 ms gate (agent-home 1.802 µs/node). Run a controlled comparison against the prior Bun 1.4.2 baseline, profile any remaining miss, and retain the strict 1.5 gate; do not retry until a passing sample or relax thresholds.
- Measured (2026-10-28, plan 015 Task 9 F1): one sequential `bun run bench` passes on Bun 1.4.4 / AMD Ryzen 9 PRO 7940HS; standalone validation 0.864–1.366 µs/node, render 1.581–2.346 µs/node, agent-home 1.3131 ms and medium/large/full queues 0.8880/0.8966/1.1097 ms. Render's separate validation diagnostic exceeds the reserved 1.5 µs/node on agent-home and medium/large/full (1.505/1.616/1.622/1.776); it is not an in-render profile. Retain the existing owner-approved P1 investigation and unchanged thresholds; a passing run does not resolve historical variance or prove the diagnostic reservation. Full machine/load/output: `plans/evidence/015-impact-analysis.md` and `plans/evidence/015-task-9/bench.log`.
- Measured (2026-10-29, plan 017 Task 8 F5): under the same VM's load the run failed once — `core-queue.full` 1.552 µs/node against 1.5 at load 4.57–4.88, all other fixtures ≤ 1.485 — and the same code then passed at 1.436 µs/node at load 2.97–3.23, with render 1.649–2.518 µs/node, agent-home 1.2716 ms, check/release gate/demo test green in both states. Same non-gate diagnostic above 1.5 on medium/large/full (1.534/1.748/1.674). Load sensitivity, not a resolved cause: thresholds unchanged, `plans/evidence/017-task-8/bench-under-load.log` and `bench.log`.
- Measured (2026-10-28, plan 016 Task 9): under load 7.7–9.5 from a host virtual machine, one `bun run bench` failed the validator gate (`core-queue.large` 1.557 µs/node) and one `bun run check` failed the warm agent-home switch (20.20 ms against 16.67). After the load fell to 2.5–2.9, two `bun run bench` runs and the full check passed unchanged: validator 0.888–1.415 µs/node, render 1.499–2.400 µs/node, agent-home 1.2725/1.3353 ms. Render's validation diagnostic exceeded 1.5 on medium/large/full (1.511–1.787), as under plan 015. No threshold changed; the load-sensitive variance is consistent with the entry above and not a resolution. Output: `plans/evidence/016-task-7/` and `plans/evidence/016-impact-analysis.md`.
- Measured (2026-10-26): three full `bun run bench` runs pass both gates on Bun 1.4.4 / AMD Ryzen 9 PRO 7940HS (`linux 7.3.0-4-cachyos`), load 2.0–2.9 (1 min) rising to 3.15 at the start of the second run. Render, agent-home 679 nodes: **1.2735 / 1.2592 / 1.2376 ms**, **1.875 / 1.854 / 1.823 µs/node**; core-queue medium/large/full in runs 1/2/3: **0.8465 / 0.9185 / 1.0787**, **0.7958 / 0.8558 / 0.9853**, **0.8187 / 0.8872 / 0.9945 ms**; `core-queue.small` (the previous failure) **2.075 / 2.180 / 2.023 µs/node**; every workload ≤ 3 µs/node, every required tree ≤ 2 ms. Standalone validator agent-home: **1.245 / 1.309 / 1.277 µs/node**, props check 11.4–16.0× over equal-work `checkValue`. The sampling change is one batch→median-of-batches switch in `bench/render.bench.ts`; the workload code, thresholds and gates are untouched, so this is variance reduction, not a faster render.
- Measured (2026-10-23): `timeout 300s bun run bench` passes both gates on Bun 1.4.2 / AMD Ryzen 9 PRO 7940HS. SDK agent-home: 679 nodes, **1.2438 ms / 1.832 µs/node**; core-queue medium/large/full: **0.8085 / 0.9305 / 0.9605 ms**. All eight render workloads pass ≤ 3 µs/node; small is closest at **2.948 µs/node**, with hardware/load sensitivity. Agent-home standalone validation is 1.412 µs/node and estimated remaining work is 0.420; this subtraction is a comparison, not an in-render profile. Full machine/load/output and profiling findings are in plan 005 Task 8. The independent validator gate passes every fixture at ≤ 1.264 µs/node.
- Measured (2026-10-22): `timeout 120s bun bench/validator.bench.ts` passed on Bun 1.4.2 / AMD Ryzen 9 PRO 7940HS. Agent-home: 679 nodes, 0.8361 ms, **1.231 µs/node**, compiled props **15.83×** over equal-work `checkValue`; all eight fixtures ≤ **1.399 µs/node**. See `plans/evidence/004-impact-analysis.md` for the full run and machine/load details. Full validation is not claimed faster than props-only interpretation.
- What:
  - Phase 2 Part A holds **≤ 3 µs per node** through `render()`: 2 ms at the 679-node, 50-row agent-home selection tree, and `core.queue` medium…full under 2 ms at the same sizes. Reserve ≤ 1.5 µs/node for validation and ≤ 1.5 µs/node for the remaining render work; the measured agent-home validator leaves 1.769 µs/node below the total, but this is headroom, not a relaxed budget or proof of the SDK path.
  - Run the equivalent `proof/tests/{agent-home,core-queue,runtime}.bench.ts` workloads against the new SDK and record the numbers in the Phase 2 Part A plan. The historical scripts import the proof runtime; running them unchanged cannot measure `src/`.
  - Take the measured route, not a language change. Of the proof's 5.6 ms, the widget function is 0.12 ms, validation ≈ 3.2 ms and the build pass ≈ 2.1 ms. Build and validate in one pass, check input data once per resolution, and count bytes without stringifying the tree (`decision-logs/2026-10-22-1540-typescript-runtime-render-budget.md`).
- Why: the proof's render path costs 8.5 µs per node (5.75 ms at 679 nodes) against a 2 ms bench, and the owner made the per-node conversion Phase 1's exit criterion (`decision-logs/2026-10-22-1519-phase-0-go.md`). The tree shape is fixed by the approved look, so the cost has to come out of validation, freezing and tree construction — the proof re-walks input data per render and re-checks every node with regex and linear `includes`.

## Settled spec §15 format decisions

- Section: spec §8, §9, §15
- Priority: P2
- Source: plans/001-Phase-0-Primitive-Set-Proof.md
- Status: closed by `decision-logs/2026-10-22-1905-phase-1-format-scope.md`, implemented in plan 003 and reconciled by Task 9.
- Resolution: the primitive set stays per app (spec §5), and action intents may bind an event value into one argument (spec §8–§9). The intent type and structural schema are delivered; plan 004 Task 2 checks binding compatibility, and the SDK/renderer phases implement authoring and dispatch. The license remains the only open item in spec §15.

## Composition surface gaps from the parity re-proof

- Disposition: existing P3 retained by the owner on 2026-10-25 (plan 002 Task 9 carry-over F1; plans/evidence/002-impact-analysis.md).
- Section: Phase 2 (spec §5, §6.3)
- Priority: P3
- Status: closed by [plan 016](016-Phase-7-Part-C-Styling-Paint-Alpha-Contrast-And-Native-Parts.md) Task 6 (G30, G31) and [plan 048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md) Tasks 2–3 (`position: relative`, `basis` dimensions).
- Source: plans/002-Phase-0-Parity-Re-Proof.md (G30, G31); G30 and G31 closed by plans/016-Phase-7-Part-C-Styling-Paint-Alpha-Contrast-And-Native-Parts.md Task 6; `position: relative` and `basis` closed by plan 048 Tasks 2–3.
- What:
  - ~~Give `icon` a way to take a tone (G30).~~ Resolved by plan 016 Task 6: the proof catalog's `icon` lists the existing `tone` style prop, and the row markers and kicker pass it. No library change.
  - ~~Give `tab` a content slot so a count can carry its own face (G31).~~ Resolved by plan 016 Task 6: an optional `count` prop drawn in a `count` slot, so `All` and `12` are separate runs.
  - ~~`position` has no `relative` (no visual effect today).~~ Resolved by plan 048 Task 2: `position: "relative"` with logical `insetLeft`/`insetRight`, a declared `layer` ladder and `overflow: visible | clip`.
  - ~~`basis` accepts only px, so a flex ratio needs nested `width` + `grow` + `shrink`.~~ Resolved by plan 048 Task 3: `basis` also accepts `space.*`, `size.*`, `fill` and bounded `ch`/`%` while keeping 0–100 numbers as `px` (`fit` and `fr` remain rejected).
- Why: all four are inside the ≤ 1% pixel bar today and none blocks Phase 1's freeze, but each is a real look or layout tool that composition code will ask for. They are composition-surface decisions (a style prop or a slot), not proof fixes.

## Later-phase gaps from the Phase 0 reports

- Disposition: G29's existing P2 retained by the owner on 2026-10-25 (plan 002 Task 9 carry-over F3; plans/evidence/002-impact-analysis.md). R20's post-0.1.0 deferral remains in force; G19/G20/G26/G27/G28 are closed as recorded below.
- Section: Phases 1, 3, 4, 6 and 7 (spec §6.4, §8, §10, §11)
- Priority: P2
- Status: scheduled in [plan 049](049-Phase-7-Part-AJ-Release-0-5-0.md) to run the required native forced-colours and assistive-technology audit (G29).
- Status (2026-12-03, plan 049 Task 1): the owner [declined the audit again for 0.5.0](../decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md) ("For now, ignore windows. Record for later support"). The owner owns the gap. G29 stays open at P2 as later Windows support, and `CHANGELOG.md` 0.5.0 lists it as a known limitation.
- Status (2026-12-03, plan 049 Task 7): the definition is extended for 0.5.0 in [`evidence/049-g29-audit.md`](evidence/049-g29-audit.md), 110 rows. It keeps 020's 61 and adds 49 for recipe motion under reduced motion, the `/dom` adapter, the starter's controls and table, the overlay helpers and announcement queue (LF-50) and the layout props (LF-45), plus the automated tests added since 0.2.0. No result cell is filled. Sections 9–14 have no auditor page yet: their surfaces are drawn only by browser-test fixture clients, which the record lists, so a run starts by serving those on fixed ports. `CHANGELOG.md` Unreleased carries the known limitation. Still open at P2.
- Source: plans/001-Phase-0-Primitive-Set-Proof.md, plans/002-Phase-0-Parity-Re-Proof.md, plans/003-Phase-1-Part-A-Formats.md, plans/004-Phase-1-Part-B-Compiled-Validator.md, plans/007-Phase-3-CSS-Projection.md (F1, F6)
- What:
  - Closed in plan 003: G19's new-format catalog and tree fixtures use `textField.onCommit`; the historical proof keeps its event names. G28's reusable install validators for untrusted themes and design systems ship as `validateTheme` and `validateDesignSystem`, with bounded errors, role checks, literal checks and inheritance/completeness tests. Replacing the proof projector is Phase 3, not an outstanding install validator.
  - Closed in plan 007 Task 10: G27 per-surface projection and proof-host adoption, visual parity and ≤ 16.67 ms warm switching. G33's cold first flip remains load-sensitive (including a 25 ms concurrent run); the accepted gate is warm attribute/style resolution, not GPU paint. See `proof/GAPS.md:167–180` and plan 007 Task 12's evidence. Revisit cold-start work only against a host requirement and measured regression.
  - G29 remains open: audit native Windows forced colours, native control/scrollbar geometry and assistive technology across both systems, including every state, edges, focus, keyboard interaction and overlays. Chromium automation now covers state distinctness, edges, preferences and scoped portals; it does not establish real platform or assistive-technology behavior. Record machine, OS/browser/AT versions and reproducible audit results before claiming closure. Deferred past 0.1.0 by the owner (`decision-logs/2026-10-25-0231-release-0-1-0-hardening-and-api-freeze.md`, R20); 0.1.0 shipped without it on 2026-10-27 and its release notes list it as a known limitation.
    - Narrowed 2026-10-29 by plan 020 Task 2: the audit is now written and reproducible — `plans/evidence/020-g29-audit.md`, 61 rows in eight sections (forced colours, edges and fill indicators, overlays, keyboard, native controls and scrollbars, the 0.2.0 surfaces `none`/alpha/scrollbar properties/`transparency`, assistive technology, baseline), each naming a page, a named control and an expected result, with a machine/browser/AT record to fill and the automated baseline listed so the run does not re-derive it. The agent cannot run Windows or a screen reader from this host. Run waived by the owner on 2026-10-29, verbatim "I don't care about windows. So mark the task completed with a note and move ahead": the record is the audit's definition, its result cells stay empty, and `CHANGELOG.md` 0.2.0 carries the unrun verification as a known limitation. The item stays open for a later release, because the gap in native rendering and assistive technology is real whether or not 0.2.0 blocks on it.
  - G20 is closed: plan 004 supplies code-point-aware validation, and plan 008 Task 7 supplies code-point-aware editing/commit enforcement in the app-owned proof text field. `proof/tests/renderer-browser.test.tsx` proves emoji at the limit commit and excess input is refused; `docs/renderer.md` explains why native HTML maxlength is unsuitable. The library ships no primitives.
  - Disposition (`decision-logs/2026-10-24-0306-phase-4-renderer-and-preview-contracts.md`): Phase 4 Part A completes G20's renderer half in the test host's `textField` (code-point limits) with an implementer note in the docs; the library ships no primitives. G26 (app-owned icon sets) moves to Phase 7. G29's audit is a Phase 6 release gate.
  - Closed in plan 048 Task 9 (2026-12-02): G26. A catalog declares `vocabulary.icons` and a definition prop `str({ maxLength, icon: true })` takes one of them, so an unknown name is `invalid-prop` at validation instead of a placeholder glyph; `starter.ui@2` declares its eleven glyph names. The library still ships no icons.
- Why: the proof built these parts proof-grade only. Surface typography (G12) is closed: spec §6.4 now requires it and the proof proves it (`surface_text_never_inherits_host_fonts`). `proof/REPORT.md` §6 assigns each remaining one to the phase that builds the real part.

## Seed conformance suites from the proof tests

- Section: Phase 5 (spec §13)
- Priority: P3
- Source: plans/001-Phase-0-Primitive-Set-Proof.md, plans/002-Phase-0-Parity-Re-Proof.md, plans/003-Phase-1-Part-A-Formats.md, plans/004-Phase-1-Part-B-Compiled-Validator.md, plans/005-Phase-2-Part-A-SDK.md (F4), plans/006-Phase-2-Part-B-Packages-Storage-Runners.md (F3), plans/007-Phase-3-CSS-Projection.md Task 11, plans/008-Phase-4-Part-A-React-Renderer.md Task 10, plans/010-Phase-5-Conformance-Kit.md Task 9
- Status: closed 2026-10-24 by [plan 010](010-Phase-5-Conformance-Kit.md), Tasks 2–9. Task 10's impact dispositions were approved and handed off on 2026-10-25; plan 010 is complete.
- Resolution: `/conformance` supplies catalog, design-system and store suites; `/conformance/react` supplies renderer server/browser suites and the app-owned page host. Both reference stores, the proof catalog, Certified/Rack styles and proof implementations pass; deliberately broken subjects fail named rules. The kit has no proof imports, bundler, server or test-runner dependency. [The outsider guide](../docs/conformance.md) documents required coverage, page setup, fixture declarations and executable examples.
- Deliberately internal:
  - Schema/validator algorithms, compiled/interpreted and JSON Schema agreement, closed-data rejection, traversal/error/UTF-8 bounds, portability/export scans and SDK branding/key generation/input caching/codegen formatting stay in `src/__tests__/`: library-owned behavior cannot become an app conformance obligation. There is no public SDK suite.
  - CSS property/style-prop projection, selector order, forced colours/preferences, escaping, naming and responsive/sibling-surface isolation stay in `css-*.test.ts`: these prove the library's generic projector. App install/projection, colour authority and styled-state reachability are in the kit.
  - React factory/validator caching, frozen-copy intent checks, type tests, node error boundaries, arrival ordering and switch sequencing stay in `react-*.test.*`: these pin adapter internals. App root/style output, hydration, complete intents, survival and lifecycle are in the kit. Profiling observes renders inside the React browser harness; it is not a separate app performance promise.
  - Filesystem paths/atomic writes, package/loader integrity and state-reset handling, runner timeout/recovery and preview/host HTTP wiring remain implementation/integration regressions. Store record behavior and optional reopen persistence are public cases; runner-suite evaluation remains its own P4 entry.
  - `proof/scripts/parity.ts` and `inventory.ts` measure adopter-specific pixel parity, not a portable contract. Validator/render/switch/round-trip timing gates remain internal because app timing is not a conformance promise. Unsupported nested surfaces are a recorded limitation; G29's native Windows/assistive-technology audit remains a Phase 6 release gate.

## Hand adopter gaps to Synapta and Clay

- Disposition: existing Phase 7 P4 retained by the owner on 2026-10-25 (plan 002 Task 9 carry-over F4; plans/evidence/002-impact-analysis.md).
- Section: Phase 7 (reference hosts)
- Priority: P4
- Source: plans/001-Phase-0-Primitive-Set-Proof.md, plans/002-Phase-0-Parity-Re-Proof.md, plans/005-Phase-2-Part-A-SDK.md (F5), plans/006-Phase-2-Part-B-Packages-Storage-Runners.md (F5), plans/007-Phase-3-CSS-Projection.md (F9), plans/008-Phase-4-Part-A-React-Renderer.md Task 11 (F3), plans/010-Phase-5-Conformance-Kit.md Task 9
- What:
  - Adoption notes for 0.2.0: `docs/adopters-0.2.md` maps every LF-01–LF-17 and CL-01–CL-09 request, and the backlog items they raised, to the shipped API, its spec section and its limitation. Those rows are what each adopter can rely on; the gaps below are what each still owns.
  - Conformance (plan 010 Task 9): Synapta runs `storeSuite` against fresh scopes of its own database store and supplies `reopen` for persistence. Both Synapta and Clay supply catalog examples for every kind/variant, SSR-visible renderer examples, hydration/deferred-content examples, interaction/survival/styled-state fixtures, explicit `overlayKinds`/`textInputKinds` with lifecycle/bound fixtures, and an app-bundled page entry calling `conformancePage`. Both own the server, browser factory and cleanup; the page uses development/profiling React and records intents without dispatching. See `docs/conformance.md`. These are adoption requirements, not evidence that either production host conforms.
  - Both hosts: supply the widget manifest alongside the tree so the browser can compile the same catalog/capabilities/manifest arrival validator. Re-check completed intents and current revisions in the authorized backend; the browser grants no authority. Use `/react`'s scoped portal and implement overlay lifecycle in app primitives. If an adopter cannot send the manifest, record the concrete restriction and reopen the accepted Phase 4 decision; do not bypass arrival validation or introduce a catalog-only validator. The proof host demonstrates the full path, not production adoption.
  - Synapta: ~~Certified has no five-patch identity roles or diagnostic fill roles (G2).~~ Resolved in the proof by plan 016 Task 6: the vocabulary names the identity roles `identity.1–5`, and the proof's Certified theme defines them, and the soft diagnostic fills, with distinct values (`proof/styles/certified/theme.ts`). Synapta's own Certified must define its identity colours when it adopts those roles.
  - Synapta: replace positional widget ids with stable keyed paths and generate catalog components into an app-relative typed source module (`liveframe gen … --out …`), rather than inside the SDK package. Bundle that module through ordinary relative imports. Test list reordering, keyed composed fragments and generator drift; no positional-id compatibility mode or package-time component import rewrite is provided.
  - Synapta: the Certified look the parity work proved lives in `proof/styles/certified/` and must be ported to `synapta-core` — the typography roles (`fine`, `ui`, `caption`, `label.small`, `label.strong`, `mono.strong`, `overline`, `heading.2.compact`), `fontSizeAdjust` on the mono roles, the `foil` tone, `size.glyph`, `bp.sm`, the `plate`/`rule`/`callout` box recipes and the per-side border widths.
  - Clay: Rack's docs claim 273 recipes, but the manifest has 247 (G3); Rack recipes reference undeclared spacing and easing values (G5); Rack typography is user-owned, which spec §6.1 now allows through an assembled theme (G1).
  - Clay: Rack's `box.default.root.rest` pads every box by 12 px, so the lamp, jack and pips clamp to 24 px instead of the declared 8/4 px. A bare box variant (or a padding-free recipe) would let a small indicator keep its size (G10).
  - Clay: plan 007's migrated Rack surface uses the theme's native `color-scheme` scrollbar instead of the old hard-coded `surface.scrollbar`/WebKit thumb styling (`proof/GAPS.md:180`, `proof/PARITY.md:83`). Confirm native scrollbar appearance and geometry during adoption. Plan 016 Task 5 adds the `scrollbarThumbColor`/`scrollbarTrackColor` pair (rest-only; thumb hover and press stay native) and `placeholderColor`; map the old track and thumb rest colours onto the real scrolling slot. Do not restore a proof-only projector or hard-code app roles in `/css`.
  - Both hosts, preview: Synapta plugs its isolated runner into `createPreview` and uses the same runner in production; Clay mounts `<Preview>` in its desktop shell with its own primitives and CSS. Draft persistence, approval and live-data preview stay the host's (spec §7.5; plans/009-Phase-4-Part-B-Preview.md Task 8, F8).
  - Both hosts, authoring MCP server: `liveframe mcp <config-module>` takes the app's own `AuthoringConfig` — `catalog` and `capabilities` as installed, `runner` as production (Synapta's isolated runner, omitted for the default `workerRunner()`), and `preview(binding)` binding the host's existing page to the server's session, never a shipped page (spec §13, `docs/mcp.md`; plans/011-Phase-8-Authoring-MCP-Server.md Task 9, F6). Neither needs the proof host's code. Neither reference runner is a sandbox: a hostile draft needs the adopter's isolated runner on both paths.
  - Synapta: provide an isolated backend `Runner` for organisation/agent widgets and use it for preview and production. Reference runners do not restrict host access; import validation and SHA-256 do not grant trust. Tenant scoping, data resolution, approval and action authorisation remain the app's.
  - Clay: `fileStore(dir)` fits a desktop host with one writing process and atomic per-record replacement. Persist packages, placements and state, report load errors and state resets, and decide explicitly whether to save reset state. Multiple writing processes, power-loss durability and transactions across records are not provided; choose a host backend if those become requirements. No production adoption is proved by the library's reopen tests.
  - 0.5.0 (2026-12-22, plan 056 Task 8): the [adoption-gate table](evidence/056-adoption-gate.md) records every LF-18–LF-65 request, the seventeen raised backlog items and the six boundary decisions, and [docs/adopters-0.5.md](../docs/adopters-0.5.md) gives the adopter-facing limits. The adopter still owns the declined rows — G29's native Windows forced-colours and assistive-technology audit (held by the owner) — the declined parts recorded in that table and [the not-delivered list](../docs/adopters-0.5.md#not-delivered) (`LF-23`'s `AbortSignal`, `LF-40`'s `@scope` mode, `LF-43`'s larger events, `LF-53`'s `$count`, and the atomic-class route moved to a later minor release), and every duty in the [adopter responsibility checklist](../docs/security-checklist.md). The table is Liveframe's proof record; it is not evidence that either Synapta's or Clay's production host conforms.
- Why: these are the source apps' own gaps, plus the look data this repo tuned in a copy. Record them for the adopters; never bend the library to them (problem class first).
- Status (2026-12-22, plan 056 Task 8): the 0.5.0 adoption-gate table is [plans/evidence/056-adoption-gate.md](evidence/056-adoption-gate.md), for every LF-18–LF-65 request, raised backlog item and boundary decision; the 0.5.0 bullet above links it and [docs/adopters-0.5.md](../docs/adopters-0.5.md). The [gates decision](../decision-logs/2026-12-20-2324-release-0-5-0-gates.md) defines `settled`; the entry stays P4 until the hosts adopt.

## Reconcile proof grid tracks before SDK and CSS integration

- Status: closed 2026-10-24 (plan 007 Task 10). Proof and SDK QueueRows now share spec-valid flex composition, including the trailing empty-track gap. The exporter no longer substitutes `0fr`, tree comparisons have no layout exception, and benchmark node counts remain unchanged. The scoped host renders every scenario under both systems; Certified parity remains 0.72% / 0.75% / 0.97% at 1440 / 1024 / 390 px (`proof/PARITY.md`; regenerate with `timeout 600s bun proof/scripts/parity.ts --out evidence/parity`).

- Section: Phase 2 Part A and Phase 3 (spec §6.3, §10, §12)
- Priority: P2
- Source: plans/004-Phase-1-Part-B-Compiled-Validator.md, plans/005-Phase-2-Part-A-SDK.md (F6; closure confirmed by plan 007)
- What: when migrating the proof widgets to the SDK and CSS projector, replace their proof-only `"fit"` grid tracks with spec-valid composition and verify the same scenarios and visual parity. `proof/scripts/export-formats.ts` previously substituted `"0fr"` in agent-home and medium/large/full core-queue benchmark trees; preserve the benchmark node counts. If valid composition cannot preserve the look, bring the concrete gap to the owner before changing §6.3.
- Why: the compiled validator correctly rejects `"fit"` as a grid track; the exporter conversion proves transport validity and throughput, not visual equivalence. Phase 2 must not feed the unconverted proof trees to `render()` or claim parity from the converted benchmark fixtures alone. The approved proof UI and the spec remain unchanged in plan 004.

## Exclude test fixtures from the release package

- Section: Phase 6 (spec §13, release packaging)
- Priority: P2
- Status: closed 2026-10-25 by plan 013 Tasks 1–2. `package.json` ships `dist`, `schemas`, `docs` and `CHANGELOG.md` only; `archive_contains_only_the_release_files` fails on any `src/`, `__tests__`, `proof` or non-declaration `.ts` file, and the installed-archive gate builds its own fixtures outside the checkout.
- Source: plans/003-Phase-1-Part-A-Formats.md, plans/006-Phase-2-Part-B-Packages-Storage-Runners.md (F4)
- What: before publishing, narrow the package file list or exclude `src/__tests__/`, and inspect a Bun-generated package archive. Assert it contains the public source/subpaths and published schemas while excluding tests, proof-derived catalogs, themes, design systems and benchmark trees.
- Why: `package.json` currently includes all of `src`, including the committed proof fixtures. The package is private and unpublished, but the release must not ship an app's primitive catalog or visual style as library content. Preserve the local fixtures and their reproducibility tests.

## Build preview sessions on the shipped package and runner contracts

- Section: Phase 4 Part B and Phase 8 (spec §7.5, §13)
- Priority: P2
- Status: closed 2026-10-24 by plan 009 Tasks 2–7; the Phase 8 note below remains.
- Source: plans/006-Phase-2-Part-B-Packages-Storage-Runners.md (F2), plans/007-Phase-3-CSS-Projection.md (F3)
- What: implement `createPreview({ catalog, capabilities, runner })` using the shipped `pack()` and `Runner.render(pkg, inputs, options)` contracts, as settled by `decision-logs/2026-10-24-0306-phase-4-renderer-and-preview-contracts.md` and plan 009. Draft updates remain unstored, `check()` renders every validated scenario, `setState` stays in the session and actions are logged without dispatch. Publishing retains the last previewed package hash. Use the same host-supplied runner for preview and production; the browser receives only trees. Carry these conditions into the Phase 4 plan and Phase 8 MCP integration tests.
- Why: Part B ships runners and required scenarios, not preview sessions or capture. This explicit handoff prevents a second packaging/validation path or a browser draft-execution path.
- CSS integration: reuse `/css` and the Phase 4 Part A renderer, cache N + M + 1 sheets for a fixed catalog and keep each matrix cell's surface and overlays scoped independently. Cells must be siblings, never nested surfaces; container widths, not viewport widths, select responsive values. Include `src/__tests__/css-scope-browser.test.ts` isolation/switch cases in preview acceptance and keep draft code out of captured browser HTML.
- Resolution: `createPreview()`, `<Preview>` and `liveframe preview capture` ship with tests for the session contract, the 12-cell matrix, no dispatch, no draft code in the bundle or HTML, and a scripted agent loop whose published hash equals the previewed one. The outsider guide is `docs/preview.md`.
- Phase 8 note (done 2026-10-24 by plan 011): `liveframe mcp` calls `createPreview()` and `capture()` from `src/cli/capture.ts` directly instead of spawning `liveframe`, keeps the optional MCP SDK lazily imported like Playwright, and never installs, places, approves or dispatches. Its tests reuse the agent-loop shape in `proof/tests/preview-agent-loop.test.ts` (`proof/tests/mcp-agent-loop.test.ts`); the outsider guide is `docs/mcp.md`.

## Carry the CSS overlay contract into the production renderer

- Section: Phase 4 Part A (spec §6.4, §11)
- Priority: P2
- Source: plans/007-Phase-3-CSS-Projection.md (F2), plans/008-Phase-4-Part-A-React-Renderer.md Task 11 (F1)
- Status: closed 2026-10-24 by plan 008 Tasks 3, 5, 7 and 8; impact follow-up Task 11a reconciles this handoff.
- Resolution: `/react` supplies stable slot/style output, surface-only responsive containment, sibling scoped portals and synchronized transition-free switching. App implementations deliver exit/delayed unmounting, scroll locking and inert background, as settled by the approved Phase 4 decision and spec §11. Both-system Chromium tests prove the three tiers, focus/scroll/local-state survival, overlay scope, exit completion and reduced motion. The exit test supplies animation CSS because the proof recipes have none; no lifecycle helper or primitive is shipped by the library. Phase 5 conformance and G29's native-platform audit remain in their existing backlog entries.

## Build the atomic-class route for strict style CSP

- Section: Optional projection extension (spec §6.4)
- Priority: P2
- Status: open; evaluated in plan 048 Task 12 ([evidence](evidence/048-strict-csp-evaluation.md)). The owner chose to build (2026-12-03) against the "do not build now" recommendation; a later plan schedules it as an additive minor release.
- Source: plans/007-Phase-3-CSS-Projection.md (F4)
- Result: a strict policy (`style-src` nonce, no `style-src-attr`) already holds for browser-rendered surfaces: React and `/dom` write `style` through the CSSOM, which `style-src-attr` does not govern (`css-csp-browser.test.ts`, all three engines). Only server-rendered `style` attributes are blocked, and hydration never reapplies them. Of the two class routes measured, per-node rules are ruled out (a one-node patch costs 2.4 ms in Chromium and 57 ms in WebKit at 5,000 nodes); the atomic route keeps every law, shares one ~8 KB sheet across the proof trees, and mounts 1.1–3× faster than inline. Building it needs a shorthand-before-longhand order, a defined priority over app primitive CSS, injective names and a client sheet lifecycle (evidence §4).
- What: an opt-in atomic-class projection so server-rendered surfaces run under a policy without `style-src-attr`. The scheduling plan's first task designs and decides the four obligations and the API (evidence §4: `styleClasses` and an `AtomSheet` in `/css`, a `styles: "inline" | "classes"` option on `<Surface>` and `/dom`'s `mount`), and removes "an atomic-class CSP route" from spec §6.4's exclusions. It keeps the colour-authority and injection tests, and `css-csp-browser.test.ts` gains the server-rendered class route.
- Why: `docs/styling.md` says server-rendered layout needs `style-src-attr 'unsafe-inline'`. A nonce authorizes a sheet, not node style attributes, so an adopter whose policy forbids the attribute cannot server-render today. Listed in plan 048's Further Actions.

## Evaluate placeholder and scrollbar recipe properties on adopter demand

- Section: Optional styling extension (spec §6.2, §6.4)
- Priority: P4
- Source: plans/007-Phase-3-CSS-Projection.md (F5), plans/016-Phase-7-Part-C-Styling-Paint-Alpha-Contrast-And-Native-Parts.md Task 5
- Status: closed 2026-10-28 by `decision-logs/2026-10-28-1123-styling-paint-alpha-contrast-native-parts.md`, implemented in plan 016 Task 5, on Clay's demand (`scroll.default.scrollbarTrack.rest`, `scrollbarThumb.{rest,hover,active}`).
- Resolution: `placeholderColor`, `scrollbarThumbColor` and `scrollbarTrackColor` are closed recipe properties taking theme roles, `none` or `{ role, alpha }` (spec §6.2, §6.4; `docs/styling.md`). The scrollbar pair is rest-only and projects to `scrollbar-color`; thumb hover and press stay with the OS, and Safari before 26.2 / WebKitGTK before 2.52.3 keep native scrollbars. Remaining: the WebKit computed-style proof is now written into plan 019 Task 6 (plan 016 Task 7, F3), and G29's native-platform audit stays open.

## Revisit scoping only if nested surfaces become required

- Section: Conditional projection extension (spec §6.4, §11)
- Priority: P1
- Status: closed 2026-12-10 by `decision-logs/2026-12-10-1312-layouts-as-widgets-and-customization-records.md` (design I.1–I.11), implemented in plan 053 Task 3.
- Source: plans/007-Phase-3-CSS-Projection.md (F7)
- What: if host composition needs nested surfaces, evaluate `@scope` boundaries and the platform floor, including resets, custom-property inheritance, state propagation, containers and portals. Replace the documented negative nesting test with positive isolation tests only after approving and specifying a new contract.
- Why: current attribute selectors support sibling surfaces; nesting leaks unset properties by design. `src/__tests__/css-scope-browser.test.ts` pins this unsupported case. `@scope` is a candidate, not an existing capability.
- Resolution: `baseCss` and `designSystemCss` take an opt-in `nested: true` that wraps each descendant rule in `@scope (<root>) to ([data-lf-ds])` (spec §6.4 rule 3 and "Nested projection"; `docs/styling.md`). Root rules stay unscoped, no variable reset is added, and the default output is byte-identical. The nested output needs Baseline 2025; a host on the 2024 floor uses `/dom`'s shadow mode in the slot. The positive suite in `src/__tests__/css-scope-browser.test.ts` replaces the pinned limitation.

## Revisit mixed-unit breakpoint ordering for non-16px roots

- Section: Conditional projection extension (spec §6.3, §6.4)
- Priority: P3
- Source: plans/007-Phase-3-CSS-Projection.md (F8)
- What: when an adopter needs mixed px/rem breakpoints at another root font size, compare a single-unit install restriction with an explicit host-context ordering contract. Add a crossed-order browser regression at a non-16px root before changing validation or projection.
- Why: `src/css/design-system.ts:84–99` sorts rem using a 16px assumption, while preserving authored units in query conditions. The shortcut and `docs/styling.md` disclose this; single-unit breakpoints avoid the ambiguity. Do not add DOM access to `/css` to infer the root size.

## Verify installed-package loader and worker entry before release

- Section: Phase 6 (spec §7.5, §13)
- Priority: P1
- Status: closed 2026-10-25 in plan 013 Task 2 (`scripts/release/archive-gate.ts`); re-run against the registry in Tasks 10 and 13.
- Resolution: the gate installs the packed archive into a temporary directory outside the checkout and runs from there: pack, store, reload and render through both runners (all three SDK entry points in the linked code); worker timeout then recovery; `liveframe gen`/`gen --check` through the installed binary; `liveframe mcp` over stdio with the default `workerRunner()` (seven tools, one draft packed and rendered); a browser bundle importing `/react`, `/preview/react`, `/css` and `/conformance/react` with no draft code; strict NodeNext consumer types for every subpath; and plain-Node calls into the host-API-free subpaths. Deleting `dist/preview/worker/entry.js` from a repacked archive makes step 1 fail with `ModuleNotFound ... entry.js`, so the gate can fail.
- Source: plans/006-Phase-2-Part-B-Packages-Storage-Runners.md (F4)
- What: install a Bun-generated release archive in an independent host outside this checkout, run it from another working directory, and pack, store, reload and render with both reference runners. Prove that the published `/preview` loader resolves all three SDK entry points through the installed package's own exports, shares the runner's SDK instance, and imports dot-escaped `data:` modules. Prove that `/preview/worker` includes and resolves its `./entry.ts` and protocol dependencies, times out a looping widget, then recovers. Prove `liveframe mcp` starts from the installed package with its default `workerRunner()`, listing the seven tools and packing and rendering one draft over stdio, so the published `bin` reaches both the MCP SDK and the worker entry. Coordinate archive inspection with “Exclude test fixtures from the release package”; preserve required worker/runtime files when removing tests. Re-run the approved loader gate on supported Bun upgrades.

- Why: checkout tests and browser bundle scans do not prove installed archive resolution. The approved `2026-10-23-2016-data-url-loader-encoding-and-sdk-resolution.md` decision requires this gate. If its revisit conditions occur, reopen plan 006 Task 8.5 and obtain approval for the factory-module fallback before changing the package format or loading scheme.

## Scope SDK data validation caching to the source-schema contract

- Section: SDK validation hardening, before cross-widget or cross-contract data reuse
- Priority: P1
- Status: closed 2026-10-24. The data cache now records which compiled data check accepted each object, so another validator checks it again (`src/sdk/render.ts`; regression `checked_data_is_checked_again_under_another_source_schema`; `docs/sdk.md` updated; SDK bench unchanged at 1.8–2.9 µs/node). Retention stays weak and there is no repeat walk within one validator.
- Source: plans/005-Phase-2-Part-A-SDK.md Task 10 (F2), plans/evidence/005-impact-analysis.md
- What: make check-once validation account for the compiled source-schema contract as well as data identity, while retaining weak retention and no repeat data walk within the same contract. Add a regression that reuses data accepted by one manifest under a manifest with incompatible sources: the second render must return pointed `invalid-prop` errors before widget execution, just as a fresh data clone does. Check both reference runners and rerun the SDK budget.
- Why: `src/sdk/render.ts` currently uses one module-private `WeakSet` across validators. A successful validation under one contract can suppress validation under another; freezing alone cannot establish schema compatibility. Until corrected, obey `docs/sdk.md`: reuse data only under the same source-schema contract, allocate a new object for each resolution, and supply JSON value properties rather than accessors. No cache redesign is approved by this handoff.
- Preview follow-up: done. The preview session no longer copies scenario data; it hands the runner the package's own scenario objects, which the SDK freezes in place (`src/preview/session.ts`, `scenario_data_is_the_packages_own_and_frozen_by_the_sdk`; plans/009-Phase-4-Part-B-Preview.md Task 8, F7).

## Reject nested non-JSON composed props and improve SDK diagnostics

- Section: SDK diagnostics
- Priority: P2
- Status: closed 2026-10-26 by plan 012 Task 12.
- Source: plans/005-Phase-2-Part-A-SDK.md Task 10 (F3), plans/evidence/005-impact-analysis.md
- What: add nested function/promise cases for primitive JSON props and composed-component props, including values discarded during expansion. Reject non-JSON composed props before invoking the component; preserve `function-prop` / `async-render` classifications and exact escaped pointers at the responsible check. Preserve bounded failures and all byte/depth checks, rerun the SDK budget, and update the guide's limitation when corrected.
- Why: top-level function/promise props have dedicated kinds, while nested primitive values can report `invalid-prop` (or be rejected by schema first). Composed props check only top-level values before expansion: a component that discards `{ payload: { callback: () => 0 } }` currently renders successfully. The emitted tree is valid, but this misses §7.1's non-JSON prop restriction. These are distinct rejection and diagnostic gaps; this handoff changes no implementation or current error contract.
- Done: composed props are walked as data at every depth before expansion (`isJson` in `src/sdk/render.ts`, reusing the input walker and its 128-level bound), so a discarded nested function or promise is `function-prop`/`async-render` at its escaped pointer. A primitive's own JSON props keep `invalid-prop` for nested non-JSON values, by design (its schema rejects first); the guide says so.

## Profile production browser selection costs before optimizing the renderer

- Closed 2026-11-01 by [plan 022](022-Phase-7-Part-I-Release-0-2-2-Performance-And-Accessibility.md) Task 2: `plans/evidence/022-browser-profile.md` records development and production builds under both proof design systems, warm and repeated, split into JSON parse, arrival validation, React work and layout plus paint from a Chromium trace. Production 679-node selection: validation 1.9 ms, React 12.5/12.1 ms, layout plus paint 0.29/0.28 ms, update 14.5/14.0 ms (certified/rack). Whole-tree streaming: development 9.8 ms, production 5.8 ms; patches 2.3 / 1.6 ms. React work dominates whole-tree arrival (87% / 76%) and the selection update (86%); patch mode is validation-bound in production. The preview follow-up below is not covered by that profile and stays open.
- Section: Renderer performance investigation (spec §7.1, §11)
- Priority: P2
- Source: plans/008-Phase-4-Part-A-React-Renderer.md Task 11 (F2), plans/evidence/008-impact-analysis.md
- What: profile the same 679-node agent-home selection update under both design systems in a production browser build. Record machine/browser/build/load, warm repeated samples and separate arrival validation, React rendering, layout and paint. Compare against the development instrumentation in `proof/tests/renderer-browser.test.tsx` (`selection_rerender_cost_is_recorded`); avoid treating Profiler callback intervals as isolated DOM commit or paint. Propose optimization only from measured costs, preserving full arrival checks, stable ids, fallbacks and all existing budgets. This handoff approves investigation, not a cache, tree patches or a new browser budget.
- Why: Task 8 Certified/Rack validation was 2.5/3.0 ms, Profiler render 58.8/59.5 ms and synchronous update 81.8/84.6 ms, above its 2 ms reporting threshold. These are development/profiling observations, not a measured production regression. HTTP state and warm switching pass their existing gates; neither measures full browser update latency. Keep the independent standalone-validator gate in its own P1 entry.
- Preview follow-up: also profile the preview matrix. Drawing 12 cells of the 679-node agent-home tree took 1.35 s (navigation plus draw, `proof/tests/preview-browser.test.ts`), with no budget and no split between validation, React, layout and paint (plans/009-Phase-4-Part-B-Preview.md Task 8, F5). Investigation only; no budget is approved.

## Evaluate generated implementation types for JSON-loaded catalogs

- Status: closed 2026-10-29 by [plan 017](017-Phase-7-Part-D-Renderer-And-Preview-Host-Integration.md) Task 7.
- Resolution: `liveframe gen <catalog> --implementations --out <file>` emits a separate module of literal `as const satisfies Definition` exports, so `implement()` infers props, slots, event names and numeric and object carry value types from a JSON-loaded catalog. `--check` drift-checks it (`bun run gen:check` covers both generated fixtures) and `react-types.test.tsx` rejects a wrong prop, slot and event at compile time. The generator stays in `src/sdk/gen.ts`, `/react` still imports nothing from `/sdk`, and no runtime implementation is generated. `docs/sdk.md`, `docs/renderer.md` and spec §7.2/§13 document the mode.
- Section: Conditional implementation authoring improvement (spec §7.2, §11)
- Priority: P4
- Source: plans/008-Phase-4-Part-A-React-Renderer.md Task 11 (F4), plans/evidence/008-impact-analysis.md
- What: if an adopter needs inferred implementation props/slot/event names from a JSON-loaded catalog, compare extending `liveframe gen` with continuing to use literal definitions or explicit prop narrowing. Any approved generator work must retain drift checks and type-level rejection tests, without importing the SDK into `/react` or generating runtime primitive implementations.
- Why: `implement()` already infers literal definitions, while JSON-loaded definitions use JSON records and string names by design. Explicit prop narrowing works today; no adopter requirement justifies adding a generator mode during renderer closeout.

## Give capture a public home for the authoring MCP server

- Section: Phase 8 (spec §7.5, §13)
- Priority: P2
- Source: plans/009-Phase-4-Part-B-Preview.md Task 8 (F2)
- Status: closed 2026-10-24 by plan 011.
- What: decide how `liveframe mcp` and outsiders call `capture(url, options)`. Today only the `liveframe preview capture` command is public; `src/cli/capture.ts` has no `package.json` export. Options are a `/preview/capture` subpath (a spec §13 table and host-API decision, since it needs Playwright and `Bun.write`) or keeping the MCP server in the same CLI module. Settle it in the Phase 8 plan with a decision log if it adds a subpath.
- Why: `docs/preview.md` says capture is a command only, while the Phase 8 note plans a direct call. The CLI may import its optional peers lazily, which a library subpath may not.
- Resolution: decision D3 in `decision-logs/2026-10-24-2330-authoring-mcp-server-contract.md`: no subpath. `capture()` stays in `src/cli/capture.ts` and `src/cli/mcp.ts` imports it directly, so `/preview` gains only the type-only `AuthoringConfig`, `PreviewBinding` and `PreviewSession`. A library subpath would need Playwright and host APIs; the CLI may import both lazily. `docs/preview.md` keeps capture as a command and `docs/mcp.md` documents the tool.

## Validate the page's published axes in capture

- Section: Capture robustness (spec §7.5)
- Priority: P4
- Source: plans/009-Phase-4-Part-B-Preview.md Task 8 (F4)
- What: validate the JSON in `data-lf-preview` (scenarios, widths, themes, designSystems) before use, and report a malformed value as an actionable error naming the attribute.
- Why: `capture()` currently trusts the page, so a malformed attribute surfaces as a raw `TypeError`. Pages built with `<Preview>` always publish valid axes, so this matters only for hand-built pages.

## Capture overlays that are open inside a preview cell

- Section: Conditional capture feature (spec §7.5)
- Priority: P3
- Status: closed 2026-12-16 by [plan 055](055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md) Task 10. Capture can seed local state and include overflowing overlays in each cell.
- Source: plans/009-Phase-4-Part-B-Preview.md Task 8 (F6)
- What: if an agent needs to review a menu, dialog or popover, design a way to open an overlay in a cell before capture, for example a URL parameter or a scripted step, without drafts gaining authority. Do nothing until an adopter asks.
- Why: capture screenshots each cell element after `data-lf-ready`, so overlays render closed. Portals sit outside the cell element.

## Fix initially-open dialogs in the demo host

- Section: Phase 6 demo primitives (spec §11)
- Priority: P1
- Source: plans/010-Phase-5-Conformance-Kit.md Task 10 (F1), plans/evidence/010-impact-analysis.md
- Status: owner-approved backlog 2026-10-25; required in plan 013 Task 5 before release. The demo host must fix it; the proof primitives may.
- What: first add the initially-open regression, then ensure the dialog mounts in its scoped portal, has no inert ancestor, keeps the background inert and emits its close intent on Escape. Preserve SSR/hydration and the closed-then-open lifecycle checks. Diagnose the initial portal relocation before choosing the fix.
- Why: the read-only impact probe reproduces an inert dialog after first-arrival `open: true`; passing the existing lifecycle suite does not cover this path.
- Note (2026-11-08, plan 030 Task 5): did not block the orchestration flows; `initially_open_dialog_is_dismissable` still passes in `demo:test`, so this entry is unchanged by that task.

## Verify conformance registrations in other runners and browsers

- Section: Conformance portability (spec §13)
- Priority: P3
- Source: plans/010-Phase-5-Conformance-Kit.md Task 10 (F2), plans/evidence/010-impact-analysis.md
- Status: narrowed 2026-10-29 in plan 019 Task 6. WebKit and Firefox coverage is done; Vitest/Jest registration remains because both blocked-peer preloads need Bun's `mock.module`.
- What: smoke-test registrations in Vitest/Jest using Bun as tool runner. Firefox/WebKit coverage is done; keep Bun as the only runner until a Vitest/Jest registration and its preload replacement are executed.
- Why: runner-independent signatures and Chromium execution do not establish compatibility with other runners. Browser compatibility is now covered; runner compatibility is not.
- Done (2026-10-29): `LIVEFRAME_BROWSER=webkit` and `LIVEFRAME_BROWSER=firefox` run all six browser test files. Chromium 156, Firefox 157 and Playwright WebKit 27.2 pass; CI installs all three. `preloads_are_effective` re-proves both blocked-peer preloads under the only runner used, Bun. WebKit forced-colour emulation and headless backdrop screenshots are recorded limitations in `docs/styling.md` and `plans/evidence/019-engines.md`.
- Note (2026-10-25, plan 012 Task 15 F4): both peer-blocking preloads (`src/__tests__/fixtures/no-playwright.ts`, `no-mcp-sdk.ts`) use Bun's `mock.module`, so moving the suite to another runner silently makes them decorative again — the exact defect plan 012 Task 13 fixed (D6). Whatever registration is verified must also re-prove that the two blocked-peer tests fail without their preloads.

## Prove the demo conforms through the installed package

- Section: Phase 6 demo conformance (spec §13)
- Priority: P2
- Source: plans/010-Phase-5-Conformance-Kit.md Task 10 (F3), plans/evidence/010-impact-analysis.md
- Status: owner-approved backlog 2026-10-25; scheduled in plan 013 Task 6, with archive/registry gates in Tasks 2, 10 and 13.
- What: register store, catalog, design-system, server and browser suites from the installed package against the demo's own subjects and page. Check archive contents and optional-peer separation with the existing release gates.
- Why: checkout guide tests prove the API examples, not that outsiders can install and run the complete kit.

## Evaluate a conformance suite for runners

- Disposition: retained as backlog P4 by the owner on 2026-10-25 (plan 010 Task 10 F4; plans/evidence/010-impact-analysis.md); evaluate only when an adopter supplies a runner.
- Status: closed 2026-11-09 in plan 031 Task 3 (impact finding F8, `plans/evidence/031-impact-analysis.md`): `runnerSuite()` in `/conformance` proves the contract for any runner (hash verification, time limit, result validation, `limit-exceeded`, libraries) and, on request, isolation. The reference runners and `quickjsRunner()` pass it. The `CaptureBackend` suite question below stays conditional on an adopter.

- Section: Conditional conformance work (spec §7.4, §7.5)
- Priority: P4
- Source: plans/009-Phase-4-Part-B-Preview.md Task 8 (F9)
- What: if an adopter supplies an isolated runner (Synapta's), consider a Phase 5 suite proving it returns the same trees, typed errors and time-limit behaviour as the reference runners. The `every_proof_scenario_passes_check` cases in `src/__tests__/preview-session.test.ts` are the seed.
- Extended 2026-10-29 (plan 018 Task 8 F6): `/runner-kit` now lets a host build its own runner, and `CaptureBackend` lets it supply its own capture engine, so the same question applies to both. A runner suite would check hash verification, the time limit, result validation and `limit-exceeded`; a backend suite would check the `CaptureBackend` contract (axes, `waitReady`, PNG bytes, nullable snapshot, `close`). `src/__tests__/fixtures/capture-backend.ts` seeds the second. Still conditional on an adopter supplying either.
- Why: preview and production must use the same runner, and today nothing checks a custom runner against the contract. Phase 5 covers catalogs, design systems, renderers and stores only.

## Give agents the catalog id and one error set

- Section: Phase 8 follow-up (spec §13, `liveframe mcp`)
- Priority: P4
- Status: closed 2026-10-26 in plan 012 Task 10 (`decision-logs/2026-10-25-0231-release-0-1-0-hardening-and-api-freeze.md`, R13): `list_vocabulary` now returns `{ catalogId, vocabulary }`, and the all-scenarios result reports each distinct error once with the scenarios that share it. The agent loop reads the id from the tool instead of a literal.
- Source: plans/011-Phase-8-Authoring-MCP-Server.md Task 7 (findings), Task 8 handoff
- What: no MCP tool returns `catalogId`, so a widget manifest's `/catalogId` can only be known out of band; a wrong guess fails as `catalog-mismatch` with no `expected` and no way to look it up. Separately, `render_scenarios` renders every scenario and so repeats an identical tree error once per scenario. Decide whether `list_vocabulary` or `list_primitives` should carry the catalog id, whether `pack_draft` should name the expected id, and whether the all-scenarios result should deduplicate errors by `pointer`, `kind` and `message`.
- Why: both are tool-result shape decisions that change spec §13, so plan 011's scripted agent records them instead of making them; it writes `"proof.ui@1"` as a literal in `proof/tests/mcp-agent-loop.test.ts`. A real agent has no file system and only these tools.

## Offer generated implementation definitions to MCP clients

- Status (closed 2026-10-31, plan 021 Task 14.4): `generated_types({ module? })` and `/authoring` `generatedTypes({ module? })` now return typed components, implementation definitions or the elements schema, byte-identically to the CLI. The default response is unchanged; invalid selectors return a typed error at `/module`.

- Section: Phase 8 follow-up (spec §7.2, §13)
- Priority: P4
- Source: plans/017-Phase-7-Part-D-Renderer-And-Preview-Host-Integration.md Task 8 (F4), plans/evidence/017-impact-analysis.md
- What: `generated_types` returns the typed component module only, so an agent authoring app implementations over MCP cannot fetch the `--implementations` definitions and must shell out to the CLI. If adopters need it, add a variant (an argument or a second tool) returning the definitions module byte-identically, and document it in spec §13 and `docs/mcp.md`.
- Why: Task 7 added the definitions mode for app implementations, but MCP tool changes are a spec §13 surface and no adopter has asked for the route yet; v1 keeps the seven-tool surface.

## Add a setState intent tool to the authoring MCP server

- Status: closed by plan 021 Task 14.5 (2026-10-31): offered-state-only tool and matching `/authoring` operation, typed rejections and state-preserving preview capture.

- Section: Phase 8 follow-up (spec §7.5, §13)
- Priority: P4
- Source: plans/011-Phase-8-Authoring-MCP-Server.md (not in this plan), Task 8 handoff
- What: an agent cannot check tier-2 behaviour (a filter or a toggle changing the tree) except by passing `state` to `render_scenarios`. If adopters need the loop, add one tool that posts a `setState` intent to the session and returns the re-rendered tree, keeping actions out (law 4). `session.intent()` already does the work; the cost is a spec §13 change and a second place where agent input reaches the session.
- Why: deferred so v1 keeps the seven-tool surface and no intent path from an agent.

## Accept draft files from disk paths in pack_draft

- Section: Phase 8 follow-up (spec §13)
- Priority: P4
- Status: closed 2026-10-31 in plan 021 Task 14.6: CLI-only opt-in `draftRoot`, canonical directory/file containment, bounded top-level reads and typed `/dir` errors. Inline transport remains available.
- Source: plans/011-Phase-8-Authoring-MCP-Server.md (not in this plan, D5), Task 8 handoff
- What: `pack_draft` takes inline file contents, which suits an agent without a file system but makes a human-driven client paste every file. If a client needs paths, add them behind an explicit opt-in in the config, with the path checks (`..`, symlinks, allowed roots) that D5 rejected for v1.
- Why: rejection recorded in `decision-logs/2026-10-24-2330-authoring-mcp-server-contract.md`; revisit only when an adopter asks.

## Make the no-playwright test preload effective

- Section: Test hygiene (`src/__tests__/fixtures/no-playwright.ts`)
- Priority: P4
- Status: closed 2026-10-26 in plan 012 Task 13: the preload now uses `mock.module` for `playwright` and `playwright-core`, and `capture_without_playwright_reports_install_hint` was checked to fail when the preload is removed (installed Playwright then reports `Cannot open …` instead of the install hint).
- Source: plans/011-Phase-8-Authoring-MCP-Server.md Task 2 (finding)
- What: a Bun preload `plugin()` with `onResolve` does not intercept dynamic imports of bare specifiers on Bun 1.4.4, so `no-playwright.ts` never blocks `playwright` and `gen_runs_without_playwright` passes trivially. Rewrite it with `mock.module` from `bun:test` like `src/__tests__/fixtures/no-mcp-sdk.ts`, then confirm `gen_runs_without_playwright` and a `preview capture` case both fail when the peer is blocked.
- Why: the equivalent MCP SDK case is proved today; the Playwright one is not, and plan 009's "runs without Playwright" claim rests on it.
- Done: same as What. `gen_runs_without_playwright` now proves something (its preload really blocks the peer), and the capture case fails if the block is removed.

## Give the MCP tools one error shape

- Section: Phase 8 follow-up (spec §13, `liveframe mcp`)
- Priority: P4
- Status: closed 2026-10-26 in plan 012 Task 10 (`decision-logs/2026-10-25-0231-release-0-1-0-hardening-and-api-freeze.md`, R13): chose the looser argument schema — `pack_draft` and `render_scenarios` validate in the handler with `validateManifestShape`, `validateScenario` and `validateJson`, so argument errors are `LiveframeError[]` at document-root pointers; the published shapes stay in `$defs` as documentation.
- Status (residual closed 2026-10-31, plan 021 Task 14.3): removed `pack_draft`'s top-level `required`; property descriptions retain the required-key hints. Missing keys now reach handler validation and return `LiveframeError[]` at `/files`, `/entry`, `/manifest` and `/scenarios`. Non-object `arguments` remain a protocol-level rejection, pinned over stdio and documented in spec §13 and the MCP guide.
- Source: plans/011-Phase-8-Authoring-MCP-Server.md Task 9 (F2), `plans/evidence/011-impact-analysis.md`
- What: argument-schema rejection happens in the MCP layer (`fromJsonSchema`) before the tool's handler, so it returns a bare string — `Input validation error: Invalid arguments for tool pack_draft: data/manifest/id must match pattern "…"` — with `data/…` pointers and no `kind`, `expected` or `nodeId`, while every failure past the schema is a `LiveframeError[]` with JSON pointers from the document root. Decide either to have `pack_draft` and `render_scenarios` accept a looser argument schema and validate inside the handler with `validateManifest`/`validateWidgetPackageShape`, returning the same typed errors, or to state the two shapes as the contract. `docs/mcp.md` already documents both; the cost of the first option is losing per-argument schema hints in `tools/list`.
- Why: an agent that reads structured errors everywhere has to special-case one path, and the `data/` pointer prefix does not address the manifest the agent wrote.

## Prove layout mistakes structurally, not by pixel height

- Section: Phase 8 follow-up (agent authoring)
- Priority: P4
- Status: closed 2026-10-31 in plan 021 Task 14.10: `capture_preview({ layout: true })`, `capture(url, { layout: true })` and `liveframe preview capture --layout` return each cell's node boxes and right-edge overflow; the proof loop now asserts that `Inline` buttons share a `y` and `Stack` buttons' `y` increases, with no pixel threshold.
- Source: plans/011-Phase-8-Authoring-MCP-Server.md Task 7 (loop 3), Task 9 (F5)
- What: the layout proof measures a captured cell's PNG height at width 360 and asserts a threshold fixed at 133 px (`Inline` cells 102–113 px, `Stack` cells 163–177 px). It catches the shipped mistake, but it says nothing about a row that is too wide, and the margin is machine-sensitive. If adopters rely on layout iteration, consider a structural assertion instead — for example a tool that returns each node's box, or a cell-width check for overflow — rather than thresholds.
- Why: a pixel threshold proves one layout at one width; it is a proof of the loop, not a general layout check, and no tool today reports geometry.

## Let an app raise the capture cell bound

- Section: Phase 8 follow-up (spec §7.5, §13)
- Priority: P4
- Status: closed 2026-10-31 in plan 021 Task 14.9: `AuthoringConfig` and `createAuthoring()` accept `maxCaptureCells` (integer 1–48, default 12), validate at startup and refuse excess cells before screenshots. The tool advertises its bound; the guide documents response-byte limits and narrowing axes.
- Source: plans/011-Phase-8-Authoring-MCP-Server.md Task 6, Task 9 (F7)
- What: `capture_preview` caps a call at the literal `12` in `src/cli/mcp.ts`, and spec §13 states that bound. Three widths × two themes × two design systems is already twelve, so an app with a third theme or design system cannot capture its full matrix in one call. Either keep the cap and say the reason in the spec, or take it from `AuthoringConfig` with a documented maximum.
- Why: the number was chosen to bound one PNG per cell in a tool result; it is a transport bound, not a contract the app should be unable to reach.

## Bound the tree size render_scenarios returns

- Section: Phase 8 follow-up (spec §13)
- Priority: P4
- Status: closed 2026-10-26 in plan 012 Task 10 (`decision-logs/2026-10-25-0231-release-0-1-0-hardening-and-api-freeze.md`, R13): kept the whole tree and refused past 256 KiB with `limit-exceeded` at `/scenario`, naming the size and the limit — a typed error beats a client-side truncation, and a node handle would need a new tool or session state.
- Source: plans/011-Phase-8-Authoring-MCP-Server.md Task 4, Task 9 (F8)
- What: `render_scenarios({ scenario })` returns the whole tree as one text block — 115,851 bytes for the proof's 679-node agent-home tree in 25.6 ms. Nothing bounds a larger widget, so a tree could exceed a client's per-result limit and truncate mid-JSON, which is worse than a typed error. Measure the practical client limit, then either return a summary plus a per-node handle, or refuse past a byte budget with a typed error naming the scenario and the size.
- Why: every other agent-facing result is bounded (12 cells, sixteen kinds, one vocabulary), and a truncated tree gives an agent no actionable error.

## Gate the lint warnings, not only complexity

- Status: closed 2026-11-04 by [plan 025 Task 1](025-Phase-7-Part-L-Release-0-2-3-Simplification-And-Release.md): `bun run lint` is `biome lint --error-on-warnings .` and reports 0 warnings and 0 infos. `src/` narrows instead of asserting; the `biome.jsonc` override turns `noNonNullAssertion` off only for tests, benches, proof harnesses and evidence scripts. The entry below is historical.
- Section: tooling (`biome.json`, `bun run lint`)
- Priority: P3
- Source: plans/evidence/012-impact-analysis.md F2
- What: `bun run lint` exits 0 with 40 warnings (`noNonNullAssertion` 31, `noUnusedVariables` 4, `noUnusedImports` 3, `noTemplateCurlyInString` 1, `useDomNodeTextContent` 1) plus 3 infos; only `complexity/noExcessiveCognitiveComplexity` is an error. Raise the rules the codebase can meet to `error` (start with the unused-symbol pair, which is always safe), fix the sites, and either fix or explicitly `off` the non-null assertions in test fixtures — or add `--error-on-warnings` once the count is zero. Do not enable a rule that needs a mass suppression.
- Why: a gate that only one rule enforces leaves the rest to drift; the count has been stable at 40 for months because nothing checks it.

## Return the bound preview URL from the authoring MCP server

- Section: Phase 8 follow-up (spec §13, `liveframe mcp`)
- Priority: P4
- Source: plans/evidence/012-impact-analysis.md F5
- What: `authoring.url()` resolves the host's `preview()` binding but no tool result carries it, so neither the agent nor the human reviewing a capture can open the page the captures came from. Return it once — from `pack_draft` (after the first successful pack, when the binding exists) or from a small read-only `preview_url` tool — and document that the URL is the app's own page, not a public one.
- Why: the agent loop proves a page exists and is read-only; without the URL a reviewer cannot look at what the agent iterated on, which is the point of a bound preview.

## Cap or report the in-process runner's module memory

- Section: Preview runners (spec §7.5)
- Priority: P4
- Source: plans/evidence/012-impact-analysis.md F6
- Status: closed 2026-10-29 in plan 018 Task 7 (`decision-logs/2026-10-29-1244-runner-kit-capture-and-authoring-library.md`): `inProcessRunner({ maxModules? })` reports `stats().modules` and refuses a new hash past `maxModules` (default 256) with `limit-exceeded`. The count is the loader's process-wide map.
- What: `inProcessRunner()` cannot unload a module, so its memory grows with every distinct package it renders; spec §7.5 and `docs/packages.md` say so, and nothing measures or bounds it. Decide between a recycle mechanism (in-process there is no worker to replace, so real recycling means a fresh context — a different design) and an observable count (a `stats()` or a logged warning past a threshold), so a long-lived server rendering many drafts does not grow silently.
- Why: every other cache in the reference runners is bounded (64 validators, `maxPackages` in the worker); the in-process module map is the one unbounded structure, documented but unmeasured.

## Record the worker host re-validation cost in a budget

- Section: Preview runners (spec §7.5)
- Priority: P4
- Status: closed 2026-11-01 by [plan 022](022-Phase-7-Part-I-Release-0-2-2-Performance-And-Accessibility.md) Task 4.
- Resolution: both accepted paths are done. `compileValidator` now reuses catalog-level work across manifests (`plans/evidence/022-validator-reuse.md`), and the worker's host cost is stated as a per-render budget in `docs/packages.md`: 0.907 ms median and 2.256 ms p95 on the 679-node agent-home tree, about 15% of a 5.9 ms worker render, with one compiled validator kept per package hash so repeat renders only re-validate. The 0.2.1 note's ~2 ms against 1.8 ms of render no longer holds, because the compile left the per-render path.
- What: re-validating every worker result on the host costs ~2 ms/render against 1.8 ms of render (4.19 ms overhead, plan 012 Task 3), above that task's 1 ms target. The cost is the price of law 2 for code outside the host's realm, and it stays inside the 100 ms default timeout. Either state the overhead as the runner's budget in `docs/packages.md`/spec §7.5, or cache the validator per `(catalog, capabilities, manifest)` so repeat renders of one package stop recompiling — the validator cache exists but is keyed for the in-process path.
- Why: a security control with an unrecorded price gets removed the first time someone measures it, and the same package re-rendered in a loop currently compiles its validator on every call.

## Decide the Clay-derived git-status labels fixture

- Disposition: added 2026-10-27 with the owner's approval after plan 013 Task 14 (`plans/evidence/013-impact-analysis.md` F4). The repository audit left the item open; the agent-acceptance record already exposes the derivation to the owner.
- Section: Repository (tests and fixtures)
- Priority: P2
- Source: plans/evidence/013-repository-audit.md:75
- What: `src/__tests__/fixtures/widgets/git-status/labels.ts` is a near-verbatim copy of Clay's `packages/git/src/status.ts`, and the owner has not ruled on it. Choose one: keep it as the owner's own code, replace it with a neutral fixture, or attribute the source in-repo.
- Why: the public repository should not carry unexplained third-party-derived code; the proof widgets already record their derivation, so the fixture is the one unclear case.
- Status: closed 2026-10-29 in plan 020 Task 1. The owner's decision, verbatim: "Go with option 1" — keep it as the owner's own code, with a note in the repository. `labels.ts` now states in its header that it is the owner's own code, adapted from the owner's own Clay project (`packages/git/src/status.ts`, commit `7770d18c`), so no third-party licence applies; the `@clay/git` package header is gone. Nothing else changed: the labels, their consumers (`src/__tests__/fixtures/widgets/git-status/git-status.tsx`, `proof/widgets/clay/git-status.tsx`) and every dependent test and golden are unchanged.

## Cover /preview in the archive gate's Node probe

- Disposition: added 2026-10-27 with the owner's approval after plan 013 Task 14 (`plans/evidence/013-impact-analysis.md` F5).
- Section: Release gates (spec §13)
- Priority: P3
- Source: plans/evidence/013-impact-analysis.md F5
- Status: closed 2026-10-29 in plan 018 (impact finding F3, `plans/evidence/018-impact-analysis.md`): `node-probe.mjs` imports `/preview`, renders the packed widget through `inProcessRunner()` under plain Node (which runs the `data:` URL loader), reads `stats().modules` and calls `createPreview()`; the archive gate's "host-API-free subpaths under node" step passes.
- What: spec §13 declares `@arnilo/liveframe/preview` host-API-free, but `scripts/release/fixtures/node-probe.mjs` imports only `.`, `/sdk`, `/css`, `/pack`, `/store` and `/conformance`. Import `/preview` there and assert its exports under plain Node.
- Why: the probe is the published-package portability proof; the one host-API-free subpath it skips is the one an adopter would notice. A manual Node 26.11.1 import already succeeds, so this is coverage, not a defect.

## Move the demo host onto the no-paint and alpha forms

- Disposition: added 2026-10-28 with the owner's approval after plan 016 Task 7 (`plans/evidence/016-impact-analysis.md` F4).
- Section: Release demo (spec §6.2, §13)
- Priority: P3
- Source: plans/016-Phase-7-Part-C-Styling-Paint-Alpha-Contrast-And-Native-Parts.md Task 7 (F4)
- What: `examples/demo-host/{catalog,theme,design-system}.json` still declare `colour.transparent` and twelve `*.alpha-*` roles (`shadow.ambient.alpha-0-14`, `border.hairline.alpha-1`, `surface.scrim.alpha-0-55`, …) that plan 016 retired from the proof. Replace them with `"none"` and `{ role, alpha }`, declare the demo's contrast pairs, regenerate its fixtures, and keep `bun run demo:test` green. Both forms stay valid in 0.2.0, so this is not a break.
- Why: the demo is the example outsiders copy. It should show the shipped way to clear paint and apply translucency, not the pattern the release replaced.

## Export the recipe colour types

- Disposition: added 2026-10-28 with the owner's approval after plan 016 Task 7 (`plans/evidence/016-impact-analysis.md` F5).
- Section: Public API (spec §6.2, §13)
- Priority: P4
- Source: plans/016-Phase-7-Part-C-Styling-Paint-Alpha-Contrast-And-Native-Parts.md Task 7 (F5)
- What: `ColourValue` and `ShadowLayer` (`src/formats/dtcg.ts`) and the `noPaint` constant (`src/formats/fixed.ts`) are not exported from the root, although `Recipe` and `ResolvedRecipe` use them. An adopter writing recipe tooling can derive the type with `NonNullable<Recipe["borderColor"]>` but cannot name it. Decide whether to export the two types and the keyword, and update `src/__tests__/exports.test.ts` and the API docs together.
- Why: exports are frozen by minor-version policy, so adding names is cheap now and costs a deliberate decision later. No adopter has asked yet.

## Identify the intermittent full-check failure seen in plan 018 Task 6

- Closed 2026-11-15 (plan 033 Task 9): all wall-clock assertions were removed from `bun run check` (`src/__tests__/`, `proof/tests/`, `packages/*/src/__tests__`), replaced by structural / operation-count / read-count checks for linear-time guards, `bun:test` per-test timeouts for hang guards, and `bench/metrics.ts` `budget()` checks in `bench/` (using `process.cpuUsage()` where appropriate). `src/__tests__/no-wall-clock-gate.test.ts` (`no_wall_clock_assertions_in_the_gate`) prevents reintroducing wall-clock assertions in `bun run check`, allowing only the same-run ratio guards in `src/__tests__/compiled-schema.test.ts` and `src/__tests__/sdk-stream.test.ts`.
- Disposition: added 2026-10-29 with the owner's approval after plan 018 Task 8 (`plans/evidence/018-impact-analysis.md` F5).
- Section: Test suite (spec §13)
- Priority: P4
- Source: plans/018-Phase-7-Part-E-Runner-Kit-Capture-And-Authoring-Library.md Task 6 notes
- What: one full `bun run check` run after the bundle test was added reported a single failing test whose name was not captured; later full runs (Tasks 6 and 7, and 833 pass / 0 fail on 2026-10-29) were green. If it recurs, capture the test name and the machine load at the time before changing anything; the CSS switch budget under VM load (plan 018 Task 4) is the known candidate.
- Why: an uncaptured intermittent failure is cheap to diagnose the first time it is logged and expensive after it has become routine to re-run.
- Update (2026-11-08, plan 029 Task 8): at load 17–27 two full `bun run check` runs failed 4 and 8 tests, all gated on absolute milliseconds or a 5 s test timeout (`all_proof_scenarios_render_with_both_scoped_design_systems` 100 ms cap, the CSS-switch frame budgets, `in_process_warm_overhead_under_point_one_ms`, `validator_smoke_under_5us_per_node`, five `cli-mcp` timeouts, `install_validation_of_agent_home_within_budget` in plan 029 Task 6). Six of the eight passed when re-run alone. Decide whether timing gates read `os.loadavg()` and skip above a threshold, or move to the bench stage; the test names and load are now captured.

- Update (2026-11-08, plan 030 Task 11): one whole-plan `bun run check` (load 5 rising to 18) failed `verify_agent_home_under_20_ms` (208 ms); alone it passed twice and failed once (163 ms). Fourteen paired samples against the commit before the dependency work give medians 15.5 ms (base) and 15.0 ms (head), so it is load, not code. The test takes **one** sample against a 20 ms gate (`src/__tests__/pack.test.ts:264`); take the median of several, or the fastest of N, as `bench/pack-libraries.bench.ts` does. `bench/host.bench.ts`' pipeline gates (`skipped − load`, two separately timed segments) failed 3 of 5 runs at load 16–37 (0.34–0.39 ms against 0.2) and passed at -0.10 and 0.04 ms; time the pipeline as one fastest-of-N figure instead. See [impact review](evidence/030-impact-analysis.md) F10.

## Test the capture snapshot format across the Playwright peer range

- Disposition: added 2026-10-29 with the owner's approval after plan 018 Task 8 (`plans/evidence/018-impact-analysis.md` F7).
- Section: Preview capture (spec §7.5)
- Priority: P4
- Source: decision-logs/2026-10-29-1244-runner-kit-capture-and-authoring-library.md (CL-05)
- What: `docs/preview.md` and the decision log describe the default backend's snapshot as Playwright's `ariaSnapshot()` YAML on the `^1.49.0` peer range, but only the installed 1.64.1 is exercised. Run the browser capture test against 1.49 and the newest release (a scratch install, not a new dependency), and either confirm the opaque-text claim or narrow the stated range.
- Why: the snapshot is opaque text by design, so a format change across minors would pass every test and still change what an agent reads.

## Design tree patches for streaming agent surfaces

- Status: closed 2026-11-01 by plan 021 (CL-15; decision-logs/2026-10-30-2212-tree-patch-format-and-operations.md, Tasks 9–12, released in 0.2.1). Optional `liveframe/tree-patch/1` format, `diffTrees`, `applyPatch` and `<Surface>` identity-keyed subtree reuse meet the LF-17 targets at 228 B gzip median and 2.7 ms arrival validation plus commit.
- Disposition: deferred 2026-10-29 after plan 019 Task 7. The approved streaming decision warrants patches; the patch format and API need the owner's explicit approval before a plan task is written.
- Section: Agent surfaces (spec §9)
- Priority: P2
- Source: plans/019-Phase-7-Part-F-Agent-Surfaces-Conformance-Corpus-And-Engines.md Task 3 and Task 7; decision-logs/2026-10-29-1737-streaming-tree-patches.md
- What: design a patch format and transport for `renderElements()` streaming, then re-measure the same 679-node agent-home subject at 10 revisions/s against the fixed thresholds (gzip above 1 KiB or arrival validation plus React commit above 8 ms). Keep full arrival validation and the whole-tree path as the fallback.
- Why: the measured whole-tree update is 117,985 JSON bytes, 5,099 gzipped and 12.1 ms validation plus commit, while only 8–11 changed leaf bytes are needed per revision. Clay's top-priority agent surface remains outside its streaming budget until a patch design is approved and built.

## Ship the post-0.2.0 documentation corrections

- Status: closed 2026-11-01 by plan 021 Task 15 and Task 18, released in 0.2.1. F1–F4 documentation corrections shipped in the 0.2.1 release.
- Disposition: added 2026-10-30 with the owner's approval in plan 020 Task 10 (`plans/evidence/020-impact-analysis.md`). These are factual corrections found after the `v0.2.0` tag, so the published archive still carries the earlier wording.
- Section: Phase 7 follow-up (docs and spec, spec §13)
- Priority: P2
- Source: plans/evidence/020-impact-analysis.md (F1–F5)
- What: the published 0.2.0 archive predates four corrections now in the repository: `docs/spec.md` §13's `/sdk/gen` row names `generateElementsSchema()` (F1); `docs/compatibility.md` §0.2.0 states the release in the present tense instead of "the next planned release" and "not shipped yet" (F2); `docs/adopters-0.2.md` states that the LF-17 measurement warrants tree patches and that the design needs separate approval, instead of saying the measurement "decided against" them (F3); `README.md` names `0.2.0` as the current release (F4). Ship them in the next patch release (0.2.1) or alongside the next fix, and re-run `bun run check`, `docs-links` and `docs-wording`.
- Why: the adopter-facing guide and the compatibility policy are the two documents an outsider reads before migrating, and both currently misstate the shipped release. No runtime, format, export or threshold changes, so a patch release is enough and no new candidate is needed for correctness — only the archive's docs change.

## Enable trusted-publisher dist-tag management on npmjs.com or update next tag

- Section: Release automation (spec §13)
- Priority: P3
- Source: plans/021-Phase-7-Part-H-Release-0-2-1.md Task 18, plans/evidence/021-impact-analysis.md (F1); recurred for 0.2.2 (plans/022-Phase-7-Part-I-Release-0-2-2-Performance-And-Accessibility.md Task 16, `dist-tags` `{ latest: '0.2.2', next: '0.2.2-rc.2' }`, run 41531726855): run `npm dist-tag add @arnilo/liveframe@0.2.2 next`, or enable the toggle.
- What: Step 4 of the GitHub Actions publish workflow (`npm dist-tag add @arnilo/liveframe@0.2.1 next`) returned 403 because npmjs.com's trusted publisher configuration requires explicitly enabling "Allow npm dist-tag". As a result, `dist-tags` currently shows `{ latest: '0.2.1', next: '0.2.1-rc.1' }`. Either enable the "Allow npm dist-tag" toggle in package publishing settings on npmjs.com, or run `npm dist-tag add @arnilo/liveframe@0.2.1 next` manually using maintainer credentials.
- Why: CL-14 and `docs/compatibility.md` § Release process step 4 state that `next` should remain at or above `latest` so installations referencing the prerelease tag do not resolve older code than the default release.


- Recurrence (plan 025 Task 10): [run 41858182585](https://github.com/ashiqrniloy/liveframe/actions/runs/41858182585) successfully published 0.2.3 under `latest`, then npm 12.2.1 returned E403 on `next` because the trusted publisher cannot manage dist-tags. Registry initially confirms `{ latest: 0.2.3, next: 0.2.3-rc.1 }`. Owner asked to run `npm dist-tag add @arnilo/liveframe@0.2.3 next`; repair confirmation pending. All earlier exact-version tag examples above are historical; use 0.2.3 for this repair.

## Proof styles fail the opt-in contrast audit

- Section: Styling (spec §6.2, §6.5)
- Priority: P3
- Source: plans/022-Phase-7-Part-I-Release-0-2-2-Performance-And-Accessibility.md Task 6
- What: `auditContrast` reports nine non-text findings across the two shipped proof design systems, all boundaries rather than text. Certified (3): `button.primary.root.rest` border `accent.fill` on its own fill (1:1), and `select.default.list.rest` / `dialog.default.content.rest` border `border.subtle` on `surface.module` (1.65:1). Rack (6): `border.hairline` on `surface.base` / `surface.well` at 1.35:1 for button, text-field, tabs and disclosure, and `focus.ring` on `accent.primary` (1:1) and on `diagnostic.error` (1.3:1) at focus. WCAG 2.2 §1.4.11 asks for 3:1. Raise the implicated roles or declare the boundaries as `none` where the fill alone identifies the control, then turn on `designSystemSuite({ contrast: true })` in the repository's own proof test.
- Why: the audit is opt-in, so nothing fails today, and the proof fixtures are what adopters copy. The vocabulary's declared pairs pass because they only cover text; these are exactly the recipe-only pairs the audit was added to find.

## Re-run the full benchmark suite on a quiet host

- Section: Release automation (spec §13)
- Priority: P1
- Status: scheduled in [plan 049](049-Phase-7-Part-AJ-Release-0-5-0.md) as part of LF-41.
- Status (2026-12-03, plan 049 Task 1): the gate rule is now [two-class](../decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md). `cpu` and `count` budgets are enforced everywhere, CI included. `wall` and `ratio` budgets are enforced only in a stage where processes outside its own process tree used ≤ 1.0 core, with up to three runs per stage. No budget is relaxed. Plan 049 Task 10 records the pass under this rule.
- Status (2026-12-04, plan 049 Task 10): **closed**. A clean pass on a GitHub-hosted runner (Intel Xeon 6975P-C, 4 CPUs, run 47217756890, `5a34577`): all 26 stages passed, with other processes at most 0.36 cores in any stage. Decisions of 2026-12-04 changed how the run is judged:
  - [the run uses a hosted runner](../decision-logs/2026-12-04-0150-recorded-benchmark-run-on-a-github-hosted-runner.md), because the workstation is never quiet;
  - [a missed `wall` or `ratio` budget is judged against `v0.4.1` on the same runner](../decision-logs/2026-12-04-0300-judge-wall-and-ratio-budgets-against-the-last-release.md), and [one the base cannot reach by the majority of the head's runs](../decision-logs/2026-12-04-0353-judge-budgets-newer-than-the-base-by-the-head-majority.md);
  - [the element stream is measured against `JSON.parse` + `renderElements`](../decision-logs/2026-12-04-0427-measure-the-element-stream-against-parse-and-render.md).
  No limit moved. The record ([record](evidence/049-bench.md)) lists every compared budget with both sides' miss counts. Earlier attempts: `plans/evidence/049-bench-attempt-1.md` to `-4.md`.
- Source: plans/022-Phase-7-Part-I-Release-0-2-2-Performance-And-Accessibility.md Task 16, plans/evidence/022-release-readiness-review.md (Bench gates)
- What: After the 0.2.2 first-compile fix and the cache guard, `bun run bench` failed its micro-timing gates (validator ≤ 1.5 µs/node, `applyPatch` ≤ 0.5 ms, and once the 0.25 ms reuse figure) in eight attempts at host load 6–20 from unrelated work. The `0.2.2-rc.1` code failed the same gate under the same load, and the generic baseline slowed by the same factor. The impact analysis (plan 022 Task 18, area 7) tried once more on 2026-11-03 at load 35–39 and failed every validator gate with the generic baseline 5× slow (5.756 µs/node on `agent-home`), so that run measures the machine. Re-run `timeout 600 bun run bench` when the host is idle (1-minute load average below 2, with `uptime` recorded) and add the figures to `plans/evidence/022-impact-analysis.md` area 7. Plan 023 (2026-11-03) adds two more figures to take on the same idle host: a full `bun run check` (tests that failed at load 16–27 there: `verify_agent_home_under_20_ms`, `in_process_warm_overhead_under_point_one_ms`, `validator_smoke_under_5us_per_node`, `every_proof_scenario_passes_check`, the `switch_*` browser cases) and the `pack()` median-of-20 comparison from plan 023 Task 9. Plan 024 Task 1 (2026-11-03) tried at load 13–14 and did not run it: a long-lived QEMU VM holds about 400% CPU, so the host will not go below 2 by itself (`plans/evidence/024-baseline.md`; append the idle-host run there). It added `bench/ab.ts` and `--json` on the benches, so every later perf claim is an interleaved paired ratio. Plan 025 Task 8 owns it.
- Why: the release shipped on interleaved A/B evidence and an unchanged hot path, not on a clean full-suite run. The gate is load-sensitive and CI does not run it, so a quiet-host run is the only way to close it.
- Update (2026-11-04, plan 025 Task 8): [checkout acceptance record](evidence/025-acceptance.md). Full `timeout 900s bun run check`: 1,063 pass, four skip, zero fail (374.76 s of tests); the pre-run load observation was 2.20, so this is not the required below-2 proof. The owner explicitly answered “Leave the quiet-host requirement open”; this entry and Task 8 remain open. The alternating median-of-20 comparison of all five proof widgets through the installed 0.2.2 archive and checkout `dist/pack` passes: 44.4011 → 37.1157 ms, ratio 0.8359 (paired median 0.8218), identical compiled code and hashes, load 4.62 before/after. Regenerate with `timeout 120s bun --conditions liveframe:source plans/evidence/025-pack-comparison.ts <installed-0.2.2-package-directory>`. First full benchmark attempt at load 2.89 → 3.15 fails `core-queue.full` (1.887 µs/node >1.5); the now-effective `compileValidator` gate passes (0.1827 ms ≤0.25). The acceptance record carries the subsequent paired remeasurements and distinguishes reported ratios from passing absolute gates. A quiet-host full check and full benchmark, plus idle-host confirmation of the pack comparison, remain required before closing this entry.

- Release disposition (2026-11-04, plan 025 Task 10): after reviewing the missing below-2-load proof, absolute benchmark failures and cumulative 1.064/1.096 validator/render ratios, the owner answered “Go: release with quiet-host proof open”. [Approved exception](../decision-logs/2026-11-04-2116-release-0-2-3-with-quiet-host-proof-open.md). Task 8 and this backlog entry remain open; final publication does not prove or relax any outstanding budget.

- Update (2026-11-05, plan 026 Task 10): the required single sequential whole-plan benchmark attempt at load 4.02 / 4.39 / 4.91 failed core-queue.full at 1.509 µs/node against 1.5; the chained render/CSS/streaming stages were not reached. No retry or threshold change. [Impact review](evidence/026-impact-analysis.md) records all measurements and the Task 9 isolated reference variance (up to 1.085 interpreted / 1.037 props), distinguished from passing relative whole-tree/patch/diff/compilation/install gates. Retain this existing follow-up into plan 032 Task 3 under the approved scope; no quiet-host or cumulative absolute pass is claimed.

- Update (2026-11-07, plan 027 Task 8): [impact review](evidence/027-impact-analysis.md). One `bun run bench` at load 3.2 failed `core-queue.full` at 1.508 µs/node and stopped before the other stages. Six alternating runs against the plan 026 end commit fail the same gate at both (baseline best 1.523, HEAD best 1.510), so plan 027 adds no measurable cost. Render, CSS and streaming pass when run alone; extension projection time passes its +20% gate (15.3–20.1%). The host load never went below 2.5 (unrelated VMs), so the quiet-host requirement stays open. The validator bench now reports a median of five batches (measurement only; no limit changed). Retained into plan 032 Task 3.

- Update (2026-11-08, plan 029 Task 8): [impact review](evidence/029-impact-analysis.md) F3. Stage-by-stage `bun run bench` and a 9-run paired render A/B against `6041e0b` ran at load 14–19 and then 40–70 from unrelated work; absolute gates read 1.6–2× for unchanged code and paired ratios scattered 0.89–1.20, so nothing was proved. Plan 032 Task 3 should also settle, paired against `v0.2.3` and `6041e0b`: the validator with 50 distinct `when` (gate 1.75 µs/node, measured 1.47–1.57 in Task 3), the live-filter keystroke (4 ms budget, 1.6 ms measured), the `actions` input check on the agent-home render (1% budget, never stated), and the production selection bench's 4–8% against 0.2.3 with focus continuity off on both sides.

- Update (2026-11-08, plan 030 Task 11): `bun run bench` at load 12 stops at the validator stage (`core-queue.*` at 1.6–2.4 µs/node, `bindings: 50 when` 2.07 against 1.75), and because the stages are chained with `&&`, `host.bench.ts` and `pack-libraries.bench.ts` never run under it. Run them directly for now; plan 032 Task 3 should run every stage independently (a `bun run bench --all` or `;` chaining that reports each exit code) on the quiet host, and add this plan's figures: pipeline overhead (budget 0.2 ms beyond `loadPlacement`), `handleIntent` against an equal `renderPlacement`, `dependents` over 1,000 placements, `checkPackages` per package, and a dependent with warm libraries against the bundled equivalent. Direct runs on a busy host: pack with libraries 22 ms against 50 ms bundled, render 0.336 ms against 0.371 ms. [Impact review](evidence/030-impact-analysis.md) F10.

- Update (2026-11-09, plan 031 Task 8): `bun run bench` again stopped at its first stage (validator `core-queue.*` and `compileValidator` reuse gates, load 12) and never reached the host, pack-libraries or runner stages. `bench/runner.bench.ts` run directly at load 14 passed every budget (median ms: `none` agent-home 85.9 of 110 and smallest 39.6 of 60; `package` 57.2 of 60 and 5.3 of 8; child cold start 19.0 of 60; hold, kill, recover and next render 246 of 300). The budgets pass with little margin under load, so they are not called quiet-host figures.

- Update (2026-11-09, plan 032 Task 3): closed on partial proof by [owner decision](../decision-logs/2026-11-09-2106-close-plan-032-task-3-on-partial-quiet-host-proof.md); **this entry stays open**. `scripts/bench-quiet.ts` now runs every stage independently and records whole-host CPU (quiet = below 10%, benchmark included). No run was clean; the best attempt ([record](evidence/032-bench-attempt-best.md)) had `validator` and `streaming` quiet and passing and the other seven stages not quiet. The plan 030 `pack-libraries` 5% gate failed on a quiet host, was reworked (seven processes, A-B-B-A blocks, median ratio) and the cause fixed in `src/preview/in-process.ts` (`collectLibraries` ran twice per render): 30 of 30 runs pass, ratio 0.994–1.048. Still unconfirmed on a quiet host: `templateRunner` within 5% of `renderTemplate` (5.44% once at 14% host CPU) and every stage other than validator and streaming. The streaming bench also rewrites `plans/evidence/019-streaming-bench.md` on every run; restore it after a bench.

- Update (2026-11-21, plan 040 Task 5): [best attempt](evidence/040-bench-attempt-best.md). Two attempts timed out waiting for quiet. The third ran all 15 stages, with peak whole-host CPU of 53.6%. Every stage exceeded the 10% limit in its average or a periodic sample. The proof remains open for the plan 040 Task 8 readiness review.

- Update (2026-11-30, plan 046 Task 10): [impact analysis](evidence/046-impact-analysis.md) F9. At load 8 to 9, three budgets this plan does not own missed on its base (`2c67f25`) and on its head alike: the validator's `bindings: 50 when` (2.06 against 1.75 µs/node on the head), the `stream-elements` expressions row (1.41 times on the head and 1.35 on the base, against 1.3) and the production focus-continuity row (0.7 against 0.5 ms). The quiet-host run should also take, paired against `2c67f25`: the `bench/validator.bench.ts` A/B that plan 046 Task 2 left inconclusive (the walk writes the record) and Task 3 asked for (the `skip` check in `enterNode`), and the take-per-push margin of `bench/stream-elements.bench.ts` (2.77 times against 3, the plan's Further Action).
- Update (2026-11-22, plan 040 Tasks 8–9): the [rerun](evidence/040-bench-task-8-rerun.md) completed all 15 stages with exit 0 per stage, but peaked at 29.3% CPU. The owner [deferred the proof](../decision-logs/2026-11-22-0347-go-on-0-4-0.md). Run the whole suite below 10% whole-host CPU and regenerate the ledger to resolve its 28 pending rows. [Impact analysis F4](evidence/040-impact-analysis.md#findings-and-dispositions).
- Update (2026-11-23, plan 041 Task 12): at load 8–15, the 0.4.0 source (`547a649`) and plan 041 failed the same wall-clock gates: template `agent-home` ≤ 3 µs/node (3.251 → 3.526), validator ≤ 1.5 µs/node, bindings ≤ 1.75 µs/node and QuickJS none `agent-home` ≤ 110 ms (124.3 → 125.8 ms). The reused-catalog hit read 0.2335 → 0.2581 ms; see the separate cache-hit entry. The quiet-host run should also take the template and runner stages and record them against the [plan 041 table](evidence/041-impact-analysis.md#benches-before-and-after).
- Update (2026-11-24, plan 042 Task 7): [loaded-host record](evidence/042-bench-attempt-loaded.md). Two default attempts timed out waiting for quiet (28.3% and 25.9%), and the owner stopped the third: "You will not get a quiet host". The suite then ran on the loaded host (`--max-cpu 100`, 34–99% CPU, load 15–33). All 16 stages ran, 11 exited 0 and 5 exited 1. The new gates held: LF-18's hostile worst render was 5.192 ms of 50, and LF-34's 64 pairs all hit. The failures were the known absolute wall-clock gates (validator, render, css starter switch, QuickJS 374.7 ms of 110). Two ratio gates (composed-6-layers, pack-libraries) failed, then passed on a single rerun. The owner [closed Task 7 on this partial evidence](../decision-logs/2026-11-24-0103-close-plan-042-task-7-on-partial-benchmark-evidence.md). **This entry stays open**, and LF-41 in plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md) decides the rule.

- Update (2026-11-29, plan 045 Task 11): at load 13–16 the small-fixture skipped `renderPlacement` row (`skippedMs`, no budget) read 0.186–0.190 ms before plan 045 and 0.246–0.275 ms after, in two samples each, likely the concurrent reads of Task 6; the 0.2 ms pipeline gate held (0.130 → 0.131 ms in the second sample). Compare it on the quiet host, paired with `bench/ab.ts` ([impact analysis](evidence/045-impact-analysis.md) F9).
- Update (2026-12-01, plan 047 Task 9): [impact analysis](evidence/047-impact-analysis.md) F13. Plan 047's Tasks 2–8 each deferred a validator A/B to Task 9; Task 9 ran `bun bench/ab.ts 09cd978 bench/validator.bench.ts` on a loaded host (see the record), so it does not settle the 2% budget for documents that use none of plan 047's additions. The quiet-host run should also take, paired against `09cd978`: `bench/validator.bench.ts` (with its new `parents` row) and `bench/selection.bench.ts` (with its new `localToggle.256.medianMs` row). Plan 049 Task 10 names them.
- Update (2026-12-03, plan 048 Task 13): [impact analysis](evidence/048-impact-analysis.md) F8. Tasks 2–4 and 9 deferred a quiet-host run of `bench/validator.bench.ts` and `bench/css.bench.ts` to Task 13, which ran three interleaved before/after rounds of the validator, CSS, motion and DOM benches against `f8226cc` at load 7–19. The validator's absolute `agent-home` (1.650 → 1.803 µs/node median) and `bindings: 50 when` gates missed on base and head alike, and `compileValidator`'s reused-catalog row missed its 0.25 ms median in two head runs and one base run. The CSS bench's `browserSwitch.*` maxima rose in two of three head runs, and `starter` read 24.2 ms (density 17.4 ms) against 16.67 ms once at load 15. The quietest head run matched the base (agent-home 6.7 ms, starter 7.1 ms), and `bun run check`'s switch test read 6.5 ms (density 5.0 ms). Plan 049 Task 10 records these rows (its handoff list names them).
- Update (2026-12-07, plan 050 Task 10): [impact analysis](evidence/050-impact-analysis.md) F9. Plan 050's rows ran at load 7 to 46, so none of its `wall` or `ratio` budgets was proved quietly, and four were left to be set from a qualifying run: `bench/render.bench.ts`'s 3 µs/node rows and `bench/scale.bench.ts`'s cap `render()` budget (32 ms; 19.72 ms CPU after Task 9a), `bench/runner-kit.bench.ts`'s 10 ms and 25 ms, and `quickjs_throughput_scales_with_concurrency`. [Plan 056](056-Phase-7-Part-AQ-Release-0-5-0.md) Task 6 is amended to record each figure for the owner.
- Update (2026-12-08, plan 051 Task 9): [impact analysis](evidence/051-impact-analysis.md) F5. `bench/resource-scroll.bench.ts` gates checking a 200 × 8 page at 0.5 ms CPU and records scroll latency (from a scroll to the frame that draws the page read). Both were measured only at load 18 to 32: the gate passed at 0.22 to 0.30 ms, and latency was a median of about 140 ms, mostly React Aria redrawing about 60 rows. Plan 056 Task 6's quiet run records the latency; state it from that run, not from these.
- Update (2026-12-10, plan 052 Task 10): [impact analysis](evidence/052-impact-analysis.md) F7. Host load remained 11–54 across all Plan 052 runs, so the 2% A/B non-regression gates (`bench/validator.bench.ts`, `bench/selection.bench.ts`, `bench/render.bench.ts`) and Chromium production shadow-mode ratio budgets (`bench/dom.bench.ts`, mount ≤ 1.10× and update ≤ 1.05×; observed ×1.03 / ×0.95 at load 14 and ×1.13 / ×1.03 dev at load 35) remain inconclusive. `checkOffered` drop cost passed (`0.84×`–`1.29×` vs `≤ 2×`), and all CPU/count gates passed. Plan 056 Task 6's quiet run settles the remaining wall/ratio budgets.
- Update (2026-12-21, plan 056 Task 6): **clean pass on the release.** [Record](evidence/056-bench.md) from `.github/workflows/bench.yml` run 50848448509 on `55feff5` (`base=v0.4.1`), AMD EPYC 9V45 (4 logical CPUs): all 30 stages passed on a qualifying run, with other processes at most 0.53 cores in any stage. The carried figures are: `bench/render.bench.ts` 1.892 µs/node on agent-home and 1.791–1.966 on the core-queue rows against 3; `scale` cap `render()` 14.457 ms against 32 and `validateTree` 6.106 ms against 15; `runner-kit` warm 1.873 ms and first 4.641 ms against 10 and 25, bundle ratio 0.969 against 1.10; `quickjs_throughput_scales_with_concurrency` not gated on 4 CPUs (reported); `patched.accept4900` 0.1287 ms against 0.75 and `applyPatch.ops200rows5000` 0.4144 ms against 2; resource-scroll latency median 64.3 ms; `scale.viewers.sharedPerViewerCpuMs` 1.757 ms against 9; the surface-core and surface-cost budgets passed; focus 0.3 ms at 5,000 host elements; keyframe 1.1 ms. No budget was tightened. The A/B dispatch (run 50852073588; [raw output](evidence/056-bench-ab-v0-4-1.md)) is evidence, not the gate ([decision 2026-12-04 03:00](../decision-logs/2026-12-04-0300-judge-wall-and-ratio-budgets-against-the-last-release.md)): `selection` shows no 2% regression; `render` CPU rows against `v0.4.1` read 1.14–1.43× (cumulative 0.5.0 `render()` sealing and node context), a finding for plan 056 Task 10's readiness review; `validator` and `dom` cannot run the 0.5.0 bench files on the base.

## Name the realm mismatch in a compiled validator's `validateTree`

- Status: closed in the checkout 2026-11-05 by plan 026 Task 5: consistent invalid-document realm diagnostics across public document validators, with the VM entry-point matrix and migration. Recorded by [Task 10's impact review](evidence/026-impact-analysis.md). Not yet published as 0.3.0.

- Section: Validation (spec §10)
- Priority: P4
- Source: plans/requests/clay-0.2.1-requests.md CL-17 (Clay's 0.2.1 release review, 2026-11-01), plans/022-Phase-7-Part-I-Release-0-2-2-Performance-And-Accessibility.md Task 18 (F5)
- What: with `validator.bundle.js` in a `vm` context and a tree parsed in the outer realm, `validateTreePatch` and `renderModule` reject with the realm message ("Expected a JSON value created in this realm; … parse it inside the sandbox"), but a compiled validator's `validateTree` rejects with `invalid-prop` at `""` and "Expected a plain JSON object" (`src/validate/tree.ts:196`), while `validateCatalog`, `validateManifest` and `compileValidator` accept foreign objects. Pick one rule for every entry point that takes a document (reject everywhere with the realm message, or document which entry points accept them and why accessors are not a risk there), make `validateTree` name the realm, and add a `vm` test that passes an outer-realm document to each public validator in `validator.bundle.js`. Keep `kind` and `pointer` unchanged unless the rule requires otherwise; a rule that rejects a document 0.2.2 accepts is a 0.3.0 change.
- Why: the three behaviours contradict `docs/adopters-0.2.md` (CL-12 row), which says foreign-realm objects are rejected, never accepted by shape. Clay creates every input inside its isolate, so nothing is blocked; it is a consistency and diagnosability fix.

## Show request-time orchestration in the demo host

- Section: Reference host (spec §13)
- Priority: P4
- Source: plans/liveframe-evaluation.md ("Host Integration Chasm"), decision-logs/2026-11-01-1747-release-0-2-2-scope-and-api-stability.md (a stateful `/host` controller rejected), plans/022-Phase-7-Part-I-Release-0-2-2-Performance-And-Accessibility.md Task 18 (F6)
- What: `examples/demo-host/server.ts` renders with `data: {}`, its capabilities and widgets declare no `sources`, and it calls neither `bindSources` nor `renderKey` nor `diffTrees`. It does keep a served-tree map for `checkOffered` and one compiled validator per package hash. Add one source-reading widget so the demo shows: `bindSources`, the host's own resolver running as the viewer, `renderKey` skipping an unchanged re-run, and `diffTrees` with a whole-tree fallback on `stale-patch`, with `demo:test` covering each. Leave concurrent-read de-duplication and true isolation as documented host responsibilities (a library controller was rejected).
- Why: hosts copy the demo, and 0.2.2 added the helpers that remove the hand-rolled parts, so the demo is where an outsider sees them used together. Docs already show each helper alone (`docs/packages.md`).
- Done (2026-11-08, plan 030 Task 5): `examples/demo-host/server.ts` now uses `renderPlacement`, `handleIntent` and `dependents` from `/host` and keeps only its transport, resolver, dispatcher and authoriser. `tests/orchestration.test.ts` covers skipped re-runs (`render-skipped`), patches with the whole-tree fallback for a stale base, a claim's pending and result frames, coordinated placements and the local filter. Concurrent-read de-duplication and isolation stay documented host responsibilities.

## Read draft directories through an open handle

- Status: closed in the checkout 2026-11-23 by plan 041 Task 10: each file is opened with `O_NOFOLLOW`, its handle's device and inode must match the contained path, a second link is refused, and the bytes come from the handle. Not yet published as 0.4.1.

- Section: Phase 8 follow-up (spec §13, `liveframe mcp`)
- Priority: P4
- Source: plans/023-Phase-7-Part-J-Release-0-2-3-Security-And-Defects.md Task 6 (R8, the review of `main` at `9894b1d`)
- What: `readDraftDirectory` (`src/cli/draft-dir.ts`) resolves a path with `realpath`, checks containment, then opens it by path, so a third party who can write under `draftRoot` can swap a symlink in that window. Open each file first, `fstat` the handle, and compare its `dev`/`ino` with those of the contained path (`lstat` of the realpath) before reading from the handle. Do not look for the handle's path: Bun has no portable fd-to-path call (`/proc/self/fd` is Linux-only, `F_GETPATH` macOS-only). Keep every error `kind` and `pointer`, and add a test that swaps a symlink between the check and the read.
- Why: 0.2.3 documents the trust model instead (`draftRoot` is writable only by the agent and the host, `docs/mcp.md`), which is enough while the root is host-controlled. Hosts that share the directory with other writers need the handle-based read.

## Let `createPreview()` and `createAuthoring()` take validation limits

- Status: closed in the checkout 2026-11-05 by plan 026 Task 6: owned RenderLimits snapshots reach runner calls, host validation, outcome expansion and MCP; malformed limits fail at /limits. Recorded by [Task 10's impact review](evidence/026-impact-analysis.md). Not yet published as 0.3.0.

- Section: Preview and authoring (spec §7.5, §12)
- Priority: P4
- Source: plans/023-Phase-7-Part-J-Release-0-2-3-Security-And-Defects.md Task 2 (R1) and Task 10 (F5)
- What: since 0.2.3 both functions validate every tree a custom `Runner` returns on the host, but they take no `limits` option and pass none to the runner, so the default limits apply (5,000 nodes, depth 64, 1 MiB). A host that raises the limits for its own runner cannot make the session accept the larger tree. Add an optional `limits` to `createPreview`/`createAuthoring` options, forwarded to both the runner and the host validation, with a test that a tree over the default but within the raised limit passes. This adds a declaration, so it is a 0.3.0 change with a `docs/compatibility.md` entry.
- Why: Task 2 closed the unvalidated-tree gap without a new declaration (the 0.2.3 register is empty). The option is the only way to configure that validation.

## Cut the validity cost inside `walkJson`

- Section: Validation (spec §10)
- Priority: P4
- Source: plans/024-Phase-7-Part-K-Release-0-2-3-Performance.md Task 4 (R14), plans/evidence/024-validator-walk.md
- What: the single-traversal tree walk measured no gain, but its count-only floor shows `walkJson`'s validity machinery (the cycle `Set`, `path.push`/`pop`, shared-context field writes) costs 8–17% of the whole-tree walk on `agent-home`. Candidate: build the error path while unwinding from a failure instead of pushing it on the way down. `render()`'s builder shares `walkJson`, so measure both users.
- Why: it is the one part of R14's cost that a change could reach with identical errors and no new coupling between the checks and the byte count. It is only worth doing if the whole-tree figure becomes a target again.

## Reach 2× on the pure-JS SHA-256 only if hashing shows up in a profile

- Status: closed 2026-11-16 by plan 034 Task 4: `digest()` (`src/pack/hash.ts`) now streams canonical JSON UTF-8 bytes directly into the SHA-256 block buffer (`buf` + `compress`) in a single pass, shared by `renderKey` and `packageHash`, without building the canonical string and its `utf8()` copy first. Across 9 interleaved runs (`bun bench/ab.ts HEAD bench/hash.bench.ts --runs 9`), `packageHash` on the 199 KiB `agent-home` code package drops from 5.505 ms to 2.369 ms CPU (paired ratio 0.373 = 2.68× speedup; 2.56× in-process paired speedup vs 2-pass) and `renderKey` over the 109 KiB (1,000-row) input drops from 3.435 ms to 1.121 ms CPU (paired ratio 0.318 = 3.14× speedup; 2.61× in-process paired speedup vs 2-pass; wall time 2.990 ms → 0.997 ms, ratio 0.351 = 2.85×). Both ≥ 2× gates and CPU budgets are enforced in `bench/hash.bench.ts`.
- Section: Packages (spec §7.3), re-run cache (spec §8)
- Priority: P4
- Source: plans/024-Phase-7-Part-K-Release-0-2-3-Performance.md Task 5 (R15), plans/evidence/024-sha256.md
- What: Task 5 made `sha256` about 1.3–1.5× faster than 0.2.2 (A/B 0.654 and 0.825 at load 25–39), not the planned 2×. A fully unrolled 64-round form measured about 1.7× against 0.2.2 on JavaScriptCore and was not kept, because it needs a generated 64-round body for a gain still under the target. Before trying again, measure on an idle host and on V8 (the browser `/pack` path), where the ratios may differ. The verified-package cache for `loadPlacement` (plan 025 Task 7, 0.3.0) removes the hottest repeated caller, so do this only if a profile still shows hashing after that.
- Why: `packageHash` runs on every `pack()`, `verifyPackage()` and `loadPlacement()`, but its 0.70–0.77 ratio after Task 5 may already be enough. Spend the code only on a measured need.

## Derive format checkers and published JSON Schemas from one source

- Status: closed 2026-11-05 by plan 026 Task 9. One internal transport definition compiles structural checks and emits each published schema; install relationships remain named code. Public declarations, schema bytes and corpus documents are unchanged by this task. See [the implementation and measurement record](evidence/026-format-sources.md).

- Section: Validation and formats
- Priority: P3
- Source: plans/025-Phase-7-Part-L-Release-0-2-3-Simplification-And-Release.md, Task 6 (R24)
- What: evaluate a single source for structural format checkers and JSON Schemas as a 0.3.0 candidate. Preserve the distinction between transport structure and install-time relationships.
- Why: the differential test detects drift, but hand-maintained checker/schema pairs can still diverge. Generating schemas may change published bytes, so this is outside the patch-safe 0.2.3 task; compare generated bytes and checker outcomes before proposing a migration.

## Freeze packages and preserve caller ownership of render inputs in 0.3.0

- Status: closed in the checkout 2026-11-05 by plan 026 Task 3: owned deeply frozen packages and widget input copies; caller inputs remain writable. Migration and integrity/ownership regressions are included. Recorded by [Task 10's impact review](evidence/026-impact-analysis.md). Not yet published as 0.3.0.

- Section: Packages and SDK input ownership
- Priority: P3
- Source: plans/025-Phase-7-Part-L-Release-0-2-3-Simplification-And-Release.md Task 7 (R4, R5); approved 0.2.3 scope decision
- What: make `pack()` and `verifyPackage()` return frozen packages, including nested manifest/scenario data, and stop `render()` freezing caller inputs in place while preserving immutable widget inputs. Design ownership and caching together; prove package mutation cannot bypass verification and rendering does not freeze host objects. Migration: `docs/compatibility.md` § Deferred to 0.3.0.
- Why: freezing changes observable ownership and may make existing writes throw. 0.2.3 only invalidates runner hash verification on top-level field replacement; nested mutations remain a documented limitation.

## Reject fractions on dimension props in 0.3.0

- Status: closed in the checkout 2026-11-05 by plan 026 Task 4: all six dimension props reject fractions across runtime, generation, projection and tree schema; grid tracks remain valid. Registered corpus case and migration included. Recorded by [Task 10's impact review](evidence/026-impact-analysis.md). Not yet published as 0.3.0.

- Section: Styling (spec §6.3)
- Priority: P3
- Source: plans/025-Phase-7-Part-L-Release-0-2-3-Simplification-And-Release.md Task 7 (R9); plan 023 Task 7
- What: reject `fr` on `width`, `height`, `minWidth`, `maxWidth`, `minHeight` and `maxHeight` with `invalid-prop`, updating validators, generation, schemas and ports together. Keep grid `columns`/`rows` fractions. Migration: `docs/compatibility.md` § Deferred to 0.3.0; use flex `grow`/`basis` or parent grid tracks instead.
- Why: dimension fractions currently project to CSS browsers ignore. 0.2.3 deprecates them without changing accepted documents or CSS bytes; rejection needs the minor release.

## Add an opt-in verified-package cache to loadPlacement in 0.3.0

- Status: closed in the checkout 2026-11-05 by plan 026 Task 7: host-owned bounded verifiedPackages cache, fresh stored-content hashing and installation-aware keys; placement, params and state still checked on every load. Recorded by [Task 10's impact review](evidence/026-impact-analysis.md). Not yet published as 0.3.0.

- Section: Stores and package verification (spec §7.4)
- Priority: P3
- Source: plans/025-Phase-7-Part-L-Release-0-2-3-Simplification-And-Release.md Task 7 (R15); plan 024 Task 5
- What: design a host-owned option to reuse verification of unchanged package content under the same installation documents. Set bounds, ownership and invalidation rules before implementing; never trust `(id, version)` alone. Keep per-load record, params and state checks and the default verification path. Prove changed content, hash mismatches, corrupt records and changed installation inputs cannot hit a stale entry. Migration: `docs/compatibility.md` § Deferred to 0.3.0; the illustrated option spelling is not finalized.
- Why: faster hashing still repeats work for placements sharing a package. An option changes declarations and cannot ship under the empty 0.2.3 register.

## Revisit validateJson prototype allocation only after a measured gain

- Section: Validation (R16 item 1)
- Priority: P4
- Source: plans/025-Phase-7-Part-L-Release-0-2-3-Simplification-And-Release.md Task 7; plans/evidence/024-hot-spots.md
- What: no change in 0.2.3. Replacing the prototype array check with two comparisons measured new/old 0.971 and 0.992, below the 10% gain gate. Retry only if allocation appears in a new profile and a paired benchmark clears the gate with identical errors.
- Why: stack, ancestor-set and pointer work dominate; the shorter comparison does not justify a performance claim.

## Retain the existing full-error-sink exit in array validation

- Section: Validation (R16 item 3)
- Priority: P4
- Source: plans/025-Phase-7-Part-L-Release-0-2-3-Simplification-And-Release.md Task 7; plans/evidence/024-hot-spots.md
- Status: closed, no change needed — `compileSchema` already stops array checks when invalid and the error sink is full.
- What: preserve that exit and bounded-error behavior in future validator changes.
- Why: the reviewed optimization already exists; there is no missing implementation to carry forward.

## Keep the render event-name regex unless profiling justifies replacement

- Section: SDK rendering (R16 item 4)
- Priority: P4
- Source: plans/025-Phase-7-Part-L-Release-0-2-3-Simplification-And-Release.md Task 7; plans/evidence/024-hot-spots.md
- What: no change in 0.2.3. A character-code replacement for `/^on[A-Z]/` measured new/old 0.96–1.09, within noise. Revisit only with a profile and a repeatable gain of at least 10%, preserving event classification and errors.
- Why: the anchored regex is already efficient and runs only on props not declared as events.

## Retain the runner-kit identity cache unless its removal becomes cheaper

- Section: Runner validation caches (R25)
- Priority: P4
- Source: plans/025-Phase-7-Part-L-Release-0-2-3-Simplification-And-Release.md Task 7; plans/evidence/024-hot-spots.md
- What: measured, no change in 0.2.3. Removing the identity layer cost 1.25–1.33× in lookup plus validation, outside the 5% regression limit. Revisit only if content lookup and manifest compilation costs change enough to pass the same paired gate.
- Why: the two caches serve different costs; deleting the identity layer currently adds repeated content checks and compilation.

## Decide the validator gate's headroom and run bench stages independently

- Section: Release automation (spec §13)
- Priority: P3
- Source: plans/027-Phase-7-Part-N-Release-0-3-0-Formats-References-Extensions-Axes-And-Urls.md
- What: `core-queue.full` measures 1.47–1.62 µs/node against its 1.5 limit at both the plan 026 baseline and plan 027 HEAD, so the gate flips on noise even at load 3. Either find about 5% in the hot path or move the limit, as an owner decision. Make the `bench` script run its four stages independently, so one failing gate does not hide the render, CSS and streaming results (`package.json:150`).
- Why: `bun run bench` cannot currently give a whole-suite pass or fail, and the quiet-host entry above depends on it.
- Plan 028 evidence: the same gate (`core-queue.full`, 1.51–1.72 µs/node) fails at the commit before plan 028 (`eedf1c1`) and at HEAD at load 6–13, and `bench/ab.ts eedf1c1 bench/render.bench.ts --runs 9` at load 13 gives render ratios 1.03–1.11 against 1.01–1.08 for the unchanged `validateTree` in the same runs, so about 0–4% of the render rise is unresolved. A quiet-host paired run (plan 032 Task 3) settles it.
- Status (2026-12-03, plan 049 Task 2): the second half is done. `bun run bench` is now `bun scripts/bench.ts`, which runs every stage in its own process, prints each exit code and exits 1 if any stage failed. `scripts/bench-quiet.ts` reads the same stage list. The first half, the headroom of the 1.5 µs/node gate, is still the owner's. Under the two-class rule it is a `wall` budget, judged only in plan 049 Task 10's recorded run.
- Status (2026-12-21, plan 056 Task 6): the hosted record ([record](evidence/056-bench.md)) reads `core-queue.full` 0.923 µs/node and `agent-home` 0.873 against 1.5, so the flip on noise did not recur. The gate's headroom is still the owner's to decide; no limit moved.

## Document nested `url` props in generated types

- Section: Agent authoring (spec §13)
- Priority: P4
- Source: plans/027-Phase-7-Part-N-Release-0-3-0-Formats-References-Extensions-Axes-And-Urls.md Task 7
- What: `liveframe gen` writes a doc comment for a top-level `url` prop only; a `url` rule inside an object or array prop is documented by the schema alone.
- Why: an agent reads the generated comment, not the schema.

## Draw `$ref` and fragment documents progressively in `streamElements`

- Section: SDK rendering (spec §7.2)
- Priority: P3
- Status: closed 2026-12-14 by [plan 054](054-Phase-7-Part-AO-Template-Language-Data-Bound-Surfaces-And-Stream-Repair.md) Task 9. A referencing node draws once every node it names is drawn, holding its later siblings so each patch stays an append; a fragment under an element draws its children as each closes; a late member is reported once as `lateMember`. Bracket matching was done too (the owner chose it with the measured ratio at 2.51–2.77×, HEAD 2.53–2.74×, load 20–30): an element object without `children` is matched and parsed natively. With one take it reads 1.68–1.72× `JSON.parse` + `renderElements` against 1.83–1.96× without it and 1.81× at HEAD (CPU time, interleaved); with a take per push the ratio stays 2.4–2.7×, because building a tree per push dominates there, not reading. The 2× the item estimated would need cheaper takes.
- Source: plans/028-Phase-7-Part-O-Release-0-3-0-Template-Widgets-And-Streaming.md Task 7
- What: `streamElements` holds back a node that holds an unresolved `$ref` (and any shell around it) and a fragment until the text ends, and a member after `children` stops progressive drawing. Resolve references and draw fragments as they close. Separately, find element objects by bracket matching too (the reader needs only the members before `children`), which would take the 2.4–2.9× margin against the 3× gate (`bench/stream-elements.bench.ts`) to about 2×.
- Why: an agent that writes a reference-heavy or fragment-heavy document sees nothing until the end, and the bench margin is thin.

## Make the template structured-output schema usable in strict modes

- Section: Agent authoring (spec §13)
- Priority: P2
- Status: closed 2026-12-15 by [plan 055](055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md) Task 7 (`decision-logs/2026-12-14-0908-agent-editing-context-and-live-preview-for-0-5-0.md`, amended 2026-12-15; evidence `plans/evidence/055-strict-schema-run.md`).
- Source: plans/028-Phase-7-Part-O-Release-0-3-0-Template-Widgets-And-Streaming.md Task 6
- Resolution: `generateElementsSchema` and `generateTemplateSchema` (`liveframe gen --strict [--depth <n>]`, `authoring.generatedTypes`, MCP `generated_types`) emit a cross-provider strict structured-output form (flat `nodes` table with `id`/`parent` links, `enum`-constrained kinds/variants/props/styles/events/operators, uniform `{ $op, args }` expressions, closed all-required objects, no recursive `$ref`), verified live on Anthropic Claude Haiku 5.5 (`claude-haiku-5-5`, HTTP 200 and validated on both `proof.ui@1` and `starter.ui@1` for elements and templates) and checked against both Anthropic Claude and OpenAI limits. `normalizeStrictElements` and `normalizeStrictTemplate` in `@arnilo/liveframe/sdk` convert strict outputs back to ordinary form before validation (law 2); `--structured-subset` is unchanged.
- What: `liveframe gen --template-schema --structured-subset` drops constraint keywords but is not accepted by strict structured-output modes (recursive schema, optional fields, `oneOf` unions); Gemini's subset was never checked. Decide whether to emit a depth-limited, all-required form for one provider, with a measured agent success rate, or to keep telling hosts to use the full schema as a non-strict tool schema and rely on install errors.
- Why: an agent constrained by the schema cannot emit a wrong operator; today the install errors are the only guard.

## Stop `bench/streaming.bench.ts` rewriting a tracked evidence file

- Section: Release automation (spec §13)
- Priority: P4
- Source: plans/028-Phase-7-Part-O-Release-0-3-0-Template-Widgets-And-Streaming.md Task 8
- What: every `bun run bench` rewrites `plans/evidence/019-streaming-bench.md` (109 changed lines of timings), so the working tree is dirty after a bench and an unrelated diff can reach a commit. Write to the scratch directory unless a flag asks for the evidence file.
- Why: benches should be safe to run before any commit.

## Add `when` and `bind` to element JSON

- Status: closed 2026-11-19 by plan 039 Task 2: element JSON carries `when`, `bind` and local intents; the caller supplies `local` and `initialLocal` through `ephemeralManifest`, and a document cannot declare them (`decision-logs/2026-11-19-2034-agent-ui-additions-for-0-4-0.md`).
- Section: SDK rendering (spec §7.2)
- Priority: P4
- Source: plans/029-Phase-7-Part-P-Release-0-3-0-Interaction-Outcomes-Local-Bindings-And-Surface-Core.md Task 3 finding 4, plans/evidence/029-impact-analysis.md F5
- What: `renderElements` and `streamElements` element JSON accepts no `when`/`bind` (an ephemeral manifest declares no `local`, so it could only gate on `self`). Decide whether element JSON may reference a `local` schema supplied alongside it, or whether live filters stay TSX and template only.
- Why: an agent writing element JSON cannot ask for a live filter.

## Cover the surface core and local bindings in the renderer conformance suites

- Status: closed 2026-11-19 by plan 037 Task 8: `rendererSuite` gains `failed_binding_draws_the_node_fallback`; `rendererBrowserSuite` gains `when_false_node_is_not_drawn`, `set_local_redraws_and_never_reaches_the_host`, `local_writes_apply_with_one_complete_host_intent`, `from_local_intent_arrives_complete` and `focus_mark_moves_focus_once`. A suite for renderers on `/surface` stays with plan 038 Task 6.
- Section: Conformance (spec §13)
- Priority: P3
- Source: plans/029-Phase-7-Part-P-Release-0-3-0-Interaction-Outcomes-Local-Bindings-And-Surface-Core.md Task 7, plans/evidence/029-impact-analysis.md F6
- What: `rendererSuite`/`rendererBrowserSuite` have no case that a renderer hides a `when`-false node, applies `setLocal` without raising an intent, draws the node fallback for a failed binding or reports `binding-failed`. A renderer written on `/surface` has no suite for the adapter duties in spec §11 ("Writing another renderer"). Add cases, and consider a `surfaceCoreSuite` for adopters of another framework.
- Why: nothing but the proof host's own tests would catch an adopter's renderer applying `setLocal` through `onIntent` (law 4) or drawing a hidden node.

## Let a filtered list know it is empty

- Status: closed 2026-11-19 by plan 037 Task 7: tree expressions gain a third read-only root, `shown` (`shown()` in the SDK), the number of a node's `when`-gated siblings that are drawn, not counting siblings that read `shown`. `<Text when={ex.eq(shown(), 0)} text="No matches" />` needs no round trip. Spec §8, §10, §11; `plans/evidence/037-interaction-design.md` §6.
- Section: Interaction (spec §8)
- Priority: P3
- Source: plans/029-Phase-7-Part-P-Release-0-3-0-Interaction-Outcomes-Local-Bindings-And-Surface-Core.md Task 7, plans/evidence/029-impact-analysis.md F7
- What: an expression reads only `local` (scalars) and the node's own props, so a "No matches" row cannot learn that every filtered row is hidden. Choose between a bounded derived value over a node's `when`-visible siblings, an aggregate `local` key written by the core, or documenting the `setState` workaround. Local state stays scalars only unless the decision says otherwise.
- Why: the first thing an adopter builds with a live filter is its empty state, and today it needs a round trip.

## Make a verified-package cache hit cheap

- Status: closed 2026-11-16 by plan 034 Task 2: `verifyStoredPackage` (`src/store/verified.ts`) now keys `verifiedPackages()` by `(id, version)` and the canonical JSON of `catalog` and `capabilities` (memoised once per pair when both installation documents are deeply frozen), confirms hits by deep equality (`sameJson`), and returns the cached frozen object without shape-checking or hashing the stored record (so runners also reuse its hash verification). On the 200 KiB `agent-home` code package (`bench/host.bench.ts`), `loadVerifiedMs` drops from 15.802 ms to 1.285 ms (`memoryStore`, vs 12.148 ms uncached) and 17.525 ms to 0.810 ms (`fileStore`, vs 11.132 ms uncached), `verifyVerifiedMs` drops from 16.431 ms to 0.255 ms, and on the 8 KB template subject `loadMs` drops from 0.786 ms to 0.033 ms. The 2026-11-08 update note on `loadLibraries` and `publish` below remains recorded.
- Section: Storage (spec §7.4)
- Priority: P3
- Source: plans/030-Phase-7-Part-Q-Release-0-3-0-Host-Pipeline-Evolution-And-Dependencies.md Task 2, `bench/host.bench.ts`
- What: `loadPlacement` with a `verifiedPackages` hit still costs about 0.5 ms for a 8 KB template package against the 9 KB demo catalog: `verifyStoredPackage` re-canonicalises the catalog (about 0.21 ms) and the capabilities, and re-hashes the package (about 0.15 ms), on every call. The stored record is untrusted, so the package hash must be rechecked, but the install documents are the host's own and could be keyed once (by identity, if they are frozen).
- Why: it is 75% of a skipped `renderPlacement` and the reason the pipeline budget of 0.2 ms excludes `loadPlacement`. A host rendering many placements per request pays it for each.

- Update (2026-11-08, plan 030 Task 11): `loadLibraries` (`src/store/load.ts`) reads a package's pins one at a time, so a cold load of a dependent with the 32-library maximum is 32 sequential store reads; read each level's pins in parallel (keeping dependencies-first order). And with `publish`, `handleIntent`'s pending frame goes through `renderPlacement`, so it resolves sources and runs the widget once more per action; a host that only wants the status change could ask for a render that reuses the data of the served frame. [Impact review](evidence/030-impact-analysis.md) F11.

## Let authoring, preview and codegen use package libraries

- Section: Agent authoring (spec §7.3)
- Priority: P3
- Source: plans/030-Phase-7-Part-Q-Release-0-3-0-Host-Pipeline-Evolution-And-Dependencies.md Task 11, plans/evidence/030-impact-analysis.md F5
- Status: the session half is delivered. Plan 032 Task 4a (2026-11-09) added the host-supplied `libraries` option to `createPreview()`, `createAuthoring()` and the `liveframe mcp` config, the read-only `list_libraries` tool, and the refusal of an agent-supplied `libraries` argument. What stays open is only `liveframe gen`: it emits no module declaration for a library's `exports`, so the demo still hand-writes `examples/demo-host/widgets/libraries.d.ts`.
- What: `pack()` and `verifyPackage()` take `libraries`, and the authoring session, the MCP tools (`pack_draft`, `render_scenarios`, `capture_preview`) and preview now take them from the host, but `liveframe gen` emits no declaration for a library's `exports`. An agent can pack and preview a widget that imports `liveframe:lib/<id>@<version>`, but nothing types the import (the demo hand-writes `examples/demo-host/widgets/libraries.d.ts`). Have `liveframe gen` emit a module declaration for each library's `exports` from its component types.
- Why: libraries are how widgets share components; without this only a human with the SDK can use them.

## Re-check a dependent's library names at load

- Section: Storage (spec §7.4)
- Priority: P4
- Source: plans/030-Phase-7-Part-Q-Release-0-3-0-Host-Pipeline-Evolution-And-Dependencies.md Task 10 notes, plans/evidence/030-impact-analysis.md F6
- What: `loadPlacement` verifies a dependent without its libraries (pins and header lines) and each library alone, so the names the dependent reads from a pinned library are checked at `pack()`/`verifyPackage(…, { libraries })` and at link time, not at load. A doctored dependent with a recomputed hash that reads a name its library does not export fails as `render-failed` at link time instead of as `unknown-name` at load. Re-running `verifyPackage` with the libraries would give up the verified cache for dependents; a cheaper check would record the used names in the manifest.
- Why: an earlier, typed error; not an escalation, since anyone who can write the store can already store arbitrary code.

## Check a `migrateState` mapping against the state schema at install

- Section: Formats (spec §7.1)
- Priority: P4
- Source: plans/030-Phase-7-Part-Q-Release-0-3-0-Host-Pipeline-Evolution-And-Dependencies.md Task 8 notes, plans/evidence/030-impact-analysis.md F7
- What: `previous` is `dynamic`, so an expression's inferred type is never compared with its state property. A wrong mapping installs and shows as a reset at run time. Infer each expression and check the type against the property's schema where it is not `dynamic`, and report `invalid-prop` at `/migrateState/<key>`.
- Why: a mapping that can never produce a valid value should fail the install, not every user's first load after an upgrade.

## Allow any library version in an import

- Section: Formats (spec §7.3)
- Priority: P4
- Source: plans/030-Phase-7-Part-Q-Release-0-3-0-Host-Pipeline-Evolution-And-Dependencies.md Task 9 notes, plans/evidence/030-impact-analysis.md F8
- What: the manifest allows any non-empty `version`, but a library import's specifier and header line must stay canonical, so a library version outside `[A-Za-z0-9._+-]` cannot be imported (`forbidden-import`). Either restrict `version` for packages that declare `exports`, or percent-encode the version in the specifier.
- Why: a library that packs but can never be imported is a trap; wait for an adopter to hit it before choosing.

## Carry the manifest on `Served` or document the lookup

- Section: Host pipeline (spec §7.7)
- Priority: P3
- Closed 2026-11-27 (plan 045 Task 2): `Served.manifest` is the verified package's frozen manifest, shared by reference (`served_manifest_is_the_verified_packages_manifest`). The demo host's `hash → manifest` map is gone.
- Status: scheduled in [plan 045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md) with LF-28.
- Source: plans/030-Phase-7-Part-Q-Release-0-3-0-Host-Pipeline-Evolution-And-Dependencies.md Task 5 notes, plans/evidence/030-impact-analysis.md F9
- What: a browser that compiles its own validator needs the manifest, which `Served` does not carry (only `package: { id, version, hash }`). The demo keeps a `hash → manifest` map filled from `store.getPackage`. Either add an optional `manifest` to `Served` (frozen, shared with the verified package) or document the lookup and the caching rule in `docs/host.md`.
- Why: every host that ships a client validator rewrites the same map.

## Give a missing origin node its own error pointer rule

- Section: Host pipeline (spec §7.7)
- Priority: P3
- Source: plans/030-Phase-7-Part-Q-Release-0-3-0-Host-Pipeline-Evolution-And-Dependencies.md Task 5 notes, plans/evidence/030-impact-analysis.md F9
- What: `checkOffered` reports an unknown origin node as `not-found` at `/origin/nodeId`, the same kind a missing placement or package uses, so a host that maps error kinds to HTTP statuses must also look at the pointer (the demo's `failure()` does: `not-found` outside `/origin` is its own 500). Document the pointer rule in `docs/host.md`, or give the client-fault case its own kind (a breaking change to `ErrorKind`, so decide before the 0.3.0 release or leave it for 0.4).
- Why: a wrong status code turns a stale tab into a server error alert.

## Stop a child the host orphaned while it was in a native call

- Section: Isolated runner (spec §7.5)
- Priority: P3
- Source: plans/031-Phase-7-Part-R-Release-0-3-0-Isolated-Runner-Conformance-And-Starter.md Task 4 and Task 8, plans/evidence/031-impact-analysis.md F1
- What: a child exits when its host disconnects, but a child stuck in one native call cannot run its `disconnect` handler. Measured 2026-11-09: a host killed with `SIGKILL` during such a hold leaves the child at about 102% CPU until it is killed by hand; an idle child exits at once. `docs/security.md` and the README say so. Options: spawn the child under a CPU-time limit where the platform has one (`prlimit`, `ulimit -t`), or a tiny watchdog process that kills the child when the host's pipe closes.
- Why: a crashed host should not leave a core spinning. Neither option is portable, so it needs an owner decision on which platforms to cover.

## Render concurrently in the QuickJS runner

- Section: Isolated runner (spec §7.5)
- Priority: P2
- Status: closed in the checkout 2026-12-06 by [plan 050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) Task 6: `quickjsRunner({ concurrency })` owns that many children, each with its own queue, killed and replaced on its own, and `runnerSuite({ concurrent: true })` fails a runner that serialises. A second render while one is held answers in 53 ms at `concurrency: 2`, against 473 ms at 1. Not yet published as 0.5.0.
- Scheduled in plan 050 Task 6. On 2026-12-05 plan 050 Task 1 confirmed it as `include` for 0.5.0 ([decision](../decision-logs/2026-12-05-1641-release-0-5-0-scope-extension.md)). Baseline: the QuickJS median is 103 ms with `reuse: "none"` and 49 ms with `"package"` ([baseline](evidence/050-baseline.md) row 3).
- Source: plans/031-Phase-7-Part-R-Release-0-3-0-Isolated-Runner-Conformance-And-Starter.md Task 8, plans/evidence/031-impact-analysis.md F2
- What: `quickjsRunner()` owns one child and renders one widget at a time, so a hold stalls every render queued behind it by up to `timeoutMs` + 100 ms plus about 250 ms for the replacement child. Add a `concurrency` option (a small pool of children, each killed and replaced on its own) and have `runnerSuite` hold a render while another is asked for.
- Why: one hostile or slow widget should not delay the rest of a multi-user host. The docs now say to give untrusted authors their own runner.

## Test the starter's peer floors

- Section: Release automation (spec §13)
- Priority: P3
- Source: plans/031-Phase-7-Part-R-Release-0-3-0-Isolated-Runner-Conformance-And-Starter.md Task 8, plans/evidence/031-impact-analysis.md F5
- What: `@arnilo/liveframe-starter` declares peers `react` and `react-dom` `^19.0.0` and `react-aria-components` `^1.22.0`, but `scripts/release/peer-floors.ts` installs floors only for the core's peers and runs the core's suites. Add a floor entry that installs React 19.0.0 and React Aria Components 1.22.0 and runs `packages/starter/src/__tests__/suites.test.ts` and the browser suite (about 100 s per engine).
- Why: a peer range is a claim; the floor run is what makes it one. Raise the starter's floor to what passes if the run fails.
- Update (2026-12-10, plan 052 Task 10): [impact analysis](evidence/052-impact-analysis.md) F8. Plan 052 Task 9 made `@arnilo/liveframe-starter`'s React peers (`react`, `react-dom`, `react-aria-components`, `@internationalized/date`) optional via `peerDependenciesMeta` and added `packages/starter/archive-dom-smoke.ts` to `scripts/release/archive-gate.ts` (verifying a zero-optional-peer install of `@arnilo/liveframe-starter/dom`). When adding the starter floor entry to `scripts/release/peer-floors.ts`, include both the React 19.0.0 + React Aria 1.22.0 floor and a no-React DOM-only check.

## Run the new packages on macOS and Windows

- Section: Release automation (spec §13)
- Priority: P3
- Status: scheduled in [plan 049](049-Phase-7-Part-AJ-Release-0-5-0.md).
- Status (2026-12-03, plan 049 Task 1): [decided](../decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md) that a red macOS or Windows job does not block 0.5.0. The READMEs claim only green platforms, and `CHANGELOG.md` lists each failure as a known limitation.
- Status: closed 2026-12-03 by [plan 049](049-Phase-7-Part-AJ-Release-0-5-0.md) Task 6. The `platforms` job of `.github/workflows/ci.yml` runs the three packages' tests and archive gates on `macos-latest` and `windows-latest`. Both were green in [run 47104284949](https://github.com/ashiqrniloy/liveframe/actions/runs/47104284949), including the runner's isolation cases. The READMEs claim the three platforms, and the timings stay Linux figures. Windows found four defects, all in the repository's scripts and tests, none in a package: URL pathnames used as file paths, GNU tar reading `C:` as a remote host, `\`-separated glob paths, and CRLF checkouts.
- Source: plans/031-Phase-7-Part-R-Release-0-3-0-Isolated-Runner-Conformance-And-Starter.md Tasks 1, 4, 6 and 8, plans/evidence/031-impact-analysis.md F6
- What: the runner (`Bun.spawn` with `process.execPath`, IPC, `SIGKILL`, the wasm path through `import.meta.resolve`) and the starter were run on Linux only, and CI is Linux. Add a macOS and a Windows job that run the two packages' tests and archive gates, then either claim the platforms in the docs or document what fails.
- Why: the READMEs say only Linux has been measured; an adopter on another OS finds out by installing.

## Share the library-graph walk between the core and the QuickJS runner

- Section: Isolated runner (spec §7.3, §7.5)
- Priority: P4
- Source: plans/031-Phase-7-Part-R-Release-0-3-0-Isolated-Runner-Conformance-And-Starter.md Task 4 (deviation 3) and Task 8, plans/evidence/031-impact-analysis.md F7; plans/054-Phase-7-Part-AO-Template-Language-Data-Bound-Surfaces-And-Stream-Repair.md Task 5
- What: `packages/runner-quickjs/src/load.ts` repeats the core's `collectLibraries` walk and its bounds (depth 4, 32 packages, 16 direct) because they are not exported, and no test fails if the core's bounds change. Since plan 054 Task 5 the copy (`collect`, now exported from that file) also runs for template packages that pin template libraries, so a drift would reach templates too (plans/evidence/054-impact-analysis.md F4). Export the walk from `/runner-kit` (an added API) or add a `runnerSuite` case that builds a graph one past each bound and expects `limit-exceeded` from every runner.
- Why: two copies of a security bound drift. The bounds are fixed by the spec, so the risk is low until they change.

## Type-check the getting-started guide and run it in more engines

- Section: Docs (adoption)
- Priority: P4
- Source: plans/031-Phase-7-Part-R-Release-0-3-0-Isolated-Runner-Conformance-And-Starter.md Task 7 and Task 8, plans/evidence/031-impact-analysis.md F10
- What: `scripts/getting-started-test.ts` runs the guide's code and asserts the page in Chromium, but never runs `tsc` on the extracted files (the guide says they type-check with `DOM` in `lib`) and does not use Firefox or WebKit.
- Why: a type error in the guide is the first thing a TypeScript reader hits; running it catches runtime failures only.

## Let the starter's switching case take a second design system without a derived copy

- Section: Conformance (spec §6.5, §13)
- Priority: P4
- Source: plans/031-Phase-7-Part-R-Release-0-3-0-Isolated-Runner-Conformance-And-Starter.md Task 6 and Task 8, plans/evidence/031-impact-analysis.md F11
- What: `switching_keeps_nodes_and_focus_and_rerenders_nothing` needs two design-system identities, and the starter ships one, so its tests derive `starter-round` from it (`packages/starter/src/__tests__/host.ts`). Decide whether `rendererBrowserSuite` should derive the second identity itself (a spec-level change to the suite's inputs) or the starter should ship two.
- Why: the derived copy proves the mechanism but not that a second, hand-written system also switches cleanly.

## Small findings from the 0.3.0 agent acceptance run

- Disposition: backlogged by the operator on 2026-11-09 (plan 032 Task 4); the owner approves or rejects each in plan 032 Task 6's readiness review.
- Section: Phase 7 (0.3.x)
- Priority: P2
- Source: plans/032-Phase-7-Part-S-Release-0-3-0.md Task 4; plans/evidence/032-agent-acceptance.md (F3, F4, F7, F9, F10)
- What:
  - `missing-key` is reported at the parent node and says "Expected siblings with distinct keys" without naming the children or the fix; point at the first unkeyed sibling and say "add a `key`" (F7).
  - The `generated_types` note says to import from `"./ui.gen"` while the docs use `"./ui.gen.ts"` (F9).
  - `docs/demo-agent.md` says to send no intents and never names the demo host's intent route; say that it is `POST /placements/:id/intents` with `{ intent, origin }` (F3).
  - `actions` means the offered actions in a frame and the action statuses in `WidgetProps`; name them apart in the docs (F4).
  - An empty pager `inline` (height 0) adds a stack gap that `layout: true` does not flag (F10).
- Why: a fresh agent met each of these while using only the published docs and tools; none blocked it.


## Library component contracts and node fields on composed components

- Disposition: backlogged by the operator on 2026-11-09 (plan 032 Task 4a); the owner approves or rejects each in plan 032 Task 6's readiness review.
- Section: Phase 7 (0.3.x)
- Priority: P2
- Source: plans/032-Phase-7-Part-S-Release-0-3-0.md Task 4a; plans/evidence/032-agent-acceptance.md (G1, G2, G4)
- What:
  - `list_libraries` shows a library's exports but not the props of each; an agent probed about 25 names to find that `TaskRow` takes `status`, and a missing prop is drawn as "undefined". Decide how a library publishes its component contract (types, a gallery, or prop schemas in the manifest) (G1).
  - `when` and `bind` on a library or composed component are silently dropped; say so in `docs/sdk.md` and consider a diagnostic (G2).
  - A JSON manifest example with `local` and `initialLocal`, and whether `ex.contains` is case sensitive, are not in the docs (G4).
- Why: a fresh agent hit each of these while using only the published docs and the new `list_libraries` tool; none blocked it.

## Pin the demo and guide gates' dependencies

- Section: Release automation (Phase 7)
- Priority: P3
- Source: plans/032-Phase-7-Part-S-Release-0-3-0.md Task 8, plans/evidence/032-impact-analysis.md F3
- What: `scripts/demo-test.ts:44` deletes the demo's lockfile and `:51` runs a plain `bun install`, while `examples/demo-host/package.json` declares React, React Aria Components, the MCP packages and the type packages with `^` ranges; the getting-started guide (`docs/getting-started.md:21`) installs React and React Aria Components the same way. Only `playwright` is pinned, after a floated 1.65.0 failed publish attempt 1 (run 42776596232). Pin every dependency exactly (the smallest fix, since the demo's `@arnilo/liveframe` line is rewritten per run anyway), or commit a lockfile and install with `--frozen-lockfile`, and do the same for the guide's install line.
- Why: a release gate that resolves new versions on every run can fail a publish for a reason unrelated to the tagged code; pinning makes the gate reproducible without changing what it tests.
- Update (2026-11-22, plan 040 Task 9): the stable installed guide and demo passed. Floating resolution remains open at P3. [Impact analysis F5](evidence/040-impact-analysis.md#findings-and-dispositions).

## Investigate the WebKit overlay click timeout in stable CI

- Section: Renderer CI (Phase 7)
- Priority: P3
- Source: [Plan 040 Task 9 finding F6](evidence/040-impact-analysis.md#findings-and-dispositions).
- What: [CI run 44954949057](https://github.com/ashiqrniloy/liveframe/actions/runs/44954949057) on `339f023` timed out at the first click in `overlay_content_receives_pointer_events` (`src/__tests__/react-browser.test.tsx:614–621`). The CI locator found the button and was waiting for visibility, enablement and stability. Two isolated WebKit reruns passed. Reproduce under the full WebKit suite and diagnose the actionability failure. Keep both real pointer-click assertions.
- Why: the failure stopped stable CI before Firefox and the later release gates. The separate protected publish passed its own checks.

## Generate the core 0.3.0 API baseline before 0.3.1

- Status: closed 2026-11-15 (plan 033 Task 1): generated `scripts/release/api/0.3.0.json` from `v0.3.0` (`18f2fe1`) in a detached worktree (`bun install --frozen-lockfile && bun run build`, `bun scripts/release/api-surface.ts`), created `scripts/release/api/register-0.3.1.json` as `[]`, switched `src/__tests__/api-stability.test.ts` to compare against `0.3.0.json` through `register-0.3.1.json` (keeping `register-0.3.0.json` as history), and updated `docs/compatibility.md`.
- Section: Release process (public API)
- Priority: P3
- Source: plans/032-Phase-7-Part-S-Release-0-3-0.md Task 8, plans/evidence/032-impact-analysis.md F4
- What: `docs/compatibility.md:33` promises that 0.3.x patches compare against a baseline generated from the `v0.3.0` tag. `scripts/release/api/` has `0.2.1.json`, `0.2.2.json`, `0.2.3.json`, `register-0.3.0.json` and both companion `0.3.0` baselines, but no core `0.3.0.json`; plan 032 Task 5 created the companions only. Generate the core baseline from `v0.3.0`, switch `api-stability.test.ts` to it with an empty `register-0.3.1.json`, and keep `register-0.3.0.json` as history.
- Why: against `0.2.3` plus the 0.3.0 register, an `added` entry only has to be absent from the baseline and present now, so a later change to a declaration that 0.3.0 added passes unreviewed; a 0.3.0 baseline pins what shipped, as `0.2.3.json` pinned 0.2.3 for this release.

## Do not carry a prior render's `patch`, `reset` or `migrated` on a skipped `renderPlacement`

- Section: Host pipeline (spec §7.7 R6)
- Priority: P2
- Closed 2026-11-27 (plan 045 Task 2): `renderPlacement` resolves `Rendered`; a skipped render is `{ served: previous, skipped: true }` with no `patch`, `reset` or `migrated`, and those fields left `Served` (`skipped_render_carries_no_patch_reset_or_migrated`). [Migration](../docs/migration-0.5.md#a-skipped-render-returns-no-patch).
- Status: scheduled in [plan 045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md).
- Source: plans/033-Phase-7-Part-T-Review-Defects-And-Release-Scope.md Task 3 and Task 10, plans/evidence/033-impact-analysis.md F5
- What: When `renderPlacement` skips a render at step R6, it returns `previous` by identity (`result.value === previous`), so `previous.patch`, `previous.reset` and `previous.migrated` from the render that produced `previous` remain on the returned object. In `0.3.x`, Task 3 documented the `result.value !== previous` check in `docs/host.md` and `docs/spec.md` §7.7 R6 to preserve patch compatibility; in `0.4.0`, consider stripping per-render fields (`patch`, `reset`, `migrated`) or returning a distinct skipped shape so a host that forgets the identity check cannot resend an already-applied patch.
- Why: Relying on reference equality (`result.value !== previous`) to avoid resending `patch` works for hosts that follow `docs/host.md`, but removing the stale `patch` from the skipped return value eliminates the footgun at the value level.

- Status (2026-11-20, plan 040 Task 1): deferred to 0.5.0 by the owner ([decision](../decision-logs/2026-11-20-2319-release-0-4-0-scope.md)); not part of 0.4.0.

## Report a thrown or rejected `onIntent` through `SurfaceEvent`

- Section: Renderer observability (spec §11)
- Priority: P2
- Status: done (2026-11-26, [plan 044](044-Phase-7-Part-AE-Intent-Boundary.md) Task 2): `SurfaceEvent` gains `intent-failed` (`nodeId`, `event`).
- Source: plans/033-Phase-7-Part-T-Review-Defects-And-Release-Scope.md Task 8 and Task 10, plans/evidence/033-impact-analysis.md F6
- What: Both the confirmed and unconfirmed (`emit`) paths in `createSurfaceCore` contain a synchronous throw or async rejection from the host's `onIntent` callback without raising a `SurfaceEvent`, because `SurfaceEvent` only grows in a minor release (`docs/spec.md` §11). In `0.4.0`, consider adding `{ type: "intent-failed"; nodeId: string; event: string }` to `SurfaceEvent` so `onEvent` can observe `onIntent` failures alongside `emit-rejected` and `confirm-dropped`.
- Why: Containing `onIntent` throws prevents a broken host callback from crashing a primitive's event handler, and an observability event lets a host log the failure without carrying values.

- Status (2026-11-20, plan 040 Task 1): deferred to 0.5.0 by the owner ([decision](../decision-logs/2026-11-20-2319-release-0-4-0-scope.md)). It is additive, so it may ship in any later minor.

## Gate the remaining request-time pipeline budgets in `bench/host.bench.ts`

- Section: Host pipeline performance (spec §7.7)
- Priority: P2
- Status: scheduled in [plan 049](049-Phase-7-Part-AJ-Release-0-5-0.md).
- Status (2026-12-03, plan 049 Task 1): these rows are process-CPU medians, so under the [two-class rule](../decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md) they are `cpu` budgets that fail CI on every push (plan 049 Task 3).
- Status (2026-12-03, plan 049 Task 3): closed. `bench/host.bench.ts` gates all 20 rows as `cpu` budgets from one table, checked by `host_bench_gates_every_budgeted_row`. In the first gated run at load average 34.6, `code_render_verified_ms` (25.2 ms against 20), `code_split_runner_ms` (5.95 against 5) and `code_load_verified_ms` (6.57 against 5) missed, at 3–4× their quiet figures. They are reported to the owner, not loosened, and Task 10's recorded run settles them ([run](evidence/049-scale-baseline.md#request-time-pipeline-gates-plan-049-task-3-2026-12-03)).
- Source: plans/034-Phase-7-Part-U-Request-Time-Performance.md Task 1 and Task 7, plans/evidence/034-impact-analysis.md F5
- What: `plans/evidence/034-baseline.md` confirmed 20 CPU budgets across `memoryStore`, `fileStore`, and the 10-row `split` on the `agent-home` code package. `bench/host.bench.ts:561-574` currently enforces `budget()` on 5 rows (`template load`, `homeLoadVerified`, `homeFileLoadVerified`, `homeVerifyVerified`, `homeEquality`), while `renderUncachedMs`, `renderVerifiedMs`, `skippedMs`, `loadUncachedMs`, `renderKeyMs`, `runnerMs`, `validateTreeMs`, `diffTreesMs`, and the read splits are emitted as metrics without `budget()` gates (`renderKey`, `composed-6-layers`, and `quickjsPackage` have their own gates in `hash.bench.ts`, `render.bench.ts`, and `runner.bench.ts`). Add `budget()` gates for the remaining `host.bench.ts` rows alongside the quiet-host benchmark verification so future regressions fail the bench gate.
- Why: All 20 rows pass today; gating them in `bench/host.bench.ts` ensures end-to-end `renderPlacement` regressions are caught automatically when the full benchmark suite runs on a quiet host.

## Review `workerRunner()` default `100 ms` timeout for cold-JIT MCP renders under load

- Section: Authoring MCP server and worker runner (spec §7.5)
- Priority: P4
- Source: plans/034-Phase-7-Part-U-Request-Time-Performance.md Task 7, plans/evidence/034-impact-analysis.md F6
- What: During `bun run check` under heavy host load (~16), three `src/__tests__/cli-mcp.test.ts` tests (`pack_errors_keep_the_previous_package`, `render_scenarios_returns_tree_or_errors`, `render_all_matches_session_check`) failed when `workerRunner()`'s default `timeoutMs: 100` tripped (`limit-exceeded`) on the first `agent-home` render inside a fresh worker (which compiles the validator and JIT-warms the module), while all three passed in `620–730 ms` when run standalone. Evaluate raising the `liveframe mcp` default worker `timeoutMs` or warming/configuring the test fixture config under load.
- Why: Cold-JIT + validator compilation inside a fresh worker can exceed `100 ms` on a contended host even though worker startup is excluded by the `ready` handshake.

## Re-measure the browser renderer's wall times on a quiet host and make the focus gate load-resistant

- Section: Renderer performance (spec §11)
- Priority: P3
- Source: plans/035-Phase-7-Part-V-Browser-Renderer-Cost-And-Resilience.md Task 6, plans/evidence/035-impact-analysis.md F4
- What: Re-run `bun --conditions liveframe:source bench/streaming.bench.ts --production` on a quiet host (load average under 2) and record the `createRoot` / `hydrateRoot` mount wall times after Task 3 and the patched-update rows after Task 4 against `plans/evidence/035-browser-baseline.md`. Make the focus-continuity gate (`diffMs < 0.5` at ≥ 1,000 host elements) hold under load: for example, take the on and off samples interleaved and compare medians of paired differences, or gate the ratio to the 0-element difference instead of an absolute figure.
- Why: Every after-run in plan 035 ran at load 26–47. The render counts are deterministic and gated, but the wall times are not comparable with the baseline. The focus gate passed quietly (`+0.2 ms`) but failed at load ~35 (`+1.3 ms`), so it is not yet a reliable regression signal.
- Status (2026-12-04, plan 049 Task 10): **closed** by the [record](evidence/049-bench.md) on a quiet hosted runner. `streaming`: `createRoot` mount 13.7 ms, `hydrateRoot` 15.3 ms; focus continuity `diffMs` 0.1 ms at 1,000 and 5,000 host elements against `< 0.5`. `streaming-production`: 9.1 ms and 5.3 ms, focus 0.1–0.2 ms. The focus gate is now load-resistant by rule: a `wall` miss is judged against the last release on the same runner (decision 2026-12-04).

- Update (2026-11-21, plan 040 Task 5): The streaming stage in the [best attempt](evidence/040-bench-attempt-best.md) exited 0 with a 13.0% CPU peak. The quiet-host measurement remains open for the plan 040 Task 8 readiness review.
- Update (2026-11-23, plan 041 Task 12, F7): aggregate `bun run check` runs at load ~16 failed browser suites with "Target page, context or browser has been closed" in plan 041 Tasks 1, 10 and 11. They included `conformance-renderer-browser.test.tsx` and nine `proof/tests/renderer-browser.test.tsx` / `host.test.ts` cases. Each file passed when rerun on its own. Make the shared Playwright context survive aggregate load, or run the browser files in a separate stage.

## Expose `prepare` / `commit` on `SurfaceCore` for concurrent adapters other than React

- Section: Surface core and adapters (spec §11)
- Priority: P3
- Source: plans/035-Phase-7-Part-V-Browser-Renderer-Cost-And-Resilience.md Task 4 and Task 6, plans/evidence/035-impact-analysis.md F5
- What: `src/surface/core.ts` now splits `accept` into `prepare` (validate and build, no observable change) and `commit` (install). Only the internal `createStagedCore` exposes them, for `/react`. A concurrent non-React adapter (for example the 0.4.0 DOM adapter on `/surface`, review finding F8) can only call `accept`, which is safe only if every render it starts is committed. Decide whether to make `prepare` / `commit` public on `SurfaceCore`, and if so register it `added` in the 0.4.0 API register and document it in spec §11.
- Why: Without the split, an adapter that can abandon a render may move the core ahead of the screen, which is the defect Task 4 fixed for React.

## Say how a host clears a stale keep-last surface when the stream stops

- Section: Renderer resilience (spec §11)
- Priority: P4
- Source: plans/035-Phase-7-Part-V-Browser-Renderer-Cost-And-Resilience.md Task 5 and Task 6, plans/evidence/035-impact-analysis.md F6; risk recorded in decision-logs/2026-11-17-1255-keep-last-valid-tree.md
- What: With `<Surface invalid="keep-last">`, a stream that stops after a rejected arrival leaves the wrapper `aria-busy="true"` and `data-lf-stale` indefinitely, because only an accepted arrival clears the mark. Document the host's options in `docs/renderer.md` ("Keep the last tree on screen when an arrival is rejected"): switch to `invalid="fallback"`, send a corrected revision, or show its own notice on `arrival-rejected`. Decide whether a host needs a direct way to clear the mark.
- Why: An indefinitely busy region tells assistive technology the content is still loading when it never will.

## Align element JSON's error kinds with `render()` and the arrival walk

- Section: SDK element JSON (spec §7.2, §9, §10)
- Priority: P3
- Source: plans/036-Phase-7-Part-W-Internal-Structure-And-Parity.md Task 2, plans/evidence/036-impact-analysis.md F1, F2
- What: Element JSON whose `kind` is missing or not a nonempty string is `invalid-prop` at `/…/kind` from `renderElements`/`streamElements`; `render()` and `validateTree` say `unknown-component`. Element JSON whose `children` is not an array is `invalid-prop` at `/…/children`; the walk says `invalid-children`. Change the element conversion to the walk's kinds and update `src/__tests__/sdk-elements.test.ts:82`; then enable the strict cases in `tree-rule-parity.test.ts` `known_differences_strict`. Public error kinds change, so this needs a minor release (0.4.0, with plan 039's element JSON work).
- Why: Spec §7.2 says `renderElements` uses `render()`'s error kinds. The parity test (plan 036 Task 2) shows two inputs where it does not. All three implementations still reject both, so no tree is wrongly accepted.

- Status (2026-11-20, plan 040 Task 1): included in 0.4.0 by the owner ([decision](../decision-logs/2026-11-20-2319-release-0-4-0-scope.md)); executed as plan 040 Task 1a before the release candidate.

## Align the SDK build pass's child-count pointer with the walk, and say where a byte-limit error points

- Section: Validation (spec §10)
- Priority: P3
- Source: plans/036-Phase-7-Part-W-Internal-Structure-And-Parity.md Task 2, plans/evidence/036-impact-analysis.md F3, F4
- What: (F3) For too many children of a kind, the build passes point at the node (`/root/menu`) and `validateTree` at its `children`. Make the build pass append `/children` and update the pinned pointer in `src/__tests__/local-bindings.test.tsx:428`, in a plan that may change pointers. (F4) The byte limit has the same budget and kind everywhere, but the walk counts in document order and the build counts a node's own fields when the node closes. Add one sentence to spec §10 saying the pointer names where the count crossed the limit. Enable the matching strict cases in `known_differences_strict`.
- Why: The two disagreements are the remaining differences the three-way parity test found. They change nothing a host can accept or reject, only where an error points.

## Make `proof/tests/mcp-capture.test.ts` independent of host load

- Section: Test reliability
- Priority: P3
- Source: plans/036-Phase-7-Part-W-Internal-Structure-And-Parity.md Task 1a, plans/evidence/036-impact-analysis.md F5
- What: `capture_returns_png_snapshot_and_errors_per_cell` fails inside `bun run check` with `limit-exceeded` "Render exceeded 100 ms" when the host is loaded (the preview runner's wall-clock render limit). Give the test a larger render limit or measure its budget in CPU time, as plan 033 Task 9 did for bench budgets. It is the same exposure as the existing entry on `workerRunner()`'s default `100 ms` timeout; fix them together if the default changes.
- Why: It was the only failure in three of this plan's full runs (Tasks 1a, 2 and 5) (it passes alone, 10/10), so a red `bun run check` under load does not point at the change under test.
- Update (2026-11-23, plan 041 Task 12, F7): aggregate `bun run check` runs failed under load in plan 041 Tasks 3, 6, 9 and 10 with MCP timeouts (`cli_prints_report`, `preview_session_packs_a_draft_that_imports_a_supplied_library` and MCP text cases). Every affected file passed when rerun on its own. Browser failures from the same runs are under the browser-renderer entry.

## Let `bench/ab.ts` decide 2% on a host that is never idle

- Section: Benchmarks
- Priority: P3
- Source: plans/036-Phase-7-Part-W-Internal-Structure-And-Parity.md Tasks 1a, 3 and 4, plans/evidence/036-impact-analysis.md F6
- What: `bench/ab.ts` (separate processes) left every gated row inconclusive at load 10–25; control/base intervals moved about ±15%. An in-process interleaved A/B, run in both load orders (base and head loaded side by side, alternating, with an A/A control), resolved about 1% at load around 5 in Tasks 3–5. Add that mode to `bench/ab.ts`, or compare hardware instruction counts (`perf stat -e instructions:u`) where `perf` is available.
- Also (2026-11-20, plan 039 Task 7 F4): plan 039 Task 2's "`renderElements` A/B within 2%" was not decided either; `bench/ab.ts` called its control unusable at load 6–28, and the evidence is the equal-work stream and filtered-document ratios in `bench/stream-elements.bench.ts`.
- Why: Rule 2 of plans 034–036 asks for a 2% bound that the current harness cannot confirm, so each structural task passed on a deterministic count and a scratch harness that is not in the repository.

## Make the API-surface reader independent of which declaration file holds a helper type

- Section: Release gates (`scripts/release/api-surface.ts`)
- Priority: P4
- Source: plans/036-Phase-7-Part-W-Internal-Structure-And-Parity.md Task 5, plans/evidence/036-impact-analysis.md F7
- What: The reader inlines a non-exported helper type into a recorded declaration only from a declaration file that also declares one of the subpath's exports. Moving `absent` into a file with no export of `./template` changed `evaluate`'s recorded declaration with no change to the type, and `api-stability.test.ts` asked for a register entry. Task 5 worked around it by placing `absent` in `src/template/scope.ts`. Follow helper types across the package's declaration files without changing the other recorded entries (a first attempt changed a dozen), so a file split cannot move the recorded surface.
- Why: A structural move should not need a register entry or a placement chosen to satisfy the reader.

## Gate bare design ids in source comments

- Section: Documentation hygiene
- Priority: P4
- Source: plans/036-Phase-7-Part-W-Internal-Structure-And-Parity.md Task 6, plans/evidence/036-impact-analysis.md F8
- What: `source_comments_cite_no_plan_or_decision_ids` fails on `plan NNN`, `decision YYYY-MM-DD`, a design id after "plan" or "design", and `Task N`. It does not gate a bare id in parentheses such as `(B4)`, because spec §7.7's step labels `R1`–`R11` match the same shape. Allow-list the `R` ids and gate the rest.
- Why: Task 6 removed 94 such citations by hand; a bare id can come back without failing the test.

## Reserve `when`, `bind` and `focus` as prop names in catalogs

- Status: partly done 2026-11-19 by plan 039 Task 2: element JSON's `props`, `style` and `events` now refuse `when`, `bind` and `focus` (`invalid-prop` at the member), so element JSON no longer changes their meaning. The catalog-install half remains.
- Section: Formats and validation (spec §5, §9)
- Priority: P3
- Source: plans/037-Phase-7-Part-X-Interaction-Capabilities.md Task 5 finding, plans/evidence/037-impact-analysis.md F7
- What: `validateCatalog` accepts a definition whose `props` declare `when`, `bind` or `focus`. Only `liveframe gen` refuses those names (`src/sdk/gen.ts:184`). Element JSON reads a `focus` or `when` inside `props` as the node field, because `mergeSections` reserves only `key`, `children`, `variant` and `$anchor`. Reject the reserved names at catalog install (`invalid-document` at the prop) and in element JSON's `props`, or decide they are allowed and say what wins.
- Why: a catalog that declares such a prop installs and validates, but no authoring path can set it, and element JSON silently changes its meaning.
- Update (2026-12-08, plan 052 Task 2): `keys` joins the reserved names (design K.7). Element JSON's sections refuse it and `liveframe gen` refuses a catalog prop named `keys`; `validateCatalog` still accepts one, as for the other three.
- Update (2026-12-09, plan 052 Task 4): `drag` and `drop` join the reserved names the same way: element JSON's sections and fragments refuse them, and `liveframe gen` refuses a catalog prop of either name.

## Narrow generated `bind` types to the argument a carry fits

- Section: SDK codegen (spec §7.2)
- Priority: P4
- Source: plans/037-Phase-7-Part-X-Interaction-Capabilities.md Task 4 note, plans/evidence/037-impact-analysis.md F8
- What: generated author types accept any argument name for `bind`, whatever the event carries. An array or object carry bound to a scalar argument compiles and is rejected only by the validator (`invalid-prop`). Type `bind` against the event's carry and the action's argument schemas where both are known.
- Why: an agent writing TSX would see the mismatch in the type checker instead of after `render()`.

## Show the 0.4.0 interaction additions in the demo host

- Section: Examples (docs)
- Priority: P4
- Source: plans/037-Phase-7-Part-X-Interaction-Capabilities.md Task 9, plans/evidence/037-impact-analysis.md F9
- What: `examples/demo-host/widgets/queue` uses local bindings but none of the six 0.4.0 additions. Add a saving flag with `until: "revision"`, an add-task form read with `fromLocal`, a multi-select array carry, a focus mark on the new-task field, an empty row with `shown`, and a store with `putStateIf`. Then cover them in `demo:test`.
- Why: no example in the repository shows the additions working end to end against the installed package.

## Add a motion case to the renderer conformance suites

- Section: Conformance (spec §13), design-system motion (spec §6.4, §11)
- Priority: P3
- Source: plans/038-Phase-7-Part-Y-Rendering-Capabilities.md Task 6 note, plans/evidence/038-impact-analysis.md F4
- What: neither `rendererBrowserSuite` (`/conformance/react`) nor `domRendererBrowserSuite` (`/conformance/dom`) has a motion case. The eight motion tests in `src/__tests__/fixtures/motion-browser.ts` test the library's adapters against its own fixtures, not an app's implementations. Add one shared case, driven by a fixture design system with `motion` on a root rest recipe, that fails when a primitive does not put `domId` on its root element (so exit, move and the kept element cannot find it). Pin the React suite's new case list in `react_suite_is_unchanged_by_the_shared_cases`.
- Why: motion resolves elements by `domId`. A primitive without it silently never animates, and no suite an app runs today catches that. Design D.6 planned these cases for `/conformance/dom`.
- Update (2026-12-20, plan 057 Task 11): [impact analysis](evidence/057-impact-analysis.md) F4. Since plan 057 Task 7, `data-lf-motion` is set in a frame callback once a frame has styled the first tree, and no revision drawn before it plays an enter. A shared case must wait for the mark on the wrapper before it inserts the row it expects to enter, as `src/__tests__/fixtures/motion-browser.ts`'s `open` now does.

## Gate a catalog digest built with capabilities and `local` keys

- Section: Agent tooling (spec §7.2)
- Priority: P3
- Source: plans/039-Phase-7-Part-Z-Agent-Generated-UI.md Task 7, plans/evidence/039-impact-analysis.md
- What: `gen:check` holds the starter's own digest to 24,000 characters (20,210 now), but a host's digest adds its actions, sources and `local` keys: the demo host's measured 23,269 characters, 97% of the budget, after Tasks 5–6. Decide the budget a host's digest is held to, and gate a representative one (the demo capabilities with `local.q`) in `gen:check`, or shorten the per-kind text so the starter has room.
- Why: one more starter kind or a few more actions would pass the budget with no check failing, and an agent's prompt would grow past what the design set. (F3)

## Move the starter's `radio` off React Aria's deprecated `Radio`

- Section: Starter (spec §13)
- Priority: P3
- Source: plans/039-Phase-7-Part-Z-Agent-Generated-UI.md Task 7, plans/evidence/039-impact-analysis.md
- What: `@arnilo/liveframe-starter` draws `radio` with React Aria Components `Radio`, which 1.22.1 marks deprecated in favour of `RadioField` and `RadioButton`. Check whether the `^1.22.0` peer floor has the replacement, and either raise the floor or keep `Radio` with a test that fails when it is removed.
- Why: a React Aria major would break the starter's radio group at install time. (F5)
- Update (2026-12-08, plan 051 Task 9): [impact analysis](evidence/051-impact-analysis.md) F8. React Aria Components 1.22.1 also deprecates `Checkbox` in favour of `CheckboxField` and `CheckboxButton`. The starter's `checkbox` (`implementations.tsx`) and `dataTable`'s selection boxes (`data-table.tsx`, `slot="selection"`) use it. Check the replacement inside a `Table` row's selection slot before moving them with `radio`.

## Let a scalar carry be nullable or bounded

- Section: Catalog format (spec §5, §7.1)
- Priority: P4
- Source: plans/039-Phase-7-Part-Z-Agent-Generated-UI.md Task 7, plans/evidence/039-impact-analysis.md
- What: a catalog's scalar `carries` (`"string"`, `"number"`) take no bound and no null, so the starter's `dateField` raises the empty string when cleared, and a host's state schema supplies the 128-character bound for `radioGroup` and the 10-character bound for dates. Allow a bounded or nullable scalar carry, or document the empty-string convention in the format guide.
- Why: a cleared date is a distinct value that an object carry or a nullable scalar would state exactly; today every host needs a pattern that also allows `""`. (F6)

## Give live filters a case-insensitive match

- Section: Element JSON and templates (spec §8)
- Priority: P2
- Status: closed 2026-12-13 by [plan 054](054-Phase-7-Part-AO-Template-Language-Data-Bound-Surfaces-And-Stream-Repair.md) Task 3: `$lower` (the Unicode default lowercase mapping) is a template and tree operator, listed by the element schema and the digest, and the digest shows the case-insensitive filter. The renderer suites check it (`live_filter_ignores_case_without_a_host_intent`).
- Source: plans/039-Phase-7-Part-Z-Agent-Generated-UI.md Task 7, plans/evidence/039-impact-analysis.md
- What: `$contains` is case-sensitive and the allowed tree operators have no case-folding form, so a filter that ignores case needs the app to hold a lowered copy of each row's text. Add a case-folding operator (or a `$lower`) to the shared operator table and the digest, or record in the digest that none exists.
- Why: a fresh agent asked whether `$contains` folds case in both acceptance runs (plan 039 Task 3 guess 2, Task 7 guess 2), and a filter box that misses "ship" for "Ship the importer" is the usual complaint. (F7)

## Convert A2UI incrementally and against v1.0

- Section: `@arnilo/liveframe-a2ui` (spec §14)
- Priority: P3
- Source: plans/039-Phase-7-Part-Z-Agent-Generated-UI.md Task 7, plans/evidence/039-impact-analysis.md
- What: `fromA2ui` converts a snapshot of one surface for v0.9 and v0.9.1. Convert a stream of messages into patches for `streamElements` as they arrive, and add A2UI v1.0 when it is published, each with its own design note.
- Why: agents that speak A2UI send updates as messages; today the app gathers all of them first. Spec §14 keeps incremental conversion out of 0.4.0. (F8)

## Add a `meter` kind and an interactive table to the starter

- Section: Starter (spec §13)
- Priority: P2
- Status: closed 2026-12-08 by [plan 051](051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md) Task 7: the starter's `meter` (`role="meter"`, with `low`, `high` and `optimum`) and `dataTable`, a React Aria `Table` over a collection handle with sorting, row selection, grid focus, windowed rows and column widths as view state, in both `starter.ui@1` and `starter.ui@2`; the static `table` triple is unchanged.
- Source: plans/039-Phase-7-Part-Z-Agent-Generated-UI.md Task 7, plans/evidence/039-impact-analysis.md
- What: a `meter` kind (a value in a known range, distinct from `progress`) and an interactive `table` with sorting, row selection and grid focus (React Aria `Table`). `progress` and the static `table` triple cover the first 0.4.0 set.
- Why: both were considered in plan 039's design (T.6) and left out by rule 2 (primitives only, no kind without a clear need); revisit when an adopter asks. (F8)

## Let definitions declare their parent kinds

- Section: Catalog format (spec §5)
- Priority: P2
- Status: closed 2026-11-30 by [plan 047](047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md) Task 8: a definition's optional `parents` (spec §5), enforced by every tree walk at the node's own pointer; `starter.ui@2` declares it on `radio`, `tableRow` and `tableCell`, and `starter.ui@1` is unchanged.
- Source: plans/039-Phase-7-Part-Z-Agent-Generated-UI.md Task 7, plans/evidence/039-impact-analysis.md
- What: a definition lists its child kinds but not its allowed parents, so a `radio` placed under a `stack` (children `any`) or a `tableCell` outside a `tableRow` is a valid tree. A stray `radio` is caught only at draw time by per-node error containment (`stray_radio_is_contained`). Add a parent rule to definitions.
- Why: the starter's `radio`, `tableRow` and `tableCell` only make sense inside one parent, and the failure for a stray one is a fallback node, not a typed error at its own pointer. (F8)

## Tell runner-authored errors from library errors in host results

- Section: Host pipeline (spec §7.5, §7.7)
- Priority: P3
- Source: plans/041-Phase-7-Part-AB-Request-Scope-And-0-4-1-Security-Hardening.md Task 6, plans/evidence/041-impact-analysis.md F4
- What: after LF-21, thrown widget text no longer reaches host results or events. A runner that crosses a boundary (`workerRunner`, `quickjsRunner`, a custom runner) can still return typed `LiveframeError`s whose `message`, `expected`, `pointer` and `nodeId` are any text the sandboxed widget chose. The QuickJS runner bounds their size but not their content, and node ids and pointers carry author-chosen keys even in library-authored errors. Decide whether the host marks or rewrites runner-returned errors (the option plan 041 Task 6 rejected for 0.4.1 because it changes validation messages hosts log), and how logs treat ids and pointers.
- Why: a host that logs render failures can still record widget-chosen text. Plan 042's checklist states the limit; closing it changes an outcome hosts see, so it needs its own design and release.

## Key the catalog cache on deep-frozen documents

- Section: Validator (spec §10)
- Priority: P3
- Source: plans/041-Phase-7-Part-AB-Request-Scope-And-0-4-1-Security-Hardening.md Task 11, plans/evidence/041-impact-analysis.md F5
- What: plan 041 Task 11 replaced the eight-entry `===` scan in `compileValidator`'s catalog cache with a 64-entry `Map` keyed by document text. Interleaved A/B shows a hit 3–16% slower (+0.01 to +0.05 ms on the 21 KB proof catalog), because the `Map` hashes the key text and the scan only compared it. A nested `Map` costs the same. Key deep-frozen documents by identity, using the proof `src/store/verified.ts` already has, and keep the text key for mutable input. That removes both the `JSON.stringify` and the hash on a hit. Measure with an interleaved A/B like the one in the impact analysis.
- Why: the reused-catalog gate (≤ 0.25 ms) sits at its edge on a loaded host, and the hit cost is paid on every per-render compile.


## Make the streaming guide's loop self-contained and exact

- Section: Streaming guide (spec §7.2, §9)
- Priority: P2
- Status: closed 2026-11-30 by [plan 046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md). A3 shipped in Tasks 5 and 6: the final take is a patch, so the stream sends a whole tree only first. A1 and A2 shipped in Task 10a: the prose before the loop says where `validator`, `llm`, `send` and `now` come from, and `end()`'s comment says its tree is one revision past the last take ([impact analysis](evidence/046-impact-analysis.md) F2).
- Source: plans/042-Phase-7-Part-AC-Release-0-4-1.md Task 8, plans/evidence/042-agent-acceptance.md A1–A3; deferred by `decision-logs/2026-11-24-2000-go-on-0-4-1.md`
- What: (A1) define `validator`, `send`, `now` and `llm` in the snippet, and say that an element stream's validator comes from `ephemeralManifest`; (A2) say `end()` gives "the same tree" as `renderElements`, since the revision differs; (A3) stop sending the final tree whole, and tell the client when the loop stops after a failure.
- Why: a fresh agent had to supply four names before the 0.4.1 loop ran, read "the same result" as an equal revision, and the final send was about 26% of the stream's bytes.

## Give limit errors the size that tripped them

- Section: Authoring and templates (spec §7.6, §13)
- Priority: P3
- Source: plans/042-Phase-7-Part-AC-Release-0-4-1.md Task 8, plans/evidence/042-agent-acceptance.md A4–A6; deferred by `decision-logs/2026-11-24-2000-go-on-0-4-1.md`
- What: (A4) the inline-draft `limit-exceeded` names the bound but not the draft's size or its largest document; (A5) the template `limit-exceeded` points at the outer `$use` and omits the computed minimum expansion; (A6) the error table in `docs/templates.md` has no example for "A `$use` cycle or past a limit", and the guide never shows a `scenarios.json` or says `context` and `data` are required.
- Why: an agent repaired both errors, but by trial; the 256 KiB `render_scenarios` error already gives the size. Adding detail to a message is patch-safe.

## Run the previous patch's companions on the new core in a release gate

- Section: Release automation (spec §13)
- Priority: P3
- Source: plans/042-Phase-7-Part-AC-Release-0-4-1.md Task 11, plans/evidence/042-impact-analysis.md F3
- What: a companion's `~X.Y.Z` range admits every later core patch, so npm installs a previous patch's companions beside a new core without a warning. No gate runs that pairing: `scripts/release/peer-floors.ts` and `archive-gate.ts --package` pair each companion with its own core version. On 2026-11-24 the 0.4.0 QuickJS runner on core 0.4.1 failed three of its own tests (memory and stack limits reported as `render-failed`); A2UI and starter 0.4.0 passed. Add the pairing to a release gate (for example, the previous patch's companion archives from the registry against the candidate core), or record that a companion older than the core is unsupported and say so in `docs/compatibility.md`.
- Why: the 0.4.1 docs now tell hosts to upgrade all four packages together, but nothing finds the next patch that breaks an old companion before it ships.

## Add valid corpus cases for every stored format

- Section: Conformance corpus and compatibility (spec §13 rule 5)
- Priority: P3
- Source: plans/043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md Task 2 and Task 11, plans/evidence/043-impact-analysis.md F7
- What: the corpus replay (`scripts/release/corpus-replay.ts`) replays only the cases each release expected valid: 12 at `v0.2.3`, 32 at `v0.3.0`, 44 at `v0.4.0` and 46 at `v0.4.1`. Most cases are rejections. Add valid cases for each of the twelve stored formats in `docs/compatibility.md` "Stored documents" (catalog, capabilities, theme, design system, manifest, package, template, placement, style record, state, UI tree, tree patch), including the optional fields each release adds, so the replay from 0.5.0 onward covers every stored shape.
- Why: the stored-document rule binds from 0.5.0, and the replay is its only automated proof. It proves only what the released corpora hold.

## Stop browser and timing tests timing out under load in `bun run check`

- Section: Test infrastructure
- Priority: P3
- Source: plans/043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md Tasks 3, 8, 9 and 11, plans/evidence/043-impact-analysis.md F8
- What: full `bun run check` runs (14–31 minutes at load 8–44) fail a different Playwright or timing test each time: proof host and renderer browser cases, `conformance-renderer-browser`, starter `browser.test.ts`, `render_module_caches_validator_bounded`, a `cli-mcp` case, and on 2026-11-25 `dom_law_4_a_renderer_that_forwards_set_local_fails_only_its_rule` (`goto: Timeout 10000ms exceeded`). Each file passes alone. Find what the parallel run starves (browser launches, a shared port, fixed `goto` timeouts) and make the suite deterministic under load, for example by bounding concurrent browsers or scaling timeouts with measured start-up.
- Why: every plan task needs a green `bun run check`. Rerunning flaky files by hand hides a real regression the day one appears.
- Update (2026-12-07, plan 050 Task 10): [impact analysis](evidence/050-impact-analysis.md) F9. Plan 050's full runs (load 20 to 45) failed these on the base and the head alike, each passing alone or with a longer limit: `sdk-stream`'s `stream_patch_matches_diff_trees_in_effect` (5 s limit; 10 to 14 s alone at load 24 to 31), the QuickJS `each_child_is_replaced_on_its_own` (a render killed at 5.1 s), `authoring_packs_and_renders_a_template_draft` and `a_shared_tree_carries_each_viewers_surface_and_revision` (100 ms render limits), `render_module_caches_validator_bounded` and `runner_loads_library_before_dependent`. Task 10a fixed the one that was a test flaw, not load: `a_replaced_child_is_configured_again` now forces the kill.
- Update (2026-12-08, plan 051 Task 9): [impact analysis](evidence/051-impact-analysis.md). A full run at load 18 to 38 failed seven tests on time or render limits, each passing alone: `stream_patch_matches_diff_trees_in_effect`, `stream_patch_round_trips_through_apply_patch`, `stream_trees_are_valid_and_grow`, `taken_trees_equal_the_trees_the_old_push_returned` (`sdk-stream`, 26 of 26 with a 60 s limit), `capture_returns_png_snapshot_and_errors_per_cell`, `cli_prints_report` and `preview_session_packs_a_draft_that_imports_a_supplied_library` (its render returned no tree). An eighth, `data_table_select_all_holds_across_a_scroll`, was a test flaw (it read `aria-selected` before React committed the click) and Task 9a fixed it. The second full run, at load 15 to 28, failed four of them on time limits again, each passing alone except the first, which fails alone at that load too: `stream_patch_matches_diff_trees_in_effect`, `render_scenarios_returns_tree_or_errors`, `each_child_is_replaced_on_its_own` and `every_styled_state_is_reachable` (the starter's browser suite). The plan's WebKit and Firefox runs, at load 20 to 47, add a second shape: in `conformance-renderer-browser.test.tsx` and the starter's `browser.test.ts` under Firefox, one case that times out (`reference_fixture_passes_arrival_and_interaction_browser_cases`, `conformance_page_accepts_trees_only_and_rejects_unknown_styles`, `every_styled_state_is_reachable`) leaves the shared page broken, and every later case in the file fails in about 1 ms. Each passes alone. WebKit timed out on `every_styled_state_is_reachable` (120 s) and `intent_cases_name_missing_fixtures` (137 s) the same way, without the cascade.
- Update (2026-12-20, plan 057 Task 11): [impact analysis](evidence/057-impact-analysis.md) F5. Full runs in Tasks 2 to 9a, at load 8 to 74, failed browser and timing tests each time, and each failing file passed alone. The failures were closed browsers in `conformance-renderer-browser`, the starter's `browser.test.ts` and `dom-conformance.test.ts`; `stream_patch_matches_diff_trees_in_effect` at 7–10 s against its 5 s limit (the parent failed the same way); `dom_suite_runs_the_slot_case_and_catches_a_renderer_that_ignores_fill` once; and QuickJS's `each_child_is_replaced_on_its_own`. One real race was found and fixed: the starter's selection fixture clicked while the last scroll step could still move the drawn window (plan 057 Task 5). The sweep's full run passed 3,422 of 3,422 at load 4 to 11 in 54 minutes.

## Give custom capture backends a conformance check for `allowHosts`

- Section: Preview capture (spec §7.5)
- Priority: P4
- Source: plans/043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md Task 9 and Task 11, plans/evidence/043-impact-analysis.md F9
- What: a custom `CaptureBackend` receives `open(url, { allowHosts })` and the docs say it must refuse what `captureRequestAllowed` refuses, but only `playwrightBackend` is tested (`capture_makes_no_request_to_an_off_list_host`). Export a small check, or a `/conformance` case, that serves a page reaching an off-list host by image, stylesheet, iframe, fetch and WebSocket, and fails a backend that lets any request through.
- Why: a backend that ignores the argument fetches whatever a draft's page asks for, and nothing tells its author.

## Let an operation cancel at `dispatchTimeoutMs`

- Section: Host pipeline (spec §7.7 H6)
- Priority: P4
- Source: plans/044-Phase-7-Part-AE-Intent-Boundary.md Task 1, decision-logs/2026-11-26-0037-intent-boundary-for-0-5-0.md (ruling 8), plans/evidence/044-intent-boundary-design.md B.5
- What: `dispatchTimeoutMs` records `failed` and ignores a late result, but the operation keeps running. Add an `AbortSignal` to `IntentContext` that aborts at the timeout, adding `AbortController` to the `host` row of the `README.md` globals table, if an adopter needs operations cancelled rather than made idempotent.
- Why: declined for 0.5.0 because it adds a `/host` global for a signal an operation may ignore; revisit on adopter demand.

## Give the starter's text field a rate

- Section: Starter companion catalog (spec §5 event rates)
- Priority: P3
- Source: plans/044-Phase-7-Part-AE-Intent-Boundary.md Task 9 and Task 12, plans/evidence/044-impact-analysis.md F5
- What: `packages/starter/src/catalog.json` declares no `debounceMs` on `textField.onChange`, so a starter text field bound to `setState` still sends one intent per keystroke. Decide whether a new starter catalog version debounces it (for example 300 ms), and say in the starter docs what a widget bound to it then sends.
- Why: the rate exists for exactly this event, and the starter is what most adopters copy. Adding it to the current catalog would change what existing starter widgets send, so it needs its own version and note.

## Show event rates in the catalog digest

- Section: Agent authoring (`liveframe gen --digest`, spec §7.2)
- Priority: P4
- Source: plans/044-Phase-7-Part-AE-Intent-Boundary.md Task 12, plans/evidence/044-impact-analysis.md F6
- What: the digest (`src/sdk/gen.ts` `digestCarries`) prints an event's carries and an action's `confirm` and `irreversible` flags, but not an event's `debounceMs` or `throttleMs`. Print them, for example `onChange(string; debounce 300ms)`, within the digest budget.
- Why: an agent that binds a rated event to an action cannot see that its sends are delayed or coalesced.

## Show confirmation and a second viewer in the demo host

- Section: Demo host (`examples/demo-host`)
- Priority: P4
- Source: plans/044-Phase-7-Part-AE-Intent-Boundary.md Task 11 and Task 12, plans/evidence/044-impact-analysis.md F7
- What: the demo host has no `confirm: true` action and one viewer, so `demo_host_passes_host_suite` skips `host_refuses_an_unconfirmed_action` and `host_refuses_another_sessions_surface`. Add a confirm-required action with a `confirm` prompt in the client and a second session, and drop both skips.
- Why: the demo is the runnable example an adopter starts from; today only the in-repo reference host proves those two cases.
- Update (2026-12-07, plan 050 Task 10): [impact analysis](evidence/050-impact-analysis.md) F10. The demo host uses none of plan 050's additions: no `renderCache` (one viewer, so nothing to share), no `renderMany` (`workerRunner()` does not implement it, and a batch would save it nothing), and no `finePatches`. The second viewer this entry adds is where `renderCache()` belongs, and the demo client's `createTransport` already accepts `prop` and `splice`, so `finePatches: true` can be turned on with it to show LF-38.

## Let `<Surface>` and `mount()` set `emitQueue`

- Section: Renderer adapters (spec §11 "Emits one at a time")
- Priority: P4
- Source: plans/044-Phase-7-Part-AE-Intent-Boundary.md Task 8 and Task 12, plans/evidence/044-impact-analysis.md F8
- What: `SurfaceCoreOptions.emitQueue` (0 to 16) is read only by a bare core; `/react` and `/dom` always hold up to 16 emits. Forward an optional `emitQueue` prop or option if an adopter needs a shorter queue or none.
- Why: left out of 0.5.0 because no adopter asked; an `onIntent` that returns no promise is already unaffected.

## Decide whether a session-heavy host needs a host-owned revive cache

- Section: Host pipeline (spec §7.7)
- Priority: P3
- Status: scheduled in [plan 049](049-Phase-7-Part-AJ-Release-0-5-0.md): its latency bench's session row decides it.
- Status (2026-12-03, plan 049 Task 4): closed, no cache. In `bench/scale.bench.ts`, `reviveServed` is 4.4–4.7 ms CPU: 26–30% of a changed session render (15.9–18.1 ms) and 45–49% of a skipped one (9.5–9.8 ms). It dominates neither row, so under the plan's rule the cache is not added. At 5 ms of store latency, a changed session render takes four rounds and 37–43 ms of wall time ([record](evidence/049-scale-baseline.md#scale-rows-plan-049-task-4-2026-12-03)). The skipped render is close to half, so re-read the row when plan 050 changes the render path.
- Source: plans/045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md Task 3 and Task 11 (Further Actions)
- What: `reviveServed` costs 7.6–9.1 ms on the 679-node agent-home tree (budget 12 ms), and a skipped `createSession` render 14.6–14.9 ms, mostly the package read, the validator compile and the record's JSON copy, which an in-process `previous` never pays. A cache the host creates and passes in, keyed by the install object and the package hash as `verifiedPackages()` is, would leave one tree validation. Spec §7.7 Rule 1 allows it only as a host-created object.
- Why: every request of a host with no in-process `Served` pays the compile; whether that matters depends on the latency the database store adds.

## Give a store I/O failure in `renderPlacements` its own entry

- Section: Host pipeline (spec §7.7)
- Priority: P4
- Source: plans/045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md Task 7 (Compromises Made)
- Compromise: a store read that rejects (an I/O failure, not a typed refusal) rejects the whole `renderPlacements` call, as it rejects `renderPlacement`; a typed refusal fails only its own placement.
- Implications: one flaky read on a twelve-placement page fails the page. Turning it into a per-entry error needs a fixed error text for host I/O that leaks nothing from the store; documented in spec §7.7 and `docs/host.md` until an adopter asks.

## Make the archive gate's MCP step pass again

- Section: Release automation (spec §13)
- Priority: P1
- Status: plan 049 runs `bun run release:gate` for 0.5.0 and must fix this first.
- Status: closed 2026-12-03 by [plan 049](049-Phase-7-Part-AJ-Release-0-5-0.md) Task 6 (verified in plan 056 Task 9 and plan 060 Tasks 8 and 10): the archive gate's generated `liveframe.config.ts` sets `trustDrafts: true`, and `bun run release:gate` passes `liveframe mcp over stdio`.
- Source: plans/045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md Task 11, plans/evidence/045-impact-analysis.md F11
- What: `bun run release:gate` fails at "liveframe mcp over stdio" (`SdkError: Connection closed`) at `cf80df2` and at `3f2594b`. The gate's generated `liveframe.config.ts` (`scripts/release/archive-gate.ts:139-142`) sets neither `runner` nor `trustDrafts`, which plan 043 made `liveframe mcp` require. Likely fix: give the gate's config a runner (or `trustDrafts: true`, since the gate packs its own drafts), then confirm the step passes.
- Why: the gate proves the installed archive; a release cannot ship while it fails.

## Widen the take-per-push margin of `bench/stream-elements.bench.ts`

- Section: SDK rendering (spec §7.2)
- Priority: P4
- Source: plans/046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md Task 5 (Further Actions); plans/054-Phase-7-Part-AO-Template-Language-Data-Bound-Surfaces-And-Stream-Repair.md Task 9 and Task 10 (plans/evidence/054-impact-analysis.md F3)
- What: the take-per-push row reads 2.77 to 2.90 times `renderElements` against its 3 times budget at load 9 to 16. Most of that is the 0.4 cost of building a tree per change, which the per-frame loop avoids. If the gate starts to flake, re-measure it on a quiet host (see "Re-run the full benchmark suite on a quiet host") before changing code. Plan 054 Task 9 made reading cheaper (bracket matching: 1.68–1.72× with one take, from 1.83–1.96×), but the take-per-push row stayed at 2.2–2.7×, because `take()` builds one whole tree per push and that now dominates. The way down is a cheaper take: build the tree from the last taken one, sharing the unchanged spine, rather than reading faster.
- Why: a gate with a thin margin fails on a busy host for unchanged code, so a failure would not point at a regression.

## Make generated modules Biome-clean or exclude them from formatting

- Section: SDK code generation (spec §7.2)
- Priority: P4
- Source: plans/047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md Task 8, plans/evidence/047-impact-analysis.md F14
- What: `biome check --write` over a directory that holds a `*.gen.ts` (for example `packages/starter/src`) inserts a blank line before the `_NodeRef` import, and `bun run gen:check` then reports the file as drift. Either make `liveframe gen` emit text Biome leaves unchanged (and test that `biome format` is a no-op on every committed generated file), or exclude `**/*.gen.ts` from Biome's formatter in `biome.json`.
- Why: a contributor who formats a directory breaks `bun run check` with no edit of their own, and the fix (restore the generated file) is not obvious.
- Update (2026-12-08, plan 051 Task 9): [impact analysis](evidence/051-impact-analysis.md) F6. `biome check --write` also sorts imports (Biome's `organizeImports` assist) in about 30 files that `bun run lint` (`biome lint`) never checks, generated fixtures included, and sorted fixtures fail `gen:check`. Decide in the same change whether `bun run check` enforces import order (`biome check` in place of `biome lint`, with `liveframe gen` emitting sorted imports) or the assist is turned off.

## Let previews and captures switch density

- Section: Preview sessions and capture (spec §7.5, §11)
- Priority: P3
- Source: plans/048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md Task 13, plans/evidence/048-impact-analysis.md F7
- What: `<Preview>`, `createPreview` and `liveframe preview capture` take scenario, width, theme and design-system axes, but not plan 048's density (`vocabulary.densities`, `<Surface density>`). Add an optional density axis, read from the catalog, that passes `density` to each cell's surface and names it in the URL state and the capture index.
- Why: an author or agent cannot see a widget at a compact density before a host ships it, and a density overlay that breaks a layout shows up only in the host.

## Decide whether a host that applies many patches to one base needs the index copy back

- Section: Tree patches (spec §9.1)
- Priority: P4
- Source: plans/050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md Task 9 and Task 10, plans/evidence/050-impact-analysis.md F6
- What: since plan 050 Task 9, an applied result takes its base's node index and id sets, so applying a second patch to the same base rebuilds the base's index with one walk: about 3 ms at 5,000 rows, where the copy cost about 0.1 ms (`applyPatch.ops200rows5000.sameBaseCpuMs`, recorded). No library path does this: `createTransport` always applies to the last result. Spec §9.1 and `docs/formats.md` state the cost. If an adopter reports a fan-out of many patches from one base, measure it and consider a copy for a base that is used again.
- Why: the chained form (every client) is gated and got 12 times cheaper; the same-base form got dearer, and only an adopter's workload can say whether that matters.

## Skip the second walk of SDK-made intents in `render()`

- Section: SDK (spec §7.2)
- Priority: P4
- Source: plans/050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md Task 9a and Task 10, plans/evidence/050-impact-analysis.md F7
- What: `seal`'s `freezeValue` (`src/sdk/render.ts`) finds an intent in a node's props already frozen but not in `ownedCopies`, so it walks the intent's members again, about 0.7 walks per node on the cap queue. The intent helpers (`freeze` in `src/sdk/intents.ts`) deep-freeze what they return, so recording those objects in a set `freezeValue` reads would skip the walk. Estimated under 1% of `render()`: each walk visits a few frozen objects. Measure with `plans/evidence/050-baseline.ts row7` before changing it.
- Why: plan 050's rule is measure, then change; the walk is real but small, and the fix couples `intents.ts` to `render.ts`'s ownership sets.

## Cut a shared viewer's load cost

- Section: Host pipeline (spec §7.7)
- Priority: P3
- Source: plans/050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md Task 1 (row 1's unexplained remainder), Task 3 and Task 10, plans/evidence/050-impact-analysis.md F8
- What: with `renderCache()`, a shared viewer of `agent-home` costs 5.5 to 6.3 ms CPU, and about 70% of it is R2, the load: `memoryStore`'s JSON copy of the package on every read (22%), `verifyStoredPackage`'s `sameJson` (13%) and `installKey` hashing the bench's unfrozen catalog on every load (20%). The cache's own steps are about 0.06 ms. Add a deeply frozen install variant to `bench/scale.bench.ts`'s viewer rows (deeply frozen `catalog` and `capabilities` memoise `installKey`, as `docs/security.md` says, and `quickjsRunner()` needs them frozen to send its configuration once), then decide whether the reference memory store should hand out frozen records instead of JSON copies and whether a hit can skip `sameJson` for a record object it already verified.
- Why: R1 to R6 are now most of a shared viewer, so they bound how many viewers a host serves per core.

## Let `dataTable` announce each row's position in the whole collection

- Section: Starter (spec §13)
- Priority: P3
- Source: plans/051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md Task 9, plans/evidence/051-impact-analysis.md F4
- What: the starter's `dataTable` draws a window of rows on a non-virtualized React Aria `Table`, so React Aria's `aria-rowindex` counts within the drawn slice: a screen reader hears row 3 of 60 for row 1,203. Check with `find-docs` whether React Aria lets a `Row` set `aria-rowindex` and the `Table` `aria-rowcount` (the page's `total` when the fetcher gives one, else `-1`), and add a browser test that reads them from the accessibility tree after a scroll.
- Why: the position is part of what a grid tells assistive technology; it is recorded as a limit in the adopter row, and the starter is the reference adopters copy.

## Document later pages in the conformance page's `configure`

- Section: Conformance (spec §13)
- Priority: P4
- Source: plans/051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md Task 9, plans/evidence/051-impact-analysis.md F7
- What: the conformance pages' `configure({ pages })` takes `{ answer }` or `{ fail }` in its documented form. The `{ answers }` form (no cursor answers entry 0, cursor `"n"` answers entry n), which the select-all case uses to serve later pages, is internal to `PageSettings`. Document and register it if an adopter's own browser fixture needs pages past the first.
- Why: an adopter's fixture that pages cannot be written against the documented settings, but none has asked; widening it now would add a public shape with no user.


## Let `bench/ab.ts` compare the same inputs on both sides

- Section: Release automation (spec §13)
- Priority: P3
- Source: plans/051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md Task 9b, plans/evidence/051-impact-analysis.md F11
- What: `bench/ab.ts` copies head's `bench/` into the base worktree, so only `src/` should differ, but a bench that imports `../examples/...` (such as `bench/host.bench.ts`, which reads the demo's `capabilities.json`) reads each side's own copy. Plan 051 Task 9's host A/B compared a 69-line-longer document on head and reported a 10% regression that was mostly input. Copy the documents each bench reads from head too (or every `examples/` file a bench imports), or print a warning naming any non-`bench/` file a bench reads that differs between the two refs.
- Why: the A/B driver is the evidence behind every performance claim on this never-quiet host; a skewed input makes a code change look slower or faster than it is.

## Expose a live snapshot and shortcut handle on React `<Surface>`

- Section: Renderer (spec §11)
- Priority: P3
- Source: plans/052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md Task 3 and Task 10, plans/evidence/052-impact-analysis.md F5
- What: `DomSurface` and `<lf-surface>` expose `snapshot()` and `shortcut(key, focusedNodeId?)`, so an app using `/dom` or `<lf-surface>` can render a live shortcut sheet and forward chords from outside the surface. `<Surface>` in `@arnilo/liveframe/react` exposes neither a `ref` handle nor an `onShortcuts` callback today, so a React app wanting a live shortcut sheet must drive `@arnilo/liveframe/surface` directly. Design and add an additive `SurfaceHandle` ref (or `onShortcuts` callback) on `<Surface>` that reflects local-state (`when`) changes without forcing extra surface re-renders.
- Why: keeps React adopters at parity with `/dom` and `<lf-surface>` for shortcut sheets and app-level shortcut forwarding.

## Support shortcuts on starter React `menuItem`

- Section: Starter (spec §13)
- Priority: P3
- Source: plans/052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md Task 3 and Task 10, plans/evidence/052-impact-analysis.md F6
- What: in `packages/starter/src/implementations.tsx`, `<Aria.MenuItem id={node.id}>` uses `id` as the React Aria collection `Key`, so React Aria writes its own generated HTML `id` on the `[role="menuitem"]` element and `usableShortcutTarget` fails closed (`domId` not found). By contrast, `@arnilo/liveframe-starter/dom` sets `el.id = node.domId` on each drawn `menuItem`, so shortcuts work while the menu is open. Investigate whether React Aria exposes a DOM `id` hook or whether `usableShortcutTarget` should check `closest('[aria-disabled="true"]')` so an inner element carrying `domId` still honours the parent item's disabled state.
- Why: aligns starter React and DOM behaviour when a widget binds a keyboard shortcut to an open menu item.

## Draw fragments progressively in a bound stream, and report a shell that does not expand to one element

- Section: SDK rendering (spec §7.2)
- Priority: P4
- Source: plans/054-Phase-7-Part-AO-Template-Language-Data-Bound-Surfaces-And-Stream-Repair.md Task 8 and Task 9, plans/evidence/054-impact-analysis.md F5
- What: with `bound`, `streamElements` draws a fragment only when it closes, because the bound expander has no fragment-shell path; element streams draw a fragment's children as each closes. And a bound element shell whose template expansion does not give exactly one element is dropped by `push()` without an error; `end()` reports it. Add a fragment-shell path to the bound expander, and report that shell's error from `push()` at the node's pointer, as `renderBound` gives it.
- Why: a bound agent surface with fragments draws later than the same element document, and a model fed `push()` errors mid-generation misses that one error until the end.

## Show the plan 054 template additions in the demo host

- Section: Examples (spec §13)
- Priority: P3
- Source: plans/054-Phase-7-Part-AO-Template-Language-Data-Bound-Surfaces-And-Stream-Repair.md Task 10, plans/evidence/054-impact-analysis.md F6
- What: the demo host's six template widgets (`examples/demo-host/widgets/*/template.json`) use none of `$sort`, `$groupBy`, `$min`, `$max`, `$lower`, `$formatNumber`, `$formatDate` or a template library. Give the tasks widget a case-insensitive live filter (`$lower` in a `when`) and a sorted, grouped list. Format its dates from a locale record the demo's resolver answers for `context.locale`. Move one shared component into a template library that two widgets pin. Each gets a `bun run demo:test` case.
- Why: the docs and corpus cover each addition, but no running example shows an adopter how a locale source, a library pin and a live filter fit together in a host.

## Constrain each kind's required props in the strict structured-output schema

- Section: Agent authoring (spec §7.2)
- Priority: P3
- Source: plans/055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md Task 12 and Task 13, plans/evidence/055-impact-analysis.md F3
- What: the strict form (`generateElementsSchema` and `generateTemplateSchema` with `strict: true`) is a flat node table whose `kind`, prop names, variants and operators are enums, but each node's props are one shared shape, so a node can omit a prop its kind requires. In Task 12's run `missing-key` was the main strict error for element JSON at `medium` and `large` on both families (Haiku 2 and 4, Luna 2 and 16; Luna's strict `large` never passed). Find a form that names each kind's required props within the looked-up provider limits (Claude: 16 union-typed and 24 optional parameters; OpenAI: 5,000 properties and 10 nesting levels), for example a per-kind `required` list the description carries or a bounded per-kind props union, and measure it with `bun run eval:agents -- --mode both` before and after.
- Why: the strict form exists so a provider's decoder rules out what the validator would refuse. A required prop is the error it misses most, and each costs the model a repair turn.

## Wire the authoring hooks in the demo host

- Section: Examples (spec §13)
- Priority: P3
- Source: plans/055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md Task 13, plans/evidence/055-impact-analysis.md F5
- What: `examples/demo-host/mcp.config.ts` sets none of `loadPackage`, `proposeInstall`, `proposePlacement` or `resolvePreviewSource`, so an agent on the demo gets `not-offered` from `open_package`, `diff_packages`, `propose_install` and `propose_placement`, and `live: true` fails. Answer `loadPackage` from the demo's store, `resolvePreviewSource` from its read-only resolver as a fixed reviewer, and the two proposal hooks with an in-memory proposal list the demo page shows. Add a `bun run demo:test` case for the edit loop (`open_package` → `patch_template` → `diff_packages` → `propose_install`), and point `docs/demo-agent.md` at it.
- Why: `docs/mcp.md` describes the hooks, but no running host shows an adopter how a store read, a reviewer identity and a proposal list fit together.

## Attribute the rise in `validateCatalog`'s cost since plan 047

- Section: Catalogs and validation (spec §6.5, §12)
- Priority: P4
- Source: plans/049-Phase-7-Part-AJ-Release-0-5-0.md Task 14, plans/evidence/049-impact-analysis.md F4
- What: on a hosted runner, `bench/validator.bench.ts`'s `validateCatalog.cpuMs` read 1.218 [1.155, 1.963] times its figure at `09cd978` (0.306 → 0.374 ms, control 0.989; [record](evidence/049-bench-ab-09cd978.md)). Profile `validateCatalog` on the proof catalog at both commits, name the checks the time went to (plan 048's layers, densities and icon checks are the likely cause; unconfirmed), and either remove a repeated walk or record the cost as accepted. Decide in the same change whether catalog install needs a `cpu` budget.
- Why: catalog validation runs once per install, so 0.07 ms is not a request-time cost today. No budget gates it, though, so a larger rise would go unnoticed, and an adopter with many catalogs pays it at every start.

## Clarify the `generated_types` digest with `kinds` and `bound`

- Section: Agent authoring (spec §7.2)
- Priority: P3
- Source: plan 056 Task 7 acceptance F1; [go log](../decision-logs/2026-12-22-1720-go-on-0-5-0.md)
- What: the `generated_types` digest drops `bound` when `kinds` is set and `docs/mcp.md` is silent about it. Document that narrowing the digest by `kinds` also omits bound forms, or include `bound` when `kinds` is set if it fits the digest budget; add a test for the combination. The agent used the whole or index digest for bound directives.
- Why: an author following the digest saw no bound form and could not tell whether the feature was unavailable or the digest had narrowed it.

## Give the preview page a resources reader

- Section: Preview (spec §7.5, §11)
- Priority: P3
- Source: plan 056 Task 7 acceptance F2; [go log](../decision-logs/2026-12-22-1720-go-on-0-5-0.md)
- What: the demo host's preview page passes no `resources` reader to `<Preview>`, so a live `dataTable` shows no rows even though the handle is issued and validated. Document that a host preview page needs a resources reader and wire the demo preview page; add a `bun run demo:test` case for a live resource handle in preview.
- Why: an adopter copying the preview page sees an empty table and cannot tell that the preview needs the app's reader.

## Tell authors to bump a template widget's version after `patch_template`

- Section: Agent authoring (spec §7.2)
- Priority: P3
- Source: plan 056 Task 7 acceptance F3; [go log](../decision-logs/2026-12-22-1720-go-on-0-5-0.md)
- What: `patch_template` changes the package hash while leaving `manifest.version` alone, so installing the result under the same id and version is `version-conflict`. Add to `docs/mcp.md` and the migration notes that an author bumps the version after a template patch, with a worked example; do not change the tool's version behaviour in this follow-up.
- Why: `patch_template` is safe by law 4, but an author following the tool output alone hits a version conflict at install.

## Pass action args in the template action example

- Section: Agent authoring (spec §7.2)
- Priority: P3
- Source: plan 056 Task 7 acceptance F4; [go log](../decision-logs/2026-12-22-1720-go-on-0-5-0.md)
- What: a template `action` requires an `args` object even when every argument is filled from `fromLocal`; validation stays fail-closed. Clarify the example and guide to include `args` (for example `{}`) with `fromLocal`, and add a test for the documented form.
- Why: the documented example omitted `args`, so a reader copied a template that failed validation even though every action argument was local-filled.

## List capture widths in the capture error

- Section: Preview sessions and capture (spec §7.5)
- Priority: P3
- Source: plan 056 Task 7 acceptance F6; plan 049 Task 11 F8; [go log](../decision-logs/2026-12-22-1720-go-on-0-5-0.md)
- What: capture widths are fixed by the host page and only discoverable from the error. List the declared widths in the capture error or expose them before capture, and update the acceptance guide that records the workaround. Include the existing test for the error shape.
- Why: an author asking for an undeclared width waits for a failed capture to learn which widths the host page accepts.

## Document `pack_draft` icons and digest local intents

- Section: Agent authoring (spec §7.2)
- Priority: P4
- Source: plan 049 Task 11 F9b; plan 056 Task 10 readiness review; [go log](../decision-logs/2026-12-22-1720-go-on-0-5-0.md)
- What: `pack_draft` accepts an icon name the catalog does not declare, while render rejects it; and the digest's Intents omits local intents when `local` is hidden. Record in `docs/mcp.md` that packing checks the package while rendering checks the tree and catalog, and that digest local omission matches the requested local-free digest; add clarifying error text only if an adopter hits it.
- Why: the owner deferred this as a documentation note or close-as-designed P4; generated types and render already fail closed, and no law or gate fails.

## Check a style record's body in `liveframe check` without a catalog

- Section: CLI and stored documents (spec §13)
- Priority: P3
- Source: plan 049 Task 11d gap; plan 056 Task 10 readiness review; [go log](../decision-logs/2026-12-22-1720-go-on-0-5-0.md)
- What: without `--catalog` and `--capabilities`, `liveframe check` passes a stored style record on its own fields while its body goes unchecked; a bare theme fails. `docs/compatibility.md` and the CLI guide now state the flags needed. Make the CLI fail closed or report the unchecked style record in 0.5.1, and add a test for the flagless case.
- Why: fail-closed validation is law 2; a host could accept an unchecked stored style record if it omits the catalog flags. Task 9's stored-0.4.1 fixture passed with both flags, so no release gate failed.

## Trim the cumulative 0.5.0 `render()` cost against v0.4.1

- Section: SDK (spec §7.2)
- Priority: P3
- Source: plan 056 Task 6 A/B record (`056-bench-ab-v0-4-1.md`); Task 10 readiness review; [go log](../decision-logs/2026-12-22-1720-go-on-0-5-0.md)
- What: gated render CPU rows are 1.047–1.431× v0.4.1 (agent-home 1.159 [1.057, 1.320], core-queue small 1.431 [1.135, 1.537], medium 1.180, large 1.206, full 1.229, rack-module 1.137, elements 1.047); every absolute budget passes. Profile the 0.5.0 sealing and node-context changes, attribute the cost, and trim it or record an accepted threshold with a decision log; no threshold change here.
- Why: the 2% A/B gate exists to catch cumulative regressions; 0.5.0 compiled and shipped while absolute budgets remain green.

## Move the docs-wording later-release test past 0.5.0

- Section: Release automation (spec §13)
- Priority: P3
- Status: closed 2026-12-27 by [plan 060](060-Phase-7-Part-AU-Release-0-6-0.md) Task 5: `laterRelease` in `docs-wording.test.ts` looks for 0.7.0 and 0.8.0, with a fixture.
- Source: plan 056 Task 11, [impact analysis](evidence/056-impact-analysis.md) F1; plan 056 Task 1 handoff
- What: `no_doc_presents_a_later_release_item_as_shipped` in `src/__tests__/docs-wording.test.ts:131-145` still matches `0.(5|6).0` as a later release although 0.5.0 is shipped. Move the pattern to releases after 0.5.0 (for example `0.(6|7).0`) and add a regression fixture.
- Why: the check is meant to keep future-release claims out of current docs; it passes only because no current shipped-doc paragraph uses the matching phrasing, not because it enforces the rule plan 049 Task 13 asked for.

## Update cross-spawn to clear the dev advisory

- Section: Dependencies (repository-only)
- Priority: P3
- Status: closed 2026-12-27 by [plan 060](060-Phase-7-Part-AU-Release-0-6-0.md) Task 5: the lock holds a fixed version and `bun audit` is clean.
- Source: plan 056 Task 11, [impact analysis](evidence/056-impact-analysis.md) F2; plan 056 Task 1 handoff; plan 049 Task 13 acceptance
- What: `bun audit` reports GHSA-ghv9-86vm-4v8m (critical) and two high advisories for `cross-spawn@7.0.6`, pulled through dev dependency `@modelcontextprotocol/client@2.4.0` (`package.json:203-206`, `bun.lock:134,208`). Update the lock to `cross-spawn@7.1.2` within the client's `^7.0.5` range (or bump the client), run `bun audit` to confirm clean, and rerun the MCP client tests. It is Windows batch-file code in the repository-only MCP client, not shipped in any package or SBOM; `bun audit --prod` and `audit-bundled.ts` pass.
- Why: the advisory is a known dev-tool risk and plan 056 Task 1 handed it to the release commit to be fixed or deferred; it should not linger on Windows developers' machines.

## Print the CSS bench `browserSwitch` metrics

- Section: Benchmarks (spec §13)
- Priority: P3
- Status: closed 2026-12-27 by [plan 060](060-Phase-7-Part-AU-Release-0-6-0.md) Task 5: the stage prints each figure, and plan 053's row says it is gated.
- Source: plan 056 Task 11, [impact analysis](evidence/056-impact-analysis.md) F3; plan 056 Task 6 record
- What: `bench/css.bench.ts:141-154` gates `browserSwitch.threeNested.maxMs` at 16.67 ms and calls `metric()`, but prints no figure, so `056-bench.md:126-145` reports the CSS stage passing without its value; plan 053's impact analysis still says the row is "not gated". Print the three `browserSwitch.*.maxMs` values in the stage output, correct the plan 053 statement, and include the figures in the next bench record.
- Why: every added budget should carry its figure in the record so a failure can be attributed without rerunning; no threshold changes here.

## Make the proof exporter reproduce the committed manifest

- Section: Test infrastructure
- Priority: P3
- Source: plan 058 Task 7, [impact analysis](evidence/058-impact-analysis.md) F7
- What: `proof/scripts/export-formats.ts` writes `src/__tests__/fixtures/proof/agent-home.manifest.json` without the `locale` the committed file has. Add `locale` to the source, or drop it from the fixture, and check in CI that the export changes nothing.
- Why: whoever runs the exporter for another reason silently loses the field.

## Keep tests off the published package

- Section: Test infrastructure
- Priority: P3
- Source: plan 058 Task 7, [impact analysis](evidence/058-impact-analysis.md) F8
- What: a test that writes a config or module to the temp folder and imports `@arnilo/liveframe` by name gets the last published version from Bun's cache. Four `mcp-capture` tests did, until plan 058 Task 4. Add a check that fails when a file a test writes outside the checkout names the package.
- Why: such a test passes or fails for the last release, not for the change under test.

## Make the QuickJS runner's memory limit hold for large buffers

- Section: Runners (spec §7.5)
- Priority: P1, before 0.6.0
- Status: scheduled in [plan 060](060-Phase-7-Part-AU-Release-0-6-0.md) Task 2.
- Status: closed 2026-12-27 by [plan 060](060-Phase-7-Part-AU-Release-0-6-0.md) Task 2: each QuickJS runtime gets its own capped `WebAssembly.Memory` (default 64 MiB, max 2 GiB), exhausting allocations end as `limit-exceeded`, and exhausted runtimes are dropped (`packages/runner-quickjs/src/__tests__/runner.test.ts`, `engine.test.ts`).
- Source: plan 059 Task 6, [impact analysis](evidence/059-impact-analysis.md) F1
- What: a widget render under the default 32 MiB `memoryBytes` held 2,000 buffers of 256 KiB, and the child process reached 1.6 GB. The engine tests each allocation against the limit and does not add large ones to its total. Give each engine instance a `WebAssembly.Memory` with a hard maximum, drop the sandbox after an out-of-memory error, and add a buffer case beside `memoryBomb` in `src/conformance/runner-fixtures.ts`. The case lives in the runner package's tests instead ([decision](../decision-logs/2026-12-27-0106-release-0-6-0-gates.md)).
- Why: the runner is the one recommended for widgets nobody trusts, and the spec promises a heap limit.

## Keep `paddingTop` when an update in React changes `padding`

- Section: Styling (spec §6.4)
- Priority: P1, before 0.6.0
- Status: scheduled in [plan 060](060-Phase-7-Part-AU-Release-0-6-0.md) Task 3.
- Status: closed 2026-12-27 by [plan 060](060-Phase-7-Part-AU-Release-0-6-0.md) Tasks 3 and 4: static style props emit non-overlapping longhands (`src/css/style-props.ts`) and both browser conformance suites hold renderers to `a_style_update_draws_what_a_fresh_mount_draws`.
- Source: plan 059 Task 6, [impact analysis](evidence/059-impact-analysis.md) F2
- What: a node with `padding` and `paddingTop` is drawn right at first; when a later tree changes `padding`, React writes only that property, and it overrides the top. Shown through `createRenderer` in Chromium. Let the projection write sides, never a shorthand beside a side, and check every shorthand it writes and `/dom` too.
- Why: the same tree looks different after an update than after a fresh render.

## Correct the design-system sheet for unusual densities and closed containers

- Section: Styling (spec §6.4)
- Priority: P2
- Source: plan 059 Task 6, [impact analysis](evidence/059-impact-analysis.md) F3 and F4
- What: a density that overrides a breakpoint moves overlay content and not the surface; a density recipe with `motion: "none"` does not switch the default's motion off; under reduced transparency a density's colour gives way to the default's; and inside an overlay, what is below a node with `container: "none"` does not see the surface's width.
- Why: `resolveDesign` and the sheets then disagree. Fixing it changes sheet bytes for such systems; none in this repository is one.

## Redraw when an update only reorders overlapping style props

- Section: Styling (spec §6.3), UI tree (node reuse)
- Priority: P3
- Source: plan 060 Task 1, [decision](../decision-logs/2026-12-27-0106-release-0-6-0-gates.md) point 4
- What: between two plain style props that set the same side, the later key wins. Node reuse ignores key order, so an update from `{padding, paddingTop}` to `{paddingTop, padding}` keeps the old drawing, while a fresh mount draws the other. Applying plain props in the fixed `styleProps` order, as responsive props already are, would remove the difference.
- Why: the same tree can look different after an update than after a fresh render. It needs a sender that reorders keys and changes nothing else, and the change would alter the first draw of trees that write the shorthand last.
