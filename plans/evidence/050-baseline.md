# Plan 050 baseline: host throughput on the tree plan 049 left

Plan 050 Task 1, 2026-12-05. Tasks 2 to 9a each report one of these rows before and after their change. Each later task adds an "after" column to its row.

- **Script:** `bun --conditions liveframe:source plans/evidence/050-baseline.ts` regenerates every row. The `timings` argument skips the profiles.
- **Host:** Bun 1.4.5, Linux 7.3.5-2-cachyos, AMD Ryzen 9 PRO 7940HS, 16 logical CPUs.
- **Load:** load average 7.6 to 10.2 during the recorded run (1-minute figure per row below). This host is not quiet under plan 049's rule. Ratios and profile shares are the reliable part; read milliseconds as upper bounds.
- **Earlier run:** a run at load 19 to 36 gave the same shares and about twice the milliseconds.
- **Profile method:** a share is the fraction of non-idle main-thread samples (`bun --cpu-prof`) whose stack holds the function. Module evaluation outside the measured loop is excluded. The fixtures pack every draft on import, and without this exclusion setup would be about a third of the samples.

## Row 1: validation's share of `renderPlacement` (LF-31)

The tree is the 679-node `agent-home` with the verified cache. There is no `previous`, so R6 never skips and every call runs the widget.

| Runner | `renderPlacement` CPU / wall (ms) | `runner.render` CPU / wall (ms) | One host walk (ms CPU) | Main-thread share in the validator walk | Load |
|---|---:|---:|---:|---:|---|
| `inProcessRunner` | 11.60 / 9.45 | 2.63 / 2.12 | 1.14 | 14.7% | 7.6 |
| `templateRunner` | 11.58 / 9.24 | 2.12 / 2.01 | 1.03 | 13.4% | 7.6 |
| `workerRunner` | 17.93 / 13.45 | 8.37 / 7.24 | 1.07 | 27.1% | 7.7 |
| `quickjsRunner` `reuse: "none"` | 13.92 / 101.9 | 7.37 / 97.6 | 1.04 | 21.8% | 9.0 |
| `quickjsRunner` `reuse: "package"` | 13.47 / 56.96 | 6.51 / 50.93 | 1.05 | 21.7% | 9.3 |

- **The share is 13% to 27%, not the 65% to 77% the request recorded.** On the host, `render()` or `renderTemplate` walks the tree once and R9 walks it again: about 2.2 ms of the 11.6 ms. The worker and QuickJS runners walk once more on the host, in their host half. The walk inside the worker or the child does not show on the main thread.
- **Finding for Task 2 and Task 3:** without `previous`, `validatorFor` (`src/host/render.ts:218-222`) calls `compileFor` on every call. `compileValidator` costs 1.07 ms CPU for `agent-home`, even with the catalog cache warm (load 9.9). This is the case of every new viewer, including all 1,000 viewers of plan 049's row. One validator per `(install, package hash)`, which is Task 2's accessor, removes this cost. The R9 skip saves one walk (about 1.1 ms).
- **Unexplained remainder:** the in-process pipeline spends about 6.8 ms outside the runner, the walks and the compile, in store load, verification, binding, `renderKey` and copies. No task here owns that cost. Task 10 names it if it is still there.

### Row 1 after Task 2 (2026-12-05)

`bun --conditions liveframe:source plans/evidence/050-baseline.ts row1` on HEAD `a91b35a` (before, from a worktree) and on the Task 2 tree (after), one after the other. The host carried other projects' builds and a local cluster (load 11 to 44), so only the shares compare; the milliseconds are upper bounds.

| Runner | Walk share before | Walk share after | Compile share before | Compile share after | `renderPlacement` CPU before / after (ms) |
|---|---:|---:|---:|---:|---|
| `inProcessRunner` | 14.9% | 0% | 5.0% | 0.1% | 19.60 / 15.45 |
| `templateRunner` | 14.3% | 0% | 5.3% | 0.1% | 18.14 / 14.79 |
| `workerRunner` | 28.7% | 21.2% | 6.7% | 0.5% | 31.74 / 28.07 |
| `quickjsRunner` `reuse: "none"` | 20.9% | 14.9% | 5.0% | 0.9% | 26.45 / 20.77 |
| `quickjsRunner` `reuse: "package"` | 23.0% | 17.2% | 5.8% | 0.3% | 22.78 / 21.10 |

