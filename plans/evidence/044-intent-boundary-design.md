# 044 Intent boundary design: confirmation, intent identity, context, the emit queue, event rates and `hostSuite()`

Design for plan 044 Task 1 (`0.5.0`). It covers LF-22, LF-23, LF-24, LF-42 and LF-64 from [`requests/synapta-0.4.0-requests.md`](../requests/synapta-0.4.0-requests.md), plus the backlog entry "Report a thrown or rejected `onIntent` through `SurfaceEvent`". It extends `docs/spec.md` §5, §7.1, §7.4, §7.7, §8, §9, §11 and §13, and restates §14. Rules are numbered per item (`C.*` confirmation, `I.*` identity, `B.*` busy and timeout, `X.*` context, `Q.*` queue, `R.*` rates, `F.*` the failed `onIntent`, `S.*` the host suite), so Tasks 2–11 can cite them. The release scope is [`decision-logs/2026-11-24-2209-release-0-5-0-scope.md`](../../decision-logs/2026-11-24-2209-release-0-5-0-scope.md), and the break groups it allows are "host contracts: the intent origin" and "emits sent one at a time".

Code read for this design: `src/surface/core.ts:321-453`, `src/host/intent.ts:40-345`, `src/validate/offered.ts:26-77`, `src/validate/compile.ts:100-142`, `src/store/index.ts:14-30`, `src/host/types.ts:65-120`, `src/pack/hash.ts:450-476`, plus spec §7.7 (`docs/spec.md:1163-1185`), §8 (`:1242-1263`), §11 (`:1486-1510`), §14 (`:1880-1898`), `docs/host.md:190-262`, `docs/renderer.md:495-510` and `README.md:42-60`.

---

## The boundary with spec §14

The library adds an **identity** (`intentId`), an **interface** (`Store.claimIntent`, the `IntentContext` argument, `hostSuite()`) and a **refusal order** (offered, confirmed, claimed, not busy, authorised, dispatched). It holds no authority. `authorize`, approval flows (a host-minted one-time confirmation token), the claim's storage backend and what an operation does with its idempotency key stay the app's. Nothing here is stored: the origin and intents never enter a stored document. The only stored-format change is two optional catalog fields (`debounceMs`, `throttleMs`), so the corpus replay needs no `v0.5.0` exception (plan 043, finding S2).

## Summary of rulings

| # | Question | Proposed ruling | Reason |
|---|---|---|---|
| **S1** | Is `irreversible: true` confirm-required? | **No. "Confirm-required" means the action's resolved `confirm: true`** (`ActionFacts.confirm`, `src/validate/compile.ts:111`). `irreversible` stays presentation only; spec §7.1, §8 and §11 keep their text. LF-22's acceptance is read with "confirm-required" in place of "irreversible". | The flags are independent by design (§7.1, `docs/spec.md:714`). Making one imply the other changes every app's prompts with no opt-out, and an app that wants a prompt sets both flags. Synapta's own rule ("every irreversible action needs a token") is an app policy: it sets `confirm: true` on those actions. |
| **S2** | What does `origin.confirmed` prove? | **A renderer assertion, not proof.** It stops a renderer mounted without `confirm` and a transport that forgot the prompt. A forged post can set it. A one-time, host-minted confirmation token stays the app's (§14 "approval flows"); the host guide shows it checked in `authorize` with the `IntentContext` (it carries `origin.intentId` and `idempotencyKey`, which bind a token to one offer). | Law 4: nothing the browser sends grants authority. |
| **S3** | May a held emit be raised from a newer tree, given H2 "never rewritten to the latest"? | **Yes, by the surface core only**, and only when the same node offers, for the same event, an intent equal to the held one (Q.4). H2 is unchanged: the host and a transport never rewrite an origin. `docs/renderer.md:505-507` is rewritten to say so. | The core is the only party that holds the user's input and sees the tree the user now sees. The re-raised emit is a fresh offer that the host checks like any other. |
| **S4** | Timers and ids in host-API-free subpaths. | **Injected.** `SurfaceCoreOptions.intentId?: () => string` and `SurfaceCoreOptions.timers?`. A bare core mints with `Math.random` (I.2) and sends rated events at once. `/react` and `/dom` pass `crypto.getRandomValues` and the platform timers. `/host` gains `setTimeout` and `clearTimeout` in the globals table, read only when `dispatchTimeoutMs` is given (B.3). No `AbortSignal` (B.5). | Keeps `/surface` at "none" in `README.md:44-58`. `crypto.randomUUID` is not used because it is absent outside secure contexts (plain `http:` pages other than localhost); `getRandomValues` is not. |
| **S5** | What does a duplicate return? | **`{ ok: true, value: { served, actions } }` as passed in**, raising `intent-refused` (`duplicate`). `claimIntent` records only that an id was claimed, not an outcome. | The outcome lives in `actions`, which the host already stores; a second copy could disagree. A duplicate that arrives while the first is in flight has no outcome yet, and `actions` already shows it `pending` to a push host. |
| **S6** | Renderer conformance has no confirmation case. | **Task 10 adds it** to the shared renderer cases, with the queue and rate cases, run by both browser suites. | LF-22 acceptance: "the renderer conformance suites cover both". |

