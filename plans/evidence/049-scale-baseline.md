# Plan 049: budget classes and scale baselines

Plan 049 Task 2 wrote the class table below. Tasks 4 and 5 add the scale and page rows and their budgets.

## Budget classes (Task 2)

The [gate rule](../../decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md) puts every budget in one of four classes. `budget(ok, message, kind)` in `bench/metrics.ts` takes the class as a required argument, so a new budget cannot be left out.

- **`cpu`**: a figure in process CPU time (`timed().cpuMs`, `process.cpuUsage()`, or a median of CPU samples). Enforced on every host, CI included.
- **`count`**: a count, a byte size or memory growth (operations, patch bytes, render counts, RSS growth). Enforced on every host.
- **`wall`**: wall time (`performance.now()`, browser frame and commit times, cross-process round trips). Enforced only when `LIVEFRAME_BENCH_ENFORCE_WALL=1`. `scripts/bench-quiet.ts` sets it, and a run counts only if it qualifies. Anywhere else a miss prints `budget missed (wall, not enforced)`.
- **`ratio`**: a ratio of two timings with a thin margin (paired speedups, overhead percentages, `bench/stats.ts` verdicts). Enforced like `wall`.

A missed budget prints `budget missed (<class>[, not enforced]): <message>` before it throws. `scripts/bench-quiet.ts` reads that line to decide whether a run that did not qualify is repeated: it repeats a run only if every miss is `wall` or `ratio`.

Classification rules: a budget is classed by how its figure is measured, not by its name. CPU-time medians are `cpu` even when the name ends in `Ms`. A ratio of two CPU times is still `ratio`, because a thin margin moves with cache and clock effects that CPU time does not remove. The patch-bytes ratio of `bench/stream-e2e.bench.ts` is `count`, because both sides are byte counts.

### Budgets: 76 calls in 18 files

Totals: 23 `cpu`, 9 `count`, 31 `wall`, 13 `ratio`. Plan 049 Task 3 folded four single `host` calls into one table-driven call that gates 20 rows, so the `cpu` class holds 42 gated figures.

