---
date: 2026-11-26 00:37
status: approved
decision_about: "The 0.5.0 intent boundary: confirmation, intent identity, busy and timeout, the intent context, the emit queue, event rates, a failed onIntent and hostSuite()"
proposed_by: agent
explicitly_approved_by_user: true
---

# Decision: Intent boundary for 0.5.0

## Decision

Plan 044 builds the intent boundary as written in [`plans/evidence/044-intent-boundary-design.md`](../plans/evidence/044-intent-boundary-design.md). The rules in that note numbered `C.*`, `I.*`, `B.*`, `X.*`, `Q.*`, `R.*`, `F.*` and `S.*` are the contract for Tasks 2–11. The rulings:

1. **S1. "Confirm-required" means the action's resolved `confirm: true`.** `irreversible` stays presentation only, and spec §7.1, §8 and §11 keep their wording on it. LF-22's acceptance is read with "confirm-required" in place of "irreversible".
2. **S2. `origin.confirmed: true` is a renderer assertion, not proof.** A host-minted one-time confirmation token stays the app's (spec §14 "approval flows"). The host guide shows the token checked in `authorize` using the intent context.
3. **S3. Only the surface core may raise a held emit from a newer tree**, and only when the same node offers, for the same event, an intent equal to the held one (`sameJson`). Spec §7.7 H2 is unchanged: the host and a transport never rewrite an origin.
4. **S4. The id source and the timers are injected.** `SurfaceCoreOptions.intentId` and `SurfaceCoreOptions.timers` are new options. `/react` and `/dom` use `crypto.getRandomValues` and the platform timers. A bare core mints ids with `Math.random` and sends rated events at once. `/surface` keeps no non-ECMAScript globals.
5. **S5. A duplicate returns `{ ok: true, value: { served, actions } }` as passed in** and raises `intent-refused` (`duplicate`). `Store.claimIntent(placementId, scope, intentId, revision)` records only the claim. The library guarantees at most one dispatch per intent id. Exactly-once effects need the operation to honour the idempotency key.
6. **S6. The shared renderer conformance cases gain confirmation, queue and rate cases** (Task 10), and both browser suites run them.
7. **Refusal order.** `handleIntent` runs, in order: the offered check (H2), the confirmation check (H2a), the claim (H2b), the busy check for an action (H7a, after the H7 limit check), `authorize`, then `dispatch`.
8. **Dispatch bound.** `dispatchTimeoutMs` ships: past it the action is recorded `failed` with the reason "The action timed out", and a late result is ignored. The `host` row of the README globals table gains `setTimeout` and `clearTimeout`, which are read only when the option is passed. **No `AbortSignal`** goes on the context. The guide tells the operation to be idempotent, and the signal goes to the backlog.
9. **The idempotency key** is the lowercase hex SHA-256 of the canonical JSON of `[placementId, scope, package.hash, origin.nodeId, origin.event, origin.intentId]`. It holds no viewer and no arguments. An app whose scope is shared between viewers binds the key to the subject itself.
10. **Event rates.** `debounceMs` and `throttleMs` are integers from 16 to 5,000, and an event declares at most one of them. Either one on an event with no `carries` is `invalid-document`. These two optional catalog fields are the only stored-format change in this plan. Origins and intents are never stored.

## Context

The Synapta 0.4.0 requests (LF-22, LF-23, LF-24, LF-42, LF-64) and one backlog entry ask for these changes. The 0.5.0 scope decision ([`2026-11-24-2209-release-0-5-0-scope.md`](2026-11-24-2209-release-0-5-0-scope.md)) put all of them in plan 044. It allows two breaks this plan uses: "host contracts: the intent origin" and "emits sent one at a time". The problems behind the requests:

- A surface mounted without `confirm` dispatches a confirm-required action with no prompt (`src/surface/core.ts:336`).
- The revision is the only replay guard (`src/validate/offered.ts:34-35`), and a skipped render keeps the revision (`src/host/render.ts:251-254`).
- `authorize` and `dispatch` receive only `(intent, viewer)` (`src/host/intent.ts:268-292`).
- A second fast emit is refused as stale (`docs/renderer.md:505-507`).

Plan 044's survey found six points that needed a ruling (S1–S6).

## Boundary with spec §14 (restated)