- A same-realm runner's tree is no longer walked on the host: its build records it, and R9 reads the record. The worker and QuickJS runners keep exactly one host walk, their host half's, which R9 then reads.
- No new viewer compiles a validator: `validatorFor` is a cache hit, 0.0008 ms CPU, where a compile was 1.46 ms in the same run of `bench/host.bench.ts`. R9 on a recorded tree costs 0.001 ms CPU (`code_r9_recorded_ms`, budget 0.05 ms).
- The price is the build's freeze: about 0.4 ms on the template build and 0.65 ms on the in-process build of `agent-home`, measured as a separate deep-freeze pass, against the 1.1 ms walk it replaces. The freeze runs inside the build, so it shows in `runner.render`, not as a walk.

## Row 2: CPU per render with the verified cache (LF-29)

- The request recorded 7.1 ms. Row 1's in-process figure, 11.6 ms CPU at load 7.6, is the same pipeline without `previous`, and it includes the compile above.
- `bench/scale.bench.ts`'s `scale.viewers.perViewerCpuMs` (budget 18 ms) is the 1,000-viewer row that Task 3 tightens.

### Row 2 after Task 3 (2026-12-06)

`bun --conditions liveframe:source bench/scale.bench.ts`, row 4: 1,000 viewers of `agent-home` (679 nodes), each in its own scope with equal inputs, `inProcessRunner()`, `memoryStore`, `verifiedPackages()`, install documents not frozen. Three runs at load 17 to 26; CPU time per viewer.

| Variant | Runner calls | CPU per viewer (ms) |
|---|---:|---|
| No cache (`scale.viewers.perViewerCpuMs`, budget 18) | 1,000 | 15.14 / 13.70 / 13.14 |
| `renderCache()`, equal inputs (`scale.viewers.sharedPerViewerCpuMs`, budget 9) | 0 after the warm-up | 6.02 / 6.32 / 5.46 |
| `renderCache()`, every lookup misses (`scale.viewers.missPerViewerCpuMs`, recorded; a new install object per viewer) | 200 of 200 | 10.73 |

- A profile of 2,000 shared viewers (`bun --cpu-prof`, 6.18 ms per viewer) puts R7a, the framing and R9 together at about 1% of a shared viewer, about 0.06 ms. R6's `renderKey` is 12%, about 0.75 ms. R2 is about 70%: the memory store's JSON copy of the package (22%), `verifyStoredPackage`'s `sameJson` (13%), and `installKey` hashing the bench's unfrozen catalog on every load (20%).
- So R6 to R11 with `diffTrees` excluded costs about 0.8 ms per shared viewer at this load, `renderKey` included, and about 0.06 ms without it. The plan's 0.5 ms proposal holds for the cache's own steps. The gate is on the whole viewer, at half the unshared budget, because R1 to R6 dominate and are not this task's.
- Misses cost no more than the unshared row, so writing the cache is not measurable. The different-data assertion still holds with the cache.

## Row 3: QuickJS medians and bytes per render (LF-32)

| Measure | Value | Request |
|---|---:|---:|
| Median wall, `reuse: "none"` (30 renders) | 103.1 ms | 79 ms |
| Median wall, `reuse: "package"` (100 renders) | 48.8 ms | 40.7 ms |
| Bytes per render: configuration (`{ catalog, capabilities }`) | 28,533 | |
| Bytes per render: request (inputs and manifest) | 35,539 | |
| Bytes per render: code | 28,232 | |
| Bytes per render: total | 92,304 | |

The configuration is 31% of every message. Task 4 removes it after a child's first render.

### Row 3 after Task 4 (2026-12-06)