| Call | Condition | Class |
|---|---|---|
| `bench/a2ui.bench.ts:80` | `ms < 10` | wall |
| `bench/a2ui.bench.ts:81` | `rss < 1024 * 1024` | count |
| `bench/authoring.bench.ts:22` | `rss < mib` | count |
| `bench/css.bench.ts:87` | `cpuMs <= 2` | cpu |
| `bench/css.bench.ts:109` | `rackCpuMs <= 50` | cpu |
| `bench/css.bench.ts:130` | `max <= 16.67` | wall |
| `bench/css.bench.ts:148` | `max <= 16.67` | wall |
| `bench/css.bench.ts:163` | `reactMax <= 16.67` | wall |
| `bench/css.bench.ts:174` | `starterMax <= 16.67` | wall |
| `bench/css.bench.ts:181` | `densityMax <= 16.67` | wall |
| `bench/dom.bench.ts:90` | `verdict(ratio, 1) !== "fail"` | ratio |
| `bench/hash.bench.ts:83` | `hash1MiBCpuMs <= 50` | cpu |
| `bench/hash.bench.ts:145` | `packageAgentHomeCpuMs <= 5` | cpu |
| `bench/hash.bench.ts:150` | `packageAgentHomeSpeedup >= 2` | ratio |
| `bench/hash.bench.ts:186` | `renderKeyCpuMs <= 3` | cpu |
| `bench/hash.bench.ts:187` | `renderKeySpeedup >= 2` | ratio |
| `bench/hash.bench.ts:192` | `verifyCpuMs <= 20` | cpu |
| `bench/hash.bench.ts:197` | `bundleCpuMs <= 100` | cpu |
| `bench/host.bench.ts:292` | `pageMs <= twelveMs * 1.1` | ratio |
| `bench/host.bench.ts:300` | `overhead <= 0.2` | cpu |
| `bench/host.bench.ts:301` | `intentOverhead <= 0.2` | cpu |
| `bench/host.bench.ts:307` | `scanned <= 20` | cpu |
| `bench/host.bench.ts:388` | `httpAvgCpuMs <= 50` | cpu |
| `bench/host.bench.ts:686` | `load <= 0.8` | cpu |
| `bench/host.bench.ts:688` | `measured <= limit` over `pipelineRows`: the 20 rows of `plans/evidence/034-baseline.md` §4 (plan 049 Task 3) | cpu |
| `bench/host.bench.ts:691` | `homeRevive <= 12` | cpu |
| `bench/host.bench.ts:692` | `homeSessionMs <= 27` | cpu |
| `bench/motion.bench.ts:124` | `commitAdded <= MAX_ADDED_MS` | wall |
| `bench/motion.bench.ts:129` | `keyframeCommitAdded <= MAX_ADDED_MS` | wall |
| `bench/pack-libraries.bench.ts:113` | `librariesMs <= bundledMs` | ratio |
| `bench/pack-libraries.bench.ts:145` | `ratio <= 1.05` | ratio |
| `bench/patched.bench.ts:73` | `cpuMs < BUDGET_MS` | cpu |
| `bench/render.bench.ts:106` | `total <= 3` | wall |
| `bench/render.bench.ts:107` | `renderMs <= 2` | wall |
| `bench/render.bench.ts:125` | `elementsPerNode <= 3` | wall |
| `bench/render.bench.ts:272` | `composedRatio <= 1.1` | ratio |
| `bench/runner.bench.ts:179` | `inProcessOverhead <= 0.1` | cpu |
| `bench/runner.bench.ts:184` | `get("quickjsNone.agent-home").median <= 110` | wall |
| `bench/runner.bench.ts:189` | `get("quickjsNone.smallest").median <= 60` | wall |
| `bench/runner.bench.ts:194` | `get("quickjsPackage.agent-home").median <= 50` | wall |
| `bench/runner.bench.ts:199` | `get("quickjsPackage.smallest").median <= 4` | wall |
| `bench/runner.bench.ts:204` | `coldStart <= 60` | wall |
| `bench/runner.bench.ts:205` | `recovery <= 300` | wall |
| `bench/selection.bench.ts:45` | `liveFilterMedianMs <= 4` | wall |
| `bench/selection.bench.ts:56` | `emptyRowMedianMs <= 4` | wall |
| `bench/store-load.bench.ts:62` | `!cached \|\| verifications === 1` | count |
| `bench/stream-e2e.bench.ts:129` | `ms < BUDGET_MS` | wall |
| `bench/stream-e2e.bench.ts:130` | `ratio < BYTES_BUDGET` | count |
| `bench/stream-elements.bench.ts:110` | `ratio <= 3` | ratio |
| `bench/stream-elements.bench.ts:115` | `takeOnceRatio <= 3` | ratio |
| `bench/stream-elements.bench.ts:192` | `exprRatio <= 1.3` | ratio |
| `bench/stream-elements.bench.ts:197` | `exprStreamRatio <= 3` | ratio |
| `bench/streaming.bench.ts:168` | `windowPatchOps <= 42` | count |
| `bench/streaming.bench.ts:169` | `windowPatchBytes <= windowTreeBytes * 0.25` | count |
| `bench/streaming.bench.ts:379` | `created.renders === nodes && created.pass2Renders === 0` | count |
| `bench/streaming.bench.ts:384` | `hydrated.renders === nodes + declared && hydrated.pass2Renders === hydrated.declaredRedraws` | count |
| `bench/streaming.bench.ts:405` | `diffMs < 0.5` | wall |
| `bench/streaming.bench.ts:419` | `windowP95 < FRAME_MS` | wall |
| `bench/template.bench.ts:182` | `worst <= 25` | cpu |
| `bench/template.bench.ts:197` | `perNode <= 3` | wall |
| `bench/template.bench.ts:239` | `overhead <= 0.05` | ratio |
| `bench/template.bench.ts:261` | `validateCpuMs <= 5` | cpu |
| `bench/template.bench.ts:302` | `ms < 5` | wall |
| `bench/template.bench.ts:303` | `rssBytes < mib` | count |
| `bench/template.bench.ts:308` | `worstMs <= 50` | wall |
| `bench/validator.bench.ts:87` | `perNode <= 1.5` | wall |
| `bench/validator.bench.ts:89` | `propsSpeedup >= 2` | ratio |
| `bench/validator.bench.ts:179` | `median <= 0.5` | wall |
| `bench/validator.bench.ts:188` | `diffMedian <= 1.5` | wall |
| `bench/validator.bench.ts:233` | `hitMedian <= 0.25` | wall |
| `bench/validator.bench.ts:306` | `perNode <= 1.75` | wall |
| `bench/validator.bench.ts:397` | `setUs <= 1.5` | wall |
| `bench/validator.bench.ts:446` | `firstCompileCpuMs <= 20` | cpu |
| `bench/validator.bench.ts:451` | `catalogCpuMs <= 5` | cpu |
| `bench/validator.bench.ts:452` | `vocabularyCpuMs <= 1` | cpu |
| `bench/validator.bench.ts:453` | `manifestCpuMs <= 2` | cpu |