The library adds an identity (`intentId`), interfaces (`Store.claimIntent`, `IntentContext`, `hostSuite()`) and a refusal order. It holds no authority. These stay the app's:

- `authorize`;
- approval flows, including any confirmation token;
- the storage backend behind a claim;
- what an operation does with its idempotency key.

No item was declined.

## Approval

- Proposed by: agent (plan 044 Task 1 design note).
- Approved by user: Yes.
- Approval evidence: on 2026-11-26 the owner answered the three Task 1 questions:
  - S1: "confirm: true only (Recommended)".
  - Dispatch bound: "Timeout, no AbortSignal (Recommended)".
  - S2–S5 and the refusal order: "Approve as written".

## Alternatives Considered

1. **`irreversible` implies `confirm`.** Not selected: it changes every app's prompts with no opt-out, and the spec makes the two flags independent on purpose. An app gets the same effect by setting both flags.
2. **A host-minted confirmation challenge inside `handleIntent`.** Not selected: it is an approval flow (spec §14) and needs storage and expiry. The intent context lets an app build it in `authorize`.
3. **Leave double submits wholly to the host.** Not selected: every host would build the same claim, and only the surface can mint the id.
4. **Rewrite a stale origin's revision on the host.** Not selected: the host would accept an intent the current tree may not offer (H2).
5. **Store the outcome with the claim.** Not selected: it would be a second copy of `actions` that can disagree with the first.
6. **Claim after `authorize`.** Not selected: two concurrent posts would both authorise.
7. **`crypto.randomUUID` as the adapters' default id source.** Not selected: browsers provide it only in secure contexts, so plain `http:` pages other than localhost lack it. `getRandomValues` has no such limit.
8. **An `AbortSignal` on the context, or no timeout at all.** Not selected: the signal adds a `/host` global for something an operation may ignore. Having no bound leaves an action pending for ever.
9. **Match a held emit on node and event name only.** Not selected: if a toggle's offered value flipped in the new tree, the core would send the opposite of what the user pressed.

## Rationale and Evidence

- Spec §7.1 (`docs/spec.md:714`) says `irreversible` "does not force the renderer's confirmation hook".
- Law 4 (spec §2) means nothing the browser sends grants authority. So `confirmed` and `intentId` are data the host re-checks, and `authorize` still decides.
- `README.md:44-58` gives `/surface` no non-ECMAScript globals, and CI checks that table (`src/__tests__/portability.test.ts`). That is why ids and timers are injected.
- The compiled validator already carries each action's `confirm` flag (`ActionFacts`, `src/validate/compile.ts:111`). The host's check reads the same source the surface reads.
- `Store.putStateIf` (plan 037) is the precedent for an optional store method that is atomic per placement and scope.
- `src/pack/hash.ts` `digest` already computes SHA-256 of canonical JSON, so the idempotency key needs no new hasher.
- The secure-context limit on `crypto.randomUUID` is from general web-platform knowledge. It was not re-checked against current documentation for this log.

## References

- `plans/evidence/044-intent-boundary-design.md`: the full design, the declaration table, the per-task checks and the forged-post table.
- `plans/044-Phase-7-Part-AE-Intent-Boundary.md`: the plan and its findings S1–S6.
- `plans/requests/synapta-0.4.0-requests.md`: LF-22, LF-23, LF-24, LF-42, LF-64.
- `decision-logs/2026-11-24-2209-release-0-5-0-scope.md`: the allowed breaks.
- `docs/spec.md` §7.1, §7.7, §8, §11, §14; `docs/host.md:190-262`; `docs/renderer.md:495-510`.

## Consequences

- Hosts and clients upgrade together. Four headings go into `docs/migration-0.5.md`:
  - "A confirm-required action needs `confirm`";
  - "The host refuses an unconfirmed action";
  - "A pending action refuses a second run";
  - "Emits are sent one at a time".
- Plan 045's transport helper must resolve `onIntent` only after the answering frame reaches the surface (design Q.2). Plan 045 is amended when it starts.
- Plan 047 reuses `emit-rejected` for a missing `onNavigate`. Plans 047 and 051 append cases to `hostSuite()` and reasons to `intent-refused`.
- Revisit this decision if an adopter needs operations cancelled at the timeout (`AbortSignal`), or needs `irreversible` to force a prompt.