Regenerate with `bun --conditions liveframe:source bench/runner.bench.ts` (section "quickjs bytes sent per render"). It counts each IPC message as JSON, as `serialization: "json"` sends it. The configuration's text is escaped inside that message, so it weighs about 33.4 KB there against the 28,533 characters above. Agent-home, 31 renders per row, load 28.

| Install | `reuse` | First render, bytes | Later renders, median bytes | Later median wall |
|---|---|---:|---:|---:|
| not frozen | `"none"` | 104,143 | 104,144 | 399.5 ms |
| not frozen | `"package"` | 104,223 | 104,224 | 154.3 ms |
| deeply frozen | `"none"` | 104,157 | 70,751 | 327.2 ms |
| deeply frozen | `"package"` | 104,237 | 70,831 | 187.6 ms |

- After the first render to a child, a deeply frozen install sends 32% fewer bytes per render. The first render carries 14 more bytes, its key. An unfrozen install sends what it sent before.
- What remains per render is the request (inputs and manifest) and the code. With `reuse: "none"`, each new runtime still copies the configuration into QuickJS and parses it.
- The wall times are not comparable with the medians above. At load 28 every QuickJS budget row of `bench/runner.bench.ts` missed, including the cold start and recovery rows, which this task did not touch.

### Row 3 after Task 5 (2026-12-06): a twelve-widget page

Regenerate with `bun --conditions liveframe:source bench/runner.bench.ts` (section "quickjs twelve-widget page"). Twelve renders of agent-home on a deeply frozen install, each with its own revision: twelve `render` calls started together (what `renderAll` does for a runner without `renderMany`), then one `renderMany` call, alternating, median of 7 pages after one warm-up of each. Load 40, from other projects on the machine.

| `reuse` | 12 × `render`, median | 1 × `renderMany`, median | Change |
|---|---:|---:|---:|
| `"none"` | 3,037.5 ms | 2,880.3 ms | −5.2% |
| `"package"` | 2,238.7 ms | 2,146.7 ms | −4.1% |

