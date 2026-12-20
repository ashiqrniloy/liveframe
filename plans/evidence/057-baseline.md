# Plan 057 baseline: client renderer cost

Plan 057 Task 1, 2026-12-17, on the tree plan 049 left (`5f1b717`). Each row is the audit's (2026-12-04) beside the same row measured again by this plan's two new stages and by the existing stages that share it. Tasks 2 to 10 add their "after" columns here.

## Host

- AMD Ryzen 9 PRO 7940HS, 16 logical CPUs, Linux 7.3.5 (CachyOS); Bun 1.4.5; Playwright 1.64.1; Chromium 156.0.8078.4; React 19.3.1, production build.
- **Load average 30 to 61 throughout,** from an unrelated build campaign on the same machine (Go, Rust, Podman and kubectl processes). The host does not meet plan 049's quiet rule. As in the audit, the heap figures and the profile shares are the reliable part. Milliseconds are inflated and swing between runs: the cap mount ratio read 2.19× in one run and 4.45× in the next. No `wall` or `ratio` budget is proved here; Task 10 proves them on a quiet host.
- Records: [`057-surface-cost.md`](057-surface-cost.md) is the third Chromium run. The profile shares come from the first run, with `--profile`. The other runs, and the three Bun runs, were read from the console and are quoted below.

```bash
bun --conditions liveframe:source bench/surface-core.bench.ts
bun --conditions liveframe:source bench/surface-cost.bench.ts --profile --out plans/evidence/057-surface-cost.md
```

## Bun rows (`bench/surface-core.bench.ts`, JavaScriptCore)

| Row | Audit | Run 1 | Run 2 | Run 3 | Task |
|---|---:|---:|---:|---:|---|
| First context build, realistic (675 nodes), CPU µs per node | 0.95–1.76 | 1.318 | 2.106 | 2.018 | 3 |
| First context build, cap (4,994 nodes), CPU µs per node | 0.95–1.76 | 1.189 | 1.642 | 1.450 | 3 |
| `slot("root")`, realistic, CPU µs per call | 0.17–0.26 | 0.154 | 0.260 | 0.302 | 3 |
| `slot("root")`, cap, CPU µs per call | 0.17–0.26 | 0.191 | 0.276 | 0.301 | 3 |
| Core heap per node, realistic | 1,252–1,359 B | 1,409 B | 1,409 B | 1,409 B | 3, 4 |
| Core heap per node, cap | 1,252–1,359 B | 1,428 B | 1,428 B | 1,428 B | 3, 4 |
| Tree heap per node (realistic / cap) | 186–208 B | 191 / 189 B | 191 / 189 B | 191 / 189 B | — |
| Acceptance record heap per node (realistic / cap) | — | 113 / 159 B | 114 / 159 B | 114 / 159 B | — |

The core now retains about 70 B per node more than the audit measured: plans 051 to 053 gave every context `resource`, `upload` and `view` closures and the `keys`, `drag` and `drop` fields. The heap figures repeat to the byte across runs, so Task 4's 70% target is set against 1,428 B at the cap: at most 1,000 B.

## Chromium rows (`bench/surface-cost.bench.ts`, V8)

All three variants draw the same elements: 963 at 675 nodes, 7,133 at 4,994 nodes (`surface_cost_variants_draw_the_same_elements`). Focus stayed on the focused button through every update in each variant.

Three runs. Runs 1 and 2 used two warm-up rounds at the realistic size, and their realistic hand-written mount read 82–121 ms, slower than the cap's. That was the page warming up, not cost, so the stage now runs five warm-up rounds there. Run 3 is the primary record: [`057-surface-cost.md`](057-surface-cost.md). Runs 1 and 2 are given as a range where they differ.

| Row | Audit (hand / surface) | Hand-written | `<Surface>` | `/dom` | Task |
|---|---:|---:|---:|---:|---|
| Mount with style and layout, cap, ms | 97.5 / 196.6 | 100.2 (73.8–118.2) | 229.6 (161.9–526.4) | 253.9 (200.1–474.4) | 5, 7 |
| Commit alone, cap, ms | — | 36.6 | 184.2 | 206.6 | 7 |
| Mount with style and layout, realistic, ms | 11.6 / 26.8 | 32.2 | 63.2 | 58.6 | 5, 7 |
| Commit alone, realistic, ms | — | 11.3 | 48.1 | 43.5 | 7 |
| One-row update, cap, ms | 0.5–1.0 / 2.2–2.7 | 1.8 (1.8–3.7) | 5.4 (3.9–5.9) | 5.6 (4.1–7.9) | 2, 4, 6 |
| One-row update with focus on a button inside, cap, ms | — | 1.7 (2.0–4.8) | 18.0 (13.4–27.8) | 18.0 (12.0–28.9) | 8 |
| One-row update, realistic, ms | — | 1.2 | 2.8 | 2.2 | 2, 4, 6 |
| One-row update with focus, realistic, ms | — | 1.1 | 6.3 | 3.8 | 8 |
| Heap per node, cap | 931 / 2,301 B | 826 B | 2,563 B | 1,288 B | 3, 4, 5 |
| Heap per node, realistic | — | 952 B | 2,848 B | 1,394 B | 3, 4, 5 |

The heap rows repeat within 10 B across the three runs.

| Ratio to hand-written React (run 3; runs 1–2) | `<Surface>` | `/dom` |
|---|---:|---:|
| Mount, cap (audit 2.0×) | 2.29× (2.19–4.45×) | 2.53× (2.71–4.01×) |
| Mount, realistic (audit 2.3×) | 1.96× | 1.82× |
| One-row update, cap (audit 2–5×) | 3.00× (1.59–2.17×) | 3.11× (2.14–2.28×) |
| One-row update with focus, cap | 10.59× (5.79–6.70×) | 10.59× (6.00–6.02×) |
| Heap, cap (audit 2.5×) | 3.10× | 1.56× |
| Heap, realistic | 2.99× | 1.47× |

The `<Surface>` heap ratio rose from the audit's 2.5× to 3.1×: the hand-written tree retains less (826 B against 931 B, a different React fixture) and the surface more (2,563 B against 2,301 B, the context fields plans 051 to 053 added). `/dom` retains half of what `<Surface>` does, so most of the surface's extra heap is React's per-node components and props, not the core.

### Profile shares at the cap (run 1, idle samples left out)

