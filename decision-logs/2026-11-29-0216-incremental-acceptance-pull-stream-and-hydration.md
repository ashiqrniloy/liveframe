---
date: 2026-11-29 02:16
status: approved
decision_about: "Plan 046: the acceptance record and validatePatched, the streamElements pull form, single-draw hydration with a portal declaration, and the streamed patch-byte bound"
proposed_by: "agent"
explicitly_approved_by_user: true
---

# Decision: Incremental acceptance, a pull stream and single-draw hydration for 0.5.0

## Decision

1. **Acceptance record (LF-35).** The compiled tree walk records each tree it accepts, in one module-private `WeakMap` keyed by tree object and by the validator's facts entry. The record holds the walk's totals (nodes, bytes, depth, expression nodes, the id index, the gated ids, the `refProps` references and the focus mark). A tree so recorded is not walked again by that validator while its totals fit the limits in use. The root gains `validatePatched(base, patch, validator, options?)`, which returns what `applyPatch` followed by `validateTree` returns, errors included. For a known base it checks only the nodes the patch touches. On success it **copies** the base's record to the result, so the base stays known.
2. **Pull form (LF-36).** `ElementStream.push(chunk)` returns `Result<{ readonly changed: boolean }>` and builds no tree. A new `take()` returns `{ tree, patch? }` (the stream's own patch from the last taken tree), or `undefined`. `end()` is unchanged. This is a break with a register entry and the migration heading "streamElements: push reports a change, take builds the tree".
3. **Portal declaration (LF-39).** `/react`'s `implement(definition, Component, { portal: true })` declares portal use. Only declared implementations receive `portal`, and they are the only ones drawn again after mount, so a hydrating `<Surface>` draws every other implementation once. `portal` leaves `ImplementationProps`. This is a break with a register entry and the migration heading "implement: declare portal use". `/dom` is unchanged.
4. **Byte bound (LF-36).** Plan 046's per-frame row takes one tree per 1,024 characters and is gated at under 2.5 times the document's bytes. The request's 1.5 times bound moves to plan 050, which adds a multi-node insert with LF-38 and tightens the gate.

These replace three spec statements: §9.1 "There is no renderer patch prop or incremental validation", the §7.2 `streamElements` contract ("After each chunk it returns a new `Result<UiTree>`"), and §11 "the tree is drawn a second time after mount with `portal` set". §10 gains the record and the rule that changing an accepted tree afterwards is a caller error. The tasks that build each change apply the text set out in the design note.

## Context

The Synapta 0.4.0 requests LF-35, LF-36 (0.5.0 half) and LF-39 were scoped into 0.5.0 by `decision-logs/2026-11-24-2209-release-0-5-0-scope.md`. Its break table already allows "the `ElementStream.push()` result, the `implement()` portal declaration" for plan 046 and leaves the exact shape to this plan's Task 1. The spec rules out incremental validation and single-draw hydration in so many words, so each item needed an owner decision before it could be built.

Measurements made for this decision (`plans/evidence/046-incremental-acceptance-design.md` M1 and M2; Bun 1.4.5, Ryzen 9 PRO 7940HS, load average 10 to 14):

- Accepting a one-row patch at 4,903 nodes takes 9.3 ms: `applyPatch` 1.0 (almost all an index rebuild), whole validation 5.4 to 5.6, reuse pass 0.9 and context build 1.6. The request reported 7.9 ms with 6.6 of validation.
- Copying the 4,903-entry id index takes 0.05 ms.
- Patch bytes of the 4,003-node stream, over the document: 3.10 times with one take per 128 characters, 2.26 times per 1,024 and about 2.05 times at any frame size. Each `insert` carries its key-path ids and operation fields. Gzip gives 1.7 to 2.5 times. A multi-node insert is estimated at 1.33 times per 1,024 characters.

## Approval

- Proposed by: agent (design note and four questions put to the owner).
- Approved by user: Yes.
- Approval evidence: the owner chose every recommended option in the Task 1 questions on 2026-11-29: "Copy (Recommended)" for the record, "Result<{ changed }>" for `push`, "Declare portal" for LF-39 and "2.5× now, 1.5× in 050" for the byte bound.

## Alternatives Considered

1. **Move the record on success** (the plan's first proposal). Not selected: it is strictly proportional to the patch, but the base becomes unknown and the record's maps are edited in place. The copy costs 0.05 ms at 4,903 nodes.
2. **Decline LF-35** and keep whole validation on every arrival. Not selected: validation is 60 % of accepting a patch near the node cap.
3. **`push(): Result<boolean>`.** Not selected: plan 054 (LF-58) would need a second break to report dropped nodes.
4. **Keep `push()` and add `take()` beside it** (additive). Not selected: two ways to read one stream, and the default still invites a diff per node.
5. **Keep two hydration draws** (decline LF-39). Not selected: 1,358 against 679 renders on the agent-home tree.
6. **Keep `portal` on every implementation and redraw declared ones only.** Not selected: an undeclared implementation would read a stale `undefined` with no error.
7. **A multi-node insert in plan 046**, keeping 1.5 times. Not selected: it widens `liveframe/tree-patch/1` in 0.5.0, which is LF-38's subject in plan 050.
8. **Record the byte ratio only, with no gate in 046.** Not selected: the gate keeps the stream's patch from regressing until plan 050 tightens it.
9. **Record streamed (taken) trees as accepted.** Not selected: it would add a third writer and trust the stream build in place of the walk. The client receives JSON, so the record would not help it.

## Rationale and Evidence

- **Law 2 holds.** A walk is skipped only for the very object this library copy's compiled walk (or `validatePatched`'s incremental success) returned `ok`, for a validator with this facts entry, with recorded totals within the caller's limits. A JSON copy, a tree from another realm, a wrapped validator, a validator from another copy and a replaced `validateTree` are all unknown and are walked. The incremental path decides only "accepted"; every error comes from the whole walk, so no error rule is written twice and spec §10's three implementations stay three.
- **The copy keeps the contract simple:** a known tree stays known, at about 10 ns a node against the walk's 1.1 µs.
- **The object `push` result** lets 0.6.0 add `errors` as a widening.
- **The typed portal declaration** turns a silent stale prop into a compile error. React re-renders context readers through memoized ancestors (React docs, `useContext` caveats), so only declared nodes redraw.
- **The byte bound** is unreachable by design with single-node inserts (about 2.05 times at any frame size). Gating at the measured ratio now, and at 1.5 times once the format can express a multi-node insert, keeps the gate honest.

## References

- `plans/evidence/046-incremental-acceptance-design.md`: rules A, V, S, H and B, both measurements, the spec text and the register table.
- `plans/046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md`: Task 1 and the tasks it amends.
- `plans/requests/synapta-0.4.0-requests.md`: LF-35, LF-36 and LF-39.
- `decision-logs/2026-11-24-2209-release-0-5-0-scope.md`: the allowed "Renderer" break group.
- `decision-logs/2026-10-30-1928-tree-patch-format.md`: patches stay optional, and the renderer takes a whole tree.
- `docs/spec.md:792-800` (§7.2), `:1428` and `:1434` (§9.1), `:1465` and `:1473` (§10), `:1631` (§11).
- `src/validate/tree.ts`, `src/validate/offered.ts`, `src/validate/patch.ts`, `src/surface/core.ts`, `src/sdk/stream.ts`, `src/react/renderer.tsx` and `src/react/implement.ts` at commit `6cabb66`.
- React documentation (`/reactjs/react.dev` via `ctx7`, 2026-11-29): `useSyncExternalStore` `getServerSnapshot`; `useContext` caveats on memoized children.
- `plans/evidence/042-stream-loop-baseline.md`: the 0.4.1 loop's figures.

## Consequences

- Tasks 2 to 9 build to rules A, V, S and H. Plan 046's Tasks 2, 3, 4, 5 and 7 are amended accordingly.
- Two breaks ship in 0.5.0, each with a register entry, a migration heading, a CHANGELOG line and an adopter checklist: `ElementStream.push` and `ImplementationProps`/`implement`.
- Plan 050 owns the multi-node insert and the 1.5 times byte gate.
- Revisit if the differential or fuzzed tests ever find the incremental path disagreeing with the whole walk and the fix needs a rule of its own. Also revisit if the record copy exceeds a tenth of the 1 ms gate at the node cap, or if a React release stops re-rendering context readers past memoized ancestors.
