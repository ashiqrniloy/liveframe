# Phase 7 Part AF: Host Session, Store and Transport

Depends on: plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md) (the 0.5.0 scope decision, `register-0.5.0*.json`, `docs/migration-0.5.md`, the placement hash pin of LF-19 and the format-stability rule of LF-63) and plan [044](044-Phase-7-Part-AE-Intent-Boundary.md) (LF-23 intent identity and `Store.claimIntent`, LF-24 the context argument, LF-42 the emit queue). Followed by plans [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md) (LF-35 changes how a patch arrives at the surface core) and [049](049-Phase-7-Part-AJ-Release-0-5-0.md) (LF-41 benches these paths at scale). Source: [`requests/synapta-0.4.0-requests.md`](requests/synapta-0.4.0-requests.md) LF-28, LF-30, LF-33 and LF-62, and two entries of [`backlog.md`](backlog.md): "Do not carry a prior render's `patch`, `reset` or `migrated` on a skipped `renderPlacement`" and "Carry the manifest on `Served` or document the lookup".

## Objectives

- Approve one design for the served record, the session helper, the store additions and the client transport before any of them is built.
- Let a host keep the last served surface outside the process that rendered it, so a host with several replicas, or one that restarts, keeps its patch chain and can check an intent.
- Remove the per-render fields from what a skipped render returns, and give a host the manifest without a second lookup.
- Cut a placement load on a database store to one round trip, and a page of placements to one round of reads and one `resolve` call.
- Prove tenant isolation in `storeSuite`, and give `Store` a filtered, paged placement listing and optional package listing and deletion.
- Ship the browser half of a host once: a framework-free transport that applies frames, tracks the accepted revision, asks for a whole tree after a gap and keeps the last valid view.

## Expected Outcome

- `plans/evidence/045-host-session-design.md` and an approved decision log fix every shape below and say how spec §7.7 Rule 1 and spec §14 read afterwards.
- `Served` splits into a JSON `ServedRecord` (format `liveframe-served/1`, with a published schema) and the process-local parts. `reviveServed(record, wiring)` rebuilds a `Served` in any process and fails closed on a record it cannot trust.
- A render that was skipped says so in its result and carries no `patch`, `reset` or `migrated` from an earlier render.
- `ServedStore` (`get`, compare-and-set `put`) has a memory reference implementation, and `servedSuite()` proves an app's own.
- `createSession(wiring, servedStore)` renders, handles intents and answers each client a patch or a whole tree. A test renders in one process and handles the intent in another, and the patch chain continues.
- `renderPlacement` and `handleIntent` still work with no session and no `ServedStore`.
- `loadPlacement` reads the package and the state in parallel. A store with the optional `Store.load` serves a twelve-placement page in one round of reads, and `renderPlacements` calls `resolve` once for the page.
- `storeSuite()` fails a store factory whose tenants can read each other's records, and covers paging and the optional methods. `memoryStore()` and `fileStore()` pass.
- `@arnilo/liveframe/surface` exports the client transport. The demo host's server uses the session and its client uses the transport.

This plan implements the host-runtime part of the 0.5.0 work proposed in roadmap Phase 7. It changes stored and wire shapes an adopter writes into its backend (`Served`, the `Store` interface, the frame between server and browser), which is why it lands in the 0.5.0 break window. It ships no storage backend, no transport protocol, no tenancy policy and no session identity: spec §14 keeps "a storage backend" and "authorisation" as non-goals, and every addition is an interface, a reference implementation for tests and single-node hosts, or a pure function. Sharing one render across viewers (LF-29), skipping repeat validation (LF-31) and benches at adopter scale (LF-41) are other plans. No version is bumped and nothing is published. Spec sections touched: §7.4 (storage), §7.7 (the host pipeline), §10 (errors for a rejected record), §11 (the surface core's neighbours in `/surface`), §13 (subpaths and conformance), §14 (wording only).

## Rules for every task

1. **The laws bound every design.** A record read from a `ServedStore` or a `Store` is untrusted (spec §7.4 Rule 1): it is checked before it is used, and a failure is a typed error, never a fallback to a weaker check (law 2). A session never decides what a viewer may do: `authorize`, `dispatch` and `resolve` stay the host's, and the order `checkOffered`, then `authorize`, then the effect is unchanged (law 4, spec §7.7 Rule 5).
2. **No hidden state.** Nothing in this plan keeps a map, a cache, a queue or a timer inside the library between calls unless the host created the object and passed it in, as it does with `verifiedPackages()` (`src/store/verified.ts:8-29`). Task 1 says how spec §7.7 Rule 1 reads afterwards.
3. **Every optional method is optional.** A `Store` without `load`, `listPackages`, `listVersions` or `deletePackage` is still a `Store` and behaves as it does in 0.4.0. `storeSuite()` checks a method only when it is present, as it does for `putStateIf` (`src/conformance/store.ts:109-146`).
4. **Breaks are registered.** A changed or removed declaration has a `changed` or `removed` entry in `scripts/release/api/register-0.5.0.json`, a heading in `docs/migration-0.5.md` with a before and an after, a CHANGELOG line and an adopter checklist, in the same task. Additions use `added`.
5. **Format chores.** `ServedRecord` is a stored document: its TS type and JSON Schema change together, a test validates one against the other, it has cases under `conformance/corpus/served/`, and LF-63's stability rule (plan 043) covers it.
6. **Shapes are proposals.** Tasks 2 to 10 state the shapes Task 1 puts to the owner. If the decision changes one, the affected task's criteria, files and tests are amended before it starts. If the owner declines an item, the decision log names who owns the problem and the task is closed as declined.

## Handoffs from sibling plans

The sixteen plans of this family were drafted in parallel from one request document. These are the points the other plans' surveys raised that bear on this one. Settle each before the task it names starts. Where a sibling plan has changed since, its file wins and this list is amended.

- **Rebase on plan [044](044-Phase-7-Part-AE-Intent-Boundary.md)'s shapes.** It edits `handleIntent`'s types first. `createSession` relies on its `Store.claimIntent` for exactly-once dispatch, the served record keeps `package: { id, version, hash }` and `scope` for its context argument, and the transport's `onIntent` promise must settle only after the answering frame is accepted, which is what its emit queue needs.
- **The transport never forwards `navigate`.** Plan [047](047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md) (LF-48) proposes it as renderer-delivered, and `checkOffered` refuses a posted one. Plan 047 adds the test to Task 10's transport. (Resolved by plan 047 Task 6: the transport sees only what reaches `onIntent`, so no filter was needed; `a_navigate_is_never_sent_by_the_transport` proves it.)
- **The hash pin and `admit` run on both load paths** (plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md), LF-19): separate reads and `Store.load`. *Amended by Task 1:* `deletePackage` keeps a tombstone, so a different hash under a deleted version is still refused; the pin remains the protection against a store that swaps content, in plan 043's words.
- **`liveframe-served/1` is a stored format**, so plan 043's stability rule, `liveframe check` and corpus replay cover it from its first release.
- **Call the runner through one helper in `renderPlacements`** (Task 7), so plan [050](050-Phase-7-Part-AK-Release-0-6-0-Scope-And-Host-Throughput.md)'s optional `Runner.renderMany` (LF-32) is used when present. The served record must also revive a tree that came from plan 050's render cache (LF-29).
- **Plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md) moves the transport onto `validatePatched`** (LF-35). Until then it uses `applyPatch` and whole validation; keep that step in one function.
- **Plan [053](053-Phase-7-Part-AN-Layouts-As-Widgets-And-Customization-Records.md) builds on Task 9 and Task 6**: slots are filled with `listPlacements({ slot })`, and bound state is read through `Store.load` where it exists.
- **Plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md) owns the scale benches** (memory per served record, a store with latency, twelve surfaces). This plan adds only its three rows.

## Tasks

