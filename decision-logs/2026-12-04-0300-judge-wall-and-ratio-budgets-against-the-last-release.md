---
date: 2026-12-04 03:00
status: approved
decision_about: "How the recorded run judges wall and ratio budgets on hardware that changes between runs"
proposed_by: agent
explicitly_approved_by_user: true
---

# Decision: Judge missed wall and ratio budgets against the last release on the same runner

## Decision

In the recorded run, `cpu` and `count` budgets stay fixed limits, enforced as before. A `wall` or `ratio` budget is first read against its fixed limit. When a qualifying run misses it, the stage is run three more times on the head and three times on the last release (`--base`, now `v0.4.1`), interleaved on the same runner, and the budget is a regression only if the head misses it in more of those runs than the base does. If the base cannot run the stage, the fixed limit decides. No threshold changes. This amends item 1 of [the 2026-12-03 decision](2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md) and settles the revisit condition of [the 2026-12-04 runner decision](2026-12-04-0150-recorded-benchmark-run-on-a-github-hosted-runner.md).

## Context

Two recorded runs on GitHub-hosted runners (plan 049 Task 10) landed on different CPUs: Intel Xeon Platinum 8573C, then AMD EPYC 9V74. On the Xeon, four `wall` and `ratio` budgets missed. On the EPYC, those four passed and `pack-libraries` missed (7.5% against 5%; it read 4.9% on the Xeon on unchanged code). An A/B on one runner showed `v0.4.1` itself missing the validator (1.764 µs/node against 1.5) and render (3.500 against 3) budgets on that hardware. The budgets were set on the owner's Ryzen 9 PRO 7940HS, so a fixed wall limit judges the runner's CPU as much as the code.

## Approval

- Proposed by: agent, as option 1 of four after the two attempts: "Judge the time and ratio budgets against `v0.4.1` measured in the same job. CPU and count budgets stay as fixed limits; for the rest, 'not slower than the last release on this machine' is the gate. Runner hardware then doesn't matter."
- Approved by user: Yes
- Approval evidence (2026-12-04): "Go with option 1 yes".
- The counting rule (three interleaved pairs; a regression when the head misses more often than the base) is the agent's implementation of that option, stated to the owner with the result.

## Alternatives Considered

1. **Set budgets per runner CPU.** Not selected: it changes thresholds, and GitHub does not let a job choose its CPU.
2. **Widen the near-limit gates and re-run.** Not selected: it relaxes budgets.
3. **Release 0.5.0 without a performance proof.** Not selected.
4. **Gate every emitted metric by a paired bootstrap interval (`bench/ab.ts`).** Not selected as the gate: budgets are not keyed to metric names, many metrics are not budgets, and on the quiet runner its 2% gates were mostly inconclusive. It stays as the evidence tool (`bench.yml`'s `ab` job).

## Rationale and Evidence

- Comparing only missed budgets keeps the fixed limits meaningful: a budget that passes on the runner needs nothing more.
- Head and base run the same bench code (the head's `bench/` copied into a worktree of the base, as `bench/ab.ts` does), so a budget's message is the same on both sides once its figures are masked. That masked message identifies the budget.
- Interleaving the pairs cancels drift over the job. Counting misses, not comparing medians, keeps the rule readable: "the release missed it as often on this machine".
- A budget whose stage the base cannot run (it uses an API newer than the base) is a 0.5.0 addition. Those budgets were set in plan 049 Tasks 4 and 5 with about 2× headroom over the measured figures (`plans/evidence/049-scale-baseline.md`), so their fixed limit is fair on slower hardware.
- Evidence: `plans/evidence/049-bench-attempt-1.md`, `049-bench-attempt-2.md`, `049-bench-ab-v0-4-1.md`.

## References

- `scripts/bench-quiet.ts` (`verdict`, `softMisses`, `judge`, `--base`); `bench/metrics.ts` (`budget`); `.github/workflows/bench.yml`.
- `plans/049-Phase-7-Part-AJ-Release-0-5-0.md` Task 10 notes.

## Consequences

- `wall` and `ratio` budgets never throw in a bench process. `bun run bench` and CI print them, and only the recorded run judges them. `LIVEFRAME_BENCH_ENFORCE_WALL` is removed: a stage now runs every budget even after a `wall` miss.
- The recorded run needs the base's history (`fetch-depth: 0`) and installs it once, when the first miss needs it.
- After 0.5.0 is released, `--base` moves to `v0.5.0`, and the budgets new in 0.5.0 become comparable.
- Risk: a budget that both versions miss by a wide margin passes. The record lists every compared budget with both counts, so the owner sees it.
