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

Totals: 23 `cpu`, 9 `count`, 31 `wall`, 13 `ratio`. Plan 049 Task 3 folded four single `host` calls into one table-driven call that gates 20 rows, so the `cpu` class holds 42 gated figures. Plan 049 Task 4 adds `bench/scale.bench.ts`: one table-driven call that gates 20 rows, each with its own class (8 `cpu`, 8 `count`, 4 `wall`), listed in § "Scale rows". Plan 049 Task 5 adds `bench/page.bench.ts`: one table-driven call that gates 12 rows (4 `count`, 8 `wall`), listed in § "Page rows".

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
| `bench/page.bench.ts:317` | `ok` over `rows`: the 12 rows of § "Page rows" (plan 049 Task 5) | per row: count or wall |
| `bench/runner.bench.ts:179` | `inProcessOverhead <= 0.1` | cpu |
| `bench/runner.bench.ts:184` | `get("quickjsNone.agent-home").median <= 110` | wall |
| `bench/runner.bench.ts:189` | `get("quickjsNone.smallest").median <= 60` | wall |
| `bench/runner.bench.ts:194` | `get("quickjsPackage.agent-home").median <= 50` | wall |
| `bench/runner.bench.ts:199` | `get("quickjsPackage.smallest").median <= 4` | wall |
| `bench/runner.bench.ts:204` | `coldStart <= 60` | wall |
| `bench/runner.bench.ts:205` | `recovery <= 300` | wall |
| `bench/scale.bench.ts:370` | `measured <= limit` over `gates`: the 20 rows of § "Scale rows" (plan 049 Task 4) | per row: cpu, count or wall |
| `bench/selection.bench.ts:45` | `liveFilterMedianMs <= 4` | wall |
| `bench/selection.bench.ts:56` | `emptyRowMedianMs <= 4` | wall |
| `bench/store-load.bench.ts:62` | `!cached \|\| verifications === 1` | count |
| `bench/stream-e2e.bench.ts:129` | `ms < BUDGET_MS` | wall |
| `bench/stream-e2e.bench.ts:130` | `ratio < BYTES_BUDGET` | count |
| `bench/stream-elements.bench.ts:109` | `ratio <= 3`: the stream over `JSON.parse` + `renderElements` (decision 2026-12-04, 04:27) | ratio |
| `bench/stream-elements.bench.ts:114` | `takeOnceRatio <= 3`: the same denominator | ratio |
| `bench/stream-elements.bench.ts:191` | `exprRatio <= 1.3` | ratio |
| `bench/stream-elements.bench.ts:196` | `exprStreamRatio <= 3` | ratio |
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
- **Plan 049 Task 4** appends a 22nd stage, `bench/scale.bench.ts` (about 17 s), below.
- **Plan 049 Task 5** appends two more, 24 in all: `bench/page.bench.ts` (about 20 s, § "Page rows") and `bench/streaming.bench.ts --production` (about 20 s), named `streaming-production` because one file now runs as two stages. A `Stage` takes an optional `name`; `stageName` must be unique, and records label a stage by its file and arguments.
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

## Scale rows (plan 049 Task 4, 2026-12-03)

`bench/scale.bench.ts` is the 22nd stage. It measures the server side at the sizes an adopter runs. The rows are stress rows under roadmap §1, so they sit beside the realistic 679-node rows of the other stages and do not replace them. The fixture is `bench/fixtures/scale.ts`:

- `queueTree(rows)` is the proof's queue (`src/__tests__/fixtures/validator.ts`) at any number of rows, with `3 + 7 × rows` nodes. The row count is the parameter, not the node count, because the plan's sketch `queueTree(nodes)` cannot hit every count with 7-node rows.
- `CAP_ROWS` is 713 rows, 4,994 nodes: the largest queue within `DEFAULT_LIMITS.nodes` (5,000). One more row is 5,001 nodes, and `validateTree` refuses it with `limit-exceeded` (tested).
- `queueWidget` is the same queue as widget code. The bench asserts that its `render()` output equals `queueTree`.
- `queueValidator()` is the `synthetic-queue` manifest of `src/__tests__/fixtures/render-workloads.ts`, with its row source widened to 1,000 items.
- `slowStore(inner, ms)` wraps every function-valued property of a `Store` or `ServedStore`. Each call is delayed and counted. Calls that overlap share a round, so `rounds()` is the round trips a request waits for in sequence.

