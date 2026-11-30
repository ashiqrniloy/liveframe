# Phase 7 Part AE: Intent Boundary

Depends on: plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md) Task 1 (the 0.5.0 scope decision, `register-0.5.0*.json` and `docs/migration-0.5.md`) and plan [041](041-Phase-7-Part-AB-Request-Scope-And-0-4-1-Security-Hardening.md) complete (LF-27 item 4 changes `refuseOffered`, which Tasks 4–6 also edit; LF-21 fixes what a `HostEvent` may carry). Followed by plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md) (LF-28's session serialises calls per placement; LF-62's transport helper drives the emit queue built here) and released by plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md). Source: [`requests/synapta-0.4.0-requests.md`](requests/synapta-0.4.0-requests.md) LF-22, LF-23, LF-24, LF-42 and LF-64, and the backlog entry "Report a thrown or rejected `onIntent` through `SurfaceEvent`".

## Objectives

- Approve one design for the intent boundary before any of it is built.
- Make a confirm-required action impossible to dispatch unconfirmed by accident, on the surface and on the host.
- Give every emit an identity, so a host can dispatch an intent exactly once and hand the operation an idempotency key.
- Tell `authorize` and `dispatch` which placement, package, node and event raised the intent.
- Stop dropping the second of two quick inputs, and let an event declare a rate.
- Let a host observe an `onIntent` that failed.
- Give an app a conformance suite for its own intent endpoint.

## Expected Outcome

- `plans/evidence/044-intent-boundary-design.md` and an approved decision log fix the origin fields, the store method, the key derivation, the context argument, the queue rules, the rate fields and the spec text for every item below.
- A surface mounted without `confirm` raises no host intent for a confirm-required action and reports why.
- `handleIntent` refuses a confirm-required action whose origin is not confirmed, before `authorize`.
- The same intent posted twice, in sequence or at once, dispatches once when the store implements `claimIntent`.
- An action whose result key is still pending is refused as `busy`; a dispatch past `dispatchTimeoutMs` is recorded `failed`.
- `authorize` and `dispatch` receive a third argument with the origin, placement, scope, package identity, result key and idempotency key.
- Two fast emits under latency both take effect; an emit whose node no longer offers the event is reported and not sent.
- A text field whose event declares `debounceMs` sends one intent per pause.
- `hostSuite()` passes on the demo host and fails on a host that skips `checkOffered`.

This plan implements the intent-boundary part of the proposed 0.5.0 work in roadmap Phase 7. It ships interfaces and reference behaviour only: authorisation, approval and the storage backend stay the app's (spec §14), and Task 1 restates that boundary instead of lifting it. The shapes written into Tasks 2–11 are the proposal Task 1 puts to the owner. If the decision changes a shape, the affected task's criteria, files and tests are amended before it starts. No version is bumped and nothing is published. Spec sections touched: §5 (events), §7.1 (capabilities), §7.4 (storage), §7.7 (host pipeline), §8 (interaction), §9 (wire format), §11 (renderer), §13 (conformance), §14 (non-goals, restated).

### What the survey found

The request's citations were opened and hold: `src/surface/core.ts:336` (no `confirm`, direct emit), `src/validate/offered.ts:34-35` (the revision is the only replay guard), `src/host/render.ts:251-254` (a skipped render returns `previous`, so the revision stays), `src/host/intent.ts:268-292` (`authorize` and `dispatch` get `(intent, viewer)`), `:295-319` (`admit` replaces a pending result key) and `docs/renderer.md:505-507`. Six points need a ruling in Task 1 before the work starts:

| # | Finding | Where |
|---|---|---|
| S1 | LF-22's acceptance says "irreversible". The spec makes `confirm` the gate and `irreversible` presentation only: "it does not force the renderer's confirmation hook" (§7.1, `docs/spec.md:714`; §8, `:1263`; §11, `:1507`). | Task 1, Tasks 3–4 |
| S2 | `origin.confirmed` is a claim made by the browser. It stops a renderer mounted without `confirm` and a transport that forgot the prompt. It is not proof to the host: a forged post can set it (law 4). | Task 1, Task 4 |
| S3 | Spec §7.7 H2 says a stale origin is "never rewritten to the latest", and `docs/renderer.md:505` tells a transport the same. LF-42's queue raises the held emit again from the new tree. | Task 1, Task 8 |
| S4 | The CI-checked globals table gives `/surface` no non-ECMAScript global and `/host` only `console` (`README.md:44-58`). Rate limiting and a dispatch timeout need timers; a strong intent id needs `crypto`. | Task 1, Tasks 3, 6, 9 |
| S5 | LF-23 says a duplicate "returns the recorded outcome". The proposed `claimIntent` records only that an id was claimed; the outcome is in the `actions` map the host already stores. A duplicate that arrives while the first is in flight has no outcome yet. | Task 1, Task 5 |
| S6 | `src/conformance/` has no confirmation case today; confirmation is tested only in `src/__tests__/fixtures/confirmation.tsx` and `react-intents.test.tsx`. | Task 10 |

## Rules for every task

1. **The four laws bound every design.** Nothing here gives a widget or a browser authority (law 4): `confirmed`, `intentId` and a queued emit are data the host re-checks, and `authorize` still decides. No addition lets a widget run code in the browser (law 1): `debounceMs` and `throttleMs` are numbers the core reads.
2. **Compatibility.** Every declaration change has an entry in `scripts/release/api/register-0.5.0.json`. A break (`changed` or `removed`) adds its heading to `docs/migration-0.5.md`, a CHANGELOG line and an adopter checklist in the same task.
3. **Format chores.** A format addition changes its TS type and JSON Schema together, adds corpus cases under `conformance/corpus/`, adds its rejections to the validator with a test each, and updates the generators in `src/sdk/gen.ts` where the form is authorable.
4. **Events carry no values.** A new `SurfaceEvent` or `HostEvent` holds ids, event names, reasons and `LiveframeError`s, never intent arguments, state or an intent id's payload beyond the id itself.
5. **No wall-clock assertion in `bun run check`.** Timing behaviour is tested with injected timers; budgets live in `bench/`.

## Handoffs from sibling plans

The sixteen plans of this family were drafted in parallel from one request document. These are the points the other plans' surveys raised that bear on this one. Settle each before the task it names starts. Where a sibling plan has changed since, its file wins and this list is amended.

- **Plan [041](041-Phase-7-Part-AB-Request-Scope-And-0-4-1-Security-Hardening.md)'s LF-27 fix to `refuseOffered` lands first.** Tasks 4 to 6 edit the same function.
- **Leave `hostSuite()` and the refusal reasons open to additions.** Plan [047](047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md) (LF-48) adds a renderer-delivered `navigate` intent and a case "a posted `navigate` is refused" (done in plan 047 Task 6: `host_refuses_a_posted_navigate`). Plan [051](051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md) (LF-49) adds a `verifyHandle` hook, a refusal reason `handle` and a forged-handle case. Task 11 structures the cases as a list a later plan appends to, and the host guide says a minor release may add a reason.
- **The missing-`confirm` refusal is a pattern others copy.** Plan 047 drops a `navigate` with a `SurfaceEvent` when no `onNavigate` is given, in the same way (done in plan 047 Task 6: `emit-rejected`, reason `no-navigate`). Name the event kind so it fits both.
- **State the `onIntent` promise contract in Task 8.** The emit queue is correct only if the promise settles after the answering frame is accepted. Plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md)'s client transport (LF-62) guarantees that; an app with its own transport must too.
- **Plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md) runs next and rebases on this plan's shapes.** It changes the `renderPlacement` and `handleIntent` result types, keeps `package: { id, version, hash }` and `scope` on the served record for Task 7's context and key, and relies on `Store.claimIntent` (on `Store`, not on the new `ServedStore`).
- **Shortcuts and drops raise a node's own event** (plan [052](052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md), LF-46 and LF-47), so they inherit the intent id, the confirmation rule, the queue and any `debounceMs` or `throttleMs`. Write Task 9 so the rate belongs to the event, not to the input that raised it.
- **Stored documents** (plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md), finding S2): this plan adds optional fields to the catalog format only (`debounceMs`, `throttleMs`). The origin and intents are not stored. Say so in Task 1's design.
- **Plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md)'s acceptance map** must cover `conformance-host.test.ts` and the `demo:test` case `demo_host_passes_host_suite`.

## Tasks

