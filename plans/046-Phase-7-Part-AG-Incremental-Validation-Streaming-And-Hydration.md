# Phase 7 Part AG: Incremental Validation, Streaming and Hydration

Depends on: plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md) Task 1 (the 0.5.0 scope decision, `scripts/release/api/register-0.5.0*.json`, `docs/migration-0.5.md` and `docs/adopters-0.5.md`), plan [042](042-Phase-7-Part-AC-Release-0-4-1.md) (LF-36's 0.4.1 half: the guide's coalescing loop) and plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md) (LF-62: the client transport helper that Task 4 moves onto the new path). Followed by plan [047](047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md). Source: `plans/requests/synapta-0.4.0-requests.md`, items LF-35, LF-36 (0.5.0 half) and LF-39.

## Objectives

- Approve one design for the three spec statements this plan changes, before any of them is built.
- Accept a patched tree by checking only the nodes its patch touches, with law 2 intact.
- Let a host pull streamed trees at its own rate, and let the stream write its own patch.
- Gate a whole streamed surface end to end, host and client together.
- Draw each implementation once when a server-rendered surface hydrates.
- Prove `<Surface>` under streaming server rendering and inside a Suspense boundary.

## Expected Outcome

- `plans/evidence/046-incremental-acceptance-design.md` and an approved decision log fix the acceptance record, the `validatePatched` contract, the stream's pull form and the hydration rule.
- `validatePatched(base, patch, validator, options?)` is a root export. It returns the same result as `applyPatch` followed by `validateTree`, errors included. When the base is known it skips the walk: its cost is the touched nodes, the sibling count of each touched parent and one copy of the base's id index (about 10 ns a node, design M1.3).
- `<Surface>`, `createSurfaceCore` and `/dom`'s `mount` accept a tree this validator has already accepted without walking it again.
- `streamElements` no longer builds a tree per chunk. `push()` says whether anything changed; `take()` returns the tree and the patch from the last taken tree.
- `bench/patched.bench.ts` gates a one-row patch at 4,900 nodes under 1 ms. `bench/stream-e2e.bench.ts` gates a 4,003-node stream under 500 ms in total and, with one take per 1,024 characters, its patch bytes under 2.5 times the document. The request's 1.5 times bound moves to plan [050](050-Phase-7-Part-AK-Release-0-6-0-Scope-And-Host-Throughput.md) with a multi-node insert (decision 2026-11-29, design B).
- A hydrating `<Surface>` draws each implementation once. Only implementations that declare portal use draw again after mount.
- The renderer suites hold a streaming server-rendering case, and `docs/renderer.md` says which overlay content is absent from server markup.

This plan implements the rendering-and-scale part of the proposed 0.5.0 work in roadmap Phase 7. It changes three spec statements: §9.1 ("There is no renderer patch prop or incremental validation", `docs/spec.md:1434`), §7.2 (the `streamElements` contract, `docs/spec.md:792-800`) and §11 (hydration draws the tree twice, `docs/spec.md:1631`). The request does not list these among the decisions needed, but the survey found the spec rules each one out in words, so Task 1 records the decision. Two changes break a public contract (the `push()` result and the `portal` prop) and each carries a register entry, a migration heading and a CHANGELOG line. Not in this plan: finer patch operations (LF-38, plan [050](050-Phase-7-Part-AK-Release-0-6-0-Scope-And-Host-Throughput.md)), repair during a stream (LF-58, plan [054](054-Phase-7-Part-AO-Template-Language-Data-Bound-Surfaces-And-Stream-Repair.md)), server rendering for `/dom` (LF-40, plan [052](052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md)) and the adopter-scale bench set (LF-41, plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md)). No version is bumped and nothing is published. Spec sections touched: §7.2, §9.1, §10, §11, §13.

## Rules for every task

1. **Law 2 is the bound.** A renderer reads a tree only after a validator this library copy compiled has accepted it. An incremental accept is allowed only where the plan can name what proves the base was accepted by the same validator (Task 2). Every other case walks the whole tree, as today.
2. **No fourth implementation of the tree rules.** Spec §10 names three (`docs/spec.md:1398`) and `src/__tests__/tree-rule-parity.test.ts` holds them together. The incremental path calls the arrival walk's own functions on the touched nodes. It adds no rule and copies none.
3. **Register and migration.** Each declaration change has an entry in `scripts/release/api/register-0.5.0.json`. A `changed` entry names an exact heading in `docs/migration-0.5.md`, with a before, an after, a sample CI parses, and an adopter checklist, written in the same task.
4. **Time is gated in `bench/`.** No test under `bun run check` asserts elapsed time. Counts (renders, tree builds, nodes walked) may be asserted anywhere.
5. **Proposals until Task 1 closes.** The shapes in Tasks 2 to 9 are the proposal Task 1 puts to the owner. If the decision changes a shape, amend the affected task's criteria, files and tests before it starts.

## Handoffs from sibling plans

The sixteen plans of this family were drafted in parallel from one request document. These are the points the other plans' surveys raised that bear on this one. Settle each before the task it names starts. Where a sibling plan has changed since, its file wins and this list is amended.

- **Give `push()` a result that can grow.** Task 5 proposes `Result<boolean>`. Plan [054](054-Phase-7-Part-AO-Template-Language-Data-Bound-Surfaces-And-Stream-Repair.md) (LF-58) needs `push()` to return the errors of nodes it dropped. An object such as `{ changed }` lets 0.6.0 add `errors` as a widening; a bare boolean makes it a second break. Task 1 puts the object form to the owner as the default. **Settled 2026-11-29:** `Result<{ readonly changed: boolean }>`.
- **Extend plan [042](042-Phase-7-Part-AC-Release-0-4-1.md)'s bench and baseline.** Task 7's gate goes into `bench/stream-loop.bench.ts`, compared with `plans/evidence/042-stream-loop-baseline.md`. Task 5 rewrites the coalescing loop plan 042 put in `docs/sdk.md`.
- **The acceptance record is read by later plans.** Plan [050](050-Phase-7-Part-AK-Release-0-6-0-Scope-And-Host-Throughput.md) (LF-31) skips the host's repeat validation on its proof, so the record holds the limits a tree was accepted under. Plan 050 (LF-38) extends the carried index to its `prop` and `splice` operations and treats each as touching one node. Plan [047](047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md) extends the differential test with the parent rule.
- **Plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md)'s client transport moves to `validatePatched` in Task 4.** It runs first on `applyPatch` and whole validation.
- **If the 1.5 times byte bound fails on framing alone**, the fix is a multi-node insert, a patch format change that belongs with plan [050](050-Phase-7-Part-AK-Release-0-6-0-Scope-And-Host-Throughput.md)'s LF-38. Record the measured ratio in Task 1 either way. **Settled 2026-11-29:** it fails on framing alone (about 2.05 times at any frame size; design M2 and B). Plan 046 gates under 2.5 times at 1,024-character frames, and plan 050 adds the multi-node insert and the 1.5 times gate.
- **The `portal` declaration reaches three other plans.** Plan [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md)'s overlay helpers (LF-50), plan [052](052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md)'s DOM registry for the starter (LF-40) and plan [055](055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md)'s overlay capture all draw overlays. Fix the declaration's name in Task 1.
- **Stored documents** (plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md), finding S2): the `push()` result and the `portal` prop are API breaks with migration headings. No stored document changes here.
- **Plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md) expects** the end-to-end stream bench as a file under `bench/` and the hydration draw count measured on the production build.

## Tasks

- [x] Task 1: Design incremental acceptance, the pull stream and single-draw hydration, and record the decision (LF-35, LF-36, LF-39)
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/046-incremental-acceptance-design.md` states, for each item, the contract, the rejection cases, the spec text that replaces today's, and the measurements below.
      - **Acceptance record (LF-35).** What is stored per accepted tree and validator, who may write it, and why a JSON copy, a tree from another realm, a wrapped validator and a validator from another library copy are all "unknown".
      - **`validatePatched` (LF-35).** The signature, the rule "equal to `applyPatch` then `validateTree`, errors included", and whether a successful call moves the record from the base to the result or copies it (the proposal is a move; see Task 3).
      - **Pull form (LF-36).** Whether `push()` changes its result (the proposal, a break) or keeps it and gains `take()` beside it (additive). The owner chooses.
      - **Portal declaration (LF-39).** Whether `implement()` takes `{ portal: true }` and drops `portal` from the props of every other implementation (the proposal, a break), or hydration keeps two draws.
      - The note records two measurements made before anything is built: the split of the 7.9 ms the request reports for a one-row patch at 4,903 nodes (apply, validate, reuse pass, context build), re-run because the request's figure is an audit run; and the patch bytes of the 4,003-node stream with one `take()` per frame, as a ratio of the document's bytes.
      - A decision log, written with `create-decision-log` and created only after the owner approves, records the four choices and the three spec statements that change. A decline of any item is a valid outcome: the log then says who owns the problem, and the item's tasks are closed as declined.
    - Performance: n/a — design and measurement. The two measurements are recorded with the host's load, as indicative figures.
    - Code Quality: one design note and one decision log. No code changes except throwaway measurement scripts, which are not committed.
    - Security: the note states, per item, the law it touches and what fails closed. For LF-35 it names the exact condition under which a walk is skipped.
  - Approach:
    - Skills to Use:
      - `create-decision-log` — three spec statements change and two public contracts break.
      - `liveframe-execution` — routes to `references/formats.md` (validator) and `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - React 19.3.1 (`/reactjs/react.dev`, checked 2026-11-22): `renderToPipeableStream(node, { onShellReady, onShellError, onAllReady, onError, bootstrapScripts })` returns `{ pipe, abort }`; `hydrateRoot(container, node, { onRecoverableError })`. The lookup did not return the `useSyncExternalStore` server-snapshot section; read it first, because `<Surface>` detects hydration with it (`src/react/renderer.tsx:352`).
      - The installed `react-dom@19.3.1` exports `renderToPipeableStream` and `renderToReadableStream` under the `bun` condition (`node_modules/react-dom/server.bun.js`).
    - Documentation Reviewed:
      - `docs/spec.md:1434` (§9.1), `:792-800` (§7.2), `:1631` (§11), `:1465` (§10, three implementations), `:1428` and `:1473` (accepted trees stay immutable while in use). Plan 045 moved these lines since this plan was drafted (`:1370`, `:784-792`, `:1550`, `:1398`, `:1364`, `:1406`); the wording is unchanged.
      - `decision-logs/2026-10-30-1928-tree-patch-format.md` (patches are optional; the renderer takes a whole tree); `plans/evidence/035-browser-baseline.md` ("Hydration keeps its two passes, as spec §11 requires").
      - `src/surface/core.ts:732-740` (`check` validates every new input whole); `src/validate/offered.ts:18` (the existing per-tree `validated` record); `src/validate/patch.ts:51` (an index copy per apply).
    - Options Considered:
      - Build without a decision, as the request's item list implies — rejected: the spec says in words that there is no incremental validation and that hydration draws twice. The skill stops on a spec conflict.
      - Three decision logs — rejected: one release, one reviewer, and the three items share the acceptance record and the benches.
    - Chosen Approach:
      - One design note and one decision before Task 2, as plans 037 to 039 did.
    - API Notes and Examples:
      ```ts
      // The proposals the owner sees.
      validatePatched(base: UiTree, patch: unknown, validator: CompiledValidator, options?: ValidateTreeOptions): Result<UiTree>;
      type ElementStream = {
        push(chunk: string): Result<{ readonly changed: boolean }>; // changed: what can be drawn changed (approved shape)
        take(): { readonly tree: UiTree; readonly patch?: TreePatch } | undefined;
        end(): Result<UiTree>;
      };
      implement(definition, Component, { portal: true });
      ```
    - Files to Create/Edit:
      - `plans/evidence/046-incremental-acceptance-design.md`: new.
      - `decision-logs/<date>-incremental-acceptance-pull-stream-and-hydration.md`: new, after approval.
      - This plan: amended tasks if the decision changes a shape.
  - Test Cases to Write:
    - n/a — decision task.
  - Notes (executed 2026-11-29):
    - `plans/evidence/046-incremental-acceptance-design.md` holds the design (rules `A.*`, `V.*`, `S.*`, `H.*` and `B.*`), both measurements, the spec text that replaces today's, and the register table. `decision-logs/2026-11-29-0216-incremental-acceptance-pull-stream-and-hydration.md` records the owner's approval. The owner chose every proposal: the record as designed, copied on `validatePatched` success, `push(): Result<{ changed }>` with `take()`, `implement(…, { portal: true })`, and the byte gate below.
    - **M1, accepting a one-row patch at 4,903 nodes** (load 10 to 14, indicative): apply 1.0 ms, validate 5.4 to 5.6, reuse pass 0.9, context build 1.6; 9.3 ms in total, against the request's 7.9. The 1.0 ms of `applyPatch` is the index **build** for each new tree. Copying a 4,903-entry index costs 0.05 ms, so Task 3 copies the record rather than moving it. With validation skipped, the core still takes 1.9 to 2.1 ms (reuse 0.75, build 1.1 to 1.3), so Task 4's identity early return must cover `branch` as well as `shareNode`.
    - **M2, patch bytes of the 4,003-node stream:** 3.10 times the document with a take per 128 characters, 2.26 per 1,024, 2.16 per 4,096, 4.28 per change. Inserted nodes alone are 1.14 times and the operation fields about 0.9 times, so 1.5 times is unreachable with the four operations. Gzip gives 1.7 to 2.5 times. A multi-node insert is estimated at 1.33 times per 1,024 characters. Task 7 now gates under 2.5 times at 1,024-character frames, and plan 050 owns the 1.5 times gate.
    - Findings that amend later tasks (applied above): Task 2 removes `markValidated` from `reviveServed`, `checkOffered` reads membership only, and the index carries `parentId`. Task 3 copies the record. Task 4 extends the early return to the context build. Task 5's `push` shape is settled, and taken trees are **not** recorded: the draft contradicted Task 2's two-writer rule, and recording them would trust the stream build in place of the walk (design S.5). Task 7 has the new frame and byte gate. Task 8 must keep drawing the tree once hydrated, even before the portal ref is set (design H.5). The spec line numbers this plan cited moved with plan 045 and are corrected.
    - No spec, code or register change in this task. The measurement scripts were throwaway and are not committed. The design note gives each method, and Tasks 4 and 7 replace them with committed benches.

