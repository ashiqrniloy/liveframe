# Plan 044 impact analysis — the intent boundary

Swept on 2026-11-27 after Tasks 1–11. The sweep covers `/surface`, `/react`, `/dom`, `/host`, `/store`, the format, the conformance suites, the preview session and `<Preview>`, the MCP `set_state` tool, the demo host and the outsider docs. "Before" is `eefe876` (Task 1, design only, no code). "After" is `fee26f5` (Task 11). Nothing is released: plan 049 publishes 0.5.0.

## Twelve impact areas

| Area | Impact and evidence |
|---|---|
| 1. Spec | Each task edited the section it changed: §5 (event rates; `classifyCatalogChange` ignores them), §7.4 (`claimIntent`, the `fileStore` claim layout, `deletePlacement` clearing claims), §7.7 (H2a, H2b, H7a, the dispatch bound, "Intent context", the `duplicate` and `busy` reasons, "Repeats" made conditional), §8 (`intentId` and `confirmed`, their grammar, "a claim, not proof", `checkOffered` pointers; `:1294` confirmation is UI, authorisation the host's), §9 (the origin travels with the intent and is never stored), §11 (the no-`confirm` refusal, `intent-failed`, `emit-dropped`, "Emits one at a time", event rates) and §13 (the `host` globals row, `hostSuite()`). The order in §7.7 (`:1189-1195`) matches `runAction`: offered, confirmed, claimed, H7 limit, busy, `admit`, `authorize`, `dispatch`. §8 `:1277` states that a preview session's or MCP `set_state` origin, which has no `intentId` or `confirmed`, still passes `checkOffered` (Task 1's note for this task). No spec gap found. |
| 2. Public API and formats | `register-0.5.0.json` holds 22 entries from this plan: 5 `added`, 9 `widened` and 8 `changed`. `added`: `IntentContext`, `conformance/hash/idempotency-keys.json`, `hostSuite`, `HostSuiteOptions`, `HostCaseName`. `widened`: `catalog.json`, `Definition`, `SurfaceEvent`, `IntentOrigin` (`.` and `./preview`), `HostEvent`, `Store`, `conformancePage`, `domConformancePage`. `changed`: `SurfaceCoreOptions`, `createSurfaceCore`, `createRenderer`, `createDomRenderer`, `handleIntent`, `IntentArgs`, `BrowserFixtures` (`./conformance/react` and `./conformance/dom`). Format: the catalog event gains optional `debounceMs` and `throttleMs`; the origin gains optional `intentId` and `confirmed` but is never stored (§9). Every 0.4.1 stored document keeps its meaning. One gap: `<Preview>` (`./preview/react`) offers no `confirm` prop, so a preview can no longer raise a draft's confirm-required action (F1). |
| 3. Four laws | See the table below. Nothing gives a browser or a widget authority: `confirmed`, `intentId` and a held emit are data the host re-checks, and `authorize` still decides. Rates are numbers the core reads (law 1). |
| 4. Validation | New inputs are validated with typed errors: `intentId` and `confirmed` in `checkOffered` (`invalid-prop` at `/origin/intentId`, `/origin/confirmed`); a missing `intentId` under a claiming store (`invalid-prop` at `/origin/intentId`); `dispatchTimeoutMs` (`invalid-prop` at `/dispatchTimeoutMs`, before H1); `debounceMs`/`throttleMs` (`invalid-document` at the field: bounds, both set, a rate on `carries: "none"`); `emitQueue` outside 0–16 throws `RangeError` from `createSurfaceCore`; `claimIntent`'s scope is checked as `putState`'s is (`store_claim_intent_is_scoped`). The corpus gains `event-rates.json` and three rejections. |
| 5. Styling | None — no task touched themes, recipes, design systems or CSS projection. |
| 6. Interaction tiers | Local: unchanged; `setLocal` and compound `local` writes still apply on each act, never delayed or queued (`local_writes_are_never_delayed`, `confirmation_and_local_writes_run_when_the_user_acts`), but a refused no-`confirm` emit applies none (`refused_emit_applies_no_local_write`). `setState`: H2b claims it under a claiming store, so a `setState` origin without `intentId` is refused there. Action: H2a, H2b, H7a and the optional dispatch bound, and `authorize`/`dispatch` get the context. The surface now sends host emits one at a time. |
| 7. Performance | See the tables below. Work counts are unchanged. The host pipeline stays under its 0.2 ms budgets on both sides; the intent overhead rose from 0.039 to 0.069 ms at load 19; the new rows put the claim at 0.085 ms and the key at 0.002 ms per call. Task 5's note that the bench fails near line 368 (`invalid-children`) did not reproduce: both runs completed with exit 0. The quiet-host rerun stays plan 049's (backlog "Re-run the full benchmark suite on a quiet host"). |
| 8. Portability | `/surface` keeps no non-ECMAScript global: the id source and timers are injected (`SurfaceCoreOptions.intentId`, `.timers`), and `src/dom/intent-id.ts` and `src/dom/timers.ts` hold `crypto.getRandomValues` and the platform timers for `/react` and `/dom`. `/host` gains `setTimeout` and `clearTimeout`, read only with `dispatchTimeoutMs` (README, spec §13 and `portability.test.ts` agree). The global scanner was tightened, not weakened (`matrix_global_scan_rejects_unlisted_identifiers`). `fileStore` claims use the existing `node:fs` path in `/store/fs`. `hostSuite` imports nothing from `/host` and uses only `setTimeout`, already in the `conformance` row. |
| 9. Agent authoring | Errors name the field (`/origin/intentId`, `/dispatchTimeoutMs`, `…/throttleMs`) and the refusal reason (`unconfirmed`, `duplicate`, `busy`, `no-confirm`, `emit-dropped` reasons). The `liveframe gen` digest shows an action's `confirm` and `irreversible` flags but not an event's `debounceMs` or `throttleMs`, so an agent wiring a rated event cannot see that its sends are delayed (F6). The MCP `set_state` tool sends no `intentId` or `confirmed`; it refuses actions and runs on a preview session without claims, so it skips H2a and H2b by design (spec §8 `:1277`). |
| 10. Docs and examples | Guides changed with their tasks: host (context, double submits, busy, timeout, the Q.2 promise contract, refusal reasons, the suite), renderer (confirm, events, queue, rates), formats, conformance ("Prove your intent endpoint"), security (the H2a order and an "Approval" bullet), migration-0.5 (five headings) and adopters-0.5 (LF-22, LF-23, LF-24, LF-42, LF-64). Gaps: `docs/security-checklist.md` rows 9 and 10 still describe 0.4.1 — "`handleIntent` cannot tell whether the user confirmed", `irreversible` as a gate, "nothing stops the same intent arriving twice" (F2); `docs/migration-0.5.md` does not say that under a claiming store, both reference stores included, every origin without `intentId` is refused, `setState` too (F3); `docs/preview.md` does not say that `session.intent` checks neither confirmation nor claims (F1). The design note's I.2 and its register table differ from what shipped (F4). |
| 11. Conformance | `storeSuite` gains `store_claim_intent_claims_once` and `store_claim_intent_is_scoped` (24 cases, 25 with `reopen`). `rendererBrowserSuite()` and `domRendererBrowserSuite()` gain four intent cases, with mutants that each fail one. `hostSuite()` is new: eight cases, three mutants. `conformance/hash/idempotency-keys.json` holds three vectors checked by two hashers. Corpus additions only; no existing case or hash vector changed. |
| 12. Reference hosts | Synapta's 0.4.0 evaluation is the source of LF-22, LF-23, LF-24, LF-42 and LF-64, each with a filled `docs/adopters-0.5.md` row. Approval tokens, the claim's backing store in a database and authorisation stay Synapta's (spec §14), behind `authorize` and `claimIntent`. The demo host passes `hostSuite()` but skips the unconfirmed and cross-session cases: it has no confirm-required action and one viewer (F7). The starter's `textField.onChange` declares no rate (F5). Clay is unaffected: no styling change. |

## Laws per addition

| Addition (task) | Laws | What a forged post can do | Rejection test that holds it |
|---|---|---|---|
| `intent-failed` (T2) | 4 | Nothing: an event the surface raises, no values. | `intent_failed_carries_no_values` (`surface-core.test.ts`) |
| `intentId`, `confirmed`; no-`confirm` refusal (T3) | 2, 4 | Set either field. Neither grants anything; a malformed value is refused. | `check_offered_rejects_a_malformed_intent_id_or_confirmed` (`offered.test.ts`), `emit_without_confirm_hook_refuses_a_confirm_required_action`, `confirmed_origin_is_marked_only_after_approval` (`surface-core.test.ts`) |
| H2a, confirmation on the host (T4) | 4 | Claim `confirmed: true`. It passes H2a; `authorize` still decides, with the context to check an app's approval token. | `unconfirmed_confirm_required_action_is_refused_before_authorize`, `action_that_needs_no_confirmation_ignores_the_flag` (`host-intent.test.ts`) |
| H2b, `Store.claimIntent` (T5) | 4 | Pick a fresh id. It still passes H2 and `authorize`; omitting the id under a claiming store is refused. | `same_intent_posted_twice_dispatches_once`, `concurrent_duplicates_dispatch_once`, `origin_without_intent_id_is_refused_when_the_store_claims` (`host-intent.test.ts`), `store_claim_intent_claims_once` (`storeSuite`) |
| H7a busy, `dispatchTimeoutMs` (T6) | 4 | Nothing: both read the host's own `actions` and options. | `action_with_a_pending_result_key_is_busy`, `invalid_dispatch_timeout_is_refused_before_anything_runs` (`host-intent.test.ts`) |
| `IntentContext`, `idempotencyKey` (T7) | 4 | Nothing: every field is read from `served`, never the post. | `authorize_and_dispatch_receive_the_context`, `idempotency_key_matches_its_vector` (`host-intent.test.ts`) |
| Emit queue (T8) | 2, 4 | Nothing new: a held emit is re-raised only from a newer accepted tree, and the host re-checks it under H2. | `held_emit_whose_offered_intent_changed_is_dropped`, `held_emit_whose_node_vanished_is_dropped_and_reported` (`surface-core.test.ts`) |
| `debounceMs`, `throttleMs` (T9) | 1, 2 | Nothing: catalog numbers the core reads. | `catalog_rejects_both_rates_or_a_rate_out_of_bounds` (`catalog.test.ts`), `delayed_send_is_confirmed_when_it_fires` (`surface-core.test.ts`) |
| Renderer intent cases (T10) | 4 | — | `renderer_suite_catches_an_emit_without_confirmation` (`conformance-renderer-browser.test.tsx`) and the DOM mutant table |
| `hostSuite()` (T11) | 4 | — | `host_suite_catches_a_host_that_skips_check_offered`, `host_suite_catches_a_host_that_dispatches_duplicates`, `host_suite_catches_a_host_that_serves_another_sessions_surface` (`conformance-host.test.ts`) |

## `docs/security.md` against rulings S1 and S2

Re-read against the source at `fee26f5`:

- **S1 (`confirm` is the gate, `irreversible` presentation only).** `security.md:67` names `confirm: true` as what H2a checks and does not mention `irreversible`. This matches `runAction` and spec §8 `:1294`. `security-checklist.md:9` still says "a `confirm` or `irreversible` action" (F2).
- **S2 (`confirmed` is a renderer claim).** `security.md:68` ("Approval") says anyone who can post can set the flag and that server-side approval belongs in `authorize`, with a one-time token. This matches the design and the host guide example. `security-checklist.md:9` still says `handleIntent` cannot tell whether the user confirmed, and row 10 still says nothing stops a duplicate (F2).
- **"What it does not do"** (`security.md:69`) still holds: `handleIntent` keeps no state between calls; the claim lives in the store.

## Code-quality sweep

- **CHANGELOG.** Every register entry of this plan has a CHANGELOG line. `IntentArgs` is described by its two lines ("A pending action refuses a second run", "`handleIntent` can bound a dispatch"); `HostSuiteOptions` and `HostCaseName` share the `hostSuite()` line.
- **Breaks.** Each `changed` entry names a heading in `docs/migration-0.5.md`, and each heading exists: "A confirm-required action needs `confirm`" (`createSurfaceCore`, `createRenderer`, `createDomRenderer`), "The host refuses an unconfirmed action" (`handleIntent`), "A pending action refuses a second run" (`IntentArgs`), "Emits are sent one at a time" (`SurfaceCoreOptions`), "The renderer suites need a queue fixture" (`BrowserFixtures` ×2). `handleIntent`'s entry cites Task 5, but no heading states the claim's refusal of an origin without `intentId` (F3).
- **Survey findings S1–S6.** S1–S5 are ruled in Task 1 and built in Tasks 3–6; S6 is closed by Task 10.
- **Departures recorded in task notes.** 22 random bytes, not 16 (T3); `IntentArgs` registered `changed`, not `widened` (T6); `SurfaceCoreOptions` carries T8's heading (T8); the `hostSuite` baseline case (T11). The design note still states the planned forms (F4).
- **Corpus and hashes.** No existing corpus file or hash vector changed.

## Emit-path work counts

`surface_core_work_per_arrival_and_event_is_unchanged` (`src/__tests__/surface-core-work.test.ts`) passes on both sides with the same expected counts; the file is unchanged by this plan.

| Step | freezes | mapGet | setHas | sets | weakMapGet | weakMapSet | weakSetHas |
|---|---|---|---|---|---|---|---|
| first arrival | 157 | 827 | 1,245 | 206 | 618 | 309 | 0 |
| next revision | 153 | 822 | 1,245 | 204 | 609 | 303 | 103 |
| same input | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| `setLocal` | 3 | 3 | 0 | 0 | 155 | 51 | 0 |
| confirmed action | 4 | 1 | 0 | 0 | 0 | 0 | 0 |

The id mint and the queue add no counted operation; the confirmed origin's freeze runs after the `await`, outside the measurement.

## `bench/host.bench.ts` before and after

Host: AMD Ryzen 9 PRO 7940HS, 16 logical CPUs, Bun 1.4.5. One run per side, base first, at load 18.7 and 19.6, so every wall-clock row is load-sensitive. Both runs exited 0 (all budgets met).

| Row | Before (`eefe876`) | After (`fee26f5`) |
|---|---|---|
| render pipeline overhead (gate 0.2 ms) | 0.0849 ms | 0.0878 ms |
| intent pipeline overhead (gate 0.2 ms) | 0.0390 ms | 0.0693 ms |
| intent, whole call | 0.2329 ms | 0.2861 ms |
| intent, unclaimed store (new) | — | 0.2016 ms |
| claim (new) | — | 0.0846 ms |
| idempotency key (new) | — | 0.0023 ms |
| HTTP `setState` CPU | 0.766 ms | 0.560 ms |
| `checkPackages` per package | 0.865 ms | 0.895 ms |
| `renderPlacement` uncached / verified, `memoryStore` | 24.84 / 9.30 ms | 25.52 / 9.25 ms |
| `loadPlacement` uncached / verified, `memoryStore` | 11.48 / 4.75 ms | 10.79 / 4.00 ms |

The intent overhead rise is the claim (H2b) and the context: the unclaimed row (0.2016 ms whole call) sits below the claimed one by about the claim's own row. The other rows moved both ways within the noise at load 19.

## Findings and dispositions

| ID | Finding | Disposition |
|---|---|---|
| F1 | `<Preview>` (`src/preview/react/preview.tsx`) has no `confirm` or `onEvent` prop. Since Task 3, a draft's confirm-required action raises nothing in a preview and the author is not told why (`emit-rejected`, `no-confirm`). `docs/preview.md` does not say that `session.intent` checks neither confirmation nor claims. | Executed in Task 11a. |
| F2 | `docs/security-checklist.md` rows "Server-side confirmation" and "Idempotency and double submits" describe 0.4.1: `irreversible` as a gate, "`handleIntent` cannot tell", "nothing stops the same intent arriving twice". | Executed in Task 11a; `docs/security.md`'s Intent bullet also names the claim and `busy`. |
| F3 | No migration text says that with a claiming store (both reference stores) `handleIntent` refuses every origin without `intentId`, `setState` included. A 0.4 client during a rolling upgrade, or a server that builds its own origins, breaks. | Executed in Task 11a: a paragraph and a checklist item under "The host refuses an unconfirmed action". |
| F4 | The design note's I.2 ("16 bytes") and its declaration table (`IntentArgs` `widened` twice, the break on `handleIntent`) differ from what shipped. | Executed in Task 11a: "As shipped" in the design note. |
| F5 | The starter's `textField.onChange` declares no rate, so a starter text field bound to `setState` still sends per keystroke. Adding one changes what existing starter widgets send. | Backlog P3: [Give the starter's text field a rate](../backlog.md#give-the-starters-text-field-a-rate). |
| F6 | The `liveframe gen` catalog digest does not show an event's `debounceMs` or `throttleMs`. | Backlog P4: [Show event rates in the catalog digest](../backlog.md#show-event-rates-in-the-catalog-digest). |
| F7 | The demo host has no confirm-required action and one viewer, so it skips two `hostSuite()` cases. | Backlog P4: [Show confirmation and a second viewer in the demo host](../backlog.md#show-confirmation-and-a-second-viewer-in-the-demo-host). |
| F8 | `/react` `<Surface>` and `/dom` `mount()` do not forward `emitQueue`, so an adapter always holds up to 16 emits. | Backlog P4: [Let `<Surface>` and `mount()` set `emitQueue`](../backlog.md#let-surface-and-mount-set-emitqueue). |

The owner approved every recommended disposition (execute F1–F4, backlog F5–F8) on 2026-11-27: "Approve all (Recommended)".

## Carried to later plans

- **Plan 045.** Its client transport's `onIntent` resolves after the answering frame reaches the surface (design Q.2). Its session store keeps `package` and `scope` on the served record for the context and key, and its `ServedStore` does not replace `Store.claimIntent`.
- **Plans 047 and 051.** Append their `hostSuite()` cases to the case list in `src/conformance/host.ts`, and their refusal reasons to `HostEvent`; the host guide already says a minor release may add a reason.
- **Plan 052.** Shortcuts and drops raise a node's own event, so they inherit the id, confirmation, the queue and the event's rate.
- **Plan 049.** Its acceptance map covers `conformance-host.test.ts` and `demo_host_passes_host_suite`; the quiet-host bench pass covers this plan's host rows.

## Verification

- Before Task 11a, at `fee26f5`: `bun run check` passed (build, gen:check, typecheck, lint, format; 2,356 pass, 6 skip, 0 fail, 1,168 s at load 15–20). `bun run demo:test` passed (91), and `bun run guide:test` passed.
- `surface_core_work_per_arrival_and_event_is_unchanged` passed on both sides; `bench/host.bench.ts` exited 0 on both sides (tables above). The full `bun run bench` was not run: this plan touches only the host and surface paths, and the other stages wait for plan 049's quiet-host pass.
- After Task 11a: the first `bun run check` failed lint (`noComponentHookFactories` in the new test), which was fixed. The second passed build, gen:check, typecheck, lint and format, with tests at 2,356 pass, 6 skip and 1 fail: `security_guide_citations_name_existing_tests`, because the checklist cited `concurrent_duplicates_dispatch_once`, which is declared with a store label. The citation now names `duplicate_returns_the_given_frame_and_actions`. `security-guide`, `docs-links`, `docs-wording`, `api-stability` (after `bun run build`), `migration-guide` and `preview-react` then passed.