| Function | Audit | Mount | One-row update | Task |
|---|---:|---:|---:|---|
| `getPropertyValue` (the computed-style read in `motion.gate`'s `using`) | 29.7% of a mount | 18.7% | — | 7 |
| The forced style and layout read every variant is charged (`settle`) | — | 18.2% | 39.1% | — |
| `surfaceAttributes` | 13.2% of an update | — | 9.2% | 2, 4 |
| `applyIndexed` | 23.0% of an update | — | absent | plan 050 Task 9 |
| `item` | 8.3% of an update | 1.6% | 3.3% | 5 |
| `Node` (bundled as `Node2`) | — | 1.5% | — | 5 |
| `diff` (motion) | 4.1% of an update | — | 2.7% | 6 |
| Garbage collection | 7.1–7.5% | 5.2% | below 0.6% | 3, 4 |
| `enterNode` | — | 3.2% | — | 9 |

`applyIndexed` is gone from the update profile: plan 050 Task 9's hand-on of the index removed it. The shares the audit named for Tasks 2, 5, 6 and 7 are still there.

### Focus continuity (`bench/streaming.bench.ts --production`)

| Row | Plan 049 | This run | Task |
|---|---:|---:|---|
| Focus continuity at 1,000 host elements | — | 0.200 ms | 8 |
| Focus continuity at 5,000 host elements | 0.500 ms | 1.800 ms (missed its 0.5 ms `wall` budget under load) | 8 |

### The validator in both engines

| `validateTree` | Nodes | Chromium wall µs/node (run 1 / run 2) | Bun CPU µs/node (run 1 / run 2) | Chromium ÷ Bun |
|---|---:|---:|---:|---:|
| agent-home | 679 | 2.711 / 2.665 | 2.247 / 2.368 | 1.21× / 1.13× |
| Cap queue | 4,994 | 2.892 / 2.167 | 2.105 / 2.065 | 1.37× / 1.05× |

Run 3 read 3.777 and 2.395 µs in Chromium against 3.019 and 2.342 µs in Bun (1.25× and 1.02×).

Plan 049 recorded the cap tree's arrival validation at 7.5–12.3 ms in Chromium against 6.5–7.2 ms in Bun (1.2–1.7×). On the same method in both engines the gap is 1.05–1.37× on this loaded host, and `enterNode` is 3.2% of a mount. Task 9 still gates the row; whether it changes code depends on its profile.

## Rows shared with other stages

| Row | Before | This run | Task |
|---|---:|---:|---|
| `patched.accept4900` (one-row `validatePatched` and `core.accept` at 4,900 nodes), CPU | gate 0.75 ms | 0.468 ms | 2, 4 |
| `streamE2e.4003.everyChange`, wall / CPU | 965 ms as plan 050 Task 10 recorded it; 441.6 / 533.0 ms in plan 049's bench attempt 4 | 680.2 / 759.7 ms | 9a |
| `streamE2e.1003.everyChange`, wall / CPU | 55.3 / 112.1 ms in plan 049 attempt 4 | 115.4 / 202.8 ms | 9a |

The every-change row still exceeds 500 ms CPU, so the plan 050 F5 handoff stands. It becomes Task 9a.

## Disposition per task

Every row the audit named still shows its cost, so no task is put to the owner as `decline`. Task 9 is the closest: the Chromium-to-Bun gap is smaller than plan 049's figure suggested, and the task already closes with the row gated if its profile names nothing that meets its bar.

## Proposed budgets

These follow plan 049's rule: `cpu` and `wall` rows at about twice the highest median, `count` rows at the measured figure with stated headroom, and `ratio` rows with a margin. The host was not quiet, so the `cpu` and `wall` budgets are set from these loaded medians and are provisional. Task 10 sets the final figures from a quiet run after Tasks 2 to 9a, and the owner confirms them then. A `wall` or `ratio` miss is only printed (`bench/metrics.ts`); a `cpu` or `count` miss fails the stage.

| Stage | Budget | Class | Figure | Basis |
|---|---|---|---:|---|
| `surface-core` | First context build, µs CPU per node, both sizes | `cpu` | 3 | highest median 2.106 µs (realistic, run 2) |
| `surface-core` | `slot("root")`, µs CPU per call, both sizes | `cpu` | 0.4 | highest median 0.302 µs |
| `surface-core` | Core heap per node, both sizes | `count` | 1,650 B | 1,428 B measured, 15% headroom |
| `surface-cost` | Element counts equal across the three variants | `count` | exact | `surface_cost_variants_draw_the_same_elements` |
| `surface-cost` | Focus kept through the updates, each variant | `count` | exact | — |
| `surface-cost` | `<Surface>` and `/dom` heap per node | `count` | 3,200 B and 1,600 B | 2,848 B and 1,394 B measured, about 12% headroom |
| `surface-cost` | Mount ratio to hand-written, both sizes and adapters | `ratio` | 3.5× | highest steady reading 2.71×; run 2's 4.45× was taken under load 51 |
| `surface-cost` | One-row update ratio | `ratio` | 8× | highest 6.11× (realistic, run 2, a 0.9 ms denominator at Chromium's 0.1 ms timer resolution) |
| `surface-cost` | Heap ratio | `ratio` | 3.5× | 3.11× measured |
| `surface-cost` | `<Surface>` cap mount, style and layout included | `wall` | 400 ms | 229.6 ms (run 3); 526 ms under load 51 |
| `surface-cost` | `<Surface>` cap one-row update | `wall` | 10 ms | 5.9 ms highest |
| `surface-cost` | `<Surface>` cap one-row update with focus inside | `wall` | 30 ms | 27.8 ms highest; Task 8 tightens it |
| `surface-cost` | `validateTree` in Chromium, µs per node, both trees | `wall` | 6 | 3.777 µs highest |

Targets the later tasks are held to, from these rows: Task 3 lowers the first context build by at least 20% and the core heap by at least 15%, and `slot("root")` to at most 0.030 µs; Task 4 brings the core heap to at most 70% of 1,428 B, that is 1,000 B; Task 8 brings the focused cap update to within 20% of the unfocused one.

## After Task 2 (2026-12-17)

`surfaceAttributes` keeps its answer per tree object (`src/css/surface.ts`), and the walk no longer allocates per node. Load average 1.1 to 1.6 for the profile run, 3 to 17 during the A/B.

| Row | Task 1 | After | Note |
|---|---:|---:|---|
| Style reads by a `<Surface>` re-render, or a `/dom` `set`, with the tree it drew | one per node | 0 | `a_surface_rerendered_with_the_same_tree_reads_no_node`, `a_dom_surface_set_without_a_new_tree_reads_no_node` |
| Share of a one-row update at the cap (Chromium profile) | `surfaceAttributes` 9.2% | `isResponsive` 6.0% | a patch makes a new tree object, so the walk still runs once per accepted revision; Task 4 removes it |

```bash
bun --conditions liveframe:source bench/surface-cost.bench.ts --profile
bun bench/ab.ts HEAD bench/surface-cost.bench.ts --runs 5 --metric surfaceCost.cap.surface.updateMs …
```

A/B against the parent commit (`591958d`), five rounds:

| Metric | Base median | Head median | Head ÷ base [95%] | Control ÷ base [95%] |
|---|---:|---:|---:|---:|
| `surfaceCost.cap.surface.updateMs` | 2.300 | 2.100 | 0.909 [0.600, 0.955] | 0.957 [0.600, 1.045] |
| `surfaceCost.realistic.surface.updateMs` | 0.800 | 0.800 | 1.000 [0.800, 1.143] | 1.000 [0.800, 1.286] |
| `surfaceCost.cap.dom.updateMs` | 2.500 | 2.100 | 0.800 [0.583, 1.045] | 0.875 [0.583, 1.040] |
| `surfaceCost.cap.surface.mountMs` | 94.00 | 96.60 | 0.980 [0.539, 1.086] | 0.949 [0.506, 1.193] |
| `surfaceCost.cap.surface.heapBytesPerNode` | 2,563 | 2,564 | 1.000 [0.995, 1.001] | 1.000 [0.995, 1.000] |

No row regresses. The update rows sit at Chromium's 0.1 ms timer resolution, so the gain is the profile share, not these milliseconds. No Bun stage calls `surfaceAttributes`: the change is outside the core, so `bench/surface-core.bench.ts` is unchanged by construction.

## After Task 3 (2026-12-17)

A node without events or style shares one frozen empty `events` and `style` and makes no `styleDeclarations` call; event metas are shared per `(type, confirm, irreversible)`; `slot()` reads a class string kept per catalog by kind, variant key and slot, and the root's string once per context; `build` and `subtreeOf` allocate `seen` and the key `Set` only for a node that reads local state; `/dom`'s `cssStyle` is keyed by the style object (`src/surface/core.ts`, `src/dom/renderer.ts`).

```bash
bun bench/ab.ts HEAD bench/surface-core.bench.ts --gate surfaceCore.realistic.buildUsPerNode
bun bench/ab.ts HEAD bench/patched.bench.ts
bun bench/ab.ts HEAD bench/selection.bench.ts
bun bench/ab.ts HEAD bench/surface-cost.bench.ts --runs 5 --metric surfaceCost.cap.surface.mountMs …
```

A/B against the parent commit (`a5d1cff`), seven rounds in Bun (load 3.4 to 7.0) and five in Chromium (load 7 rising to 38 from an unrelated campaign):

| Metric | Base median | Head median | Head ÷ base [95%] | Control ÷ base [95%] | Target |
|---|---:|---:|---:|---:|---|
| `surfaceCore.realistic.buildUsPerNode` | 1.642 | 0.970 | 0.583 [0.544, 0.615] | 0.916 [0.862, 1.016] | ≤ 0.80: met |
| `surfaceCore.cap.buildUsPerNode` | 1.416 | 0.916 | 0.640 [0.625, 0.700] | 0.992 [0.876, 1.082] | ≤ 0.80: met |
| `surfaceCore.realistic.coreHeapBytesPerNode` | 1,409 | 1,137 | 0.807 | 1.000 | ≤ 0.85: met |
| `surfaceCore.cap.coreHeapBytesPerNode` | 1,428 | 1,156 | 0.810 | 1.000 | ≤ 0.85: met |
| `surfaceCore.realistic.slotUsPerCall` | 0.1314 | 0.0119 | 0.098 [0.057, 0.148] | 0.925 [0.779, 1.647] | ≤ 0.030 µs: met |
| `surfaceCore.cap.slotUsPerCall` | 0.3032 | 0.0157 | 0.048 [0.033, 0.082] | 1.354 [0.782, 2.339] | ≤ 0.030 µs: met |
| `patched.accept4900.cpuMs` (gated) | 0.2104 | 0.1992 | 0.973 [0.927, 0.994] | 0.974 [0.951, 1.009] | no regression: pass |
| `selection` rows (11) | — | — | 0.919 to 1.059, every interval spanning 1 or below it | 0.957 to 1.069 | no regression |
| `surfaceCost.cap.surface.heapBytesPerNode` | 2,564 | 2,363 | 0.922 [0.917, 0.922] | 1.000 [0.995, 1.000] | reported |
| `surfaceCost.realistic.surface.heapBytesPerNode` | 2,860 | 2,638 | 0.923 [0.922, 0.924] | 1.000 [0.997, 1.002] | reported |
| `surfaceCost.cap.dom.heapBytesPerNode` | 1,287 | 1,176 | 0.914 [0.914, 0.914] | 1.000 [1.000, 1.000] | reported |
| `surfaceCost.cap.surface.mountMs` | 216.8 | 171.2 | 0.892 [0.177, 1.461] | 0.512 [0.130, 2.706] | reported, unusable |
| `surfaceCost.realistic.surface.mountMs` | 23.60 | 21.80 | 0.901 [0.363, 1.703] | 0.891 [0.131, 1.924] | reported, unusable |
| `surfaceCost.cap.dom.mountMs` | 176.3 | 130.8 | 0.742 [0.241, 0.958] | 0.509 [0.130, 1.379] | reported, unusable |

Both engines gain in memory: V8 retains 201 B (`<Surface>`) and 111 B (`/dom`) less per node at the cap, about what JavaScriptCore's core lost (272 B). The Chromium mount rows ran while the host's load rose from 7 to 38, and the control's own interval spans 0.13 to 2.7, so no mount time is proved either way; Task 10's quiet run measures them. The first single-run reading of `slot("root")` at the cap (0.023–0.036 µs) straddled the target until `slot` answered `root` from the context before the table lookup.

## After Task 4 (2026-12-17)

One `WeakMap` in the core holds one record per tree node, with the compiled bindings, the subtree's reads and the last build, where three tables held them (`src/surface/core.ts`). The subtree pass also finds whether the node or anything beneath it carries a responsive style value, under the rule that skips a previous node's children by identity, and the core notes the answer for each tree it accepts (`noteResponsive`, module-private in `src/css/surface.ts`), so `surfaceAttributes` walks no accepted tree. Load average 7 to 38 from an unrelated campaign.

```bash
bun bench/ab.ts HEAD bench/surface-core.bench.ts --gate surfaceCore.realistic.buildUsPerNode
bun bench/ab.ts HEAD bench/patched.bench.ts
bun --conditions liveframe:source bench/surface-cost.bench.ts --profile
bun bench/ab.ts HEAD bench/surface-cost.bench.ts --runs 5 --metric surfaceCost.cap.surface.heapBytesPerNode …
```

A/B against the parent commit (`9f7cfa8`), seven rounds in Bun and five in Chromium:

| Metric | Base median | Head median | Head ÷ base [95%] | Control ÷ base [95%] | Target |
|---|---:|---:|---:|---:|---|
| `surfaceCore.realistic.coreHeapBytesPerNode` | 1,137 | 991 | 0.871 | 1.000 | — |
| `surfaceCore.cap.coreHeapBytesPerNode` | 1,156 | 994 | 0.860 | 1.000 | ≤ 1,000 B (0.70 × Task 1's 1,428): met |
| `surfaceCore.realistic.buildUsPerNode` (gated) | 0.870 | 0.936 | 0.995 [0.969, 1.075] | 1.082 [1.039, 1.171] | no regression against Task 3: unusable, the control moved |
| `surfaceCore.cap.buildUsPerNode` | 0.731 | 0.702 | 0.940 [0.851, 0.961] | 1.053 [0.964, 1.070] | no regression: met |
| `surfaceCore.cap.slotUsPerCall` | 0.0121 | 0.0139 | 1.251 [1.006, 1.557] | 1.174 [0.658, 1.283] | ≤ 0.030 µs: met (the path is unchanged) |
| `patched.accept4900.cpuMs` (gated) | 0.1859 | 0.1882 | 1.012 [0.989, 1.066] | 1.002 [0.955, 1.056] | within its 1 ms gate; interval spans 1 |
| `surfaceCost.cap.surface.heapBytesPerNode` | 2,363 | 2,355 | 0.997 [0.996, 0.997] | 1.000 [1.000, 1.001] | reported |
| `surfaceCost.realistic.surface.heapBytesPerNode` | 2,637 | 2,626 | 0.996 [0.994, 0.999] | 1.001 [0.998, 1.003] | reported |
| `surfaceCost.cap.dom.heapBytesPerNode` | 1,176 | 1,178 | 1.002 [1.001, 1.002] | 1.000 [1.000, 1.001] | within rule 5's 2% |
| `surfaceCost.cap.surface.updateMs` | 2.800 | 3.000 | 0.909 [0.569, 1.500] | 1.115 [0.585, 1.893] | reported, unusable |
| `surfaceCost.cap.surface.mountMs` | 159.0 | 213.7 | 0.988 [0.565, 1.769] | 0.858 [0.710, 1.819] | reported, unusable |

| Row | Task 2 | After | Note |
|---|---:|---:|---|
| Share of a one-row update at the cap (Chromium profile) | `isResponsive` 6.0% | absent from the listed functions | the forced layout (`settle`) took 50.6% under load 11 |
| `style` reads accepting a one-row patch at 4,900 nodes, then `surfaceAttributes` on it | 5, then 4,900 | 5, then 0 | `accepting_a_patched_tree_visits_only_the_touched_path` |
| Core table reads per plain node on arrival | 5 | 2 | `building_a_context_allocates_no_event_or_style_object_for_a_plain_node` |

JavaScriptCore retains 162 B less per node at the cap. V8 retains 8 B less for `<Surface>` and 2 B more for `/dom`: its weak tables cost little per entry, so in Chromium the saving is the walk, not the memory. The record keeps the build and the subtree facts as two nested objects; flattening them into the record is the next lever if a field added later (plans 051–053's handoff) pushes the cap row past 1,000 B.

## After Task 5 (2026-12-17)

`/react`'s `item` draws an implementation that declares no portal, and is not the catalog's slot kind, directly under its node's `Boundary`: the pass-through `Node` component is gone. The element's props are the item itself, through `jsx(Component, item)`, because `jsx` keeps a config that holds no `key` (`react-jsx-runtime.production.js:18`, and the same branch in the development build). Load average 3.4 to 16 from an unrelated campaign.

```bash
TMPDIR=~/.cache/lf-tmp bun bench/ab.ts HEAD bench/surface-cost.bench.ts --runs 3 --metric surfaceCost.cap.surface.heapBytesPerNode …
bun --conditions liveframe:source bench/surface-cost.bench.ts
bun --conditions liveframe:source bench/page.bench.ts
bun --conditions liveframe:source bench/streaming.bench.ts
```

(`TMPDIR` because `/tmp`, a 31 GB tmpfs, was full with other projects' files, and `bench/ab.ts` installs its base worktree there.)

The two forms of the element's props, measured separately. The spread form ran as an A/B against the parent commit (`52d2f80`), three rounds. The no-copy form ran once: the heap rows repeat to within a few bytes.

| Metric | Base (`52d2f80`) | Spread `{...item}` | Item as props (taken) |
|---|---:|---:|---:|
| `surfaceCost.cap.surface.heapBytesPerNode` | 2,355 | 2,231 (0.947 [0.947, 0.948]) | 2,142 (0.910) |
| `surfaceCost.realistic.surface.heapBytesPerNode` | 2,628 | 2,505 (0.953 [0.952, 0.953]) | 2,416 (0.919) |
| `surfaceCost.cap.dom.heapBytesPerNode` (control: `/dom` is unchanged) | 1,178 | 1,178 (1.000) | 1,179 |
| `surfaceCost.cap.surface.mountMs` | 97.80 | 88.40 (0.910 [0.828, 1.015]) | load 15, not compared |
| `surfaceCost.realistic.surface.mountMs` | 11.90 | 15.00 (1.339 [0.849, 3.175]) | load 15, not compared |
| `surfaceCost.cap.surface.updateMs` | 1.900 | 1.900 (1.059 [0.905, 1.158]) | — |

Of the 438 B the audit charged to the two wrappers, the removed fiber with its own props object was 124 B per node and the copy of the item's props 89 B: 213 B together, 0.91× of the parent's row at both sizes. The rest is the per-node `Boundary`, which spec §11 keeps. The mount rows ran three rounds and their intervals span 1, so they are reported and prove nothing either way; the cap's point estimate is 0.91×.

| Row | Before | After | Note |
|---|---:|---:|---|
| Hydration renders (`bench/page.bench.ts`), agentHome / cap | 682 / 4,997 | 682 / 4,997 | nodes + portal-declaring nodes, exact |
| Implementation renders, `bench/streaming.bench.ts` mount / hydrate | 681 / 682 | 681 / 682 | exact |
| Components per plain node | `Boundary`, `Node`, implementation | `Boundary`, implementation | `an_implementation_mounts_directly_under_its_boundary` |

## After Task 6 (2026-12-18)

`motion.before` asks whether the design system projects motion (the answer is cached per identity, from the wrapper's computed `--lf-motion`) before it diffs the drawn trees. When the system projects none and no element is still exiting, it returns without walking either tree. With motion, the plan is the same as before. Load average 17 to 74 from an unrelated campaign, so no millisecond row proves anything either way.

```bash
TMPDIR=~/.cache/lf-tmp bun bench/ab.ts HEAD bench/motion.bench.ts --runs 5 --metric motion.chromium.commitAddedMs … -- --production
bun --conditions liveframe:source bench/surface-cost.bench.ts --profile
bun --conditions liveframe:source bench/surface-cost.bench.ts
```

| Row | Before | After | Note |
|---|---:|---:|---|
| Context `items` reads by the motion module on a one-row update over 500 rows, without motion | 4 (the diff of the changed path) | 0 | `a_design_system_without_motion_diffs_nothing_on_an_update`; with motion it still reads them |
| `--lf-motion` reads per design-system identity | 1, on the first structural change | 1, on the first changed tree | `the_motion_question_is_read_once_per_identity` |
| `diff` (motion) in the Chromium profile of a one-row update at the cap | 2.7% (Task 1) | absent from the listed functions | the rest of the update profile is the bench's forced layout (`settle`, 50.5% at load 32) and React |
| `motion.chromium.commitAddedMs` (`bench/motion.bench.ts --production`, A/B against `8451d01`, 5 rounds) | 1.2 ms | 0.6 ms | 0.500× [0.207, 18.3]: the interval spans 1; budget 2 ms holds on head |
| `motion.chromium.keyframeCommitAddedMs` | 0.0 ms | 0.2 ms | interval spans 1; budget 2 ms holds |
| One-row update, cap, `<Surface>` / `/dom` / hand-written | — | 2.4 / 2.2 / 1.3 ms | load 17 to 30; reported, not compared |
| One-row update, realistic, `<Surface>` / `/dom` / hand-written | — | 0.8 / 0.8 / 0.4 ms | load 17 to 30; reported, not compared |

One single run of `bench/motion.bench.ts --production` at load 44 missed the commit budget (4.0 ms, keyframe 2.7 ms, against 2 ms); the run before it read 1.1 and 0.5 ms, and the A/B's base side, without this change, varied as widely. The rows are `wall` and are proved only on a quiet host (Task 10).

## After Task 7 (2026-12-18)

`motion.gate` reads no style and forces no layout. It requests an animation frame. If a commit has run since the frame before it, the callback waits one more frame. Otherwise it sets `data-lf-motion` on the wrapper and portal container. So the frame that first styles the tree, and any revision drawn before the mark, styles them unmarked. Without animation frames the mark is set at once. `dispose` cancels a pending mark. Load average 9 to 11 for the single runs, 15 to 51 during the surface-cost A/B, and 5 to 15 during the motion A/B.

```bash
bun --conditions liveframe:source bench/surface-cost.bench.ts --profile
bun --conditions liveframe:source bench/surface-cost.bench.ts
TMPDIR=~/.cache/lf-tmp bun bench/ab.ts HEAD bench/surface-cost.bench.ts --runs 5 --metric surfaceCost.cap.surface.commitMs …
TMPDIR=~/.cache/lf-tmp bun bench/ab.ts HEAD bench/motion.bench.ts --runs 5 --metric motion.chromium.commitAddedMs motion.chromium.keyframeCommitAddedMs -- --production
bun --conditions liveframe:source bench/motion.bench.ts --production
```

| Row | Before | After | Note |
|---|---:|---:|---|
| `getComputedStyle` calls in a surface's first commit (`the_first_commit_reads_no_computed_style`, both adapters) | 1 or more | 0 | the case fails on `c776290` |
| `getPropertyValue` in the Chromium profile of a `<Surface>` mount at the cap | 18.7% (Task 1) | absent from the listed functions | the bench's own forced style and layout read (`settle`) is now 42.2% of the mount: the style pass left the commit for the read that charges every variant |
| Commit alone, cap, `<Surface>` ÷ hand-written | 5.03× (184.2 ÷ 36.6 ms, Task 1, load 30–61) | 2.94–2.95× (52.3 ÷ 17.8, 63.4 ÷ 21.5 ms) | two single runs at load 9–11. Ratios within one run, because the load differs from Task 1's |
| Commit alone, cap, `/dom` ÷ hand-written | 5.64× (206.6 ÷ 36.6 ms) | 1.85–2.26× (39.8 ÷ 21.5, 40.2 ÷ 17.8 ms) | same runs |
| Mount with style and layout, cap, `<Surface>` / `/dom` ÷ hand-written | 2.29× / 2.53× (Task 1) | 1.94–2.12× / 1.39–1.65× | the row that charges style and layout to every variant does not regress |
| A/B against `c776290`, 5 rounds, cap commit `<Surface>` / `/dom` | — | 0.731× [0.265, 3.668] / 0.543× [0.289, 2.146] | load 15–51: every interval spans 1, so the A/B proves nothing either way. The control rows spanned as widely |
| `motion.chromium.commitAddedMs` (A/B, 5 rounds) | 0.4 ms | 0.3 ms | 0.750× [0.750, 1.250]; budget 2 ms holds |
| `motion.chromium.keyframeCommitAddedMs` (A/B, 5 rounds) | 0.1 ms | 1.6 ms | 16.0× [15.0, ∞]: a real shift, explained below. Budget 2 ms holds; two single runs read 1.8 and 1.7 ms |
| `bench/motion.bench.ts --production`, every engine | budgets hold | budgets hold (exit 0) | WebKit and Firefox keyframe commit rows: 0.0–1.0 ms added |

**The keyframe row.** It times the first update after a mount. Before this task, `gate` asked "does this design system move" in the mount commit, so the timed update found the answer cached. Now the update asks first, through `before`. Since Task 6, `before` asks first on every changed tree, and the answer is still read once per identity. The bench commits inside an animation-frame callback. There, the keyframe system's infinite `pulse` animation on the 70 rows has already dirtied style for this frame, so the one `--lf-motion` read styles those rows. The cost comes once per surface, on its first update. It is bounded by what changed since the last frame, not by the size of the tree. An update that arrives between frames, from a network task, finds style clean and pays nothing. The `motion` system's row did not move, because its first update already reads computed style for its exits and moves. One way to put the cost back in no commit at all: read `--lf-motion` in the mark's frame callback before setting the mark. That is the variant the design note rejected because it forces a style pass outside the commit, so it is left to the owner.

Browsers: Chromium, Firefox and WebKit through Playwright 1.64.1. Both motion suites pass 28 of 28 in each engine.

## After Task 8 (2026-12-19)

`focusSnapshot` splits the list its query returns at the focused element's index: the query is in tree order, wrapper first, so the elements before the index are `before` and those after it `after`, as the position compare placed them (ancestors precede, descendants follow). A focused element the selector does not match (a `contenteditable`) is not in the list, and the existing compare loop places the others. Load average 11 to 73 during the A/B runs and 18 to 48 for the profile.

```bash
bun --conditions liveframe:source bench/streaming.bench.ts --production
TMPDIR=~/.cache/lf-tmp bun bench/ab.ts HEAD bench/streaming.bench.ts --runs 5 --metric focus.host5000.on.commitMs focus.host5000.off.commitMs focus.host5000.diffMs focus.host1000.diffMs -- --production
TMPDIR=~/.cache/lf-tmp bun bench/ab.ts HEAD bench/surface-cost.bench.ts --runs 5 --metric surfaceCost.cap.surface.focusedUpdateMs surfaceCost.cap.surface.updateMs surfaceCost.cap.dom.focusedUpdateMs surfaceCost.cap.dom.updateMs
# The profile of the focused update: a copy of bench/surface-cost.bench.ts whose profiled `advance` calls pass `true`, run with --profile, then deleted.
```

| Row | Before (`84aa622`) | After | Note |
|---|---:|---:|---|
| `surfaceCost.cap.surface.focusedUpdateMs` (A/B, 5 rounds) | 11.4 ms | 6.5 ms | 0.581× [0.259, 0.991]; control 1.333× [0.553, 1.483] |
| `surfaceCost.cap.dom.focusedUpdateMs` (A/B, 5 rounds) | 11.6 ms | 5.8 ms | 0.595× [0.253, 0.957]; control 1.230× [0.658, 1.646] |
| `surfaceCost.cap.surface.updateMs` / `dom.updateMs`, focus outside (A/B) | 3.1 / 3.1 ms | 3.3 / 3.2 ms | 1.250× [0.657, 1.516] / 0.920× [0.561, 1.742]: unchanged within the noise |
| Focused ÷ unfocused update, cap, `<Surface>` / `/dom` | 3.7× / 3.7× | 2.0× / 1.8× | target "within 20%" (1.2×) **not met**, see below |
| `focus.host5000.diffMs` (A/B, 5 rounds) | 0.3 ms | 0.4 ms | 0.800× [−1.500, 3.000]: a difference of two medians at Chromium's 0.1 ms timer, so neither "half of 0.5 ms" nor a regression can be read from it |
| `focus.host5000.on.commitMs` (A/B) | 1.5 ms | 1.6 ms | 1.067× [0.857, 3.667]. The streaming page's surface holds a few dozen tabbables, so the compare it saved was small there |
| `compareDocumentPosition` and `focusSnapshot` in the profile of a focused cap update | — | `focusSnapshot` 0.7% self; no compare | |

Self-time shares of the focused `<Surface>` cap update (30 updates after 10 warm ones): `querySelectorAll` 29.5%, `settle` (the bench's forced style and layout, which every variant pays) 23.3%, anonymous client code 12.5% (the spread of each `NodeList` into an array is attributed here), `querySelector` 6.6%, `item` 4.3%, the garbage collector 4.1%.

**Finding: the query, not the compare, is what remains.** The index split took the per-element compare out, and that halved the focused update. What is left of the focus cost, about 3 ms at 7,133 elements, is the tabbable query over the wrapper and the portal (`querySelectorAll` with a fifteen-way selector list), the `querySelector("[data-lf-ds]")` that asks whether a nested surface is present, and copying the `NodeList`s into one array. Hand-written React runs none of these, so no change inside the chosen design ("one `indexOf` in the list the query already returned") brings the focused update within 20% of the unfocused one. The ways to go further change what the snapshot holds: fold the nested-surface probe into the one query (`, [data-lf-ds]`), keep the `NodeList`s and an index and build `after` and `before` only on the rare path where focus was lost, or take no snapshot at all and find the neighbours after the update from a record of the focused element's place. Each needs its own design, and the last two were close to the options the task rejected. They are left to the owner (plan 057 Task 8 notes).

**Budgets.** `surfaceCost.cap.surface.focusedUpdateMs` is tightened from 30 to 15 ms, about twice the highest new median (6.5 ms under load 11 to 75). The streaming focus budget stays at 0.5 ms `wall`: twice its new median (0.4 ms) would loosen it, and the row is at the timer's resolution.

## After Task 9 (2026-12-19)

The id check tests the key-path grammar in place (`isKeyPath` in `src/validate/structure.ts`): no `` `${parentId}/` `` string and no slice per node, and no regular expression. Profiles, every paired figure and the tests that hold the verdicts are in [`057-validator-v8.md`](057-validator-v8.md). Load average 14 to 54.

```bash
bun bench/ab.ts HEAD bench/validator.bench.ts --runs 9
bun --conditions liveframe:source bench/surface-cost.bench.ts --out <file>
# The two-engine A/B and the profiles: scratch scripts over the stage's method, not kept (see 057-validator-v8.md).
```

| Row | Before (`f0112ec`) | After | Note |
|---|---:|---:|---|
| `validateTree`, cap tree, Chromium µs/node (A/B, 7 rounds) | 2.982 | 2.676 | 0.905× [0.870, 0.919] |
| `validateTree`, cap tree, Bun CPU µs/node (A/B) | 2.738 | 2.424 | 0.863× [0.832, 0.886] |
| `validateTree`, agent-home, Chromium µs/node (A/B) | 3.508 | 3.380 | 0.997× [0.908, 1.224]: inconclusive, control as wide |
| `validateTree`, agent-home, Bun CPU µs/node (A/B) | 3.204 | 2.755 | 0.860× [0.832, 0.869] |
| `bench/validator.bench.ts` `*.compiledCpuMs`, eight trees (A/B, 9 rounds) | — | — | 0.79–0.95×, seven pass; the 5-node tree is inconclusive |
| `surfaceCost.validate.*.chromiumUsPerNode`, stage run | 3.777 highest (Task 1) | 3.009 / 2.205 | gate 6 µs holds |
| Chromium ÷ Bun, stage run | 1.02–1.37× | 1.20× / 1.13× | no cause specific to V8 found |

## After Task 9a (2026-12-19)

The patch application records, for each children array it copies, the number of the array it copied and the lowest index it changed since (`inPlacePrefix` in `src/validate/patch.ts`). Below that index the copy holds the source's own child objects at the same positions. `validatePatched`'s passes (`queueMoved` in `classify`, `leaveChildren`, `arriveChildren`) and the core's (`shareNode`, `subtreeOf`, `drawnItems`) ask for it once per rebuilt parent and start there. Load average 22 to 61 from an unrelated campaign.

```bash
bun --cpu-prof --conditions liveframe:source bench/stream-e2e.bench.ts --rows 4000 --runs 1
bun bench/ab.ts c616f97 bench/stream-e2e.bench.ts --runs 7 --gate streamE2e.4003.everyChange.cpuMs -- --runs 1
bun bench/ab.ts c616f97 bench/patched.bench.ts --runs 7
bun bench/ab.ts c616f97 bench/surface-cost.bench.ts --runs 5 --metric surfaceCost.cap.surface.updateMs …
# Self time per function: a scratch reader of the .cpuprofile, not kept.
```

**Profile before** (Bun, the every-change row at 4,003 nodes, the whole stage): the six passes held 25.9% of the self time, which confirms plan 050's split after Tasks 3 and 4. `validatePatched`: `leaveChildren` 6.6%, `queueMoved` 4.0%, `arriveChildren` 3.4%. The core: `drawnItems` 6.1%, `shareNode` 3.0%, `subtreeOf` 2.8%. After the change, `queueMoved` and `leaveChildren` are gone from the listed functions, `arriveChildren` is at 1.1%, and `drawnItems` keeps its copy of the kept contexts.

**A regression found and fixed in execution.** The first version held the source array in each copy's record. That source is itself a copy with a record, so the chain kept every earlier children array of the stream alive: 4,000 arrays of up to 4,000 entries. The first A/B read 6.17× [5.75, 7.34] on the every-change row. A `WeakRef` to the source did not help, because a `WeakRef` keeps its target alive until the current job ends, and the whole stream runs in one chain of microtasks. The record now names its source by a number kept in a second `WeakMap`, so it holds no array.

| Metric | Base median | Head median | Head ÷ base [95%] | Control ÷ base [95%] | Target |
|---|---:|---:|---:|---:|---|
| `streamE2e.4003.everyChange.cpuMs` (gated) | 1,794 | 1,256 | 0.684 [0.654, 0.744] | 0.965 [0.833, 1.171] | under 500 ms on a quiet host: not provable here |
| `streamE2e.4003.everyChange.ms` | 1,923 | 903.2 | 0.559 [0.444, 0.597] | 1.151 [0.619, 1.381] | — |
| `streamE2e.4003.everyChange.clientMs` | 1,555 | 669.7 | 0.504 [0.403, 0.519] | 1.151 [0.630, 1.310] | — |
| `streamE2e.4003.perFrame.cpuMs` | 298.9 | 264.1 | 0.756 [0.674, 0.884] | 0.957 [0.673, 1.174] | — |
| `streamE2e.1003.everyChange.cpuMs` | 811.1 | 692.3 | 0.869 [0.739, 0.992] | 1.129 [0.929, 1.158] | — |
| `patched.accept4900.cpuMs` (gated) | 0.6342 | 0.4815 | 0.759 [0.715, 0.929] | 0.925 [0.871, 1.043] | no regression: met (a one-row set at row 2,000 skips the 2,000 rows before it) |

Chromium (V8), the `/surface` and `/dom` one-row update rows, five rounds against the same parent at load 30 to 60. The update rows move in steps of 0.1 ms, and their controls are as wide as their intervals, so no row is proven either way. The heap rows are unchanged.

| Metric | Base median | Head median | Head ÷ base [95%] | Control ÷ base [95%] |
|---|---:|---:|---:|---:|
| `surfaceCost.cap.surface.updateMs` | 3.400 | 4.200 | 1.235 [1.029, 1.531] | 1.000 [0.969, 1.912] |
| `surfaceCost.cap.dom.updateMs` | 3.500 | 4.100 | 1.233 [0.811, 1.500] | 0.971 [0.929, 1.306] |
| `surfaceCost.realistic.surface.updateMs` | 1.300 | 1.600 | 1.077 [1.000, 1.600] | 0.769 [0.750, 0.900] |
| `surfaceCost.realistic.dom.updateMs` | 1.200 | 1.700 | 1.200 [0.846, 1.800] | 0.900 [0.692, 1.083] |
| `surfaceCost.cap.surface.focusedUpdateMs` | 6.600 | 7.800 | 1.441 [1.152, 1.485] | 0.981 [0.894, 2.176] |
| `surfaceCost.cap.dom.focusedUpdateMs` | 6.800 | 8.200 | 1.321 [0.986, 1.871] | 1.170 [0.836, 1.735] |
| `surfaceCost.cap.surface.heapBytesPerNode` | 2,142 | 2,143 | 1.000 [1.000, 1.001] | 1.000 [0.999, 1.001] |
| `surfaceCost.cap.dom.heapBytesPerNode` | 1,176 | 1,175 | 0.999 [0.999, 1.002] | 1.000 [1.000, 1.001] |

Two intervals lie wholly above 1, so the head's own Chromium profile of the cap update (`--profile`, load 33 to 69) was read for the new code. `inPlacePrefix`, `copied` and `changed` are not among the listed functions (the floor is 0.6%). The samples go to the bench's `settle` (42.6%) and the garbage collector (13.4%); `subtreeOf` (1.0%), `classify` (0.8%) and `acceptTouched` (0.6%) are the core and validator functions listed. The change adds a constant number of table reads per rebuilt parent and takes out loops over its children, so nothing in it can cost 0.8 ms on one update. Even so, the rows stay unproven until a quiet host reads them (Task 10).

## After Task 9b (2026-12-20)

`focusSnapshot` (`src/dom/focus.ts`) walks out from the focused element in document order across the wrapper and the portal container, never into a nested surface, and keeps up to `NEAR` (32) tabbable candidates on each side. It runs no `querySelectorAll` over the surface. When a side held more, it also keeps the focused element's ancestors, so a removal that takes every kept candidate falls back to the first tabbable element in or after the nearest surviving ancestor. `openOverlay` keeps an unbounded snapshot. Load average 3 to 8.

```bash
bun bench/ab.ts HEAD bench/surface-cost.bench.ts --runs 3   # TMPDIR=~/.cache/lf-tmp, against fa107cf
```

| Metric | Base median | Head median | Head ÷ base [95%] | Control ÷ base [95%] |
|---|---:|---:|---:|---:|
| `surfaceCost.cap.surface.focusedUpdateMs` | 3.500 | 1.900 | 0.529 [0.528, 0.543] | 1.029 [0.861, 1.057] |
| `surfaceCost.cap.dom.focusedUpdateMs` | 3.500 | 1.800 | 0.543 [0.514, 0.563] | 0.914 [0.886, 1.094] |
| `surfaceCost.realistic.surface.focusedUpdateMs` | 1.000 | 0.800 | 0.800 [0.727, 0.900] | 1.000 [1.000, 1.182] |
| `surfaceCost.realistic.dom.focusedUpdateMs` | 1.000 | 0.800 | 0.800 [0.800, 0.889] | 1.000 [1.000, 1.000] |
| `surfaceCost.cap.surface.updateMs` | 1.800 | 1.900 | 1.056 [0.842, 1.167] | 1.000 [1.000, 1.000] |
| `surfaceCost.cap.dom.updateMs` | 1.800 | 1.800 | 1.000 [0.944, 1.056] | 0.944 [0.944, 1.056] |
| `surfaceCost.cap.surface.heapBytesPerNode` | 2,142 | 2,143 | 1.000 [1.000, 1.001] | 1.000 [1.000, 1.001] |

The focused update at the cap is now level with the unfocused one (1.9 against 1.9 ms for `<Surface>`, 1.8 against 1.8 ms for `/dom` in the A/B; 1.8 against 1.7 and 1.6 ms in the closing record below), against 1.9–2.0× after Task 8: Task 8's target, within 20%, is met. `bench/streaming.bench.ts --production`'s `focus.host5000.diffMs` read 0.2 ms (budget 0.5 ms).

## After Task 10 (2026-12-20)

The closing record, at load 2.4 to 3: [`057-surface-cost-final.md`](057-surface-cost-final.md), with `bench/surface-core.bench.ts`, `bench/stream-e2e.bench.ts` and `bench/streaming.bench.ts --production` run straight after it. The host does not meet plan 049's quiet rule: `scripts/bench-quiet.ts --only surface-core,surface-cost,stream-e2e,motion-production,validator` waited 300 s and found 1.96 cores busy outside the stages (another project's pilot, 1.2 to 2 cores throughout). So the `wall` and `ratio` rows below are read on a near-quiet host, not proved under the rule. Every budget passed.

```bash
bun --conditions liveframe:source bench/surface-cost.bench.ts --out plans/evidence/057-surface-cost-final.md
bun --conditions liveframe:source bench/surface-core.bench.ts
bun --conditions liveframe:source bench/stream-e2e.bench.ts
bun --conditions liveframe:source bench/streaming.bench.ts --production
bun --conditions liveframe:source bench/motion.bench.ts --production
bun --conditions liveframe:source bench/validator.bench.ts
```

### Every row, before and after

| Row | Task 1 (load 30–61) | Closing (load 2.4–3) |
|---|---:|---:|
| First context build, CPU µs per node, 675 / 4,994 nodes | 1.318–2.106 / 1.189–1.642 | 0.662 / 0.484 |
| `slot("root")`, CPU µs per call, 675 / 4,994 nodes | 0.154–0.302 / 0.191–0.301 | 0.0076 / 0.0104 |
| Core heap per node, 675 / 4,994 nodes | 1,409 / 1,428 B | 991 / 994 B |
| `<Surface>` heap per node, 675 / 4,994 nodes | 2,848 / 2,563 B | 2,415 / 2,142 B |
| `/dom` heap per node, 675 / 4,994 nodes | 1,394 / 1,288 B | 1,304 / 1,177 B |
| `<Surface>` cap mount, style and layout included | 229.6 ms | 84.0 ms |
| `<Surface>` cap one-row update | 5.4 ms | 1.7 ms |
| `<Surface>` cap one-row update, focus inside | 18.0 ms | 1.8 ms |
| `validateTree` in Chromium, µs per node, agent-home / cap | 3.777 / 2.395 | 1.425 / 1.215 |
| `validateTree` in Bun (`bench/validator.bench.ts`), agent-home | 2.1–3.4 µs per node (Task 9, load 14) | 1.300 (budget 1.5: holds) |
| `motion.chromium.keyframeCommitAddedMs` | 1.6 ms (Task 7, load 5–15) | 1.5 ms (budget 2: holds) |
| `streamE2e.4003.everyChange.cpuMs` | 759.7 ms | 306.2 ms (now gated under 500) |
| `focus.host5000.diffMs` (`streaming --production`) | 1.800 ms | 0.200 ms |

The Chromium millisecond rows of Task 1 ran at load 30 to 61 and are inflated. The ratios below are the fair comparison.

### The audit's ratios, after this plan

| Ratio to hand-written React | Audit (2026-12-04) | Task 1 | Closing: `<Surface>` | Closing: `/dom` |
|---|---:|---:|---:|---:|
| Mount, 4,994 nodes | 2.0× | 2.29× | 1.69× | 1.44× |
| Mount, 675 nodes | 2.3× | 1.96× | 1.77× | 1.46× |
| One-row update, 4,994 nodes | 2–5× | 3.00× | 1.42× | 1.33× |
| One-row update with focus inside, 4,994 nodes | — | 10.59× | 1.50× | 1.50× |
| Heap per node, 4,994 nodes | 2.5× | 3.10× | 2.60× | 1.43× |

Every ratio improved on Task 1's. Beside the audit, the heap ratio did not: 2.60× against 2.5×. `<Surface>` now keeps less per node than the audit measured (2,142 B against 2,301 B), but the bench's hand-written reference keeps less too (825 B against 931 B, a leaner fixture than the audit's), and plans 051 to 053 added context fields since. The 675-node update ratios (2.0–2.3×) divide by a 0.3 ms reference at Chromium's 0.1 ms timer resolution.

### Final budgets (confirmed by the owner, 2026-12-20)

| Stage | Budget | Class | Provisional | Final | Basis |
|---|---|---|---:|---:|---|
| `surface-core` | First context build, µs CPU per node | `cpu` | 3 | 1.6 | highest quiet median 0.799 |
| `surface-core` | `slot("root")`, µs CPU per call | `cpu` | 0.4 | 0.06 | highest quiet median 0.027 |
| `surface-core` | Core heap per node | `count` | 1,650 B | 1,150 B | 994 B, about 15% headroom |
| `surface-cost` | `<Surface>` / `/dom` heap per node | `count` | 3,200 / 1,600 B | 2,700 / 1,450 B | 2,415 / 1,305 B, about 12% headroom |
| `surface-cost` | Mount ratio | `ratio` | 3.5× | 3× | quiet 1.4–2.0× |
| `surface-cost` | One-row update ratio | `ratio` | 8× | 4× | quiet 1.3–2.3× over 0.3–1.2 ms references |
| `surface-cost` | Heap ratio | `ratio` | 3.5× | 3× | 2.6× |
| `surface-cost` | `<Surface>` cap mount | `wall` | 400 ms | 170 ms | quiet 78.0–84.7 ms |
| `surface-cost` | `<Surface>` cap one-row update | `wall` | 10 ms | 4 ms | quiet 1.7–2.0 ms |
| `surface-cost` | `<Surface>` cap update, focus inside | `wall` | 15 ms | 4 ms | quiet 1.8–1.9 ms after Task 9b (the owner confirmed 8 ms from 3.6 ms before it; the same rule gives 4) |
| `surface-cost` | `validateTree` in Chromium, µs per node | `wall` | 6 | 3 | quiet 1.425–1.509 |
| `stream-e2e` | `streamE2e.4003.everyChange.cpuMs` | `cpu` | recorded | under 500 ms | 306–361 ms at load 3; 395–487 ms at load 15–20 |

A `cpu` budget fails the stage on any host. The every-change row read 1,256 ms at load 22 to 44 in Task 9a and the context build 2.2 µs at load 48 here, so a heavily loaded run can fail either; the owner accepted that.

## After Task 10b (2026-12-20)

Task 10b shares the `emit` of a node without `events` (one no-op) and the `resource` of a kind without a handle prop (one per kind and catalog, on `KindSpec`). Paired A/B against `cc31080` (Task 10a), at load 12 to 21, from other projects' builds.

```bash
TMPDIR=~/.cache/lf-tmp bun bench/ab.ts HEAD bench/surface-core.bench.ts --runs 7
TMPDIR=~/.cache/lf-tmp bun bench/ab.ts HEAD bench/surface-core.bench.ts --runs 9 --gate surfaceCore.realistic.buildUsPerNode
TMPDIR=~/.cache/lf-tmp bun bench/ab.ts HEAD bench/surface-cost.bench.ts --runs 3
```

| Row | Before | After | Head ÷ base [95%] | Control |
|---|---:|---:|---|---|
| Core heap per node, 675 / 4,994 nodes (Bun) | 990.6 / 993.9 B | 940.3 / 943.6 B | 0.949 [0.949, 0.949] at both sizes | 1.000 |
| First context build, 675 nodes (18 rounds, gated) | 0.872 µs | 0.866 µs | 0.956 [0.866, 1.073], inconclusive | 0.972 [0.857, 1.162] |
| First context build, 4,994 nodes | 0.598 µs | 0.568 µs | 0.937 [0.804, 1.022]; a 9-round run read 0.880 [0.752, 0.994], pass | 1.079 [0.807, 1.297] |
| `<Surface>` heap per node, 675 / 4,994 (Chromium) | 2,413 / 2,142 B | 2,371 / 2,098 B | 0.983 / 0.979 | 0.999 / 1.000 |
| `/dom` heap per node, 675 / 4,994 | 1,306 / 1,177 B | 1,261 / 1,129 B | 0.967 / 0.960 | 0.999 |
| `<Surface>` heap ratio to hand-written, 675 / 4,994 | 2.57× / 2.60× | 2.52× / 2.54× | 0.982 / 0.979 | 1.000 / 0.999 |
| `/dom` heap ratio, 675 / 4,994 | 1.39× / 1.43× | 1.34× / 1.37× | 0.967 / 0.960 | 1.000 / 0.999 |

- **About 50 B per node in Bun and 44–48 B in Chromium:** one closure for most nodes (the queue's rows carry no events) and one for every node of a kind without a handle prop.
- **The heap ratio is still above the audit's 2.5×** (2.54× at the cap). The rest of `<Surface>`'s cost over `/dom`, about 970 B per node, is React's: the per-node `Boundary` (§11 keeps it), the implementation's fiber and the element. Of the remaining closures, `slot`, `announce` and `upload` read the node's id or classes.
- **Not proved: the Chromium mount and update rows.** Their controls ran from 1.0× to 6.2× at this load, so they are unusable. Every head point estimate is at or below 1 (0.71–1.00).
