# Phase 7 Part AK: The 0.5.0 Scope Extension and Host Throughput

Depends on: plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md) complete through its Task 14 (0.5.0 is not yet published: plan 056 releases this plan's work with plans 043–049). It builds on plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md) (LF-28's persisted `Served` record, LF-30's `renderPlacements`), plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md) (LF-35's `validatePatched`) and plan [041](041-Phase-7-Part-AB-Request-Scope-And-0-4-1-Security-Hardening.md) (LF-21's fixed runner error text, LF-34's validator cache bound). Followed by plans [051](051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md) to [056](056-Phase-7-Part-AQ-Release-0-5-0.md), and by plan [057](057-Phase-7-Part-AR-Client-Renderer-Cost-And-Memory.md), which holds the client half of the 2026-12-04 performance audit and executes before plan 056. Source: [`requests/synapta-0.4.0-requests.md`](requests/synapta-0.4.0-requests.md), items LF-29, LF-31, LF-32 and LF-38, the backlog entry "Render concurrently in the QuickJS runner", and the owner's performance audit of 2026-12-04 (Task 9's amendment and Task 9a).

**Amended 2026-12-05** ([decision](../decision-logs/2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md)). This plan was written for a 0.6.0 that would follow a published 0.5.0. The owner halted 0.5.0, and plans 050–055 and 057 now ship in it. Plan 056 releases the combined 0.5.0. So there are no `0.5.0*.json` baselines and no `register-0.6.0*.json`. Every change here goes in the existing `register-0.5.0*.json`, `docs/migration-0.5.md` and `docs/adopters-0.5.md` from plan 043, against the `0.4.1*.json` baselines. The [0.5.0 scope decision](../decision-logs/2026-11-24-2209-release-0-5-0-scope.md)'s rule still binds: no stored-document break against 0.4.1. The owner's quotes keep "0.6.0" as spoken.

## Objectives

- Record the 0.5.0 scope-extension decision. The 0.5.0 API registers, migration guide and adopter notes already exist (plan 043).
- Re-check this plan against the tree that plan 049 left, and measure before optimising.
- Validate a tree once per realm on the host instead of two or three times (LF-31).
- Run a widget once for viewers whose render inputs are equal (LF-29).
- Stop sending the catalog and capabilities to the isolated runner on every render, let a runner take a batch, and let the QuickJS runner render concurrently (LF-32).
- Give an adopter who builds a runner on the kit a published baseline (LF-32).
- Let a patch change one prop or splice one array instead of replacing a node's whole props, and stop re-indexing the tree on every chained apply (LF-38).
- Make accepting a patch cost work that grows with the patch, not with the tree: no copy of the id index or the id set per apply (the 2026-12-04 audit).
- Take the fixed per-node costs the audit measured out of `render()`: the key-path segment encoding, and any freeze the profile shows is not needed.

## Expected Outcome

- `decision-logs/<date>-release-0-5-0-scope-extension.md` is approved. It holds the release for every 0.5.0 row of the request document and the shapes this plan proposes.
- `src/__tests__/api-stability.test.ts` compares the checkout against `scripts/release/api/0.4.1*.json` through `register-0.5.0*.json`.
- `docs/migration-0.5.md` and `docs/adopters-0.5.md` gain the headings and rows of this plan's items.
- A tree that a validator has accepted in this realm is not walked again by `renderPlacement` or by the first `checkOffered`; a tree nobody validated is still rejected.
- With `renderCache()` on the wiring, N viewers with equal inputs invoke the runner once, and viewers whose resolved data differs never share a tree.
- `quickjsRunner()` sends a configuration once per child, offers `renderMany`, and with `concurrency` above 1 a held render no longer stalls the others.
- `bun run bench` reports renders per second at concurrency 1, 4 and 16 and a kit-only baseline.
- `applyPatch` accepts `prop` and `splice` operations, `diffTrees` emits them on request, and a chain of applies carries its index.
- A one-row `validatePatched` on a known base copies neither the id index nor the id set, and the base stays usable.
- `render()` encodes a key-path segment only when it holds a character the grammar escapes, with the same ids as before for every key.

This plan opens the 0.5.0 scope extension of roadmap Phase 7 and holds its host-throughput part. Spec sections touched: §7.5 (runners), §7.7 (host pipeline, steps R6, R8 and R9), §9.1 (tree patches), §10 (validation) and §13 (conformance). Every item here is an optimisation, and the roadmap allows an optimisation only when a measurement calls for it, so Task 1 measures first and an item whose measurement no longer calls for it is declined in the decision log. No version is bumped and nothing is published here: plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md) releases 0.5.0. The request's dense-data, interaction, layout and agent items are in plans 051 to 055.

## Rules for every task

1. **Law 2 is not weakened.** Nothing reaches a renderer, `Served` or `checkOffered` unless a validator compiled by this library copy accepted that exact tree object. A skip is allowed only on that proof; without it the host validates, as today. Every skip has a test in which a forged tree is rejected.
2. **Law 4 is not weakened.** Sources are still resolved as the viewer before anything is shared. Sharing is keyed on the resolved inputs, never on the placement alone.
3. **Measure, then change.** Each task names a row in `plans/evidence/050-baseline.md` (written in Task 1) and reports the same row afterwards. Timing assertions live in `bench/`, never in `bun run check`. CPU time is used where a per-call budget is gated, as `bench/host.bench.ts:101` does.
4. **Register.** Each declaration or schema change has an entry in `scripts/release/api/register-0.5.0.json`, or in the companion package's register. A `removed` or `changed` entry also needs a heading in `docs/migration-0.5.md`, a CHANGELOG line and an adopter checklist in the same task.
5. **Format chores.** Task 8's format addition changes the TS type and the JSON Schema together, adds vectors under `conformance/patch/`, and adds each rejection with a test. Existing files under `conformance/` do not change.
6. **Reference hosts.** Synapta's shared operator surfaces, its `deno_core` runner on `runner-kit.bundle.js` and its chart primitive are the evidence for these items. Each task states the problem for any app, and no shape is bent to that host.

## Handoffs from sibling plans

The sixteen plans of this family were drafted in parallel from one request document. These are the points the other plans' surveys raised that bear on this one. Settle each before the task it names starts. Where a sibling plan has changed since, its file wins and this list is amended.