Heap figures use `heapStats()` from `bun:jsc` (`heapSize + extraMemorySize`) after `Bun.gc(true)`, which collects synchronously (Context7 `/oven-sh/bun/bun-v1.4.2`, `docs/project/benchmarking.mdx`).

### Measurements and budgets

These are four runs on 2026-12-03: three direct runs and one through `bun run bench --only scale`. The host is a Ryzen 9 PRO 7940HS with 16 logical CPUs, at load average 2.6–4.5. Budgets follow rule 1: about 2× the measured figure for `cpu` and `wall` rows, the measured round trips exactly, and some headroom for bytes and heap. The owner confirmed them on 2026-12-03.

| Row | Measured | Budget | Class |
|---|---:|---:|---|
| Cap tree `validateTree`, 4,994 nodes | 6.46–7.24 ms (1.29–1.45 µs/node) | 15 ms | cpu |
| Cap tree `render()` (widget, input checks, tree, validation) | 15.36–15.81 ms (3.08–3.17 µs/node) | 32 ms | cpu |
| Cap tree `renderKey` (713 rows of data) | 0.72–0.89 ms | 2 ms | cpu |
| Burst: 200 chained one-row patches, `applyPatch` per patch | 0.53–0.75 ms | 1.5 ms | cpu |
| Burst: `validatePatched` per patch (LF-35) | 0.26–0.34 ms | 0.7 ms | cpu |
| Burst: largest patch | 216 B | 256 B | count |
| Re-sort: `diffTrees` cap → reversed rows | 3.30–3.49 ms | 7 ms | cpu |
| Re-sort: patch operations | 712 | 713 | count |
| Re-sort: patch bytes (tree: 599,445 B) | 36,916 B | 40,000 B | count |
| Re-sort: `applyPatch` of that patch | 4.08–4.56 ms | 9 ms | cpu |
| 1,000 viewers: `renderPlacement` CPU per viewer (8.4–8.9 s in total) | 8.39–8.93 ms | 18 ms | cpu |
| 1,000 viewers: retained heap per `Served` (679 nodes) | 398.0–398.7 KiB | 512 KiB | count |
| Latency 5 ms: one placement, rounds (one `Store.load`) | 1 | 1 | count |
| Latency 5 ms: page of twelve via `renderPlacements`, rounds | 1 | 1 | count |
| Latency 5 ms: `setState` path (own state, separate reads), rounds | 2 | 2 | count |
| Latency 5 ms: changed session render, rounds | 4 | 4 | count |
| Latency 5 ms: one placement, wall | 8.1–9.1 ms | 20 ms | wall |
| Latency 5 ms: page of twelve, wall | 82.4–95.3 ms | 180 ms | wall |
| Latency 5 ms: `setState` path, wall | 13.2–14.2 ms | 30 ms | wall |
| Latency 5 ms: changed session render, wall | 37.2–43.3 ms | 90 ms | wall |

Rows not gated, recorded for comparison (per node, cap tree against the same queue at 96 rows / 675 nodes, the agent-home size): `validateTree` 1.17–1.30×, `render()` 1.32–1.38×, `renderKey` 1.16–1.37×. None exceeds the 1.5× that the plan treats as a finding. The session's CPU split, without the delay, is a changed render at 15.9–18.1 ms, a skipped render at 9.5–9.8 ms, and `reviveServed` at 4.4–4.7 ms.

### Reading the rows