### Gates that were not `budget()` calls

Before Task 2, eight timing gates set a `failed` flag or threw instead of calling `budget()`. Each is now a classified `budget()` (included in the table above):

| Was | Now |
|---|---|
| `bench/validator.bench.ts` per-fixture `perNode > 1.5` and agent-home equal-work props `< 2×`, through `failed` | `wall` (µs/node) and `ratio` (props speedup) |
| `bench/validator.bench.ts` `compileValidator` reused-catalog median `> 0.25` ms, through `failed` | `wall` |
| `bench/validator.bench.ts` bindings `> 1.75` µs/node, through `failed` | `wall` |
| `bench/render.bench.ts` per-workload `> 3` µs/node and `> 2` ms, and agent-home elements `> 3` µs/node, through `failed` | `wall` |
| `bench/store-load.bench.ts` `throw` when the cached load verified more than once | `count` |

Each of the other `assert` and `throw` calls in `bench/` checks correctness, not a figure: a fixture loads, a tree validates, a patch round-trips, a browser reports no page error, or a limit refusal has the expected kind. These still fail the stage on any host, and `scripts/bench-quiet.ts` treats such a failure as final because no load can cause it. This includes the files that call no `budget()`: `starter-content`, `stream-loop` and `format-install` only record figures, and `css-csp` is excluded (below).

### Stages

`scripts/bench.ts` holds the one stage list, which `bun run bench` and `scripts/bench-quiet.ts` both read. `src/__tests__/bench-harness.test.ts` fails when a `bench/*.bench.ts` file is neither a stage nor excluded.

- **Before:** 18 stages in a `&&` chain (`package.json`), so the run stopped at the first failure. Plan 040's last full record (`plans/evidence/040-bench-task-8-rerun.md`) ran 15 of them.
- **After:** 21 stages, each in its own process. The three added stages run last, so the earlier stages keep their order:
  - `bench/store-load.bench.ts` (about 1 s): verified-cache reuse over 100 placements; its one-verification check is now a `count` budget.
  - `bench/format-install.bench.ts` (about 10 s): install-validator medians, recorded only.
  - `bench/authoring.bench.ts` (about 1 s): RSS growth when a 9 MiB inline draft is refused, a `count` budget.