- [x] Task 1: Design the host session, the store additions and the client transport, and record the decision
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/045-host-session-design.md` fixes, with one worked example each: the `ServedRecord` fields and its format id; what `reviveServed` checks and in which order; the `renderPlacement` result for a rendered and for a skipped call; the `ServedStore` interface, its key and its compare-and-set rule; the `createSession` calls; `Store.load`; `renderPlacements` and how one `resolve` call serves several placements; the `listPlacements` query and page; `listPackages`, `listVersions` and `deletePackage`; the frame type shared by the session and the transport; the transport's calls.
      - It settles these findings from the survey, each with the option chosen and why:
        1. **Statelessness.** Spec §7.7 Rule 1 says the pipeline "keeps no object, map, cache or timer between calls", and `decision-logs/2026-11-08-1115-stateless-host-pipeline.md` rejected a stateful controller. The request's `createSession` "serialises per placement and scope". An in-process queue is state the rule forbids and does nothing across replicas. The proposal: the session serialises through the `ServedStore` compare-and-set and holds only its arguments, so Rule 1 stands as written and gains one sentence naming `ServedStore` as where the state lives.
        2. **Which manifest a revived validator is compiled from.** The request puts the manifest on the record. A validator compiled from a manifest read out of an untrusted record would let a tampered record widen what `checkOffered` accepts. The proposal: the record carries `package: { id, version, hash }` only; `reviveServed` reads the package through `Store` and the `verified` cache, requires the hash, and compiles from that manifest. `Served.manifest` is then the verified package's frozen manifest, which closes the backlog item without trusting the record.
        3. **Aliases across placements.** `resolve` answers `Record<alias, SourceResult>` (`src/host/types.ts:36`). Two placements on one page can both bind `tasks`, so a batched call needs a key that cannot collide.
        4. **Paging changes a return type.** `listPlacements(): Promise<Placement[]>` (`src/store/index.ts:20`) cannot carry a cursor. The choice is a break (one method that returns a page) or a second optional method.
        5. **`deletePackage` and immutability.** After a delete, `putPackage` accepts a different hash under the same `(id, version)` (`src/store/memory.ts:28-43`). A placement pinned by hash (LF-19, plan 043) is protected; an unpinned one is not. The design says what a store must do.
        6. **Who owns the surface core.** `/react` and `/dom` create their core inside the adapter (`src/react/renderer.tsx:314`, `src/dom/renderer.ts:108`) and take a `tree`. The request says the transport "drives a surface core". The proposal: the transport hands the adapter a tree and never holds a core, so both adapters use it unchanged.
      - The decision log is written with `create-decision-log` only after the owner approves the design. It states that spec §14 keeps "a storage backend" and "authorisation" as non-goals, and that it amends the 2026-11-08 decision only in the sentence finding 1 names.
      - `docs/spec.md` §7.7 Rule 1 and §14 carry the approved wording in this task. Later tasks add their own contract text.
    - Performance: the design states, for a host with no in-process `Served`, what each request pays: one `ServedStore.get`, one validator compile or cache hit, one whole-tree validation, one `put`. It names the bench row Task 3 adds.
    - Code Quality: one design note and one decision log. No code. Every shape names the subpath it lives in (`references/liveframe.md` §2): record, revive, `ServedStore`, session and `renderPlacements` in `/host`; `Store` methods in `/store`; `servedSuite` in `/conformance`; the frame type and the transport in `/surface`.
    - Security: the note has one table: each new input (a record, a frame, a page cursor, a batched `resolve` answer), who can write it, what checks it, and the error when the check fails. Laws 2 and 4.
  - Approach:
    - Skills to Use:
      - `create-decision-log` — the split of `Served`, the session and the `Store` changes are API decisions that need the owner's approval.
      - `liveframe-execution` — `references/storage.md` for the host pipeline and stores.
    - Library Documentation to Check Before Implementation:
      - none; read `src/host/types.ts:32-69`, `src/host/render.ts:154-307`, `src/host/intent.ts:21-47`, `src/store/index.ts:14-30`, `src/store/load.ts:125-196`, `examples/demo-host/server.ts:209-408` and `examples/demo-host/client.tsx`.
    - Documentation Reviewed:
      - Spec §7.4, §7.7, §14; `decision-logs/2026-11-08-1115-stateless-host-pipeline.md`; `docs/host.md:124-146` ("What a call returns") and `:250-272` ("What stays yours"); the request's LF-28, LF-30, LF-33, LF-62 and LF-65 (keying `Served` per viewer session).
      - `src/validate/offered.ts:18-44`: `checkOffered` validates a served tree once per validator and remembers it by object identity, so a revived tree is validated on first use even if revive did nothing.
    - Options Considered:
      - An in-process lock map inside `createSession` — rejected: it is the state Rule 1 forbids, and it does not serialise two replicas.
      - Persist the compiled validator — rejected: it is closures, not data.
      - Build each item with no shared design — rejected: the frame type joins the session to the transport, and the `Served` split decides the skipped-render shape.
    - Chosen Approach:
      - One design note and one decision, as plan 037 Task 1 did for the interaction additions.
    - API Notes and Examples:
      ```ts
      // The proposal, in one view.
      type ServedRecord = { format: "liveframe-served/1"; placementId: string; scope: string; tree: UiTree; key: string;
        revision: number; package: { id: string; version: string; hash: string }; state: Json; bound: Served["bound"] };
      type Served = Omit<ServedRecord, "format"> & { validator: CompiledValidator; manifest: Manifest };
      type Rendered = { served: Served; skipped: boolean; patch?: TreePatch; reset?: LiveframeError[]; migrated?: LiveframeError[] };
      interface ServedStore {
        get(key: string): Promise<SessionRecord | undefined>;
        /** Writes only when the stored revision equals `expected` (`undefined`: none stored). */
        put(key: string, expected: number | undefined, next: SessionRecord): Promise<boolean>;
      }
      type SurfaceFrame = { placementId: string; revision: number; hash: string } & ({ tree: UiTree; manifest: Manifest } | { patch: TreePatch });
      ```
    - Files to Create/Edit:
      - `plans/evidence/045-host-session-design.md`: new.
      - `decision-logs/<date>-host-session-store-and-transport.md`: new, after approval.
      - `docs/spec.md`: §7.7 Rule 1, §14.
  - Test Cases to Write:
    - n/a — design task. `docs_links_resolve` must still pass.
  - Notes (executed 2026-11-27):
    - `plans/evidence/045-host-session-design.md` fixes every shape (rules D, P, T, N, L, G, K, Y, F), the security table, the declaration changes and the per-request cost. `decision-logs/2026-11-27-2243-host-session-store-and-transport.md` records the owner's approval.
    - Findings: 1. The session serialises through the `ServedStore` compare-and-set and holds only its arguments. 2. The record carries `{ id, version, hash }` only, and revive compiles from the verified package. 3. *Owner's choice:* `SourceCall` gains `id` and `placementId`; answers are keyed by `id`, which equals `alias` for `renderPlacement` (additive) and is `JSON.stringify([index, alias])` for a page. 4. `listPlacements` becomes paged, which the 0.5.0 scope already allowed. 5. *Owner's choice:* `deletePackage` keeps a tombstone `{ id, version, hash }`, so another hash under a deleted version is still `version-conflict`. 6. The transport never holds a surface core.
    - Spec: §7.7 Rule 1 gains the `ServedStore` sentence. §14 names the memory `ServedStore` as not a storage backend, and adds transport protocols, wire encodings and viewer sessions as non-goals.
    - Amendments applied below: Tasks 2, 3, 4, 5, 6, 7, 9 and 10, and the `deletePackage` handoff.

- [x] Task 2: Return a skipped render as its own result, and carry the manifest on `Served` (backlog: skipped `renderPlacement`; backlog: manifest on `Served`)
  - Acceptance Criteria:
    - Functional:
      - `renderPlacement` resolves `Result<Rendered>`. `patch`, `reset` and `migrated` belong to the call that produced them and are no longer fields of `Served`.
      - A skipped render (spec §7.7 R6) returns `{ served: previous, skipped: true }` and nothing else. The changed case: today it returns `previous` by identity with its old `patch` still attached (`src/host/render.ts:251-254`), and a host that forgets the documented `result.value !== previous` check resends an applied patch.
      - `Served.manifest` is the verified package's frozen manifest, shared by reference, not copied.
      - `handleIntent` returns `{ served, actions }` plus the last render's `patch` when it rendered, and `publish` receives a `Rendered` (always `skipped: false`). `Rendered` is a union on `skipped`: a skipped value has no `patch`, `reset` or `migrated` field (design D.1, D.4).
      - `docs/host.md` drops the identity check and the `hash → manifest` map advice. Spec §7.7 R6, R11 and the `Served` bullet state the new shapes.
    - Performance: no added work on the skip path: `render-skipped` still runs no runner, validation or diff. `bench/host.bench.ts` overhead stays within its 0.2 ms budget (`:213`).
    - Code Quality: `Rendered` is built in one place at the end of `renderLoaded`. `graft callers renderPlacement --depth all` and `graft callers handleIntent --depth all` list every caller, and all of them change in this task: the demo host, `docs/host.md`, `docs/getting-started.md`, `src/__tests__/host-*.test.ts`, the benches and any companion package.
    - Security: law 2. A frame the client already applied can no longer be resent by reading a stale field. `checkOffered` still receives `served.tree` and `served.validator`, unchanged.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`.
      - `migration` — a `changed` entry with its migration heading and adopter checklist.
    - Library Documentation to Check Before Implementation:
      - none; read `src/host/render.ts:214-307` and `src/host/intent.ts:120-162`.
    - Documentation Reviewed:
      - Both backlog entries; `plans/evidence/033-impact-analysis.md` F5; `plans/evidence/030-impact-analysis.md` F9; `decision-logs/2026-11-20-2319-release-0-4-0-scope.md` (deferred to 0.5.0); `examples/demo-host/server.ts:244-251` (`manifestOf`, the map every host rewrites).
    - Options Considered:
      - Strip the three fields from a copy of `previous` on a skip — rejected: the fields stay on `Served`, so Task 3's record would persist a patch nobody can use.
      - Document the lookup instead of carrying the manifest — rejected: the verified package is already in hand at R2, so the field costs one reference.
    - Chosen Approach:
      - Move per-render facts to the call's result. The persisted shape of Task 3 then has no per-render field to strip.
    - API Notes and Examples:
      ```ts
      const rendered = await renderPlacement({ ...host, placementId, catalogId, scope, viewer, context, previous });
      if (rendered.ok && !rendered.value.skipped) send(rendered.value.patch ?? rendered.value.served.tree);
      ```
    - Files to Create/Edit:
      - `src/host/types.ts`, `src/host/render.ts`, `src/host/intent.ts`, `src/host/index.ts`: the shapes.
      - `examples/demo-host/server.ts`: remove `manifestOf` and the identity check.
      - `docs/host.md`, `docs/spec.md` §7.7, `docs/migration-0.5.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `changed` for `Served`, `renderPlacement`, `Handled`, `IntentArgs.publish`; `added` for `Rendered`.
      - `plans/backlog.md`: close both entries.
      - `src/__tests__/host-render.test.ts`, `host-intent.test.ts`, `host-guide.test.ts`, `bench/host.bench.ts`: callers.
  - Test Cases to Write:
    - `skipped_render_carries_no_patch_reset_or_migrated`: fails when a skip returns any per-render field of the render that produced `previous`.
    - `served_manifest_is_the_verified_packages_manifest`: fails when the field is missing, copied or taken from an unverified record.
    - `host_guide_examples_send_nothing_for_a_skipped_render`: the guide's code, executed; fails when the example resends a patch.
  - Notes (executed 2026-11-28):
    - `src/host/types.ts` adds `Rendered` (a union on `skipped`, design D.1) and moves `patch`, `reset` and `migrated` off `Served`, which gains `manifest` (the verified package's frozen `pkg.manifest`, by reference). `renderLoaded` builds the `Rendered` once, after R10; R6 returns `{ served: previous, skipped: true }`.
    - `handleIntent`: `Handled` gains `patch?` (the last render's, built by one `handled()` helper); `publish` is typed `(rendered: Extract<Rendered, { skipped: false }>) => unknown` and is not called for a skipped render, so a `setState` that writes the current value publishes nothing.
    - Callers changed: the host tests (`host-render`, `host-intent`, `host-guide`, `conformance-host`, `runner-dependencies`), `bench/host.bench.ts`, `docs/host.md` (all three examples), `docs/getting-started.md` (its `frame` reads `served.manifest`, no store lookup), `examples/demo-host/server.ts` (`manifestOf` and its map removed; `frame` takes a `Rendered`, and a skipped render goes out as a whole tree). No companion package calls `/host`. The guide's old `skipped_render_returns_previous_with_its_patch` test was removed and `guide_examples_send_nothing_for_a_skipped_render` renamed to the plan's name.
    - Spec §7.7: the contract example, R6, R11, a new `Rendered` bullet, the `Served` bullet (`manifest`; "rebuilt, not persisted" stays for Task 3), a new `Delivery` bullet for `publish` and `Handled.patch`, and H9.
    - Register: `changed` for `Served`, `renderPlacement`, `Handled`; `added` for `Rendered`; the existing 044 `changed` entries for `handleIntent` and `IntentArgs` are extended (the comparer reads the first entry per name, so a second entry would be stale). Migration heading "A skipped render returns no patch"; an adopters-0.5 "Backlog" row; CHANGELOG line; both backlog entries closed.
    - `plans/evidence/040-acceptance-map.json`: the plan 033 rows that named the identity-check tests and wording now point at the tests and wording that replace them, with a note.
    - Bench: `renderPlacement` pipeline overhead 0.11–0.13 ms across three runs (HEAD 0.13–0.18) at load ~20–27; one cold run read 0.244. `bench/host.bench.ts` fails its 5 ms `agent-home memoryStore verified loadPlacement` budget at that load on this change and on HEAD alike (5.2–6.0 ms); `loadPlacement` is untouched here.
    - Demo finding: `demo_patch_and_stale_fallback` expected `GET /surfaces/:id?base=<n>` to answer a patch on an unchanged surface, which only worked because the skipped render carried the stale `patch`. That refetch is now skipped and answers the whole tree at the served revision for any base; the test says so. The patch-for-its-base rule stays proven on the intent path. Task 5's session (design N.2) gives the same answer to a client that is behind.
    - Gates: `bun run check` (2364 tests, 0 fail; a first run at load ~27 timed out with browser-only failures that pass alone), `bun run demo:test` (91 pass) and `bun run guide:test` pass.
    - Finding for Task 3: `Served` now has no per-render field to strip, so `toServedRecord` is `Served` minus `validator` and `manifest`.

- [x] Task 3: Persist and revive a served surface with `ServedRecord` and `reviveServed` (LF-28)
  - Acceptance Criteria:
    - Functional:
      - `toServedRecord(served)` returns plain JSON with `format: "liveframe-served/1"`. `schemas/served.json` is published, and `validateServedRecord` and the schema agree on every corpus case.
      - `reviveServed(record, wiring)` resolves `Result<Served>` and, in this order: checks the record's structure and format; reads the package by `(id, version)` through `wiring.store` and the `verified` cache and requires `package.hash` (`hash-mismatch`); requires `installs[tree.catalogId]` (`catalog-mismatch`); compiles or reuses the validator from that verified manifest; validates the tree once, with `runOptions.limits`, and requires `tree.revision === record.revision`. The stored hash is compared before verification and the cache lookup, and the validated pair is registered with `checkOffered`'s validated set (design P.2). Revive runs no `admit` (P.5).
      - A record that fails any check is an error with a pointer into the record. The host then renders with no `previous`, which is always safe. Nothing falls back to trusting the record.
      - A revived `Served` passed as `previous` gives the same `Rendered` (tree, patch, skip) as the original object would, and passed to `handleIntent` it accepts the same intents.
      - Spec §7.7 replaces "a `Served` is rebuilt, not persisted, across a restart" with the record and revive contract. `docs/host.md` does the same.
    - Performance: a `reviveServed` row in `bench/host.bench.ts` on the 679-node agent-home tree, with a CPU budget set from the first measurement and expected near one `validateTree` pass (1.3 to 1.6 µs per node, request LF-35). The validator is registered so `renderPlacement` reuses it for the same install and package (`compiledFor`, `src/host/render.ts:21`, `:155-161`) and `checkOffered` does not validate the tree a second time (`src/validate/offered.ts:38-44`).
    - Code Quality: one file, `src/host/served.ts`. The record type is derived from one schema-language definition, as `Placement` is (`src/formats/records.ts:9-23`). No cache is added; a host-owned revive cache is a Further Action only if the bench calls for one.
    - Security: laws 2 and 4, spec §7.4 Rule 1. Rejections, each with a test: unknown format; a field that is not JSON; a package the store lacks (`not-found`); a hash that differs; a catalog the host has not installed; a tree that fails validation; a revision that differs from the tree's. The validator is never compiled from anything the record holds.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md` for a new format, `references/storage.md` for the pipeline.
    - Library Documentation to Check Before Implementation:
      - none; read `src/store/verified.ts:70-95` (`verifyStoredPackage`), `src/host/render.ts:154-161` and `src/formats/records.ts`.
    - Documentation Reviewed:
      - Task 1's decision; spec §7.4 Rule 1 and §7.7 Rule 3; `src/host/types.ts:48-69`; request LF-28 and LF-63 (stored documents stay valid within a format version).
    - Options Considered:
      - Carry the manifest on the record and compile from it — rejected in Task 1, finding 2.
      - Skip tree validation on revive and trust the store — rejected: it is the "store is not trusted" rule, and `checkOffered` would validate on first use anyway.
      - No format id — rejected: records outlive a deployment during a rolling upgrade, so a reader must be able to refuse a shape it does not know.
    - Chosen Approach:
      - A JSON record with a format id, and a revive that re-derives every trusted part from verified sources.
    - API Notes and Examples:
      ```ts
      import { reviveServed, toServedRecord } from "@arnilo/liveframe/host";
      await db.put(key, JSON.stringify(toServedRecord(rendered.value.served)));
      const previous = await reviveServed(JSON.parse(await db.get(key)), host); // Result<Served>
      ```
    - Files to Create/Edit:
      - `src/host/served.ts`: new. `src/host/index.ts`, `src/host/render.ts` (export the validator registration to `served.ts` only).
      - `src/formats/served.ts`: new, the schema-language definition of `ServedRecord` and `SessionRecord` (decided in Task 1, design P.1); the root export gains nothing.
      - `schemas/served.json`, `conformance/corpus/served/*.json`, the corpus index the suites read.
      - `docs/spec.md` §7.7 and §10, `docs/host.md`, `docs/formats.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, `register-0.5.0.json` (`added`).
      - `bench/host.bench.ts`: the revive row.
      - `src/__tests__/host-served.test.ts`: new. `src/__tests__/corpus.test.ts`: the new directory.
  - Test Cases to Write:
    - `record_round_trips_through_json_and_revives_to_an_equal_served`: fails when a field is lost or the revived object renders a different patch.
    - `revive_rejects_each_untrusted_record` (table: the seven rejections above): fails when any tampered record revives.
    - `revive_never_compiles_from_the_record`: a record with an extra forged `manifest` that offers a new action; fails when an intent for that action passes `checkOffered`.
    - `revived_validator_is_reused_by_the_next_render`: fails when `renderPlacement` compiles again for the same install and package.
    - `served_schema_and_checker_agree_on_the_corpus`: fails when the TS checker and `schemas/served.json` disagree on a case.
  - Notes (executed 2026-11-28):
    - `src/formats/served.ts` defines `ServedRecord` in the schema language (`format`, `placementId`, `scope` ≤ 128 code points, `tree` by `$ref` to `urn:liveframe:ui-tree:1`, `key` as 64 lowercase hex digits, `revision`, `package: { id, version, hash }`, JSON `state`, `bound` as a capability-named map of `{ source, params }`) and `validateServedRecord`. It is registered in `src/formats/registry.ts`, so `schemas/served.json` is generated and drift-checked like every format. `SessionRecord` is left to Task 4, which adds it under `$defs` with `ServedStore`.
    - `src/host/served.ts`: `toServedRecord` (a JSON copy) and `reviveServed(record, wiring)`, with `ReviveWiring = Pick<HostWiring, "store" | "installs" | "verified" | "runOptions">`. The order follows design P.2, not the order in this task's first bullet: structure, the install for `tree.catalogId`, then the package read. The install check needs no I/O, so it runs before the store read. The package step also requires the verified manifest's `(id, version)` to equal the record's (`invalid-document` at `/package`), as `loadPlacement` does for a placement. Verification errors are reported under `/package`.
    - `src/host/render.ts` exports `compileFor(pkg, install)` (R9's compile plus the `compiledFor` registration). `src/validate/offered.ts` exports `markValidated(tree, validator)` (the validated-set write `checkOffered` already did). Neither is re-exported from a public entry.
    - Performance finding: revive first measured 8.3–9.0 ms on the 679-node agent-home tree, not the expected "near one `validateTree` pass" (~2.3 ms). The split: the structural ui-tree walk inside `validateServedRecord` took ~1.9 ms, and it re-checks the tree that `validateTree` then checks more strictly. The format-schema differential test already requires every tree the compiled validator accepts to pass the ui-tree schema, and `validateTree` refuses non-JSON values and cycles. Revive therefore uses `validateServedEnvelope` (the same definition with `tree` checked only as an object, plus the whole-record JSON realm check) and leaves the tree to step 5. It now measures 5.9–7.0 ms at load ~11: store read ~1.3 ms (a `memoryStore` copy of the 199 KB package), verified-cache hit ~0.45 ms, compile ~0.7–1.0 ms, validation ~1.4–2.9 ms, plus the JSON walk. The bench rows are `code_revive_ms` and `code_revive_compile_validator_ms`, with a 12 ms budget (twice the first measurement). No cache was added. Most of the cost is the package read and the compile, which a host-owned validator cache keyed by install and hash would remove. That cache is a Further Action for plan 049's scale benches to weigh.
    - Tests: `src/__tests__/host-served.test.ts` has the plan's five tests. A mutant that drops `markValidated` fails `revived_validator_is_reused_by_the_next_render`. `host-guide.test.ts` gains `guide_revive_example_continues_the_patch_chain_in_a_new_process`, which executes the new `docs/host.md` block (the guide now has eight blocks), and `cli-check.test.ts` gains `check_validates_a_served_record_without_the_install`. Corpus: `conformance/corpus/served/` (`valid`, `unknown-format`, `invalid-document`, `invalid-tree`), wired into `corpus-cases.ts`, `corpus.test.ts` (`served: ["invalid-document"]`), the differential checker and the schema drift test's file list.
    - Other tests updated: `exports.test.ts` `host_export_surface` (three new values) and `format-structure.test.ts` (13 formats). The host-API-free scan flagged the comment text "in any process.", so it reads "on any replica".
    - Gates: `bun run check` (2366 pass, 0 fail, at load ~15–22). A first run at load ~37 also had 14 browser, CLI and gen failures; all 174 tests in those files pass when run alone.
    - `liveframe check` recognises `liveframe-served/1` and checks it without the install (structure only), which the handoff "`liveframe check` … cover it" asks for.
    - Spec: §7.7 `Served` bullet ("rebuilt, not persisted" removed) and three new bullets, `ServedRecord`, `reviveServed` (V1–V5) and "What revive trusts" (one bullet would break `spec_paragraphs_stay_short`); §10 `hash-mismatch` and `not-found` rows; §13 the `/host` subpath row and Rule 5's list of stored documents (served record). Docs: `docs/host.md` "Keep a surface across processes", `docs/formats.md`, the `docs/adopters-0.5.md` LF-28 row (partly filled; Tasks 4–5 finish it), CHANGELOG, and the register (`added`: `ServedRecord`, `toServedRecord`, `reviveServed`, `ReviveWiring`, `validateServedRecord`, `schemas/served.json`).

- [x] Task 4: Define `ServedStore`, ship a memory implementation and prove stores with `servedSuite` (LF-28)
  - Acceptance Criteria:
    - Functional:
      - `ServedStore` has `get(key)` and compare-and-set `put(key, expected, next)`, atomic within one key and comparing the stored `SessionRecord.version` with `expected` (amended by Task 1, design T.2: not the tree's revision, because a failed re-render can change `actions` without a new revision), plus `delete(key)` so a host can drop a session when it replaces or disables a placement (spec §7.7 Rule 5).
      - The stored value is a `SessionRecord` `{ version, served: ServedRecord, actions }`, defined under `$defs` in `schemas/served.json` and covered by the `liveframe-served/1` format id, so the served record and its `actions` move together.
      - The key is an opaque string of 1 to 512 characters the host builds (`invalid-document` at `/key` otherwise). The guide's example builds it from the viewer session, the placement and the scope, so two viewers never share a record.
      - `memoryServedStore()` copies on `put` and `get`, as `memoryStore()` does (`src/store/memory.ts:9-11`).
      - `servedSuite({ create })` in `/conformance` returns `ConformanceCase[]`: a missing key is `undefined`; a first `put` needs `expected: undefined`; a stale `expected` writes nothing and resolves `false`; two concurrent `put`s with one `expected` write once; keys are isolated; values are copied; `delete` removes the record.
    - Performance: n/a — an interface and a `Map`.
    - Code Quality: the interface is three methods. No eviction, expiry or size policy: those are the app's, and the guide says so.
    - Security: spec §7.4 Rules 1 and 2. The store holds data, never authority; `reviveServed` checks what comes out. A `put` that loses the compare never overwrites.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`, `references/conformance.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/conformance/store.ts:20-48` (how a suite builds cases) and `:109-146` (the `putStateIf` cases).
    - Documentation Reviewed:
      - Task 1's decision; spec §7.4 "Compare-and-set"; spec §13 (conformance); `docs/conformance.md:10`.
    - Options Considered:
      - Add the methods to `Store` — rejected: a served surface is per viewer session and short-lived, while `Store` holds per-tenant installed records. One interface would force every store to key by session.
      - Compare by canonical JSON of the whole record, as `putStateIf` does — rejected: a record holds a tree of up to 1 MiB. `SessionRecord.version` is the version.
    - Chosen Approach:
      - A separate three-method interface compared on the revision.
    - API Notes and Examples:
      ```ts
      import { memoryServedStore } from "@arnilo/liveframe/host";
      import { servedSuite } from "@arnilo/liveframe/conformance";
      for (const c of servedSuite({ create: () => memoryServedStore() })) test(c.name, c.run);
      ```
    - Files to Create/Edit:
      - `src/host/served-store.ts`: new. `src/host/index.ts`.
      - `src/conformance/served.ts`: new. `src/conformance/index.ts`.
      - `docs/spec.md` §7.7 and §13, `docs/host.md`, `docs/conformance.md`, `CHANGELOG.md`, `register-0.5.0.json` (`added`).
      - `src/__tests__/conformance-served.test.ts`: new, with a mutant per case.
  - Test Cases to Write:
    - `memory_served_store_passes_the_suite`.
    - `served_suite_fails_a_store_that_overwrites_on_a_stale_expected`, `…_that_shares_keys`, `…_that_returns_its_own_reference`: one mutant per rule; each fails when the suite stops catching it.
  - Notes (executed 2026-11-28):
    - `src/formats/served.ts` adds `SessionRecord` (`version` ≥ 1, `served`, `actions`) under `$defs/session` of the served schema. `served` refers to the schema's own id, `urn:liveframe:served:1`, and `actions` is a map of JSON values, as a scenario's is (§8 checks statuses on every render). `validateSessionRecord` (structure only; not exported from `/host`, for Task 5's session) checks it through `checkFormat`'s fragment path. `schemas/served.json` was regenerated.
    - `src/host/served-store.ts`: the three-method `ServedStore`, `assertServedKey` (1 to 512 **code points**, as scopes count them, not UTF-16 units; `invalid-document` at `/key`) and `memoryServedStore()` (a `Map` with JSON copies on `put` and `get`; every method checks the key). Exported from `/host` with `SessionRecord`.
    - `src/conformance/served.ts`: `servedSuite({ create })`, seven cases named `served_*`, spec `§7.7`: missing key, first put, stale expected, eight concurrent puts write once, key isolation and bounds (including 512 `😀`), copies, delete. The key-bounds check was added to the isolation case so the suite enforces the `/key` rule.
    - Tests: `src/__tests__/conformance-served.test.ts` runs the memory store through the suite and six mutants (overwrite on stale, non-atomic put, shared keys, an unchecked key, returned references, a no-op delete), each asserting the exact set of failing cases, plus `session_schema_and_checker_agree` (Ajv on the published `$defs/session` against `validateSessionRecord`, nine cases). The ignore-`expected` mutant does not fail the concurrency case in memory (its deletes interleave so only one first put lands); the non-atomic mutant covers that case. No `SessionRecord` corpus case was added: the corpus is keyed by top-level `format`, and a session record's id is on its `served` half.
    - Docs: spec §7.7 two bullets (`ServedStore`, keys and trust; one bullet broke `spec_paragraphs_stay_short`) and §13's `/host` and `/conformance` rows; `docs/host.md` a paragraph in "Keep a surface across processes" (no new code block, so the guide's block count is unchanged; Task 5 rewrites the example around `createSession`); `docs/conformance.md` a `servedSuite` row; `docs/adopters-0.5.md` the LF-28 row; CHANGELOG; register `added` for `ServedStore`, `SessionRecord`, `memoryServedStore`, `servedSuite`; `exports.test.ts`.
    - Gates: `bun run check` build, gen, typecheck, lint and format pass; tests 2312 pass, 62 fail at load ~14–22 (a 1569 s run), all 62 in `react-browser`, `dom-browser` and `surface-core`, none touched here. Those three files pass alone (140 tests, 0 fail), as in Tasks 2 and 3.
    - For Task 5: read with `validateSessionRecord`, then `reviveServed(record.served, host)`; write `{ version: expected + 1, … }`, with `expected` the version read (`undefined` for none).

