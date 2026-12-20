---
date: 2026-12-20 20:15
status: approved
decision_about: "Plan 057 Task 10: the final budgets of the two client-cost stages, the every-change stream gate, and the focus cost that Task 8 left (which became Task 9b, a change of spec §11 meaning)"
proposed_by: "agent (plan 057 Task 10)"
explicitly_approved_by_user: true
---

# Decision: Final client-cost budgets and a bounded focus snapshot

## Decision

1. The budgets of `bench/surface-core.bench.ts` and `bench/surface-cost.bench.ts` are set to the final figures of [`057-baseline.md`](../plans/evidence/057-baseline.md) § "After Task 10" › "Final budgets". These figures replace the provisional ones of [the plan 057 Task 1 decision](2026-12-17-1322-client-renderer-cost-for-0-5-0.md).
2. `bench/stream-e2e.bench.ts` gates `streamE2e.4003.everyChange.cpuMs` under 500 ms as a `cpu` budget. This closes plan 050 F5.
3. The focused one-row update is not accepted at 2× the unfocused one. Plan 057 gains Task 9b. The focus snapshot walks out from the focused element and keeps the 32 tabbable candidates nearest it on each side. When an update removes every kept candidate on a side that held more, focus moves to the first tabbable element in or after the nearest surviving ancestor, else the last one before it, else the wrapper (spec §11, "The focus snapshot is bounded"). `openOverlay` keeps an unbounded snapshot.

## Context

Task 10 sets the final budgets from a quiet run after Tasks 2 to 9a. Tasks 8 and 9a each handed it a finding. Task 8 left the focused update at 1.9–2.0× the unfocused one, against a target of within 20%. Task 9a left the every-change stream row ungated, waiting for a quiet host. On 2026-12-19 and 2026-12-20 the host ran at load 2.4 to 3. Another project's pilot still used 1.2 to 2 cores, so the host never met plan 049's rule of at most 1.0 foreign core.

## Approval

- Proposed by: agent, in plan 057 Task 10.
- Approved by user: Yes.
- Approval evidence: on 2026-12-19 the owner answered three questions. The budgets: "Confirm as proposed". The stream gate: "Gate at 500 ms CPU now". Task 8's options (backlog them, add a task for the cheapest, or accept 2×): "I do not accept 2x and we do everything necessary to get the performance back". The owner set the goal of the bounded snapshot, and its shape is the agent's (Task 9b).
- One figure moved after approval, under the rule the owner confirmed. The focused-update `wall` budget is 4 ms, not the 8 ms proposed, because Task 9b brought its quiet median from 3.6 to 1.8–1.9 ms.

## Alternatives Considered

1. **Backlog Task 8's options and state 2× in the cost table** (recommended to the owner). Not taken.
2. **Fold the nested-surface probe into the one query.** It is about 7% of the focused update's samples, and it leaves the query over every element, which is the 29.5%.
3. **Keep the full list, and build `after` and `before` only when focus was lost.** It removes the copies, but the query stays.
4. **An exact old order through a `MutationObserver`.** Rejected: rebuilding the previous order from the records takes more code than the rare loss path is worth.
5. **Keep the provisional budgets until a host meets the rule.** Not taken. The near-quiet run is what this host gives, and `wall` and `ratio` misses are only printed outside a qualifying run.

## Rationale and Evidence

- The paired A/B against `fa107cf`: the focused cap update went to 0.529× [0.528, 0.543] for `<Surface>` and 0.543× [0.514, 0.563] for `/dom`. The unfocused update and the heap did not move.
- The bound changes where focus goes only when an update removes the focused element and all 32 candidates on a side that held more. Within the bound, focus goes exactly where the unbounded snapshot sent it (`the_snapshot_equals_the_position_compare_for_every_focus_place`).
- The every-change row read 306–361 ms CPU at load 3 and 395–487 ms at load 15–20. A `cpu` budget fails on any host, so a run at load above about 20 can fail it. The owner accepted that.

## References

- `plans/057-Phase-7-Part-AR-Client-Renderer-Cost-And-Memory.md`: Tasks 8, 9a, 9b and 10.
- `plans/evidence/057-baseline.md` § "After Task 9b" and § "After Task 10"; `plans/evidence/057-surface-cost-final.md`.
- `decision-logs/2026-12-17-1322-client-renderer-cost-for-0-5-0.md`: the provisional budgets.
- `decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md`: the budget classes and the quiet rule.

## Consequences

- `bun run bench` enforces the new `cpu` and `count` figures on every host, and the `wall` and `ratio` figures on a qualifying run.
- Spec §11, `docs/renderer.md`, `docs/adopters-0.5.md` and `CHANGELOG.md` state the 32-candidate bound and its fallback.
- Revisit the bound if a reference host reports focus landing in the ancestor after a bulk removal where it expected the next survivor.
