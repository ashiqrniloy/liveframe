---
date: 2026-11-27 22:43
status: approved
decision_about: "Host session, served record, store additions and client transport for 0.5.0 (plan 045)"
proposed_by: "agent"
explicitly_approved_by_user: true
---

# Decision: Persist the served surface as a verified-on-revive record, serialise sessions through a compare-and-set store, and ship a core-free client transport

## Decision

Adopt `plans/evidence/045-host-session-design.md`. `Served` splits into a JSON `ServedRecord` (`liveframe-served/1`) and process-local parts. `reviveServed` recompiles the validator only from the package it reads and verifies by the record's `{ id, version, hash }`. Per-render facts move to a `Rendered` result. `createSession(wiring, servedStore)` holds only its two arguments and serialises writers through `ServedStore.put`, a compare-and-set on a `SessionRecord.version`. `Store` gains an optional `load`, a paged `listPlacements`, optional `listPackages` and `listVersions`, and an optional `deletePackage` that keeps a tombstone, so a deleted version can never take other content. A page shares one `resolve` call by keying answers on a library-built `SourceCall.id` (`=== alias` for a single render). `/surface` gains a framework-free `createTransport` that hands trees to the adapter and never holds a surface core.

## Context

Synapta's widget host is a stateless BFF with several replicas (request LF-28). `Served` holds a process-local validator that `checkOffered` trusts, so it cannot cross a process boundary: a restarted or second replica loses the patch chain and the tree it checks intents against. Spec §7.7 Rule 1 and `decision-logs/2026-11-08-1115-stateless-host-pipeline.md` forbid library-held state, and LF-28 asks for a session that "serialises per placement and scope". LF-30 asks for fewer store round trips and one `resolve` per page. LF-33 asks for tenancy proof, paging and package listing and deletion. LF-62 asks for the browser half of a host. Two backlog items (a skipped render carrying a stale `patch`, and no manifest on `Served`) fall into the same shapes. The 0.5.0 scope decision already includes all of these, the break group "the `Served` shape, the `Store` interface (including a paged `listPlacements`)" and the stored format `liveframe-served/1`.

## Approval

- Proposed by: agent, plan 045 Task 1.
- Approved by user: Yes.
- Approval evidence, 2026-11-27. The owner answered three questions about the design note:
  - On `deletePackage`: "Tombstone (Recommended)".
  - On batching `resolve`: "call.id key (Recommended)".
  - On the rest of the design: "Approve and log (Recommended)". That covers the session serialising through the store's compare-and-set, revive compiling only from the verified package, the compare on `SessionRecord.version`, the paged `listPlacements`, the core-free transport and the amendments to Tasks 2–10.

## Alternatives Considered

1. **An in-process lock or queue per key in `createSession`.** Not selected. It is the state §7.7 Rule 1 forbids, and it serialises nothing across replicas.
2. **Carry the manifest on the record and compile from it** (the request's wording). Not selected. A tampered record could widen what `checkOffered` accepts (law 2).
3. **Persist the compiled validator.** Not selected. It is closures, not data.
4. **Skip tree validation on revive, or sign records with an HMAC.** Not selected. The store is untrusted (§7.4 Rule 1). Signing keys are the app's, and revive's checks already bound a forged record to what widget code could produce.
5. **Compare `ServedStore.put` on the tree revision.** Not selected. `handleIntent` can change `actions` without a new revision when its re-render fails, so two writers could both win.
6. **A nested `{ [placementId]: { [alias]: … } }` answer, or an array in call order, for `resolve`.** Not selected. Both break every host's resolver, and an array turns a misordered answer into silent cross-placement data.
7. **`deletePackage` frees the version.** Not selected. New content could then load under an old `(id, version)` for an unpinned placement or a stored record.
8. **An unpaged `listPlacements` kept beside an optional paged method.** Not selected. It keeps two listings, and the unbounded one stays the default.
9. **A transport that owns a surface core, or ships `fetch`, SSE or WebSocket code.** Not selected. That would mean two cores per React surface and transport protocols in a host-API-free subpath (§14).

## Rationale and Evidence

- **State has one home.** The compare-and-set is the only place every replica shares. `createSession` keeps no reference beyond `(wiring, servedStore)`, so Rule 1 stands as written plus one sentence. This amends the 2026-11-08 decision only in that sentence, and only by naming `ServedStore` as where a host may keep the state the earlier decision already gave the host.
- **Trust is re-derived, never read.** Revive takes the package from `Store` and `verified`, and the record's hash acts as a pin. It compiles from that verified manifest, validates the tree once with the host's limits and checks the revision. It registers the validator and the tree, so R9 and `checkOffered` reuse them (`src/host/render.ts:21`, `src/validate/offered.ts:18`).
- **The batch key is additive.** `SourceCall.id === alias` for `renderPlacement`, so no existing resolver changes. `JSON.stringify([index, alias])` cannot collide. A resolver keyed by alias for a page fails closed (`failed`).
- **Tombstones keep §7.4's invariant**, that a second hash under an existing `(id, version)` is refused, true after a delete, for the price of about 100 bytes per deleted version.
- **Cost of a host with no in-process `Served`**: one `ServedStore.get`, one package read (hits `verified`), one manifest-half validator compile (the catalog half is memoised in `compileValidator`), one whole-tree validation and one `put`. Task 3 measures it (`reviveServed` bench row). A host-owned validator cache follows only if that row calls for one.
- Not researched externally: no third-party library is involved. The evidence is the repository's own code, spec and prior decisions.

## References

- `plans/evidence/045-host-session-design.md`: rules D, P, T, N, L, G, K, Y and F, the security table, the declaration changes and the amendments.
- `plans/045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md`: the plan this decision governs.
- `decision-logs/2026-11-08-1115-stateless-host-pipeline.md`: the stateless pipeline, amended only as stated.
- `decision-logs/2026-11-24-2209-release-0-5-0-scope.md`: LF-28, LF-30, LF-33 and LF-62 in scope, the break group and `liveframe-served/1`.
- `decision-logs/2026-11-26-0037-intent-boundary-for-0-5-0.md`: `Store.claimIntent`, `IntentContext` and the emit queue that the session and transport rely on.
- `plans/requests/synapta-0.4.0-requests.md`: LF-28, LF-30, LF-33, LF-62 and LF-65.
- `src/host/types.ts`, `src/host/render.ts`, `src/host/intent.ts`, `src/store/load.ts`, `src/store/verified.ts`, `src/validate/offered.ts`, `examples/demo-host/server.ts` and `examples/demo-host/client.tsx`: the code the design changes.

## Consequences

- Positive: a multi-replica or restarting host keeps its patch chain and can check intents without trusting stored data. A skipped render can no longer resend an applied patch. Hosts lose the `hash → manifest` map. Database stores can serve a page in one round. Tenancy is testable. Every host stops rewriting the browser's revision and gap rules.
- Risks: `Served`, `renderPlacement`, `Handled`, `IntentArgs.publish` and `Store.listPlacements` break and need migration headings. Revive costs one tree validation per request on a stateless replica. Without `claimIntent`, two replicas can still dispatch one intent twice.
- Follow-up: Tasks 2–10 implement this with the amendments in the design note. Spec §7.7 Rule 1 and §14 carry the approved wording from Task 1.
- Revisit if the revive bench shows validator compilation dominating (then a host-owned validator cache), or if an adopter needs a delete that purges a version for good.