## The refusal order on the host

After this plan, `handleIntent` runs, in order (new steps in bold):

1. H1 install lookup.
2. H2 `checkOffered` (now also the shape of `intentId` and `confirmed`, I.4).
3. **H2a confirmation** (C.4).
4. **H2b claim** (I.6).
5. For an action: H7 limit, then **H7a busy** (B.1), then the `admit` load.
6. H3/H4 `authorize(intent, viewer, context)`.
7. H5 pending, H6 `dispatch(intent, viewer, context)` (**bounded by `dispatchTimeoutMs`**, B.3), H7 record, H8 re-render, H9 answer.

The claim comes before the busy check, so a concurrent duplicate is reported `duplicate`, not `busy`. Both come before `authorize`, so a policy with side effects runs once per intent id.

---

## C — Confirmation (LF-22; Tasks 3, 4, 10)

- **Problem for any app.** A surface mounted without `confirm` dispatches a confirm-required action with no prompt (`src/surface/core.ts:336`). The host cannot tell a confirmed intent from an unconfirmed one.
- **C.1 Surface refusal.** In `raise`, when `meta.confirm` is true and `options.confirm` is absent, the core calls neither `onIntent` nor any local write and reports `{ type: "emit-rejected", nodeId, event, reason: "no-confirm" }`. `emit` returns `undefined`. The event kind is `emit-rejected` with an open `reason`; plan 047's missing `onNavigate` uses the same kind with reason `no-navigate`.
- **C.2 The confirmed origin.** After `confirm` resolves `true`, the core builds a second frozen origin `{ ...origin, confirmed: true }` and hands it to `onIntent`. A direct emit of an action that is not confirm-required carries no `confirmed`. A cancelled or failed confirmation sends nothing.
- **C.3 Wire form.** `IntentOrigin` gains `confirmed?: true`. Only the literal `true` is valid.
- **C.4 Host refusal (H2a).** After H2 and before the claim and `authorize`, for an action whose `ActionFacts.confirm` is true in the served validator's facts and whose `origin.confirmed !== true`: raise `intent-refused` (`unconfirmed`), record `refused` (reason `"Not confirmed"`) under the key the tree offered, following plan 041's rule (an existing entry for that key is kept and the frame returned as given), and re-render through `finishRefusal`. `setState` has no confirm flag and is unaffected.
- **Validation.** `checkOffered` rejects `confirmed` other than `true` as `invalid-prop` at `/origin/confirmed`.
- **Limits.** None.
- **Law.** 4. A forged post can set `confirmed: true`; it then reaches `authorize` like a confirmed press, and nothing more. It cannot skip `authorize`. Held by `unconfirmed_confirm_required_action_is_refused_before_authorize` and `emit_without_confirm_hook_refuses_a_confirm_required_action`.
- **Spec text.** §8 origin: "`confirmed: true` is set by the renderer only after the confirmation hook approved; it is a claim, not proof, and the host's `authorize` decides." §11: "Without the hook, a confirm-required action is not emitted and `emit-rejected` (`no-confirm`) is reported" replaces "Without the hook, emission is unchanged". §7.7 gains H2a. §8 "Confirmation is UI, authorisation is the host's" is restated with S2.
- **Migration headings.** "A confirm-required action needs `confirm`" (Task 3) and "The host refuses an unconfirmed action" (Task 4). A host and its client upgrade together; there is no opt-out flag.