- **Excluded:** `bench/css-csp.bench.ts`, plan 048 Task 12's strict-CSP evaluation prototype (`plans/evidence/048-strict-csp-evaluation.md`). It gates nothing and drives three browsers.
- **Run time:** the first full run of `bun run bench` on 2026-12-03 (Ryzen 9 PRO 7940HS, 16 logical CPUs, load average about 20 from the owner's other workloads) took 582 s. The longest stages were validator (102 s), css (92 s), dom (81 s) and motion (67 s). All 21 stages ran, and four exited 1 (below).

### First enforced run (2026-12-03, loaded host)

The harness worked as intended. Every stage ran after the first failure, and the missed `wall` and `ratio` budgets printed `not enforced`: `pack-libraries` 5.1% against 5%, `selection` live filter 4.05 ms against 4 ms, and three `runner` QuickJS rows. Four `cpu` budgets missed. They missed again in an `--only` re-run at load average 18.7:

| Stage | Budget | Run 1 | Re-run | Earlier record |
|---|---|---:|---:|---|
| `patched` | `patched.accept4900.cpuMs` < 1 ms | 1.322 | 1.074 | 0.61 (plan 046) |
| `template` | worst operator ≤ 25 ns/step | 33.85 | 29.36 | 9.38–9.76 (plan 041) |
| `host` | `renderPlacement` pipeline overhead ≤ 0.2 ms | 0.205 | 0.230 | 0.085–0.197 (plans 030–045) |
| `hash` | `verifyPackage` agent-home CPU ≤ 20 ms | 23.944 | 24.038 | 9.9–10.5 (plan 040), 18.8 (plan 034) |

### Request-time pipeline gates (plan 049 Task 3, 2026-12-03)

`bench/host.bench.ts` now gates all 20 rows of `plans/evidence/034-baseline.md` §4 at their confirmed budgets, as `cpu` budgets, from one `pipelineRows` table. Every row's metric is recorded before any row is gated, so one miss does not hide the rest. Five of the 20 were gated before. `host_bench_gates_every_budgeted_row` in `src/__tests__/bench-harness.test.ts` checks that the table matches the baseline's keys and limits.

The first gated run, `bun run bench --only host`, took 85 s at load average 18.6. It exited 1 at the known pipeline-overhead miss (0.223 ms against 0.2 ms, above) before it reached the table. A second run, `bun --conditions liveframe:source bench/host.bench.ts --json <file>`, at load average 34.6 reports misses without throwing. It read every row:

| Row | Budget (ms) | 2026-12-03, load 34.6 | Quiet record (plan 040 Task 8 re-run / best attempt) | Result |
|---|---:|---:|---:|---|
| `code_render_uncached_ms` | 60 | 54.467 | 21.870 / 21.658 | pass |
| `code_render_verified_ms` | 20 | **25.168** | 6.630 / 7.075 | **miss** (new gate) |
| `code_skipped_ms` | 8 | 6.725 | 2.218 / 2.366 | pass |
| `code_load_uncached_ms` | 30 | 23.358 | 8.897 / 9.612 | pass |
| `code_load_verified_ms` | 5 | **6.570** | 2.131 / 1.704 | **miss** (gated before Task 3) |
| `code_file_render_uncached_ms` | 60 | 44.232 | 17.945 / 18.872 | pass |
| `code_file_render_verified_ms` | 20 | 16.193 | 7.691 / 9.706 | pass |
| `code_file_skipped_ms` | 8 | 4.457 | 1.271 / 1.769 | pass |
| `code_file_load_uncached_ms` | 30 | 16.257 | 7.001 / 8.401 | pass |
| `code_file_load_verified_ms` | 5 | 2.461 | 0.763 / 0.873 | pass |
| `code_split_store_read_ms` | 3.5 | 2.059 | 0.825 / 0.857 | pass |
| `code_split_file_store_read_ms` | 3 | 1.193 | 0.380 / 0.444 | pass |
| `code_split_verify_uncached_ms` | 25 | 18.584 | 6.844 / 7.377 | pass |
| `code_split_verify_verified_ms` | 2 | 0.921 | 0.252 / 0.257 | pass |
| `code_split_equality_ms` | 1.5 | 0.626 | 0.169 / 0.176 | pass |
| `code_split_bind_and_fit_ms` | 1.5 | 0.544 | 0.183 / 0.187 | pass |
| `code_split_render_key_ms` | 1 | 0.705 | 0.287 / 0.326 | pass |
| `code_split_runner_ms` | 5 | **5.950** | 2.062 / 2.259 | **miss** (new gate) |
| `code_split_validate_tree_ms` | 5 | 3.205 | 1.172 / 1.116 | pass |
| `code_split_diff_trees_ms` | 2.5 | 2.181 | 0.500 / 0.531 | pass |

The same run also missed `reviveServed` (12.122 ms against 12, gated before Task 3) and pipeline overhead (0.409 ms against 0.2). Every row read about 2.5–4× its quiet figure. That matches Task 2's A/B finding that load on this host inflates CPU time too. So the three table misses most likely come from load, not from a regression. They are reported to the owner and no budget was moved. Task 10's recorded run, or the CI check of Task 2, settles them.