- [x] Task 2: Record what each validator accepted, and let the surface core read it (LF-35)
  - Acceptance Criteria:
    - Functional:
      - One module-private record holds, per accepted tree object and per validator, the totals the walk already counts: nodes, bytes, deepest level, expression nodes, the id index, the ids that carry `when`, the `refProps` references and the focus mark.
      - Only two places write it: the compiled whole-tree walk when it returns `ok` (`src/validate/tree.ts:113`), and `validatePatched` (Task 3). No export writes it and no public type shows it. `markValidated` and its one caller, `reviveServed` (`src/host/served.ts:73`), are removed: that caller has just run the walk, which now writes the record itself (design A.3).
      - It is keyed by the tree object's identity and by the validator's entry in the facts table (`src/validate/compile.ts:123`). A JSON copy of an accepted tree, a tree from another realm, a validator wrapped in another object and a validator from another copy of the library all read as unknown.
      - `checkOffered` reads this record in place of its own `validated` map (`src/validate/offered.ts:18`, `:38-44`), as membership only: it ignores the totals, because comparing them with the default limits would newly reject a tree a host accepted under larger ones (design A.5). Its results do not change.
      - The surface core's `check` (`src/surface/core.ts:732-740`) skips the walk when the input is known to its validator and the recorded totals fit the `limits` it would pass. A known tree whose totals exceed those limits is walked, so the error is the one a walk gives.
      - `/dom`'s `mount` and `<Surface>` gain this through the core, with no change of their own.
      - The spec's existing rule covers mutation: an accepted tree stays immutable while in use (`docs/spec.md:1364`, `:1406`). §10 says the record is about an object and that changing an accepted tree afterwards is a caller error, as it already is for `core.accept` and `checkOffered`.
    - Performance: writing the record adds no second walk. `bench/validator.bench.ts` stays within its budget, checked with `bench/ab.ts` against the task's base commit. The id index the record holds replaces the separate index `applyPatch` builds (`src/validate/patch.ts:8-24`), so a tree is indexed once.
    - Code Quality: one file owns the record (`src/validate/accepted.ts`); `offered.ts` and `patch.ts` read it. The walk fills it from the context it already keeps (`src/validate/tree.ts:36-60`). No new walk and no new rule.
    - Security: law 2. The record is the only thing that lets a walk be skipped, so its tests are the rejection tests: each "unknown" case above is walked, and a forged record cannot be built from data because the map is not reachable from any export.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md` for the validator.
      - `safe-refactor` — `checkOffered` and `applyPatch` move onto one record with their behaviour pinned first.
    - Library Documentation to Check Before Implementation:
      - none; read `src/validate/tree.ts:63-114`, `:167-226`, `src/validate/offered.ts:14-44`, `src/validate/patch.ts:7-29`.
    - Documentation Reviewed:
      - Task 1's design. Spec §10 and §11 ("validate before reading any tree field", `src/surface/core.ts:625-628`). Plan 036 Task 1 (one fail-closed table for validator facts).
      - `bench/streaming-client.tsx:98-99` replaces `validator.validateTree` by assignment to time it. The record must be written inside the compiled walk, not by a wrapper, so that replacement cannot forge it.
    - Options Considered:
      - A flag on the tree object (a symbol or a hidden property) — rejected: data can carry a property, and `structuredClone` or a framework may copy it. A module-private `WeakMap` cannot be forged from data.
      - Record only a boolean, as `offered.ts` does today — rejected: a tree accepted under large limits would then be accepted by a core with small ones. Totals let any later limit be checked in constant time.
      - Freeze every accepted tree so the record cannot go stale — rejected: a deep freeze is a second walk, and spec §9.1 says application neither mutates nor freezes caller objects.
    - Chosen Approach:
      - One record with totals, written by the walk, read by the core, `checkOffered` and `applyPatch`.
    - API Notes and Examples:
      ```ts
      // src/validate/accepted.ts — internal, not exported from any subpath.
      type Accepted = { nodes: number; bytes: number; depth: number; expressions: number; index: Map<string, Entry>; gated: Set<string>; references: Reference[]; focus: string | undefined };
      /** @internal */ export function acceptedBy(tree: UiTree, validator: CompiledValidator): Accepted | undefined;
      ```
    - Files to Create/Edit:
      - `src/validate/accepted.ts`: new; the record and its internal reader.
      - `src/validate/tree.ts`: write the record on success; keep the deepest level reached.
      - `src/validate/compile.ts`: give the compiled walk the validator's facts entry as its key.
      - `src/validate/offered.ts`: read the record; remove `validated`.
      - `src/validate/patch.ts`: read the record's index when the base is known; keep `indexTree` for an unknown base. Index entries become `{ node, parentId }` in place of a parent `Entry`, so carrying the index (Task 3) replaces only the touched path's entries (design A.5).
      - `src/host/served.ts`: drop the `markValidated` call.
      - `src/surface/core.ts`: `check` skips the walk on a known input whose totals fit.
      - `docs/spec.md`: §10 (the record and the immutability rule), §11 (an arrival known to the surface's validator is not walked again).
      - `scripts/release/api/register-0.5.0.json`: no entry expected (no declaration changes); confirm with the API gate.
  - Test Cases to Write:
    - `accepted_tree_is_not_walked_again_by_its_validator`: a spy on the node check counts zero calls on the second `core.accept` of a new core over the same tree; fails if the record is not read.
    - `json_copy_of_an_accepted_tree_is_walked`: fails if the record follows a copy.
    - `tree_accepted_by_another_validator_is_walked`: two validators over one catalog; fails if the record ignores the validator.
    - `wrapped_validator_is_unknown`: `{ ...validator }` still draws the fallback (plan 033 D5) and writes no record.
    - `known_tree_over_the_cores_limits_is_rejected_with_the_walks_error`: accepted at 5,000 nodes, offered to a core with `limits.nodes: 10`; fails if totals are not compared.
    - `check_offered_results_are_unchanged`: the existing `offered.test.ts` cases, plus one that a mutated-then-reoffered tree behaves as it does today.
  - Notes (executed 2026-11-29):
    - **What changed.**
      - `src/validate/accepted.ts` (new) holds the record and imports no values.
      - The compiled walk records each tree it accepts. `compileTree` gains a `key` argument, which `compileValidator` passes as the validator's facts entry. The record holds the walk's own id `Set` and the deepest level, which the walk now tracks.
      - `acceptedWithin` in `src/validate/tree.ts` (the owner of `DEFAULT_LIMITS`) compares the totals with a merged budget, the way the walk does. It also treats a limit that is not a positive safe integer as unknown, so the walk reports it.
      - The core's `check` skips the walk on a known input. It reads the key from the facts it already caches per core (`knownFacts`), so the facts table is still read once per core (`surface_core_reads_the_validator_facts_once_per_core`).
      - `checkOffered` reads membership only. `markValidated` and its `reviveServed` call are gone.
      - `applyPatch`'s index entries are `{ node, parentId }` in place of a parent `Entry` (`Entry` and `TreeIndex` are exported internally from `patch.ts`). It still builds the index once per tree on first use and keeps it.
      - Spec §10 gains "Accepted trees", and §11's `core.accept` says a known tree within the limits is not walked again.
      - No declaration changed, so there is no register entry.
    - **Deviation from design A.1 and the performance criterion: the record holds the id set, not the node index.**
      - The first version built `{ node, parentId }` entries in the walk and recorded them. `bench/ab.ts HEAD bench/validator.bench.ts` (load 9 to 55) measured the walk slower: `agent-home.compiledCpuMs` 1.041 [1.007, 1.164], `core-queue.full.compiledCpuMs` 1.053 [1.006, 1.117] and `git-status.compiledCpuMs` 1.045 [1.016, 1.087], against the bench's 1.02 threshold. That is about one allocation and one `Map.set` per node.
      - `applyPatch` and `findNode` take no validator, so they could not have reached an index keyed by facts entry anyway.
      - So the walk keeps its id `Set`, and `patch.ts` builds the node index once per tree, on first use, as before. A tree is still indexed once.
      - `acceptedBy(tree, key)` takes the facts entry rather than the validator, so `accepted.ts` imports nothing.
    - **`applyPatch` on a base with duplicate ids.** That case is out of contract (the base must be validated). Its working index maps an id to one entry or to several. A duplicated ancestor is resolved by which candidate's children hold the node, and a removed subtree takes one entry per child. `apply_patch_resolves_a_duplicated_ancestor_by_its_children` pins the old behaviour and passes on the base commit too. A validated base and its JSON copy give equal results (`apply_patch_on_a_validated_base_equals_its_copy`).
    - **One result changes, as design A.5 intended.** A host that validated a tree itself under larger limits used to have `checkOffered` walk it again under the defaults and reject it. Now the record answers, as it already did for a tree `reviveServed` revived (`check_offered_reads_a_tree_its_validator_accepted_under_larger_limits`). Task 3's LF-35 CHANGELOG row carries this (amended above).
    - **Changed counts.** `surface_core_work_per_arrival_and_event_is_unchanged` moves only by what the record adds: `freezes`, `weakMapGet` and `weakMapSet` rise by 1, 2 and 2 for each arrival.
    - **Bench.** `bench/ab.ts HEAD bench/validator.bench.ts --gate` on the five walk rows, at load 15 to 35, gave **inconclusive**, not pass.
      - The host was too busy for a verdict: the control intervals reached 1.5 to 1.9.
      - Unlike the entry-building version above, no gated interval lies wholly above 1.0. `agent-home.compiledCpuMs` was 1.036 [0.921, 1.489] and `core-queue.full.compiledCpuMs` 1.017 [0.965, 1.066].
      - `applyPatch.medianMs` was 0.846 [0.798, 0.937].
      - The walk now adds only the depth compare per node and one frozen object and one `WeakMap` write per tree.
      - Re-run on a quiet host before plan 049's release gate.
    - **Tests.** `src/__tests__/accepted.test.ts` has the five named cases plus `a_rejected_tree_is_not_recorded` and `the_record_holds_the_walks_totals`. The `checkOffered` cases are in `offered.test.ts` and the `applyPatch` cases in `tree-patch.test.ts`. `bun run check` passed: 2,457 pass, 6 skip, 0 fail (typecheck, lint, format, gen and tests).
    - **For Task 3.**
      - The base's node index is `patch.ts`'s cache (`indexTree`). The first `validatePatched` on a known base builds it, at the 1.0 ms of M1. After that the result's index is carried: `new Map(index)`, with the touched path's entries set and the inserted and removed subtrees' entries added and deleted, stored in that cache for the result.
      - The result's `Accepted.ids` is copied and edited the same way.
      - Task 4's 1 ms gate is measured on a stream of patches, so it pays that one build only on the first patch. `Accepted.references` holds each reference's `path` as the walk saw it, so a move or insert above a referring node leaves that path stale. Task 3 must re-derive the pointer of any error from the whole walk (V.5 already requires that) and must not report a recorded path.

- [x] Task 3: Add `validatePatched`, which checks only what a patch touches (LF-35)
  - Acceptance Criteria:
    - Functional:
      - `validatePatched(base, patch, validator, options?)` is a root export beside `applyPatch`. For every input its result equals `applyPatch(base, patch)` followed by `validator.validateTree(result, options)`: the same `ok`, a deep-equal tree, and the same errors in the same order with the same pointers.
      - **Known base.** When Task 2's record holds `base` for `validator`, the call applies the operations and runs the walk's own node checks on the touched nodes only:
        - `set`: the node's own fields, its place under its parent, and its children's places when its kind changed;
        - `insert`: the whole inserted subtree at its depth, its ids against the id index, and the parent's child rules;
        - `remove`: the subtree's ids, references and totals are taken out, and the parent's child rules are checked;
        - `move`: the parent's child rules.
      - **Whole-tree budgets are kept, not recounted.** Nodes, bytes, deepest level and expression nodes are updated by each operation's difference and compared with `options.limits`. Id uniqueness uses the id index. References and the focus mark are re-checked against the id index and the `when` set after the last operation, over the references only.
      - **Fallback.** An unknown base, a patch that fails any check, or any state the incremental path does not model returns exactly what `applyPatch` then `validateTree` return. The incremental path decides only "accepted"; every error comes from the whole walk.
      - **The record is copied** (decision 2026-11-29; design V.6). On success the returned tree gets its own record: the base's index, `gated` set and references copied and edited, and the totals updated. The base stays known, so patching the same base twice is incremental both times. `docs/formats.md` says so.
      - `applyPatch` keeps its contract and its results.
      - Spec §9.1 replaces "There is no renderer patch prop or incremental validation" with the `validatePatched` contract. §10 says the incremental path runs the walk's node checks and is proved equal to it.
    - Performance: for a known base, the work is proportional to the nodes touched plus the sibling count of each touched parent, never to the tree. Task 4 gates it. An unknown base costs what `applyPatch` plus `validateTree` cost today.
    - Code Quality: placement is the root export (`src/validate/patched.ts`), host-API-free. The touched-node checks are the walk's functions (`enterNode`, `walk`, `checkReferences`, `checkFocus` in `src/validate/tree.ts`), called with a context seeded from the record. No rule is written twice (rule 2). `applyPatch`'s edit steps are shared, not copied.
    - Security: law 2. A tree is returned as accepted only when the base was accepted by this validator and every touched node passed the same checks a whole walk makes. Anything else is walked whole. Rejections tested: duplicate id, an id that is not a key path under its parent, an unknown kind, a child the parent's rules forbid, a node or byte or depth or expression limit crossed by the sum, a reference or focus mark whose target was removed or gained a `when`.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md`.
      - `lean-build` — the fast path accepts or defers; it never produces an error of its own.
    - Library Documentation to Check Before Implementation:
      - none; read `src/validate/patch.ts:40-149`, `src/validate/tree.ts:275-442`, `src/validate/bytes.ts`, `src/validate/bindings.ts:70-84`.
    - Documentation Reviewed:
      - Task 1's design; spec §9.1 (`docs/spec.md:1355-1370`); `docs/conformance.md:41` (tree-patch cases run `applyPatch` then whole validation).
      - The request's LF-35 figures (1.3 to 1.6 µs per node; 6.6 of 7.9 ms at 4,903 nodes) are from an audit run and were not re-run for the request. Task 1 re-measures them.
      - LF-38 (plan 050) lists "an index carried from one applied tree to the next". The 1 ms gate cannot hold while each apply copies and rebuilds the index (`src/validate/patch.ts:51`, `:8-24`), so the carry is delivered here, inside the record. Plan 050 extends it to the new operations.
    - Options Considered:
      - Produce errors on the incremental path — rejected: pointers and error order would have to match a document-order walk, which is a second implementation of the error rules. Failures are rare and the surface then asks for a whole tree (`docs/spec.md:1370`).
      - Move the record so the call is strictly proportional to the patch — rejected by Task 1 (design M1.3): copying the 4,903-entry index costs 0.05 ms. The 1 ms `applyPatch` cost today is the index build, not the copy, and a move would make a second patch of one base walk whole.
      - A `patch` prop on `<Surface>` — rejected: the app owns transport and ordering; plan 045's client helper (LF-62) is where a frame becomes a tree.
      - A separate small validator for patches — rejected by rule 2.
    - Chosen Approach:
      - Apply, check the touched nodes with the walk's functions, update the totals, copy the record; defer to the whole walk on anything else.
    - API Notes and Examples:
      ```ts
      import { validatePatched } from "@arnilo/liveframe";
      const next = validatePatched(current, patch, validator, { limits });
      if (next.ok) current = next.value; // pass to <Surface tree> or core.accept: no second walk
      else requestWholeTree(next.errors);
      ```
    - Files to Create/Edit:
      - `src/validate/patched.ts`: new.
      - `src/validate/patch.ts`: share the edit steps and the index with `patched.ts`.
      - `src/validate/tree.ts`: export the touched-node entry points internally.
      - `src/index.ts`: export `validatePatched`.
      - `scripts/validator-bundle.ts` or its entry (tentative — confirm how `/validator.bundle.js` is built): the bundle re-exports the root, so the new export must appear in it.
      - `docs/spec.md`: §9.1, §10, §13 (root export row).
      - `docs/formats.md`: the patch section (`:445-472`).
      - `scripts/release/api/register-0.5.0.json`: `added` for `validatePatched`.
      - `CHANGELOG.md`, `docs/adopters-0.5.md`: the LF-35 row. It also covers Task 2's record: an accepted tree is not walked again by its validator, and `checkOffered` now accepts a tree its validator accepted under larger limits than the defaults, where it used to walk it again and reject it.
  - Test Cases to Write:
    - `validate_patched_equals_apply_then_validate_over_the_corpus`: every case under `conformance/corpus/tree-patch/`, on a known and on an unknown base; fails on any difference in `ok`, tree or errors.
    - `validate_patched_equals_whole_validation_on_a_fuzzed_patch_stream`: seeded streams of valid and invalid patches (each rejection listed under Security) chained over the agent-home tree and a 4,900-node tree; after every step the result and the recorded totals equal a fresh whole walk's. Fails when the incremental path accepts what the walk rejects, or the reverse.
    - `validate_patched_walks_only_touched_nodes`: a node-check spy counts one call for a one-row `set` at 4,900 nodes; fails if the path walks the tree.
    - `validate_patched_falls_back_for_an_unknown_base`: a JSON copy of the base gives the same result through a whole walk.
    - `second_patch_on_the_same_base_is_also_incremental`: a node-check spy counts only the touched nodes on both calls, and both results equal a whole walk's; proves the copy and that the base's record is not edited.
    - `apply_patch_results_are_unchanged`: `patch-differential.test.ts` and the `conformance/patch/*.json` vectors pass untouched.
  - Notes (executed 2026-11-29):
    - **What changed.**
      - `src/validate/patched.ts` (new) holds `validatePatched`, exported from the root and so from `/validator.bundle.js`, which re-exports the root (`scripts/validator-bundle.ts`; no script change).
      - It applies the patch, then, for a known base (`acceptedWithin` with `options.limits`, and a valid `maxErrors`), classifies each result node against the base by id and parent id:
        - **reused**: the base's own object, so its subtree is unchanged;
        - **rebuilt**: a copy holding the base node's own fields by identity, made only to hold new children (`applyPatch`'s path copy);
        - **fresh**: every other node, which is set or inserted.
      - Two walks seeded from the record then run the walk's own functions.
        - The base's walk counts what leaves: the tree's fields and every node not kept, which covers set nodes' old versions and removed subtrees.
        - The result's walk, seeded with the rest, counts what arrives. Fresh nodes are checked in full. Rebuilt nodes are checked for their place (`structure.node`) and their children array (framing, forbidden children, count rules). A kept child under a parent whose kind changed is placed again.
        - `checkReferences` and `checkFocus` then run over the whole reference list.
      - Any error, a doubled claim on one base node, or a thrown error means a whole walk. On success the result gets its own record: the id set, `gated` set and references copied and edited, and nodes, bytes and expressions exact. The deepest level is kept as an upper bound (V.4).
      - `src/validate/tree.ts` exports the walk's entry points internally: `walk`, `add`, `checkReferences`, `checkFocus`, `totals` and `seededWalk`. `compileTree` registers its compiled parts under its facts key, so `seededWalk` runs the same checks. `TreeContext` gains `skip`, asked at the top of `enterNode`. A whole walk leaves it unset, so the hot path gains one optional-call check per node.
      - `src/validate/patch.ts`: `applyPatch` is now `applyIndexed`, which also returns the base's index carried to the result (touched entries point at their replacements). `validatePatched` keeps that index for the result through `keepIndex` only when the base was known and the result is recorded, since unique ids make the carried index exact. A chain of patches therefore builds the 1.0 ms index once (Task 2 note). `applyPatch`'s results and caching are unchanged.
      - Spec §9.1 replaces "There is no renderer patch prop or incremental validation" with the `validatePatched` contract. §10 says the incremental path runs the walk's checks and is proved equal to it, and §13's root row names `validatePatched`. `docs/formats.md`'s patch example now uses it. The register has `added` for `validatePatched`. The CHANGELOG has the LF-35 Added line and a Changed line for `checkOffered`'s larger-limits result (Task 2), and the `docs/adopters-0.5.md` LF-35 row is filled.
    - **Deviation: `validate_patched_walks_only_touched_nodes` counts two node walks, not one.** The base side walks the set node's old version to count its bytes and expression nodes out, as V.3 says for removed subtrees. So the count is the old row and the new row, and nothing else, not even the rebuilt root.
      - The compiled walk's node check is a closure that no spy reaches, so the test counts walks with a `Proxy` on each node's `props`, which `applyPatch` copies by reference and never enumerates.
    - **Proof.**
      - `src/__tests__/patched.test.ts` has the five named cases. The fuzzed stream runs 400 steps over agent-home and 60 over a 4,900-node tree, with sets, kind changes, `when` added and dropped, inserts (bad ids, duplicates, unknown kinds, menus without items, `describedBy` references), removes, moves, focus changes and a tight `nodes` limit. After each step the result equals `applyPatch` then `validateTree`, the record equals a fresh walk's totals (depth at least as large), and a known base with an accepted result is never walked whole.
      - The rejection cases cover each item under Security, plus a base object placed twice and a patch object copying a base node's own fields placed twice.
      - A mutation check removed each guard in turn: the reference check, the focus check, the re-placement after a kind change, the parent match for reused and for rebuilt nodes, the rebuilt node's `structure.node`, the double-claim check, the node subtraction, the children member's bytes, and `sameOwn`. Each made a test fail.
      - `validator-bundle.test.ts` gains the two foreign-realm `validatePatched` cases. The corpus, `tree-patch`, `patch-differential`, `accepted`, `offered` and `tree-rule-parity` suites pass unchanged.
      - `exports.test.ts`'s `root_export_surface` lists `validatePatched`. The register entry's `hostAction` is "None.", as for every other additive entry.
    - **Check.** `bun run check` was run twice at load 18 to 30. Build, gen, typecheck, lint and format passed both times. The tests failed only on timeouts in browser and stream tests this task does not touch.
      - First run: 2,463 pass, 6 skip, 4 fail. Two were this task's export list and register wording, since fixed. The other two were the starter's `controls-browser.test.ts`.
      - Second run: hit the 30-minute timeout, with 18 fails. Seventeen were chromium cases of the starter's `browser.test.ts`, cascading after one 8 s timeout. The other was `stream_enforces_the_tree_expression_bound`, at 19.7 s.
      - Each failing file passes on its own. `stream_enforces_the_tree_expression_bound` takes 0.67 to 0.71 s on this tree and 0.70 to 0.75 s on the base commit.
      - Re-run on a quiet host before plan 049's release gate, with the `bench/validator.bench.ts` A/B for the new `skip` check in `enterNode`.
    - **Measured (indicative, load 12), for Task 4.** A one-row `set` at 4,900 nodes, chained 400 times, has a median of 1.08 ms for `validatePatched`, against 4.5 ms for `applyPatch` then `validateTree`. `applyPatch` alone is 0.07 ms. The rest is three passes over the root's 4,899 children: the classification, the base side and the result side, each with a walk call and a `Map` lookup per child. That meets this task's criterion (touched nodes plus the siblings of each touched parent), but not Task 4's 1 ms budget for apply, accept and context build together. Task 4 is amended below.

