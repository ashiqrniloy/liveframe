---
date: 2026-12-04 03:53
status: approved
decision_about: "How the recorded run judges a missed wall or ratio budget that the base cannot reach"
proposed_by: agent
explicitly_approved_by_user: true
---

# Decision: A budget the base cannot reach is judged by the majority of the head's runs

## Decision

In the recorded run's comparison against the last release ([decision 2026-12-04, 03:00](2026-12-04-0300-judge-wall-and-ratio-budgets-against-the-last-release.md)), a missed `wall` or `ratio` budget that the base never reaches is a regression when most of the head's three re-runs miss it. Before, the fixed limit stood on the one qualifying run. A budget the base does reach keeps the counting rule. No threshold changes. The `streamElements` take-per-push budget, which failed this way, reopens its owning task: plan 046 Task 5, followed up as plan 049 Task 10a.

## Context

Attempt 4 of plan 049 Task 10 (`plans/evidence/049-bench-attempt-4.md`, Intel Xeon 6975P-C) failed on two budgets whose stages `v0.4.1` cannot run past, because the head's bench code calls 0.5.0 APIs:
- `dom-production`'s `/dom` mount ratio against `/react`: the bench imports `openOverlay`, from plan 048. It missed on the qualifying run, then in 0 of 3 re-runs.
- `streamElements, a take per push`, at 3.09× against 3×: the bench calls `stream.take()`, plan 046's pull stream. It missed in 3 of 3 re-runs. Across four runner CPUs it read 3.04×, under 3×, under 3× and 3.09×; on the workstation it read 3.00×.

## Approval

- Proposed by: agent, as one of three options.
- Approved by user: Yes
- Approval evidence (2026-12-04): the owner chose "Head majority (Recommended)". It read: "With no base, the head's own 3 re-runs decide: the budget fails if the head misses it in 2 or more. /dom passes; streamElements still fails, so plan 046's task is reopened to make take-per-push cheaper."

## Alternatives Considered

1. **Head majority and a new 3.5× take-per-push limit.** Not selected: it relaxes a budget.
2. **Keep the fixed limit and reopen both owning tasks.** Not selected: a single miss followed by three passes is noise, not a regression.

## Rationale and Evidence

- The re-runs already exist: the comparison runs the head three times whether or not the base reaches the budget. A majority of them is the head's own evidence.
- Without `--base` the single recorded run is the only head run, so a miss still fails.
- After 0.5.0 ships, `--base v0.5.0` reaches these budgets, and the counting rule applies to them.

## References

- `scripts/bench-quiet.ts` (`judge`); `src/__tests__/bench-harness.test.ts` (`a_missed_wall_budget_fails_only_when_the_head_misses_it_more_often_than_the_base`).
- `plans/evidence/049-bench-attempt-4.md`; `bench/stream-elements.bench.ts`; `bench/dom.bench.ts`.
- `plans/046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md` Task 5.

## Consequences

- `dom-production`'s attempt 4 miss would pass under this rule. `streamElements, a take per push` would still fail, so plan 049 Task 10a makes it hold 3× before Task 10's next recorded run.
