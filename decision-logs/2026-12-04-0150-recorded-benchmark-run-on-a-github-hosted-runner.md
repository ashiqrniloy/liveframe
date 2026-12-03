---
date: 2026-12-04 01:50
status: approved
decision_about: "Where the recorded release benchmark run happens"
proposed_by: agent
explicitly_approved_by_user: true
---

# Decision: The recorded benchmark run happens on a GitHub-hosted runner

## Decision

The recorded release run (`bun scripts/bench-quiet.ts`, plan 049 Task 10 and every later release) runs on a GitHub-hosted `ubuntu-latest` runner, through a manually dispatched workflow, `.github/workflows/bench.yml`. The named host of [the 2026-12-03 decision](2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md) item 1, the owner's workstation, is replaced by that runner. Everything else in item 1 stays: the two budget classes, the 1.0-core qualification of `wall` and `ratio` budgets, the three re-runs of a stage that does not qualify, a miss on a qualifying run being final, and no budget relaxed.

## Context

Task 10 needs, for every stage, a run in which processes outside the stage used at most 1.0 core. On 2026-12-04 the workstation had 4–5 busy cores from the owner's other work (two `clay-server` e2e processes, two tilt `podman` builds, another session's `liveframe mcp` test). The owner said: "A quiet host is not possible. This happens every time and I do not need this." No recorded run has been a clean pass since 0.2.2, and the reason has always been host load.

## Approval

- Proposed by: agent, as option 1 of two ("run the recorded release run on a GitHub Actions runner"; option 2 was to stop treating wall-time budgets as release gates).
- Approved by user: Yes
- Approval evidence (2026-12-04): "Go with option 1".

## Alternatives Considered

1. **Keep the workstation as the named host and wait for quiet.** Not selected: the owner says it is never quiet.
2. **Stop gating `wall` and `ratio` budgets; judge them by an A/B against the last tag in the same run.** Not selected. The `bench/ab.ts` control was unusable at load 6–28, so it would miss small regressions, and adopters plan on absolute budgets.
3. **A dedicated bare-metal runner.** Not taken up, for the same reason as in the 2026-12-03 decision: it costs money and upkeep.
4. **Pin the bench to CPUs the other workloads do not use (`taskset`, cgroups).** Not selected: the other workloads are not pinned, so they would still share those CPUs unless the owner's own services were reconfigured.

## Rationale and Evidence

- A GitHub-hosted runner is a fresh VM per job that runs only the job, so the "other cores" figure that `bench-quiet.ts` measures is the runner's own idle work, not the owner's workloads.
- `bench-quiet.ts` already measures qualification per stage from `/proc`, so it works unchanged on a Linux runner and records the runner's CPU model and count in the record header.
- The existing `check` job cannot host the run: its last push run on `main` (run 47156369644, 2026-12-03) was cancelled at the job's 75-minute limit during `demo:test`, before the bench step. A separate job keeps the record's time apart from the check's.
- Assumption, not yet checked: the runner's CPU is slower than the Ryzen 9 PRO 7940HS on which the budgets were set. A stage that misses only because of the runner's hardware is reported to the owner, as item 2 of the 2026-12-03 decision already says for `cpu` budgets. It is not loosened.

## References

- [Decision 2026-12-03](2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md), items 1 and 2.
- `scripts/bench-quiet.ts` (the rule, qualification and record), `scripts/bench.ts` (the stage list).
- `.github/workflows/ci.yml` (the `check` job and its 75-minute limit); `.github/workflows/bench.yml` (new).
- `plans/049-Phase-7-Part-AJ-Release-0-5-0.md` Task 10.

## Consequences

- Plan 049 Task 10 dispatches `bench.yml` on the release commit and commits the record the workflow uploads as `plans/evidence/049-bench.md`.
- The run needs a push of `main` and a `workflow_dispatch`; nothing is published.
- The same run is the first CI evidence of the `cpu` budgets that plan 049 Task 2 left unchecked.
- Revisit if the runner's own figures vary between dispatches on unchanged code by more than a budget's margin, which would mean the runner is not quiet enough either.