- **The request's audit figures (LF-41) were reproduced, not trusted:**
  - LF-35: 7.9 ms to accept a one-row patch at 4,903 nodes. Now `validatePatched` is 0.26–0.34 ms at 4,994 nodes, and `patched.accept4900` (with the surface core) has its own < 1 ms gate.
  - LF-38: 6 ms for 200 operations on 5,000 rows. A full re-sort is now 712 moves in 3.3–3.5 ms of `diffTrees`.
  - LF-29: 7.1 ms per verified render. This bench reads 8.4–8.9 ms per viewer for a first render in a fresh scope.
- **1,000 viewers (LF-29 baseline).** No render is shared: equal inputs give one render key (asserted), and each viewer still pays the full render. Plan 050's shared render cache tightens this row; its budget is per viewer. Law 4 is asserted in the same section: a viewer whose resolver answers different data gets a different tree. A future cache keyed without the data cannot pass that assertion. Each retained `Served` holds about 399 KiB of heap for a 679-node tree, its frozen copy and its index. The validator and the manifest are shared by reference.
- **Round trips.** One placement is one `Store.load` call. A page of twelve through `renderPlacements` is also one call. The `setState` path brings its own state, so it reads separately in two rounds: `getPlacement`, then `getPackage`. A changed session render takes four rounds: the served-store `get`, the `getPackage` of `reviveServed`, the `Store.load` of the render, and the served-store `put`. A skipped session render writes nothing (`src/host/session.ts`, N.2 step 3), so the plan's "one `put`" holds only for a render that changed. The bench therefore alternates two data sets, so that every measured render changes.
- **Plan 045's Further Action "A host-owned revive cache": not added.** Revive is 26–30% of a changed session render's CPU and 45–49% of a skipped one's, so it dominates neither row. Under the rule the plan set, the cache is not added. The skipped render is close to half, so the row should be re-read when plan 050 changes the render path.
- **Finding: chained `applyPatch` costs about twice `validatePatched` at the cap** (0.53–0.75 ms against 0.26–0.34 ms per patch). `applyIndexed` copies the base's index on every patch (`src/validate/patch.ts:81`), but only `validatePatched` keeps the result's index (`src/validate/patched.ts:44,50`). So a chain of plain `applyPatch` calls also walks the whole tree again each time. Clients accept patches through `validatePatched`, so no adopter path pays this, and both rows are inside their budgets. The per-patch index copy is O(nodes), and it is the floor of both rows at the cap.

## Page rows (plan 049 Task 5, 2026-12-03)

`bench/page.bench.ts` is the 23rd stage, with its client `bench/page-client.tsx`. It runs in headless Chromium on React's production build (`browserHost(…, production = true)`, the host of `bench/streaming.bench.ts`), so no Profiler runs and every span is wall time around `flushSync`. The trees come from `bench/fixtures/scale.ts`. The record goes only to `--out <file>`.

- **Twelve surfaces on one page:** twelve queues of 96 rows (675 nodes each, 8,100 in all), surface ids `s0`–`s11`, as twelve `<Surface>`s in one React root. Each surface has its own renderer, so the bench can count implementation renders per surface. Twenty chained one-row patches go to `s5`. Each patch is first offered to the other eleven through `validatePatched`, and each of them must refuse it.
- **The cap tree** (713 rows, 4,994 nodes): arrival is parse, arrival validation and the first commit into a fresh root. The burst is 100 chained one-row patches through `validatePatched` and `flushSync`, from a fresh mount, at 10/s and unpaced (the next patch on the next animation frame), after one untimed unpaced warm-up of 20 patches. The re-sort is a chain that alternates the rows forward and reversed, 712 moves per patch.
- **Hydration:** `renderToString` of the agent-home tree (679 nodes) and of the cap tree, each with one open dialog appended (681 and 4,996 nodes). The dialog is the one kind the fixture renderer declares with `{ portal: true }`. `hydrateRoot` throws on any recoverable (mismatch) error (React docs, Context7 `/reactjs/react.dev`, `hydrateRoot` `onRecoverableError`).
- `bench/stream-e2e.bench.ts` (plan 046, LF-36) was already a stage and classified: `ms < BUDGET_MS` is `wall` and the bytes ratio is `count`. No work here.
- `bun run bench` now also runs `bench/streaming.bench.ts --production`. Its production-only gates (focus continuity and the windowed list, both `wall`) and the hydration count (`count`) now run in the suite.

