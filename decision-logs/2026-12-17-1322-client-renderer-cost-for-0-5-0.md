---
date: 2026-12-17 13:22
status: approved
decision_about: "Plan 057: client renderer cost and memory — the design for Tasks 2 to 9a, the motion-mark timing of Task 7 (a change of spec §11 meaning), and the provisional budgets of the two new bench stages"
proposed_by: "agent (plan 057 Task 1)"
explicitly_approved_by_user: true
---

# Decision: Client renderer cost for 0.5.0

## Decision

1. Plan 057 Tasks 2 to 9a build the shapes of [`plans/evidence/057-client-cost-design.md`](../plans/evidence/057-client-cost-design.md) as written: a tree-identity memo in `surfaceAttributes`; shared frozen empty `events` and `style` values and per-catalog slot classes in the context build; one `WeakMap` record per tree node in the core, carrying the responsive answer; no `Node` pass-through component in `/react`; the motion question asked before the diff; the focus snapshot split by index; the validator gated in Chromium and changed only where a paired run earns it; and a new Task 9a that skips an append's in-place prefix in `validatePatched` and in the core (the plan 050 F5 handoff). No task is declined.
2. Task 7 changes when `data-lf-motion` is set (spec §11 "Motion"): the adapter reads no computed style and forces no layout in the first commit; it sets the mark on the wrapper and portal one animation frame after the frame that first styles the tree. A revision that arrives before the mark draws without enter motion. A surface without animation frames is marked at once.
3. The budgets of `bench/surface-core.bench.ts` and `bench/surface-cost.bench.ts` in [`057-baseline.md`](../plans/evidence/057-baseline.md) § "Proposed budgets" are adopted as provisional. Task 10 sets the final figures from a run on a host that meets plan 049's quiet rule.

## Context

The owner's client performance audit of 2026-12-04 found `<Surface>` costing about 2× hand-written React to mount and 2.5× its heap, and named the per-render tree walk, per-node allocations in the context build, three per-node maps, the pass-through component, the motion diff and the forced style read, and the focus snapshot's per-element DOM call. The owner's instruction of the same day put all of it in the release (now 0.5.0, decision 2026-12-05). Plan 057 Task 1 measured it again on the tree plan 049 left, under plan 049's gate rule, before any change.

## Approval

- Proposed by: agent, in plan 057 Task 1.
- Approved by user: Yes.
- Approval evidence: on 2026-12-17 the owner answered three questions: the design note "Approve as written", Task 7's motion-mark timing "Approve", and the budgets "Approve as provisional".

## Alternatives Considered

1. **Decline Task 9** (the validator in V8) — offered, not taken. The Chromium-to-Bun gap measured 1.02–1.37×, smaller than plan 049's 1.2–1.7×, but the task already changes code only where a paired run in both engines earns it.
2. **Keep the forced style read in `motion.gate`** (decline Task 7) — not taken: the read is 18.7% of a cap mount's attributed samples and moves the whole style pass into the commit. The first tree still never animates in under the new timing.
3. **Read the style in the next frame, then mark** — rejected in the design: it still forces the pass, and the following frame restyles the marked elements.
4. **Retake the baseline on a quiet host before approving budgets** — not taken: `cpu` and `count` budgets hold on a loaded host, `wall` and `ratio` misses are only reported, and Task 10 sets the final figures on a quiet run.
5. **Fold the every-change stream fix into Task 4, or fix only `validatePatched`** — rejected: plan 050 measured that `validatePatched` alone leaves about 730 ms, and the core's passes are rewritten by Task 4, so the skip is its own task after it.

## Rationale and Evidence

- Every audit row still shows its cost on the baseline: `surfaceAttributes` 9.2% of a cap update; `getPropertyValue` 18.7% of a cap mount; the motion `diff` 2.7%; the core retaining 1,428 B per node (up from 1,252–1,359 B, from plans 051–053's context fields); `<Surface>` heap 3.1× hand-written React's and `/dom`'s 1.56×; a focused cap update 3.3–4.7× an unfocused one; the every-change stream at 759.7 ms CPU against a 500 ms target.
- The three variants draw identical element counts (963 and 7,133), so the ratios compare the same DOM.
- The host ran at load 30 to 61 from an unrelated build campaign. Heap figures repeated within 10 B; milliseconds swung (the cap mount ratio read 2.19×, 4.45× and 2.29×). Hence `wall` and `ratio` budgets stay unproved until Task 10.
- No format, catalog, stored document, host contract or exported declaration changes in any task, so no register entry is needed. Task 3's shared frozen empty `style` is the one observable identity change, handled in that task's docs.

## References

- `plans/057-Phase-7-Part-AR-Client-Renderer-Cost-And-Memory.md` — the plan, with Task 1's notes and amended citations.
- `plans/evidence/057-baseline.md`, `plans/evidence/057-surface-cost.md` — the measurements and proposed budgets.
- `plans/evidence/057-client-cost-design.md` — the shapes, the law each touches and what holds it.
- `decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md` — the budget classes and the quiet rule.
- `decision-logs/2026-12-05-1641-release-0-5-0-scope-extension.md` — plan 057 in 0.5.0.
- `plans/evidence/050-impact-analysis.md` F5 — the every-change stream handoff.

## Consequences

- Tasks 2 to 9a proceed; Task 7 corrects spec §11 "Motion", `docs/renderer.md` and `docs/styling.md` in the same task, and `docs/adopters-0.5.md` and `CHANGELOG.md` note the timing.
- `bun run bench` gains two stages whose `cpu` and `count` budgets fail on a miss from now on.
- Revisit Task 7 if a browser engine in the motion suites plays an enter on the first tree under the new timing; revisit the budgets in Task 10.
