# Plan 045 impact analysis — host session, store and transport

Swept on 2026-11-29 after Tasks 1–10. The sweep covers `/host`, `/store`, `/store/fs`, `/surface`, `/conformance`, the served format, the demo host, the getting-started guide, the starter (`packages/starter`), the QuickJS runner package (`packages/runner-quickjs`), the outsider docs, and plans 046, 047, 049 and 053 as readers of what this plan delivered. "Before" is `ea5581d` (Task 1, design only, no code). "After" is `cf80df2` (Task 10). Nothing is released: plan 049 publishes 0.5.0.

## Twelve impact areas

| Area | Impact and evidence |
|---|---|
| 1. Spec | Each task edited the section it changed: §7.4 (the `Store` interface, `Page`, "One round trip", the read order, "One store per tenant", "Listing", "Deleting a package", the `fileStore` layout and listing rule), §7.7 (Rule 1's `ServedStore` sentence, Rule 2 "once per call", R6, R11, `Rendered`, `Served`, `ServedRecord`, `reviveServed` V1–V5, "What revive trusts", `ServedStore`, its keys and trust, `createSession`, session frames and intents, Delivery, "Source calls", `renderPlacements`, "A page's answers", "What stays the host's"), §10 (`hash-mismatch`, `not-found`), §11 (the transport, its drawing, its intents), §13 (the `/host`, `/surface` and `/conformance` rows, Rule 5's stored documents, the `storeSuite` bullet) and §14 (the memory `ServedStore` is not a storage backend; transport protocols, wire encodings and viewer sessions are non-goals). §7.4 and §7.7 match `src/store/load.ts`, `src/store/page.ts`, `src/host/served.ts`, `src/host/session.ts` and `src/host/render.ts` as shipped. One gap: the §13 `/host` row (`docs/spec.md:1766`) omits `renderPlacements()` and `PageRequest`, and the `/store` row omits `Page` (F3). |
| 2. Public API and formats | `register-0.5.0.json` holds 35 entries touched by this plan: 26 `added`, 3 `widened` (`HostEvent`, `SourceCall`, `storeSuite`) and 6 `changed` (`Served`, `renderPlacement`, `Handled`, `Store`, and the extended 044 entries `handleIntent` and `IntentArgs`). Every `changed` entry names an existing migration heading ("A skipped render returns no patch", "`listPlacements` returns a page", and 044's two). One new stored format, `liveframe-served/1` (`schemas/served.json`, `$defs/session`), with corpus cases under `conformance/corpus/served/` and `liveframe check` support. Every 0.4.1 stored document keeps its meaning; `fileStore` gains the additive `tombstones/` layout. Gaps: no upgrader text for the new `fileStore` listing rule, under which a record whose id differs from the one its file name encodes now fails the listing (F6), and none for `SourceCall`'s two new required fields (F5). |
| 3. Four laws | See the table below. No path compiles a validator from an unverified manifest: the two compile sites in `/host` are `compileFor` (`src/host/render.ts:211`), called only from R9 on the package `loadPlacement` verified and from `reviveServed` (`src/host/served.ts:68`) after the stored package's hash is compared with the record's and `verifyStoredPackage` passes. The record's own fields are never compiled from (`revive_never_compiles_from_the_record`). A session, a `ServedStore` and the transport hold data, never authority: `authorize` and `dispatch` stay the host's, and the H-order is unchanged. |
| 4. Validation | Every new input is checked with a typed error: a served record (`validateServedEnvelope`, then the install `catalog-mismatch`, the package `not-found`/`hash-mismatch`, identity `invalid-document` at `/package`, the tree by the compiled validator, `/revision`); a session record (`validateSessionEnvelope`, errors under `/served`, another placement or scope `invalid-document` at `/served`, raised as `session-unrevivable`); a key (1–512 code points, `invalid-document` at `/key`); a `Store.load` answer (`/load`, `/load/<i>`, then every verification of separate reads); a page (`limit-exceeded` at `/requests` past 64; answers by `id`, unasked keys ignored); a listing query (`/limit`, `/slot`, `/cursor`, a cursor that must re-encode to itself); a frame on the client (`frame-ignored` `malformed`/`unknown-placement`, `patch-failed`). |
| 5. Styling | None — no task touched themes, recipes, design systems or CSS projection. |
| 6. Interaction tiers | Local: unchanged; the transport hands the adapter trees and never touches local state. `setState`: unchanged order; with an explicit `state`, `loadPlacement` reads separately and never calls `Store.load` (`a_page_with_its_own_state_reads_that_placement_separately`), so a `setState` costs two rounds, not one (Task 6 finding; plan 049's latency bench counts it, F8). Action: the session keeps a `pending` entry with its frame (`publish(rendered, actions)`), so H7a's busy check holds across replicas, and a lost compare re-renders without dispatching again (`a_lost_compare_never_dispatches_twice`). |
| 7. Performance | See the tables below. The render and intent pipeline gates (0.2 ms) hold on both sides; the second sample puts the render overhead at 0.131 ms after and 0.130 ms before. The three new rows: revive 7.6–9.1 ms (budget 12), session skipped render 14.6–14.9 ms (budget 27), page of twelve 4.70–5.16 ms against 4.74–5.24 ms for twelve calls (budget: no higher, within 10%). The small-fixture skipped render rose from 0.186–0.190 to 0.246–0.275 ms in both samples, likely the concurrent reads' promise overhead; it has no budget, and the load was ~13–16 (F9). |
| 8. Portability | `/host`, `/store` and `/surface` stay host-API-free: the transport imports no DOM, `fetch` or framework (`portability.test.ts` scans every file under `src/surface/`); the reference cursor is encoded without `TextEncoder` or `btoa`, which the scan forbids in `/store`. `fileStore`'s tombstones use the existing `node:fs` path in `/store/fs`. The two-process test spawns Bun only in a test fixture. |
| 9. Agent authoring | Errors name the field (`/key`, `/served/package/hash`, `/load/<i>`, `/cursor`, `/limit`, `/requests`) and the kind. Nothing changes what `liveframe gen` emits or what a widget author writes: every addition is host-side. `liveframe check` recognises `liveframe-served/1`, so an agent inspecting a stored record gets the same checker as the host. |
| 10. Docs and examples | Guides changed with their tasks: host ("Keep a surface across processes", "Several replicas", "Render a page", resolvers answer by `id`), packages (method table, layout, paging, one store per tenant), renderer ("Connect a surface to a host"), formats, conformance (`servedSuite`, `storeSuite` rows), security (session keys, tenancy), migration-0.5 (two headings), adopters-0.5 (LF-28, LF-30, LF-33, LF-62 and the backlog row), CHANGELOG, getting-started (`served.manifest`, `rendered.value.served`). The starter and the QuickJS runner package do not call `/host` or `/store`; `packages/runner-quickjs/README.md:15`'s `renderPlacement({ runner, … })` is still valid. No `listPlacements(` call site outside `src/` and its tests reads an array. The demo host server went 549 → 531 lines and its client 105 → 83. Gaps: `docs/security-checklist.md` rows 12 and 22 cite LF-28 as "not checked by the library" (F1); `docs/host.md:485` lists "Transport, sessions" as never held by the library (F2); `README.md` rows for `/host`, `/surface` and `/conformance` omit this plan's exports (F3); `docs/conformance.md:10` omits `storeSuite`'s `Store.load` case (F4); the demo's resolver answers by `alias` (`examples/demo-host/server.ts:175-183`), which the host guide tells hosts not to copy into a page (F7); the design note does not record what shipped differently (F10). |
| 11. Conformance | `servedSuite()` is new: seven cases, six mutants. `storeSuite()` goes from 24 to 30 cases (31 with `reopen`): `store_load_answers_like_separate_reads` (skipped without `load`), five listing and deletion cases, and the opt-in `store_tenants_cannot_read_each_others_records`; ten existing cases moved to pages. `memoryStore()` and `fileStore()` pass with tenants. The served corpus has four cases. No existing corpus file or hash vector changed. |
| 12. Reference hosts | Synapta's 0.4.0 evaluation is the source of LF-28, LF-30, LF-33 and LF-62, each with a filled `docs/adopters-0.5.md` row. A database `ServedStore`, eviction, the database `Store.load` and a slot index stay Synapta's (spec §14): a slot filter on a store without an index scans other slots' records until a page fills (recorded in the LF-33 row). A store that rejects (an I/O failure) rejects the whole `renderPlacements` call (spec §7.7, `docs/host.md`). Clay is unaffected: no styling change. |

## Laws per addition

| Addition (task) | Laws | What a forged input can do | Rejection test that holds it |
|---|---|---|---|
| `Rendered`, `Served.manifest` (T2) | 2 | Nothing: `manifest` is the verified package's frozen manifest, never read from input. | `served_manifest_is_the_verified_packages_manifest`, `skipped_render_carries_no_patch_reset_or_migrated` (`host-render.test.ts`) |
| `ServedRecord`, `reviveServed` (T3) | 2 | Whoever writes the record can at most make the host serve a tree the verified manifest accepts. | `revive_rejects_each_untrusted_record`, `revive_never_compiles_from_the_record` (`host-served.test.ts`) |
| `ServedStore`, `servedSuite` (T4) | 2 | Nothing: keys are bounded, and what the store returns is revived. | `served_suite_fails_a_store_that_accepts_an_invalid_key`, `served_suite_fails_a_store_that_shares_keys` (`conformance-served.test.ts`) |
| `createSession` (T5) | 2, 4 | A tampered or misplaced record counts as absent and is overwritten; an intent without a record dispatches nothing. | `an_unrevivable_record_renders_afresh_above_the_clients_revision` (hash and another placement), `a_lost_compare_never_dispatches_twice`, `an_intent_without_a_record_is_not_found_and_dispatches_nothing` (`host-session.test.ts`) |
| `Store.load` (T6) | 2 | A store answer is checked like separate reads: the pin, identity and verification run in `loadPlacement`, never in the store. | `store_load_answers_are_verified_like_separate_reads` (`store-load.test.ts`), `store_suite_checks_load_only_when_present` (`conformance-store.test.ts`) |
| `renderPlacements`, `SourceCall.id` (T7) | 2, 4 | A resolver answer under another key is ignored or `failed`; the viewer reaches `resolve` unread; more than 64 requests read nothing. | `a_resolver_that_answers_by_alias_fails_every_call_of_the_page`, `page_answers_are_checked_per_placement`, `the_viewer_reaches_resolve_unread`, `more_than_64_requests_fail_every_entry` (`host-render-many.test.ts`) |
| Tenancy in `storeSuite` (T8) | 4 | — (a suite case that fails a factory leaking records across tenants) | `store_suite_fails_a_factory_that_ignores_the_tenant` (`conformance-store.test.ts`) |
| Paged listing, `deletePackage` (T9) | 2 | A forged cursor is `invalid-document` at `/cursor` or only moves the start; a deleted version refuses another hash. | `a_forged_cursor_is_rejected`, `a_deleted_version_refuses_another_hash_and_restores_the_same_one` (`store-memory.test.ts`), `a_deleted_package_makes_its_placement_not_found` (`store-file.test.ts`) |
| `createTransport` (T10) | 2, 4 | A malformed, unknown or stale frame is ignored and the last valid view stays drawn; a posted origin is re-checked by the host under H2. | `frames_the_transport_refuses`, `the_last_valid_view_survives_a_stopped_stream_and_a_malformed_frame`, `a_tree_the_surface_rejects_does_not_advance_the_view` (`surface-transport.test.ts`) |

## Code-quality sweep

- **Register.** Every `changed` entry of this plan has a migration heading and a CHANGELOG line. `added` and `widened` entries have CHANGELOG lines; type-only names (`ReviveWiring`, `SessionRenderArgs`, `SessionIntentArgs`, `Drawn`, `Answered`, `TransportOptions`, `TransportPost`, `TransportReport`) share their function's line.
- **Spec §7.4 and §7.7** describe what shipped (area 1); the §13 row gap is F3.
- **Demo host.** Server 549 → 531 lines (the plan's 533 was counted while drafting), client 105 → 83. Both shorter.
- **Departures recorded in task notes but not in the design note:** revive's envelope check (T3), `SurfaceFrame` moved to Task 5 (T5), the explicit-state path that skips `Store.load` (T6), a store rejection rejecting the whole page (T7), two `tenants` calls with one name opening one tenant (T8), the cursor's encoding and the `fileStore` name-to-id rule (T9), and the `patched` seam (T10) (F10).
- **Hidden state (Rule 2).** `src/host/session.ts` closes over its two arguments only; `src/surface/transport.ts` holds a held-view map and an awaiting set it creates per `createTransport` call, which the host owns. `compiledFor` in `src/host/render.ts` predates this plan (R9) and is a `WeakMap` keyed by the validator.

## `bench/host.bench.ts` before and after

Host: AMD Ryzen 9 PRO 7940HS, 16 logical CPUs. Two runs per side, at load 12.5–16.4: sample 1 base then head, sample 2 head then base. Every run exited 0 (all budgets met). Every wall-clock row is load-sensitive; the head in sample 1 ran ~2× slower across untouched rows (`validateTree` 0.0069 → 0.0186 ms).

| Row | Before (`ea5581d`) s1 / s2 | After (`cf80df2`) s1 / s2 |
|---|---|---|
| render pipeline overhead (gate 0.2 ms) | 0.124 / 0.130 ms | 0.197 / 0.131 ms |
| intent pipeline overhead (gate 0.2 ms) | 0.084 / 0.061 ms | 0.094 / 0.033 ms |
| intent, whole call | 0.346 / 0.333 ms | 0.406 / 0.353 ms |
| skipped render, small fixture | 0.190 / 0.186 ms | 0.275 / 0.246 ms |
| HTTP `setState` CPU | 0.709 / 0.910 ms | 1.080 / 0.965 ms |
| `checkPackages` per package | 1.24 / 1.10 ms | 1.93 / 1.56 ms |
| `renderPlacement` uncached / verified, `memoryStore` | 38.8 / 12.9; 41.1 / 11.3 ms | 52.1 / 19.5; 52.7 / 11.7 ms |
| `loadPlacement` uncached / verified, `memoryStore` | 18.0 / 4.06; 17.4 / 3.78 ms | 16.6 / 3.19; 18.3 / 4.01 ms |
| revive, 679 nodes (new; budget 12 ms) | — | 9.07 / 7.61 ms |
| revive, validator compile (new) | — | 1.07 / 1.05 ms |
| session skipped render (new; budget 27 ms) | — | 14.6 / 14.9 ms |
| page of twelve / twelve separate calls (new) | — | 5.16 / 5.24; 4.70 / 4.74 ms |

## `bench/store-load.bench.ts` before and after

One run per side (sample 1). Work counts are unchanged; the bench has no time budget.

| Row | Before | After |
|---|---|---|
| 100 placements, uncached: verifications / hashes / ms | 100 / 100 / 53.2 | 100 / 100 / 94.0 |
| 100 placements, cached: verifications / hashes / ms | 1 / 101 / 106.3 | 1 / 101 / 118.1 |

## Findings and dispositions

| ID | Finding | Recommended | Disposition |
|---|---|---|---|
| F1 | `docs/security-checklist.md` rows "Keying `Served` … per viewer session" (`:12`) and "Serialising calls per placement and scope" (`:22`) still say the library keeps neither `Served` nor action statuses and cite LF-28 as "not checked by the library". The checklist has no row for the session key or revived records. | execute | Executed in Task 11a. |
| F2 | `docs/host.md:485` lists "Transport, sessions, identity, tenancy, approval" under "The library never holds these". `createSession` and `createTransport` now ship as helpers; the wire protocol, the viewer session's identity and its key remain the host's. | execute | Executed in Task 11a. |
| F3 | Subpath rows omit this plan's exports: spec §13 `/host` (`renderPlacements`, `PageRequest`) and `/store` (`Page`); `README.md:181`, `:185`, `:197` (`/surface`, `/host`, `/conformance`); the `liveframe-execution` skill's `references/architecture.md` `/host` row. | execute | Executed in Task 11a. |
| F4 | `docs/conformance.md:10`'s `storeSuite` row names every optional method except `Store.load`. | execute | Executed in Task 11a. |
| F5 | `docs/migration-0.5.md` does not say that `SourceCall` gains required `id` and `placementId` (code that builds one, such as a test fake, must add them) or that a resolver answering by `alias` fails under `renderPlacements`. | execute | Executed in Task 11a. |
| F6 | The `fileStore` listing now fails closed on a record whose id is not the one its file name encodes (`docs/packages.md:262`). Neither the CHANGELOG nor the migration guide says so; a directory that listed under 0.4 can now reject. | execute | Executed in Task 11a. |
| F7 | The demo host's `resolve` answers by `alias` (`examples/demo-host/server.ts:175-183`). It works through `renderPlacement`, but it is the example a host copies, and it fails every call on a page. | execute | Executed in Task 11a. |
| F8 | Plans 046 and 049 read this plan: plan 046 Task 4 still calls `src/surface/transport.ts` "tentative" and does not name the `patched` seam; plan 049's latency bench does not name the revive cache decision (this plan's Further Action), the session record's copy cost, or the `setState` path's two rounds. | execute (amend plans 046 and 049) | Executed in Task 11a. |
| F9 | The small-fixture skipped render rose from ~0.19 to ~0.25–0.28 ms in both samples at load 13–16. No budget covers it, and the pipeline overhead gate holds. | backlog (fold into "Re-run the full benchmark suite on a quiet host") | Backlog: added to [Re-run the full benchmark suite on a quiet host](../backlog.md#re-run-the-full-benchmark-suite-on-a-quiet-host). |
| F10 | The design note states the planned forms where Tasks 3, 5, 6, 7, 8, 9 and 10 shipped otherwise (code-quality sweep). | execute ("As shipped" section) | Executed in Task 11a. |
| F11 | Found after the dispositions, while running the plan's verification: `bun run release:gate` fails at "liveframe mcp over stdio" (`SdkError: Connection closed`), at `cf80df2` and at plan 044's end (`3f2594b`) alike, so it predates this plan. The gate writes a `liveframe.config.ts` with neither `runner` nor `trustDrafts` (`scripts/release/archive-gate.ts:139-142`), which plan 043 made `liveframe mcp` require (migration "liveframe mcp needs a runner or trustDrafts"). | backlog P1 (plan 049 runs the gate) | Backlog P1: [Make the archive gate's MCP step pass again](../backlog.md#make-the-archive-gates-mcp-step-pass-again); not yet confirmed with the owner. |

The owner approved every recommended disposition (execute F1–F8 and F10, backlog F9) on 2026-11-29: "Approve all (Recommended)".

## Carried to later plans

- **Plan 046.** Moves the transport's `patched` step (`src/surface/transport.ts`) onto `validatePatched`; the demo client needs no change.
- **Plan 047.** Adds the "a `navigate` is never sent" check and test to `onIntent` when it adds the intent (Task 10 finding).
- **Plan 049.** Its acceptance map covers `servedSuite`, `two_processes_continue_one_patch_chain` and the tenancy case; its latency bench counts `Store.load`, the page and the session; it decides the revive cache.
- **Plan 050.** `Runner.renderMany` slots into `runWidget`, the one runner call `renderPlacements` makes.
- **Plan 053.** Fills slots with `listPlacements({ slot })` and reads bound state through `Store.load`.

## Verification

- Benches at `ea5581d` and `cf80df2`: `bench/host.bench.ts` twice per side and `bench/store-load.bench.ts` once per side, all exit 0 (tables above). The full `bun run bench` was not run: this plan touches only the host, store and surface paths, and the other stages wait for plan 049's quiet-host pass.
- A first `bun run check` at `cf80df2` was stopped before it finished, so the Task 11a edits would not race it.
- After Task 11a (`0793b10`): `bun run check` passed (build, gen:check, typecheck, lint, format; 2,446 pass, 6 skip, 0 fail, 1,388 s at load 14–17), `bun run demo:test` passed (97) and `bun run guide:test` passed.
- `bun run release:gate` failed at the MCP step of the root package (the starter passed), and failed identically at `3f2594b` (F11).