### Measurements and budgets

These are five runs on 2026-12-03: three direct runs, one through `bun run bench --only page,streaming-production`, and one with `LIVEFRAME_BENCH_ENFORCE_WALL=1` under the final budgets (exit 0). The host is the Ryzen 9 PRO 7940HS at load average 4.1–6.8, with Chromium 156.0.8078.4, React 19.3.1, Playwright 1.64.1 and Bun 1.4.5. Budgets follow rule 1: about 2× the highest measured median, one frame (16.67 ms) at p95 for the patch rows as the task sets, and exact counts. The owner confirmed them on 2026-12-03. Chromium reports times at 0.1 ms resolution.

| Row | Measured | Budget | Class |
|---|---:|---:|---|
| Twelve surfaces: mount, median | 108–204 ms | 400 ms | wall |
| Twelve surfaces: one-row patch to one, p95 | 1.6–5.8 ms | 16.67 ms | wall |
| Twelve surfaces: implementation renders of the other eleven (`untouched_surfaces_render_zero_times`) | 0 | 0 | count |
| Twelve surfaces: patches refused by the other eleven (`a_patch_for_another_surface_is_refused`) | 220 of 220, `stale-patch` | all, `stale-patch` only | count |
| Cap tree: arrival (parse, arrival validation, first commit), median | 67–108 ms | 220 ms | wall |
| Cap tree: one-row patch at 10/s, p95 | 1.8–2.7 ms | 16.67 ms | wall |
| Cap tree: one-row patch unpaced, p95 | 1.7–3.2 ms | 16.67 ms | wall |
| Cap tree: full re-sort patch, median | 11.5–18.3 ms | 40 ms | wall |
| `hydrateRoot` renders, agent-home + dialog (`hydration_renders_each_node_once_in_production`) | 682 = 681 + 1 | nodes + 1 | count |
| `hydrateRoot` renders, cap + dialog | 4,997 = 4,996 + 1 | nodes + 1 | count |
| `hydrateRoot`, agent-home + dialog (681 nodes), median | 5.5–17.1 ms | 35 ms | wall |
| `hydrateRoot`, cap + dialog (4,996 nodes), median | 62–149 ms | 300 ms | wall |

Recorded, not gated: cap arrival validation alone 7.5–12.3 ms median; `validatePatched` of a one-row patch on the cap tree 0.4–0.7 ms median; `validatePatched` of the re-sort patch 1.7–2.8 ms median; 80 implementation renders of the target surface over 20 patches (4 per patch); the largest one-row patch 216 bytes. The stage takes 18–23 s, under the 120 s limit.

### Reading the rows

- **Isolation is measured.** The other eleven surfaces render nothing when one surface takes a patch. The `<Surface>` memo on `snapshot.root` keeps their elements, though the parent re-renders all twelve. Each of them refuses the patch with `stale-patch`, because the patch names another surface (`src/validate/patch.ts:76`).
- **Hydration on the production build** draws each node once, plus one redraw for the declared dialog, at both sizes. This is the same count plan 046 Task 8 gates on the development build in `bench/streaming.bench.ts`.
- **A patch at the cap fits a frame with room to spare.** Even unpaced, a one-row patch commits in at most 3.2 ms at p95. The full re-sort takes about one frame (11.5–18.3 ms median). The cap tree's first arrival and its hydration take several frames (62–149 ms). Mounting twelve 675-node surfaces at once takes 108–204 ms. These are stress rows: an adopter page that mounts 8,100 nodes at once pays that once.
- **`streaming-production` on this host:** exit 0 in the suite run. Its 5,000-host-element focus row read exactly 0.500 ms against `< 0.5`, a `wall` miss printed `not enforced` at Chromium's 0.1 ms resolution. Task 10's qualifying run judges it. No threshold moved.