## I — Intent identity and exactly-once dispatch (LF-23; Tasks 3, 5)

- **Problem for any app.** The revision is the only replay guard, and a skipped render keeps it (`src/host/render.ts:251-254`), so the same post is accepted twice. Every host otherwise builds the same claim.
- **I.1 Wire form.** `IntentOrigin` gains `intentId?: string`, minted per emit by the surface core.
- **I.2 Grammar and sources.** 16 to 64 characters of `[A-Za-z0-9_-]`. `/react` and `/dom` default to 16 bytes from `crypto.getRandomValues`, base64url-encoded (22 characters). A bare core defaults to 22 characters from `Math.random`, documented as not unpredictable; an app embedding a bare core in a shared scope passes its own source.
- **I.3 Stability.** One id per user act. A held emit (Q.4) and a delayed send (R.2) keep the id minted when the user acted. A transport retry of one post reuses it.
- **I.4 Validation.** `checkOffered` rejects a non-string or off-grammar `intentId` as `invalid-prop` at `/origin/intentId`. An origin without it still passes, so `createPreview().intent` (`src/preview/session.ts:208`) and the MCP `set_state` tool keep working.
- **I.5 Store method.**
  ```ts
  interface Store {
    /**
     * Optional (spec §7.4): records `intentId` as claimed within one `(placementId, scope)`, atomically, and
     * resolves `true` only for its first claim. A store may forget claims made at a revision below the newest it
     * has seen for that placement and scope, and may keep at most the newest 1,024.
     */
    claimIntent?(placementId: string, scope: string, intentId: string, revision: number): Promise<boolean>;
  }
  ```
  `memoryStore` and `fileStore` implement it: claims for the newest revision only, at most 1,024 per `(placementId, scope)`, oldest first out. `fileStore` keeps its one-writer assumption (`src/store/fs/index.ts:76`).
- **I.6 Host step (H2b).** When the store has the method, after H2a and before H7 and `authorize`, for `setState` and actions: an origin without `intentId` is refused (`invalid-prop` at `/origin/intentId`), so the guard cannot be skipped by omitting the id. `false` returns `{ ok: true, value: { served, actions } }` as passed in and raises `intent-refused` (`duplicate`). Nothing is authorised, written or dispatched, and no store read or render runs.
- **I.7 Semantics.** The library guarantees **at most one dispatch per intent id**. If the host fails between the claim and `dispatch`, a retry with the same id is a duplicate and the operation did not run; the user acts again. Exactly-once effects need the operation to honour the idempotency key (X.3). The guide says both.
- **I.8 Without the method.** Behaviour is as today, and `docs/host.md` says so (LF-23 acceptance).
- **Limits.** 64 characters per id; 1,024 claims per placement and scope in the reference stores.
- **Law.** 4. The claim is scoped by placement and scope, so a viewer can consume ids only in a scope its own posts already reach. Pre-claiming another viewer's id in a shared scope needs that id, which only the other viewer's browser saw (122 bits from `getRandomValues`). A forged post with a fresh id is a fresh intent and still meets H2–H4. Held by `store_suite_catches_a_claim_that_is_not_scoped`, `origin_without_intent_id_is_refused_when_the_store_claims` and `check_offered_rejects_a_malformed_intent_id_or_confirmed`.
- **Spec text.** §8 and §9 define the field; §7.4 defines the method; §7.7 gains H2b. "A confirmation is one-time because its intent id is."

## B — Busy and the dispatch bound (LF-23; Task 6)

