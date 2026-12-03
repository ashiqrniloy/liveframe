---
date: 2026-12-03 12:57
status: approved
decision_about: "Benchmark gate rule, CI bench enforcement, G29 and platform dispositions for 0.5.0"
proposed_by: agent
explicitly_approved_by_user: true
---

# Decision: The benchmark gate rule and the 0.5.0 release gates

## Decision

1. **Gate rule (two-class).** Budgets on process CPU time (`cpu`) or on a count (`count`) are enforced on every run, on every host. Budgets on wall time (`wall`) or on a thin ratio (`ratio`) are enforced only in a stage where processes outside the stage's own process tree used **1.0 core or less**. The stage's process tree includes the browsers and child processes it starts. The named host is the owner's workstation: AMD Ryzen 9 PRO 7940HS, 16 logical CPUs, Linux (CachyOS), Bun 1.4.x. A stage that does not qualify is re-run on its own, up to three times. A missed budget on a qualifying run is final: it is never retried, and it reopens the owning plan's task. A record is a clean pass when every stage has one qualifying run with exit 0. This rule supersedes the quiet definition in [the plan 032 decision](2026-11-09-2106-close-plan-032-task-3-on-partial-quiet-host-proof.md): whole-host CPU below 10%, benchmark included. Under the [0.5.0 scope decision](2026-11-24-2209-release-0-5-0-scope.md)'s 1.0 criteria, "a clean quiet-host benchmark pass" now means a clean pass under this rule.
2. **CI enforcement.** CI's bench step drops `continue-on-error`. It fails on any missed `cpu` or `count` budget on every push. `wall` and `ratio` budgets are never enforced on CI; they are judged only in the recorded release run (plan 049 Task 10). Before enforcing, plan 049 Task 2 checks one CI run. A `cpu` budget that misses only because of the CI runner's hardware is reported to the owner and is not loosened. A note in Task 2 makes it release-run-only.
3. **G29.** The owner declines the native Windows forced-colours and assistive-technology audit again for 0.5.0 ("For now, ignore windows. Record for later support"). The owner owns the gap. The backlog entry stays open at P2 as later Windows support. `CHANGELOG.md` 0.5.0 lists it as a known limitation. Plan 049 Task 7 still writes `plans/evidence/049-g29-audit.md` as the extended definition, with every result cell empty.
4. **Platforms.** A red macOS or Windows job for `@arnilo/liveframe-runner-quickjs`, `-starter` or `-a2ui` does not block 0.5.0. The READMEs claim only platforms whose job is green, and `CHANGELOG.md` 0.5.0 lists each failing case and its cause as a known limitation. The runner is called an isolation boundary on a platform only if its kill-on-timeout and recovery cases pass there.
5. **Open items of plans 043–048.** No whole LF item was declined or moved, so Tasks 9 and 13 count every LF item as delivered. Two parts are excluded by decision:
   - LF-36's 1.5× byte bound moved to plan 050 ([decision 2026-11-29](2026-11-29-0216-incremental-acceptance-pull-stream-and-hydration.md)). Plan 046 gates 2.5× instead.
   - LF-43's "larger events" was declined in favour of a selection whose value never grows with the collection ([decision 2026-11-30](2026-11-30-1058-carriers-navigation-and-parent-kinds-for-0-5-0.md), option 7).
   LF-26 and LF-36 were scoped as 0.5.0 halves ([scope decision](2026-11-24-2209-release-0-5-0-scope.md)). Their other halves are not counted as missing.

No budget is relaxed by this decision. Every threshold keeps its figure. Only the condition under which a `wall` or `ratio` threshold is judged changes.

## Context

LF-41 asks for a benchmark gate that can pass and that CI enforces. The quiet-host rule has not produced a clean pass since 0.2.2. Each release closed its bench task on partial evidence through an owner decision log (plans 025, 032, 040, 042). On the 16-CPU host, one bench stage uses about 1.2 cores (7.5%) and the idle desktop 0.4–0.5 cores (3%), so the 10% rule leaves almost no margin. On a 4-CPU CI runner, one bench thread alone is 25% of the host, so that rule can never pass there. CI runs `bun run bench` with `continue-on-error: true` (`.github/workflows/ci.yml`), so no budget fails CI today.

## Approval