- [x] Task 5: Give a multi-replica host a session with `createSession` (LF-28)
  - Acceptance Criteria:
    - Functional:
      - `createSession(wiring, servedStore)` returns functions only: `render`, `intent` and `drop`. It starts no timer and no background work, and holds nothing but its two arguments.
      - `render` reads the session record, revives it, calls `renderPlacement` with it as `previous`, writes the next record with `expected` set to the revision it read, and answers a `SurfaceFrame`: the patch when the client's `accepted` revision equals the patch base and the package hash is unchanged, otherwise the whole tree with the manifest. A skipped render answers no frame when the client's `accepted` equals the served revision, and the whole tree to a client that is behind or new (amended by Task 1, design N.2).
      - A lost compare re-reads and renders again, at most four attempts, then `version-conflict` at `/key`. A record that fails to revive, or whose `placementId` or `scope` differs from the request's, is treated as absent, with a `session-unrevivable` `HostEvent`, and the render passes a revision floor above the client's `accepted` revision so the first tree is not ignored as stale (spec §7.7 R7).
      - `intent` revives the record and calls `handleIntent`. An absent or unrevivable record is `not-found` at `/key`. The wrapped `publish` writes each `pending` frame with a compare-and-set and drops a frame whose write loses. The effect is never repeated on a lost compare: only the render and the write are retried, overlaying the action entries this call changed onto the latest record's `actions` within the 64-entry bound (design N.3). Exactly-once dispatch is LF-23's `Store.claimIntent` (plan 044), which the session passes through; the guide says what a store without it gets.
      - `drop(key)` deletes the record.
      - The request's acceptance: a test renders in one process and handles the intent in another, and the next frame is a patch whose base is the first process's revision. `renderPlacement` and `handleIntent` keep working with no session, proved by the existing host tests running unchanged.
      - `examples/demo-host/server.ts` uses the session for `surface`, `frame` and `sendIntent` (`:224-267`, `:360-408`) and gets shorter.
    - Performance: with `memoryServedStore()` and a warm process, session overhead on top of `renderPlacement` is one revive and one copy. A `session render` row in `bench/host.bench.ts` records it. Plan 049 (LF-41) measures memory per record and a store with latency.
    - Code Quality: one file, `src/host/session.ts`, built only from this plan's exports and `renderPlacement`, `handleIntent`. Spec §7.7 Rule 6 still holds: the session is optional and every helper under it stays public.
    - Security: law 4. The session passes `viewer` through unread and calls the host's `authorize` and `dispatch`. Rejections with a test each: an intent for a key with no record (`not-found`, nothing dispatched); a record another viewer's key holds is never read (the key is the host's); a compare lost four times is `version-conflict` with no partial write.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`.
      - `lean-build` — the helper must stay a thin composition, with an explicit stop condition.
    - Library Documentation to Check Before Implementation:
      - Bun `Bun.spawn` (test only), for the two-process test: check the current stdin and stdout options with `find-docs` before writing it.
    - Documentation Reviewed:
      - Task 1's decision; spec §7.7 "What stays the host's"; `src/host/intent.ts:196-265` (the four-attempt `putStateIf` loop this mirrors); `examples/demo-host/server.ts:311-322` (the single-process queue the demo uses today).
    - Options Considered:
      - Serialise with an in-process queue per key — rejected in Task 1, finding 1.
      - Retry the whole intent on a lost compare — rejected: it would dispatch twice.
      - A class with lifecycle methods — rejected: the request asks for a set of functions, and there is no lifecycle to manage.
    - Chosen Approach:
      - Optimistic writes on the record's revision, with the effect outside the retry loop.
    - API Notes and Examples:
      ```ts
      const session = createSession(host, servedStore);
      const drawn = await session.render({ key, placementId, catalogId, scope, viewer, context, accepted });
      const handled = await session.intent({ key, origin, intent, viewer, context, accepted, authorize, dispatch, publish });
      // drawn.value.frame and each published frame are SurfaceFrames for the client transport (Task 10)
      ```
    - Files to Create/Edit:
      - `src/host/session.ts`: new. `src/host/index.ts`, `src/host/types.ts` (the new `HostEvent`).
      - `src/__tests__/host-session.test.ts`, `src/__tests__/fixtures/session-process.ts`: new.
      - `examples/demo-host/server.ts`, `examples/demo-host/tests/orchestration.test.ts`.
      - `docs/spec.md` §7.7, `docs/host.md` (a "Several replicas" section), `docs/security.md` (session keys), `docs/adopters-0.5.md`, `CHANGELOG.md`, `register-0.5.0.json`.
      - `bench/host.bench.ts`.
  - Test Cases to Write:
    - `two_processes_continue_one_patch_chain`: process A renders through a `fileStore` directory and prints its record; process B revives it, handles a `setState` intent and prints its frame; fails when B's frame is not a patch based on A's revision or when applying it does not give B's tree.
    - `concurrent_renders_for_one_key_write_one_revision_each`: fails when two writers store the same revision or one overwrites the other.
    - `a_lost_compare_never_dispatches_twice`: a dispatcher spy; fails on a second call.
    - `an_unrevivable_record_renders_afresh_above_the_clients_revision`.
    - `a_skipped_render_answers_no_frame`, `a_client_behind_the_patch_base_gets_the_whole_tree`, `a_new_package_hash_sends_the_tree_and_manifest`.
  - Notes (executed 2026-11-28):
    - `src/host/session.ts`: `createSession(wiring, servedStore)` returns `{ render, intent, drop }` and closes over nothing but its two arguments (a per-call `Call` record tracks the version and the last frame sent). Exported from `/host` with `Session`, `SessionRenderArgs`, `SessionIntentArgs`, `Drawn` (`{ rendered, frame? }`) and `Answered` (`{ handled, frame? }`). A bad key is `invalid-document` at `/key` before any read.
    - `SurfaceFrame` (design F.1) is defined now in `src/surface/frame.ts` and exported from `/surface`, because the session answers it; Task 10 is amended to add only the transport.
    - Reading a record: `validateSessionEnvelope` (new in `src/formats/served.ts`: the session record with its `served` half checked as `validateServedEnvelope` does, so the tree is walked once, by revive's validator; compiled from `envelopeSchema` because `checkFormat` caches by schema and fragment) and then `reviveServed`. Revive errors are reported under `/served`; a record for another placement or scope is `invalid-document` at `/served`. Either raises the new `HostEvent` `session-unrevivable` (`placementId`, `errors`) and the record counts as absent, but its `version` is kept as `expected`, so the fresh render overwrites it with a compare-and-set.
    - Intent: `IntentArgs.publish` gains a second argument, the `actions` the frame was rendered with (additive; one-argument callbacks still work), so a stored `pending` frame carries its `pending` entry and the H7a busy check holds across replicas. `admit` (the H7 bound) is exported from `src/host/intent.ts` for the overlay; not from `/host`. When every frame was already published, the answer has no `frame` and nothing is written twice. A refusal that changes nothing writes nothing. On a failed re-render that recorded `actions`, the session stores them with the last stored tree and then returns the errors.
    - Lost compare after the effect: re-read, overlay the entries this call changed (by canonical JSON against the record it started from) with `admit`, render against the winner and write; four attempts, then `version-conflict` at `/key`. A frame after a rebase is a tree for a client still at its old revision, since the patch's base is the winner's.
    - Tests: `src/__tests__/host-session.test.ts`, ten tests: the plan's seven, plus `a_compare_lost_four_times_is_version_conflict_with_nothing_written`, `an_intent_without_a_record_is_not_found_and_dispatches_nothing` (also the `/key` bound) and `published_frames_are_stored_before_they_are_sent_and_drop_removes_the_record`. `src/__tests__/fixtures/session-process.ts` is the shared host and the child process: `two_processes_continue_one_patch_chain` spawns it twice over one `fileStore` directory (`Bun.spawn` stdin `"pipe"`, checked with ctx7), and B's frame is a patch on A's revision that applies to B's tree. The existing host tests run unchanged. `host-guide.test.ts` gains `guide_session_example_answers_a_tree_then_a_patch`, which executes the new `docs/host.md` block (nine blocks now). `exports.test.ts` lists `createSession`.
    - Demo: `examples/demo-host/server.ts` keeps its served surfaces in a `memoryServedStore()` through the session; the `served` and `results` maps, `renderPlacement`, `handleIntent` and the identity of `Rendered` frames are gone. `dependents` reads the stored records. A replaced placement is `drop`ped; the host-owned `floors` map still supplies `accepted` for a client that loads without `base`. The store-mutation queue stays (one process writes the `fileStore`). `orchestration.test.ts` needed no change. `plans/evidence/032-acceptance-map.json` row 030.T5.F1 now names `createSession`, with a note.
    - Bench: `code_session_render_ms`, a skipped session render on the 679-node agent-home tree over `memoryServedStore()`: 13.4 ms first, 14.3 ms again, at load ~10 (the plain skip 3.6 ms plus revive 6.5 ms plus ~4 ms for the record's JSON copy and envelope walk). Budget 27 ms, twice the first measurement, as Task 3 set revive's. The copy and the double envelope walk are the part a database store would also pay; plan 049 weighs it with latency.
    - Docs: spec §7.7 three bullets (`createSession`, session frames, session intents; one would break `spec_paragraphs_stay_short`), the Delivery bullet (`publish(rendered, actions)`), the Events list, "What stays the host's", and §13's `/host` and `/surface` rows. `docs/host.md` "Several replicas"; `docs/security.md` "Session keys"; the `docs/adopters-0.5.md` LF-28 row; CHANGELOG; register `added` for `createSession`, `Session`, `SessionRenderArgs`, `SessionIntentArgs`, `Drawn`, `Answered`, `SurfaceFrame`, and the `HostEvent` (`widened`) and `IntentArgs` (`changed`) entries extended.
    - Gates: `bun run check` (2385 pass, 0 fail, at load ~5–10), `bun run demo:test` (91 pass) and `bun run guide:test` pass. An earlier run caught the comment text "in this process." in the host-API-free scan, as in Task 3; it reads "on this replica".

- [x] Task 6: Read a placement's records in parallel, and in one round trip when the store offers `load` (LF-30)
  - Acceptance Criteria:
    - Functional:
      - Once the placement is known, `loadPlacement` starts the package read and the state read together, and reads the libraries of one dependency level together. Today these are awaited in turn (`src/store/load.ts:134`, `:145`, `:172-176`, and one pin at a time at `:74-89`).
      - The result and every error are the same as today, including which error wins when several records are bad: the order of checks is unchanged, only the reads overlap. `libraries` keeps its order, dependencies first and each once.
      - Optional `Store.load(requests)` takes `{ placementId, scope }[]` and resolves, per request, the raw placement, package, pinned libraries and state, or `undefined` for a missing placement. `loadPlacement` uses it when present and verifies everything exactly as it does for separate reads. A `load` answer that omits a pinned library is `not-found`, never a silent skip, and an answer of the wrong length is `invalid-document` at `/load` (design L.2).
      - LF-19's hash pin (plan 043) runs in `loadPlacement` on both paths, never inside a store. The `admit` hook runs after `loadPlacement` in the host's `loadAdmitted` (`src/host/render.ts`), so it covers both paths without a change here; with `admit`, an action also loads the stored placement before `authorize` (spec §7.7 rules 5 and 8), which a revived `Served` does not skip.
      - Spec §7.4 gains the method and the rule that `load` returns untrusted records.
    - Performance: a store spy counts awaited rounds: three or more today, two with parallel reads, one with `Store.load`. `bench/store-load.bench.ts` keeps its rows within budget. A store with simulated latency is plan 049's bench.
    - Code Quality: one internal `read(store, id, scope)` that returns the raw records from either path, so verification has one caller. No new error kind.
    - Security: spec §7.4 Rule 1, law 2. Rejections with a test each: a `load` that returns another placement's record (`invalid-document` at `/id`, as `:139-143` does today); a package whose identity differs from the placement's widget; a library whose hash differs from its pin; state that fails its schema (migrate or reset, reported).
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`.
      - `safe-refactor` — the read order changes and the outcomes must not.
    - Library Documentation to Check Before Implementation:
      - none; read `src/store/load.ts:43-94`, `:125-196` and `src/host/intent.ts:196-265` (the `setState` path passes its own `state`, so no state read is added there).
    - Documentation Reviewed:
      - Spec §7.4 (`loadPlacement`, "Loading dependencies"); request LF-30; `src/__tests__/store-load.test.ts`; `src/conformance/store.ts:183-201` (the library cases).
    - Options Considered:
      - `Store.load(placementId, scope)` for one placement, as the request words it — rejected as the proposal: a page then still needs N round trips, and a list of one covers the single case.
      - Read the state before the placement is known to be valid — rejected: a missing placement must cost one read, and `getPlacement` is documented as "one read, whatever else is stored".
    - Chosen Approach:
      - Overlap reads that do not depend on each other, and let a database store answer a list of requests in one query.
    - API Notes and Examples:
      ```ts
      interface Store {
        load?(requests: readonly { placementId: string; scope: string }[]): Promise<readonly (
          | { placement: Placement; package?: WidgetPackage; libraries: readonly WidgetPackage[]; state?: Json }
          | undefined)[]>;
      }
      ```
    - Files to Create/Edit:
      - `src/store/index.ts`, `src/store/load.ts`. `src/store/memory.ts` and `src/store/fs/index.ts`: implement `load` (tentative for `fileStore`: only if it stays a plain composition of its own reads).
      - `src/conformance/store.ts`: cases for `load` when present.
      - `docs/spec.md` §7.4, `docs/packages.md` (the method table at `:226` and the database advice at `:250-258`), `CHANGELOG.md`, `register-0.5.0.json` (`widened`).
      - `src/__tests__/store-load.test.ts`, `conformance-store.test.ts`.
  - Test Cases to Write:
    - `package_and_state_are_read_in_one_round`: a spy store that resolves reads only when the test releases a round; fails when a third round is needed without `load`.
    - `load_placement_gives_equal_results_with_and_without_store_load`: every case of `store-load.test.ts` run on both paths; fails on any differing value or error.
    - `store_load_answers_are_verified_like_separate_reads` (table: the four rejections above).
    - `store_suite_checks_load_only_when_present`, with a mutant whose `load` drops a pinned library.

  - Notes (executed 2026-11-28):
    - `src/store/load.ts`: one internal `read(store, id, scope, state)` returns the raw records (`placement`, then `rest(widget)` for the package and state, and `library(id, version)`) from either path, so `loadPlacement`'s checks have one caller and run in the order they did. Separate reads: the placement first (a missing one is still one read), then `getPackage` and `getState` started together, then the pins of each package started together; each read is awaited only when its check is reached, and an unreached read is marked handled so it cannot reject unobserved. Which error wins is unchanged. `loadPin` became the synchronous `checkPin` over the read document.
    - `Store.load?(requests)` (`src/store/index.ts`), with the type inline (no new exported names). `loadPlacement` calls it with one request: a non-array or wrong-length answer is `invalid-document` at `/load`, an answer that is not records (or whose `libraries` is not a list) is `invalid-document` at `/load/0`, `undefined` is the missing placement, a library is found in the answer by its manifest `(id, version)` and an omitted one is `not-found`. The LF-19 pin and every verification run in `loadPlacement` on both paths. The `admit` hook needed no change.
    - `src/store/compose.ts` (internal): `loadByReads(store, requests)` builds `load` from a store's own reads, the libraries a level at a time, each once, no deeper than `MAX_GRAPH_DEPTH` and no more than `MAX_GRAPH_PACKAGES + 1`, skipping malformed pins (verification refuses them). `memoryStore()` and `fileStore()` install it as `load(requests) { return loadByReads(this, requests); }`: called on the store it is installed on, so the many tests and hosts that override a read on a spread copy (`{ ...memoryStore(), getState }`) are honoured through `load` too.
    - Finding: `load` answers state, so with an explicit `state` (the `setState` path) it would add the state read the plan rules out; `host-intent.test.ts` `set_state_with_compare_and_set_reads_and_writes_state_once` caught it. A call with its own `state` therefore reads separately (two rounds, state never read) and `load` is used only when the stored state is needed. Documented in spec §7.4 (a "Read order" bullet), `docs/packages.md`, the CHANGELOG and the adopters row. Plan 049's latency bench should count the `setState` path's two rounds.
    - Tests: `store-load.test.ts` gains `package_and_state_are_read_in_one_round` (a gated store: 2 rounds without `load`, 3 with a level of two libraries, 1 with `load`, libraries in pin order), `load_placement_gives_equal_results_with_and_without_store_load` (13 store setups × 3 input shapes, including the `verified` cache), and `store_load_answers_are_verified_like_separate_reads` (another placement's record `/id`, another identity `/widget`, a library unlike its pin `hash-mismatch`, an omitted library `not-found`, wrong lengths and shapes, state reset reported, explicit state never calls `load`). The conformance suite gains `store_load_answers_like_separate_reads` (skipped without the method; 25 cases now), and `conformance-store.test.ts` gains `store_suite_checks_load_only_when_present` with two mutants (drops pinned libraries; answers the shared scope).
    - Bench: `bench/store-load.bench.ts` keeps its rows (one verification cached, hash counts unchanged); it has no time budget, and the latency bench stays plan 049's.
    - Docs: spec §7.4 (the interface block, a "One round trip" paragraph, the `loadPlacement` read order), `docs/packages.md` (method table row and the database advice), CHANGELOG, the `docs/adopters-0.5.md` LF-30 row (its loading half; Task 7 adds the page), register: the existing `Store` `widened` entry extended (a second entry for one name is reported stale).
    - Task 7 amended: `read` takes one placement; a page needs the verification split from the read so one `Store.load` call feeds every placement's checks.
    - Gates: `bun run check` (2392 pass, 0 fail; a first run at load ~30 timed out and caught the four doc and register findings above) and `bun run demo:test` (92 pass).

- [x] Task 7: Render a page of placements with one round of reads and one `resolve` call (LF-30)
  - Acceptance Criteria:
    - Functional:
      - `renderPlacements(wiring, requests)` takes the wiring plus one `viewer`, and at most 64 requests of `renderPlacement`'s per-placement arguments (`limit-exceeded` at `/requests`). It resolves one `Result<Rendered>` per request, in order.
      - It loads through one `Store.load` call when the store has it, and otherwise through concurrent `loadPlacement` calls. It calls `resolve` once with every source call of the page; each `SourceCall` gains `placementId` and an `id`, the answer is keyed by `id`, and `id` is `JSON.stringify([index, alias])` for a page and equals `alias` for `renderPlacement`, so existing resolvers are unchanged and two placements that bind the same alias cannot collide (Task 1, finding 3, the owner's choice). A page answer keyed by alias makes every call `failed`.
      - The request's acceptance: a store spy shows one round of reads for a twelve-placement page when `Store.load` exists, and the twelve results equal twelve separate `renderPlacement` calls, tree, key, patch and events included.
      - One placement's failure (load, source, render or validation) is that entry's error and never another's. A `resolve` rejection fails every call of the page with the fixed message, as R4 does for one render.
      - Spec §7.7 Rule 2 reads "once per call" and names both functions. `renderPlacement` is unchanged for a host that does not batch.
    - Performance: a `page of twelve` row in `bench/host.bench.ts`: CPU no higher than twelve separate calls, and the spy count above. Runners still render one widget at a time; `Runner.renderMany` is LF-32 (plan [050](050-Phase-7-Part-AK-Release-0-6-0-Scope-And-Host-Throughput.md)).
    - Code Quality (amended by Task 6): `loadPlacement`'s checks run over the raw `Records` an internal `read` returns; split them so the page calls `Store.load` once with every request and runs the same checks on each answer, rather than calling `loadPlacement` per placement. `renderPlacements` reuses `renderLoaded`'s steps; the R3 to R5 split needed to resolve between binding and fitting is one internal refactor, not a second pipeline. Each `Served` is still produced by exactly the steps R1 to R11.
    - Security: law 4 and spec §7.7 Rules 2 and 4. `viewer` is one value for the page and is passed through unread. Rejections with a test each: an answer keyed for a placement the page did not ask for is ignored; a missing answer is `failed`; a value that misses its `result` schema fails only its own placement.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`.
      - `safe-refactor` — splitting `renderLoaded` without changing a single-placement outcome.
    - Library Documentation to Check Before Implementation:
      - none; read `src/host/render.ts:85-117` (`readSources`, `fitData`) and `:214-307`.
    - Documentation Reviewed:
      - Task 1's decision; spec §7.7 Rules 2 to 4 and steps R3 to R5; `docs/host.md:266-267` ("Read de-duplication" is the host's today); request LF-30.
    - Options Considered:
      - Leave batching to the host's `resolve` memo — rejected: the memo removes duplicate reads but not N calls, and the host cannot batch loads at all.
      - Namespace aliases as `placementId/alias` strings — rejected: a separator invites a collision with an id that contains it. A nested answer or an array in call order — rejected in Task 1: both break every resolver.
    - Chosen Approach:
      - An additive function over the same steps, with the placement named on every source call.
    - API Notes and Examples:
      ```ts
      const page = await renderPlacements(host, placements.map((p) => ({ placementId: p.id, catalogId, scope, viewer, context, previous: last.get(p.id) })));
      // resolve receives calls of { id, placementId, alias, source, params } once and answers keyed by id
      ```
    - Files to Create/Edit:
      - `src/host/render.ts`, `src/host/types.ts` (`SourceCall.placementId`, the batched answer), `src/host/index.ts`.
      - `docs/spec.md` §7.7, `docs/host.md` (a "Render a page" section), `docs/adopters-0.5.md`, `CHANGELOG.md`, `register-0.5.0.json`.
      - `src/__tests__/host-render-many.test.ts`: new. `bench/host.bench.ts`.
  - Test Cases to Write:
    - `twelve_placements_are_read_in_one_round_and_resolved_once`: store and resolve spies; fails on a second `load` call or a second `resolve` call.
    - `a_page_equals_twelve_separate_renders`: fails on any differing tree, key, patch or event.
    - `two_placements_with_the_same_alias_get_their_own_data`.
    - `one_failed_placement_does_not_fail_the_page`, `a_resolve_rejection_fails_every_call_with_the_fixed_message`.

  - Notes (executed 2026-11-28):
    - `src/store/load.ts`: the checks of one placement's raw `Records` are now `check(records, request, cache)`, unchanged in order. The internal `loadPlacements(store, requests, verified)` reads a page: one `Store.load` call for every request that reads its stored state (no own `state`, a valid scope), separate reads started together for the rest, then `check` per answer. `loadPlacement` is that function with one request, so both share one path. A `load` answer that is not a placement's records is `invalid-document` at `/load/<i>`, its position in the call (`/load/0` for one placement, as before); a wrong length still fails every request at `/load`. `loadPlacements` is internal (not exported from `/store`).
    - `src/host/render.ts`: `renderLoaded` is split into `prepare` (R2 reports, R3 bind, calls named by `id(alias)`) and `finish` (R5–R11 over the page's answer), with `renderLoaded` = prepare, one `readSources`, finish, so a single placement runs the same steps. `loadAdmitted` is split into `loadRequest` and `admitted`; R1 is `installFor`. `renderPlacements(wiring, requests)` runs R1 per request, one `loadPlacements` round, `admitted` per placement, `prepare` per placement with `id = JSON.stringify([index, alias])`, one `readSources` for every call, then `finish` per placement. The runner is still called only through `runWidget`, where plan 050's `Runner.renderMany` slots in. More than 64 requests fails every entry with `limit-exceeded` at `/requests` (the shape of the `/load` length rule), and nothing is read.
    - `SourceCall` gains `id` and `placementId` (`src/host/types.ts`); `fitData` reads the answer by `id`. `renderPlacement`'s `id` is the alias, so every existing resolver works. New exports from `/host`: `renderPlacements`, `PageRequest`.
    - Finding: a store that rejects (an I/O failure, not a typed refusal) rejects the whole `renderPlacements` call, as it rejects `renderPlacement` today; turning it into a per-entry error would need a new error text for host I/O. Documented in spec §7.7 and `docs/host.md`.
    - Finding: on `memoryStore()` a page costs the same CPU as twelve separate calls (bench, 400 runs: 4.18 ms against 4.09 ms), since its `load` is a composition of its own reads; the gain is round trips on a database store and one `resolve` call. The budget is "no higher than twelve calls, within 10% for noise".
    - Docs: spec §7.7 Rule 2 ("once per call", both functions), a "Source calls" bullet (the call's `id`), "`renderPlacements`" and "A page's answers" bullets (split to stay under the 160-word paragraph rule), the contract example, and "What stays the host's"; §7.4's `load` paragraph (`/load/<i>`, a page calls `load` once). `docs/host.md`: resolvers answer by `id`, a "Render a page" section (its example runs in `host-guide.test.ts`), the read de-duplication bullet. CHANGELOG (Added), the `docs/adopters-0.5.md` LF-30 row (its page half), register: `SourceCall` `widened`, `renderPlacements` and `PageRequest` `added`.
    - Tests: `src/__tests__/host-render-many.test.ts` (new, 12 cases): `twelve_placements_are_read_in_one_round_and_resolved_once` (one `load` call with all twelve, no read outside it, one `resolve`), `a_page_without_store_load_reads_every_placement_together` (a gate that deadlocks a serial load), `a_page_equals_twelve_separate_renders` (with and without `load`, first render and a second against `previous` with six patches and six skips, events per placement), `two_placements_with_the_same_alias_get_their_own_data` (one placement twice), `a_resolver_that_answers_by_alias_fails_every_call_of_the_page`, `one_failed_placement_does_not_fail_the_page` (bad value, reset, missing, unknown catalog, bad scope), `a_resolve_rejection_fails_every_call_with_the_fixed_message`, `page_answers_are_checked_per_placement` (unasked keys ignored, missing `failed`), `a_store_load_answer_fails_only_its_own_placement`, `a_page_with_its_own_state_reads_that_placement_separately`, `more_than_64_requests_fail_every_entry`, `the_viewer_reaches_resolve_unread`. `host-guide.test.ts` runs the guide's page block.
    - Gate: the first `bun run check` caught a generic arrow that the TSX host-API scan parses as JSX (now a function declaration), `loadPlacement`'s declared types (restored to their 0.4.1 text), the export list, the spec paragraph limit and the register's `hostAction` missing from the adopters row.
    - Finding (a Task 6 defect, fixed here): `loadByReads` (`src/store/compose.ts`) awaited the package and state reads with `Promise.all`, so when both rejected the one that failed first in time won, and `store-file.test.ts` `corrupt_file_is_typed_error` failed intermittently. Both reads still start together, but the package, then its libraries, then the state are awaited in `loadPlacement`'s check order. Regression test: `store_load_reports_the_package_failure_before_a_state_failure_that_rejects_first` in `store-load.test.ts` (fails before the fix).
    - Bench: `bench/host.bench.ts` gains `host_page_of_twelve_ms` with the spy assertion (one `load`, one `resolve`) and the budget against twelve `renderPlacement` calls.
    - Gates: `bun run check` (2405 pass, 0 fail).

- [x] Task 8: Document the per-request store as the tenancy pattern and prove isolation in `storeSuite` (LF-33)
  - Acceptance Criteria:
    - Functional:
      - `docs/packages.md` and spec §7.4 describe one pattern for any multi-tenant host: a factory that returns a `Store` bound to one tenant, called per request, over one database. `Store` keeps no tenant argument.
      - `storeSuite({ create, tenants })` takes an optional `tenants(name)` factory. With it, a case writes a package, a placement, state in two scopes and a style record as tenant A, then as tenant B reads each by the same key and lists placements, and expects nothing. It then puts a different hash under the same `(id, version)` as B and expects success, because B's packages are B's.
      - The request's acceptance for isolation: both reference stores pass (`memoryStore()` per tenant, `fileStore(dir/<tenant>)`), and a mutant factory that ignores the tenant fails.
    - Performance: n/a — documentation and a suite case.
    - Code Quality: the case is added with the suite's existing `add` helper (`src/conformance/store.ts:28-48`). The option is absent by default, so an existing `storeSuite({ create })` call runs the cases it ran before.
    - Security: spec §7.4 Rule 2 ("The app owns tenant isolation"). The library still enforces nothing here: the suite gives the app a test it can fail. The guide states that a scope string is not a tenant boundary (spec §7.4, "State scopes are host data").
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/conformance.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/conformance/store.ts:49-71` (`scoped_state_is_isolated`) and `:147-155` (the independent-scope check `create` already has).
    - Documentation Reviewed:
      - Spec §7.4 ("A multi-tenant app opens one store per tenant, or implements the interface over its own database and scopes it itself"); `docs/packages.md:33`, `:250-258`; request LF-33.
    - Options Considered:
      - Add a tenant argument to every `Store` method — rejected: it puts a policy concept in every key, and a store that ignores the argument still compiles. A bound store cannot be called without its tenant.
      - Leave isolation to the app's own tests — rejected: the request's point is that the documented pattern is untested.
    - Chosen Approach:
      - Keep the interface, name the pattern, and test it where every other store rule is tested.
    - API Notes and Examples:
      ```ts
      const storeFor = (tenant: string): Store => postgresStore(pool, tenant); // the app's
      storeSuite({ create: () => storeFor(crypto.randomUUID()), tenants: storeFor });
      ```
    - Files to Create/Edit:
      - `src/conformance/store.ts`.
      - `docs/packages.md`, `docs/conformance.md`, `docs/spec.md` §7.4 and §13, `docs/security.md`, `CHANGELOG.md`, `register-0.5.0.json` (`widened`).
      - `src/__tests__/conformance-store.test.ts`: both reference stores and the mutant.
  - Test Cases to Write:
    - `tenants_cannot_read_each_others_records`: the suite case; fails for a factory that shares packages, placements, state or styles.
    - `store_suite_fails_a_factory_that_ignores_the_tenant`: the mutant.
    - `store_suite_without_tenants_runs_the_same_cases_as_before`.

  - Notes (executed 2026-11-28):
    - `src/conformance/store.ts`: `storeSuite({ create, reopen?, tenants? })`. With `tenants`, `add` registers `store_tenants_cannot_read_each_others_records` last (after `records_survive_reopen`), so a call without it returns the same 25 cases in the same order. The case opens two tenants with names fresh per run (`lftenant-<run>-a`/`-b`, the `hostSuite` prefix idea, so a database kept across runs starts them empty), writes a package, a placement, state in `""` and `viewer:42` and a style as A, then as B expects `undefined` from `getPackage`, `getPlacement`, both `getState`s and `getStyle`, `[]` from `listPlacements` and `[undefined]` from `load` when present; then B puts a different hash under the same `(id, version)` and must succeed and read its own, A's package is unchanged, and a second `tenants` call with A's name must reach A's state. That last check fixes a contract the plan left implicit: two calls with one name open the same tenant (documented in the JSDoc, spec §13 and the guide), which a per-request factory over one database gives naturally; the test factories keep a map by name.
    - Tests: `conformance-store.test.ts` gains `tenants_cannot_read_each_others_records`, `store_suite_fails_a_factory_that_ignores_the_tenant` (a factory returning one shared store, and seven mutants that each share one record kind: packages, placements by id, the listing, all state, named-scope state only, styles, `load`) and `store_suite_without_tenants_runs_the_same_cases_as_before`; its `fails` helper takes the suite options instead of a positional `reopen`. `store-memory.test.ts` runs the suite with a `memoryStore()` per tenant name and `store-file.test.ts` with `fileStore(<root>/<tenant>)` under one temporary root removed in `afterAll`.
    - Docs: spec §7.4 (the "One store per tenant" bullet replaces "opens one store per tenant, or … scopes it itself") and §13 (a `storeSuite` bullet with the `tenants` case); `docs/packages.md` ("One store per tenant" section with the factory example, linked from the `dir` and database paragraphs); `docs/conformance.md` table row; `docs/security.md` (a tenancy bullet, the kit bullet); `docs/security-checklist.md` row; CHANGELOG (Added); `docs/adopters-0.5.md` LF-33 row (its tenancy half; Task 9 adds listing); register: `storeSuite` `widened`, `hostAction` "None." (the adopter test requires a non-"None." action to appear verbatim in the adopters notes; the row carries the how-to).
    - Gate: the first `bun run check` failed only on formatting and that register text; five `/dom` browser cases timed out under a load average of ~15 and pass alone (28/28). Final `bun run check`: 2410 pass, 0 fail.

- [x] Task 9: List placements by slot in pages, and list and delete packages (LF-33)
  - Acceptance Criteria:
    - Functional:
      - `listPlacements(query?)` takes `{ slot?, cursor?, limit? }` and resolves `Page<Placement>` = `{ items, next? }`, sorted by id as today (the field is `items` in all three listings, amended by Task 1, design Y.1). `slot` filters by exact name. `limit` is a positive integer of at most 1,000. `next` is an opaque cursor, present only when more remain; a cursor the store cannot read rejects with `invalid-document` at `/cursor`; the reference stores encode `{ after, slot }` as base64url JSON and reject a cursor used with another `slot` (design Y.3). With no query, every placement is returned in one page, which is today's behaviour in the new shape.
      - Optional `listPackages({ cursor?, limit? })` resolves `Page<{ id, version, hash }>` sorted by id, then version. Optional `listVersions(id)` resolves that id's `{ version, hash }[]`. Neither returns package bodies.
      - Optional `deletePackage(id, version)` removes one package body and nothing else, keeping a tombstone `{ id, version, hash }` (Task 1 finding 5, the owner's choice): a later `putPackage` of another hash under it rejects with `version-conflict`, the same hash restores it, and `getPackage` and the listings treat it as absent.
      - Loading a placement whose package was deleted is `not-found` at `/widget`, as for any missing package (`src/store/load.ts:146-156`).
      - The request's acceptance: `storeSuite` covers paging and each optional method when present, and both reference stores pass.
      - `docs/migration-0.5.md` has a heading for the `listPlacements` return type with a before and an after.
    - Performance: `fileStore` reads only the files of the requested page after sorting names, not every placement (`src/store/fs/index.ts:113-133` reads all today). No budget; `bench/store-load.bench.ts` is unaffected.
    - Code Quality: `graft callers listPlacements --depth all` shows ten uses in `storeSuite`, two test files and the two reference stores, and no use in `src/host` or the demo host; all change here. The page type is one exported type shared by the three list methods.
    - Security: spec §7.4 Rule 1. A listing is untrusted like any read: `fileStore` keeps rejecting a malformed record (`:126-129`), and a listing never blocks `loadPlacement`, which reads one placement by id. Rejections with a test each: `limit` of 0, a negative or fractional `limit`, a `limit` over the bound, a forged cursor.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`, `references/conformance.md`.
      - `migration` — the return type is a `changed` entry.
    - Library Documentation to Check Before Implementation:
      - none; read `src/store/memory.ts:57-59`, `src/store/fs/index.ts:25-44` (file-name encoding, which decides whether sorted file names give id order) and `:113-133`.
    - Documentation Reviewed:
      - Task 1's decision; spec §7.4 (the interface and "`loadPlacement()` reads one placement by id and never lists"); `docs/packages.md:226`; request LF-33; `src/conformance/store.ts:282-310`.
    - Options Considered:
      - Keep `listPlacements(): Placement[]` and add an optional `pagePlacements` — rejected as the proposal: two listings with different guarantees, and the unpaged one stays the default on a store with a million placements. Task 1 may still choose it to avoid the break.
      - Offset paging — rejected: it skips or repeats records when placements change between pages; a cursor over the sort key does not.
      - A `deletePackage` that refuses while a placement references the package — rejected: the store would have to scan placements, and reference rules are the app's approval policy.
    - Chosen Approach:
      - One listing shape for all three methods, a cursor over the sort key, and deletion as a plain record operation.
    - API Notes and Examples:
      ```ts
      let page = await store.listPlacements({ slot: "home.main", limit: 50 });
      while (page.next) page = await store.listPlacements({ slot: "home.main", limit: 50, cursor: page.next });
      ```
    - Files to Create/Edit:
      - `src/store/index.ts`, `src/store/memory.ts`, `src/store/fs/index.ts`.
      - `src/conformance/store.ts`: paging, filter, cursor and optional-method cases; the ten existing uses.
      - `docs/spec.md` §7.4, `docs/packages.md`, `docs/conformance.md`, `docs/migration-0.5.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, `register-0.5.0.json` (`changed` for `Store.listPlacements`, `added` for the rest).
      - `src/__tests__/conformance-store.test.ts`, `store-file.test.ts`, `store-memory.test.ts`.
  - Test Cases to Write:
    - `a_deleted_version_refuses_another_hash_and_restores_the_same_one`: fails when a tombstone is missing or listed.
    - `pages_cover_every_placement_once_in_id_order`: 25 placements, limit 10; fails on a repeat, a gap or a wrong order.
    - `slot_filter_returns_only_that_slot`, `a_forged_cursor_is_rejected`, `limit_is_bounded` (table).
    - `list_packages_and_versions_return_identities_only`: fails when a body or manifest is returned.
    - `a_deleted_package_makes_its_placement_not_found`.
    - `store_suite_checks_each_optional_method_only_when_present`, with one mutant per method (a listing that skips the last page, a `deletePackage` that also removes a sibling version).

  - Notes (executed 2026-11-28):
    - `src/store/page.ts` (new, host-API-free, internal except the `Page` type): `pageQuery(query, width, slotted)` checks `limit` (integer 1–1,000, `/limit`), `slot` (`/slot`) and the cursor (`/cursor`); `page(candidates, key, read, query)` sorts by a string-tuple key, starts after the cursor's key, calls `read` lazily (an `undefined` answer skips, as the slot filter does) and stops once the page is full and one more match exists. The reference cursor is base64url of ASCII-only JSON `{ after, slot? }` (non-ASCII escaped as `\uXXXX`, so it is standard base64url of UTF-8 without `TextEncoder`/`btoa`, which the portability scan forbids in `/store`); `after` is the last key as an array (`[id]`, or `[id, version]` for packages, since a JSON-string key does not sort as the tuple does). A cursor must re-encode to itself, have exactly `after`/`slot`, the right key width and the query's `slot`, or it is `/cursor`.
    - `Store` (`src/store/index.ts`): `listPlacements(query?)` resolves `Page<Placement>`; optional `listPackages`, `listVersions`, `deletePackage`; `Page` exported from `/store`.
    - `memoryStore()`: listings through `page`; tombstones are a `(id, version) → hash` map consulted by `putPackage` (another hash: `version-conflict`; same hash: restore and drop the tombstone).
    - `fileStore()`: candidates come from file names decoded by `keyOf` (the inverse of the percent-encoding, accepted only when `fileName` re-encodes it to the same name); a hashed `~` name is read to learn its key. Only the requested page's files are read after sorting. A record whose id (or package id/version) is not the one its name encodes is `invalid-document`, a new fail-closed rule (before, the listing trusted the record's own id). Tombstones live at `tombstones/<id>/<version>.json` (an additive layout change); `deletePackage` runs in the package queue, writes the tombstone, then removes the body.
    - Finding: encoded file names do not sort as ids (`%` sorts before digits, UTF-8 vs UTF-16 order, hashed names), so the plan's "reads only the files of the requested page after sorting names" sorts decoded ids instead; tested by `file_store_lists_in_id_order_and_reads_only_the_page`, which corrupts a file past page 1.
    - Finding: a slot filter reads until a page is full, so on a store without an index a rare slot scans the other slots' records; recorded as the LF-33 row's limit. `listVersions` is unpaged (one id's versions), as designed.
    - Suite (`src/conformance/store.ts`): ten existing uses moved to pages; new cases `lists_placements_in_pages` (25 placements, limit 10, a deletion between pages catches offset paging, `next` absent on a full last page), `filters_placements_by_slot` (exact, not prefix or case-folded), `rejects_a_bad_limit_or_cursor` (0, −1, 1.5, 1001, NaN, ∞, `"10"`; `""`, `"!"`, spaces, `%%`, a number; on `listPackages` too when present), `lists_packages_and_versions_when_present` (identities only, `"10"` before `"2"`, paged by 1), `delete_package_keeps_a_tombstone_when_present` (sibling kept, not listed, placement `not-found` at `/widget`, other hash refused, same hash restores). The tenancy case also expects empty `listPackages`/`listVersions` for the second tenant. The suite has 30 cases (31 with `reopen`).
    - Tests: `conformance-store.test.ts` gains `store_suite_checks_listings_and_their_bounds` (skipped last page, offset paging, a `next` on the last page, ignored and prefix slot filters, ignored limit and cursor) and `store_suite_checks_each_optional_method_only_when_present` (a package listing that skips its last page or answers bodies, numeric version order, a delete that removes a sibling, a delete without a tombstone, and a store without the methods passing); `store-memory.test.ts` gains `a_forged_cursor_is_rejected` (slot binding, extra keys, wrong width, padding; a well-formed cursor only moves the start) and `a_deleted_version_refuses_another_hash_and_restores_the_same_one`; `store-file.test.ts` gains `file_store_lists_in_id_order_and_reads_only_the_page`, `a_deleted_package_makes_its_placement_not_found` (the tombstone survives a reopen and goes on restore) and `list_packages_and_versions_return_identities_only` (hashed ids and versions).
    - Docs: spec §7.4 (the interface, `Page`, a "Listing" and a "Deleting a package" paragraph, the `fileStore` layout and listing rule) and §13 (the `storeSuite` bullet); `docs/packages.md` (the method table, the layout, a "List placements in pages" section); `docs/conformance.md` row; `docs/migration-0.5.md` "`listPlacements` returns a page"; `docs/adopters-0.5.md` LF-33 row (its listing half); CHANGELOG. Register: `Store` is now `changed` (migration heading, behaviour test `store_suite_checks_listings_and_their_bounds`, `hostAction` in the adopters row), `Page` `added`, `storeSuite` reason widened.
    - Gate: the first full `bun run check` failed on the adopters row (the `hostAction` text must appear verbatim, and a link had split it) and on `exports.test.ts`'s suite count (25 → 30); both fixed. `mcp_capture_bound_defaults_and_configured_description` and `mcp_pack_draft_template_inline` timed out under load and pass alone (2/2). Full run: 2428 pass, 4 fail (those four); then the fixed and the timed-out files re-run green (49/49, 2/2), with typecheck, lint, format and gen checks clean.

- [x] Task 10: Ship a framework-free client transport in `/surface` and move the demo client onto it (LF-62)
  - Acceptance Criteria:
    - Functional:
      - `createTransport({ placements, send, request, draw, report? })` in `@arnilo/liveframe/surface` takes the placement ids it serves and the app's functions (amended by Task 1, design F.2: `draw` may return `false` when the surface rejected the tree, and the held view then does not advance) and returns `receive(frame)`, `onIntent(placementId)` and `accepted()`. It imports no DOM, `fetch` or framework API.
      - `receive` takes a `SurfaceFrame` (Task 1; *amended by Task 5:* the type already lives in `src/surface/frame.ts`, is exported from `/surface` and registered `added`, because the session answers it; this task adds the transport only). A whole tree replaces the view. A tree frame with a new `surfaceId` replaces the view. A patch is applied with `applyPatch` only when its base is the held revision and its `hash` the held hash; otherwise the transport calls `request(placementId)` once and ignores further patches for that placement until a whole tree arrives. A frame at or below the held revision is ignored. A frame that is not a frame is ignored and reported.
      - The last valid view stays drawn when the stream stops, when a frame is malformed and while a whole tree is awaited.
      - `onIntent(placementId)` is the function an adapter passes to `<Surface onIntent>` or `createRenderer` in `/dom`. It posts `{ intent, origin, accepted }` through `send` and resolves when `send` does, so the surface core's emit queue (LF-42, plan 044) sees when an emit settled or failed.
      - The transport hands the adapter a tree and a manifest through `draw`. It never validates a tree as trusted and never holds a surface core: the adapter's core validates every arrival, patched or not (law 2).
      - The request's acceptance: `examples/demo-host/client.tsx` uses the transport in place of its own `receive`, `revisions` and `send` (`:38-67`, `:90-103`), and a test drops and reorders frames.
    - Performance: `receive` does one `applyPatch` per patch and no validation. No budget of its own; plan 046 (LF-35) removes the whole-tree validation that follows in the core.
    - Code Quality: one file, `src/surface/transport.ts`, under 150 lines, exported from `src/surface/index.ts`. The portability scan covers it. It adds no dependency. It defines no wire encoding: the app turns bytes into frames, as the demo's line-delimited JSON does.
    - Security: laws 2 and 4. A frame is untrusted input: the transport checks only its shape and revision order, and the surface validates the tree. An intent posted through the transport is a request the host re-checks; the transport adds no authority and stores no credential. Rejections with a test each: a frame for an unknown placement; a patch whose base is not held; a non-object frame; a tree frame without a manifest.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md` for `/surface` and the host-API-free rule.
      - `lean-build` — a small state machine with a fixed stop condition.
    - Library Documentation to Check Before Implementation:
      - none; read `examples/demo-host/client.tsx`, `src/surface/core.ts:129-144` (`SurfaceCore`) and the emit queue plan 044 delivers.
    - Documentation Reviewed:
      - Task 1's decision; spec §11 (revision rules: a lower revision is ignored, a new `surfaceId` replaces the tree); `docs/renderer.md` "Handle intents at the host boundary"; `docs/host.md:136-138` ("Send the patch only to a client that can take it"); request LF-62 and LF-42.
    - Options Considered:
      - A transport that owns a surface core and exposes snapshots — rejected: the React adapter creates its own staged core (`src/react/renderer.tsx:314`), so an app would hold two cores per surface.
      - Ship `fetch`, SSE or WebSocket code — rejected: transport protocols are the app's (spec §7.7, "What stays the host's"), and it would bring DOM APIs into a host-API-free subpath.
      - Leave it as demo code — rejected: every host rewrites the same revision and gap rules, and a mistake there shows a stale or wrong tree.
    - Chosen Approach:
      - A pure reducer over frames with three injected effects.
    - API Notes and Examples:
      ```ts
      import { createTransport } from "@arnilo/liveframe/surface";
      const transport = createTransport({
        send: (placementId, body) => post(`/placements/${placementId}/intents`, body).then(readFrames),
        request: (placementId) => get(`/surfaces/${placementId}`).then(readFrames),
        draw: ({ placementId, tree, manifest }) => roots.get(placementId)?.render(<Surface tree={tree} manifest={manifest} onIntent={transport.onIntent(placementId)} />),
      });
      ```
    - Files to Create/Edit:
      - `src/surface/transport.ts`: new. `src/surface/index.ts`.
      - `examples/demo-host/client.tsx`, `examples/demo-host/tests/intents.test.ts`, `pending.test.ts`.
      - `docs/renderer.md` (a "Connect a surface to a host" section), `docs/host.md` (link), `docs/spec.md` §11 and §13, `docs/adopters-0.5.md`, `CHANGELOG.md`, `register-0.5.0.json` (`added`).
      - `src/__tests__/surface-transport.test.ts`: new. The portability test's file list, if it is explicit.
  - Test Cases to Write:
    - `dropped_frame_asks_for_one_whole_tree`: frames 1, 3 (patch on 2); fails when the patch is applied, when `request` is called twice, or when the view changes before the tree arrives.
    - `reordered_frames_never_move_the_view_backwards`: frames 3, 2; fails when revision 2 is drawn.
    - `the_last_valid_view_survives_a_stopped_stream_and_a_malformed_frame`.
    - `on_intent_posts_the_accepted_revisions_and_settles_with_send`: fails when the post omits `accepted` or the promise settles early.
    - `transport_imports_no_host_api`: the portability scan.
    - `demo_client_runs_on_the_transport`: the demo's browser tests pass unchanged.
  - Notes (executed 2026-11-29):
    - `src/surface/transport.ts` (124 lines, host-API-free, no dependency): `createTransport({ placements, send, request, draw, report? })` returns `{ receive, onIntent, accepted }`, holding only a held-view map and an awaiting set it creates. `receive(frame: unknown)` checks the shape (`placementId`, `hash`, a non-negative safe-integer `revision` equal to the tree's or patch's `revision`, a `surfaceId` on the body, `manifest` on a tree frame, a numeric `base` on a patch); a frame at or below the held revision of the same surface is ignored silently (reordering is normal); a tree replaces the view; a patch goes through one `patched` step (the F.4 seam for plan 046) that applies only on the held surface, revision and hash, and otherwise, or when `applyPatch` fails, calls `request` once. `draw` returning `false` keeps the held view. `onIntent(placementId)` is `async` and returns `send`'s result, so a synchronous throw in `send` also becomes a rejection the core contains.
    - `TransportReport`: `frame-ignored` (`malformed` or `unknown-placement`), `patch-failed` (with `applyPatch`'s errors) and `request-failed` (a rejected `request` is contained and reported). Gaps are not reported: `request` is the response. Exported from `/surface` with `Transport`, `TransportOptions`, `TransportPost`; register `added` for all five (`045 T10`).
    - Finding: no `navigate` intent exists yet, so the "never forwards `navigate`" handoff has nothing to filter; plan 047 adds the check and its test to `onIntent` when it adds the intent. (Plan 047 Task 6: none was needed; see the handoff above.)
    - Demo: `examples/demo-host/client.tsx` (105 → 83 lines) drops its `receive`, `revisions`, `draw` state and the global send chain; the surface core's emit queue now serialises a surface's intents and the server's compare-and-set covers the rest. `send` rejects on a refused intent so the core reports `intent-failed`. The server now writes the `SurfaceFrame` itself plus the demo's `actions` log (`placementId` and `hash` on the wire, replacing the demo-only `placement` field), so `tests/host.ts`, `orchestration.test.ts` and `pending.test.ts` read `placementId`; `intents.test.ts` needed no change. Server 536 → 531 lines.
    - Tests: `src/__tests__/surface-transport.test.ts`, 14 cases: the plan's four behaviour tests (`dropped_frame_asks_for_one_whole_tree`, `reordered_frames_never_move_the_view_backwards`, `the_last_valid_view_survives_a_stopped_stream_and_a_malformed_frame`, `on_intent_posts_the_accepted_revisions_and_settles_with_send`), the design's worked example, the rejections (`frames_the_transport_refuses`: unknown placement, tree without manifest, a mismatched revision, a patch with no held base), a new surface id, a new hash, a patch that does not apply, a rejected `draw`, request settling and rejection, and `renderer_guide_transport_example_runs`, which executes the guide's block. `transport_imports_no_host_api` is the existing `portability.test.ts` scan, which covers every file under `src/surface/` (no list to edit). `exports.test.ts` lists `createTransport`.
    - Docs: spec §11 three bullets (the transport, its drawing, its intents; split to stay under 160 words) and the §13 `/surface` row; `docs/renderer.md` "Connect a surface to a host" (linked from the manual patch example); `docs/host.md` a link after the session frames paragraph; the `docs/adopters-0.5.md` LF-62 row; CHANGELOG (Added).
    - Gates: `bun run check`: 2444 pass, 2 fail (`spec_paragraphs_stay_short` and `source_comments_cite_no_plan_or_decision_ids`, a comment naming plan 046); both fixed and re-run green with build, gen, typecheck, lint and format clean. `bun run demo:test`: 97 pass.

- [x] Task 11a: Close the impact-analysis findings F1–F8 and F10
  - Acceptance Criteria:
    - Functional: `docs/security-checklist.md`'s "Keying `Served`" and "Serialising calls" rows describe `createSession` and cite its tests, not LF-28 (F1); `docs/host.md` "What stays yours" names `createSession` for concurrency and keeps the wire, the viewer's session and its key as the host's (F2); the subpath rows of spec §13 (`/host`, `/store`), `README.md` (`/surface`, `/store`, `/host`, `/conformance`) and the `liveframe-execution` skill's `references/architecture.md` list this plan's exports (F3); `docs/conformance.md`'s `storeSuite` row names the `Store.load` case (F4); `docs/migration-0.5.md` gains "Other changes to check" for `SourceCall`'s `id` and `placementId` (F5) and the `fileStore` name-to-id listing rule, which the CHANGELOG also states (F6); the demo host's `resolve` answers by `id` (F7); plan 046 Task 4 names the transport's `patched` step and plan 049's latency row counts the `setState` path and a session render and decides the revive cache (F8); the design note gains "As shipped" (F10).
    - Performance: n/a — documentation, plan text and a two-line demo change.
    - Code Quality: no new code path; `bun run check`, `bun run demo:test` and `bun run guide:test` pass.
    - Security: the checklist rows cite tests that exist (`security_guide_citations_name_existing_tests`).
  - Approach:
    - Skills to Use: `karpathy-guidelines`.
    - Library Documentation to Check Before Implementation: none.
    - Documentation Reviewed: `plans/evidence/045-impact-analysis.md` F1–F10.
    - Options Considered: a registered heading under "Breaking changes" for F5 and F6 — rejected: neither is a registered break, and `migration-guide.test.ts` refuses an unregistered heading there.
    - Chosen Approach: one edit per finding, at the line the finding names.
    - API Notes and Examples: none.
    - Files to Create/Edit: `docs/security-checklist.md`, `docs/host.md`, `docs/spec.md`, `README.md`, `.agents/skills/liveframe-execution/references/architecture.md`, `docs/conformance.md`, `docs/migration-0.5.md`, `CHANGELOG.md`, `examples/demo-host/server.ts`, `plans/046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md`, `plans/049-Phase-7-Part-AJ-Release-0-5-0.md`, `plans/evidence/045-host-session-design.md`.
  - Test Cases to Write:
    - none new; the docs, migration-guide, security-guide and demo tests cover the edits.
  - Notes (executed 2026-11-29):
    - F1: the two checklist rows now say what `createSession` keeps and serialises, and cite `an_unrevivable_record_renders_afresh_above_the_clients_revision`, `concurrent_renders_for_one_key_write_one_revision_each`, `a_lost_compare_never_dispatches_twice` and `servedSuite`'s `served_keys_are_isolated`. F2: "What stays yours" points concurrency at `createSession` and names the wire, the viewer's session and its key as the host's. F3: spec §13 `/host` (`renderPlacements()`, `PageRequest`) and `/store` (`Page`), four `README.md` rows and the skill's `architecture.md` (`.claude/skills/liveframe-execution` is the same file). F4: the `storeSuite` row's `load` clause. F5, F6: `docs/migration-0.5.md` "Other changes to check" (a `##` section, since `migration-guide.test.ts` allows only registered breaks under "Breaking changes"), and a CHANGELOG sentence for the `fileStore` rule. Only `listPlacements` existed in 0.4, and the rule applies to files on the page read, which the text says. F7: the demo's `resolve` answers by `id`. F8: plan 046 Task 4 names `patched`; plan 049's latency row adds the `setState` path and a session render, and decides the revive cache. F10: "As shipped" in the design note.
    - Gates: `bun run check` passed (build, gen:check, typecheck, lint, format; 2,446 pass, 6 skip, 0 fail, 1,388 s at load 14–17); `bun run demo:test` 97 pass; `bun run guide:test` passed.

- [x] Task 11: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional: `plans/evidence/045-impact-analysis.md` records each of the twelve impact areas, or `None — <reason>`. Findings go to the owner in one table with a recommended disposition; `execute` findings become tasks above this one, `backlog` findings go to `plans/backlog.md` and Further Actions.
    - Performance: the sweep lists the `bench/host.bench.ts` and `bench/store-load.bench.ts` rows before and after, and the three new rows (revive, session render, page of twelve).
    - Code Quality: the sweep checks that every `register-0.5.0.json` entry of this plan has its migration heading or changelog line, that spec §7.4 and §7.7 describe what shipped, and that the demo host's server and client are shorter than at the start (533 and 105 lines).
    - Security: the sweep states, per addition, the law it touches and the rejection test that holds it, and confirms that no path compiles a validator from an unverified manifest.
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
      - One sweep after Task 10, including the getting-started guide, the starter and the QuickJS runner package as callers of `/host`, and plans 046 and 049 as readers of what this plan delivered.
    - API Notes and Examples:
      ```bash
      bun run check && bun run bench && bun run demo:test && bun run guide:test
      ```
    - Files to Create/Edit:
      - `plans/evidence/045-impact-analysis.md`; `plans/backlog.md`; `roadmap.md` §3; this plan's Compromises Made and Further Actions.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-11-29):
    - [`plans/evidence/045-impact-analysis.md`](evidence/045-impact-analysis.md) records the twelve areas (styling `None`), the laws per addition with their rejection tests, the register sweep (35 entries; every `changed` entry has its migration heading), and the host and store-load benches before (`ea5581d`) and after (`cf80df2`). No path compiles a validator from an unverified manifest: `compileFor` is called only by R9 and by `reviveServed` after the hash comparison and verification.
    - Demo host: server 549 → 531 lines (the 533 in the criteria was counted while drafting), client 105 → 83.
    - Findings F1–F10 went to the owner in one table; "Approve all (Recommended)": F1–F8 and F10 executed in Task 11a, F9 added to the quiet-host bench entry. The docs findings came from an independent review of the outsider docs, checked against the files before being listed.
    - F11, found while running the whole-plan verification after the dispositions: `bun run release:gate` fails at "liveframe mcp over stdio" here and at plan 044's end alike (the gate's config has no `runner` or `trustDrafts`, which plan 043 made required). Backlogged P1 for plan 049, pending the owner's confirmation.
    - Gates: see Task 11a. `bun run bench` (whole suite) was not run; plan 049's quiet-host pass owns it.

## Verification (whole plan)

- `bun run check`
- `bun run bench`
- `bun test --conditions liveframe:source ./src/__tests__/host-render.test.ts ./src/__tests__/host-intent.test.ts ./src/__tests__/host-served.test.ts ./src/__tests__/host-session.test.ts ./src/__tests__/host-render-many.test.ts ./src/__tests__/store-load.test.ts ./src/__tests__/conformance-store.test.ts ./src/__tests__/conformance-served.test.ts ./src/__tests__/surface-transport.test.ts ./src/__tests__/api-stability.test.ts`
- `bun run demo:test` and `bun run guide:test`
- `bun run release:gate`

## Compromises Made

- **No revive cache (Task 3).** Each request of a host with no in-process `Served` pays the package read, the validator compile and one tree validation (revive 7.6–9.1 ms, a skipped session render 14.6–14.9 ms on 679 nodes). Plan 049's latency bench decides it ([backlog](backlog.md#decide-whether-a-session-heavy-host-needs-a-host-owned-revive-cache)).
- **`setState` reads in two rounds (Task 6).** A call that brings its own state never uses `Store.load`, which would add the state read. Spec §7.4 and the adopters row say so; plan 049 counts it.
- **A page costs the same CPU on `memoryStore()` (Task 7).** The gain is round trips on a database store and one `resolve` call, not CPU.
- **A store I/O failure rejects the whole page (Task 7).** A typed refusal fails only its own placement ([backlog](backlog.md#give-a-store-io-failure-in-renderplacements-its-own-entry), P4).
- **A slot filter scans without an index (Task 9).** On a store with no slot index a rare slot reads other slots' records until a page fills; the index is the adopter's (LF-33 row).
- **No `navigate` filter in the transport yet (Task 10).** No such intent exists; plan 047 adds the check with the intent. Resolved by plan 047 Task 6 without a filter.

## Further Actions

- **Make the archive gate's MCP step pass again (from Task 11, F11; priority P1, plan 049).** [Backlog](backlog.md#make-the-archive-gates-mcp-step-pass-again).
- **Compare the small skipped render on a quiet host (from Task 11, F9; P1 with that entry).** [Backlog](backlog.md#re-run-the-full-benchmark-suite-on-a-quiet-host).
- **A host-owned revive cache (from Task 3; priority: P3, decide in plan 049; [backlog](backlog.md#decide-whether-a-session-heavy-host-needs-a-host-owned-revive-cache)).** `reviveServed` costs 5.9–7.0 ms on a 679-node tree. Most of that is the package read and the validator compile, which an in-process `previous` never pays. A cache the host creates and passes in, keyed by the install object and package hash, as `verifiedPackages()` is, would leave one tree validation. Rule 2 allows it only as a host-created object. Plan 049's scale benches should decide whether a session-heavy host needs it.