- **B.1 Busy (H7a).** For an action, after the H7 limit check and before the `admit` load and `authorize`: when `actions[key]` (key from the tree) has `status: "pending"` in the `actions` passed in, raise `intent-refused` (`busy`) and return `{ ok: true, value: { served, actions } }` as given. The pending entry is not touched.
- **B.2 Scope of B.1.** A host that serialises calls per placement (spec §7.7 rule 1; plan 045's session) sees a pending entry only when it stores the map the H5 push published. The check protects a host that does not serialise and costs one map read.
- **B.3 Timeout.** `IntentArgs.dispatchTimeoutMs?: number`, a positive integer up to 2,147,483,647. When given, H6 races `dispatch` against `setTimeout`. If the timer wins, the action is recorded `failed` with reason `"The action timed out"`, `action-failed` is raised with `error: "TimeoutError"`, and the call re-renders and returns. The timer is cleared when `dispatch` settles first. Without the option no timer exists, and an invalid value is `invalid-prop` at `/dispatchTimeoutMs` before H1.
- **B.4 Late result.** Ignored; nothing is recorded after the call returned. The operation keeps running, so it must be idempotent; the guide says so and points at the idempotency key.
- **B.5 No `AbortSignal`.** Declined for 0.5.0: it adds `AbortController` to `/host` and an operation that ignores it still runs. Backlog entry if an adopter asks.
- **Law.** 4. `busy` is read from the host's own `actions`, never the post. A timed-out action is never `ok`.
- **Spec text.** §7.7 H6 (the bound) and H7 (busy).
- **Globals.** The `host` row of `README.md:44-58` becomes `setTimeout`, `clearTimeout`, `console`.
- **Migration heading.** "A pending action refuses a second run" (Task 6).

## X — The intent context and the idempotency key (LF-24, LF-23; Task 7)

- **X.1 Shape.**
  ```ts
  export type IntentContext = Readonly<{
    origin: IntentOrigin;            // the checked origin
    placementId: string;             // served.placementId
    scope: string;                   // served.scope
    package: Readonly<{ id: string; version: string; hash: string }>; // served.package
    resultKey?: string;              // actions: the key the tree offered
    idempotencyKey?: string;         // present when origin.intentId is
  }>;
  authorize: (intent: Intent, viewer: V, context: IntentContext) => boolean | Promise<boolean>;
  dispatch: (intent: Intent, viewer: V, context: IntentContext) => unknown;
  ```
  One frozen object, built after the checks, passed to both callbacks. A two-argument function stays assignable.
- **X.2 Source.** Every field comes from the host's `served` record and the origin `checkOffered` accepted, never from the posted intent.
- **X.3 Key.** `idempotencyKey = digest([placementId, scope, package.hash, origin.nodeId, origin.event, origin.intentId])`: the lowercase hex SHA-256 of the canonical JSON of that array (`src/pack/hash.ts:455`). It holds no viewer and no arguments. An app whose scope is shared between viewers binds it to the subject before use, so one viewer's key never returns another's stored result. A vector file joins `conformance/hash/`.
- **Law.** 4. The context is information for the policy, not a grant. A forged `intentId` changes only the poster's own key.
- **Spec text.** §7.7 H3, H4 and H6 name the third argument.

## Q — Emits sent one at a time (LF-42; Task 8)

- **Problem for any app.** Two fast emits from one revision: the second is refused as stale (`src/validate/offered.ts:34-35`, `docs/renderer.md:505-507`), and the slower the link the more input is lost.
- **Q.1 In flight.** A host emit is in flight from the call to `onIntent` until the thenable it returned settles, either way. A non-thenable return is not in flight (today's behaviour).
- **Q.2 Promise contract.** A transport resolves `onIntent`'s promise after the answering frame has been passed to the surface (`core.accept` or `<Surface tree>`), or after the refusal or error is known. Plan 045's helper meets it.
- **Q.3 Hold.** A host intent emitted while one is in flight is held, in order. `SurfaceCoreOptions.emitQueue?: number`, an integer from 0 to 16, default 16; 0 turns the queue off and restores today's behaviour. Confirmation runs when the user acts, before the hold; `setLocal` and compound `local` writes apply when the user acts and are never held. `emit` returns a promise that settles when the held emit is sent and settles, or is dropped; it never rejects.
- **Q.4 Release.** When the in-flight emit settles, the core takes the next held emit against the tree it has accepted by then:
  - core detached: drop, reason `unmounted`;
  - another `surfaceId`: drop, `surface-replaced`;
  - the node is absent, or no longer offers that event: drop, `not-offered`;
  - otherwise complete the node's offered intent again with the held value and the current `local`. If it equals the held intent by `sameJson`, raise it with that tree's `surfaceId` and `revision` and the held `intentId` and `confirmed`. Otherwise drop, `not-offered`.
- **Q.5 Overflow.** A seventeenth held emit is dropped at once with `queue-full`.
- **Q.6 Event.** `{ type: "emit-dropped", nodeId, event, reason: "not-offered" | "surface-replaced" | "queue-full" | "unmounted" }`.
- **Q.7 Equality, not name.** Matching on node and event alone is rejected: a toggle whose offered value flipped would send the opposite of what the user pressed.
- **Law.** 4. H2 is unchanged; a re-raised emit is an offer the current tree makes, so the host sees nothing it would not accept from a fresh press. Held by `held_emit_whose_offered_intent_changed_is_dropped` and hostSuite's stale-revision case.
- **Spec text.** §11 states the rule and that only the surface core re-raises; `docs/renderer.md:505-507` is rewritten; `docs/host.md` states Q.2.
- **Migration heading.** "Emits are sent one at a time" (Task 8).

## R — Event rates (LF-42; Task 9)

- **R.1 Format.** A definition's event may declare `debounceMs` or `throttleMs`: an integer from 16 to 5,000. Both together, a value out of bounds, or either on an event whose `carries` is absent (nothing a later value replaces) is `invalid-document` at install, at the field's pointer.
  ```json
  { "events": { "onInput": { "carries": "string", "debounceMs": 250 } } }
  ```
- **R.2 Behaviour.** Debounce: the host intent is sent once the event has been quiet for the period, with the last value. Throttle: the first value is sent at once, then the last value at the end of each window if a newer one arrived. The delayed send keeps the id minted for the act that supplied its value; confirmation, if the action is confirm-required, runs when the delayed send fires, then the emit enters the queue of Q.
- **R.3 Never delayed.** `setLocal` and compound `local` writes apply on each act.
- **R.4 Detach.** A pending send is dropped with `emit-dropped` (`unmounted`).
- **R.5 Timers.** `SurfaceCoreOptions.timers?: { setTimeout(run: () => void, ms: number): unknown; clearTimeout(handle: unknown): void }`. `/react` and `/dom` pass the platform's. A core without timers sends at once.
- **R.6 Ownership.** The rate belongs to the event definition, not the input, so a shortcut or a drop that raises a node's own event (plan 052) inherits it.
- **Limits.** One timer per node and event.
- **Law.** 1 and 4. Bounded numbers the core reads; they change when an offered intent is sent, never what is offered.
- **Spec text.** §5 defines the fields; §11 the behaviour. Corpus cases join `conformance/corpus/catalog/`.

## F — A failed `onIntent` (backlog; Task 2)

- **F.1** `SurfaceEvent` gains `{ type: "intent-failed"; nodeId: string; event: string }`, raised by `settled()` when `onIntent` throws or its promise rejects, on the direct and the confirmed path. `emit` still never throws and its promise never rejects. With no `onEvent`, nothing is allocated.
- **F.2** No intent, argument or error text is carried (rule 4). The queue (Q.1) releases on the same signal.
- **Spec text.** §11 "Observability".

## S — `hostSuite()` (LF-64; Task 11)

- **S.1 API.**
  ```ts
  hostSuite<Session>(options: {
    sessions: readonly [Session, Session];   // two viewers' sessions; the second must not reach the first's surface
    open(session: Session): Promise<UiTree>; // load the fixture surface for a session
    post(intent: Intent, origin: IntentOrigin, session: Session): Promise<{ refused: boolean }>;
    dispatched(): number | Promise<number>;  // operations started so far
    capabilities: Capabilities;               // to find confirm-required actions
    hold?(): () => void;                      // the next dispatch waits until the returned release is called
    skip?: readonly HostCaseName[];
  }): ConformanceCase[];
  ```
  It imports nothing from `/host`: it completes offered intents with the root export's helpers and mints its own ids, so it proves a backend not written in TypeScript.
- **S.2 Cases.** Each posts one refusal and checks `refused` and that `dispatched()` did not move: stale revision; an intent the tree did not offer; changed arguments on an offered action; an unconfirmed confirm-required action; a duplicate intent id (in sequence and concurrently, at most one dispatch); a second run while the first is held (`dispatched()` stays at one until release); another session's surface.
- **S.3 Fail closed.** A case whose precondition is unmet (no confirm-required action in the tree, no `hold`) fails unless its name is in `skip`, as `runnerSuite`'s isolation cases do.
- **S.4 Open list.** Cases are one internal list; plan 047 appends "a posted `navigate` is refused" and plan 051 the forged-handle case. The host guide says a minor release may add a case and an `intent-refused` reason.
- **Spec text.** §13 lists the suite; `docs/conformance.md` gains "Prove your intent endpoint".

---

## Declaration changes

All in `scripts/release/api/register-0.5.0.json`.

| Declaration | Kind | Task | Migration heading |
|---|---|---|---|
| `SurfaceEvent` (`intent-failed`) | widened | 2 | — |
| `IntentOrigin` (`intentId`, `confirmed`) | widened | 3 | — |
| `SurfaceCoreOptions` (`intentId`) | widened | 3 | — |
| `SurfaceEvent` (`emit-rejected` reason `no-confirm`) | widened | 3 | — |
| Emission of a confirm-required action without `confirm` | changed | 3 | "A confirm-required action needs `confirm`" |
| `HostEvent` (`intent-refused` reason `unconfirmed`) | widened | 4 | — |
| `handleIntent` refuses an unconfirmed confirm-required action | changed | 4 | "The host refuses an unconfirmed action" |
| `Store.claimIntent` | added | 5 | — |
| `HostEvent` (reason `duplicate`) | widened | 5 | — |
| `IntentArgs` (`dispatchTimeoutMs`) | widened | 6 | — |
| `HostEvent` (reason `busy`) | widened | 6 | — |
| `handleIntent` refuses an action whose key is pending | changed | 6 | "A pending action refuses a second run" |
| `IntentContext` | added | 7 | — |
| `IntentArgs` (`authorize`, `dispatch` third argument) | widened | 7 | — |
| `SurfaceCoreOptions` (`emitQueue`) | widened | 8 | — |
| `SurfaceEvent` (`emit-dropped`) | widened | 8 | — |
| Emit ordering (held, not dropped) | changed | 8 | "Emits are sent one at a time" |
| `Definition` event `debounceMs`, `throttleMs` | added | 9 | — |
| `SurfaceCoreOptions` (`timers`) | widened | 9 | — |
| Catalog JSON Schema hash | changed | 9 | — (optional fields; no stored document breaks) |
| `hostSuite`, `HostCaseName` | added | 11 | — |
| `README.md` globals: `host` gains `setTimeout`, `clearTimeout` | changed | 6 | — |

### As shipped

The release register (`scripts/release/api/register-0.5.0.json`) is the record; it allows one entry per declaration, so the rows above were merged when built. Departures, each recorded in its task's notes:

- **I.2.** `/react` and `/dom` mint 22 random bytes, one base64url character from each byte's low six bits (132 bits), not 16 bytes base64url-encoded. The grammar and the length are as ruled (Task 3).
- **`IntentArgs`** is registered `changed`, carrying the busy break and its heading "A pending action refuses a second run", with `dispatchTimeoutMs` and the third argument in its reason. `handleIntent` carries the confirmation and claim break under "The host refuses an unconfirmed action" (Tasks 6, 7).
- **`SurfaceCoreOptions`** is registered `changed` and carries "Emits are sent one at a time"; `intentId`, `emitQueue` and `timers` are in its reason (Tasks 3, 8, 9).
- **`Store`** is registered `widened` for `claimIntent`, and `BrowserFixtures` `changed` for the `queue` fixture (Tasks 5, 10).
- **`hostSuite()`** adds a baseline case, `host_runs_an_offered_action`, and exports `HostSuiteOptions` (Task 11).
- **`PreviewProps`** and **`Preview`** are `widened` with `confirm` and `onEvent` (Task 11a, impact finding F1).

## Checks each later task holds

- **Emit path.** `surface_core_work_per_arrival_and_event_is_unchanged` (`src/__tests__/surface-core-work.test.ts`): Task 2 and Task 8 hold the counts (no allocation with nothing in flight); Task 3 changes them by the one id call and records the new count; Task 9 adds no timer for an unrated event.
- **Host overhead.** `bench/host.bench.ts` within 0.2 ms: Task 4 (one map lookup), Task 5 (one store round trip, a new row), Task 6 (no timer without the option), Task 7 (one digest of six short strings, a new row).
- **No wall clock in `bun run check`** (rule 5): Tasks 6, 8 and 9 use injected timers.

## What a forged post can do, per addition

| Addition | A forged post can | It cannot | Held by |
|---|---|---|---|
| `confirmed` | reach `authorize` as if confirmed | skip `authorize` or `checkOffered` | `unconfirmed_confirm_required_action_is_refused_before_authorize` |
| `intentId` | choose its own id; collide only with ids it already knows in a scope it reaches | dispatch twice with one id; consume another placement's or scope's ids | `same_intent_posted_twice_dispatches_once`, `store_suite_catches_a_claim_that_is_not_scoped` |
| Claim required with `claimIntent` | — | bypass the claim by omitting the id | `origin_without_intent_id_is_refused_when_the_store_claims` |
| `busy` | — | start a second run of a pending key | `action_with_a_pending_result_key_is_busy` |
| `IntentContext` | change its own `idempotencyKey` through its id | change any other field (read from `served`) | `authorize_and_dispatch_receive_the_context` |
| Emit queue | nothing new: the host sees ordinary offers | send an intent the current tree does not offer | `held_emit_whose_offered_intent_changed_is_dropped`, hostSuite stale case |
| `debounceMs`, `throttleMs` | — (catalog data, not posted) | run code or change what is offered | `catalog_rejects_both_rates_or_a_rate_out_of_bounds` |
| `intent-failed` | — | read values through the event | `intent_failed_carries_no_values` |

## Options considered and rejected

- A host-minted confirmation challenge inside `handleIntent` (a second post with a one-time token): an approval flow (§14) that needs storage and expiry; the context lets an app build it in `authorize`.
- Keeping double submits wholly the host's (`docs/host.md:260`): every host builds the same claim, and only the surface can mint the id.
- Rewriting a stale origin's revision on the host: would accept an intent the current tree may not offer (H2).
- Storing the outcome with the claim (S5): a second copy of `actions` that can disagree.
- Claiming after `authorize`: two concurrent posts would both authorise.
- `crypto.randomUUID` as the adapters' default: missing outside secure contexts.
- An `AbortSignal` on the context (B.5): a new `/host` global for a signal an operation may ignore.
- Rates on the tree per node: a widget author would tune timers; the primitive knows how it fires.

## Findings for later tasks

- **Plan 045 Task (LF-62).** Its helper "resolves when `send` does" (plan 045 line 440); Q.2 needs it to resolve after the answering frame is passed to the surface. Amend there when it starts.
- **Preview and MCP.** `createPreview().intent` and `set_state` send origins without `intentId` or `confirmed` and do not run H2a or H2b. That is correct for authoring (no real dispatch) and is recorded for Task 12.
- **`fileStore` claims** live beside state per placement and scope; Task 5 picks the file layout and writes claims the way `putState` writes state.