- Proposed by: agent (plan 049 Task 1's two-class proposal, with the threshold, retry count and process-tree rule added after the evidence review).
- Approved by user: Yes
- Approval evidence (2026-12-03, answers to four explicit options):
  - Gate rule: "Two-class, ≤ 1.0 core (Recommended)".
  - CI: "CPU + count on CI (Recommended)".
  - G29: "For now, ignore windows. Record for later support".
  - Platforms: "Document, don't block (Recommended)".

## Alternatives Considered

1. **Keep whole-host CPU below 10%, benchmark included.** Not selected. It has failed in every release since 0.2.2, and it cannot pass on a 4-CPU CI runner.
2. **Two-class with a 0.5-core threshold** (the plan's draft flag). Not selected. The idle desktop alone uses 0.4–0.5 cores, so a stage would rarely qualify.
3. **Gate everything on paired ratios against the last tag (`bench/ab.ts`).** Not selected as the only rule. Its control was unusable at load 6–28, and adopters plan on absolute budgets.
4. **A dedicated bare-metal runner.** Not taken up. It costs money and upkeep, and the two-class rule does not need one.
5. **CI enforces counts only.** Not selected. A CPU regression would then surface only in the release run. The CI-hardware risk is handled by the check in item 2.
6. **G29: the owner runs it, or names someone.** Not selected for 0.5.0.
7. **A red platform job blocks the release.** Not selected. Today only Linux is claimed, so documenting a failure is no regression.

## Rationale and Evidence

- Process CPU time counts only the cycles the bench process ran (`bench/metrics.ts`, `timed()`). A busy host moves it far less than wall time. Counts (render counts, round trips, operations) are deterministic. Both are fair to enforce everywhere.
- `scripts/bench-quiet.ts` already records "Other processes (cores)" per stage: host busy time minus the stage's own user and system time. In [the plan 040 Task 8 rerun](../plans/evidence/040-bench-task-8-rerun.md), the non-browser stages read 0.47–1.35 cores and the browser stages (`css`, `dom`, `motion`) 1.18–2.94. In [the plan 040 best attempt](../plans/evidence/040-bench-attempt-best.md), the non-browser stages read 0.35–1.88 and the browser stages 2.03–3.28. The browser stages read high in every record. This is consistent with their Chromium processes being counted as "other". The measurement must therefore cover the stage's whole process tree (plan 049 Task 2), or no browser stage can qualify. This is an inference from the figures, not yet confirmed in code.
- A 1.0-core threshold leaves room for the idle desktop (0.4–0.5 cores) with about half a core of margin. It is still far below the loads under which the absolute gates failed (load 6–39 in plans 022–042).
- [The plan 042 loaded record](../plans/evidence/042-bench-attempt-loaded.md), at 5–12 foreign cores, shows which gates fail under load: the absolute validator, render, css starter-switch and QuickJS wall gates, and the pack-libraries and composed-6-layers ratios. Those are the `wall` and `ratio` classes this rule judges only on a qualifying stage.
- The existing `cpu` budgets (for example the 20 rows of `plans/evidence/034-baseline.md` §4) were measured on the named host. A CI runner may be slower, so plan 049 Task 2 checks one CI run before relying on them.

## References

- `plans/049-Phase-7-Part-AJ-Release-0-5-0.md` Task 1; `plans/requests/synapta-0.4.0-requests.md` LF-41.
- `scripts/bench-quiet.ts` (the current rule, exit codes, and the `foreign` figure); `bench/metrics.ts` (`timed()`, `budget()`); `.github/workflows/ci.yml` (the bench step).
- `plans/evidence/040-bench-attempt-best.md`, `plans/evidence/040-bench-task-8-rerun.md`, `plans/evidence/042-bench-attempt-loaded.md`.
- [Plan 032 decision](2026-11-09-2106-close-plan-032-task-3-on-partial-quiet-host-proof.md), [plan 040 decision](2026-11-21-2218-close-plan-040-task-5-on-partial-benchmark-evidence.md), [plan 042 decision](2026-11-24-0103-close-plan-042-task-7-on-partial-benchmark-evidence.md).
- `plans/evidence/020-g29-audit.md` (the G29 definition; the earlier waiver).
- `plans/backlog.md`: "Re-run the full benchmark suite on a quiet host", "Gate the remaining request-time pipeline budgets in `bench/host.bench.ts`", "Later-phase gaps from the Phase 0 reports" (G29), "Run the new packages on macOS and Windows".

## Consequences

- Plan 049 Task 2:
  - Adds the class argument to `budget()` and a per-stage qualification flag (`LIVEFRAME_BENCH_ENFORCE_WALL=1`).
  - Measures foreign CPU over the stage's whole process tree.
  - Re-runs a non-qualifying stage up to three times.
  - Changes `bench-quiet.ts`'s threshold flag from whole-host percent to foreign cores (`--max-foreign 1.0`).
  - Removes `continue-on-error` from CI after one CI run checks the `cpu` budgets.
- Plan 049 Task 10 records its pass under this rule. If no clean pass comes after the allowed attempts, the best record goes to Task 13 and the open entries stay open under a new decision log.
- Some `assert` gates in bench files do not go through `budget()` (for example in `bench/starter-content.bench.ts`, `css-csp.bench.ts` and `stream-loop.bench.ts`). Task 2's classification must cover them too, or a wall assert would still fail CI.
- Revisit if a qualifying stage still misses on unchanged code, as `core-queue.full` did at 1.47–1.62 µs/node against 1.5. The validator gate's headroom stays an owner threshold decision under backlog "Decide the validator gate's headroom and run bench stages independently".
- G29 and any red platform appear in `CHANGELOG.md` 0.5.0 as known limitations.