- The batch is not slower, which is the gate (`budget`, wall). The gain is small: the child renders the jobs one after another either way, and what the batch saves is one host round trip per job (the child no longer waits for the host's next message). Task 6's pool is what spreads renders across processes.
- The per-render medians in this run are 2.5 to 3 times the plan-031 figures, as in Task 4's run: every QuickJS wall budget row missed at this load. Two later runs at load 40–60 could not finish: one because a rebuild of `dist/` replaced the kit bundle the child loads while it ran, and one because a single `reuse: "none"` render took over 5 s in the first section (a stress run of 150 sequential renders on the same code right after had no failure, maximum 1.24 s).

### Row 3 after Task 6 (2026-12-06): a render behind a hold

Regenerate with `bun --conditions liveframe:source bench/runner.bench.ts` (section "quickjs second render while one is held"). A render held in one native call (`timeoutMs` 250, so the child is killed at 350 ms) and, right after it, a render of the one-node widget with `reuse: "none"`; the row is that second render's wall time, median of 5. Load average 17.3 on 16 logical CPUs.

| `concurrency` | Second render while one is held, median |
|---|---:|
| 1 | 473.3 ms |
| 2 | 52.9 ms |

- At 1 the second render waits for the kill (350 ms) and the replacement child's start; at 2 the other child answers it at once. The gate is that at 2 it answers in under the hold's `timeoutMs` (`budget`, wall): met.
- The same run missed three older wall rows at this load (QuickJS agent-home 132.9 against 110 ms and 60.2 against 50 ms, recovery 318.4 against 300 ms). A side-by-side of the recovery loop against the Task 5 runner, nine rounds each, gave 283–307 ms for the old runner and 288–290 ms for this one, so the pool adds nothing to the single-child path.

### Row 3 after Task 7 (2026-12-06): throughput and the kit alone

Regenerate with `bun --conditions liveframe:source bench/runner.bench.ts` (section "quickjs throughput") and `bun --conditions liveframe:source bench/runner-kit.bench.ts`.

**Throughput.** 48 renders started together on one runner, deeply frozen install, one warm-up round of 2 × `concurrency` renders first; wall time, renders per second. Load average 27 on 16 logical CPUs.

| `reuse` | Widget | `concurrency: 1` | 4 | 16 | 4 over 1 |
|---|---|---:|---:|---:|---:|
| `"none"` | `smallest` | 4.7 | 22.9 | 17.1 | 4.9× |
| `"none"` | `agent-home` | 3.1 | 13.3 | 18.5 | 4.3× |
| `"package"` | `smallest` | 549.5 | 1,210.6 | 1,734.9 | 2.2× |
| `"package"` | `agent-home` | 9.2 | 23.2 | 30.9 | 2.5× |

A second run at load 20 to 40 gave, in the same order: 11.2 / 31.0 / 36.6 (2.8×), 5.0 / 12.1 / 15.5 (2.4×), 469.6 / 907.6 / 768.3 (1.9×) and 9.3 / 21.3 / 27.6 (2.3×).

- The gate (4 over 1 at least 2, ratio class, on 8 or more CPUs) covers three rows: it held on both runs. `"package"` on `smallest` (1.9× and 2.2×) is reported, not gated: its render is about 2 ms, mostly the host's work on its one thread, which more children do not spread. The baseline is Task 5's page rows and Task 6's held-render row: at 1 the runner is the plan-031 single child.
- At these loads 16 children added little over 4, and in two rows less than nothing; few cores were idle, and the host validates every tree on its main thread. The QuickJS medians in the same run (agent-home 192.7 ms `"none"`, 101.8 ms `"package"`) are about twice the quiet-host figures, so read the absolute rates as lower bounds.
- One earlier run at load 35 failed a throughput render; the failure was not captured. The assertion now prints the failing result. Both runs above passed.

**The kit alone.** `renderModule` from `/runner-kit` (source) and from a `runner-kit.bundle.js` built from the same source, every scenario of the five proof code packages and a one-node widget; median of 9 rounds, the two kits alternating; CPU time. Load average 12 to 14. "First" parses a new catalog, capabilities and manifest, compiles the validator and renders.

| Scenario | Nodes | Module first / warm (ms) | Bundle first / warm (ms) | Warm µs per node |
|---|---:|---|---|---:|
| `smallest` | 1 | 2.70 / 0.010 | 2.07 / 0.010 | 10.3 |
| `agent-home/ready` | 679 | 11.34 / 5.95 | 13.33 / 6.51 | 8.8–9.6 |
| `agent-home/claim-failed` | 680 | 5.15 / 3.92 | 6.57 / 3.96 | 5.8 |
| `core-queue/full` | 473 | 5.40 / 2.92 | 5.04 / 2.68 | 5.7–6.2 |
| `rack-module/benchmark` | 236 | 2.81 / 1.33 | 2.62 / 1.29 | 5.5–5.6 |
| `harness/ready` | 216 | 3.67 / 2.13 | 5.05 / 2.21 | 9.9–10.2 |

- The bundle's warm CPU, summed over every scenario, is 0.997 times the module's (gate 1.10, ratio class). A first, non-interleaved run measured the module first and then the bundle and gave 1.118; the order, not the bundle, was the difference, so the bench alternates them.
- Two runs at load 12 to 14 gave `agent-home/ready` warm 3.2 and 5.9 ms and first 13.0 and 11.3 ms. The budgets (CPU class) are 10 ms warm and 25 ms first, about twice that. The host was not quiet under plan 049's rule; a quiet run should tighten them.
- The kit's warm `agent-home` render, 3–6 ms CPU, against the QuickJS runner's about 50 ms wall on a quieter host, puts most of an isolated render in the sandbox.

## Row 4: `applyPatch` with 200 operations on 5,000 rows (LF-38)

2.36 ms CPU (load 8.9). The request's audit run recorded 6 ms.

### Rows 4 and 6 after Task 9 (2026-12-06)

The result of a patch takes the base's index and id sets and changes them in place; each changed parent's children are copied once per application. Interleaved A/B against the commit before (`timeout 3600 bun bench/ab.ts HEAD bench/patched.bench.ts --runs 5` and `bench/validator.bench.ts --runs 4`), medians, CPU time, load 15 to 37. The two controls were outside their band, so only the large ratios are read.

| Row | Before | After | After / before [95%] |
|---|---:|---:|---|
| `patched.accept4900.cpuMs`, one-row `validatePatched` and `core.accept` at 4,900 nodes | 1.162 ms | 0.465 ms | 0.402 [0.346, 0.925] |
| 100 chained one-row `applyPatch` at 4,900 nodes, in all | 100.5 ms | 8.0 ms | 0.078 [0.064, 0.087] |
| 200 operations on 5,000 rows, one base again and again | 3.83 ms | 2.45 ms | 0.495 [0.420, 1.221] |
| `applyPatch.medianMs`, 679 nodes, one row (wall) | 0.241 ms | 0.091 ms | 0.380 [0.299, 0.484] |

- **Row 4's shape changed.** Applying one patch again and again to one base now rebuilds the base's index each time (the result took it), about 3 ms of a 4.6 ms run at load 15, where the copy used to be about 0.1 ms. A client applies each patch to the last result, so `bench/validator.bench.ts` gates the chained form, `applyPatch.ops200rows5000.cpuMs`, at 2 ms (1.32 ms at load 15, 2.59 at load 27), and records the same-base form as `applyPatch.ops200rows5000.sameBaseCpuMs` (4.6 ms).
- **One index for a chain.** `applyPatch.chain100at4900.cpuMs` includes the first index build; a count gate checks that the last result holds the first tree's index map.
- **Gate.** `bench/patched.bench.ts`'s budget tightened from 1 to 0.75 ms. Single runs gave 0.27 ms at load 19 and 0.54 to 0.87 ms at load 46 to 48, so the gate can miss on a host that busy, as the 1 ms gate did before this task (1.16 to 1.39 ms at load 35).
- **The chart rows** (`chartPoint.*ApplyCpuMs`, one base applied again) were inconclusive in the A/B: a two-node rebuild is negligible.
- **The rest of `bench/validator.bench.ts`.** `ab.ts` called the run `fail` on a gated row this task does not reach (the compile, `validateCatalog` and per-node rows), with every control outside its band; those paths did not change.

### The stream rows after Task 9 (2026-12-06)

Single runs, before at load 20 to 22 and after at load 13 to 14 (`bench/stream-e2e.bench.ts`, `bench/stream-loop.bench.ts`).

| Row | Before | After |
|---|---:|---:|
| `streamE2e.4003.everyChange.ms` (4,002 updates) | 2,682 ms (client 2,315) | 965 ms (client 783) |
| `streamE2e.4003.perFrame.ms` | 299 ms | 152 ms |
| `streamLoop.coalesced.4003`, per update | 8.9 ms (7 updates, client 62 ms) | 7.4 ms (6 updates, client 45 ms) |
| `streamLoop.perTree.4003` (client `applyPatch` then a whole walk) | 30.7 s | 14.4 s |

- **The every-change row is not gated under 500 ms.** A profile of the run after the change (`bun --cpu-prof … bench/stream-e2e.bench.ts`) puts what is left that grows with the list in three places: `validatePatched`'s per-child identity passes over the growing parent (`leaveChildren`, `classify` with `queueMoved`, `arriveChildren`: about 24% of samples), the surface core's (`drawnItems`, `subtreeOf`, `shareNodes`: about 20%, plan 057's area), and the one copy of the growing children array per apply (`own` and `splice`: about 8%, which an immutable tree needs). Removing the first share alone leaves the row near 730 ms, so it stays recorded. Skipping an append's in-place prefix in both sets of passes goes to Task 10's sweep.
- The coalesced row's first suspect, a slice of the long child array per insert, is now one copy per application; its per-update cost is within noise of plan 046's 7 to 14 ms.
- Plan 057's `bench/surface-cost.bench.ts` does not exist yet, so its one-row update rows have no before figure here; plan 057 sets that budget.

## Row 5: one-point update of the starter `chart` at its caps (LF-38)

The chart has 4 series of 100 values, and one value changes.

| Measure | Value |
|---|---:|
| Patch bytes, whole `set` | 2,648 |
| Patch bytes, the proposed `splice` (`/series/0/values`) | 207 |
| `applyPatch` of the `set` | 0.096 ms CPU |
| `validatePatched` of the `set` | 0.161 ms CPU |

The fine operation would cut the bytes by 12.8 times. Apply time is already small.

### Row 5 after Task 8 (2026-12-06)

`bench/validator.bench.ts` "chart one-point update at caps": the same chart, the last value of the first series changed, diffed by `diffTrees` with and without `{ fine: true }`; apply is `applyPatch`, CPU time, median of 5 batches of 200. Load average 26 to 40.

| Measure | Value |
|---|---:|
| Patch bytes, whole `set` | 2,648 |
| Patch bytes, `splice` from `diffTrees(…, { fine: true })` | 207 |
| `applyPatch` of the `set` | 0.201 ms CPU |
| `applyPatch` of the `splice` | 0.043 ms CPU |

- The bytes match the proposal. The gate (count class) is the fine patch at most a tenth of the `set`.
- The `set` applies slower than in Task 1's row (0.096 ms) only because the host was busier; the `splice` checks one small array where the `set` checks the whole props in the patch schema.
- The stream's per-frame row (`streamE2e.4003.perFrame.patchBytesRatio`) fell from 2.26 to 1.34 times the document with the multi-node `insert`, and its gate tightened from 2.5 to 1.5 (load 36). The every-change row (4.36 times, 2.7 s at that load) is Task 9's.
- `diffTrees` and `applyPatch` without the option, on the 679-node fixture, matched the unchanged tree run alternately at the same load (1.29–1.56 ms against 1.46–1.53 ms; 0.24–0.30 ms against 0.28–0.29 ms). A first draft with two `insert` alternatives in the patch schema's `oneOf` turned off the checker's dispatch on `op` for every operation; the shipped schema has one alternative per `op`.

## Row 6: copies in a one-row `validatePatched` at 4,994 nodes (2026-12-04 audit)

The tree is the cap queue of `bench/fixtures/scale.ts`. Each patch is chained on the one before.

| Measure | Value |
|---|---:|
| One-row `validatePatched` | 0.224 ms CPU |
| `new Map(index)` copy alone | 0.063 ms CPU |
| Two `new Set(ids)` copies alone | 0.111 ms CPU |
| The copies as a share of the call, from the timings | 78% |
| Profile: `applyIndexed` inclusive | 42.3% |
| Profile: `seedFrom` inclusive | 35.6% |
| Profile: Map/Set leaf time, under `seedFrom` | 35.2% |
| Profile: Map/Set leaf time, under `applyIndexed` | 29.1% |

The audit measured `applyIndexed` at 23.0% and `seedFrom` at 1.8% of a whole client update in Chromium, which also includes the core's work. On the host side alone the copies are most of the call. Task 9's hand-on is called for.

## Row 7: `render()` on the cap queue (2026-12-04 audit)

`render()` costs 17.81 ms CPU at 4,994 nodes (load 8.9; `bench/scale.bench.ts` budget 32 ms).

| Profile share of `render()` | Value | Audit |
|---|---:|---:|
| `encodeSegment` inclusive | 8.1% | 8.1% |
| `Object.freeze` leaf, total | 10.3% | 7.8% |
| ↳ from `createElement` (`src/sdk/element.ts`) | 7.1% | |
| ↳ from `isJsonContainer` (`src/sdk/render.ts`) | 1.1% | |
| ↳ from `action` (`src/sdk/intents.ts`) | 0.5% | |
| ↳ from the fixture's own data | 0.4% | |
| ↳ from `setState` (`src/sdk/intents.ts`) | 0.2% | |

Both costs are as the audit reported, so Task 9a is called for.

### Row 7 after Task 9a (2026-12-07)

**Encoding.** `encodeSegment` now returns a segment unchanged when every character is in the grammar's kept set. Interleaved A/B against HEAD `6aa0cda` (`timeout 3000 bun bench/ab.ts HEAD bench/scale.bench.ts --runs 7 --gate scale.cap.render.cpuMs`, 10 rounds, load 13 to 40):

| Row | Base median | Head median | Head/base [95%] | Control/base [95%] | Verdict |
|---|---:|---:|---|---|---|
| `scale.cap.render.cpuMs` | 22.81 | 19.72 | 0.887 [0.814, 0.973] | 1.016 [0.947, 1.143] | pass |
| `scale.cap.render.usPerNode` | 4.567 | 3.948 | 0.887 [0.814, 0.973] | 1.016 [0.947, 1.143] | |
| `scale.realistic.render.usPerNode` | 3.598 | 2.967 | 0.866 [0.723, 0.916] | 1.026 [0.908, 1.085] | |

`bench/render.bench.ts` (14 rounds, load 13 to 25) was inconclusive: the control interval spans about ±20% at this load.

| Row | Base median | Head median | Head/base [95%] | Control/base [95%] |
|---|---:|---:|---|---|
| `agent-home.renderCpuMs` | 3.258 | 3.175 | 0.987 [0.840, 1.079] | 1.006 [0.786, 1.077] |
| `agent-home.renderUsPerNode` | 5.077 | 4.870 | 0.991 [0.789, 1.091] | 1.041 [0.758, 1.075] |
| `core-queue.large.renderUsPerNode` | 5.590 | 5.100 | 0.916 [0.788, 0.989] | 0.923 [0.752, 1.034] |
| `core-queue.full.renderUsPerNode` | 5.797 | 5.174 | 0.978 [0.863, 1.038] | 0.941 [0.812, 1.007] |

The proof widgets' keys are short, so the encoding is a smaller part of their render than of the cap queue's. Both sides exceed the 3 µs/node wall budget at this load, so that budget was not proved here. It needs a quiet host.

Profile (`bun --conditions liveframe:source plans/evidence/050-baseline.ts row7`, 3,296 samples, load 10, with `bun run check` running alongside): `encodeSegment` fell from 8.1% to 0.06% of `render()`.

**Freezes.** A count over one cap `render()` (4,994 nodes), from a temporary wrapper around `Object.freeze` that recorded each caller and whether its argument was already frozen:

| Caller | Freezes | Per node | Already frozen | Reachable outside `render()` by |
|---|---:|---:|---:|---|
| `freezeValue` (`src/sdk/render.ts`): node props and their members | 7,847 | 1.57 | 0 | the caller (the returned tree) |
| `createElement` (`src/sdk/element.ts`): element and its props | 9,988 | 2.00 | 0 | widget code (spec §7.2) |
| `seal`'s `visit` (`src/sdk/render.ts`): the node | 4,994 | 1.00 | 0 | the caller |
| `freeze` (`src/sdk/intents.ts`): intents and their args | 3,565 | 0.71 | 0 | widget code and the tree (spec §7.2) |
| `createElement`: element children arrays | 715 | 0.14 | 0 | widget code |
| `seal`'s `visit`: node children arrays | 715 | 0.14 | 0 | the caller |
| `isJsonContainer` (`src/sdk/render.ts`): input copies | 718 | 0.14 | 0 | widget code (spec §7.2) |
| Total | 28,545 | 5.72 | 0 | |

The table shows 28,542 of the 28,545 freezes. The other three are one-off freezes of the root and its record, by `renderValue` and `seal`. The stack attribution put about 4,991 of `createElement`'s freezes on the fixture's own `jsx` call lines because of inlining; they are counted under `createElement` here. No freeze hits an object that is already frozen, and every frozen object is reachable by widget code or by the caller. So no freeze is removed, as the task's rule requires. The profile shows `freeze` at 16.3% (6.6% from `createElement`, 6.0% from `seal`'s `visit`), but with `check` running alongside, and with inlining moving samples between callers, only the count is reliable.

One walk that is not a freeze: `freezeValue` finds an intent in a node's props already frozen but not in `ownedCopies`, so it walks the intent's members again without freezing them. That is about 0.7 walks per node. Task 10 can weigh it.