- [x] Task 1: Design the intent boundary and record the decision
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/044-intent-boundary-design.md` states, for each of LF-22, LF-23, LF-24, LF-42, LF-64 and the `onIntent` backlog entry: the problem for any app, the wire or API form, the validation rule, the limits, the law it touches and the spec text.
      - It rules on S1–S6. The proposal put to the owner:
        - S1: the gate is the action's resolved `confirm`. The owner chooses whether `irreversible: true` also implies it (a `changed` entry for spec §7.1, §8 and §11) or stays presentation only. Tasks 3 and 4 use the words "confirm-required" for whichever set is chosen.
        - S2: `confirmed` is documented as a renderer assertion. A host-minted, one-time confirmation token stays the app's (spec §14 "approval flows"), and the host guide shows where it plugs in (`authorize`, with Task 7's context).
        - S3: the surface core, never the host or a transport, may raise a held emit from a newer tree, and only when the same node offers an equal intent for the same event. H2's rule is unchanged.
        - S4: the core takes its id source and timers as options; `/react` and `/dom` supply the defaults. `/host` gains `setTimeout` and `clearTimeout` in the globals table only if `dispatchTimeoutMs` is approved.
        - S5: `claimIntent` answers whether it claimed. A duplicate returns the frame and `actions` the host passed in and raises `intent-refused` (`duplicate`).
      - It lists every declaration change with its register kind, and the migration headings Tasks 3 and 4 need.
      - The decision log is written with `create-decision-log` only after the owner approves. It restates spec §14: the library adds an identity, an interface and a refusal order; `authorize`, approval and the claim's storage remain the app's. A declined item names who owns the problem, and its task is closed as declined.
    - Performance: the design names the check each later task holds: the emit path's work counts in `surface_core_work_per_arrival_and_event_is_unchanged` (`src/__tests__/surface-core-work.test.ts`) and the host overhead in `bench/host.bench.ts` (0.2 ms).
    - Code Quality: one design note and one decision log. No shape is left "to be decided" for a later task.
    - Security: law 4. The design states, per addition, what a forged post can and cannot do, and the rejection test that holds it.
  - Approach:
    - Skills to Use:
      - `create-decision-log` — the boundary with spec §14 and the confirmation rule are project decisions.
      - `liveframe-execution` — routes to `references/formats.md`, `renderer.md` and `storage.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/surface/core.ts:321-453`, `src/host/intent.ts:52-345`, `src/validate/offered.ts:26-77`, `src/store/index.ts:14-30`.
    - Documentation Reviewed:
      - Spec §7.7 H1–H9 (`docs/spec.md:1163-1165`), §8 origin and confirmation (`:1242-1263`), §11 confirmation hook and observability (`:1488-1507`), §14.
      - `docs/host.md:250-262` ("What stays yours": concurrency, double submits); `docs/renderer.md:498-507`.
      - Plan 017 (LF-01 origin, LF-08 confirmation metadata) and plan 037 (`Store.putStateIf`), the precedents for an origin field and an optional store method.
    - Options Considered:
      - A host-minted confirmation challenge inside `handleIntent` (a second post carries a one-time token) — rejected as the default: it is an approval flow (spec §14), it needs storage and expiry, and Task 7's context lets an app build it in `authorize`.
      - Keep double submits wholly the host's (`docs/host.md:260`) — rejected: every host then builds the same claim, and the surface is the only place that can mint the id.
      - Rewrite a stale origin's revision on the host — rejected: it would accept an intent the current tree may not offer (spec §7.7 H2).
    - Chosen Approach:
      - One design before any code, as plans 029 and 037 did, with the six rulings above as its open questions.
    - API Notes and Examples:
      ```ts
      type IntentOrigin = {
        surfaceId: string; revision: number; nodeId: string; event: string;
        intentId?: string;   // minted per emit by the surface core
        confirmed?: true;    // set only after `confirm` resolved true
      };
      interface Store {
        claimIntent?(placementId: string, scope: string, intentId: string, revision: number): Promise<boolean>;
      }
      type IntentContext = {
        origin: IntentOrigin; placementId: string; scope: string;
        package: { id: string; version: string; hash: string };
        resultKey?: string; idempotencyKey?: string;
      };
      ```
    - Files to Create/Edit:
      - `plans/evidence/044-intent-boundary-design.md`: new.
      - `decision-logs/<date>-intent-boundary-for-0-5-0.md`: new, after approval.
      - This plan: amended tasks, if a ruling changes a shape.
  - Test Cases to Write:
    - n/a — design task.
  - Notes (executed 2026-11-26):
    - [Design note](evidence/044-intent-boundary-design.md) and [decision](../decision-logs/2026-11-26-0037-intent-boundary-for-0-5-0.md). The owner approved every proposed ruling. Rules `C.*`, `I.*`, `B.*`, `X.*`, `Q.*`, `R.*`, `F.*` and `S.*` in the note are the contract for Tasks 2–11.
      - S1: "confirm-required" means resolved `confirm: true`. `irreversible` stays presentation only, and §7.1, §8 and §11 keep their wording. Task 4's irreversible criterion uses `confirm`.
      - S2–S6 are ruled as proposed.
      - S4: the adapters mint ids with `crypto.getRandomValues` (base64url, 22 characters), not `crypto.randomUUID`, which browsers give only to secure contexts. A bare core uses `Math.random`.
      - `dispatchTimeoutMs` is approved: `/host` gains `setTimeout` and `clearTimeout` in the globals table. No `AbortSignal`; it went to `plans/backlog.md` ("Let an operation cancel at `dispatchTimeoutMs`").
      - Host refusal order: offered (H2), confirmed (H2a), claimed (H2b), H7 limit, busy (H7a), `admit` load, `authorize`, `dispatch`.
    - Nothing declined. No spec text changed in this task: Tasks 2–11 write the spec text the note gives.
    - Amended below: Task 3 (id sources), Task 5 (claim bound, order), Task 6 (no signal, the globals row, timeout details), Task 8 (queue option range), Task 9 (confirmation of a delayed send), Task 11 (suite options).
    - For plan 045: its helper's `onIntent` must resolve after the answering frame reaches the surface (design Q.2), not just when `send` resolves (plan 045, LF-62 task).
    - For Task 12: `createPreview().intent` and MCP `set_state` send no `intentId` or `confirmed` and skip H2a and H2b. That is correct for authoring; record it in the impact analysis.

- [x] Task 2: Report a thrown or rejected `onIntent` through `SurfaceEvent` (backlog)
  - Acceptance Criteria:
    - Functional:
      - `SurfaceEvent` gains `{ type: "intent-failed"; nodeId: string; event: string }`. The core raises it when `onIntent` throws synchronously or its promise rejects, on the direct path and the confirmed path (`src/surface/core.ts:336-343`, `:365-369`).
      - `emit` still never throws for a host failure and its promise never rejects.
      - With no `onEvent`, nothing is allocated.
      - Spec §11 "Observability" lists the event; the backlog entry is closed.
    - Performance: no added work on a successful emit; `surface_core_work_per_arrival_and_event_is_unchanged` holds its counts.
    - Code Quality: `settled()` (`src/surface/core.ts:219-225`) takes the notifier; no second containment path.
    - Security: the event carries the node id and event name only, never the intent or the error text (rule 4).
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`.
      - `surgical-patch` — one event, two call sites.
    - Library Documentation to Check Before Implementation:
      - none; read `src/surface/core.ts:215-225`, `:307-314`, `:327-372`.
    - Documentation Reviewed:
      - `plans/backlog.md` "Report a thrown or rejected `onIntent` through `SurfaceEvent`"; plan 033 Task 8 (D7); spec §11 (`docs/spec.md:1488`): the set of `type`s is open.
    - Options Considered:
      - Reject `emit`'s promise — rejected: a primitive's handler would see a host failure (plan 033 D7).
      - Carry the error's `name` — rejected: the surface event has no use for it and it is host text.
    - Chosen Approach:
      - One additive event raised where the failure is already contained. Task 8's queue reads the same signal.
    - API Notes and Examples:
      ```ts
      | { type: "intent-failed"; nodeId: string; event: string }
      ```
    - Files to Create/Edit:
      - `src/surface/core.ts`: the event type; `settled` and `raise`.
      - `src/__tests__/surface-core.test.ts`: tests.
      - `docs/spec.md` §11; `docs/renderer.md` (events table); `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `widened` `SurfaceEvent`.
      - `plans/backlog.md`: close the entry.
  - Test Cases to Write:
    - `on_intent_sync_throw_raises_intent_failed`: fails if the direct path swallows the throw silently.
    - `on_intent_rejection_raises_intent_failed_after_confirm`: fails if the confirmed path does not report.
    - `intent_failed_carries_no_values`: fails if the event holds the intent or an error message.
  - Notes (executed 2026-11-26):
    - `src/surface/core.ts`: `SurfaceEvent` gains `intent-failed` (`nodeId`, `event`). `settled(result, failed?)` takes the notifier. A new `hand(options, intent, origin)` is the one containment point for `onIntent`: it catches a synchronous throw and passes the notifier to `settled`. Both paths of `raise` call it. Before this, the confirmed path used its own `await`/`catch`; that path is gone. The notifier closure is built only when `onEvent` is set.
    - Tests in `surface-core.test.ts` "observability events": the three named cases plus `successful_intent_raises_no_event`. `no_allocation_without_onEvent` now also emits into a rejecting `onIntent` and lists `intent-failed`. `surface_core_work_per_arrival_and_event_is_unchanged` passes with its counts unchanged.
    - Spec §11 "Observability", the `docs/renderer.md` events table, a CHANGELOG "Added" line and a `widened` `./surface` `SurfaceEvent` entry in `register-0.5.0.json` are updated. The backlog entry is marked done.
    - The register entry's `hostAction` is `"None."`: `register_host_actions_appear_in_adopter_notes` requires every other value to appear in `docs/adopters-0.5.md`, and an added event type asks nothing of a host. Under full-suite load, the browser tests in `packages/starter/src/__tests__/controls-browser.test.ts` (`stray_radio_is_contained`) failed once and passed on a rerun.
    - For Task 8: the queue can treat the `hand` promise settling as the end of the in-flight period. A rejection already resolves it, so no second signal is needed.

- [x] Task 3: Give every emit an identity, and refuse a confirm-required emit that no one can confirm (LF-22, LF-23)
  - Acceptance Criteria:
    - Functional:
      - The origin `emit` hands to `onIntent` carries `intentId`: a fresh id per emit, 16 to 64 characters of `[A-Za-z0-9_-]`, from `SurfaceCoreOptions.intentId?: () => string`. `/react` and `/dom` default to 16 bytes of `crypto.getRandomValues`, base64url (22 characters); a bare core defaults to 22 characters from `Math.random`, documented as not unpredictable (S4, design I.2).
      - When the node's event is confirm-required and no `confirm` is supplied, `emit` raises nothing and reports `{ type: "emit-rejected", nodeId, event, reason: "no-confirm" }`. Compound `local` writes are not applied.
      - After `confirm` resolved true, the origin carries `confirmed: true`. A direct emit of an action that is not confirm-required carries no `confirmed`.
      - `checkOffered` accepts the two optional fields and rejects a malformed one: `invalid-prop` at `/origin/intentId` or `/origin/confirmed`. An origin without them still passes, so `createPreview().intent` (`src/preview/session.ts:208`) and the MCP `set_state` tool keep working.
      - Spec §8 and §9 define the fields; §11 replaces "Without the hook, emission is unchanged" with the refusal.
    - Performance: one id per emit; the work-count test's event counts change only by that one call, and the test records the new count.
    - Code Quality: the origin is still built in one place (`src/surface/core.ts:439-444`) and frozen; `raise` adds `confirmed` by building the confirmed origin, not by mutating.
    - Security: law 4. A surface with no `confirm` cannot emit a confirm-required action (LF-22 acceptance). The fields grant nothing: Task 4 and Task 5 state what the host does with them.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`, `references/formats.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/surface/core.ts:327-372`, `:417-448`, `src/react/renderer.tsx:295-330`, `src/dom/renderer.ts:110-125`, `src/formats/tree.ts:58-64`.
    - Documentation Reviewed:
      - Spec §11 (`docs/spec.md:1497`, `:1507`); Task 1's rulings S1 and S4; `README.md:44-58` (the globals table, checked by `src/__tests__/portability.test.ts`).
    - Options Considered:
      - Warn and emit when `confirm` is missing — rejected: the action still dispatches with no prompt, which is the defect.
      - Fail `createRenderer` at startup when the capabilities hold a confirm-required action and no `confirm` — rejected: `confirm` is a per-surface prop read when used (`src/surface/core.ts:112-116`).
      - Use `crypto.randomUUID()` inside the core — rejected (Task 1, S4): the core is host-API-free, and browsers give `randomUUID` only to secure contexts.
    - Chosen Approach:
      - Mint in the core through an injectable source; refuse at the one branch that skips confirmation today.
    - API Notes and Examples:
      ```ts
      createSurfaceCore({ catalog, validator, onIntent, intentId: myIdSource }); // adapters pass a getRandomValues source
      // onEvent: { type: "emit-rejected", nodeId, event: "onPress", reason: "no-confirm" }
      ```
    - Files to Create/Edit:
      - `src/formats/tree.ts`: `IntentOrigin` fields.
      - `src/surface/core.ts`: options, the mint, the refusal, the confirmed origin; `emit-rejected` reason.
      - `src/react/renderer.tsx`, `src/dom/renderer.ts`: default id source.
      - `src/validate/offered.ts`: shape check of the two fields.
      - `src/__tests__/surface-core.test.ts`, `react-intents.test.tsx`, `offered.test.ts`, `fixtures/confirmation.tsx`: tests and fixtures that mount without `confirm`.
      - `examples/demo-host/`, `proof/host/`: pass `confirm` wherever a confirm-required action is offered (tentative — only if the survey in this task finds one).
      - `docs/spec.md` §8, §9, §11; `docs/renderer.md`; `docs/migration-0.5.md` ("A confirm-required action needs `confirm`"); `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `widened` `IntentOrigin`, `SurfaceCoreOptions`, `SurfaceEvent`; `changed` for the emission behaviour.
  - Test Cases to Write:
    - `emit_without_confirm_hook_refuses_a_confirm_required_action`: fails if `onIntent` is called.
    - `refused_emit_applies_no_local_write`: fails if a compound `local` write lands.
    - `confirmed_origin_is_marked_only_after_approval`: fails if a cancelled or direct emit carries `confirmed`.
    - `each_emit_has_a_fresh_intent_id`: fails if two emits share an id or the id leaves the grammar.
    - `check_offered_rejects_a_malformed_intent_id_or_confirmed`: fails if `confirmed: "yes"` or a 2,000-character id passes.
    - `origin_without_identity_still_passes_check_offered`: fails if the preview session's partial origin is refused.
  - Notes (executed 2026-11-26):
    - `src/formats/tree.ts`: `IntentOrigin` gains `intentId?` and `confirmed?: true`. `src/surface/core.ts`: `SurfaceCoreOptions.intentId?: () => string`, read when used. The one origin built in `emit` now carries the minted id. `raise` hands an approved intent `Object.freeze({ ...origin, confirmed: true })`. In `emit`, a confirm-required event on a core with no `confirm` returns before `writeLocal` and reports `emit-rejected` (`no-confirm`). The deferral flag for compound writes is now just `meta.confirm`.
    - Id sources: `intentIdFrom(bytes)` (internal to `core.ts`, not exported from `/surface`) maps each of 22 bytes' low six bits to the base64url alphabet. The core's default feeds it `Math.random`. A new `src/dom/intent-id.ts` `randomIntentId` feeds it `crypto.getRandomValues(new Uint8Array(22))`, and both `/dom` and `/react` pass it. This departs from design I.2's "16 bytes, base64url": the output has the same grammar and length (22 characters) with 132 bits instead of 128, and no bit packing. The `/dom` file-list guard in `dom.test.ts` lists the new file.
    - `checkOffered` checks both fields' shape right after the revision checks, before the tree walk. The surface, revision and identity checks moved into one helper, `checkOrigin`, because the lint's cognitive-complexity limit (25) left no room in `checkOffered`. Spec §11's "Observability" paragraph was split in two to stay under the 160-word paragraph limit.
    - Tests: the six named cases (four in `surface-core.test.ts`, two in `offered.test.ts`), plus `browser_adapters_mint_intent_ids_from_get_random_values` (`dom.test.ts`) and `dom_refuses_a_confirm_required_action_without_confirm_and_mints_intent_ids` (`dom-browser.test.ts`; `fixtures/dom-client.ts` gains `emit`, `origins` and a `confirming` validator). In `react-browser.test.tsx`, the "disabled" outcome now expects no emission, and the approved origin is checked for `confirmed` and a fresh `intentId`. Six tests that compared whole origins with `toEqual` now match `intentId` by pattern. `fixtures/confirmation.tsx` needed no change.
    - Work counts: `surface_core_work_per_arrival_and_event_is_unchanged` passes with its counts unchanged, so no new count was recorded. The mint is not a counted operation, and the confirmed origin's freeze runs after the `await`, outside the synchronous measurement.
    - Survey: `examples/demo-host`, `proof/host` and the starter offer no `confirm: true` action, and both hosts forward the origin object whole. No change there.
    - Spec §8 (origin fields, grammar, the claim-not-proof sentence, the `checkOffered` pointers), §9 (the origin travels with the intent and is never stored) and §11 (the refusal replaces "Without the hook, emission is unchanged"; `emit-rejected` reasons; the `intentId` on `onIntent`'s origin). Also updated: `docs/renderer.md`, the `docs/migration-0.5.md` heading "A confirm-required action needs `confirm`", the LF-22 and LF-23 rows in `docs/adopters-0.5.md`, and CHANGELOG "Changed" and "Added".
    - Register: `widened` `.` and `./preview` `IntentOrigin` (the preview subpath re-exports it, so the API diff needs both), `widened` `./surface` `SurfaceCoreOptions`, the existing `SurfaceEvent` entry extended (task "044 T2, 044 T3"), and `changed` `createSurfaceCore`, `createRenderer` and `createDomRenderer`, each with a behaviour test and the migration heading.
    - For Task 4: the confirmed origin is the only path that sets `confirmed`, so a host-side test can post the origin a confirmed `emit` produced. For Task 10: the DOM fixture's `emit`/`origins` hooks may be reused.

- [x] Task 4: Refuse an unconfirmed confirm-required action on the host (LF-22)
  - Acceptance Criteria:
    - Functional:
      - After `checkOffered` and before `authorize`, `handleIntent` refuses an action that is confirm-required in the install's capabilities when `origin.confirmed !== true`. Nothing is authorised or dispatched.
      - The refusal raises `intent-refused` with reason `unconfirmed`, records the action `refused` (reason `"Not confirmed"`) under the key the tree offered, and re-renders, as an action that fails the offered check does today.
      - A posted intent for a `confirm: true` action without `confirmed` is refused before `authorize` (LF-22 acceptance, read with Task 1's S1 ruling: `irreversible` alone is not confirm-required, and a test proves an `irreversible`-only action is not refused).
      - `docs/host.md` and `docs/security.md` say what `confirmed` proves and what it does not (S2), and show a host-minted token checked in `authorize`.
      - Spec §7.7 gains the step between H2 and H4; §8 "Confirmation is UI, authorisation is the host's" is restated.
    - Performance: one map lookup per action; `bench/host.bench.ts` overhead stays within 0.2 ms.
    - Code Quality: the action's flags come from the validator's compiled facts (`actionFacts`, `src/validate/compile.ts:142`), the source the surface already reads; no second parse of the capabilities.
    - Security: law 4. The order is fixed: offered check, confirmation check, `authorize`, `dispatch`. A spy proves `authorize` and `dispatch` were not called.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md` (host pipeline).
    - Library Documentation to Check Before Implementation:
      - none; read `src/host/intent.ts:167-179`, `:295-343`, `src/validate/compile.ts:104-142`.
    - Documentation Reviewed:
      - Spec §7.7 H2–H4; `src/host/types.ts:95-100` (`intent-refused` reasons); plan 041's LF-27 item 4 (a refusal must not overwrite an existing entry for an intent the tree did not offer).
    - Options Considered:
      - Leave it to `authorize` — rejected: every host re-implements the same check, and a host that forgets it dispatches unconfirmed.
      - An opt-out flag for hosts with 0.4 clients — rejected unless the owner asks: a host and its client upgrade together, and the migration entry says so.
    - Chosen Approach:
      - One refusal in `runAction` before `authorized`, reusing `finishRefusal`.
    - API Notes and Examples:
      ```ts
      // HostEvent: { type: "intent-refused", placementId, reason: "unconfirmed" }
      // actions[resultKey] = { status: "refused", action: "tasks.delete", reason: "Not confirmed" }
      ```
    - Files to Create/Edit:
      - `src/host/intent.ts`: the check; `Reason` gains `unconfirmed`.
      - `src/host/types.ts`: `HostEvent` reason.
      - `src/__tests__/host-intent.test.ts`, `host-guide.test.ts`: tests; guide examples post `confirmed`.
      - `examples/demo-host/server.ts`, `client.tsx`: carry the origin unchanged (verify, tentative).
      - `docs/spec.md` §7.7, §8; `docs/host.md`; `docs/security.md`; `docs/migration-0.5.md` ("The host refuses an unconfirmed action"); `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `widened` `HostEvent`; `changed` for the refusal.
  - Test Cases to Write:
    - `unconfirmed_confirm_required_action_is_refused_before_authorize`: fails if the `authorize` spy is called.
    - `confirmed_action_reaches_authorize`: fails if a confirmed origin is refused.
    - `action_that_needs_no_confirmation_ignores_the_flag`: fails if an ordinary action is refused for lacking `confirmed`.
    - `unconfirmed_refusal_is_recorded_under_the_offered_key`: fails if a posted `resultKey` chooses the slot.
  - Notes (executed 2026-11-26):
    - H2a checks the served validator's compiled action flags after `checkOffered` and before admission, authorization or dispatch. The refusal records `"Not confirmed"` under the matched result key and re-renders. It preserves an existing status and frame, as the offered-check refusal does. With all 64 slots pending and no existing status for the key, it reports `unconfirmed` and returns `limit-exceeded` at `/actions`.
    - The host tests cover both callbacks, a confirmed action, an irreversible-only action, a forged result key, and an existing pending status. The compiled host-guide example passes a host-issued approval token into `authorize`. The demo client and server already forward the whole origin.
    - Updated spec §7.7 and §8, the host and security guides, the migration and adopter notes, CHANGELOG, and the release register for `HostEvent` and `handleIntent`.
    - `bun run check --retry=2` passed (2,292 passed, six skipped). One CSS test passed on its second attempt. The focused host, offered and API tests and `bun run demo:test` passed. `bench/host.bench.ts` measured intent overhead below 0.2 ms before and after the change. The separate render overhead exceeded 0.2 ms on both runs (0.242 ms before, 0.290 ms after).

- [x] Task 5: Dispatch an intent exactly once with `Store.claimIntent` (LF-23)
  - Acceptance Criteria:
    - Functional:
      - `Store` gains optional `claimIntent(placementId, scope, intentId, revision): Promise<boolean>`: true for the first claim of an id within one placement and scope, false afterwards, atomic within that placement and scope. A store may drop claims made at a revision below the newest one it has seen, because `checkOffered` already refuses those origins, and may keep at most the newest 1,024 per placement and scope. `memoryStore` and `fileStore` do both (design I.5). The library guarantees at most one dispatch per id; the guide says exactly-once effects need the operation to honour the idempotency key (design I.7).
      - When the store has the method, `handleIntent` claims after the offered and confirmation checks and before the H7 limit check, the busy check (Task 6) and `authorize`, for `action` and `setState`, so a concurrent duplicate is reported `duplicate`, not `busy`. An origin with no `intentId` is refused (`invalid-prop` at `/origin/intentId`), so the guard cannot be skipped by omitting the id.
      - A duplicate returns `{ ok: true, value: { served, actions } }` as passed in, raises `intent-refused` (`duplicate`), and authorises, writes and dispatches nothing.
      - The same intent posted twice, in sequence and concurrently, dispatches once under `memoryStore` and `fileStore` (LF-23 acceptance).
      - A store without `claimIntent` behaves as today, and `docs/host.md` says so (LF-23 acceptance).
      - `storeSuite` covers `claimIntent`: first claim, repeat, another scope, another placement, concurrent claims. A store without the method passes unchanged.
      - Spec §7.4 defines the method; §7.7 gains the step; a confirmation is one-time because its intent id is (LF-22 proposal).
    - Performance: one store round trip per intent when the method exists; none otherwise. `bench/host.bench.ts` records the row.
    - Code Quality: the method follows `putStateIf` (`src/store/index.ts:23-27`): optional, one sentence of contract, one implementation per reference store. `fileStore` keeps its one-writer assumption (`src/store/fs/index.ts:76`).
    - Security: law 4. The claim is scoped by placement and scope, so one scope cannot consume another's ids; the suite proves it.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/store/memory.ts:60-75`, `src/store/fs/index.ts:130-150`, `src/conformance/store.ts:104-120`.
    - Documentation Reviewed:
      - Plan 037 Task 6 (`putStateIf`); spec §7.4; `docs/host.md:250-262`; Task 1's ruling S5.
    - Options Considered:
      - Keep claims in the `actions` map — rejected: the map is passed in by value, so two concurrent calls both see the id unclaimed.
      - Store the outcome with the claim — rejected as the default (S5): the host already stores `actions`, and a second copy can disagree with it.
      - Claim after `authorize` — rejected: two concurrent posts would both authorise, and a policy with side effects would run twice.
    - Chosen Approach:
      - An atomic set-if-absent per placement and scope, pruned by revision.
    - API Notes and Examples:
      ```ts
      if (store.claimIntent && !(await store.claimIntent(placementId, scope, origin.intentId, served.revision)))
        return duplicate(run); // served and actions unchanged; nothing dispatched
      ```
    - Files to Create/Edit:
      - `src/store/index.ts`: the method.
      - `src/store/memory.ts`, `src/store/fs/index.ts`: implementations.
      - `src/host/intent.ts`: the claim; `Reason` gains `duplicate`. `src/host/types.ts`: `HostEvent` reason.
      - `src/conformance/store.ts`: cases.
      - `src/__tests__/host-intent.test.ts`, `conformance-store.test.ts` (a store that always answers true must fail the suite).
      - `examples/demo-host/`: no change expected; `fileStore` gains the method (verify).
      - `docs/spec.md` §7.4, §7.7; `docs/host.md` ("Double submits" rewritten); `docs/conformance.md`; `docs/adopters-0.5.md`; `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `added` `Store.claimIntent`; `widened` `HostEvent`.
  - Test Cases to Write:
    - `same_intent_posted_twice_dispatches_once`: fails if the dispatch spy counts two, under each reference store.
    - `concurrent_duplicates_dispatch_once`: two `handleIntent` calls started together; fails on two dispatches.
    - `duplicate_returns_the_given_frame_and_actions`: fails if a duplicate re-renders or changes `actions`.
    - `origin_without_intent_id_is_refused_when_the_store_claims`: fails if the guard is skippable.
    - `store_without_claim_intent_behaves_as_before`: fails if a store lacking the method changes any outcome.
    - `store_suite_catches_a_claim_that_is_not_scoped`: fails if a claim in one scope blocks another.
  - Notes (executed 2026-11-26):
    - `Store.claimIntent?` (`src/store/index.ts`) carries design I.5's contract. One pure helper, `claim(claims, intentId, revision)` in a new internal `src/store/claims.ts`, holds the rule both reference stores share: a newer revision starts a fresh list, an older one is refused, a repeat is refused, and the list keeps the newest 1,024, oldest first out. `memoryStore` keeps claims in a map beside state, with no await between check and write. `fileStore` writes `claims/<id>.json` (scope `""`) or `claims/<id>/<scope>.json` as `{ revision, ids }`, through the same in-process queue as `putStateIf`. `deletePlacement` removes claims in both stores.
    - A claim at a revision older than the newest one seen is refused, not accepted. Its earlier claim may have been pruned, and refusing keeps the at-most-once guarantee. This cannot refuse a real first claim: H2 already requires `origin.revision === served.revision`, and the host passes `served.revision`.
    - `src/host/intent.ts`: `claimed(run)` is H2b. It runs after H2a in `runAction`, before the H7 limit, and first in `applyState`, before `authorize`. An origin without `intentId` goes through `refuseOffered` with `invalid-prop` at `/origin/intentId`, so it is treated like a malformed id: an action is recorded `refused` ("Not accepted") under the offered key with reason `not-offered`, and a `setState` returns the error. A duplicate raises `intent-refused` (`duplicate`) and returns the `served` and `actions` it was given, with no store read and no render. `HostEvent` gains `duplicate`.
    - `bun run check` passed (2,308 passed, six skipped).
    - Tests: the six named cases. `same_intent_posted_twice_dispatches_once` and `concurrent_duplicates_dispatch_once` run under both `memoryStore` and `fileStore`, and the sequential case also covers `setState`. Also `claims_keep_the_newest_revision_and_at_most_1024` (`store-memory.test.ts`) and `file_store_claims_survive_reopen_and_deletion_clears_them` (`store-file.test.ts`). `storeSuite` gains `store_claim_intent_claims_once` (first claim, repeat, eight concurrent claims) and `store_claim_intent_is_scoped` (scope, placement, the invalid-scope rejection). The suite now has 24 cases. The host-intent fixture's `originOf` mints a fresh `intentId` per call, as a surface does, so the existing tests run unchanged under a claiming store.
    - `bench/host.bench.ts`: both intent posts (the action loop and the HTTP `setState` loop) now carry a fresh `intentId`, because a claiming store refuses an origin without one. There is a new row, `host_intent_claim_ms`: the same post against the store with `claimIntent` removed. Measured: claim 0.047 ms, intent pipeline overhead 0.041 ms (budget 0.2 ms). The bench still fails later, at the section near line 368 (`invalid-children`). It fails the same way with this task's changes stashed, so the failure predates this task. It is not fixed here.
    - Docs: spec §7.4 (the method in the interface, its contract paragraph, the `fileStore` claim layout, `deletePlacement` removing claims), §7.7 (the H2b step, at most once, "A confirmation is one-time because its intent id is", and "Repeats" now conditional). Also `docs/host.md` ("Double submits" rewritten; the `duplicate` reason), `docs/conformance.md`, the LF-23 row in `docs/adopters-0.5.md`, and a CHANGELOG "Added" line. Register: `widened` `./store` `Store` (hostAction "None.", following plan 037's `putStateIf` entry). The `HostEvent` and `handleIntent` entries are extended to "044 T4, 044 T5".
    - Fixtures that post origins with no `intentId` to a reference store now mint one. `host-guide.test.ts` mints one per origin, and a counter in the coordinate helper gives each call its own. In the demo host, `examples/demo-host/tests/host.ts` `api.intent` adds a fresh id unless the test names one, as the browser client does. `demo:test` passed (81 tests). The `storeSuite` case counts in `exports.test.ts` and `conformance-store.test.ts` changed to 24, and to 25 with `reopen`. In the first full run, `pack-check.test.ts` `cli_prints_report` failed once under load and passed when rerun alone.
    - For Task 6: the busy check goes after `claimed` and the H7 limit in `runAction`. For Task 11: `hostSuite`'s duplicate case can reuse `referenceStores` from `host-intent.test.ts`. For Task 12: a custom `Store` that spreads a reference store (as test fixtures do) now inherits `claimIntent`, and its posts then need an `intentId`.

- [x] Task 6: Refuse an action whose result key is pending, and bound a dispatch (LF-23)
  - Acceptance Criteria:
    - Functional:
      - An action whose result key holds a `pending` entry in the `actions` passed in is refused with reason `busy` before `authorize`. The pending entry is left as it is; nothing is dispatched.
      - `handleIntent` takes `dispatchTimeoutMs?: number`, a positive integer up to 2,147,483,647; another value is `invalid-prop` at `/dispatchTimeoutMs` before H1. A dispatch that has not settled by then is recorded `failed` (reason `"The action timed out"`), raises `action-failed` with `error: "TimeoutError"`, and the call re-renders and returns. The timer is cleared when `dispatch` settles first. A late result is ignored.
      - No `AbortSignal` (Task 1, declined to the backlog): the guide says the operation keeps running and must be idempotent, and points at Task 7's idempotency key.
      - Without the option, no timer is created and behaviour is as today. The `host` row of the `README.md` globals table becomes `setTimeout`, `clearTimeout`, `console` (approved in Task 1).
      - The busy check runs after the H7 limit check and before the `admit` load (design B.1).
      - Spec §7.7 H6–H7 state both rules.
    - Performance: no timer is created without the option; `bench/host.bench.ts` overhead holds.
    - Code Quality: the pending check is one read in `runAction` before `admit` (`src/host/intent.ts:296-298`); the timeout is one race in `dispatched`.
    - Security: law 4. `busy` is decided from the host's own `actions`, never from the posted intent. A timed-out action is never reported `ok`.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/host/intent.ts:57-66`, `:277-319`.
    - Documentation Reviewed:
      - Spec §7.7 H5–H7; `docs/host.md:196` ("Add your own timeout around `dispatch`"); `README.md:44-58`.
    - Options Considered:
      - Queue the second action behind the pending one — rejected: the pipeline is stateless and holds nothing between calls.
      - Always apply a default timeout — rejected: it changes every host's outcome and adds a global to `/host` for hosts that never asked.
    - Chosen Approach:
      - Refuse on the host's own record; make the bound an option.
    - API Notes and Examples:
      ```ts
      await handleIntent({ ...host, served, origin, intent, viewer, context, actions, authorize, dispatch, dispatchTimeoutMs: 30_000 });
      // HostEvent: { type: "intent-refused", placementId, reason: "busy" }
      ```
    - Files to Create/Edit:
      - `src/host/intent.ts`: both rules; `Reason` gains `busy`. `src/host/types.ts`: `HostEvent` reason.
      - `src/__tests__/host-intent.test.ts`: tests with an injected clock.
      - `README.md` globals table and `src/__tests__/portability.test.ts` data: `setTimeout`, `clearTimeout` on the `host` row.
      - `docs/spec.md` §7.7; `docs/host.md`; `docs/migration-0.5.md` ("A pending action refuses a second run"); `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `widened` `IntentArgs`, `HostEvent`; `changed` for the `busy` refusal.
  - Test Cases to Write:
    - `action_with_a_pending_result_key_is_busy`: fails if `dispatch` runs or the pending entry is replaced.
    - `dispatch_past_the_timeout_is_recorded_failed`: fails if the call waits for ever or records `ok`.
    - `late_result_after_a_timeout_is_ignored`: fails if the status flips after the call returned.
    - `no_timeout_option_creates_no_timer`: fails if a timer is set without the option.
  - Notes (executed 2026-11-26):
    - `src/host/intent.ts`: H7a in `runAction`, after `claimed` and the H7 limit, before the `admit` load. The check is one `Object.hasOwn` read of the `actions` passed in. A pending key raises `intent-refused` (`busy`) and returns `served` and `actions` as given, with no render. A settled entry under the key does not block a new run. `dispatched` races `dispatch` against `setTimeout(…, dispatchTimeoutMs)` only when the option is given, and clears the timer in `finally`. A timeout records `failed` (`"The action timed out"`) and raises `action-failed` with `error: "TimeoutError"`. A late result has nothing to write to, because the call has already returned; the race handles a late rejection. `handleIntent` refuses a value that is not an integer from 1 to 2,147,483,647 as `invalid-prop` at `/dispatchTimeoutMs`, before H1, with no event. `HostEvent` gains `busy`. The `IntentArgs.dispatch` doc no longer says "wrap it with your own timeout".
    - Register: each name takes one entry (`compareApiSurface` matches the first), and the `handleIntent` entry already names T4's migration heading. So the `busy` break is registered as `changed` `IntentArgs`, whose declaration changed anyway. That entry covers `busy` and `dispatchTimeoutMs`, names "A pending action refuses a second run", and cites `action_with_a_pending_result_key_is_busy` as evidence. The design table listed `IntentArgs` as `widened` with the break on `handleIntent`; this departs from it. `HostEvent` is extended to "044 T4, 044 T5, 044 T6".
    - Tests: the four named cases, plus `invalid_dispatch_timeout_is_refused_before_anything_runs`. Timer tests swap `globalThis.setTimeout` and `clearTimeout` for a fake clock and restore them, so nothing depends on wall time.
    - Globals: the `host` row in `README.md`, the spec §13 table and `portability.test.ts` is now `setTimeout`, `clearTimeout`, `console`.
    - Docs: spec §7.7 has a new bullet "Steps (`handleIntent`), busy and timeout" (H7a, the H6 bound). It is a separate bullet because the action bullet exceeded the paragraph limit. The §7.7 Events list also gains `duplicate`, which Task 5 missed, and `busy`. Also updated: the host guide (two new bullets, the "wrap your own timeout" line replaced, the event reasons), the migration guide ("A pending action refuses a second run"), the LF-23 row in `docs/adopters-0.5.md`, and CHANGELOG (one Changed and one Added entry).
    - `bun run check` passed (2,313 passed, six skipped). In an earlier run, cut off at 600 s while other local servers were running, some Playwright and fixture tests failed with "browser has been closed"; they pass in this run.
    - For Task 7: the timeout race in `dispatched` is where the context argument reaches `dispatch`. For Task 11: `hostSuite` can reuse the busy case, which needs only a pending `actions` map.

- [x] Task 7: Hand `authorize` and `dispatch` the intent's context and an idempotency key (LF-24, LF-23)
  - Acceptance Criteria:
    - Functional:
      - Both callbacks receive a third, frozen argument `{ origin, placementId, scope, package: { id, version, hash }, resultKey?, idempotencyKey? }`. `resultKey` is present for an action. `idempotencyKey` is present when the origin has an `intentId`.
      - The key is the lowercase hex SHA-256 of the canonical JSON of `[placementId, scope, package.hash, origin.nodeId, origin.event, origin.intentId]`. It holds no viewer identity and no arguments: the app adds its own subject if its policy needs one.
      - Two-argument callbacks still work and still type-check (LF-24 acceptance). The host guide's example uses the context (LF-24 acceptance).
      - A hash vector for the key joins `conformance/hash/`.
    - Performance: one digest of six short strings per dispatched intent, computed after the checks; `bench/host.bench.ts` records the row.
    - Code Quality: the digest is `src/pack/hash.ts`'s existing canonical hasher; the context is built once per call in `begin` (`src/host/intent.ts:120-162`).
    - Security: law 4. The context is read from the host's own `served` record and the checked origin, never from the posted intent. It is information for the policy, not a grant.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md`.
      - `typescript-advanced-types` — the callback types stay assignable from two-argument functions.
    - Library Documentation to Check Before Implementation:
      - none; read `src/host/intent.ts:21-37`, `:268-292`, `src/host/types.ts:45-58`, `src/pack/hash.ts`.
    - Documentation Reviewed:
      - Spec §7.7 H4, H6; `docs/host.md` "Handle an intent"; LF-19 in plan 043 (the package hash a placement may pin is the one in this context).
    - Options Considered:
      - Put the fields on the intent — rejected: the intent is the widget's offer; mixing host facts into it blurs what `checkOffered` compared.
      - Include the viewer in the key — rejected: `viewer` is opaque to the library (`src/host/intent.ts:26`).
    - Chosen Approach:
      - An additive third argument, built by the pipeline.
    - API Notes and Examples:
      ```ts
      authorize: (intent, viewer, { package: pkg, origin }) => policy.allows(viewer, intent, pkg.hash, origin.nodeId),
      dispatch: (intent, viewer, { idempotencyKey }) => api.run(intent, { as: viewer, idempotencyKey }),
      ```
    - Files to Create/Edit:
      - `src/host/intent.ts`: `IntentContext`, the key, both call sites. `src/host/index.ts`: export the type.
      - `conformance/hash/`: one vector file; `src/__tests__/` hash-vector test.
      - `src/__tests__/host-intent.test.ts`, `host-guide.test.ts`: tests.
      - `examples/demo-host/server.ts`: `dispatcher` reads the context.
      - `docs/spec.md` §7.7; `docs/host.md`; `docs/adopters-0.5.md`; `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `added` `IntentContext`; `widened` `IntentArgs`.
  - Test Cases to Write:
    - `authorize_and_dispatch_receive_the_context`: fails if a field is missing or taken from the posted intent.
    - `two_argument_callbacks_still_work`: a type-level and a runtime case.
    - `idempotency_key_is_stable_for_one_intent_and_differs_per_emit`: fails if a retry of one intent id gets a new key.
    - `idempotency_key_matches_its_vector`: fails if the derivation changes.
  - Notes (executed 2026-11-26):
    - `src/host/intent.ts`: `IntentContext` and an internal `idempotencyKey(placementId, scope, hash, origin)` (`digest` of the six-string array). `begin` gives `Run` a `context(resultKey?)` that builds one frozen object on first use (after the offered, confirmation and claim checks) and returns the same object to `authorize` and `dispatch`; `origin` and `package` are frozen copies from the checked origin and `served.package`. `authorized` takes the `Run`, and `dispatched` takes the offered key. `IntentContext` is exported from `/host`.
    - `conformance/hash/idempotency-keys.json`: three vectors. `hash_vectors_match` checks them through `canonicalJson` plus `sha256`, and `idempotency_key_matches_its_vector` checks them through the streaming `digest`, so the two hashers check each other. `docs/conformance.md` describes the file.
    - Tests in `host-intent.test.ts`: the four named cases. The retry case and the `setState` without an `intentId` delete `claimIntent` from the fixture store, because a claiming store refuses both before `authorize`. The guide test now checks that the example's `authorize` binds the approval to `idempotencyKey`, and that `dispatch` hands the operation the same key.
    - `docs/host.md`: the "Handle an intent" example reads the context, with a paragraph on its fields. The timeout and double-submit bullets point at `idempotencyKey` and its missing viewer. Spec §7.7: H3, H4 and H6 name `context`, and a new "Intent context" bullet gives the shape, the source and the key. The LF-24 row in `docs/adopters-0.5.md` is filled. CHANGELOG has an "Added" entry.
    - `register-0.5.0.json`: `added` `IntentContext` and `conformance/hash/idempotency-keys.json`. The existing `IntentArgs` entry (one entry per name) extends its reason and lists `044 T6, 044 T7`.
    - `examples/demo-host/server.ts`: the curried `dispatcher(placement)` became one `dispatch` that reads `placementId` from the context. `bun run demo:test` passes (81 tests). The demo runs against the packed archive, so the repo tests alone do not exercise it.
    - Bench: `bench/host.bench.ts` adds `intentIdempotencyKeyMs` and the metric `host_intent_idempotency_key_ms`, about 0.004 ms per key. This machine is noisy: over three runs `pipelineMs` (`renderPlacement`, untouched here) ranged from 0.13 to 0.36 ms and crossed its 0.2 ms budget twice, and `intentPipelineMs` stayed at or below 0.2 ms. The 0.2 ms `pipelineMs` budget needs a quiet run before release.
    - No later task changes.

- [x] Task 8: Queue an emit made while another is in flight (LF-42)
  - Acceptance Criteria:
    - Functional:
      - An emit is in flight from the call to `onIntent` until the promise it returned settles. A host whose `onIntent` returns no promise gets today's behaviour.
      - A host intent emitted while one is in flight is held, in order, in a queue of at most `SurfaceCoreOptions.emitQueue` entries: an integer from 0 to 16, default 16, where 0 restores today's behaviour (design Q.3). `emit` returns a promise that settles when the held emit is sent and settled, or dropped.
      - When the in-flight emit settles, the core takes the next held emit and looks at the tree it has accepted by then. If the same node offers, for the same event, an intent equal to the one held (`sameJson`), the core completes it again and raises it with that tree's `surfaceId` and `revision` and the emit's original `intentId`. Otherwise it drops the emit and reports `{ type: "emit-dropped", nodeId, event, reason }`, where the reason is `not-offered`, `surface-replaced`, `queue-full` or `unmounted`.
      - Confirmation runs when the user acts, before the emit is held. `setLocal` and compound local writes are applied when the user acts, never held.
      - A browser test fires two fast emits under simulated latency and both take effect (LF-42 acceptance). An emit whose node vanished is reported, not sent (LF-42 acceptance).
      - Spec §11 states the rule and that only the surface core may do this; `docs/renderer.md:505-507` is rewritten. The contract for a transport is stated: resolve `onIntent`'s promise after the answering frame has been accepted.
    - Performance: no allocation on an emit with nothing in flight; the work-count test holds its counts for that path.
    - Code Quality: the queue is module-level code beside `raise` in `src/surface/core.ts`, with its state on `CoreState`; both adapters get it with no change of their own.
    - Security: law 4. A held emit is sent only when the current tree offers the same intent, so the host's offered check sees nothing it would not accept from a fresh interaction. H2 is unchanged and still refuses a stale origin.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/surface/core.ts:257-290`, `:327-372`, `:417-448`, `:805-842`.
    - Documentation Reviewed:
      - Spec §7.7 H2, §11 (`docs/spec.md:1493-1507`); Task 1's ruling S3; LF-62 in plan 045 (the transport helper that satisfies the promise contract).
    - Options Considered:
      - Send at once and retry on `version-conflict` — rejected: the host would dispatch from a tree the user did not see, and the surface cannot tell a refusal from a transport error.
      - Release the queue when the next revision arrives — rejected: a refusal or a skipped render brings no new revision, and the queue would stall.
      - Match on node and event name only — rejected: a toggle whose offered value flips would send the opposite of what the user pressed.
    - Chosen Approach:
      - Serialise host emits per core and re-derive the held emit from the accepted tree under an equality rule.
    - API Notes and Examples:
      ```ts
      // onEvent: { type: "emit-dropped", nodeId: "row-3/done", event: "onChange", reason: "not-offered" }
      createSurfaceCore({ catalog, validator, onIntent, emitQueue: 16 }); // 0 turns it off
      ```
    - Files to Create/Edit:
      - `src/surface/core.ts`: the queue, the option, the event.
      - `src/__tests__/surface-core.test.ts`, `react-intents.test.tsx`, `dom-browser.test.ts`: tests.
      - `docs/spec.md` §11; `docs/renderer.md`; `docs/host.md` (the promise contract); `docs/migration-0.5.md` ("Emits are sent one at a time"); `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `widened` `SurfaceCoreOptions`, `SurfaceEvent`; `changed` for emit ordering.
  - Test Cases to Write:
    - `second_emit_waits_and_is_sent_with_the_new_revision`: fails if the second origin carries the old revision.
    - `held_emit_whose_node_vanished_is_dropped_and_reported`: fails if `onIntent` is called.
    - `held_emit_whose_offered_intent_changed_is_dropped`: fails if a flipped toggle is sent.
    - `held_emit_keeps_its_intent_id`: fails if a new id is minted on send.
    - `queue_overflow_drops_with_queue_full`: fails if a seventeenth emit is held or lost silently.
    - `on_intent_without_a_promise_sends_at_once`: fails if a fire-and-forget host is serialised.
    - `two_fast_emits_under_latency_both_take_effect` (browser): fails if either checkbox is lost.
  - Notes (executed 2026-11-26):
    - `src/surface/core.ts`: `CoreState` gains `limit`, `settle`, `inFlight`, `held` and `detached`. `raise` hands every host emit to a new `send`, which calls `hand` at once when nothing is in flight or held, and otherwise holds it (or drops it with `queue-full`). `hand` takes the core; `settled` takes a third `after` callback, the per-core `settle`, so the in-flight period ends on the same signal as `intent-failed` (F.2) and nothing is allocated on an emit with nothing in flight. `release` takes held emits in order; `reoffered` applies Q.4 by walking the drawn contexts (`drawn`), so a node hidden by `when`, or one with a binding fault, counts as not offered, and an invalid surface offers nothing. `detached` is set by the function `attach()` returns and cleared by `attach()`, so a bare core that never attaches still sends its held emits. `emitQueue` outside 0 to 16, or not an integer, throws a `RangeError` from `createSurfaceCore`.
    - Tests: `surface-core.test.ts` "emit queue" holds the seven named cases (the browser one is in `dom-browser.test.ts`) plus `held_emit_on_a_replaced_or_unmounted_surface_is_dropped`, `queue_off_sends_every_emit_at_once`, `a_rejected_emit_releases_the_queue` and `confirmation_and_local_writes_run_when_the_user_acts`. `no_allocation_without_onEvent` now also holds an emit and drops it as `unmounted`. `react-intents.test.tsx` gains `surface_holds_an_emit_while_one_is_in_flight`. `two_fast_emits_under_latency_both_take_effect` fails with the queue off (checked by defaulting `emitQueue` to 0). `surface_core_work_per_arrival_and_event_is_unchanged` holds its counts.
    - Spec §11 gains "Emits one at a time" and lists `emit-dropped`. `docs/renderer.md` replaces "the second is stale and must be retried" with the rule and gains the event row. `docs/host.md` "Handle an intent" states the promise contract (Q.2). `docs/migration-0.5.md` "Emits are sent one at a time", the LF-42 row of `docs/adopters-0.5.md` and a CHANGELOG "Changed" line are written.
    - Register: the API checker allows one entry per declaration, so the `changed` entry carrying the migration heading is `SurfaceCoreOptions` (it gained `emitQueue`), as Task 6 put its heading on `IntentArgs`. `createSurfaceCore`, `createRenderer` and `createDomRenderer` keep Task 3's heading and add the behaviour to their reasons; `SurfaceEvent` is `widened`.
    - Finding: `/react` and `/dom` do not forward `emitQueue`, as the code-quality criterion required, so an adapter always holds up to 16 emits. A host that answers without a promise is unaffected. Exposing the option on `<Surface>` and `mount()` is left to a later plan if an adopter asks.
    - For Task 9: a delayed (debounced or throttled) send enters `send`, not `hand`, so it joins the queue with the id minted for its act (R.2).

- [x] Task 9: Let an event declare `debounceMs` or `throttleMs` (LF-42)
  - Acceptance Criteria:
    - Functional:
      - A definition's event may declare one of `debounceMs` or `throttleMs`, an integer from 16 to 5,000. Both together, a value outside the bound, or either on an event that carries nothing a later value can replace is `invalid-document` at install.
      - The core delays the host intent of a debounced event until the event has been quiet for that long, and sends the last value. A throttled event sends the first value at once and the last value at the end of each window.
      - A debounced text field sends one intent per pause (LF-42 acceptance).
      - A delayed send keeps the intent id minted for the act that supplied its value. If the action is confirm-required, confirmation runs when the delayed send fires, before the queue (design R.2).
      - `setLocal` events and compound local writes are never delayed. A pending send is flushed through the queue of Task 8 and dropped with `emit-dropped` (`unmounted`) when the surface detaches.
      - Timers come from `SurfaceCoreOptions.timers`; `/react` and `/dom` supply the platform's. A core without timers sends at once (S4).
      - Spec §5 defines the fields; §11 defines the behaviour.
    - Performance: one timer per node and event at most; no timer for an event that declares neither.
    - Code Quality: the fields live on the definition, beside `carries`; the tree, patches and the host see nothing new.
    - Security: law 1 and law 4. The fields are bounded numbers the core reads; they change when an offered intent is sent, never what is offered.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md`, `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/formats/catalog.ts:80-155`, `src/surface/core.ts:184-201`, `src/sdk/gen.ts` (`generateDefinitions`).
    - Documentation Reviewed:
      - Spec §5 (events); plan 037 "Format chores"; `README.md:44-58`.
    - Options Considered:
      - Put the rate on the tree, per node — rejected: a widget author would tune timers; the rate belongs to the primitive, which knows how it fires.
      - Leave it to each implementation — rejected: every app's text field rebuilds it, and `/dom` and `/react` would differ.
    - Chosen Approach:
      - A catalog field the shared core enforces with injected timers.
    - API Notes and Examples:
      ```json
      { "events": { "onInput": { "carries": "string", "debounceMs": 250 } } }
      ```
    - Files to Create/Edit:
      - `src/formats/catalog.ts`: type, checker and JSON Schema; `schemas/`: regenerated.
      - `conformance/corpus/catalog/`: valid and rejected cases.
      - `src/surface/core.ts`: the delay and the flush. `src/react/renderer.tsx`, `src/dom/renderer.ts`: timers.
      - `src/sdk/gen.ts` and the `gen:check` fixtures, if generated definitions carry the fields.
      - `src/__tests__/surface-core.test.ts`, `corpus.test.ts`, `format-schema-differential.test.ts`.
      - `packages/starter/src/catalog.json`: `debounceMs` on the text field's input event (tentative — only if the starter has a per-keystroke host event), with `register-0.5.0-starter.json`.
      - `docs/spec.md` §5, §11; `docs/formats.md`; `docs/renderer.md`; `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `added` fields; `changed` schema hash for the catalog schema.
  - Test Cases to Write:
    - `debounced_event_sends_one_intent_per_pause`: fake timers; fails on one intent per keystroke.
    - `throttled_event_sends_first_and_last_per_window`: fails if the trailing value is lost.
    - `local_writes_are_never_delayed`: fails if a `setLocal` waits for the timer.
    - `detach_drops_a_pending_send_and_reports_it`: fails if an intent is sent after unmount.
    - `catalog_rejects_both_rates_or_a_rate_out_of_bounds`: one corpus case each.
  - Notes (executed 2026-11-27):
    - `src/formats/catalog.ts`: the event shape gains optional `debounceMs` and `throttleMs` (`int` 16 to 5,000), so `Definition` and `schemas/catalog.json` carry them. A new `checkEvents` (split out of `validateCatalog` for the complexity lint) holds the carried-schema checks and R.1's two rejections: both rates at `…/throttleMs`, a rate on `carries: "none"` at the rate's field. Bounds and non-integers fail in the structural check at the field. `classifyCatalogChange` ignores rates, so changing one is `none`; spec §5 says so.
    - Corpus: `conformance/corpus/catalog/event-rates.json` (valid) and `event-rate-both`, `event-rate-out-of-bounds`, `event-rate-without-carries`, each with its doc under `docs/` (the small common catalog plus a `field` kind). No register entry: added corpus files need none.
    - `src/surface/core.ts`: `KindSpec.rates` precomputes each kind's rated events, so an unrated event does no timer work. `emit` ends in `offer`, which raises at once unless the event is rated and `SurfaceCoreOptions.timers` is set; then `delay` keeps one `Rate` per `"<event> <nodeId>"` on `CoreState.rates`. Debounce replaces the pending act and restarts its timer; throttle sends the first act through `raise` and keeps the latest for the window end, reopening the window after a trailing send. `tick` takes the pending act through `reoffered` (so a delayed send also gets the current revision, or is dropped `not-offered` / `surface-replaced`), then `raise`, so confirmation runs at fire and the queue follows (R.2). Every superseded act's promise settles with the send that replaced it. The detach function calls `dropRates`: timers cleared, pending sends reported `emit-dropped` (`unmounted`). The no-confirm refusal and local writes still run per act (R.3); a confirm-required delayed act uses the last act's deferred writes.
    - `src/dom/timers.ts`: `platformTimers`, passed by `src/react/renderer.tsx` and `src/dom/renderer.ts`. `dom.test.ts` lists the new file.
    - `src/__tests__/portability.test.ts`: the global scanner counted `timers.setTimeout` (a property) as the global, so `/surface` failed its "none" row. It now skips a name after `.` or `?.`, unless the object is `globalThis`, `self`, `window` or `global`; `matrix_global_scan_rejects_unlisted_identifiers` checks both cases, so the check is not weakened.
    - Tests: `surface-core.test.ts` "event rates" holds `debounced_event_sends_one_intent_per_pause`, `throttled_event_sends_first_and_last_per_window`, `local_writes_are_never_delayed`, `detach_drops_a_pending_send_and_reports_it`, plus `delayed_send_is_confirmed_when_it_fires`, `delayed_send_is_raised_from_the_tree_accepted_by_then` and `a_core_without_timers_sends_a_rated_event_at_once`, all on fake timers (rule 5). `catalog.test.ts` gains `catalog_rejects_both_rates_or_a_rate_out_of_bounds`. `surface_core_work_per_arrival_and_event_is_unchanged` holds its counts.
    - Docs: spec §5 "Event rates" and §11 "Event rates"; `docs/formats.md`, `docs/renderer.md` (the paragraph and the `emit-dropped` row), the LF-42 row of `docs/adopters-0.5.md`, and a CHANGELOG "Added" entry. Register: `widened` `Definition` (new) and the `catalog.json` schema and `SurfaceCoreOptions` entries extended with `044 T9`.
    - Not done: `packages/starter/src/catalog.json` gets no rate. The plan marked it tentative; the starter's `textField.onChange` is per keystroke, but adding `debounceMs` would change what existing starter widgets that bind it to `setState` send. It is left for the owner, as is a `<Surface>`/`mount()` browser test with real timers (Task 10 covers the adapters through the conformance suites).
    - For Task 10: the rate cases can reuse the fake-timer rig, but the conformance suites drive `/react` and `/dom`, which use the platform timers; a suite case needs either a short real wait outside `bun run check`'s no-wall-clock rule or a way to pass `timers` through the adapters.

- [x] Task 10: Cover confirmation, the queue and rates in the renderer conformance suites (LF-22, LF-42)
  - Acceptance Criteria:
    - Functional:
      - The shared renderer cases (`src/conformance/renderer/`) gain: a renderer mounted without `confirm` raises no intent for a confirm-required action; an approved emit carries `confirmed` and an `intentId` and passes `checkOffered`; two emits under a delayed `onIntent` both arrive, the second at the newer revision; a debounced event sends once.
      - `rendererBrowserSuite()` and `domRendererBrowserSuite()` run them, so both adapters are covered (LF-22 acceptance: "The renderer conformance suites cover both").
      - The app's page host gets what the cases need: a confirm-required action in the fixture capabilities, and a delayed `onIntent`.
      - A renderer that emits without confirmation fails the suite; a renderer that sends the second emit at the old revision fails it.
      - `docs/conformance.md` lists the cases and what an app's page must supply. The demo host and the starter pass.
    - Performance: n/a — conformance cases; no wall-clock assertion (rule 5).
    - Code Quality: one case list for both adapters, as plan 038 arranged; no adapter-specific copy.
    - Security: law 4. The cases prove the surface half of the confirmation and identity rules for an app's own renderer.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/conformance.md`.
    - Library Documentation to Check Before Implementation:
      - Playwright (the repo's `^1.64.1`): only the page APIs the existing browser cases use; read `src/conformance/renderer/browser.ts:90-110`.
    - Documentation Reviewed:
      - `docs/conformance.md` "Supply a browser page and renderer cases"; plan 037 Tasks 8 and 8b (new cases needed new fixtures in the demo host); finding S6.
    - Options Considered:
      - Test these only in `src/__tests__` — rejected: an app that writes its own primitives or adapter would have no proof.
    - Chosen Approach:
      - Extend the shared cases and the two page hosts together, and update every fixture owner in this task.
    - API Notes and Examples:
      ```bash
      bun test --conditions liveframe:source ./src/__tests__/conformance-renderer-browser.test.tsx ./src/__tests__/conformance-dom-browser.test.ts
      ```
    - Files to Create/Edit:
      - `src/conformance/renderer/browser.ts` (and a new `intents.ts` beside it if the list grows): cases.
      - `src/conformance/fixture.ts`: the confirm-required action and the rate-declaring event.
      - `src/conformance/react/page.tsx`, `src/conformance/dom/page.ts`: `confirm` and delayed `onIntent` controls.
      - `src/__tests__/conformance-renderer-browser.test.tsx`, `conformance-dom-browser.test.ts`, `fixtures/conformance-client.tsx`, `fixtures/conformance-dom-client.ts`: mutants.
      - `examples/demo-host/`, `packages/starter/`: fixtures the new cases need.
      - `docs/conformance.md`; `CHANGELOG.md`; `scripts/release/api/register-0.5.0.json` (any widened page option).
  - Test Cases to Write:
    - `renderer_suite_catches_an_emit_without_confirmation`: a mutant page that ignores the gate fails.
    - `renderer_suite_catches_a_second_emit_at_the_old_revision`: a mutant that bypasses the queue fails.
    - `both_adapters_pass_the_intent_cases`: fails if either adapter lacks a case.
  - Notes (executed 2026-11-27):
    - New `src/conformance/renderer/intents.ts`: `intentCases()` holds `confirm_required_action_without_confirm_raises_nothing`, `approved_emit_carries_confirmed_and_an_intent_id`, `held_emit_is_sent_at_the_newer_revision` and `debounced_event_sends_once`. `browserCases()` spreads them after the styled-state case, so `rendererBrowserSuite()` and `domRendererBrowserSuite()` run one case list. `BrowserFixtures` gains `IntentFixtures`: `confirmation`, `queue` and `debounced`, each `{ tree, act, intents }`. `queue` is always needed. `confirmation` is needed only when the compiled capabilities hold a `confirm: true` action (read with `actionFacts`), and `debounced` only when a catalog event declares `debounceMs`. Otherwise those cases pass with nothing to check, so the demo host, the starter and the proof host needed only `queue`. A missing fixture fails its case and names it. The validator and catalog are read when a case runs, not when the suite is created.
    - Page API (`src/conformance/renderer/page.ts`): `PageSettings` plus `configure({ confirm?, hold? })` and `release()`. `conformancePage()` passes an approving `confirm` prop when set. `domConformancePage()` disposes its surface on `configure` because `confirm` is a mount option. Under `hold`, `onIntent` returns a promise that settles on `release()`. The queue case mounts the next revision before releasing, as the Q.2 promise contract requires. `interact()` takes optional settings, applied after its fresh `open`.
    - Rates without a wall clock: the debounce case waits for the send with `waitForFunction`, then compares the intents exactly. No duration is asserted (rule 5). The fixture debounces `textField.onCommit` at 500 ms, which the fixtures' textFields raise on Enter, so no existing case is delayed. Task 9's options were a real wait or forwarding `timers` through the adapters. This needed neither: no adapter option and no Playwright clock (whose fake `requestAnimationFrame` would stall `settle`).
    - Plan deviation: `src/conformance/fixture.ts` is the store fixture and holds no renderer fixtures. The confirm-required action (`tasks.remove`) and the debounced catalog live in the new test fixture `src/__tests__/fixtures/conformance-intents.ts`, shared by `conformance-browser.tsx` and `conformance-dom.ts`.
    - Mutants, in both client pages: `ungated` posts the action the surface refused, `unconfirmed` strips `confirmed`, `no-queue` ignores `hold` so the second emit goes out at the old revision, and `no-rate` builds the page from the catalog without `debounceMs`. Tests: `renderer_suite_catches_an_emit_without_confirmation`, `renderer_suite_catches_a_second_emit_at_the_old_revision`, `renderer_suite_catches_an_ignored_debounce`, `intent_cases_name_missing_fixtures`, `both_adapters_pass_the_intent_cases: react` (React), and the same four mutants in the DOM table plus `both_adapters_pass_the_intent_cases: dom`. The case-name lists in both files gain the four names.
    - Owners: `queue` added to `examples/demo-host/tests/conformance-fixtures.ts`, `packages/starter/src/__tests__/browser-fixtures.ts` and `proof/tests/fixtures/conformance.ts`. The guide and states tests reuse the shared fixtures. `bun run demo:test` passed (85).
    - Docs: `docs/conformance.md` (the suite row, the page API, three fixture rows and when they are needed), the `docs/migration-0.5.md` heading "The renderer suites need a queue fixture", the LF-42 row of `docs/adopters-0.5.md`, and a CHANGELOG "Changed" entry. Register: `changed` `BrowserFixtures` on `./conformance/react` and `./conformance/dom`, and `widened` `conformancePage` and `domConformancePage`.
    - Verification: the focused React and DOM conformance files passed (63), as did the proof, starter, guide and states suites (66) and the API and migration tests. One `bun run check --retry=2` failed in `gen:check`: my `biome check --write` over `src/__tests__/fixtures` had rewritten `ui.gen.ts`, `references.gen.ts`, `dom-guide.ts` and `runner-fixtures.ts`. They were restored from git. The next full check passed build, gen, typecheck, lint and format, but reported 7 test failures with no names in the log. It ran while the test process of a check I had stopped was probably still running. A rerun of the same test command with a JUnit report passed: 2,351 passed, six skipped, 0 failed.

- [x] Task 11: Ship `hostSuite()`, conformance for an app's intent endpoint (LF-64)
  - Acceptance Criteria:
    - Functional:
      - `@arnilo/liveframe/conformance` exports `hostSuite(options): ConformanceCase[]`. The app supplies `sessions` (two viewers' sessions), `open(session)` (load one surface for a session and return its tree), `post(intent, origin, session)` (send to the app's real endpoint and resolve `{ refused }`), `dispatched()` (how many operations started), `capabilities` (to find confirm-required actions), an optional `hold()` (the next dispatch waits until the returned release is called) and `skip` (design S.1).
      - The pending case checks that `dispatched()` stays at one while the first dispatch is held, so a host that serialises calls passes.
      - Each case posts one refusal and checks that it was refused and that `dispatched()` did not move: a stale revision; an intent the tree did not offer; changed arguments on an offered action; an unconfirmed confirm-required action; a duplicate intent id; a second run of a pending action; another session's surface.
      - A case whose precondition the app cannot meet (no `claimIntent`, no confirm-required action) fails closed unless the app opts out by name, as `runnerSuite`'s isolation cases do.
      - The demo host passes (LF-64 acceptance). A mutant host that skips `checkOffered` fails (LF-64 acceptance).
      - `docs/conformance.md` gains "Prove your intent endpoint"; spec §13 lists the suite.
    - Performance: n/a — a test suite. Cases use the case `timeout`, not wall-clock assertions.
    - Code Quality: the suite is host-API-free and drives only the three callbacks; it imports nothing from `/host`, so it also proves a backend that is not written in TypeScript.
    - Security: law 4. This is the adopter-side proof of the whole plan: refused means nothing ran.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/conformance.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/conformance/case.ts`, `src/conformance/store.ts:20-48`, `src/conformance/runner.ts` (opt-in cases), `examples/demo-host/server.ts:359-408`, `examples/demo-host/tests/host.ts:65-86`.
    - Documentation Reviewed:
      - Spec §13 (conformance); plan 010 (a failing mutant per suite); plan 031 (`runnerSuite` opt-in cases); `src/__tests__/conformance-store.test.ts:21` (`store_suite_catches_broken_stores`).
    - Options Considered:
      - Drive `handleIntent` directly — rejected: that tests the library, not the app's transport, session lookup and viewer binding, where the refusals are lost in practice.
      - Ship an HTTP client in the suite — rejected: the transport is the app's; `post` keeps the suite free of host APIs.
    - Chosen Approach:
      - Runner-agnostic cases over app-supplied callbacks, proved by the demo host and a mutant.
    - API Notes and Examples:
      ```ts
      for (const c of hostSuite({ sessions: [alice, bob], open, post, dispatched, capabilities, hold, skip: [] }))
        test(c.name, c.run, c.timeout);
      ```
    - Files to Create/Edit:
      - `src/conformance/host.ts`: new. `src/conformance/index.ts`: export.
      - `src/__tests__/conformance-host.test.ts`: the reference host built on `handleIntent` passes; mutants fail.
      - `examples/demo-host/tests/`: the demo's endpoint under the suite; a dispatch counter in the demo's test wiring.
      - `docs/conformance.md`; `docs/host.md` (link); `docs/spec.md` §13; `docs/adopters-0.5.md`; `README.md` (suite list); `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `added` `hostSuite`.
      - `src/__tests__/portability.test.ts` data, if the new file changes the `conformance` row.
  - Test Cases to Write:
    - `host_suite_passes_on_the_reference_host`: fails if a case is wrong about a conformant host.
    - `host_suite_catches_a_host_that_skips_check_offered`: the LF-64 mutant.
    - `host_suite_catches_a_host_that_dispatches_duplicates`: a mutant without the claim.
    - `host_suite_catches_a_host_that_serves_another_sessions_surface`: a mutant with one shared `served`.
    - `host_suite_fails_closed_on_a_missing_precondition`: fails if an unmet case passes silently.
    - `demo_host_passes_host_suite` (in `bun run demo:test`).
  - Notes (executed 2026-11-27):
    - `src/conformance/host.ts`: `hostSuite<Session>(options)`, `HostSuiteOptions` and `HostCaseName`, exported from `./conformance`. The options are design S.1's. The cases are one internal list, `{ name, run }[]`, mapped to `ConformanceCase`s with a 30 s timeout, so plans 047 and 051 can append a case. The suite imports only the root formats, `complete` (`src/validate/complete.ts`) and `case.ts`, nothing from `/host`. It mints its own `intentId`s with a random per-run prefix, so a host that keeps claims across runs still sees fresh ids. Every case calls `open(sessions[0])` again and uses the first action the tree offers that is not confirm-required and needs no input value (no `bind`, `bindAll` or `fromLocal`), completed as a surface sends it.
    - Eight cases. They are design S.2's seven refusals plus one baseline, `host_runs_an_offered_action`: an offered action is accepted and starts exactly one operation. Without the baseline, an app that refuses everything would pass. The seven are `host_refuses_a_stale_revision`, `host_refuses_an_intent_the_tree_did_not_offer`, `host_refuses_changed_arguments`, `host_refuses_an_unconfirmed_action`, `host_dispatches_a_duplicate_intent_id_once` (two concurrent posts of one id start at most one operation, then a third post of it is refused), `host_refuses_a_second_run_while_the_first_is_pending` and `host_refuses_another_sessions_surface`.
    - The pending case calls `hold()` and posts. It waits for `dispatched()` to move, polling every 5 ms with `setTimeout`, which the `conformance` globals row already allows. It then posts again with the same origin, as a user pressing twice before a new frame would. It races that post against a 200 ms grace period, which is a bounded wait, not an asserted duration (rule 5). It checks that `dispatched()` moved by exactly one while held. If the second post answered inside the grace period, it must be refused. A host that serialises calls (the demo) answers later and passes, as the criterion requires.
    - Sessions: every case uses `sessions[0]`. The cross-session case posts the first session's offered intent as `sessions[1]`, which never loads a surface in the suite, so a conformant host has no surface to check it against. A host with one shared `served` accepts it. The guide says to give `sessions[1]` a fresh session.
    - Fail closed (S.3): the unconfirmed case fails when `capabilities` declare no `confirm: true` action, or when the surface offers none. The pending case fails without `hold`. A name in `skip` drops the case from the returned list. The suite cannot see whether a store has `claimIntent`, so an app without a claim opts out of the duplicate case by name. The guide says so.
    - What `refused` means is the app's call. `handleIntent` reports a duplicate, a busy key and changed arguments on an offered action node as `ok` with an `intent-refused` event. The guide tells an app to count those as refusals, and both the reference host and the demo wiring do.
    - `src/__tests__/conformance-host.test.ts`: the reference host is built on `renderPlacement` and `handleIntent` over `memoryStore`, `templateRunner` and the proof catalog. It keeps one `served` and one `actions` per session, and counts at the start of `dispatch`. `hold` gates the next dispatch. There are three mutants. `skips-check-offered` dispatches without `handleIntent` and fails the stale, not-offered, changed-arguments and unconfirmed cases. `no-claim` uses a store without `claimIntent` and fails only the duplicate case. `shared-served` keeps one surface for all sessions and fails only the cross-session case. The five named tests pass; `host_suite_fails_closed_on_a_missing_precondition` also checks that `skip` drops exactly the named cases.
    - Demo host: `startHost()` now returns `dispatched()` and `hold()`. That is test wiring in `server.ts`: a counter at the start of `dispatch` and a gate the next dispatch awaits. `examples/demo-host/tests/host-suite.test.ts` registers the suite under `describe("demo_host_passes_host_suite")`. `post` goes through `client().intent`, and counts as a refusal a non-200 status or a new `intent-refused` in `host.events`. The demo has one viewer and no confirm-required action, so it skips `host_refuses_another_sessions_surface` and `host_refuses_an_unconfirmed_action` by name; the reference host covers both. `bun run demo:test` passed with 91 tests (85 before, plus 6 cases).
    - Docs: `docs/conformance.md` gains a suite-table row and "Prove your intent endpoint". `docs/host.md` (Events) adds that an unknown `intent-refused` reason may appear in a minor release, and points to the suite. Spec §13 adds `hostSuite()` to the `/conformance` package row, plus a conformance-contracts bullet. Also updated: the README subpath row and docs link, the LF-64 row in `docs/adopters-0.5.md`, and a CHANGELOG "Added" entry. Register: `added` `hostSuite`, `HostSuiteOptions`, `HostCaseName` on `./conformance`. `exports.test.ts` lists `hostSuite`. The portability row needed no change.
    - Departures from the plan: the baseline case is an addition. The concurrent half of the duplicate case allows zero operations as well as one, because a serialising host may see the second post as stale.
    - `bun run check` passed (2,356 passed, six skipped).
    - For Task 12: the suite's verdict rests on `dispatched()` and the app's own `refused`. An app that reports `refused: false` for a silently ignored post fails the refusal cases, which is the intended strictness.

- [x] Task 11a: Fix the preview, docs and design-note gaps the impact analysis found (F1–F4)
  - Acceptance Criteria:
    - Functional: `<Preview>` takes optional `confirm` and `onEvent` and forwards both to each cell's `<Surface>` (F1). `docs/preview.md` says so, and says that `session.intent` checks neither confirmation nor claims. `docs/security-checklist.md`'s confirmation and double-submit rows describe what 0.5.0 does (F2). `docs/migration-0.5.md` "The host refuses an unconfirmed action" states that a claiming store refuses an origin without `intentId`, with a checklist item (F3). The design note records what shipped where it departs from I.2 and its declaration table (F4).
    - Performance: n/a — a prop forwarded once per cell.
    - Code Quality: `widened` `./preview/react` `Preview` and `PreviewProps` in `register-0.5.0.json`, and one CHANGELOG line.
    - Security: no new path. The checklist rows state that `confirmed` is a claim and name the tests that hold H2a and H2b.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/preview.md`.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `plans/evidence/044-impact-analysis.md` F1–F4.
    - Options Considered:
      - Let `<Preview>` approve every confirm-required action itself — rejected: the author's page owns the prompt, as every other surface's does.
    - Chosen Approach:
      - Forward the two `<Surface>` props, as `limits` already is (plan 033 T10), and correct the docs.
    - API Notes and Examples:
      ```tsx
      <Preview {...props} confirm={async () => window.confirm("Run it?")} onEvent={console.debug} />
      ```
    - Files to Create/Edit:
      - `src/preview/react/preview.tsx`, `src/__tests__/preview-react.test.tsx`, `scripts/release/api/register-0.5.0.json`, `CHANGELOG.md`, `docs/preview.md`, `docs/security-checklist.md`, `docs/security.md`, `docs/migration-0.5.md`, `plans/evidence/044-intent-boundary-design.md`.
  - Test Cases to Write:
    - `preview_forwards_confirm_and_on_event_to_surface_cells` (`preview-react.test.tsx`).
  - Notes (executed 2026-11-27):
    - `<Preview>` spreads `{ confirm, onEvent }` onto each cell's `<Surface>` only when given, because `exactOptionalPropertyTypes` refuses an explicit `undefined`. The test renders with a recording `Surface` and checks all four cells, with and without the props.
    - `docs/security.md`'s Intent bullet also gains the claim and the busy refusal, so its "one fixed order" names every step before `authorize`.
    - The design note gains "As shipped" under "Declaration changes"; the register stays the record.

- [x] Task 12: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional: `plans/evidence/044-impact-analysis.md` records each of the twelve impact areas, or `None — <reason>`. Findings go to the owner in one table with a recommended disposition; `execute` findings become tasks above this one, `backlog` findings go to `plans/backlog.md` and Further Actions.
    - Performance: the sweep lists the emit-path work counts (`src/__tests__/surface-core-work.test.ts`) and the `bench/host.bench.ts` rows before and after.
    - Code Quality: the sweep checks that every `register-0.5.0.json` entry of this plan has a CHANGELOG line, and every `changed` entry a heading in `docs/migration-0.5.md`.
    - Security: the sweep states, per addition, the law it touches and the rejection test that holds it, and re-reads `docs/security.md` against rulings S1 and S2.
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
      - One sweep after Task 11, including the preview session, the MCP `set_state` tool and the demo host as surfaces that carry an origin.
    - API Notes and Examples:
      ```bash
      bun run check && bun run bench && bun run demo:test && bun run guide:test
      ```
    - Files to Create/Edit:
      - `plans/evidence/044-impact-analysis.md`; `plans/backlog.md`; `roadmap.md` §3; this plan's Compromises Made and Further Actions.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-11-27):
    - [Impact analysis](evidence/044-impact-analysis.md): twelve areas, laws per addition, `docs/security.md` against S1 and S2, the CHANGELOG and migration sweep, work counts and host benches before (`eefe876`) and after (`fee26f5`). The intent overhead went from 0.039 to 0.069 ms (the claim and the context); both 0.2 ms budgets held at load 19. Task 5's bench failure near line 368 did not reproduce.
    - Eight findings. The owner approved every recommended disposition: F1–F4 executed in Task 11a (`<Preview>` `confirm`/`onEvent`, the security checklist, the claim's refusal of an origin without `intentId` in the migration guide, the design note "As shipped"); F5 P3 and F6–F8 P4 in `plans/backlog.md` and Further Actions.
    - Preview session and MCP `set_state`: they send no `intentId` or `confirmed` and skip H2a and H2b, as spec §8 `:1277` states; `docs/preview.md` now says so.
    - `bun run check` after Task 11a: one citation failure, fixed and rerun with the docs tests (see the analysis's Verification). `roadmap.md` §3 marks the plan complete.

## Verification (whole plan)

- `bun run check`
- `bun run bench`
- `bun test --conditions liveframe:source ./src/__tests__/surface-core.test.ts ./src/__tests__/offered.test.ts ./src/__tests__/host-intent.test.ts ./src/__tests__/conformance-store.test.ts ./src/__tests__/conformance-host.test.ts ./src/__tests__/conformance-renderer-browser.test.tsx ./src/__tests__/conformance-dom-browser.test.ts`
- `LIVEFRAME_BROWSER=webkit bun run test` and `LIVEFRAME_BROWSER=firefox bun run test`
- `bun run demo:test` and `bun run guide:test`
- `bun run release:gate`

## Compromises Made

- `confirmed: true` is a renderer's claim. A forged post can set it; proof of approval stays the app's, in `authorize` with the context (rulings S1, S2; spec §14 "approval flows").
- `dispatchTimeoutMs` records `failed` but does not cancel the operation; a late result is ignored (backlog "Let an operation cancel at `dispatchTimeoutMs`").
- A store without `claimIntent` keeps 0.4.1's behaviour: nothing stops the same intent arriving twice, and `dispatch` must tolerate it.
- The adapters always hold up to 16 emits; `emitQueue` is a bare-core option only (F8).
- The starter declares no event rate, so its text field still sends per keystroke (F5).
- The demo host skips two `hostSuite()` cases; the in-repo reference host covers them (F7).
- A bare core mints ids with `Math.random`, which is not unpredictable; `/react` and `/dom` use `crypto.getRandomValues`.

## Further Actions

- [Give the starter's text field a rate](backlog.md#give-the-starters-text-field-a-rate) — P3. The starter is what adopters copy, and the rate exists for this event.
- [Show event rates in the catalog digest](backlog.md#show-event-rates-in-the-catalog-digest) — P4. An agent cannot see that a rated event's sends are delayed.
- [Show confirmation and a second viewer in the demo host](backlog.md#show-confirmation-and-a-second-viewer-in-the-demo-host) — P4. The demo then runs every `hostSuite()` case.
- [Let `<Surface>` and `mount()` set `emitQueue`](backlog.md#let-surface-and-mount-set-emitqueue) — P4. Only if an adopter needs a shorter queue.
- [Let an operation cancel at `dispatchTimeoutMs`](backlog.md#let-an-operation-cancel-at-dispatchtimeoutms) — P4, from Task 1.
- Plan 049's quiet-host bench pass covers this plan's host rows (`host_intent_claim_ms`, `host_intent_idempotency_key_ms`, the 0.2 ms budgets).