- [x] Task 4: Gate a one-row patch at 4,900 nodes under 1 ms, and put the client path on `validatePatched` (LF-35)
  - Acceptance Criteria:
    - Functional:
      - `bench/patched.bench.ts` builds a 4,900-node tree, applies a one-row `set` patch with `validatePatched`, and accepts the result with `createSurfaceCore().accept`. It runs in `bun run bench`.
      - The core's reuse pass (`src/surface/share.ts:12-47`) and context build skip a subtree whose node object is the accepted tree's own, unless a failed node is recorded, so accepting a patched tree does not visit every node.
      - The client transport of plan 045 (LF-62; `createTransport`'s `patched` step in `src/surface/transport.ts`), and so the demo host's client, and `examples/demo-host/tests/host.ts:43` call `validatePatched` in place of `applyPatch`.
      - `docs/renderer.md` (`:143`, `:166-169`), `docs/security.md` (`:10`, `:101`) and `docs/conformance.md` (`:41`) describe the path: a patched tree is accepted by checking what the patch touched against a base the same validator accepted, and anything else is validated whole. `docs/conformance.md` says a port may omit the incremental path, and that one which has it must give the whole walk's results.
      - `docs/model.md`, "Performance", records the budget and the measured figures.
    - Performance: median CPU time under 1 ms for apply, accept and context build together at 4,900 nodes, on the bench's CPU-time row (plan 036). The whole-tree arrival rows of `bench/streaming.bench.ts` do not regress, checked with `bench/ab.ts`.
    - Code Quality: the bench follows `bench/metrics.ts` (`metric`, `timed`, `budget`). The reuse-pass change is one early return, and the context build's child loop (`branch`, `src/surface/core.ts:897-920`) gets the same identity early return: Task 1 measured the build at 1.1 to 1.3 ms with validation skipped, about 250 ns per cached child, against 0.012 to 0.018 ms for an identity compare over 4,900 children (design M1.2). No wall-clock assertion enters `bun run check`.
      - **Amended by Task 3 (2026-11-29).** `validatePatched` alone measured 1.08 ms at 4,900 nodes (load 12), almost all of it three walk-driven passes over the touched parent's siblings (`src/validate/patched.ts`). Within this budget it must visit a rebuilt node's children by identity only. Each child is compared positionally with the base pair's children, and only non-matching ones are looked up in the index. The children framing comes from the two child counts. The forbidden-children and count rules are re-run only when a child is fresh or the count changed. The base side scans a rebuilt node's base children only when some are gone. The differential and mutation tests of Task 3 must still pass.
    - Security: law 2. The React adapter prepares an arrival while rendering (`src/react/renderer.tsx:348`); the skipped walk there is the same record read as Task 2, so no new path reaches the renderer. A test proves a patched tree with one invalid row still draws the fallback.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`.
      - `verify-and-stop` — the gate decides; no optimisation beyond what it needs.
    - Library Documentation to Check Before Implementation:
      - none; read `bench/metrics.ts`, `bench/ab.ts`, `bench/streaming-client.tsx:98-135`.
    - Documentation Reviewed:
      - `src/surface/core.ts:754-796` (`stage`: check, reuse pass, build); `src/surface/share.ts`; roadmap §1 "Budgets on realistic sizes" (a stress size has its own limit).
    - Options Considered:
      - Gate only `validatePatched` — rejected: the request's figure is "accepting" a patch, and the reuse pass visits every node today, which alone can use half the budget.
      - Gate in the browser bench only — rejected: a Bun-side bench is deterministic enough for `bench/ab.ts`; the browser row is recorded beside it.
    - Chosen Approach:
      - One Bun bench with a hard budget, an identity early return in the reuse pass, and the callers moved.
    - API Notes and Examples:
      ```bash
      bun --conditions liveframe:source bench/patched.bench.ts
      bun bench/ab.ts <base-commit> bench/streaming.bench.ts
      ```
    - Files to Create/Edit:
      - `bench/patched.bench.ts`: new. `package.json`: add it to `bench`.
      - `src/surface/share.ts`, `src/surface/core.ts`: the identity early return.
      - `src/validate/patched.ts`: the identity-only sibling passes (amended by Task 3).
      - `src/surface/transport.ts` (its one `patched` step, the seam plan 045 left for this change; the demo client calls `createTransport` and needs no change of its own), `examples/demo-host/client.tsx`, `examples/demo-host/tests/host.ts`.
      - `bench/streaming-client.tsx`: the `--patches` path uses `validatePatched`.
      - `docs/renderer.md`, `docs/security.md`, `docs/conformance.md`, `docs/model.md`.
      - `plans/evidence/046-patched-bench.md`: the recorded run, with the command that regenerates it.
  - Test Cases to Write:
    - `accepting_a_patched_tree_visits_only_the_touched_path`: counts reuse-pass and context-build visits at 4,900 nodes; fails if either walks the tree.
    - `a_failed_node_still_blocks_reuse_of_its_ancestors`: the existing `core.fail` behaviour holds with the early return.
    - `patched_tree_with_an_invalid_row_draws_the_fallback`: in `src/__tests__/react-surface.test.tsx` and the DOM adapter's test.
    - `renderer_guide_patch_example_runs`: `renderer-guide.test.tsx` executes the updated example.
    - Bench gate `patched.accept4900.cpuMs < 1`.
  - Notes (executed 2026-11-29):
    - **What changed.**
      - `bench/patched.bench.ts` (new, in `bun run bench` after the validator bench) chains one-row `set` patches over a 4,900-node tree: `validatePatched` against the tree the core accepted last, then `createSurfaceCore().accept`. It gates `patched.accept4900.cpuMs < 1`, the median of nine batches of 200 after 400 warm-ups. `plans/evidence/046-patched-bench.md` records the runs and the command.
      - `validatePatched` (`src/validate/patched.ts`) visits a rebuilt node's children by identity, as amended after Task 3. A child that is its base pair's child at the same position is recorded nowhere; only the others are looked up, classified and walked. The children member is counted from the two child counts by `frameChildren` (`src/validate/tree.ts`, beside `walkItems`, calling the same `structure` rules). The forbidden-children and count rules run again only when a child left its place or the count changed. The base side scans a rebuilt node's base children only then, and refuses a base child kept in place and claimed again under the same parent. The file is split into `classify`, `leaving`, `seedFrom` and `arriving` for the lint complexity bound.
      - `applyPatch`'s path copy (`src/validate/patch.ts`) slices the children array and replaces the old child by identity, in place of a `map` with a closure per child. Its results are unchanged.
      - The reuse pass (`src/surface/share.ts`) takes an in-place child that is the accepted tree's own object by identity, and copies a children array only once a child is substituted. It does so only while no node has been reported through `core.fail`: `shareNodes` takes `failed` as `undefined` until then, and the core passes it once one has.
      - The context build (`src/surface/core.ts`) is told the node each rebuilt node replaces. When that node was built under the same local-state object and drew every child, an in-place child keeps the context drawn for it (`drawnItems`, `drawnBefore`). An entry records the local state it was built or found current under. `subtreeOf` skips in-place children when none of the replaced node's children read anything (`Subtree.childrenRead`). Both lookups run only for a node with children.
      - The callers. `createTransport`'s `patched` step uses `validatePatched`. The demo host's client and its `tests/host.ts` `settled` do too, through one `validatorFor(manifest)` in `examples/demo-host/app.ts` that `DemoSurface` also uses. `bench/streaming-client.tsx`'s `--patches` path times `validatePatched` in its `applyMs` row, now labelled so.
      - Docs: `docs/renderer.md` (the patch prose and example, the transport example and its bullets), `docs/security.md` (Arrival), `docs/conformance.md` (a port may omit the incremental path; one that has it gives the whole walk's results), and `docs/model.md` "Performance" (the budget and the figures). Spec §11 gains "Transport patches" and "Reuse by identity", and its transport line names the new options. `CHANGELOG.md`, `docs/adopters-0.5.md` and the `TransportOptions` register entry name them too.
    - **Deviation: `createTransport` takes a `validator` and optional `limits`.** The transport held no validator, and a patch accepted with any other validator object than the surface's would still be walked by the surface, since the record is per validator object. So `TransportOptions` gains `validator({ placementId, manifest })`, which must return the surface's own validator, and `limits`, the surface's own. `createTransport` is new in 0.5.0, so this is no break against 0.4. The register entry's reason now names both.
    - **Behaviour change in the transport.** A patch whose tree is invalid used to be drawn, so the surface drew its fallback. It is now reported as `patch-failed` with the walk's errors, and the transport requests a whole tree, as it already did for a patch that does not apply. The last valid view stays drawn. Spec §11 "Transport patches" says so (`a_patch_whose_tree_the_validator_rejects_is_reported_and_asks_for_the_tree`).
    - **Measured (indicative, CPU time).** At the Task 3 head the bench gave 7.11 ms at load 23.6. A hand split there (load 20 to 24): `validatePatched` 3.7 ms, the reuse pass 2.1 ms, the rest of `core.accept` 2.5 ms. With this task: 0.66 to 0.73 ms at load 22 to 24, and 0.58 to 0.69 ms at load 11. One run straight after a test run gave 0.96 ms, so the margin on a busy host is about 30 %. A CPU profile puts most of what remains in the two record copies the design accepted (the carried id index and the id set, design M1.3) and the root's child loops.
    - **Tests.**
      - `accepting_a_patched_tree_visits_only_the_touched_path` and `a_failed_node_still_blocks_reuse_of_its_ancestors` are in `src/__tests__/surface-core-work.test.ts`. The first wraps every node in a `Proxy` that records reads. It measures the second patch of a chain, because the first patch of a base builds the base's id index (Task 2), which reads every node once. `validatePatched` reads only the replaced row. `core.accept` reads only that row's old version, and its table lookups are a constant (`weakMapGet` 15, `mapGet` 4) where they used to grow with the 4,899 rows. Disabling the context build's identity reuse fails it.
      - `patched_tree_with_an_invalid_row_draws_the_fallback` is in `react-surface.test.tsx`, and in `dom-browser.test.ts` for the DOM adapter (its tests run in a browser), through a new `patch` step in `fixtures/dom-client.ts`.
      - `renderer_guide_patch_example_runs` transpiles and runs the guide's `receivePatch`. `surface-transport.test.ts` now uses the proof catalog's validator and adds the invalid-tree case and `a_patched_tree_is_drawn_without_a_second_walk`.
      - `surface_core_work_per_arrival_and_event_is_unchanged` moves by one count, as intended: `weakSetHas` on the next revision is 0 in place of 103, since the failed set is not consulted until a node fails.
      - A mutation check of the new guards: the in-place double claim, the base-side scan, the base-side framing and the count change each fail a test. Re-running the child rules was not caught, so `unknown_kind_and_forbidden_child` gains a menu of 100 items with a 101st inserted (rejected, as a menu holds at most 100) and the same insert after a remove (accepted with no walk). Now it fails too.
    - **Retry after a failure is unchanged.** A node kept as the same object by a patch, after its implementation threw, was not retried before this task either: the core's build cache returned its context by node identity. A node in a new object is retried with its ancestors, as before.
    - **Streaming bench A/B.** `bench/ab.ts af4d81d bench/streaming.bench.ts`, 10 rounds at load 8 to 19, threshold 1.05. `validationMs` passed at 1.000 [0.944, 1.031] and `validationAndReactMs` at 0.988 [0.902, 1.042]. `reuseMs` was inconclusive at 1.000 [0.708, 1.333]: it is about 0.4 ms at the browser's 0.1 ms timer step, and its control interval is as wide. For the run only, the bench client passed `{ has: () => false }` to its timed `shareNodes`, since the base's does not take `undefined` (`plans/evidence/046-patched-bench.md`).
    - **Check.** `bun run check`: build, gen, typecheck, lint and format passed. Tests: 2,473 pass, 6 skip, 1 fail. The failure was `preview_session_packs_a_draft_that_imports_a_supplied_library` (`render-failed`, "Widget threw Error"), a `workerRunner` case this task does not touch. Run alone and with its file (`preview-libraries.test.ts`, 7 pass) it passes. `bun run demo:test`: 97 pass. `dom-browser.test.ts`: 8 pass.

- [x] Task 5: Give `streamElements` a pull form (LF-36)
  - Acceptance Criteria:
    - Functional:
      - `push(chunk)` reads the chunk and returns `{ ok: true, value: { changed } }`, where `changed` is true when the nodes that can be drawn changed since the last `take()` (approved shape; design S.1). It builds no tree. A malformed document or a reached limit returns the failure, and the same failure from then on, as today.
      - `take()` returns the tree of the nodes completed so far, numbered one above the last taken tree (the first is `revision + 1`), or `undefined` when nothing changed since the last `take()` or nothing can be drawn yet.
      - `end()` returns what `renderElements` returns for the whole text, as today. After a successful `end()`, one more `take()` returns the final tree when it differs from the last taken one.
      - Every taken tree is valid. Taken trees are not written to Task 2's record: the stream build is the third implementation of the tree rules, not the walk, and the client receives JSON, which is unknown anyway (design S.5; Task 2 keeps two writers).
      - Spec §7.2 states this contract in place of "After each chunk it returns a new `Result<UiTree>`".
      - This is a break of `ElementStream.push`. It has a `changed` register entry, the heading "streamElements: push reports a change, take builds the tree" in `docs/migration-0.5.md` with before and after loops, a CHANGELOG line and an adopter checklist.
    - Performance: `push()` does no work proportional to the open siblings (today `snapshot` copies each open element's shown children per returned tree, `src/sdk/stream.ts:673-691`). `bench/stream-elements.bench.ts` keeps its 3× ratio, with the streamed half taking one tree at the end and, as a second row, one per push.
    - Code Quality: `/sdk`, host-API-free. `snapshot` moves behind `take()` unchanged in what it builds. No second reader and no mode option.
    - Security: law 2. A taken tree passes the same checks `renderElements` makes (`docs/security.md:58`). The hostile-input bounds of the reader do not change, and their tests run against the new form.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/sdk.md`.
      - `migration` — a public result changes shape; the migration entry and its parsed sample ship with it.
    - Library Documentation to Check Before Implementation:
      - none; read `src/sdk/stream.ts:542-717`, `src/sdk/render.ts:137-262`.
    - Documentation Reviewed:
      - Task 1's decision. The request's reproduction (LF-36): `streamElements` alone is linear, 31 ms at 4,003 nodes; the cost is what a caller does with each returned tree.
      - Callers found with `graft callers streamElements`: `bench/stream-elements.bench.ts:47-53`, `:132-136`; `scripts/agent-acceptance/digest-run.ts`; `src/__tests__/elements-bindings.test.ts:145-154`, `focus-mark.test.tsx`, `sdk-stream.test.ts:44-54`, `:325-330`, `tree-rule-parity.test.ts:109-123`. All move in this task.
    - Options Considered:
      - Keep `push()` returning a tree and add `take()` beside it — rejected as the proposal: two ways to read one stream, and the default stays the one that invites a diff per node. Task 1 offers it to the owner as the additive choice.
      - A `streamElements({ pull: true })` option — rejected: one function with two result types.
      - A callback per frame owned by the stream — rejected: the core has no timers; the host owns the frame clock.
    - Chosen Approach:
      - Change `push()`, add `take()`, move every caller in the same task.
    - API Notes and Examples:
      ```ts
      const stream = streamElements({ validator, surfaceId: "chat-42" });
      for await (const chunk of llm) {
        const pushed = stream.push(chunk);
        if (!pushed.ok) break;
        if (pushed.value.changed && frameIsDue()) flush();
      }
      const final = stream.end();
      flush();
      function flush() {
        const frame = stream.take();
        if (frame) send(frame.patch ? { patch: frame.patch } : { tree: frame.tree }); // `patch` arrives in Task 6
      }
      ```
    - Files to Create/Edit:
      - `src/sdk/stream.ts`: `push`, `take`, the `ElementStream` type and its doc comment.
      - The callers listed above.
      - `docs/spec.md`: §7.2.
      - `docs/sdk.md`: "Draw agent JSON while it streams" (`:281-312`), written over the 0.4.1 coalescing loop from plan 042.
      - `docs/migration-0.5.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `changed` for `./sdk` `ElementStream`.
      - `.agents/skills/liveframe-execution/references/sdk.md` (tentative — only if it describes `push`).
  - Test Cases to Write:
    - `push_builds_no_tree`: a spy on the stream build's `shell` and `tree` steps counts zero calls across a whole document with no `take()`; fails if `push` still builds.
    - `take_returns_each_change_once_and_numbers_from_revision`: fails on a repeated tree or a skipped number.
    - `taken_trees_equal_the_trees_the_old_push_returned`: a recorded sequence from the 0.4.x `push`, replayed with a `take()` after every push; fails if drawing changed.
    - `take_after_end_returns_the_final_tree_once`.
    - `end_still_equals_render_elements`: the existing `sdk-stream.test.ts` cases, moved to the new form.
    - `tree_rule_parity_holds_for_taken_trees`: `tree-rule-parity.test.ts` unchanged in verdicts.
    - `migration_guide_stream_sample_parses`: `migration-guide.test.ts` covers the new heading.
  - Notes (executed 2026-11-29):
    - **What changed.**
      - `src/sdk/stream.ts`: `push(chunk)` feeds the reader and returns `Result<{ readonly changed: boolean }>` (two frozen constants, so a push allocates no result). It builds no tree. `take()` runs the old `snapshot` unchanged in what it builds and returns `{ tree }`; the revision now counts takes, not changes. After a successful `end()`, `take()` returns `end()`'s own tree object once, unless its root is the last taken root and it has no focus mark (a snapshot never carries one). After a failure `take()` returns `undefined`, and a `push` after a successful `end()` returns `{ changed: false }`. The `ElementStream` type and the `streamElements` doc comment say so. Taken trees are not written to the acceptance record (S.5).
      - `take()`'s type is `{ readonly tree: UiTree } | undefined` for now; Task 6 adds `patch?` as a widening of the same unreleased entry.
      - Callers moved: `sdk-stream.test.ts` (its `run` helper takes after every push, so every existing case holds as it was), `elements-bindings.test.ts`, `focus-mark.test.tsx`, `tree-rule-parity.test.ts` (comment only: the stream's revision counts its takes), `sdk-guide.test.ts`, `scripts/agent-acceptance/digest-run.ts`, `bench/stream-elements.bench.ts` and `bench/stream-loop.bench.ts`.
      - `docs/sdk.md` "Draw agent JSON while it streams": the loop is written over plan 042's. It no longer keeps a `latest` tree: `flush` calls `take()` once per frame and once after `end()`, and diffs against `shown`, so the final update is a patch where it used to be the whole tree. Its cost bullet names both bench rows.
      - Spec §7.2 carries the design's text (S.1 to S.4), with "taken trees are not recorded as accepted" and `take` returning `undefined` after a failure. Register: `changed` for `./sdk` `ElementStream`, with its behaviour test. `docs/migration-0.5.md` has the heading "streamElements: push reports a change, take builds the tree", with before, after, a parsed sample and a checklist. The `CHANGELOG.md` Changed line and the `docs/adopters-0.5.md` LF-36 row are filled for this task; Tasks 6 and 7 extend the row. `references/sdk.md` of the skill does not describe `push`, so it is unchanged.
    - **Tests.** `sdk-stream.test.ts` gains the four named cases.
      - `push_builds_no_tree` wraps `streamBuild` with `spyOn` on the module namespace and counts `shell` and `tree` calls: zero over the agent-home document in 64-character chunks with no take, then one tree for one take, which proves the spy reaches the build.
      - `taken_trees_equal_the_trees_the_old_push_returned` replays a recording made from the 0.4.x `push` at HEAD `f80781c`: for each of the eight element fixtures at chunk sizes 7, 64 and 1,024, the number of trees plus the final one and a digest of their JSON (`src/__tests__/fixtures/stream-0.4-trees.json`, 24 runs). The recording script was throwaway: it ran the HEAD copy of `src/sdk/stream.ts` with a push loop and hashed each tree's `JSON.stringify` with SHA-256. Every run matches tree for tree.
      - `take_returns_each_change_once_and_numbers_from_revision`, `take_after_end_returns_the_final_tree_once` (an open root, a closed root, a focus mark, a failed end).
      - The plan's `end_still_equals_render_elements` is the existing `stream_end_equals_renderElements` on the new form, `tree_rule_parity_holds_for_taken_trees` is `tree-rule-parity.test.ts` with unchanged verdicts, and `migration_guide_stream_sample_parses` is `migration-guide.test.ts` over the new heading.
    - **Finding: a taken tree can exceed `limits.bytes` near the budget (pre-existing, since plan 028).** A check added to the parity test, that each taken tree passes the walk under the same limits, failed `limits_agree_at_the_boundary > bytes`. The stream build counts a node's bytes when it closes, so a snapshot's open shells, the tree's closing bracket and any extra revision digits are not counted against the budget.
      - A probe (six nested stacks with a sibling each, 1,045 bytes, a take after every character) found two cases. At exactly the budget `renderElements` accepts, revisions 10 and 11 of 11 fail the walk: the framing was counted with revision 1's one digit. At smaller budgets, which `end()` rejects, some taken tree fails at every budget down to 169 bytes. From 700 bytes down, every taken tree fails, because the open shells are never counted: at a 200-byte budget the stream drew a tree of about 1 KB.
      - The 0.4 `push` drew the same trees (the replay above), so this is not a regression. Law 2 holds at the renderer, because the client validates every update on arrival and keeps the last valid view. The claims "every taken tree is a valid tree" (§7.2) and "draws only trees that pass the compiled validator" (`docs/security.md:60`, `:133`) were still false for a document that reaches the budget, until the fix below. The overrun is as large as the open shells' bytes, and the stream reports the limit only when the shells close.
      - **Fixed after the task (2026-11-29), at the owner's request.** `streamBuild`'s `shell()` adds each drawn shell's own bytes, measured once by the shared JSON walk (`walkJson` over the shell without children), its children's framing and its expression nodes, counted once with its field check, to a `ShellTotals` the stream resets per take. `tree(root, revision, totals)` returns `undefined` when the closed nodes' count, those totals, the closing bracket and the revision's extra digits pass `limits.bytes`, or the expression nodes pass 10,000. `take()` then returns `undefined`, and the revision is not used up. `finish(revision)` counts the final revision's digits too, so `end()` no longer returns a tree a byte or two over budget. Invalid nodes, and shells under a left-out ancestor, stay in the count: it can over-count, which only delays drawing, and it never under-counts.
        - Tests, written first and failing before the fix: `taken_trees_fit_the_byte_budget` (the probe, every budget from 2 over the document's size down to 151 bytes, a take per character; every taken tree passes the walk under the same limits, `end()` agrees with `renderElements` at its revision and fits, and the document's own size still draws more than five trees); `stream_counts_open_shells_against_the_tree_expression_bound` (`elements-bindings.test.ts`: a root `when` of 61 nodes over 170 rows of 61); and the parity check put back in `tree-rule-parity.test.ts`. A mutation check removed in turn the shells' bytes, their children's framing, the bracket, the revision digits in `tree` and in `finish`, and the shells' expressions. Each made one of those tests fail. `taken_trees_equal_the_trees_the_old_push_returned` still matches: at default limits nothing is withheld.
        - Spec §7.2, the `docs/sdk.md` "Failure" bullet and a CHANGELOG "Fixed" line say so. `docs/security.md`'s "draws only trees that pass the compiled validator" is now true, with no edit.
        - Cost: `bench/ab.ts 97634a9 bench/stream-elements.bench.ts --threshold 1.05 --gate stream.agentHome.streamCpuMs`, 13 rounds at load 10 to 16, passed at 1.030 [1.019, 1.048]. The take-per-push wall ratio moved from 2.75 to 2.90 times `renderElements` (1.078 [1.070, 1.107], not gated), so its 3 times budget has a thin margin. The expressions row of the same bench, which times only `renderElements` and so is untouched, failed its 1.3 times gate twice at load 12 to 14 (1.33, 1.49) and passed in the A/B at 1.25.
        - Check: `bun run check` passed whole at load 10 to 16: build, gen, typecheck, lint, format, and 2,480 tests pass, 6 skip, 0 fail.
    - **Measured (indicative, load 16 to 17).** `bench/stream-elements.bench.ts`: a take per push 2.36 times `renderElements`, one take at the end 2.10 times (both gated at 3 times, new metric `stream.agentHome.takeOnceRatio`); with expressions, 1.94 times. `bench/stream-loop.bench.ts`, coalesced loop at 4,003 nodes: 303 ms, 7 updates, 1.96 times the document's bytes. Plan 042's baseline is 2.47 times, and the gap is the final whole tree, now a patch (design S.7). The per-change row is unchanged at 4.33 times.
    - **Check.** `bun run check` at load 16 to 19: build, gen, typecheck, lint and format passed. Tests: 2,477 pass, 6 skip, 1 fail. The failure was `acceptance_map_covers_every_bullet_of_plans_041_to_042`, because plan 042's acceptance map (`plans/evidence/042-acceptance-map.json`, `042.T4.S1`) quoted the guide sentence "Every tree `push` returns has passed the compiled validator". The map now quotes "Every tree `take` returns…", as plan 043 T5 did for its own reworded sentence. That test, `sdk-guide`, `migration-guide` and `api-stability` then pass (36 pass), and so does `format:check`. The whole suite was not run again (27 minutes), since the fix touched only that JSON map.

    - **Reopened by plan 049 Task 10 (2026-12-04).** On GitHub-hosted runners, `streamElements, a take per push` read 3.04× (Intel Xeon Platinum 8573C) and 3.09× (Intel Xeon 6975P-C) against its 3× budget ([attempt 4](evidence/049-bench-attempt-4.md)). The follow-up is plan 049 Task 10a.

- [x] Task 6: Let the stream write its own patch (LF-36)
  - Acceptance Criteria:
    - Functional:
      - `take()` returns `{ tree, patch }`, where `patch` is a `liveframe/tree-patch/1` document from the last taken tree to this one. The first taken tree has no `patch`.
      - `applyPatch(lastTaken, patch)` deep-equals `tree` for every take, and so does `validatePatched` on the client.
      - The patch is built from what the stream knows: a stream only appends in document order, so two taken trees differ along the path to the last open node. The stream compares that path and emits `insert` for new nodes and shells, `set` for a shell whose own fields are now final and differ, and `remove` for a shell the child rules no longer accept.
      - Where the shape is not an append (a member after `children`, a `$ref` resolved at the end, an invalid node dropped), `take()` falls back to `diffTrees(lastTaken, tree)` once, and to no `patch` when that fails. The host then sends the tree.
      - The final frame after `end()` is a patch too, so a clean stream never sends a whole tree after the first.
      - Spec §7.2 and §9.1 say a stream supplies its own patches and that `diffTrees` stays valid for every other producer.
    - Performance: the work of one `take()` is proportional to the nodes added since the last take plus the depth of the open path, not to the tree. Task 7 gates it end to end.
    - Code Quality: `/sdk`. The patch builder reads the taken trees; the reader's callbacks gain no bookkeeping. It emits only the four existing operations, so `validateTreePatch` and every port accept it unchanged.
    - Security: law 2. A stream's patch is data like any other: the client validates it (`validatePatched`) against a base its own validator accepted. A test proves a tampered stream patch is rejected on the client.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/sdk.md`, `references/formats.md`.
      - `lean-build` — the append case and one fallback; nothing for shapes a stream cannot produce.
    - Library Documentation to Check Before Implementation:
      - none; read `src/sdk/stream.ts:597-691`, `src/validate/patch.ts:156-235`, `src/formats/tree-patch.ts:8-22`.
    - Documentation Reviewed:
      - Task 1's design and its byte measurement. Spec §9.1's diff order rules (`docs/spec.md:1366-1368`): the stream's patch need not be byte-identical to `diffTrees`' output, only round-trip through `applyPatch`.
      - The request's reproduction: `diffTrees` on the host took 3.4 s of 16 s at 4,003 nodes, and patch bytes summed to three times the document.
    - Options Considered:
      - An identity fast path inside `diffTrees` only — rejected as the whole answer: it still scans every sibling of the open path on every diff, which is quadratic under one long parent.
      - Bookkeeping in the reader callbacks (`childrenStart`, `closed`) — rejected: three more fields per frame on the hot path, for information the two trees already hold.
      - A new multi-node insert operation to cut bytes — out of scope: a format change belongs with LF-38 in plan 050.
    - Chosen Approach:
      - Compare the open path of the last taken tree with the new one, using node identity for everything to its left.
    - API Notes and Examples:
      ```ts
      const frame = stream.take();
      // frame.patch: { format: "liveframe/tree-patch/1", base: 7, revision: 8, ops: [{ op: "insert", parent: "root/list", index: 41, node }] }
      ```
    - Files to Create/Edit:
      - `src/sdk/stream.ts`: the patch builder and `take()`'s result.
      - `docs/spec.md`: §7.2, §9.1.
      - `docs/sdk.md`: the loop sends `frame.patch`.
      - `scripts/release/api/register-0.5.0.json`: covered by Task 5's `changed` entry if both land together; otherwise `widened` for the `patch` field.
      - `CHANGELOG.md`, `docs/adopters-0.5.md`: the LF-36 row.
  - Test Cases to Write:
    - `stream_patch_round_trips_through_apply_patch`: every element fixture in `src/__tests__/fixtures/elements.json`, at chunk sizes 1, 4 and 64, with a take after every push and with a take every 32 pushes; fails when `applyPatch(last, patch)` differs from `tree`.
    - `stream_patch_matches_diff_trees_in_effect`: the same runs; `applyPatch` of the stream's patch equals `applyPatch` of `diffTrees`' patch.
    - `stream_patch_falls_back_for_a_ref_document_and_a_late_member`.
    - `stream_patch_work_is_bounded_by_new_nodes`: counts node comparisons per take under one parent with 4,000 children; fails if the count grows with the sibling count.
    - `tampered_stream_patch_is_rejected_by_validate_patched`.
  - Notes (executed 2026-11-29):
    - **What changed.**
      - `src/sdk/stream.ts`: `take()` returns `{ tree, patch? }`. The stream keeps the last taken tree (in place of its root) and builds the patch with `streamPatch(last, tree)`. `appended` walks the open path: per node a `set` when its own fields differ, then `lastChild` looks only at the last old child. If the same object is there, the list is unchanged up to it. A new object with the same id is the same node drawn again, and the walk recurses into it. If the id is gone, the node was a shell the child rules dropped (`remove`). New children after it are `insert`s. The neighbour left of the last child must be the same object, or the trees are not an append. So must an old id that shows up again further right (a `$ref` node placed before an anchor drawn earlier). Either case falls back to one `diffTrees`, and the take has no `patch` when that fails. The reader callbacks are unchanged. Only the four existing operations are emitted (`move` never is).
      - `src/validate/patch.ts`: the `diffTrees` own-field test moved into `ownChanged` (`@internal`, not a root export), so the stream and `diffTrees` make a `set` on one rule.
      - Spec §7.2 gains a paragraph on the stream's own patches (what it compares, its cost, the fallback, the final take, `validatePatched` on the client). It also drops "so a host can send `diffTrees(previous, next)` patches". §9.1 says stream patches round-trip like a diff's without being byte-identical, and that `diffTrees` stays valid for every other producer.
      - `docs/sdk.md` "Draw agent JSON while it streams": the loop sends `frame.patch` and no longer keeps `shown` or imports `diffTrees`. The text after it and the "Cost" bullet are updated. `bench/stream-loop.bench.ts` runs the same loop.
      - Task 5's unreleased `changed` entry for `./sdk` `ElementStream` covers `patch` (reason and host action extended; no `widened` entry). Updated with it: the migration heading's "After" and a checklist line, the CHANGELOG Changed line, and the `docs/adopters-0.5.md` LF-36 row, which must contain the host action word for word (`register_host_actions_appear_in_adopter_notes`).
    - **Tests** (`sdk-stream.test.ts`). `stream_patch_round_trips_through_apply_patch` and `stream_patch_matches_diff_trees_in_effect` cover the eight element fixtures at chunk sizes 1, 4 and 64, with a take after every push and after every 32nd push, plus the final take. `stream_patch_falls_back_for_a_ref_document_and_a_late_member` spies on `diffTrees`: exactly one call per document, at the final take, which still carries a patch. `stream_patch_work_is_bounded_by_new_nodes` counts `ownChanged` calls under one parent of 100 and of 4,000 rows. It is exactly one per take, the root, with no `diffTrees` call. `tampered_stream_patch_is_rejected_by_validate_patched` replays the agent-home stream through JSON and `validatePatched`: every stream patch is accepted and equals the taken tree, and each patch with an insert, changed to a `script` kind, is rejected. One case was added: `stream_patch_removes_a_shell_the_child_rules_drop` (a `menu` drawn up to 100 items and dropped at the 101st). Without it, deleting the `remove` op broke no test.
    - **Mutation check.** Each change made a test fail: no `remove`, no neighbour check, no reorder check, no `set` (the bounded-work count), and always falling back to `diffTrees`.
    - **Finding: in a stream, `set` only appears after a dropped key is reused.** A shell is a copy of the record its closed node becomes, so their own fields are equal, and none of the fixtures emit a `set`. The `set` stays because it keeps `appended` correct for any two nodes with the same id (a dropped node whose key a later sibling reuses).
    - **Measured** (indicative, load 11 to 12, while `bun run check` ran). `bench/stream-loop.bench.ts` at 4,003 nodes, coalesced: 128 ms, 4 updates, 1.83 times the document's bytes (Task 5: 303 ms, 7 updates, 1.96 times). Per change: host 295 ms against the request's 3.4 s of `diffTrees`; client 10.7 s, all of it `applyPatch` plus whole validation, which Task 7's pipeline replaces with `validatePatched`. Per-change bytes are unchanged at 4.33 times.
    - **Check.** `bun run check` at load 10 to 12: build, gen, typecheck, lint and format passed. Tests: 2,485 pass, 6 skip, 1 fail. The failure was `spec_paragraphs_stay_short`: the new §7.2 paragraph was too long, so it was split in two at "Where two taken trees". That test and the five other suites that read `docs/spec.md` then passed (49 pass), and so did `format:check`. The whole suite was not run again (19 minutes), since the fix only split one spec paragraph.

- [x] Task 7: Gate a streamed surface end to end (LF-36)
  - Acceptance Criteria:
    - Functional:
      - `bench/stream-e2e.bench.ts` streams a generated element document of 4,003 nodes in 4-character chunks through the whole pipeline: `streamElements`, the stream's patch, JSON serialisation, JSON parse, `validatePatched` and `createSurfaceCore().accept`. Its header describes the document's shape. It runs in `bun run bench`.
      - Two gated rows: a `take()` after every push that reports a change (the worst case), and one `take()` per 1,024 characters (the guide's per-frame loop, modelled without a clock: about one 16 ms frame of a 64 KB/s source). Task 1 found a 128-character frame envelope-bound under any patch format (design B.6).
      - `docs/sdk.md`'s loop is the gated loop, and `sdk-guide.test.ts` executes it.
      - `plans/evidence/046-stream-e2e.md` records both rows beside the request's reproduction (0.86 s at 1,003 nodes and 16.0 s at 4,003).
    - Performance: total under 500 ms for the 4,003-node stream on both rows (**amended in execution, 2026-11-29: the per-frame row only; the every-change row is recorded, and plan 050 owns its cost; see Notes**). Patch bytes, summed over the stream, under 2.5 times the document's bytes on the per-frame row (Task 1 measured 2.26 times with `diffTrees` patches; design M2). The every-change row's ratio (4.28 times) is recorded, not gated. Plan 050 tightens the per-frame gate to 1.5 times with its multi-node insert. A 1,003-node row is recorded to show the growth is linear.
    - Code Quality: one bench file on `bench/metrics.ts`. The document generator lives in the bench, not in `src/`.
    - Security: n/a — a measurement. The bench asserts the final client tree deep-equals `renderElements` of the whole text, so the gated path is the validated one.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the bench conventions in `references/formats.md`.
      - `verify-and-stop`.
    - Library Documentation to Check Before Implementation:
      - none; read `bench/stream-elements.bench.ts`, `bench/metrics.ts`.
    - Documentation Reviewed:
      - LF-36's reproduction table and acceptance. `bench/stream-elements.bench.ts` gates only the ratio of `streamElements` to `renderElements` (confirmed, `:13`).
      - Tree nodes carry key-path ids the element document does not, and each `insert` carries its parent id and index. Task 1 measured exactly that: inserted nodes are 1.14 times the document and the operation fields about 0.9 times, so single-node inserts tend to 2.05 times at any frame size. The owner moved the 1.5 times bound to plan 050's multi-node insert (estimated 1.33 times at 1,024 characters).
    - Options Considered:
      - Gate in the browser with React — rejected for the gate: React commit time is plan 049's subject (LF-41, "a stream end to end"); this gate is the library's own pipeline and must run under `bench/ab.ts`.
      - Frame the per-frame row with `setTimeout` — rejected: a clock makes the byte figure depend on the host's load.
    - Chosen Approach:
      - A deterministic Bun bench with two hard budgets and one recorded growth row.
    - API Notes and Examples:
      ```bash
      bun --conditions liveframe:source bench/stream-e2e.bench.ts
      ```
    - Files to Create/Edit:
      - `bench/stream-e2e.bench.ts`: new. `package.json`: add it to `bench`.
      - `docs/sdk.md`, `docs/model.md` ("Performance").
      - `plans/evidence/046-stream-e2e.md`: new, with the command that regenerates it.
  - Test Cases to Write:
    - `sdk_guide_stream_loop_runs`: `sdk-guide.test.ts` executes the guide's loop and checks the client's final tree equals `renderElements` of the text.
    - `stream_e2e_bench_smoke`: `bench-json.test.ts` runs the bench at 203 nodes and checks the metric keys exist; it asserts no time.
    - Bench gates `streamE2e.4003.everyChange.ms < 500`, `streamE2e.4003.perFrame.ms < 500`, `streamE2e.4003.perFrame.patchBytesRatio < 2.5`.
  - Notes (executed 2026-11-29):
    - **What changed.**
      - `bench/stream-e2e.bench.ts` (new, in `bun run bench` after `stream-loop`) runs the loop of `docs/sdk.md` from the guide's own text. `guideStreamLoop()` in `src/__tests__/fixtures/stream-loop.ts` extracts it, and `sdk-guide.test.ts` now uses the same extractor. Its client does `JSON.parse`, then `validatePatched` against the tree it accepted, then `createSurfaceCore().accept`. The guide's clock is replaced by one counted in the text: every push is a frame (everyChange), or one frame per 1,024 characters (perFrame). It records `ms`, `cpuMs`, `clientMs`, `updates` and `patchBytesRatio` per row at 1,003 and 4,003 nodes, and asserts that the client ends on `renderElements`' root. `--rows` and `--runs` exist for the smoke test.
      - Deviation: the document is `streamLoopDocument` from the test fixtures, not a generator in the bench. It is the shape of the request's reproduction and of plan 042's baseline, so the rows compare, and the fixture is not published.
      - `docs/sdk.md` (the "Cost" bullet), `docs/model.md` "Performance" (a table of both rows), the `docs/adopters-0.5.md` LF-36 row, and the `bench/stream-loop.bench.ts` header (it now points to the gated bench). `plans/evidence/046-stream-e2e.md` holds the record and the command.
    - **Finding, and the amended gate.** At first the every-change row took 2.9 s at 4,003 nodes (load 7), 2.7 s of it on the client. A profile found two of Task 4's identity reuses missing for a list below the root, which is every streamed document's shape. Both are fixed here:
      - `subtreeOf` (`src/surface/core.ts`) passed no `previous` to its recursion, so its in-place skip fired only for the root's own children.
      - `shareNode` (`src/surface/share.ts`) built an id map of the previous children for every appended child. A child past their end with no mismatch before it is new, since one that moved there would have mismatched at its old place earlier, so no map is needed.
      - Two copies are cheaper as well: `applyPatch`'s insert slices the children rather than spreading them, and `drawnItems` copies the in-place prefix's contexts in one `slice`. Results are unchanged.
      - With all four, the row is about 1.0 s at load 16 to 18. What remains grows with the tree on every update. `validatePatched` copies the carried id index and the id set, the copy Task 1 chose over a move from one patch's 0.05 ms, which comes to about 200 ms over 4,002 updates. About eight passes compare the growing list's children by identity. So that row's total grows with the square of the document.
      - The owner chose (2026-11-29) to gate only the per-frame row and record the every-change one. Plan 050 now has a constraint that hands its cost to Task 9, which extends the carried index (whether the result takes the base's index and id set instead of copying them, and whether the passes can skip an append's prefix).
      - The 1,003-node rows show the growth is not linear, unlike what the criterion expected. Per-frame grows 7.4 times and every-change 12.5 times for four times the document. The per-frame row's cost per update also follows the tree.
    - **Measured** (indicative, load 16 to 18, wall, median of 5). At 4,003 nodes: per-frame 154 ms (client 109 ms), 226 updates, 2.26 times the bytes (gated: under 500 ms and 2.5 times). Every change: 1,018 ms (client 864 ms), 4,002 updates, 4.36 times. At 1,003 nodes: 21 ms and 81 ms. The request's loop took 16.0 s at 4,003 nodes. `bench/patched.bench.ts` still passes at 0.74 ms CPU (load 16).
    - **Tests.**
      - `sdk_guide_stream_loop_runs` (`sdk-guide.test.ts`) runs the guide's loop with the bench's client and checks the client's root equals `renderElements`' root. The existing `stream_guide_loop_*` cases are kept, since plan 042's acceptance map names them.
      - `stream_e2e_bench_smoke` (`bench-json.test.ts`) runs the bench at 203 nodes and checks the ten metric keys. It asserts no time.
      - `appending_to_a_nested_list_does_table_work_independent_of_its_length` (`surface-core-work.test.ts`) appends to a list under the root at 100 and at 2,000 rows. The core's table lookups and the entries of every map it builds are equal at both sizes. It fails with either reuse fix removed: `weakMapGet` 2,023 against 123 without the first, and `mapEntries` without the second.
      - The `shareNode` fix moved the map decision into `idsOf`, to stay under the lint complexity bound.
    - **Hand-off.** Plan 050's constraints gain "The every-change stream row lands here too" (Task 9).
    - **Check.** `bun run check` at load 16 to 18: build, gen, typecheck, lint, format, and 2,489 tests pass, 6 skip, 0 fail.

- [x] Task 8: Hydrate a surface in a single draw (LF-39)
  - Acceptance Criteria:
    - Functional:
      - When a server-rendered `<Surface>` hydrates, each implementation is called once, with the markup the server drew. After mount, only implementations that declared portal use are drawn again, with `portal` set.
      - `implement(definition, Component, { portal: true })` declares portal use. Only such a component's props carry `portal`. For every other implementation the `portal` prop is gone from `ImplementationProps`, so reading it fails to compile.
      - A client mount that does not hydrate is unchanged: the wrapper and portal commit first and each implementation draws once with `portal` set (`src/react/renderer.tsx:350-361`).
      - The starter's `Select`, `Menu`, `Popover`, `Dialog` and `Tooltip` declare it (`packages/starter/src/implementations.tsx:284`, `:364`, `:407`, `:417`, `:448`); the proof implementations and test fixtures that read `portal` do too.
      - `/dom`'s `implement` and its `node.portal` do not change: that adapter has no hydration (`docs/spec.md:1609`).
      - Spec §11 replaces "the tree is drawn a second time after mount with `portal` set" with this rule. This is a break of `/react`'s `ImplementationProps`: a `changed` register entry, the heading "implement: declare portal use" in `docs/migration-0.5.md`, a CHANGELOG line and an adopter checklist.
      - Measured on the production build: `bench/streaming.bench.ts --production` reports `hydrateRoot` renders equal to the node count plus the nodes of portal-declaring kinds, and fails otherwise.
    - Performance: on the 679-node agent-home tree the hydrating mount makes 679 renders plus one per portal-declaring node, down from 1,358. The count is gated in every run, smoke runs included. Wall time is recorded in `plans/evidence/046-hydration.md` on the production build, not gated.
    - Code Quality: `/react` only. The item cache is no longer reset when the portal mounts (`src/react/renderer.tsx:388`); portal-declaring nodes subscribe to it. No read tracking and no new context an implementation must use.
    - Security: no law changes. Law 1 is untouched (only app implementations run). The renderer still validates before drawing on the server and on the client; the hydration tests assert no recoverable error is reported.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`.
      - `typescript-advanced-types` — the `implement` overload that adds `portal` to the props only with `{ portal: true }`.
      - `migration` — a typed break across the starter, the proof and adopters.
    - Library Documentation to Check Before Implementation:
      - React 19.3.1, `/reactjs/react.dev`: `hydrateRoot` and `useSyncExternalStore`'s server snapshot (see Task 1). Confirm that an update scheduled in a layout effect after hydration re-renders only its subscribers.
    - Documentation Reviewed:
      - `docs/spec.md:1550`; `docs/renderer.md:666-672`; `docs/adopters-0.4.md:51` (P5: "Hydration still has a separate post-mount draw"); `plans/evidence/035-browser-baseline.md` §2; `plans/evidence/040-bench-attempt-best.md:147-148` (1,358 renders in 44.5 ms against 679 in 15.8 ms, development build, as the request says).
      - `src/react/renderer.tsx:112-115` (`<Component {...item} />`), `:219-256` (`item`), `:386-393` (cache keyed on `portal`); `src/react/implement.ts:12-44`.
    - Options Considered:
      - Track which implementations read `portal` with a getter — rejected: the adapter spreads the item into props (`src/react/renderer.tsx:114`), which reads every property, and passing the object through unspread depends on React not copying props.
      - Find the server-rendered portal element in the DOM during the hydrating render and pass it at once — rejected: reading the DOM while rendering is impure, and an implementation whose inline markup depends on `portal` would then mismatch the server's.
      - A `usePortal()` hook in place of the prop — rejected: every overlay implementation is rewritten, and the declaration gives the same information with a one-line change.
      - Keep `portal` on all props and redraw only declared kinds — rejected: an undeclared implementation would read a stale `undefined` with no error. Removing the prop from its type makes the mistake a compile error.
    - Chosen Approach:
      - A typed declaration on `implement`, and a redraw of declared nodes only.
    - API Notes and Examples:
      ```tsx
      implement(Popover, ({ props, slot, children, portal }) => (
        <Aria.Popover {...(portal ? { UNSTABLE_portalContainer: portal } : {})} className={slot("content")}>{children}</Aria.Popover>
      ), { portal: true });
      ```
    - Files to Create/Edit:
      - `src/react/implement.ts`: the overload and the binding's `portal` flag.
      - `src/react/renderer.tsx`: keep the item cache across the portal mount; declared nodes redraw.
      - `packages/starter/src/implementations.tsx`; `proof/` implementations and `src/__tests__/fixtures/` that read `portal` (list them with `graft grep "portal"` before editing).
      - `src/sdk/gen.ts` (tentative — only if generated implementation definitions name `portal`).
      - `bench/streaming.bench.ts`, `bench/streaming-client.tsx`: the hydration count gate.
      - `docs/spec.md`: §11. `docs/renderer.md`: "Server rendering and hydration". `docs/migration-0.5.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `changed` for `./react` `ImplementationProps` and `implement`; `register-0.5.0-starter.json` if a starter declaration changes.
      - `plans/evidence/046-hydration.md`: new.
  - Test Cases to Write:
    - `hydration_draws_each_implementation_once`: render counts per node on `hydrateRoot`; fails at any count of two for an undeclared kind.
    - `portal_declaring_implementation_draws_again_with_the_portal`: an initially open dialog appears in the scoped portal after hydration.
    - `hydration_reports_no_recoverable_error`: `onRecoverableError` is never called for a valid tree, an invalid-tree fallback and a keep-last surface.
    - `undeclared_implementation_cannot_read_portal`: a type-level test with `@ts-expect-error`.
    - `create_root_mount_still_draws_once_with_portal_set`: the existing plan 035 case.
    - `local_state_and_focus_survive_the_portal_mount`: a `setLocal` write made before the portal mounts is kept.
    - `starter_overlays_open_in_the_surface_portal_after_hydration`: in the starter's browser tests.
  - Notes (executed 2026-11-30):
    - **What changed.**
      - `src/react/implement.ts`: two `implement` overloads. The two-argument form's component gets `ImplementationProps`, which no longer has `portal`; `implement(definition, Component, { portal: true })` takes a component typed by the new `PortalProps` (`ImplementationProps & { portal: HTMLElement | undefined }`, exported from `/react`). `Item` loses `portal` with `ImplementationProps`. The binding records `portal: boolean`.
      - `src/react/renderer.tsx` (design H.4): a module-private `PortalContext` carries the portal once it mounts. A declared node draws through `PortalNode`, which reads it and passes `portal`; every other node draws through `Node` and receives no `portal` key at all. The item cache and the root memo are no longer keyed on `portal`, so the portal's mount re-renders the context's readers only. H.5: a surface that hydrated keeps drawing its tree (`useState(hydrating)`).
      - `packages/starter/src/implementations.tsx`: `Select`, `Menu`, `Popover`, `Dialog` and `Tooltip` pass `{ portal: true }` (Biome reflowed those five calls). `proof/renderer/primitives/index.tsx` and `examples/demo-host/primitives/index.tsx` gain a `bindOverlay` helper for their overlay kinds. The generic test fixtures (`react-surface.tsx`, `react-client.tsx`, `conformance-browser.tsx`) declare `dialog` only; their observed props type is `ImplementationProps & { portal? }`, and `data-portal` is gone from the generic `div`.
      - **Finding, fixed here:** `conformancePage()` (`src/conformance/react/page.tsx`) and `rendererSuite()` (`server.tsx`) rebuild every binding to count or record calls, and dropped the declaration, so a hydrated starter dialog never reached the portal. Both now keep it. Any adopter wrapper that rebuilds bindings must do the same; the migration checklist says so.
      - `bench/streaming.bench.ts`: the mount tree is agent-home plus one open dialog (681 nodes, one declared). Pass 1 now counts a node's first draw in a mount, pass 2 a redraw (`streaming-client.tsx`), and a new `declaredRedraws` metric counts the redraws given the portal. Gates in every run: `createRoot` renders equal the node count with no redraw; `hydrateRoot` renders equal the node count plus declared nodes, every redraw a declared one.
      - Docs: spec §11 (`implement`'s declaration, `portal` only for declared implementations, the cache-reset line and the hydration rule, design text), `docs/renderer.md` (the field table, the overlay section with a declared example, the node-cache paragraph, "Server rendering and hydration", which now says portal content is not in the server's markup), `docs/model.md`, `docs/migration-0.5.md` ("implement: declare portal use"), the LF-39 row of `docs/adopters-0.5.md`, `CHANGELOG.md`, and the skill's `references/renderer.md`.
      - Register (`register-0.5.0.json`): `changed` for `./react` `ImplementationProps`, `implement` and `Implementation`, `added` for `PortalProps`. The starter's declarations do not change (`implementations` is still `Implementation[]`), so `register-0.5.0-starter.json` has no entry. `src/sdk/gen.ts` names no `portal`; unchanged.
    - **Measured** (`plans/evidence/046-hydration.md`, production React, load 19 to 24, median of 5): `hydrateRoot` of the 681-node tree 682 renders (681 + 1) in 7.9 ms, against 1,361 (681 + 680) in 14.1 ms with `HEAD`'s renderer on the same bench. `createRoot` 681 renders either way. The production run's focus-continuity budget (0.5 ms at 1,000 host elements) read exactly 0.500 once at load 24 and 0.30 on the next run; it is a timing gate this task does not touch.
    - **H.5 is not reachable by a test.** React batches every update scheduled in the hydration commit (a child's layout effect, a click from a sibling's layout effect, the core's redraw) with the portal ref's `setPortal`, so no render runs with `hydrating` false and `portal` null. Removing the guard fails no test; it is kept, as the design asks, as one `useState`. `local_state_and_focus_survive_the_portal_mount` presses and focuses the button inside the hydration commit, the earliest a write can land, and proves both survive.
    - **Tests.**
      - `react-browser.test.tsx`: `hydration_draws_each_implementation_once` (stack 1, text 2, button 1, dialog 2; it fails with `portal` put back in the cache key), `portal_declaring_implementation_draws_again_with_the_portal`, `hydration_reports_no_recoverable_error` (valid, invalid, and both with `invalid="keep-last"`, through new `?invalid=keep-last` and `?early` modes of `react-client.tsx`), `local_state_and_focus_survive_the_portal_mount`. The plan 035 cases (`client_mount_renders_each_implementation_once`, `client_mount_passes_the_portal_on_the_first_draw`) stand for `create_root_mount_still_draws_once_with_portal_set`; their `firstPortals` expectations now name declared kinds only.
      - `react-types.test.tsx`: `undeclared_implementation_cannot_read_portal` (`@ts-expect-error` on reading `portal` undeclared, a `PortalProps` component without the declaration, `{ portal: false }`, and `items[0].portal`).
      - `react-ssr.test.tsx`: only the declared dialog is given `portal`, and it is undefined on the server.
      - `packages/starter/src/__tests__/browser.test.ts`: `starter_overlays_open_in_the_surface_portal_after_hydration` (absent from the server markup, in the portal after `hydrate`, no recoverable error, server nodes kept).
      - `bench-json.test.ts`: `hydrateRoot.renders` is `createRoot.renders + 1` and `declaredRedraws` is 1.
      - Removed as vacuous: `data-portal` assertions in `react-surface.test.tsx`, `preview-react.test.tsx` and `validator_runs_once_per_tree`.
    - **For Task 9.** The suite's "each implementation drawn once" check must count through `conformancePage()`'s wrapper, which now keeps the declaration; expect one extra draw per declared node after mount.
    - **Check.** `bun run check`: build, gen, typecheck, lint, format, and 2,495 tests pass, 6 skip, 0 fail. A first run at load 20 to 24 failed `all_runners_agree_on_template_trees` and `preview_session_template_errors_keep_the_previous_draft` on the runner's 100 ms render limit (`limit-exceeded`); both pass alone, and the rerun passed whole.

- [x] Task 9: Prove `<Surface>` under streaming server rendering and Suspense, and say what overlays the server omits (LF-39)
  - Acceptance Criteria:
    - Functional:
      - `rendererSuite()` gains a case that renders the app's surface with `renderToPipeableStream` inside a `<Suspense>` boundary and checks the streamed markup holds the same surface markup `renderToString` gives.
      - `rendererBrowserSuite()` gains a case that hydrates that markup inside a Suspense boundary and checks: no recoverable error, each implementation drawn once (Task 8), an intent raised after hydration carries the accepted revision.
      - A repository browser test streams a real response in which a sibling boundary resolves late, and proves the surface hydrates before it and stays valid when a new tree arrives while the sibling is still pending.
      - `docs/renderer.md` documents both server APIs, the Suspense behaviour, and one statement of what is absent from server markup: content an implementation draws into `portal` is not in the server's HTML and appears after mount; an overlay kept in the DOM tree or the top layer is in the server's HTML. A test pins each half.
      - Spec §11 says server rendering may be streamed and that the core is committed as it draws on the server.
      - No Suspense-specific API is added. If the survey finds the core's commit-while-rendering (`src/react/renderer.tsx:355`) wrong under a replayed boundary, that is a finding to settle before the case is written.
    - Performance: n/a for time. The streamed server render calls each implementation once, asserted by count.
    - Code Quality: the suite cases live with the shared renderer cases (`src/conformance/react/server.tsx`, `browser.tsx`). `/conformance/react` may import `node:stream` (it is on the host-API list); the core and `/react` gain no host API.
    - Security: law 2 on the server: an invalid tree streamed inside a boundary draws the fallback, never a node. Law 1 is untouched.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md` and the conformance reference.
      - `find-docs` — React's streaming server APIs.
    - Library Documentation to Check Before Implementation:
      - React 19.3.1, `/reactjs/react.dev`, `renderToPipeableStream` (options and `pipe` as in Task 1). Markup piped from `onAllReady` holds resolved boundaries with no inline swap scripts, so a test page can insert it as HTML; a progressive response needs a real navigation.
      - Bun's `react-dom/server` build exports both streaming functions (`node_modules/react-dom/server.bun.js`).
    - Documentation Reviewed:
      - `src/conformance/react/server.tsx:42-71` and `browser.tsx:28-63` (today's `renderToString` cases); `src/conformance/react/page.tsx:148` (`hydrateRoot`); `src/__tests__/react-ssr.test.tsx`.
      - `docs/spec.md:1550` ("React error boundaries do not catch server rendering errors"): with streaming, an implementation that throws inside a boundary is reported through `onError` and that boundary is rendered on the client. The docs say which case an app sees.
      - `docs/spec.md:1833`: `/dom` has no server rendering, so `domRendererBrowserSuite()` skips the new cases by name.
    - Options Considered:
      - Use `renderToReadableStream` in the suite to avoid `node:stream` — rejected: the request and most React servers name the pipeable form; the suite subpath may use host APIs. The repository test covers the readable form.
      - Put the progressive case in the suite — rejected: it needs the app's server to stream a response, which the page-host contract does not offer; one repository test proves it.
    - Chosen Approach:
      - Two suite cases on complete streamed markup, one repository test on a progressive response, and the documented statement with a test for each half.
    - API Notes and Examples:
      ```tsx
      const { pipe } = renderToPipeableStream(
        <Suspense fallback={null}><Surface {...props} tree={tree} /></Suspense>,
        { onAllReady: () => pipe(writable), onError: fail },
      );
      ```
    - Files to Create/Edit:
      - `src/conformance/react/server.tsx`, `src/conformance/react/browser.tsx`, `src/conformance/react/page.tsx`: the cases and the Suspense mount.
      - `src/conformance/dom/` (tentative): the skip list for the new case names.
      - `src/__tests__/react-ssr.test.tsx`, `src/__tests__/react-browser.test.tsx`, `src/__tests__/fixtures/react-client.tsx`: the repository tests.
      - `examples/demo-host/` and `packages/starter/` conformance tests: they run the suites and must pass the new cases.
      - `docs/renderer.md`, `docs/conformance.md`, `docs/spec.md` (§11, §13), `docs/adopters-0.5.md`, `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: no entry expected; confirm with the API gate.
  - Test Cases to Write:
    - `surface_streams_inside_suspense_with_the_same_markup` (suite): fails if streamed markup differs from `renderToString`'s for the surface.
    - `surface_hydrates_inside_suspense_without_recoverable_errors` (browser suite).
    - `surface_hydrates_while_a_sibling_boundary_is_pending`: the progressive repository test.
    - `arrival_during_pending_hydration_is_accepted_once`: a new tree before the boundary hydrates is drawn and its revision is the one intents carry.
    - `invalid_tree_streams_the_fallback`.
    - `server_markup_omits_portal_content`, `server_markup_keeps_in_tree_overlay_content`.
    - A mutant in the conformance tests: a renderer that draws portal content on the server fails the suite.
  - Notes (executed 2026-11-30):
    - **Survey: commit-while-rendering holds under a replayed boundary.** A hydration render React discards and restarts calls `core.commit(prepared)` again with the same input; `stage` returns the committed snapshot (`core.committed.input === input`), so the replay draws the same tree and reports nothing twice. A mismatch that makes React client-render a boundary starts a fresh mount that prepares the same input against the committed core. Seen in practice: the proof host's third hydration of one page rendered every node twice and committed once (most likely focus events from the dialog the previous example opened). No code change.
    - **Finding, deviation from the chosen approach: the suite streams with `renderToReadableStream`.** The plan took `renderToPipeableStream` on the premise that `/conformance/react` may import `node:stream`. It may not: `portability.test.ts` allows that subpath only React and relative imports, and forbids a dynamic `import(` outside `/preview`'s loader, and the same entry is bundled into the adopter's browser page (where `react-dom/server`'s browser build has no `renderToPipeableStream`, and Bun's `node:stream` polyfill adds about 200 KB). The readable form is documented, host-free and runs on Node, Bun and the browser. The pipeable form moved to the repository tests (`react-ssr.test.tsx`), and the progressive test uses the readable form, so both APIs are proved. Spec §13's host-API rule is unchanged.
    - **What changed.**
      - `src/conformance/react/server.tsx`: `recording(implementations)` (the binding wrappers the server suite already built, now shared with the browser suite, keeping the portal declaration) and `streamToString(element)`, both module-internal. New case `surface_streams_inside_suspense_with_the_same_markup`: each example × theme × design system, valid and with an unknown root kind, streamed inside `<Suspense>` equals `renderToString` of the same boundary, with the same calls, each node once; the invalid variant calls nothing. It compares against the boundary-wrapped string because React hoists resources (the starter's image `preload`) ahead of the boundary in both. It has its own recorder: the stream is awaited, and the suite's cases may run concurrently.
      - `src/conformance/react/browser.tsx`: new case `surface_hydrates_inside_suspense_without_recoverable_errors`: for each example and the first `interactions` fixture's tree, streamed markup hydrates inside `<Suspense>` with no recoverable error or console error, server nodes kept, every server-drawn node drawn once and a declared one at most twice; after the interaction tree hydrates, its `act` raises intents whose `origin.revision` is the tree's.
      - `src/conformance/react/page.tsx`, `src/conformance/renderer/page.ts`: `hydrate(markup, input, styles, suspense?)` and `draws()`, committed draws per `domId` counted in a layout effect of the binding wrapper. Render calls overcount: React Aria's own updates and a restarted hydration render are not the renderer redrawing (Task 8's "for Task 9" note anticipated render counts; committed counts are what the rule means).
      - `/conformance/dom` defines neither case (they live in the React files), so no skip list was needed.
      - Docs: `docs/renderer.md` "Stream the server render" (both APIs, an example, Suspense, hydrating beside a pending boundary, how a throw is reported under streaming, and the one statement of what overlay content the server's markup holds), `docs/conformance.md` (both rows and a note on the Suspense case), spec §11 (streaming, Suspense, the commit rule under replay, the overlay statement) and §13 (the two React-only cases), the LF-39 row of `docs/adopters-0.5.md`, `CHANGELOG.md` (Added), the skill's `references/renderer.md`.
    - **Finding: keep the tree's state inside the surface's boundary.** An arrival held in state above a still-pending sibling boundary re-renders that sibling; React then drops its server markup and renders it on the client, and reports no recoverable error. The progressive fixture keeps the tree in a component inside the surface's boundary; the guide says so.
    - **Tests.**
      - `react-ssr.test.tsx` (pipeable form): `surface_streams_inside_suspense_with_the_same_markup` (the streamed render calls stack, text, button, dialog once each), `invalid_tree_streams_the_fallback`, `server_markup_omits_portal_content`, `server_markup_keeps_in_tree_overlay_content` (a new `inTree` option of the fixture `renderer()` draws the dialog in place, undeclared), `streamed_throw_inside_a_boundary_is_reported_and_left_to_the_client` (pins the guide's statement).
      - `react-browser.test.tsx`, with new fixtures `react-streaming.tsx` (a whole document: the surface's boundary and a late sibling) and `react-streaming-client.tsx`, served as a progressive `renderToReadableStream` response at `/stream`: `surface_hydrates_while_a_sibling_boundary_is_pending` (the surface answers at revision 1, its server nodes are kept and the portal mounts while the sibling shows its fallback; the sibling then hydrates with no recoverable error) and `arrival_during_pending_hydration_is_accepted_once` (revision 2 arrives while the sibling is pending: validated once, drawn, carried by the next intent).
      - `conformance-renderer.test.tsx`, `conformance-renderer-browser.test.tsx`: the case-name lists; the throwing mutant fails the stream case; `suspense_hydration_case_passes_with_an_overlay_and_catches_portal_content_on_the_server` (with the overlay tree as an example the reference bindings pass, and a `server-portal` mutant that draws its dialog's content into the server markup fails on "Hydration failed").
      - The starter (`suites.test.ts`, `browser.test.ts`), the proof (`conformance.test.ts`, `conformance-browser.test.ts`) and the demo host (`tests/conformance*.test.ts`) pass the new cases unchanged.
    - **Register.** No entry: `recording` and `streamToString` are not exported from the subpath index. The page's `hydrate` gains an optional fourth argument and the page a `draws()` method, an additive change to the test-page API (`ConformancePageApi`), recorded under Added in `CHANGELOG.md`; the API gate ran inside `bun run check` and passed.
    - **For Task 10.** List under the security sweep: the Suspense browser case is where law 2's server half (an invalid tree streams only the fallback) and the portal rule meet adopters. The `node:stream` premise in this task's code-quality line was wrong; the impact analysis should say the host-API list in spec §13 does not let `/conformance/react` import Node built-ins.
    - **Check.** `bun run check`: build, gen, typecheck, lint, format, and 2,506 tests pass, 6 skip, 1 fail: `spec_paragraphs_stay_short`, on the §11 bullet this task had lengthened. The additions were split into their own bullets; `docs-spec-structure.test.ts` and the other docs and guide tests (59) then passed. The full run was not repeated after that docs-only change. An earlier run failed `gen:check` because a `biome check --write` over `src/__tests__` had reformatted generated and unrelated files; those were restored from `HEAD`.

- [x] Task 10a: Close the impact-analysis findings F1–F8 and F10
  - Acceptance Criteria:
    - Functional: each `execute` finding of `plans/evidence/046-impact-analysis.md` is done. F1: the README's streaming example uses `validatePatched`, and its root, `/sdk` and `/react` rows name this plan's exports. F2: the stream guide says where `validator`, `llm`, `send` and `now` come from, `end()`'s comment gives its revision, and the stale `shown` is gone. F3: `docs/security.md` says a tree changed after acceptance is not walked again. F4: the skill's host-API line says which host API each subpath gets. F5 to F7 and F10: plans 049, 050 and 054 are amended. F8: the design note has an "As shipped" section.
    - Performance: n/a — docs and plan text.
    - Code Quality: the README example stays executed by `readme-guide.test.tsx`, and the guide loop by `sdk-guide.test.ts`.
    - Security: F3 states the one condition under which an accepted tree is not re-checked.
  - Approach:
    - Skills to Use:
      - `liveframe-execution`, `karpathy-guidelines`.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - The findings table; `src/__tests__/portability.test.ts:20-52`; `src/host/render.ts:190-205`; `src/validate/patch.ts:19-60`.
    - Options Considered:
      - none beyond the approved dispositions.
    - Chosen Approach:
      - One docs-and-plans task. No code change in `src/` beyond the README fixture's `export`.
    - API Notes and Examples:
      - none.
    - Files to Create/Edit:
      - `README.md`, `src/__tests__/fixtures/readme-quickstart.tsx` (exports `validator`), `src/__tests__/readme-guide.test.tsx`, `docs/sdk.md`, `docs/security.md`, `.agents/skills/liveframe-execution/SKILL.md`, plans 049, 050 and 054, `plans/evidence/046-incremental-acceptance-design.md`, `plans/backlog.md`.
  - Test Cases to Write:
    - none new; `readme_quickstart_runs` now executes `validatePatched`.
  - Notes (executed 2026-11-30):
    - Done as listed. The README quickstart's `validator` is exported, so the patch snippet can pass it; `readme_quickstart_runs` checks the README holds the fixture and the snippet word for word and runs both. The backlog entry "Make the streaming guide's loop self-contained and exact" is closed (A1 and A2 here, A3 in Tasks 5 and 6), F9 is an update on "Re-run the full benchmark suite on a quiet host", and the Further Action on the take-per-push margin is its own P4 entry.

- [x] Task 10b: Hydrate beside a pending boundary in WebKit, and say when a streamed client starts (F11)
  - Acceptance Criteria:
    - Functional: `surface_hydrates_while_a_sibling_boundary_is_pending` and `arrival_during_pending_hydration_is_accepted_once` pass in Chromium, Firefox and WebKit. A third case pins what React's async module bootstrap does: it hydrates beside the pending boundary in Chromium and Firefox, and in WebKit only once the response ends. `docs/renderer.md` and spec §11 say when a streamed client starts and how to make it start early in WebKit.
    - Performance: n/a.
    - Code Quality: test-only. The fixture builds the streaming client as an IIFE and inlines it with `bootstrapScriptContent`; `?bootstrap=module` keeps the external form.
    - Security: none. Law 2 is unchanged; the cases assert no recoverable error.
  - Approach:
    - Skills to Use:
      - `investigate-first` — the failure was ambiguous between the library, the fixture and the engine.
    - Library Documentation to Check Before Implementation:
      - none beyond Task 9's React lookup; the engine behaviour was probed directly.
    - Documentation Reviewed:
      - `src/__tests__/react-browser.test.tsx` (the `/stream` route and the two cases); `src/__tests__/fixtures/react-streaming-client.tsx`.
    - Options Considered:
      - Skip the two cases in WebKit — rejected: the guide would then promise early hydration the repository never shows in Safari's engine.
      - `bootstrapScripts` with the ESM bundle — rejected: a classic script makes the bundle's top-level `var name` the global `window.name` (always a string), so the client throws in every engine.
    - Chosen Approach:
      - An inline IIFE bootstrap, waits polled on a timer, and a pinned module-bootstrap case.
    - Files to Create/Edit:
      - `src/__tests__/react-browser.test.tsx`; `docs/renderer.md`; `docs/spec.md` §11; `CHANGELOG.md`.
  - Test Cases to Write:
    - `an_async_module_bootstrap_hydrates_beside_a_pending_boundary_except_in_webkit`.
  - Notes (executed 2026-11-30):
    - **Cause, from a React-free probe** (an open `text/html` response, Playwright's WebKit on Linux): WebKit fetches an external async script, classic or module, and does not run it while the document is loading, even 8 s and 64 KB later. An inline script runs as it arrives. WebKit also commits nothing until about 8 KB of body have arrived, and it runs no animation frame while loading. Playwright's default `waitForFunction` polling, `waitForSelector` and `click` actionability checks all wait on animation frames, so they hang there.
    - **Changes.** The fixture builds the streaming client as an IIFE and inlines it with `bootstrapScriptContent`, and `?bootstrap=module` serves React's async module form. A `poll` helper waits on a 50 ms timer, and the clicks inside the still-loading window use `dispatchEvent("click")`. `docs/renderer.md` "Stream the server render" and a spec §11 bullet say an external async bootstrap runs in WebKit only once the document has loaded, and that an inline one runs as it arrives. The CHANGELOG's LF-39 Added line says so too.
    - **Tests.** The three cases pass in Chromium, Firefox and WebKit. With the old fixture, the two Task 9 cases failed in WebKit every time, at load 11 and at load 27.
    - Real Safari was not run. The statement is worded as checked with Playwright's WebKit build.

- [x] Task 10: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional: `plans/evidence/046-impact-analysis.md` records each of the twelve impact areas, or `None — <reason>`. Findings go to the owner in one table with a recommended disposition; `execute` findings become tasks above this one, `backlog` findings go to `plans/backlog.md` and Further Actions.
    - Performance: the sweep lists the patched-accept, stream end-to-end, whole-tree arrival and hydration rows before and after.
    - Code Quality: the sweep checks that every register entry has a migration or changelog line, that no existing corpus expectation or hash vector changed, and that `tree-rule-parity.test.ts` still names three implementations.
    - Security: the sweep states, per addition, the law it touches and the rejection test that holds it, and lists every place a walk is now skipped with the record read that allows it.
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
      - One sweep after Task 9. It includes the three users of the acceptance record outside this plan: plan 045's session and transport, plan 050's LF-31 (skip the host's repeat validation) and LF-38 (the index carry now lives in the record), and it checks the MCP tools and the demo host as agent-authoring and example surfaces.
    - API Notes and Examples:
      ```bash
      bun run check && bun run bench && bun run demo:test && bun run guide:test
      ```
    - Files to Create/Edit:
      - `plans/evidence/046-impact-analysis.md`; `plans/backlog.md`; `roadmap.md` §3; this plan's Compromises Made and Further Actions.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-11-30):
    - `plans/evidence/046-impact-analysis.md` records the twelve areas, the laws per addition, every place a walk is skipped with the record read that allows it, the code-quality sweep, and before and after rows for the patched accept, the stream end to end, whole-tree and patched arrival, hydration and the validator. It found eleven findings. The owner approved every recommended disposition: F1 to F8 and F10 executed in Task 10a, F11 in Task 10b, and F9 folded into the quiet-host backlog entry.
    - Plan 050 learns that R9's compiled walk already writes the record, so the first `checkOffered` after `renderPlacement` no longer walks the tree. Its Task 2 is amended.
    - Verification: `bun run check` passed whole (2,508 pass, 6 skip, 0 fail), and so did `demo:test`, `guide:test` and Firefox's whole suite. WebKit's two failures were fixed in Task 10b. `release:gate` still fails at the MCP step (plan 045 F11, backlog P1, plan 049). Details are in the evidence's Verification section.

## Verification (whole plan)

- `bun run check`
- `bun run bench` (includes `bench/patched.bench.ts` and `bench/stream-e2e.bench.ts`)
- `bun --conditions liveframe:source bench/streaming.bench.ts --production` and `--patches --production`
- `bun test --conditions liveframe:source ./src/__tests__/patched.test.ts ./src/__tests__/patch-differential.test.ts ./src/__tests__/tree-rule-parity.test.ts ./src/__tests__/sdk-stream.test.ts ./src/__tests__/react-ssr.test.tsx ./src/__tests__/conformance-renderer-browser.test.tsx`
- `LIVEFRAME_BROWSER=webkit bun run test` and `LIVEFRAME_BROWSER=firefox bun run test`
- `bun run demo:test` and `bun run guide:test`
- `bun run release:gate`

## Compromises Made

- **The every-change stream row is recorded, not gated** (Task 7, owner's choice 2026-11-29). At 4,003 nodes it takes 0.6 to 1.0 s against the 500 ms first proposed, and its cost grows with the square of the document, because each update copies the carried id index and the id set and makes about eight identity passes over the growing list. Plan 050 Task 9 owns it.
- **The patch-byte bound is 2.5 times, not the request's 1.5** (Task 1 decision). With single-node inserts the bound is unreachable on framing alone (about 2.05 times at any frame size). Plan 050 adds the multi-node insert and the 1.5 times gate.
- **The record holds the id set, not a node index** (Task 2). Building index entries in the walk cost 4 to 5%. The node index stays `patch.ts`'s per-tree cache, carried by `validatePatched`. The first patch of a base still builds it, at about 1 ms for 4,900 nodes.
- **The record's deepest level is an upper bound after an incremental accept** (Task 3, design V.4). A patch that makes the tree shallower leaves the recorded depth higher, which can only make a later core walk a tree it could have skipped.
- **H.5's guard has no test** (Task 8). React batches every update of the hydration commit with the portal's mount, so no render reaches it. It is kept as one `useState`.
- **Quiet-host proof is open.** Task 2's validator A/B was inconclusive, Task 3's was not run, and this sweep's ran at load up to 45 (impact analysis, Validator). Every wall-clock figure in this plan is indicative. The quiet-host backlog entry carries it to plan 049.
- **Full test runs were not repeated after docs-only fixes** in Tasks 5, 6 and 9 (an acceptance-map quote, two spec paragraph splits). The affected suites were re-run. This task's `bun run check` covers the tree they left.

## Further Actions

- ~~**Count a stream snapshot against `limits.bytes` before it is drawn**~~ Done after Task 5 (2026-11-29): taken trees count their open shells' bytes and expression nodes, the closing bracket and the revision's digits (Task 5 notes).
- **Widen the take-per-push margin of `bench/stream-elements.bench.ts`** (priority low). The row is 2.90 times `renderElements` against a 3 times budget at load 10 to 16. Most of it is the 0.4 cost of building a tree per change, which plan 046's per-frame loop avoids. If the gate starts to flake, re-measure on a quiet host before changing code. Backlog: [Widen the take-per-push margin of `bench/stream-elements.bench.ts`](backlog.md#widen-the-take-per-push-margin-of-benchstream-elementsbenchts) (P4).
- **Run the quiet-host benches this plan left open** (impact analysis F9). Backlog: an update on [Re-run the full benchmark suite on a quiet host](backlog.md#re-run-the-full-benchmark-suite-on-a-quiet-host), scheduled in plan 049.
- **Handed to plan 050** (no backlog entry, since the plan holds them): the multi-node insert and the 1.5 times byte gate, the every-change stream row, the runner-side writers of the record (LF-31), and F10's coalesced-client row (Tasks 2, 8 and 9, amended by Task 10a).