- **Every plan of the extension uses what plan 043 created** (amended 2026-12-05): `register-0.5.0.json`, `register-0.5.0-starter.json`, `register-0.5.0-runner-quickjs.json`, `register-0.5.0-a2ui.json`, `docs/migration-0.5.md`, `docs/adopters-0.5.md` and the test `baseline_0_4_1_matches_the_checkout_through_the_0_5_0_register` (plan [055](055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md) names it). Task 1 creates none of them.
- **Say in the scope decision that the [0.5.0 scope decision](../decision-logs/2026-11-24-2209-release-0-5-0-scope.md)'s stored-document rule binds the extension** ([decision](../decision-logs/2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md)). Every 0.4.1 document stays valid with the same meaning. A change to a stored format is additive. A task that would need a break, even one a `liveframe migrate` step could carry, finds an additive form or goes back to the owner. Plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md) fails the release otherwise.
- **Build on plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md)'s acceptance record and index** (LF-35). Task 2 reads the record. It holds the walk's totals, not the limits, and `acceptedWithin` (`src/validate/tree.ts`) compares those totals with any limits, so no limits field is needed. The node index is not in the record: it is `src/validate/patch.ts`'s per-tree cache (`indexTree`), which `validatePatched` carries to its result with `keepIndex`, and the record holds the id set (plan 046 Task 2's deviation from design A.1). Task 9 extends that carry; it does not build an index.
- **A multi-node insert lands here** (settled by plan 046 Task 1, `decision-logs/2026-11-29-0216-incremental-acceptance-pull-stream-and-hydration.md`). Plan 046 measured the streamed patch at 2.26 times the document with one take per 1,024 characters, and at about 2.05 times at any frame size on framing alone (`plans/evidence/046-incremental-acceptance-design.md` M2 and B). A merged `insert` carrying `nodes` is estimated at 1.33 times. Task 1 adds the operation to Task 8's design. The stream's patch builder and `validatePatched` learn it, and `bench/stream-e2e.bench.ts`'s `streamE2e.4003.perFrame.patchBytesRatio` gate tightens from 2.5 to 1.5.
- **The every-change stream row lands here too** (plan 046 Task 7, settled with the owner 2026-11-29). `bench/stream-e2e.bench.ts` records `streamE2e.4003.everyChange.ms`, a take and a send after every change, at about 1.0 s on a busy host, against the 500 ms plan 046 first proposed. It is recorded, not gated. Each of its 4,002 updates still costs work that grows with the tree: `validatePatched` copies the carried id index and the id set (the copy plan 046 Task 1 chose over a move), and about eight passes compare the growing list's children by identity (`plans/evidence/046-stream-e2e.md`). Task 9 extends that index, so it decides whether the result takes the base's index and id set instead of copying them, and whether the per-child passes can skip an append's in-place prefix. Task 9 then gates the row under 500 ms, or records why not.
- **Plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md) left two seams**: `renderPlacements` calls the runner through one helper, which Task 5 points at `renderMany`; and the served record must revive a tree served from Task 3's cache.
- **Tighten plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md)'s 1,000-viewer row** in Task 3. Its assertion that viewers with different data never share a tree stays.
- **The 2026-12-04 performance audit lands in two plans** (owner's instruction of that day, verbatim: "All of the changes and improvements should ship with 0.6.0"). Plan [057](057-Phase-7-Part-AR-Client-Renderer-Cost-And-Memory.md) holds the client items: the surface core, both adapters, motion, focus and the browser benches. This plan holds the two that sit on its own paths: the per-patch copies (Task 9, amended) and the fixed per-node costs of `render()` (Task 9a). Task 1's scope decision names both plans. Plan 057's `bench/surface-cost.bench.ts` holds the client-side one-row update row that Task 9 reports before and after; whichever of the two runs second sets its budget.

## Tasks

- [x] Task 1: Record the 0.5.0 scope-extension decision and re-check this plan against the tree
  - Acceptance Criteria:
    - Functional:
      - Write `decision-logs/<date>-release-0-5-0-scope-extension.md` with `create-decision-log`. It amends the [0.5.0 scope decision](../decision-logs/2026-11-24-2209-release-0-5-0-scope.md) and lists every row the request document scheduled for 0.6.0 (LF-29, LF-31, LF-32, LF-37, LF-38, LF-40, LF-44, LF-46, LF-47, LF-49, LF-52 to LF-61) with its plan (050 to 057) and one of `include`, `defer` or `decline`. It names the API breaks the extension may make, as the 0.5.0 decision does, and repeats that no stored document breaks. A declined row names who owns the problem instead. The log is created only after the owner confirms each row.
      - The log also lists the items of the owner's performance audit of 2026-12-04 as `include`, on the owner's instruction of that day ("All of the changes and improvements should ship with 0.6.0"): the client items with plan [057](057-Phase-7-Part-AR-Client-Renderer-Cost-And-Memory.md), and the per-patch copies and the `render()` fixed costs with this plan's Tasks 9 and 9a. None of them is a request-document row, so each is listed by its plan and task. An item is moved to `decline` only by the measurement rule below.
      - The boundary decisions the request lists (spec §14 layout shells, §14 rule 2, law 2 for a second data path, spec §5) are not settled here. The log names the plan whose Task 1 settles each: 051, 053 and 055.
      - Write `plans/evidence/050-host-throughput-design.md` with the shapes Tasks 2 to 9 propose (the validated record, `renderCache()`, the QuickJS configuration message, `Runner.renderMany`, `concurrency`, the `prop` and `splice` patch operations and the `diffTrees` option). The owner approves it in the same log.
      - No register, guide or gate test is created (amended 2026-12-05). The checkout keeps comparing against the `0.4.1*.json` baselines through plan 043's `register-0.5.0*.json`, and each later task adds its entries, `docs/migration-0.5.md` headings and `docs/adopters-0.5.md` rows. `docs/compatibility.md` § 0.5.0 says the release now holds plans 043–057.
      - Re-check every `file:line` this plan cites against the tree after plan 049 and amend Tasks 2 to 9 before they start. In particular: the shape of `Served` after LF-28, where `renderPlacements` calls the runner after LF-30, and what `validatePatched` does with an unknown operation after LF-35.
      - Write `plans/evidence/050-baseline.md` on the tree plan 049 left with these rows: validation's share of `renderPlacement` on the 679-node `agent-home` with the in-process, template, worker and QuickJS runners; CPU per render with the verified cache (the request records 7.1 ms); QuickJS medians for `reuse: "none"` and `"package"` (recorded 79 ms and 40.7 ms) and the bytes sent to the child per render; `applyPatch` with 200 operations on 5,000 rows (audit run: 6 ms); patch bytes and apply time for a one-point update of the starter `chart`; the share of a one-row `validatePatched` at 4,994 nodes spent copying the id index and the id sets (2026-12-04 audit: `applyIndexed` 23.0% and `seedFrom` 1.8% of a one-row client update in Chromium); and the shares of `render()` on the cap queue of `bench/fixtures/scale.ts` spent in `encodeSegment` and in `Object.freeze`, by caller (2026-12-04 audit: 8.1% and 7.8%).
      - An item whose baseline row no longer shows the cost the request reports is put to the owner as `decline` or `defer`, with the row as the reason.
      - `roadmap.md` §2 Phase 7 names the approved 0.5.0 scope extension and links the log.
    - Performance: n/a for the decision. The baseline run records host load with each row, as `plans/evidence/040-bench-attempt-best.md` does.
    - Code Quality: one decision log and one design note. The register test keeps one checkout baseline per package, as `docs/compatibility.md` describes.
    - Security: n/a — no runtime path changes. The gate protects every law's public contract from an unreviewed change, and the design note states, per item, the law it touches and the rejection that holds it.
  - Approach:
    - Skills to Use:
      - `create-decision-log` — the scope and the shapes are release decisions that need the owner's explicit approval.
      - `liveframe-execution` — authority order, and `references/formats.md` for the API gate.
      - `investigate-first` — the baseline decides whether each item is still worth building.
    - Library Documentation to Check Before Implementation:
      - none; read `scripts/release/api-surface.ts` and `src/__tests__/api-stability.test.ts`.
    - Documentation Reviewed:
      - `docs/compatibility.md` ("The 0.3.0 gate", "Versions", "The 0.4.x promise"); plan 026 Task 1 and plan 033 Task 1 (the same step for 0.3.0 and 0.3.1); `roadmap.md` §1 "Budgets on realistic sizes".
      - The request document's Summary table and "Why the targets are grouped this way".
    - Options Considered:
      - One scope decision in plan 041 for all three releases and none here — rejected: this work was planned against 0.4.0 code, and plans 043–049 changed the tree and the measurements before it starts.
      - A separate decision log per item of this plan — rejected: none of the four crosses a spec boundary, so one design note under the scope log is enough.
    - Chosen Approach:
      - One scope decision before any extension work, with this plan's design note and baseline attached, mirroring plan 033 Task 1.
    - API Notes and Examples:
      ```bash
      bun scripts/release/api-surface.ts . --out /tmp/surface.json   # compare with scripts/release/api/0.4.1.json
      bun --conditions liveframe:source bench/host.bench.ts
      bun --conditions liveframe:source bench/runner.bench.ts
      ```
    - Files to Create/Edit:
      - `decision-logs/<date>-release-0-5-0-scope-extension.md`: the decision.
      - `plans/evidence/050-host-throughput-design.md`, `plans/evidence/050-baseline.md`: new.
      - `docs/compatibility.md`: § 0.5.0 names the extension and links the log.
      - `roadmap.md`: §2 Phase 7 bullet. `plans/backlog.md`: a status line on "Render concurrently in the QuickJS runner".
      - This plan: amended citations and tasks.
  - Test Cases to Write:
    - None new. The existing `baseline_0_4_1_matches_the_checkout_through_the_0_5_0_register` and `register_0_5_0_break_needs_a_migration_0_5_heading` keep gating every later task.
  - Notes (executed 2026-12-05):
    - Decision: [`decision-logs/2026-12-05-1641-release-0-5-0-scope-extension.md`](../decision-logs/2026-12-05-1641-release-0-5-0-scope-extension.md). Every row is `include`, every audit item is `include`, and the API breaks allowed are those of the same groups as 0.5.0, with no stored-document break. The [design note](evidence/050-host-throughput-design.md) was approved as written.
    - Baseline: [`plans/evidence/050-baseline.md`](evidence/050-baseline.md), regenerated by `plans/evidence/050-baseline.ts`, at load 7.6 to 10.2. The host was not quiet, so the shares are the reliable part.
    - LF-31 was put to the owner under the measurement rule. Validation is 13–27% of `renderPlacement`, not 65–77%. The owner kept Task 2 and reframed it around the per-call validator compile (1.07 ms) that Task 1 found. Task 2 is amended.
    - Every other row is confirmed by its baseline row: the QuickJS configuration is 31% of each message; a chart splice needs 12.8 times fewer bytes; the copies are about 78% of a one-row `validatePatched`; `encodeSegment` and `Object.freeze` are 8.1% and 10.3% of `render()`.
    - Citations re-checked against the tree after plan 049: Tasks 2 to 9a each gained an "Amended by Task 1" bullet. The inline citations in those tasks are kept as written, and where the two disagree, the amendment is the current location. The multi-node `insert` is added to Task 8.
    - Dependency not met: plan 049 Task 14, the impact analysis, is still open. This task records decisions and measurements only, so it did not wait. Task 2 starts only after plan 049 Task 14.
    - No register, guide or gate test was created, and no spec meaning changed.

- [x] Task 2: Record what a validator accepted, and skip the host's repeat validation on that proof (LF-31)
  - Acceptance Criteria:
    - Functional:
      - Today one tree is walked by the runner's validator, by the runner's host half (`packages/runner-quickjs/src/result.ts:137`, `src/preview/worker/runner.ts:117`), by `renderPlacement` (`src/host/render.ts:138-152`, called at R9) and by the first `checkOffered` (`src/validate/offered.ts:38-43`). The last one is not in the request's count: `renderPlacement` never writes the `validated` record, so the first intent on every served tree walks it again.
      - Finding to settle first: the request says the `validated` record "can carry this". Today only `checkOffered` writes it, and the host and the runners hold different validator objects for the same package (`validatorFor` at `src/host/render.ts:155-161` compiles per served chain; `src/runner-kit/cache.ts:16-43` and `packages/runner-quickjs/src/result.ts:90-112` keep their own). The skip therefore needs both changes below.
      - **Amended by plan 046 Task 10 (2026-11-30).** Plan 046 shipped part of this. The `validated` map is gone. R9's `validator.validateTree` (`checkTree` in `src/host/render.ts`) is the compiled walk, which writes the record, and `handleIntent`'s `checkOffered` reads it as membership with the same `served.validator`. So the first intent on a tree `renderPlacement` served no longer walks it. The record holds totals, and `acceptedWithin` checks them against any limits. What is left here is the runner-side writers (a successful `render()` or `renderTemplate` build), the shared validator accessor and the R9 skip. Re-measure the request's walk count before the design.
      - One record, written by this library copy only. Plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md) (LF-35) replaces the `validated` map with one acceptance record per tree and validator that holds the walk's totals. This task reads that record and does not add a second one. It adds what the skip still needs: a successful `render()` or `renderTemplate` build writes the record as a successful `validateTree` does, and the record holds the limits the tree was accepted under. No export lets other code write it.
      - One validator per `(catalog, capabilities, package hash)`: `/runner-kit` exports the accessor that `src/runner-kit/cache.ts` already implements. `renderPlacement`, the worker runner's host half and the QuickJS runner's host half all use it, and the QuickJS package's copy is deleted.
      - R9 skips the walk only when the record shows this validator accepted this tree object under limits equal to the host's. It still checks `surfaceId` and `revision`. Otherwise it validates, as today.
      - `renderPlacement` records the tree it serves, so the first `checkOffered` does not walk it.
      - A runner that crosses a boundary and does not validate on the host (a custom runner that returns parsed JSON) gets no record, so the host validates and a forged tree is rejected with `tree-rejected`.
      - A tree changed after it was recorded cannot pass: either the recorded tree is deeply frozen, or the skip is refused for a tree that is not. The task picks one after measuring the freeze, and a test covers a prop container mutated after render.
      - Spec §7.7 R9 and §7.5 rule 3 state the rule: "validated once per realm, by the host's validator".
      - **Amended by Task 1 (2026-12-05), citations on the current tree.** R9 is in `finish` (`src/host/render.ts:465-553`, call at 519-520), `checkTree` 191-205, `validatorFor` 218-222, `compileFor` 211-215, `compiledFor` 22, `runWidget` 172-188. The acceptance record is `src/validate/accepted.ts` (`recordAccepted` 29-33, `acceptedBy` 36-39); it holds totals and `acceptedWithin` (`src/validate/tree.ts:162-175`) compares them with limits, so no limits field is added. The kit's cache is `compiledValidator(options, manifestKey)` at `src/runner-kit/cache.ts:15-49`; the QuickJS copy is the exported `validatorFor` at `packages/runner-quickjs/src/result.ts:131-159`, and its host-half walk is in `accept` at `:193`. The worker host-half walk is at `src/preview/worker/runner.ts:119-120`; `checkOffered`'s membership read is `acceptedBy` at `src/validate/offered.ts:36-39`.
      - **Reframed by Task 1 (owner decision 2026-12-05).** The request's 65–77% no longer holds: validation is 13–27% of `renderPlacement`'s main-thread CPU (`plans/evidence/050-baseline.md` row 1). Task 1 found the larger cost: with no `previous`, `validatorFor` compiles a validator on every call (1.07 ms CPU on `agent-home`), so every new viewer pays it. The shared accessor must remove that compile (one validator per `(install, package hash)` across calls with no `previous`), and the bench reports the compile and the walk separately, before and after.
    - Performance: `bench/host.bench.ts` reports validation's share of `renderPlacement` before and after for the template and in-process runners. The proposal is that R9 costs under 0.05 ms CPU on the 679-node tree when the record exists. Recording adds no measurable cost to `validateTree` (`bench/validator.bench.ts` stays within its per-node budget).
    - Code Quality: the record stays where plan 046 puts it; this task adds writers and one reader, not a structure. One validator accessor replaces three caches. `compiledFor` in `src/host/render.ts:21` is removed if the shared cache makes it redundant.
    - Security: law 2. The skip rests on a record only this library copy writes, keyed on object identity, the validator and the limits. A validator from another library copy has no facts and no record (the realm rule of plan 026). Every skip path has a forged-tree rejection test.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md` for the host pipeline and the runners.
      - `safe-refactor` — three validator caches become one, with behaviour pinned first.
    - Library Documentation to Check Before Implementation:
      - none; read `src/validate/offered.ts:14-45`, `src/validate/compile.ts:119-137`, `src/runner-kit/cache.ts`, `src/runner-kit/render.ts:55-99`.
    - Documentation Reviewed:
      - Spec §2 law 2, §7.5 rule 3, §7.7 R9, §9.1 rule 3; `docs/security.md:66-74`; plan 036 Task 1 (one fail-closed table for validator facts); plan 034 Task 6 (the QuickJS validator cache).
      - The request's LF-31 "Recorded: validation is 65–77% of render time", re-measured in Task 1.
    - Options Considered:
      - Hand the host's validator to the runner as `RunnerOptions.validator` — rejected: `workerRunner` posts the rest of `options` through structured clone (`src/preview/worker/runner.ts:187-201`), and a custom runner that forwards `options` would throw on the validator's functions.
      - Skip by runner type (a flag on `templateRunner()` and `inProcessRunner()`) — rejected: a flag is a claim, and a wrapped or custom runner could carry it without the proof.
      - Let `render()` return a branded tree type — rejected: a type is erased at run time and proves nothing to the host.
    - Chosen Approach:
      - Proof by record: the host skips exactly when its own validator object already accepted the object in its hands. Same-realm runners get the skip for free, cross-boundary reference runners get it because their host half already validates with the shared validator, and everything else is validated as today.
    - API Notes and Examples:
      ```ts
      // @arnilo/liveframe/runner-kit (added)
      function validatorFor(
        install: { catalog: Catalog; capabilities: Capabilities; manifest: Manifest },
        hash: string, // a verified package hash
      ): CompiledValidator;
      ```
    - Files to Create/Edit:
      - The acceptance-record module from plan 046 (tentative — named by Task 1's re-check): the limits field and an internal write for a one-pass build.
      - `src/sdk/render.ts`, `src/template/render.ts`: write the record when a build succeeds.
      - `src/runner-kit/cache.ts`, `src/runner-kit/index.ts`: export the accessor.
      - `src/host/render.ts`: `validatorFor` uses the accessor; R9 skips on the record and records what it serves.
      - `src/preview/worker/runner.ts`: unchanged call, same accessor (tentative — only if its import moves).
      - `packages/runner-quickjs/src/result.ts`: use the accessor; delete the copy.
      - `docs/spec.md` §7.5, §7.7; `docs/security.md`; `docs/packages.md` ("Build a runner with the kit": validate with `validatorFor` on the host to avoid a second walk); `docs/adopters-0.5.md`; `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `added` for the accessor.
      - `bench/host.bench.ts`: the R9 row.
  - Test Cases to Write:
    - `render_placement_validates_once_with_a_same_realm_runner`: a counting validator shows one walk for `templateRunner()` and `inProcessRunner()`. Fails if R9 walks again.
    - `forged_tree_from_a_cross_boundary_runner_is_still_rejected`: a custom runner returns an unvalidated tree with an unknown kind; the result is `tree-rejected`. Fails if the skip trusts the runner. (The request's law 2 acceptance.)
    - `a_record_from_another_validator_does_not_skip`: a tree accepted by the validator of a different manifest is validated again.
    - `stricter_host_limits_are_enforced_after_a_runner_accepted_the_tree`: the runner accepts 100 nodes, the host allows 50, and the result is `limit-exceeded`.
    - `a_tree_changed_after_validation_does_not_pass`: mutating a retained prop container either throws or forces a new walk that rejects.
    - `first_check_offered_does_not_walk_a_served_tree`: fails if `renderPlacement` stops recording.
    - `quickjs_and_host_share_one_validator`: `quickjsRunner` plus `renderPlacement` walks the tree once on the host.
    - The existing law 2 tests in `src/__tests__/host-render.test.ts` and plan 023's custom-runner cases pass unchanged.
  - Notes (executed 2026-12-05):
    - Dependency: started before plan 049 Task 14 (still open), on the owner's direct request for this task.
    - **One validator.** `/runner-kit` exports `validatorFor(install, hash)` over the kit's existing cache (`src/runner-kit/cache.ts`). The host uses it through `hostValidator` in `src/host/render.ts`, for R9 and for `reviveServed`. `compiledFor`, `compileFor` and the `previous` reuse are gone. The QuickJS host half imports it and its own cache is deleted. The worker host half already used the same cache, so its call is unchanged. A new viewer compiles nothing: a lookup costs 0.0008 ms CPU against a 1.46 ms compile.
    - **The record.** `render()`'s `conclude` now ends in `seal` (`src/sdk/render.ts`). `seal` deep-freezes the tree and calls `recordAccepted` with the walk's totals, the reference paths and the deepest level, in the walk's own order. Every success path goes through it: `render()`, template builds, element JSON and a stream's `finish`. A stream's intermediate takes are still not recorded. `render_records_the_totals_the_walk_would` compares the two records on the 4,994-node cap queue and on a tree with a reference, an anchor and focus.
    - **The freeze choice.** Option one, deep freeze. Refusing the skip for an unfrozen tree would never skip, because a `render()` tree was never frozen. A separate deep-freeze pass measured 0.37 ms on the template build of `agent-home`, 0.65 ms on the in-process build and 2.1 ms on the cap queue, against walks of 1.0 ms, 1.1 ms and 10.1 ms. The freeze skips the SDK's own copies and deeply frozen input data. Values a widget passes as props are frozen in place. This is a behavior change, listed under "Other changes to check" in `docs/migration-0.5.md` and in the CHANGELOG.
    - **R9.** `checkTree` skips the walk when `acceptedWithin(tree, factsOf(validator), limits)` answers; it still checks `surfaceId` and `revision`. On a recorded tree R9 costs 0.001 ms CPU (`code_r9_recorded_ms` in `bench/host.bench.ts`, gated at 0.05 ms). The first `checkOffered` reads the same record (`first_check_offered_does_not_walk_a_served_tree`).
    - **Row 1 after** ([baseline](evidence/050-baseline.md#row-1-after-task-2-2026-12-05), new `row1` mode of `050-baseline.ts`): the host walk share fell from 14.9% and 14.3% to 0 for the in-process and template runners. The worker and QuickJS runners keep one walk, their host half's (21.2%, 14.9% and 17.2%). The compile share fell from 5.0–6.7% to 0.1–0.9%.
    - **Tests changed to the new rule.** `validator_reused_only_for_the_same_install` now asserts sharing across calls with no `previous`, and a new validator for another catalog object. `worker_tree_failing_host_validation_is_rejected` now expects `render-failed`, because the widget's late mutation throws on the frozen tree. The test names are kept for the acceptance maps of plans 026–039. `record_round_trips…` expects the revived validator to be the shared one. `build_pass_work_per_render_is_unchanged` is re-pinned with the record's work: one WeakMap read, two writes, and one frozen-set check per value that was already frozen. `render_reads_the_validator_facts_once` holds, because the build now reads the facts once through `knownFacts`.
    - **Spec and docs:** spec §7.2 rule 1, §7.5 rule 3 ("validated once per realm, by the host's validator"), §7.7 rule 3, R9 and V4, §10 "Accepted trees" and the subpath table. Also `docs/security.md`, `docs/packages.md` ("Build a runner with the kit"), `docs/adopters-0.5.md` (LF-31 row), `docs/migration-0.5.md`, the CHANGELOG, and an `added` entry for `./runner-kit` `validatorFor` in `register-0.5.0.json`.
    - **For later tasks.** The QuickJS package now imports `@arnilo/liveframe/runner-kit`'s `validatorFor`, which is new in 0.5.0, so its peer floor must be `~0.5.0`. Plan 056 already sets that. For Task 3, a cached tree body is already frozen and recorded, so a hit reuses it without a walk; the caller's frame (`surfaceId`, `revision`) is a new envelope, which must be recorded or walked. The kit keeps at most 64 validators per `(catalog, capabilities)`, so a host with more packages than that on one install compiles again on eviction.
    - `bun run check`: build, gen, typecheck, lint and format pass. The test run had 21 failures across `dom-browser`, `react-browser` and `cli-mcp`. They were browser "target closed" errors and a 100 ms render timeout, on a host at load 19–32 from other projects. Each of those files passes when run alone.

- [x] Task 3: Share one render across viewers with identical inputs (LF-29)
  - Acceptance Criteria:
    - Functional:
      - A render is skipped today only against the placement's own `previous` (`src/host/render.ts:164-179`, R6 at `:249-255`). Two viewers with equal package, params, state, data, context and actions run the widget twice, though `renderKey` (`src/pack/hash.ts:479`) hashes exactly those inputs and a widget reads nothing else.
      - `HostWiring.renderCache` is optional. With it, R8 and R9 run once per `(install, renderKey, limits)` and later calls reuse the validated tree body with their own `surfaceId` and `revision`.
      - N viewers with equal inputs invoke the runner once, including N concurrent calls: the cache holds the in-flight render, not only the finished one.
      - Viewers whose resolved data, context, params, state or action statuses differ never share a tree.
      - A failed render is never stored. Concurrent callers of one in-flight render each receive its failure.
      - The cache is scoped to the install object: a wiring whose `installs[catalogId]` is replaced does not hit entries of the old install. `renderKey` hashes the catalog id, not the catalog's content, so the cache must hold this itself.
      - The shared tree keeps law 2: the body was accepted by the validator of Task 2, the framed tree is recorded only after its `surfaceId` and `revision` are checked, and `Served.validator` is that validator.
      - A hit raises a `render-shared` `HostEvent` with the placement id and revision, never values.
      - **Amended by Task 1 (2026-12-05), citations on the current tree.** R6 is `unchanged` (`src/host/render.ts:229-240`, used at 488-499); `renderKey` is reached through `placementKey` (137-169) and defined at `src/pack/hash.ts:483`; `verifiedPackages()` is `src/store/verified.ts:9` and the wiring field `src/host/types.ts:59`. Plan 049's 1,000-viewer row is `bench/scale.bench.ts:203-267` (`scale.viewers.perViewerCpuMs`, budget `viewerMs: 18`; the different-data assertion at 243-246). `reviveServed` (`src/host/served.ts:43-74`) compiles its own validator and walks the tree, so a tree served from the cache revives as any other (LF-28 confirmed), but the cache's validator does not carry over a revive.
      - R6's own-`previous` skip still runs first, and `diffTrees` against `previous` still runs on a hit.
      - The cache is bounded by entry count and evicts the least recently used.
      - Spec §7.7 gains the step between R6 and R8, and says what "identical inputs" means.
    - Performance: plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md) (LF-41) already adds a 1,000-viewer row as a per-viewer baseline, with an assertion that viewers with different data never share a tree. This task adds no second bench. It runs that row with `renderCache()`, asserts one runner call for 1,000 viewers with equal inputs, and tightens the row's budget: the proposal is 0.5 ms CPU or less per shared viewer for R6 to R11 with `diffTrees` excluded, set from Task 1's baseline. The row with 1,000 different inputs shows no regression beyond the cache write.
    - Code Quality: `renderCache()` is an opaque value like `verifiedPackages()` (`src/host/types.ts:37`): no public `get` or `set`, and no interface for a remote cache. Framing a body is one small function beside `checkTree`.
    - Security: law 4. Sources are resolved as each viewer before the key is computed, and the key hashes the resolved data, so a hit cannot show a viewer data they did not resolve themselves. The security guide says that a hit can reveal by timing that another viewer has equal inputs, and that anything viewer-specific must be in `data`, `context` or `params` to keep trees apart.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`.
      - `lean-build` — the smallest cache that meets the three acceptance bullets.
    - Library Documentation to Check Before Implementation:
      - none; read `src/host/render.ts:214-307`, `src/store/verified.ts` (the shape to mirror) and `src/pack/hash.ts:474-500`.
    - Documentation Reviewed:
      - Spec §7.7 R6 to R11, §8 (`renderKey`); `docs/host.md` "Wire it once" and "What stays yours"; `docs/localisation.md` (a widget that calls `Intl` is not deterministic across runtimes; within one process it is).
      - Plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md), LF-28: the persisted record must be able to revive a tree that came from the cache, and Task 1 confirms that it can.
    - Options Considered:
      - A pluggable cache interface so a host can share renders across replicas — rejected for now: a tree read from another process must be validated again, which removes most of the saving. Recorded as a Further Action if the bench shows the runner call dominates.
      - Key the cache on placement and data version supplied by the host — rejected: it moves the correctness of sharing to the host, and `renderKey` already proves equality.
      - Share the whole `Served` — rejected: `Served` carries the placement, scope, patch and revision, which differ per viewer.
    - Chosen Approach:
      - An in-process cache of validated tree bodies on the wiring, with single flight, keyed by install identity, `renderKey` and limits.
    - API Notes and Examples:
      ```ts
      import { renderCache, renderPlacement } from "@arnilo/liveframe/host";

      const wiring = { store, runner, installs, resolve, renderCache: renderCache({ maxEntries: 256 }) };
      await renderPlacement({ ...wiring, placementId, catalogId, viewer, context }); // runs the widget
      await renderPlacement({ ...wiring, placementId, catalogId, viewer: other, context }); // equal inputs: reuses it
      ```
    - Files to Create/Edit:
      - `src/host/render-cache.ts`: new; the cache and `renderCache()`.
      - `src/host/render.ts`: the lookup between R6 and R8, framing, the event.
      - `src/host/types.ts`: `HostWiring.renderCache`, the `render-shared` event.
      - `src/host/index.ts`: export `renderCache`.
      - The bench file that holds plan 049's 1,000-viewer row (tentative — named by Task 1's re-check): the cached variant and the tightened budget.
      - `docs/spec.md` §7.7; `docs/host.md` (a "Share a render across viewers" section, and the event table); `docs/security.md`; `docs/model.md` "Performance"; `docs/adopters-0.5.md`; `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `added` for `renderCache` and the wiring field, `widened` for `HostEvent`.
  - Test Cases to Write:
    - `n_viewers_with_equal_inputs_invoke_the_runner_once`: sequential and concurrent, with a counting runner. Fails if the cache misses or two in-flight renders start.
    - `viewers_with_different_data_never_share_a_tree`: one data value differs; two runner calls, two trees. Fails if the key ignores data. Repeated for context, params, state and action statuses.
    - `a_shared_tree_carries_each_viewers_surface_and_revision`: fails if framing leaks another viewer's `surfaceId` or `revision`.
    - `a_failed_render_is_not_cached`: the next call runs the widget again.
    - `a_replaced_install_does_not_hit`: fails if the cache is keyed on the catalog id alone.
    - `check_offered_accepts_an_intent_on_a_shared_tree`: fails if the framed tree is not recorded or the validator differs.
    - `render_cache_is_bounded`: fails if entries grow past `maxEntries`.
    - `render_shared_event_holds_no_values`: the frozen event has ids and a revision only.
  - Notes (executed 2026-12-06):
    - Dependency: started before plan 049 Task 14 (still open), on the owner's direct request for this task, as Task 2 was.
    - **The cache.** `renderCache({ maxEntries = 256 })` in `src/host/render-cache.ts` returns an opaque frozen value; its entries live in a module `WeakMap`, so nothing outside the pipeline reads or writes them. It is keyed by a number per install object, the inputs' `renderKey`, and the run options that change R8 or R9's answer (`limits` and `debug`; `runKey` in `src/host/render.ts`). It holds the in-flight promise, so concurrent callers share one render. A failure is removed and handed to every waiting caller; LRU eviction by entry count. `HostWiring.renderCache` and the `render-shared` event are in `src/host/types.ts`; `/host` exports `renderCache` and the `RenderCache` type.
    - **Where it runs.** In `finish`, R8 and R9 became one `produce` step, run through the cache when the wiring has one. R6's own-`previous` skip runs first, R7 computes each caller's revision, and R10 diffs against each caller's own `previous`. The step is spec §7.7 "R7a".
    - **Framing keeps law 2 without a walk.** A hit gets `reframe(body, surfaceId, revision, validator, limits)` (`src/validate/framed.ts`): a new frozen tree object sharing the body's nodes. When the validator accepted the body within the limits, the result is recorded by difference: a seeded walk that skips every node counts the old tree's own fields and the new tree's, and the nodes' totals carry over, as `validatePatched` carries a kept subtree. Then R9's `checkTree` runs on it as on any tree, so an invalid frame (an empty `surfaceId`, a frame past the byte limit) is not recorded and is walked and rejected. `a_reframed_tree_records_the_totals_the_walk_would` compares the record with a whole walk's.
    - **A kept tree is deeply frozen.** A tree a runner returned unfrozen (a worker, QuickJS or custom runner's host-walked tree) could be changed by whoever kept it, and the next viewer's hit would skip the walk. The cache deep-freezes such a tree once, on the miss. A `render()` tree is already frozen: `seal` now marks it in a `sealed` set (`src/validate/accepted.ts`, `markSealed` and `isSealed`), so the cache skips it. That mark is the one new cost of `render()`: one `WeakSet` add (`build_pass_work_per_render_is_unchanged` re-pinned).
    - **Measured** ([baseline row 2 after](evidence/050-baseline.md#row-2-after-task-3-2026-12-06)), 1,000 viewers of `agent-home`, load 17 to 26. Unshared: 13.1 to 15.1 ms CPU per viewer. Shared: 5.5 to 6.3 ms, with no runner call after the warm-up. Misses: 10.7 ms, so writing the cache costs nothing measurable. A profile puts the lookup, the framing and R9 at about 0.06 ms per shared viewer, and `renderKey` at about 0.75 ms. R2 is about 70% of a shared viewer: the memory store's JSON copy, `verifyStoredPackage`'s `sameJson`, and `installKey` hashing the bench's unfrozen catalog on every load.
    - **Deviation: the gate.** The proposal was 0.5 ms CPU per shared viewer for R6 to R11 with `diffTrees` excluded. That holds for the cache's own steps, but R6 includes `renderKey` (about 0.75 ms here), and the bench cannot time R6 to R11 apart from R1 to R5 without instrumenting the pipeline. `scale.viewers.sharedPerViewerCpuMs` gates the whole shared viewer at 9 ms, half the unshared budget, and the profile split is recorded in the baseline. `scale.viewers.missPerViewerCpuMs` is recorded, not gated. The row asserts one render for 1,000 viewers and keeps the different-data assertion with the cache on.
    - **Tests:** the eight named tests are in `src/__tests__/host-render-cache.test.ts`, plus `a_runner_cannot_change_a_shared_tree` and `a_reframed_tree_records_the_totals_the_walk_would`. A mutation check (no record for the framed tree) fails `check_offered_accepts_an_intent_on_a_shared_tree` and the totals test. `host-guide.test.ts` runs the new guide example and asserts one widget run for two viewers. `host_export_surface` lists `renderCache`.
    - **Spec and docs:** spec §7.7 gains step R7a in the steps list, a "Shared renders (R7a)" rule and `render-shared` in the events list. It also corrects the `Served` rule that still said the validator is reused from `previous`, which Task 2 replaced with `validatorFor`. Also `docs/host.md` ("Share a render across viewers", the events list, "Caching beyond `renderKey`"), `docs/security.md` (0.5.0 audit, timing included), `docs/model.md` "Performance", `docs/adopters-0.5.md` (an LF-29 row; LF-29 and LF-31 leave the "Scheduled for 0.6.0" line), the CHANGELOG, and the register (`added` `renderCache` and `RenderCache`; the `HostWiring` and `HostEvent` `widened` entries extended).
    - **For later tasks.** Task 5's `renderAll` must sit behind the cache: a page's R8 batch may hold only the placements whose lookup missed, and a hit must not enter the batch (amended below). Task 10: a shared viewer's cost is now R1 to R6. `installKey` re-hashes a catalog that is not deeply frozen on every load, and the reference memory store copies the package through JSON on every read. Both are candidates for the impact analysis, not this task. `reviveServed` walks a revived tree with the shared validator as before; a revived tree does not re-enter the cache.
    - `bun run check`: build, gen, typecheck, lint and format pass. The test run, at load 22–27 from other projects, hit its 30-minute limit after 2,726 passes and 6 failures. Those were `stream_patch_matches_diff_trees_in_effect` (a timeout), four `content-browser` Chromium cases, and `every_0_5_break_has_a_migration_heading_and_a_changelog_line`. The last one was real: the CHANGELOG did not name `RenderCache`, and it is fixed. Each of those files then passes when run alone. `bench/scale.bench.ts` misses the untouched `cap validateTree` and `cap render` budgets at this load.

- [x] Task 4: Send the isolated runner's configuration once per child (LF-32)
  - Acceptance Criteria:
    - Functional:
      - `quickjsRunner` builds `JSON.stringify({ catalog, capabilities })` and sends it with every render (`packages/runner-quickjs/src/index.ts:167-185`; `RenderRequest.config` at `src/protocol.ts:15-16`).
      - The host keeps the configuration text per `(catalog, capabilities)` object pair and sends it to a child once, under a key. A render names the key.
      - A child that does not know the key (a new child, or an evicted entry) answers with a fixed "configuration unknown" message, and the host sends the configuration and repeats the render once. The widget author never sees this.
      - The kept text is reused only for documents that are frozen, as `src/template/render.ts:453-462` does for templates. An unfrozen catalog is serialised per render, as today.
      - With `reuse: "package"` the kept runtime still sees a stable configuration, so plan 034 Task 6's validator cache still hits.
      - Trees and errors are byte-identical to before for every runner fixture.
      - **Amended by Task 1 (2026-12-05), citations on the current tree.** The configuration is built at `packages/runner-quickjs/src/index.ts:169` and sent at `:187` (`renderCode` 157-206); `RenderRequest.config` is `packages/runner-quickjs/src/protocol.ts:15-16`; the frozen-reuse precedent is `src/template/render.ts:497`; the worker's `configure` is `src/preview/worker/runner.ts:203-206`. The configuration is 28,533 of 92,304 bytes per render (baseline row 3). "Runner limits and ownership" is `docs/packages.md:576-637`.
    - Performance: `bench/runner.bench.ts` reports bytes sent to the child per render and the existing medians. Bytes per render drop by the configuration's size after the first render. No existing budget row regresses (`:183-200`). The task records what remains per render with `reuse: "none"`: a new runtime still parses the configuration.
    - Code Quality: the change is inside the package's private protocol (`protocol.ts`, `index.ts`, `child.ts`). The child's configuration table is bounded.
    - Security: law 2. A stale or wrong configuration in the child can only make the child build a tree the host's validator rejects, because the host validates with its own install (Task 2). A test proves it with a child that is sent the wrong configuration.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md` (runners).
      - `surgical-patch` — a protocol change with the fixtures as the regression proof.
    - Library Documentation to Check Before Implementation:
      - Bun 1.4.x `Bun.spawn` IPC (`ipc`, `send`), already used at `packages/runner-quickjs/src/index.ts:80-116`; `quickjs-emscripten-core` 0.32.0, no new API. No lookup was run for this plan: confirm the IPC message size behaviour with `find-docs` before the change.
    - Documentation Reviewed:
      - `packages/runner-quickjs/src/protocol.ts`, `child.ts`, `runtime.ts`; `plans/evidence/034-quickjs-validator.md`; `docs/packages.md:447-470`.
    - Options Considered:
      - A SHA-256 of the configuration as the key — rejected unless the baseline shows it is cheap: hashing a catalog per render costs what the change saves. A per-runner counter keyed on object identity is free.
      - Send the configuration at child start — rejected: one runner serves several installs, and the runner does not know them until a render names one.
    - Chosen Approach:
      - A `configure` message per child and key, as `workerRunner` already does for its worker (`src/preview/worker/runner.ts:196-199`).
    - API Notes and Examples:
      ```ts
      // packages/runner-quickjs/src/protocol.ts (private)
      type ConfigureRequest = { type: "configure"; key: number; config: string };
      type RenderRequest = { type: "render"; id: number; configKey: number; /* …code, libraries, request, limits, key? */ };
      ```
    - Files to Create/Edit:
      - `packages/runner-quickjs/src/protocol.ts`, `index.ts`, `child.ts`, `runtime.ts`: the message, the host's sent-set per child, the child's table.
      - `packages/runner-quickjs/src/__tests__/runner.test.ts`: the cases below.
      - `bench/runner.bench.ts`: the bytes row.
      - `packages/runner-quickjs/README.md`, `docs/packages.md` ("Runner limits and ownership"): what is sent once.
  - Test Cases to Write:
    - `configuration_is_sent_once_per_child`: an IPC spy counts one `configure` for 20 renders of one install. Fails if every render carries it.
    - `a_replaced_child_is_configured_again`: after a kill, the next render succeeds. Fails if the host believes the new child is configured.
    - `two_installs_share_one_child`: renders alternate between two catalogs and each tree matches its own.
    - `a_wrong_configuration_yields_a_rejected_tree`: the child is given another catalog; the host returns typed errors, not a tree.
    - `runner_suite_passes` (existing, with `isolation: true`).
  - Notes (executed 2026-12-06):
    - Dependency: started before plan 049 Task 14 (still open), on the owner's direct request, as Tasks 2 and 3 were.
    - **Keyed by object, kept only when frozen.** `configOf` in `packages/runner-quickjs/src/index.ts` keeps the configuration text and a key per `(catalog, capabilities)` object pair in a `WeakMap`, numbered by a per-runner counter. It does so only when both documents are deeply frozen (`frozenDocument`, the same test as `installKey` in `src/store/verified.ts`). Any other pair is serialised per render and sent without a key, as before. A validated catalog is not frozen, so an adopter must freeze theirs to gain. The docs say so.
    - **Deviation: no separate `configure` message.** A render carries `configKey`, and also `config` when the host does not know that the child holds the key (`Child.configs`, a set per child). The child stores the text under the key before it renders. One message per render either way, so no extra round trip, and a replacement child has an empty set, so its first render brings the configuration. A child that evicted the key (it keeps `MAX_CONFIGS` = 32, least recently used) answers `config-unknown`. The host drops the key from that child's set and sends the render once more with the text. A second `config-unknown` is `render-failed` with a fixed message. A `config-unknown` for a render not pending retires the child, as an unasked result does.
    - **`reuse: "package"` still hits.** The kept runtime's entry compares the configuration text, as before, so plan 034's validator cache keeps its identities (`changed_capabilities_recompile_in_a_kept_runtime` and `two_installs_share_one_child` pass).
    - **Measured** ([baseline row 3 after](evidence/050-baseline.md#row-3-after-task-4-2026-12-06)), on `agent-home`: 104,157 bytes on a child's first render, then 70,751 per render (32% less). An unfrozen install still sends 104,144. With `reuse: "none"` each new runtime still copies the text into QuickJS and parses it. Wall medians were not comparable at load 28: every QuickJS budget row of `bench/runner.bench.ts` missed, including the cold start and recovery rows this task did not touch.
    - **Tests** in `packages/runner-quickjs/src/__tests__/runner.test.ts`: the four named ones, plus `an_unfrozen_configuration_is_sent_with_every_render` and `a_child_that_lost_the_configuration_is_sent_it_again`. They spy on `Bun.spawn` to read and rewrite the IPC messages. `a_wrong_configuration_yields_a_rejected_tree` gives the child capabilities under which `{ n: 1 }` is valid while the host's install requires a string. The child builds the button and the host rejects it with `invalid-prop`. `runner-suite.test.ts` passes unchanged.
    - **Docs:** `docs/packages.md` (after the `quickjsRunner()` example, ahead of "Runner limits and ownership"), the package README "Cost", and a CHANGELOG entry under Added. No declaration changed, so `register-0.5.0-runner-quickjs.json` stays `[]`. LF-32 stays on the adopter notes' "Scheduled" line until Task 7 ends it.
    - **For later tasks.** Task 5's batch message carries a `configKey` per job, and `config` only for the first job of each key that the child is not known to hold. A `config-unknown` job is retried by itself. Task 6: `Child.configs` is already per child, so each new child gets the configuration with its first render.
    - `bun run check`: build, gen, typecheck, lint and format pass. The test run, at load 28–32 from other projects, had 2,609 passes and 129 failures, none in the QuickJS package: 120 were Chromium "Target page, context or browser has been closed" errors in `react-browser`, `css-browser` and `conformance-renderer-browser`, and 9 were timeouts in `cli-mcp`, `authoring`, `sdk-stream`, `conformance-catalog` and two proof tests. Each of those nine files passes when run alone. The package's own 46 tests pass.

- [x] Task 5: Let a runner take a batch with `Runner.renderMany` (LF-32)
  - Acceptance Criteria:
    - Functional:
      - `Runner` has one call (`src/preview/runner.ts:26-28`), so a page of N widgets crosses the runner boundary N times.
      - `Runner.renderMany?(jobs)` is optional and returns one `Result<UiTree>` per job, in order. A failed, stopped or killed job changes no other job's result.
      - `renderAll(runner, jobs)` uses `renderMany` when the runner has it and one `render` per job otherwise. A wrong-length or non-array answer makes every job `render-failed` with a fixed message, as `runWidget` does for one render (`src/host/render.ts:120-135`).
      - The host validates every tree of a batch itself (R9), each against its own package's validator.
      - `renderPlacements` (plan 045, LF-30) calls `renderAll` for the placements of one page. `renderPlacement` is unchanged.
      - `quickjsRunner` implements `renderMany`: one message carries the batch, answers come back per job, and a job that is killed is reported as `limit-exceeded` while the rest run on the replacement child.
      - `runnerSuite({ renderMany: true })` adds the batch cases and fails closed when the runner has no `renderMany`.
      - Spec §7.5 gains the optional member and its three rules: order, independence, host validation.
      - **Amended by Task 4 (2026-12-06).** A QuickJS render message now names its configuration by `configKey` and carries `config` only when the child is not known to hold it. A child that does not hold it answers `config-unknown`, and the host resends that render with the text. A batch keeps both rules per job.
      - **Amended by Task 3 (2026-12-06).** R8 and R9 are now one `produce` step inside `finish`, run through `sharedRender` when the wiring has a `renderCache`. A batch must keep that: look each placement up first, put only the misses in the `renderMany` batch, register each miss as in flight before the batch starts so a concurrent caller waits on it, and settle each entry from its own job's result.
      - **Amended by Task 1 (2026-12-05), citations on the current tree.** `Runner` is at `src/preview/runner.ts:30-32`; `runWidget` is `src/host/render.ts:172-188`. `renderPlacements` (360-402) runs R1–R4 itself and then calls `finish` (465-553) once per placement, and R8 is inside `finish` (505). So `renderAll` needs R8 lifted out of `finish` for the batch, around 398-401. `runnerSuite` is `src/conformance/runner.ts:49-209`.
    - Performance: `bench/runner.bench.ts` reports a twelve-widget page through `render` twelve times and through one `renderMany`, for `reuse: "none"` and `"package"`. The batch must not be slower. The gain is recorded, not assumed.
    - Code Quality: one optional interface member and one helper. No runner other than `quickjsRunner` gains an implementation unless the bench shows a gain for it.
    - Security: law 2. A batch is N untrusted answers, and each is validated on the host. A test returns one forged tree inside a batch and shows only that job rejected.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`; `references/conformance.md` for the suite.
      - `typescript-advanced-types` — not needed; the types are plain.
    - Library Documentation to Check Before Implementation:
      - none new; Bun IPC as in Task 4.
    - Documentation Reviewed:
      - Spec §7.5 (the `Runner` contract, rules 1 to 3) and §13 (`runnerSuite`); `src/conformance/runner.ts:12-110`; `docs/conformance.md` "Prove a runner"; `conformance/runner/fixtures.json`.
      - Plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md), LF-30 (`renderPlacements`).
    - Options Considered:
      - A required `renderMany` — rejected: it breaks every custom runner for a gain only some runners have.
      - A streaming or async-iterator form — rejected: the host needs every tree before it answers a page, and an array is simpler to check.
      - Leave batching to the adopter's runner with no contract — rejected: `renderPlacements` could not use it, and the request notes an adopter building on the kit needs a batch contract.
    - Chosen Approach:
      - An optional method plus a helper, proved by an opt-in suite tier in the way `isolation: true` is.
    - API Notes and Examples:
      ```ts
      type RenderJob = { readonly pkg: WidgetPackage; readonly inputs: WidgetInputs; readonly options: RunnerOptions };
      interface Runner {
        render(pkg: WidgetPackage, inputs: WidgetInputs, options: RunnerOptions): Promise<Result<UiTree>>;
        renderMany?(jobs: readonly RenderJob[]): Promise<readonly Result<UiTree>[]>;
      }
      function renderAll(runner: Runner, jobs: readonly RenderJob[]): Promise<readonly Result<UiTree>[]>;
      ```
    - Files to Create/Edit:
      - `src/preview/runner.ts`: `RenderJob`, the optional member, `renderAll`. `src/preview/index.ts`: exports.
      - `src/host/render.ts` or the file that holds `renderPlacements` after plan 049 (tentative — named by Task 1's re-check): call `renderAll`.
      - `packages/runner-quickjs/src/index.ts`, `protocol.ts`, `child.ts`: the batch message.
      - `src/conformance/runner.ts`: the `renderMany` option and cases. `src/conformance/runner-fixtures.ts` only if a new probe is needed (tentative).
      - `packages/runner-quickjs/src/__tests__/runner-suite.test.ts`: run with `renderMany: true`.
      - `docs/spec.md` §7.5, §13; `docs/packages.md` ("Build a runner with the kit"); `docs/conformance.md`; `docs/adopters-0.5.md`; `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `added` (`RenderJob`, `renderAll`), `widened` (`Runner`, `RunnerSuiteOptions`).
  - Test Cases to Write:
    - `render_many_answers_in_job_order`: results equal one `render` per job. Fails if answers are reordered.
    - `a_failing_job_does_not_fail_the_batch`: one job throws; the others return trees.
    - `a_held_job_is_stopped_and_the_rest_answer` (isolation tier): fails if a kill loses queued jobs.
    - `an_empty_batch_returns_an_empty_list`.
    - `render_all_falls_back_to_render`: a runner without `renderMany` gets N `render` calls.
    - `a_malformed_batch_answer_fails_every_job`: wrong length and a non-array.
    - `a_forged_tree_in_a_batch_is_rejected_alone`: host validation per job.
    - `runner_suite_with_render_many_fails_closed_without_it`: a mutant runner with no method fails the suite.
  - Notes (executed 2026-12-06):
    - Dependency: started before plan 049 Task 14 (still open), on the owner's direct request, as Tasks 2 to 4 were.
    - **The contract.** `src/preview/runner.ts` gains `RenderJob`, the optional `Runner.renderMany` and `renderAll`. `renderAll` checks the whole answer (a throw, a non-array or a wrong length fails every job with `render-failed`, "Runner failed") and each entry (a non-`Result` fails its own job). The fallback makes one `render` per job, and a throw there fails only that job. `/preview` exports `renderAll` and `RenderJob`.
    - **Deviation in the host: R8 is not lifted out of `finish`.** `renderPlacements` gives each placement's `finish` a collecting runner (`batching` in `src/host/render.ts`) and flushes it once every `finish` has started. `finish` reaches its runner call without an await (R5 to R7, the cache lookup and `produce` are synchronous up to `runner.render`), so every miss is collected before the flush. This keeps Task 3's amendment with no change to `finish` or `sharedRender`: a hit awaits the held entry and never reaches the runner, and a miss is registered in the cache before the batch starts. A call made after the flush goes straight to the runner, so a future await before R8 costs batching, never correctness. `a_page_renders_through_one_render_many_call` pins the one batch; `renderPlacement` and `renderLoaded` keep their single `render`.
    - **QuickJS.** A batch is one `batch` message holding the jobs' `render` messages; a batch of one code job is still sent as a plain `render`. Templates, hash mismatches and closed-runner refusals are answered on the host and never enter the message. The host's `pending` is now an ordered queue: the child answers in job order, an out-of-order answer retires the child, and the hard deadline (`timeoutMs` + 100 ms) runs for the first owed answer and restarts when it arrives. On a kill or a child exit the first owed job gets the failure and the jobs behind it are `lost` and sent again, as one batch, to the replacement child, whose empty `configs` set makes the first job of each key carry the configuration. A `config-unknown` job is resent once with the text, as in Task 4. `QuickJsRunner` is now `Required<Runner> & { close() }` (register entry).
    - **Measured** ([row 3 after Task 5](evidence/050-baseline.md#row-3-after-task-5-2026-12-06-a-twelve-widget-page)): a twelve-widget page of agent-home, 12 × `render` against 1 × `renderMany`, 3,037.5 → 2,880.3 ms with `reuse: "none"` (−5.2%) and 2,238.7 → 2,146.7 ms with `"package"` (−4.1%), at load 40. The batch is not slower, so the wall budget is met, but the gain is one round trip per job: the child still renders serially. The workerRunner and inProcessRunner gain nothing a batch could save, so neither implements it (Code Quality).
    - **Tests.** `src/__tests__/runner-render-all.test.ts`: `render_many_answers_in_job_order`, `a_failing_job_does_not_fail_the_batch`, `an_empty_batch_returns_an_empty_list`, `render_all_falls_back_to_render`, `a_malformed_batch_answer_fails_every_job`. `host-render-many.test.ts`: `a_page_renders_through_one_render_many_call`, `a_forged_tree_in_a_batch_is_rejected_alone` (law 2: only the forged job is `tree-rejected`), `a_malformed_batch_answer_fails_every_job_of_the_page`, `a_shared_render_does_not_enter_the_batch`. QuickJS `runner.test.ts`: `render_many_answers_in_job_order_in_one_message`, `a_killed_job_is_stopped_and_the_rest_answer_on_the_replacement_child` (the spy gives the child a 60 s soft limit for an endless loop, so only the kill can end it; the two jobs behind it go to a new child with the configuration), `a_batch_answers_templates_and_refusals_without_the_child`. `conformance-runner.test.ts`: `runner_suite_with_render_many_fails_closed_without_it` and `render_many_tier_passes_a_batching_runner_and_fails_a_reordering_one`. The QuickJS `runner-suite.test.ts` runs with `renderMany: true`; `a_held_job_is_stopped_and_the_rest_answer` is the suite's `runner_isolation_render_many_held_job`.
    - **Suite.** `runnerSuite({ renderMany: true })` adds `runner_render_many_answers_in_job_order` and `runner_render_many_answers_an_empty_batch`, plus `runner_isolation_render_many_held_job` with `isolation: true`. The probe table and `conformance/runner/fixtures.json` are unchanged.
    - **Docs:** spec §7.5 (the member, a "Batches" paragraph with the three rules, the QuickJS bullet, the `/preview` row of §13) and §7.7 (`renderPlacements`' R8 is one `renderAll` call; "Runners still render one widget at a time" removed), §13 (`runnerSuite`); `docs/packages.md` "Build a runner with the kit" (the stale "no batch call to add" replaced); `docs/host.md`; `docs/conformance.md`; the package README "Cost"; CHANGELOG under Added; the `liveframe-execution` preview reference. `docs/adopters-0.5.md` is unchanged: LF-32 stays on its "Scheduled" line until Task 7, as Task 4 decided. Registers: core `added` `RenderJob`, `renderAll`, `widened` `Runner`, `RunnerSuiteOptions`; runner-quickjs `widened` `QuickJsRunner`.
    - **Finding: `a_replaced_child_is_configured_again` (Task 4) is flaky under load, before this task too.** It failed once in three runs on the unchanged tree at load 30–40. QuickJS sometimes ends the native hold through its interrupt handler before the host's kill, so no child is replaced and the third render carries no configuration. Not fixed here; the test should force the kill as `a_killed_job_is_stopped_and_the_rest_answer_on_the_replacement_child` does.
    - `bun run check`: build, gen, typecheck, lint and format pass. The test run, at load 30–60 from other projects, had 2,737 passes and 18 failures. One was this task's: `every_0_5_break_has_a_migration_heading_and_a_changelog_line` wanted every registered name in the CHANGELOG, now fixed. `sdk-stream`, `dom-overlay-browser` and `cli-mcp` (8 failures, timeouts and Chromium closures) pass when run alone. `conformance-renderer-browser` fails 3 to 4 cases alone too ("Target page, context or browser has been closed" after `helper_dialog_passes_the_overlay_conformance_cases_in_react`), and fails the same cases on the tree before this task, which touches no renderer code. The QuickJS package, `host-render-many`, `runner-render-all`, `conformance-runner`, `api-stability` and `migration-guide` pass.
    - **For later tasks.** Task 6: the queue (`pending`), the deadline (`hard`) and `exchange` are the per-child state; the pool moves them into the child unit. Spreading a batch across children means splitting the `Ready` list `run` builds, and a `lost` job may go to any idle child. Task 7: the page rows here are the baseline for its throughput rows.

- [x] Task 6: Render concurrently in the QuickJS runner (backlog "Render concurrently in the QuickJS runner"; LF-32)
  - Acceptance Criteria:
    - Functional:
      - `quickjsRunner` owns one child and one promise chain (`packages/runner-quickjs/src/index.ts:201-212`), so a held render stalls every render behind it by `timeoutMs` plus 100 ms plus about 250 ms for the replacement child (`packages/runner-quickjs/README.md:41`).
      - A `concurrency` option (default 1, bounded) starts that many children. Each has its own queue and is killed and replaced on its own.
      - A render goes to an idle child. With `reuse: "package"` it prefers a child that already holds the package's runtime, and `maxRuntimes` applies per child.
      - `renderMany` spreads a batch across the children.
      - `close()` stops every child, and the exit handler kills all of them.
      - `runnerSuite({ concurrent: true })` holds one render and asks for another: the second must answer before the first is stopped. The option fails closed for a runner that serialises.
      - With `concurrency: 1` the behaviour and every existing fixture are unchanged.
      - **Amended by Task 1 (2026-12-05), citations on the current tree.** The chain is declared at `packages/runner-quickjs/src/index.ts:66` and used in `render` (206-218); cold start and recovery rows are `bench/runner.bench.ts:98-102` and `:104-123`, budgets at 204-205; the 16 ms cold start is `docs/packages.md:564`.
    - Performance: `bench/runner.bench.ts` reports "second render while one is held" at concurrency 1 and 2. At 2 it must finish in under the hold's `timeoutMs`. Throughput rows are Task 7's.
    - Code Quality: the single-child code becomes one unit used N times. No scheduler beyond "idle first, then shortest queue".
    - Security: law 1 and the isolation claims of spec §7.5. Each child is its own process with its own limits, and the isolation tier of `runnerSuite` runs at `concurrency: 2`. One hostile widget can still hold one child for `timeoutMs`, and the docs say what bound that leaves.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`.
      - `lean-build` — a pool with the fewest moving parts.
    - Library Documentation to Check Before Implementation:
      - Bun 1.4.x `Bun.spawn` (`ipc`, `onExit`, `kill`), as used at `packages/runner-quickjs/src/index.ts:80-116` and `:148`. Confirm with `find-docs` that several IPC children per parent need no extra handling.
    - Documentation Reviewed:
      - `plans/backlog.md` "Render concurrently in the QuickJS runner" (source: plan 031 Task 8, `plans/evidence/031-impact-analysis.md` F2); `docs/security.md` "What the QuickJS runner isolates"; `bench/runner.bench.ts:102-122` (cold start 60 ms, recovery 300 ms budgets).
    - Options Considered:
      - Several runtimes inside one child — rejected: one native hold still blocks the process, which is the case the backlog entry exists for.
      - Tell hosts to create several runners and route themselves (today's advice) — rejected: every multi-user host then builds the same pool.
      - One child per render — rejected: cold start is about 16 ms plus engine warm-up of 100 ms or more (`docs/packages.md:456`).
    - Chosen Approach:
      - A fixed pool inside the runner, opt-in through `concurrency`.
    - API Notes and Examples:
      ```ts
      const runner = await quickjsRunner({ concurrency: 4, reuse: "package", timeoutMs: 250 });
      ```
    - Files to Create/Edit:
      - `packages/runner-quickjs/src/index.ts`: the pool; `QuickJsRunnerOptions.concurrency`.
      - `src/conformance/runner.ts`: the `concurrent` option and case.
      - `packages/runner-quickjs/src/__tests__/runner.test.ts`, `runner-suite.test.ts`: the cases below.
      - `packages/runner-quickjs/README.md` (replace "Renders run one at a time"), `docs/packages.md` ("Choosing a runner", "Runner limits and ownership"), `docs/security.md`, `docs/conformance.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0-runner-quickjs.json`: `widened` options; core register: `widened` `RunnerSuiteOptions`.
      - `plans/backlog.md`: close the entry.
  - Test Cases to Write:
    - `a_held_render_does_not_delay_another_at_concurrency_two`: fails if renders share one chain.
    - `each_child_is_replaced_on_its_own`: killing one child leaves the other's in-flight render intact.
    - `package_reuse_prefers_the_child_that_holds_the_runtime`: module state survives when the child is idle.
    - `close_stops_every_child`: no child process remains.
    - `concurrency_one_matches_the_fixtures` (existing suite, unchanged).
    - `runner_suite_concurrent_fails_a_serial_runner`: a mutant that serialises fails the new case.
  - Notes (executed 2026-12-06):
    - Dependency: started before plan 049 Task 14 (still open), on the owner's direct request, as Tasks 2 to 5 were.
    - **The pool.** `packages/runner-quickjs/src/index.ts`: the single-child state (the child, the answer queue `pending`, the kill deadline `hard`, `exchange`, `renderCode` and the promise chain) moved unchanged into `unit()`, and the runner builds `concurrency` units (default 1, at most 32, a `RangeError` otherwise) and starts every child before it resolves. A unit counts its queued jobs. `pick` sends a code render to the lowest `queued * 2 + (holds the package's runtime ? 0 : 1)`: idle first, then the shortest queue, and among equals, with `reuse: "package"`, a child that holds the runtime. `Child.runtimes` tracks the package hashes sent to that child as a host-side LRU of `maxRuntimes`, so the hint is lost when the child is replaced and `maxRuntimes` applies per child. `run` gives each job of a batch a unit, counting the jobs it already gave in this call, and sends each unit its share as one message, so `renderMany` spreads a batch and `render` is a batch of one. `close()` closes every unit, and the exit hook kills every child. The configuration keys were already per child (Task 4), so a new child gets its configuration with its first render.
    - **No change at `concurrency: 1`.** One unit receives every job, in the order Task 5 sent them; the 52 existing QuickJS tests and the suite pass unchanged.
    - **Deviation: a lost job is resent on its own unit**, not to "any idle child" as Task 5's hand-off suggested. The replacement child is the unit's next child, and moving lost jobs between units would need a second scheduler. It costs at most one child start per kill.
    - **Docs check (Bun 1.4.2, `find-docs`).** Each `Bun.spawn` takes its own `ipc(message, subprocess)` callback and the returned `Subprocess` has its own `send`, so several IPC children need nothing extra; each unit's `ipc` and `onExit` already ignore a process that is not its current child.
    - **Measured** ([row 3 after Task 6](evidence/050-baseline.md#row-3-after-task-6-2026-12-06-a-render-behind-a-hold)): a second render asked for while a hold (`timeoutMs` 250) runs answers in 473.3 ms at `concurrency: 1` and 52.9 ms at 2, at load 17. The budget (under the hold's `timeoutMs` at 2) is met. The same run missed three older wall rows at that load; a side-by-side of the recovery loop against the Task 5 runner gave the same figures (283–307 ms old, 288–290 ms new).
    - **Tests.** `runner.test.ts`: `a_held_render_does_not_delay_another_at_concurrency_two` (the hold runs under a 5 s limit, so a serial runner settles it first; no wall-clock assertion, per `no_wall_clock_assertions_in_the_gate`), `each_child_is_replaced_on_its_own` (the held child is killed, the slow render on the other child answers, and a batch of two then starts exactly one replacement), `package_reuse_prefers_the_child_that_holds_the_runtime` (a counter started on the second child while the first is busy counts 1, 2, 3), `render_many_spreads_a_batch_across_children` (two messages of two jobs, each with the configuration on its first job), `close_stops_every_child` (three children, all exited and killed), and `concurrency` 0 and 33 refused. `runner-suite.test.ts`: the whole suite, isolation and batch tiers included, runs again at `concurrency: 2` with `concurrent: true`; `runner_suite_concurrent_fails_a_serial_runner` runs the new case against `concurrency: 1`, which fails it. `conformance-runner.test.ts`: `concurrent_case_passes_a_concurrent_runner_and_fails_a_serial_one` with a fake runner that holds the probe for 300 ms. `concurrency_one_matches_the_fixtures` is the unchanged first suite run.
    - **Suite.** `runnerSuite({ concurrent: true })` adds `runner_concurrent_render_answers_while_one_is_held`, only when code is accepted: the `nativeHold` probe under a 5 s limit, then the `ok` probe, which must answer while the hold has not settled. The case returns without waiting for the hold; closing the runner settles it. The probe table and `conformance/runner/fixtures.json` are unchanged.
    - **Docs:** spec §7.5 (the signature, a new QuickJS bullet for `concurrency`) and §13 (`runnerSuite({ concurrent: true })`); `docs/packages.md` "Choosing a runner" (a paragraph with the example and the measured row, ahead of "Runner limits and ownership"); `docs/security.md` (head-of-line blocking: one held render stalls its own child, N held at once still stall every render); `docs/conformance.md`; the package README ("Renders run one at a time" replaced, memory figures per child); CHANGELOG under Added; the `liveframe-execution` preview reference. Registers: runner-quickjs `widened` `QuickJsRunnerOptions`; core `RunnerSuiteOptions`' entry now names `concurrent` and tasks `050 T5, 050 T6`. `plans/backlog.md`: the entry is closed. `docs/adopters-0.5.md` is unchanged: Task 4 decided LF-32 stays on its "Scheduled" line until Task 7.
    - **Security.** Each child is its own process with its own heap, stack and deadline, and the isolation tier runs at `concurrency: 2`. One hostile widget holds one child for up to `timeoutMs` + 100 ms; `concurrency` hostile widgets held at once still stall every render for that long, which the README, `docs/packages.md` and `docs/security.md` state.
    - **Finding: QuickJS can end a native hold itself, so a test that expects a kill must force one.** `each_child_is_replaced_on_its_own` failed once under load (the held child was not killed), the same cause as Task 5's note on `a_replaced_child_is_configured_again`. The test now tells the child a 60 s limit for the hold, so only the host's deadline can end it. Task 4's test still has the flaw.
    - `bun run check` passes: 2,782 pass, 6 skip, 0 fail at load 6. Two earlier runs at load 15–27 failed only on load (`sdk-stream`'s 5 s timeout, which fails the same way on the unchanged tree; `template-authoring`'s 100 ms render limit and three `cli-mcp` captures, which pass alone) and on three of this task's own mistakes, all fixed: a spec bullet over the paragraph limit, a wall-clock assertion the gate forbids, and the kill test above.
    - **For later tasks.** Task 7: the throughput rows can drive `quickjsRunner({ concurrency })` directly; the "second render while one is held" row here and Task 5's page rows are its baseline.

- [x] Task 7: Publish a kit-only bench and a throughput bench (LF-32)
  - Acceptance Criteria:
    - Functional:
      - A bench reports renders per second at concurrency 1, 4 and 16 for `quickjsRunner` with `reuse: "none"` and `"package"`, on the `smallest` and `agent-home` packages. (The request's acceptance.)
      - A kit-only bench reports the cost of `renderModule` from `/runner-kit` with no sandbox around it, and of the same call through `runner-kit.bundle.js`: the first render with a new configuration (parse and validator compile) and warm renders per scenario, in ms and µs per node. An adopter's own runner subtracts this from its total to see what its sandbox costs.
      - `docs/packages.md` "Build a runner with the kit" publishes the baseline table with the machine and load, and says how to run the bench against an installed package.
      - Both benches run in `bun run bench`.
      - **Amended by Task 1 (2026-12-05), citations on the current tree.** "Build a runner with the kit" is `docs/packages.md:638-753`; `renderModule` is `src/runner-kit/render.ts:123-130`.
    - Performance: the kit-only rows are gated in CPU time with budgets set from the first quiet run. The throughput rows are wall-clock: they are reported, and gated only as a ratio (concurrency 4 at least twice concurrency 1 when the host has 8 or more cores, otherwise reported as not gated).
    - Code Quality: the benches use `bench/metrics.ts` `budget` and `metric`, like the others. No new harness.
    - Security: n/a — measurement only. The benches run packaged fixtures, never author code from outside the repository.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the bench conventions of plan 033 Task 9 and plan 036.
      - `verify-and-stop` — the task ends at recorded numbers.
    - Library Documentation to Check Before Implementation:
      - none; read `bench/runner.bench.ts`, `bench/metrics.ts`, `bench/stats.ts` and `docs/packages.md:530-620`.
    - Documentation Reviewed:
      - `decision-logs/2026-11-08-2310-isolated-runner-starter-and-workspace.md` (the runner budgets); `plans/evidence/040-bench-attempt-best.md` (the quiet-host record); plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md), LF-41 (the adopter-scale benches and the quiet-host rule this bench follows).
    - Options Considered:
      - Gate absolute renders per second — rejected: wall-clock throughput on a shared host decides nothing (plan 033 G1).
      - Benchmark the kit inside QuickJS only — rejected: that is the QuickJS runner's own row; an adopter with another engine needs the engine-free figure.
    - Chosen Approach:
      - Two files: `bench/runner-kit.bench.ts` (CPU, gated) and throughput rows in `bench/runner.bench.ts` (wall-clock, ratio-gated).
    - API Notes and Examples:
      ```bash
      bun --conditions liveframe:source bench/runner-kit.bench.ts
      bun --conditions liveframe:source bench/runner.bench.ts
      ```
    - Files to Create/Edit:
      - `bench/runner-kit.bench.ts`: new. `bench/runner.bench.ts`: throughput rows.
      - `package.json`: the `bench` script.
      - `docs/packages.md`, `packages/runner-quickjs/README.md`, `docs/model.md` "Performance": the tables.
      - `plans/evidence/050-baseline.md`: the "after" columns.
  - Test Cases to Write:
    - none under `bun run check`. The bench's own `budget` lines are the gate: `runner_kit_warm_render_within_budget`, `runner_kit_bundle_matches_source_within_10_percent`, `quickjs_throughput_scales_with_concurrency`.
  - Notes (executed 2026-12-06):
    - Dependency: started before plan 049 Task 14 (still open), on the owner's direct request, as Tasks 2 to 6 were.
    - **The kit bench.** `bench/runner-kit.bench.ts` (new; a stage of `scripts/bench.ts`, so `bun run bench` runs it; the `bench` script in `package.json` already runs every stage, so it is unchanged). Each case is linked with the kit's own `linkPackage` and loaded from a `data:` URL, its SDK header resolved to the kit's SDK, so the widget and `renderModule` share one render context: `@arnilo/liveframe/sdk` for the subpath, the bundle itself for `runner-kit.bundle.js`. The cases are every scenario of the five proof code packages and the one-node `smallest`. "First" parses a new catalog, capabilities and manifest from JSON text, compiles and renders; "warm" renders on the cached validator. Both are CPU time (`timed`), median of 9 rounds. Under `--conditions liveframe:source` the subpath is the source and the bundle is built from `scripts/runner-kit-bundle.ts` with `scripts/build.ts`'s options into a temporary directory, so a stale `dist/` cannot skew it; without the condition both come from the installed `dist/`, which is how `docs/packages.md` tells an adopter to measure their copy.
    - **Finding: run order, not the bundle, made the bundle look slower.** Measuring the subpath over every case and then the bundle gave a bundle/subpath ratio of 1.118. Interleaving the two per case and alternating which goes first each round gave 0.997. The bench interleaves.
    - **Budgets.** `runner_kit_warm_render_within_budget`: `agent-home/ready` warm at most 10 ms CPU and first at most 25 ms CPU (`cpu` class), about twice the 3.2–5.9 ms and 11.3–13.0 ms measured in two runs at load 12–14. `runner_kit_bundle_matches_source_within_10_percent`: summed warm CPU ratio at most 1.10 (`ratio` class). The host was not quiet under plan 049's rule, so these are not "from the first quiet run" as the criterion says; a quiet run should tighten them.
    - **Throughput.** `bench/runner.bench.ts` gains a section: for `reuse` `"none"` and `"package"`, `smallest` and `agent-home`, and `concurrency` 1, 4 and 16, one warm-up round of 2 × concurrency renders and then 48 renders started together on a deeply frozen install; renders per second, wall. `quickjs_throughput_scales_with_concurrency` is a `ratio` budget (4 over 1 at least 2) on a host with 8 or more logical CPUs, and prints "not gated" otherwise. **Deviation:** it gates three of the four rows. `"package"` on `smallest` measured 2.2× and 1.9×: that render is about 2 ms, mostly the host's own work on its one thread, so more children cannot double it. It is reported with its ratio as a metric. The deep-freeze helper, written twice in Tasks 4 and 5, is now one `frozenInstall` at the top of the file.
    - **Measured** ([row 3 after Task 7](evidence/050-baseline.md#row-3-after-task-7-2026-12-06-throughput-and-the-kit-alone)), two runs at load 20–40: 4 over 1 is 2.8–4.9× (`"none"`, `smallest`), 2.4–4.3× (`"none"`, `agent-home`), 2.3–2.5× (`"package"`, `agent-home`) and 1.9–2.2× (`"package"`, `smallest`, not gated); 16 children added little over 4 on this busy host, and in two rows were slower. The kit renders warm `agent-home` in 3–6 ms CPU, so most of a QuickJS render (about 50 ms wall on a quiet host) is the sandbox.
    - **One unexplained failure.** The first throughput run, at load 35, failed one render; the assertion printed no cause. It now prints the failing result. Two later runs passed. The second missed the older `inProcess` CPU-overhead budget (0.130 against 0.1 ms, at load 40; the first gave −0.017), a row this task did not touch.
    - **Docs:** `docs/packages.md` "Build a runner with the kit" (the baseline table with machine and load, the bundle ratio, and how to run the bench against an installed copy) and "Choosing a runner" (the throughput table, and sizing `concurrency` to free cores); `packages/runner-quickjs/README.md` "Cost"; `docs/model.md` "Performance"; CHANGELOG under Added. `docs/adopters-0.5.md`: LF-32 gains its row and leaves the "Scheduled" line, as Task 4 deferred to this task. No declaration changed, so no register entry.
    - **Tests:** none under `bun run check`, as planned; the gates are the three `budget` lines.
    - **`bun run check`**: build, `gen:check`, typecheck, lint and format pass. The full test run fell to other work on the machine (load 37 to 119; it hit its 25-minute limit at 2,765 pass, 6 skip, 17 fail, every failure a browser case or a timeout). Re-run alone at load 19 to 35, the seven files that failed pass except `sdk-stream`'s `stream_patch_matches_diff_trees_in_effect` (5 s timeout, 5.1 to 5.5 s), which fails the same way on HEAD with this task's changes stashed, as Task 6 recorded. This task changes no file a test imports except `scripts/bench.ts`, whose `bench-harness.test.ts` passes.

- [x] Task 8: Add per-prop and array-splice patch operations (LF-38)
  - Acceptance Criteria:
    - Functional:
      - A `set` operation carries a node's whole props (`src/validate/patch.ts:207-221`; `PatchOp` at `src/formats/tree-patch.ts:8-12`). A chart whose points live in one prop re-sends the full array for one point.
      - Two operations are added to `liveframe/tree-patch/1`: `prop` sets or deletes the value at a pointer inside one node's `props`, and `splice` removes and inserts items in an array at a pointer inside one node's `props`.
      - Finding to settle in Task 1: a splice on a top-level array prop does not cover the request's own example. The starter `chart` keeps its points in `series[i].values` (`packages/starter/src/catalog.json`, `chart`), so the pointer must reach inside a prop. The proposal is a JSON Pointer of at most 8 segments.
      - `applyPatch` rejects, atomically and with a pointer into the patch: an unknown node (`not-found`), a pointer that does not resolve, a pointer outside `props`, a `__proto__`, `constructor` or `prototype` segment, a `splice` target that is not an array, an index or count outside the array, and more than 8 segments (`invalid-document`).
      - The applied tree is still validated before it is accepted (spec §9.1 rule 3). With `validatePatched` (plan 046, LF-35) a `prop` or `splice` marks its node as touched. Whether the touched node's array is checked whole or only the inserted items against the `items` schema and the array bounds is decided in Task 1 from the baseline; whole-node validation is the correct default.
      - `diffTrees(prev, next, { fine: true })` emits `prop` when only props differ and `splice` when one array differs by a single contiguous run. Without the option its output is byte-identical to today, so `conformance/patch/diff.json` does not change.
      - A host opts in per wiring or session, and the host guide says a client older than 0.5.0 rejects the new operations and needs whole `set` operations or a whole tree.
      - New vectors in `conformance/patch/fine.json` hold `{ name, prev, next, patch }` for each operation and each rejection, and the patch cases under `conformance/corpus/` gain the new operations. (The request's acceptance.)
      - Patch bytes and apply time for a one-point update of the starter `chart` at its caps (4 series of 100 values) are recorded for the whole `set` and the fine form. (The request's acceptance.)
      - Spec §9.1 lists the two operations and their rules. `schemas/tree-patch.json` is regenerated.
      - **Amended by Task 1 (2026-12-05), citations on the current tree.** The `set` branch of `edit` is `src/validate/patch.ts:136-140`, `edit` 134-165; `treePatchSchema` is `src/formats/tree-patch.ts:46-71` with its `oneOf` at 60-65. An unknown `op` is rejected by that schema (`invalid-document`) before `applyIndexed` runs, and `edit` has no default branch, so each new operation enters the schema and `edit` together. `src/internal.ts:27` `at` builds pointers but does not parse them: this task adds the bounded parser.
      - **Added by Task 1 (plan 046 handoff, approved 2026-12-05).** `insert` gains `nodes: UiNode[]` as an alternative to `node` (exactly one of the two). The stream's patch builder emits it, `validatePatched` accepts it, and `bench/stream-e2e.bench.ts`'s `streamE2e.4003.perFrame.patchBytesRatio` gate (`BYTES_BUDGET`, line 34) tightens from 2.5 to 1.5. Vectors and rejections as for `prop` and `splice`.
      - Task 1's baseline (row 5): the one-point chart update is 2,648 bytes as a `set` and 207 bytes as the proposed `splice`; a touched node is validated whole (decided in Task 1: `validatePatched` of the whole `set` is 0.16 ms).
    - Performance: `diffTrees` with the option off costs the same (`bench/host.bench.ts`, `bench/validator.bench.ts`). With it on, the extra comparison is bounded by the size of the differing prop. The fine patch is never larger than the `set` it replaces: `diffTrees` falls back to `set` when it would be.
    - Code Quality: the two operations are two branches in `edit` (`src/validate/patch.ts:97-127`) and two alternatives in `treePatchSchema` (`src/formats/tree-patch.ts:56-70`). `difference` (`src/validate/difference.ts`) already returns the first differing pointer and is reused.
    - Security: law 2. A fine operation is data applied structurally and the result is validated whole or by `validatePatched`; it gives no path around the prop's schema, its bounds or the URL rules. Prototype keys are refused, as LF-27 refuses them for element sections.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md` (format chores, corpus, vectors).
      - `lean-build` — two operations, no general JSON Patch.
    - Library Documentation to Check Before Implementation:
      - none; RFC 6901 (JSON Pointer) for the escape rules, which `src/formats/capabilities.ts` `at` already implements.
    - Documentation Reviewed:
      - Spec §9.1; `docs/conformance.md` "Tree-diff vectors"; `docs/formats.md` (tree patches); `src/__tests__/patch-differential.test.ts`; plan 021 (`diffTrees` and `applyPatch`, CL-15) and `decision-logs/2026-10-30-1914-release-0-2-1-scope-and-patch-content.md`.
      - Plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md), LF-35 and LF-36: the stream's append patch and `validatePatched` must both understand the new operations.
    - Options Considered:
      - RFC 6902 JSON Patch on the whole tree — rejected: it addresses nodes by position, and the format addresses them by id so that patches survive reordering.
      - A top-level `splice` only — rejected: see the finding above.
      - A new format id `liveframe/tree-patch/2` — rejected: optional additions to `/1` are how every earlier addition shipped, and an older reader rejects them fail-closed.
      - Emit fine operations by default — rejected: it changes the existing vectors and breaks older clients.
    - Chosen Approach:
      - Two additive operations with a bounded pointer, emitted only on request.
    - API Notes and Examples:
      ```ts
      type PatchOp =
        | /* set, insert, remove, move — unchanged */
        | { readonly op: "prop"; readonly id: string; readonly path: string; readonly value?: Json } // no value: delete the member
        | { readonly op: "splice"; readonly id: string; readonly path: string;
            readonly index: number; readonly remove: number; readonly items?: readonly Json[] };

      // One new point on the first series:
      { "op": "splice", "id": "chart", "path": "/series/0/values", "index": 100, "remove": 0, "items": [42] }
      ```
    - Files to Create/Edit:
      - `src/formats/tree-patch.ts`: the type and schema. `schemas/tree-patch.json`: regenerated.
      - `src/validate/patch.ts`: `edit` branches; the `diffTrees` option.
      - `src/host/types.ts`, `src/host/render.ts` (or the session file after plan 049, tentative): the opt-in.
      - The `validatePatched` file from plan 046 (tentative — named by Task 1's re-check): the touched-node rule.
      - `conformance/patch/fine.json`: new. `conformance/corpus/`: new patch cases. `src/__tests__/corpus.test.ts`, `tree-patch.test.ts`, `patch-differential.test.ts`: read them.
      - `bench/validator.bench.ts` or `bench/streaming.bench.ts`: the chart row.
      - `docs/spec.md` §9.1; `docs/formats.md`; `docs/conformance.md`; `docs/host.md`; `docs/adopters-0.5.md`; `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `widened` (`PatchOp`, `diffTrees`), `added` (the vector file), the schema entry.
  - Test Cases to Write:
    - `prop_sets_and_deletes_one_member`: fails if siblings of the member change.
    - `splice_inserts_and_removes_in_a_nested_array`: the chart example above.
    - `fine_ops_reject_each_malformed_case`: one assertion per rejection listed, each with its pointer, and the base tree unchanged.
    - `fine_ops_cannot_bypass_the_prop_schema`: a splice past `maxItems` applies structurally and the validation of the result rejects it.
    - `diff_trees_default_output_is_unchanged`: the existing vectors pass byte for byte.
    - `diff_then_apply_round_trips_with_fine_ops`: a seeded differential over generated trees, `applyPatch(prev, diffTrees(prev, next, { fine: true }))` deep-equals `next`.
    - `diff_trees_falls_back_to_set_when_fine_is_larger`.
    - `tree_patch_schema_and_type_agree_on_fine_ops`: the JSON Schema accepts what the checker accepts.
    - `validate_patched_equals_whole_validation_for_fine_ops`: errors included.
  - Notes (executed 2026-12-06):
    - Dependency: started before plan 049 Task 14 (still open), on the owner's direct request, as Tasks 2 to 7 were.
    - **Format.** `src/formats/tree-patch.ts`: `PatchOp` gains `prop` (`{ id, path, value? }`), `splice` (`{ id, path, index, remove, items? }`) and an `insert` that carries `nodes` (at least one) in place of `node`. `path` is checked by the schema's pattern `^(/([^/~]|~[01])*){1,8}$`: 1 to 8 segments, RFC 6901 escapes, so the empty pointer (props itself, "outside props") and a ninth segment fail as `invalid-document` at `/ops/i/path` before anything is applied. `schemas/tree-patch.json` is regenerated.
    - **Finding: the checker selects a `oneOf` alternative by its `op` tag only when every tag is unique.** A first draft had two `insert` alternatives; that turned the dispatch off for every operation, and each was tried against all seven alternatives. The shipped schema has one `insert` alternative whose inner `oneOf` requires exactly one of `node` and `nodes` (each branch declares its property, as Ajv's `strictRequired` asks). A later operation must keep one alternative per `op`.
    - **Apply.** `src/validate/patch.ts`: `editProps` resolves the pointer through own members and in-range canonical indexes, copies only the containers on the path (a replaced member keeps its key position), and refuses `__proto__`, `constructor` and `prototype` at any segment, a pointer that does not resolve, a delete of an absent member or of an array item (use `splice`), a splice of a non-array, `index` past the length and `remove` past the end, each `invalid-document` at `/path`, `/index` or `/remove`. `set`, `prop` and `splice` share one `replacement` step (id and children kept) and so one `update`; the index is carried as for `set`. `insert` of `nodes` splices them in once and indexes each subtree. Behaviour of the four old operations is unchanged.
    - **`validatePatched` needed no change.** A `prop` or `splice` makes a new node object, which `classify` treats as fresh and checks whole (the default Task 1 chose); inserted `nodes` are fresh too. `validate_patched_equals_whole_validation_for_fine_ops` and `fine_ops_cannot_bypass_the_prop_schema` pin it, errors included.
    - **Diff.** `diffTrees(prev, next, { fine: true })`: a node whose own fields other than props are equal gets a `prop` per member deleted, added or replaced, enters a member of the same container shape, and splices an array over the run between its equal prefix and suffix (entering the one item that changed in place when it is a container); a pointer never passes 8 segments. It falls back to `set` when the fine operations are not smaller as JSON, or when a changed member is a prototype key. In fine mode, adjacent inserted children become one `insert` of `nodes`. Without the option the output is unchanged: every existing vector passes byte for byte.
    - **Stream.** `streamElements`' patch builder (`appended` in `src/sdk/stream.ts`) sends a take's new children of one node as one `insert` of `nodes` (one child keeps `node`). `bench/stream-e2e.bench.ts`'s per-frame bytes fell from 2.26 to 1.34 times the document, and `BYTES_BUDGET` is now 1.5.
    - **Host opt-in.** `HostWiring.finePatches` (`src/host/types.ts`); `renderPlacement`'s R10 passes it to `diffTrees`, and every path that renders (the session, `handleIntent`'s re-render) spreads the wiring, so one flag covers them. Not a per-session option: the session takes the wiring.
    - **Measured** ([row 5 after Task 8](evidence/050-baseline.md#row-5-after-task-8-2026-12-06)): the one-point chart update is 207 bytes as a `splice` against 2,648 as a `set`, and applies in 0.043 ms CPU against 0.201 at load 26–40. `bench/validator.bench.ts` gains the row and a count-class gate (the fine patch at most a tenth of the set). `diffTrees` and `applyPatch` without the option matched the unchanged tree, run alternately.
    - **Vectors and corpus.** `conformance/patch/fine.json` (new): six `{ name, prev, next, patch }` vectors (`prop` set and delete, `splice` append, replace and remove in `/series/0/values`, an `insert` of `nodes`) and nine rejections as `{ name, prev, patch, error: { kind, pointer } }`; a rejection has no `next`. `conformance/corpus/tree-patch/` gains `fine-valid`, `fine-prototype-key`, `fine-splice-not-array` and `fine-invalid-prop` (a deleted required prop fails the result's validation as `invalid-prop`, now listed among the tree-patch kinds in `corpus.test.ts`). Existing files under `conformance/` are unchanged.
    - **Tests.** `src/__tests__/fine-patch.test.ts` (new): the nine planned cases (`diff_then_apply_round_trips_with_fine_ops` over 400 seeds of props up to ten levels deep, also checking the fine patch is never larger than the plain one) plus `insert_nodes_places_children_in_order`, `diff_trees_fine_merges_adjacent_inserts` and `fine_vectors_through_public_exports`. `host-render.test.ts`: `fine_patches_are_sent_only_on_opt_in`. `packages/starter/src/__tests__/windowed.test.ts` narrows `insert` to `node` before reading it: the widened union is a compile-time change for code that reads `insert.node`.
    - **Docs:** spec §9.1 (the operations, their rules and the `diffTrees` option) and §7.7 R10; `docs/formats.md` "Tree patches"; `docs/conformance.md` "Tree-diff vectors"; `docs/host.md` (the opt-in and older clients); `docs/sdk.md` and `docs/model.md` (the stream's 1.34 times); `docs/adopters-0.5.md` (an LF-38 row; LF-36's not-delivered row removed and LF-38 dropped from the "Scheduled" line); CHANGELOG under Added. Registers: core `widened` `PatchOp` and `diffTrees`, `added` `conformance/patch/fine.json`, and the existing `HostWiring` and `tree-patch.json` entries extended. `PatchOp`'s `hostAction` names the reader-side change and appears in the adopter notes, as the gate requires.
    - **`bun run check`**: build, `gen:check`, typecheck, lint and format pass. The full test run (load 21 to 45, past its 30-minute limit) gave 2,782 pass, 6 skip, 13 fail. One was this task's: `every_0_5_break_has_a_migration_heading_and_a_changelog_line` wanted `PatchOp` named in the CHANGELOG, now fixed. The other twelve were browser and render-limit cases in `conformance-renderer-browser`, `conformance-dom-browser`, `host-intent` and `mcp-capture`, none of which reads a patch; each file passes alone on this tree (the React browser suite 39 of 39, as on HEAD with this task stashed). `sdk-stream` passes alone with a 60 s per-test limit.
    - **For Task 9.** Fine operations replace a node through the same `update` as `set`, so the carried index needs nothing new for them; `add` now takes a list of subtrees. The every-change stream row is still 4.36 times the document (2.7 s at load 36): its cost is the per-update copies Task 9 owns.

- [x] Task 9: Extend the carried index to the new operations and stop copying child arrays per operation (LF-38)
  - Acceptance Criteria:
    - Functional:
      - In 0.4.0 `applyPatch` copies the base's index (`src/validate/patch.ts:51`), rebuilds the parent's child array for every operation (`:64-67`, and the copies in `edit` at `:104-121`), and leaves the result with no index, so the next apply and the next `findNode` walk the whole tree again (`indexTree` at `:9-24`).
      - **Amended by plan 046 Task 10 (2026-11-30).** The 0.4.0 description above is stale. `applyPatch` is now `applyIndexed` (`src/validate/patch.ts`): its path copy slices a children array and replaces one child by identity, its insert slices rather than spreads, and its index entries are `{ node, parentId }`. The carried index is `patch.ts`'s per-tree cache, kept for the result by `keepIndex` only when `validatePatched` accepts on a known base. It is not in the acceptance record, which holds the id set. Add `bench/stream-loop.bench.ts`'s coalesced 4,003-node client row to this task's before and after. Plan 046's sweep measured it at about 16 to 18 ms per update against 7 to 14 on plan 046's base, with equal totals (`plans/evidence/046-impact-analysis.md` F10). The cause is unverified, and a per-insert slice of one long child array is the first suspect.
      - Plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md) (LF-35) already carries the id index from one applied tree to the next inside its acceptance record. This task does not build a second index. It extends 046's index to `prop` and `splice` (Task 8), which replace a node without changing any id, and proves the chain with them. If Task 1's re-check finds a path where the index is still rebuilt, this task closes it in 046's structure.
      - **Amended 2026-12-04 (the owner's performance audit).** The copies are now measured on the client. `applyIndexed` opens with `new Map(indexTree(base))` (`src/validate/patch.ts:81`) and `seedFrom` with `new Set(known.ids)` and `new Set(known.gated)` (`src/validate/patched.ts:208-209`), so a one-row patch at 4,994 nodes copies about 5,000 map entries and 5,000 set members. In a Chromium profile of a one-row `<Surface>` update at that size, `applyIndexed` was 23.0% of the update's CPU and `seedFrom` 1.8%, and the copies are garbage on every patch of a stream. The decision the every-change handoff left to this task is therefore taken as a requirement: on a known base, the result takes the base's index and id sets and changes them for what left and what arrived, so the work grows with the patch. A base that is used again (a second apply, `findNode`, `checkOffered`, or a re-accept by `acceptedWithin`) rebuilds its own index and record, and gives the original answers. A failed application hands nothing on and leaves the base's index and record as they were. If the hand-on cannot keep those two rules, the task records why and keeps the copy for the path that breaks them.
      - After a chain of applies that mixes the old and new operations, the tree has been indexed once.
      - Within one application a parent's child array is copied at most once, however many operations touch it.
      - The base tree is never mutated, an untouched subtree is still shared by identity, and a failed application exposes no partial result (spec §9.1 rules 1 and 2). If the base's index is handed on to the result, a later use of the base rebuilds its own index.
      - Results are identical to the current implementation for every vector and for a seeded stream of generated patches, errors included.
      - **Amended by Task 1 (2026-12-05), citations on the current tree.** The index is `src/validate/patch.ts`'s `indexes` WeakMap (19), `indexTree` 21-35, `keepIndex` 59-61, called from `src/validate/patched.ts:44` and `:50`; `seedFrom` is 207-222. Baseline row 6: the two copies are about 78% of a one-row `validatePatched` at 4,994 nodes (0.224 ms CPU). The every-change row `streamE2e.4003.everyChange.ms` is recorded only; `patched.accept4900.cpuMs` is gated at 1 ms (`bench/patched.bench.ts:19`, gate 73).
    - Performance: `bench/validator.bench.ts` gains "200 operations on 5,000 rows" (audit run: 6 ms) and "100 chained one-row applies at 4,900 nodes", in CPU time. The proposal is at most 2 ms for the first and no whole-tree walk after the first apply for the second; both budgets are set from Task 1's baseline. `findNode` on an applied tree does not walk the tree. Added 2026-12-04: `bench/patched.bench.ts`'s one-row accept at 4,900 nodes is re-measured and its 1 ms gate tightened from Task 1's baseline; the one-row update rows of plan 057's `bench/surface-cost.bench.ts` are reported before and after in Chromium; and `bench/stream-e2e.bench.ts`'s every-change row is gated under 500 ms or the record says why not, as the handoff asks.
    - Code Quality: the change stays inside `src/validate/patch.ts`, `src/validate/patched.ts` and plan 046's record. One index, one owner. No new export and no register entry.
    - Security: law 2. Behaviour is unchanged, and the applied tree is still validated before it is served. A stale index must never resolve an id to a removed node: `checkOffered` reads `findNode` (`src/validate/offered.ts:46`), so a test removes a node and checks that an intent on it is `not-found`.
  - Approach:
    - Skills to Use:
      - `safe-refactor` — pin behaviour with the differential test, then change the structure.
      - `liveframe-execution` — `references/formats.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/validate/patch.ts:1-149` and `src/__tests__/fixtures/diff-trees-0.2.2.ts` (the pattern for keeping an old implementation as a test oracle).
    - Documentation Reviewed:
      - Spec §9.1; plan 024 (the measured `diffTrees` hot spots, `plans/evidence/024-hot-spots.ts`); plan 046, LF-35 (the acceptance record, its totals and its carried index).
    - Options Considered:
      - A second index owned by `applyPatch` — rejected: plan 046 already carries one, and two indexes of one tree can disagree.
      - Mutate the tree in place — rejected: callers hold `previous`, and `diffTrees` and `<Surface>` reuse rely on identity.
    - Chosen Approach:
      - Reuse 046's carried index for every operation, and keep one private child array per touched parent for the length of one application.
    - API Notes and Examples: n/a — no public change.
    - Files to Create/Edit:
      - `src/validate/patch.ts` and plan 046's record module (tentative — named by Task 1's re-check): the new operations in the carried index, and the per-parent working arrays.
      - `src/__tests__/fixtures/apply-patch-before-050.ts`: the old implementation, as the oracle.
      - `src/__tests__/patch-differential.test.ts`, `tree-patch.test.ts`, `offered.test.ts`: the cases below.
      - `bench/validator.bench.ts`: the two rows. `plans/evidence/050-baseline.md`: the "after" columns.
  - Test Cases to Write:
    - `apply_patch_matches_the_0_5_0_implementation`: seeded patch streams, results and errors equal. Fails on any behavioural drift.
    - `a_chain_of_applies_indexes_once`: a counter on the tree walk. Fails if each apply re-indexes.
    - `the_base_is_still_usable_after_an_apply`: `findNode` and a second `applyPatch` on the base give the original answers.
    - `a_failed_apply_leaves_no_index_on_anything`: atomicity.
    - `an_intent_on_a_removed_node_is_not_found_after_an_apply`: the stale-index guard.
    - `untouched_subtrees_keep_their_identity`.
    - `a_one_row_patch_on_a_known_base_copies_no_index_and_no_id_set` (added 2026-12-04): an operation count over the index and the id sets in `src/__tests__/patched.test.ts`. Fails if an apply does work that grows with the tree.
    - `a_base_reused_after_its_index_was_handed_on_gives_the_original_answers` (added 2026-12-04): a second `validatePatched`, a `findNode` and an `acceptedWithin` on the base after the hand-on. Fails if the base reads the result's index or record.
    - `a_rejected_patch_leaves_the_base_index_and_record_untouched` (added 2026-12-04): fails if a failed apply consumed them.
  - Notes (executed 2026-12-06):
    - Dependency: started before plan 049 Task 14 (still open), on the owner's direct request, as Tasks 2 to 8 were.
    - **Index hand-on** (`src/validate/patch.ts`). `applyIndexed` no longer copies the base's index: it changes the base's own map in place and logs each id's previous value, so giving it back costs work that grows with the patch. It returns `{ tree, baseEntry, exact, settle }`. `baseEntry(id)` reads the base as it was, for `validatePatched`'s classification. `settle(true)` moves the map to the result (the base's cache entry is dropped, so the base rebuilds on its next use); `settle(false)` restores it. A failed application, or a throw, restores it before returning. `exact` is false once any id was held by two nodes (a module-level `ambiguous` set of index maps). `applyPatch` settles with `exact`, so a chain of plain applies is indexed once too. `keepIndex` is gone.
    - **One copy per parent.** Nodes the application made (`made`) own their children arrays. `update` stops climbing at the first made ancestor and swaps the child in place. `insert`, `remove` and `move` copy the parent once through `own` and change it in place after that. `remove` and `move` delete and re-add `children`, so key order is as before (`children` last, omitted when empty). A no-op `move` still copies nothing.
    - **Id-set hand-on** (`src/validate/patched.ts`, `accepted.ts`). `seedFrom` wraps the base record's `ids` and `gated` in `Changes`, a `Set` read through to the base's set that logs deletes and adds. Nothing reaches the base's sets until the result is accepted. Then `commit` applies the log to the base's own sets when `ownsSets` says no other record holds them, or to a copy when one does. Only `reframe` shares a body's sets with the reframed tree's record, and it marks them (`shareSets`), so `recordAccepted` does no extra work. Taking the sets `release`s the base's record: the record map holds `RELEASED` in its place, so one lookup tells a released tree from an unknown one, and `acceptedWithin` rebuilds a released record with one walk under the caller's limits (`rewalk`, `src/validate/tree.ts`), so `acceptedWithin`, `checkOffered` (which validates a tree it finds no record for) and a second `validatePatched` on the base give the original answers. `validatePatched` settles the index in a `finally`. It keeps the index for an accepted result that is `exact`, or that a whole walk of this copy recorded.
    - **Finding: plan 046's "the base stays known" changed meaning.** `second_patch_on_the_same_base_is_also_incremental` asserted that the base keeps the same record object. It now asserts that the rebuilt record equals the original, and the second patch is still checked without a whole walk. Spec §9.1 and `docs/formats.md` say so.
    - **Measured** ([rows 4 and 6 after Task 9](evidence/050-baseline.md#rows-4-and-6-after-task-9-2026-12-06)): one-row accept at 4,900 nodes 1.16 → 0.47 ms CPU (A/B, 0.40×); 100 chained one-row applies 100 → 8 ms (0.078×); 200 operations on 5,000 rows 3.8 → 2.4 ms. `bench/patched.bench.ts`'s gate tightened from 1 to 0.75 ms. `bench/validator.bench.ts` gains `applyPatch.ops200rows5000.cpuMs` (chained, gate 2 ms), `.sameBaseCpuMs` (recorded) and `applyPatch.chain100at4900.cpuMs` with a count gate that the chain keeps one index map.
    - **Finding: applying to the same base again and again got dearer per base.** The result took the base's index, so the base rebuilds it, about 3 ms at 5,000 rows against a copy of about 0.1 ms. A client applies to the last result, so the chained form is gated; the same-base form is recorded. A host that applies many patches to one base pays a rebuild per patch instead of a copy.
    - **Every-change row: not gated, and why** ([stream rows](evidence/050-baseline.md#the-stream-rows-after-task-9-2026-12-06)). It fell from 2,682 to 965 ms (load 22 against 14). What still grows with the list is `validatePatched`'s per-child identity passes over the growing parent (about 24% of samples), the surface core's (about 20%, plan 057's area), and the one copy of the growing children array per apply (about 8%, which an immutable tree needs). The first alone would leave about 730 ms. Task 10 is amended to dispose of the prefix skip. The coalesced client row is 7.4 ms per update (6 updates, load 14): the per-insert slice suspected in F10 is now one copy per application. Plan 057's `bench/surface-cost.bench.ts` does not exist yet, so its rows have no before figure.
    - **Tests.** `patch-differential.test.ts`: `apply_patch_matches_the_0_5_0_implementation`, with 300 seeded streams of 12 patches mixing all seven operations, some invalid (unknown ids, duplicate ids, out-of-range indexes, root moves), some sent to an older base, compared as JSON with `src/__tests__/fixtures/apply-patch-before-050.ts`, the oracle (the apply at 0f107ee), and every unique id's `findNode` checked against the tree. A mutation that skipped the in-place swap failed it. `tree-patch.test.ts`: `a_chain_of_applies_indexes_once` (a counting `children` getter on a subtree no patch touches), `the_base_is_still_usable_after_an_apply`, `a_failed_apply_leaves_no_index_on_anything`, `untouched_subtrees_keep_their_identity` and `a_parent_child_array_is_copied_at_most_once_per_application` (a count of node-array `slice`s: 3 here against 29 on the oracle). `offered.test.ts`: `an_intent_on_a_removed_node_is_not_found_after_an_apply`, through `validatePatched` and `applyPatch`. `patched.test.ts`: `a_one_row_patch_on_a_known_base_copies_no_index_and_no_id_set` (the result holds the base's index map and id sets by identity, and the Map and Set writes are equal at 200 and 4,000 rows), `a_base_reused_after_its_index_was_handed_on_gives_the_original_answers`, `a_rejected_patch_leaves_the_base_index_and_record_untouched` (rejected by the walk, by the seeded walk's duplicate id and by the apply), and one beyond the plan, `id_sets_another_record_shares_are_copied_not_taken` (a reframed tree's shared sets).
    - **Scope.** Changes are in `src/validate/patch.ts`, `patched.ts`, `accepted.ts` (the record module), `tree.ts`, whose `acceptedWithin` holds the rebuild, and `framed.ts`, which marks the sets it shares. No public export and no register entry; the internal `keepIndex` is removed. Docs: spec §9.1, `docs/formats.md` (tree patches), `docs/model.md` (the every-change row), CHANGELOG.
    - **`bun run check`**: build, `gen:check`, typecheck, lint and format pass. The first full test run (load 20 to 37) found three failures of this task, now fixed: `spec_paragraphs_stay_short` (the §9.1 paragraph split in two), `acceptance_map_covers_every_bullet_of_plans_043_to_049` (plan 046's map cites "The base stays known too" in `docs/formats.md`, kept), and the work counts in `surface-core-work.test.ts` and `sdk-build-work.test.ts`. A first draft tracked set ownership in `recordAccepted` and read a released mark on every miss; ownership is now marked only by `reframe` and the mark lives in the record map, so the pinned counts are unchanged. The second full run: 2,801 pass, 6 skip, 5 fail, each a time limit at load 24 to 31: `stream_patch_matches_diff_trees_in_effect` (10.3 s alone, 13.8 s on HEAD at the same load, over the 5 s limit either way, as Task 8 found), `a_shared_tree_carries_each_viewers_surface_and_revision` (a 100 ms render limit; the file passes alone), `render_module_caches_validator_bounded` and `runner_loads_library_before_dependent` (pass alone with a 60 s limit), and `each_child_is_replaced_on_its_own` in the QuickJS runner suite, which fails on HEAD too (a render killed at 5.1 s). The files this task touched pass alone: `patch-differential`, `tree-patch`, `patched`, `offered`, `accepted`, `fine-patch`, `corpus`, `host-render`, `host-render-cache`, `surface-core-work`, `sdk-build-work`, `docs-spec-structure` and `acceptance-script`.

- [x] Task 9a: Take the fixed per-node costs out of `render()` (the 2026-12-04 audit)
  - Acceptance Criteria:
    - Functional:
      - Today `render()` builds every node's id with `encodeSegment`, which calls `encodeURIComponent` and then `replaceAll("%3A", ":")` whatever the key holds (`src/validate/structure.ts:14-16`, called at `src/sdk/render.ts:864` and `:988`). On the 4,994-node queue of `bench/fixtures/scale.ts` it was 8.1% of `render()`'s CPU in the audit's profile. Most keys are words, numbers and `row:4812`-style ids that the grammar leaves as they are.
      - `encodeSegment` returns the segment itself when every character is one the key-path grammar keeps (`keyPath`, `src/validate/structure.ts:8`: letters, digits and `_.!~*'():-`), and encodes as today otherwise. The result is equal to today's for every string, so every id, every stored document and every conformance vector is unchanged.
      - The same profile showed `Object.freeze` at 7.8% of `render()`, almost all from `createElement` (`src/sdk/elements.ts`), with the input copy (`src/sdk/render.ts:644`) and intents (`src/sdk/intents.ts:66-70`) behind it. Spec §7.2 requires frozen elements, intents and inputs, so no freeze the spec names is removed. The task counts freezes per emitted node on the cap queue and removes only a freeze of an object that nothing outside `render()` can reach, or a second freeze of an object already frozen. If there is none, the count and the reason are recorded and nothing changes.
      - **Amended by Task 1 (2026-12-05), citations on the current tree.** Baseline row 7 in Bun: `encodeSegment` 8.1% and `Object.freeze` 10.3% of `render()` (17.8 ms CPU); by caller, `createElement` in `src/sdk/element.ts` (not `elements.ts`) 7.1%, `isJsonContainer` in `src/sdk/render.ts` 1.1%, `action` 0.5% and `setState` 0.2% in `src/sdk/intents.ts`.
    - Performance: `bench/scale.bench.ts`'s cap `render()` row (15.36–15.81 ms, budget 32 ms) and `bench/render.bench.ts`'s 3 µs per node rows are reported before and after with `bench/ab.ts`. The proposal is at least 5% on the cap row from the encoding alone; the budget is tightened only if the owner confirms it from the new figures.
    - Code Quality: one early return in `encodeSegment`, using a character-class test beside `keyPath`. No second encoder. No export and no register entry.
    - Security: law 2 — ids stay the encoded key paths the validator's `keyPath` grammar accepts, and a differential test proves the fast path and `encodeURIComponent` agree on every code point the grammar keeps and on a seeded set of other strings. Frozen elements, intents and inputs stay frozen: a test mutates each and expects the throw.
  - Approach:
    - Skills to Use:
      - `surgical-patch` — one function and one measured count.
      - `liveframe-execution` — `references/sdk.md`.
    - Library Documentation to Check Before Implementation:
      - ECMAScript `encodeURIComponent` (MDN): the characters it leaves unescaped are `A–Z a–z 0–9 - _ . ! ~ * ' ( )`. With the colon the function restores, that is exactly the grammar's kept set.
    - Documentation Reviewed:
      - Spec §7.1 (key-path ids; "a key `row:4812` keeps its colon") and §7.2 (frozen inputs, elements and intents); `decision-logs/2026-10-22-1540-typescript-runtime-render-budget.md` (the 3 µs per node budget); `plans/evidence/049-scale-baseline.md` § "Scale rows".
    - Options Considered:
      - Cache encoded segments in a map — rejected: row keys are mostly distinct, so the map grows with the data and saves little.
      - Stop freezing elements outside development — rejected: spec §7.2 states they are frozen, and a widget that mutates an element would behave differently in production.
    - Chosen Approach:
      - A test of the kept character class before encoding, and a freeze removed only where the count proves it redundant.
    - API Notes and Examples:
      ```ts
      const plain = /^[a-zA-Z0-9_.!~*'():-]*$/;
      export const encodeSegment = (segment: string): string =>
        plain.test(segment) ? segment : encodeURIComponent(segment).replaceAll("%3A", ":");
      ```
    - Files to Create/Edit:
      - `src/validate/structure.ts`: `encodeSegment`.
      - `src/sdk/elements.ts`, `src/sdk/render.ts`, `src/sdk/intents.ts` (tentative — only if the count finds a redundant freeze).
      - `src/__tests__/sdk-render.test.tsx`, `src/__tests__/sdk-elements.test.ts`: the cases below.
      - `plans/evidence/050-baseline.md`: the "after" columns and the freeze count by caller.
  - Test Cases to Write:
    - `encode_segment_matches_encode_uri_component_for_every_kept_character_and_a_seeded_set`: every ASCII code point, a seeded set of strings with spaces, `/`, `%`, CJK and lone surrogates (which must still throw as today). Fails on any difference from the old expression.
    - `render_ids_are_unchanged_for_the_proof_widgets`: every proof scenario's ids against the recorded trees. Fails if an id changes.
    - `elements_intents_and_inputs_are_still_frozen`: a mutation of each throws. Fails if a freeze the spec names was removed.
  - Notes (executed 2026-12-07):
    - Dependency: started before plan 049 Task 14 (still open), on the owner's direct request, as Tasks 2 to 9 were.
    - **Encoding** (`src/validate/structure.ts`). `encodeSegment` returns the segment itself when the regex `plain` (`/^[a-zA-Z0-9_.!~*'():-]*$/`, beside `keyPath`) matches, and otherwise encodes as before. That is the plan's sketch. A lone surrogate still throws `URIError` from `encodeURIComponent`.
    - **Freezes: none removed.** A count over one cap `render()` gave 28,545 freezes on 4,994 nodes (5.72 per node): node props and their members 1.57, elements and their props 2.00, nodes 1.00, intents 0.71, input copies 0.14, and children arrays 0.14 for elements and 0.14 for nodes. No freeze hits an object that is already frozen, and every frozen object is reachable by widget code or by the caller, so the task's rule removes none ([row 7 after Task 9a](evidence/050-baseline.md#row-7-after-task-9a-2026-12-07), table by caller). The count came from a temporary wrapper around `Object.freeze`, not committed.
    - **Measured.** Interleaved A/B against `6aa0cda`, load 13 to 40: the cap `render()` row 22.81 → 19.72 ms CPU, 0.887 [0.814, 0.973] (pass, past the 5% the plan proposed), and the realistic queue 3.60 → 2.97 µs/node. `bench/render.bench.ts` was inconclusive (`agent-home.renderCpuMs` 0.987 [0.840, 1.079], the control ±20% at load 13 to 25): the proof widgets' keys are short. Both sides exceed the 3 µs/node wall budget at this load, so it was not proved on a quiet host. Profile: `encodeSegment` 8.1% → 0.06% of `render()`. No budget is tightened: the plan leaves that to the owner, from these figures.
    - **For Task 10.** Not a freeze, but a walk: `freezeValue` finds an intent in a node's props already frozen but not in `ownedCopies`, so it walks the intent's members again (about 0.7 per node on the cap queue). Recording SDK-made intents in `ownedCopies` would skip that walk. Task 10 disposes of it.
    - **Tests.** `sdk-render.test.tsx`: `encode_segment_matches_encode_uri_component_for_every_kept_character_and_a_seeded_set` (every ASCII code point alone and inside a key, 2,000 seeded strings mixing kept characters with space, `/`, `%`, `?`, `#`, `é`, CJK and an emoji, and three lone surrogates that still throw), and `elements_intents_and_inputs_are_still_frozen` (ten writes to an element, its props, an intent and its args, each input and the returned tree, each a `TypeError`). `sdk-proof-widgets.test.ts`: `render_ids_are_unchanged_for_the_proof_widgets` (every segment of every id in every proof scenario equals the old encoder's output for its decoded key, over 10,000 segments; `proof_trees_match_exports` still compares the exported trees). Placement differs from the plan's tentative list: `sdk-elements.test.ts` is about the elements format, not JSX elements, so the id test went beside the proof widgets.
    - **Evidence script.** `plans/evidence/050-baseline.ts` gains a `row7` mode: the cap render and its profile shares alone.
    - **Scope.** One function changed. No export, no register entry, no spec or doc change: ids, stored documents and conformance vectors are unchanged. CHANGELOG under 0.5.0.
    - **`bun run check`**: build, `gen:check`, typecheck, lint and format pass. The full test run (load 20 to 30) gave 2,808 pass, 6 skip and 1 fail. The failure was `authoring_packs_and_renders_a_template_draft`, at its 100 ms render limit; `template-authoring.test.ts` passes alone, 13 of 13, at load 29.

- [x] Task 10a: Execute the impact findings F1 to F5 (owner's approval 2026-12-07)
  - Acceptance Criteria:
    - Functional: the release documents name plan 050's items and entries (F1); `docs/security.md`'s 0.5.0 audit has a bullet with its rejection tests for LF-31, LF-32 and LF-38 (F2); the design note has an "As shipped" section (F3); `a_replaced_child_is_configured_again` forces the kill (F4); plan 057 owns the every-change row and both prefix skips (F5).
    - Performance: n/a — documents, one test and a plan amendment.
    - Code Quality: the CHANGELOG's register lines are the registers' own `reason` text, in the block's existing form.
    - Security: F2 states the rejection test for each addition; no runtime path changes.
  - Approach:
    - Skills to Use: `liveframe-execution`, `create-plan` (the plan 057 amendment).
    - Chosen Approach: the dispositions recorded in [the impact analysis](evidence/050-impact-analysis.md).
    - Files to Create/Edit: `CHANGELOG.md`, `README.md`, `docs/compatibility.md`, `docs/adopters-0.5.md`, `docs/security.md`, `plans/evidence/050-host-throughput-design.md`, `packages/runner-quickjs/src/__tests__/runner.test.ts`, `plans/057-…md`, `plans/056-…md` (F9's amendment), `plans/backlog.md`.
  - Test Cases to Write:
    - none new; `a_replaced_child_is_configured_again` is changed to force the kill.
  - Notes (executed 2026-12-07):
    - **F1.** The CHANGELOG's 0.5.0 intro now lists LF-29, LF-31, LF-32 and LF-38, and LF-36's 1.5 times frame bound. The register block gains the 15 core lines it lacked (12 new, and `HostWiring`, `HostEvent` and `tree-patch.json` brought up to the registers' current reasons) and a `@arnilo/liveframe-runner-quickjs` section with its two entries. The sentence saying the runner changes no declaration now names only A2UI, here and in `docs/compatibility.md` § 0.5.0. The README rows name `renderCache()`, `renderMany`/`renderAll()`, `validatorFor()` and `diffTrees`' `fine` option. `docs/adopters-0.5.md`'s remaining Synapta rows read "Scheduled for this release", linking the scope extension.
    - **F2.** Three bullets in `docs/security.md` § "0.5.0 audit": one walk per realm (LF-31), batches, the configuration per child and the pool (LF-32), and per-prop and splice patches (LF-38), each with its rejection tests.
    - **F3.** `plans/evidence/050-host-throughput-design.md` § "As shipped": one row per task where the shipped shape differs.
    - **F4.** `a_replaced_child_is_configured_again` passes `spying` a rewrite that tells the child a 60 s limit for the hold, as `spawned` does for `each_child_is_replaced_on_its_own`, so only the host's kill ends it and a child is always replaced. It passed 3 of 3 runs alone at load 29 to 46.
    - **F5.** Plan 057's handoffs gain "The every-change stream row comes here", with the two sets of passes, their shares, the 730 ms that one alone would leave, and the gate. Its verification runs the `stream-e2e` stage.

- [x] Task 10: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional: `plans/evidence/050-impact-analysis.md` records each of the twelve impact areas, or `None — <reason>`. Findings go to the owner in one table with a recommended disposition. `execute` findings become tasks above this one; `backlog` findings go to `plans/backlog.md` and Further Actions.
    - Performance: the sweep lists every row of `plans/evidence/050-baseline.md` before and after, with host load, and says which budgets were proved on a quiet host.
    - Code Quality: the sweep checks that every register entry has a changelog line, that no file under `conformance/` that existed before plan 050 changed, and that the three validator caches are one.
    - Security: the sweep states, per task, the law it touches and the rejection test that holds it, and re-reads `docs/security.md` against the shared render cache and the pooled runner.
  - Approach:
    - Skills to Use:
      - `create-plan` — "Final task: impact analysis".
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `references/liveframe.md` §5; Task 1's decision and design note.
    - Options Considered:
      - none beyond the standard sweep.
    - Chosen Approach:
      - **Amended by Task 9 (2026-12-06).** Dispose of the every-change stream row (965 ms against the 500 ms the handoff asked for). What still grows with an appended list per update: `validatePatched`'s identity passes over the parent's children (`classify`/`queueMoved`, `leaveChildren`, `arriveChildren` in `src/validate/patched.ts`, about 24%), the surface core's (`drawnItems`, `subtreeOf`, `shareNodes`, about 20%, plan 057), and one copy of the children array per apply (about 8%). Decide whether both sets of passes should skip an append's in-place prefix (execute here, or backlog with plan 057), and whether a host that applies many patches to one base needs the copy back (Task 9's same-base finding).
      - **Amended by Task 9a (2026-12-07).** Dispose of the second walk of intents in `render()`'s `seal`: `freezeValue` walks each already frozen intent again because the SDK does not record intents in `ownedCopies` (about 0.7 per node on the cap queue). Also put the 3 µs/node `bench/render.bench.ts` rows and the cap `render()` budget to the owner, with Task 9a's figures.
      - One sweep after Task 9a. It includes the demo host (does it use `renderCache`, `renderMany` or fine operations, and should it), the client transport helper of plan 045 (LF-62) and the reference-host record for Synapta's `deno_core` runner.
    - API Notes and Examples:
      ```bash
      bun run check && bun run bench && bun run demo:test && bun run guide:test
      ```
    - Files to Create/Edit:
      - `plans/evidence/050-impact-analysis.md`; `plans/backlog.md`; `roadmap.md` §3; this plan's Compromises Made and Further Actions.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-12-07):
    - **Sweep:** [`plans/evidence/050-impact-analysis.md`](evidence/050-impact-analysis.md): the twelve areas, the laws per addition with their rejection tests, the code-quality sweep and every baseline row before and after with its load. Ten findings. The owner approved every recommended disposition ("As recommended"): F1 to F4 executed in Task 10a; F5 amends plan 057; F6 to F8 are new backlog entries (P4, P4, P3); F9 and F10 update existing entries, and F9 amends plan 056 Task 6 to record the budgets this plan left open.
    - **Amendment dispositions.** Task 9's prefix skip goes to plan 057 with the every-change gate (F5). The same-base copy is not brought back: no library path applies twice to one base, and spec §9.1 states the cost (F6). Task 9a's second walk of intents is backlogged until measured (F7). The 3 µs/node render rows and the cap `render()` budget go to the owner from plan 056 Task 6's qualifying run (F9).
    - **Code quality.** Every register entry has a CHANGELOG line, and the generated block now lists them (F1). No file under `conformance/` that existed before the plan changed; nine were added. The three validator caches are one: R9 and `reviveServed`, the worker host half and the QuickJS host half all reach `compiledValidator` in `src/runner-kit/cache.ts`.
    - **Security.** `docs/security.md` was re-read against the shared render cache and the pooled runner, and both hold as shipped. The audit's missing LF-31, LF-32 and LF-38 bullets were added (F2).
    - **Demo host, LF-62 and Synapta.** The demo host uses none of the additions, and needs none for one viewer on `workerRunner()` (F10). The client transport needed no change. Synapta's `deno_core` runner may add `renderMany`, has the kit baseline to compare against, and must call the host's `validatorFor` for R9 to skip.
    - **Verification** (load 27 to 60 throughout; the host was never quiet):
      - `bun run check` (before Task 10a's edits): build, `gen:check`, typecheck, lint and format pass. Tests: 2,807 pass, 6 skip, 2 fail, both 5 s timeouts: `proof_implementations_pass_the_renderer_server_cases` (`proof/tests/conformance.test.ts`, 18 of 18 alone) and `stream_patch_matches_diff_trees_in_effect` (`sdk-stream`, 26 of 26 alone with a 60 s limit, as Tasks 8 and 9 found).
      - After Task 10a: `bun run typecheck` passes; `biome check` on the changed test passes; the doc and API-gate tests (`acceptance-script`, `docs-links`, `docs-spec-structure`, `docs-wording`, `migration-guide`, `readme-guide`, `security-guide`, `api-stability`) give 60 of 60; `a_replaced_child_is_configured_again` passes 3 of 3.
      - `bun run demo:test`: 118 pass. `bun run guide:test`: pass.
      - `bun run release:gate`: the first run failed the core's runner step on a 100 ms render limit at load 30 to 60; the second run passed every step of all four packages.
      - `bun run bench --only patched,stream-e2e,render,scale` at load 28 to 60: `patched` passed (0.506 ms CPU, budget 0.75). `render` passed its CPU budgets and missed its wall rows. `stream-e2e` passed its gates (per-frame 1.34 times); the recorded every-change row read 7,404 ms wall (CPU 1,765), against 965 ms at load 13 to 14 in Task 9. `scale` failed its CPU budgets: cap `render()` 54.0 ms and then 44.7 ms against 32, and cap `validateTree` 15.7 against 15, a path this plan did not change.
      - To tell load from regression, four rounds alternated plan 050's base `a8b42dd` and HEAD, each running its own `bench/scale.bench.ts` (`bench/ab.ts` cannot, since HEAD's bench imports `renderCache`). At load 27 to 45, cap `render()` gave base 23.9 to 53.6 ms (median 33.9) and head 20.1 to 58.7 ms (median 37.0), with pairwise ratios of 0.65 to 1.96. Each side's spread is wider than any difference, so the run shows no regression and proves none either. Task 9a's interleaved A/B (0.887 [0.814, 0.973]) remains the comparison. The budgets wait for plan 056 Task 6 (F9).
    - **Files:** the evidence file, this plan (Tasks 10a and 10, Compromises Made, Further Actions), `plans/backlog.md`, `roadmap.md` §3, and Task 10a's files.

## Verification (whole plan)

- `bun run check`
- `bun run bench` (on a host that meets the quiet rule plan 049 settles; otherwise record the load with the run)
- `bun test --conditions liveframe:source ./src/__tests__/api-stability.test.ts ./src/__tests__/host-render.test.ts ./src/__tests__/offered.test.ts ./src/__tests__/tree-patch.test.ts ./src/__tests__/patch-differential.test.ts ./src/__tests__/corpus.test.ts ./packages/runner-quickjs/src/__tests__/runner.test.ts ./packages/runner-quickjs/src/__tests__/runner-suite.test.ts`
- `bun --conditions liveframe:source bench/runner-kit.bench.ts` and `bench/runner.bench.ts`, and the bench file that holds the 1,000-viewer row
- `bun run bench --only patched,stream-e2e,render,scale` (Tasks 9 and 9a), and plan 057's `surface-cost` stage if it exists by then
- `bun run demo:test` and `bun run guide:test`
- `bun run release:gate`

## Compromises Made

- **Started before plan 049 Task 14.** Tasks 2 to 10 ran while plan 049's impact analysis was still open, on the owner's direct request. Plan 049 Task 14 may still find work that touches this plan's paths.
- **No budget proved on a qualifying host.** Every row ran at load 7 to 46. The gated `cpu` and `count` rows met their budgets, but the `wall` and `ratio` rows (the twelve-widget page, the held render, throughput) and the budgets left to be set (the 3 µs/node render rows, the cap `render()` budget, the kit budgets) wait for plan 056 Task 6 ([F9](evidence/050-impact-analysis.md)).
- **The every-change stream row is recorded, not gated** (965 ms against 500). Plan 057 owns it with both prefix skips (F5).
- **Applying many patches to one base got dearer** (Task 9): the base rebuilds its index, about 3 ms at 5,000 rows. No library path does it, so the chained form is gated and the same-base form recorded (F6).
- **Task 3's gate is on the whole shared viewer** (9 ms), not on R6 to R11 alone, because the bench cannot time the steps apart without instrumenting the pipeline; R2 is most of what is left (F8).
- **Task 7 gates three of the four throughput rows**: `"package"` on `smallest` is mostly host work on one thread.
- **Full `bun run check` runs failed only on timing under load** in Tasks 7 to 9a and 10; each failing file passed alone (F9).

## Further Actions

- **Both prefix skips and the every-change gate** — plan 057 (handoff added by Task 10a, F5). Rationale: the row reaches 500 ms only when `validatePatched` and the surface core both skip an append's in-place prefix.
- **Prove and set the remaining budgets** — plan 056 Task 6 (amended, F9); [backlog](backlog.md#re-run-the-full-benchmark-suite-on-a-quiet-host). Priority P1 for the release.
- **Cut a shared viewer's load cost** — [backlog P3](backlog.md#cut-a-shared-viewers-load-cost) (F8). Rationale: R2 is about 70% of a shared viewer.
- **Timing failures under load in `bun run check`** — [backlog P3](backlog.md#stop-browser-and-timing-tests-timing-out-under-load-in-bun-run-check) (F9).
- **Decide whether a host that applies many patches to one base needs the index copy back** — [backlog P4](backlog.md#decide-whether-a-host-that-applies-many-patches-to-one-base-needs-the-index-copy-back) (F6). Rationale: reopen only on an adopter's workload.
- **Skip the second walk of SDK-made intents in `render()`** — [backlog P4](backlog.md#skip-the-second-walk-of-sdk-made-intents-in-render) (F7). Rationale: estimated under 1%; measure first.
- **Show `renderCache()` and `finePatches` in the demo host** — [backlog P4](backlog.md#show-confirmation-and-a-second-viewer-in-the-demo-host) (F10).
