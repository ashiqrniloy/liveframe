# Phase 7 Part AR: Client Renderer Cost and Memory

Depends on: plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md) complete through its Task 14 (the two-class benchmark gate rule, `scripts/bench.ts`) and plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) Task 1 (the 0.5.0 scope-extension decision; `register-0.5.0.json`, `docs/migration-0.5.md` and `docs/adopters-0.5.md` exist from plan 043). It builds on plan [022](022-Phase-7-Part-I-Release-0-2-2-Performance-And-Accessibility.md) (node reuse in `<Surface>`), plan [029](029-Phase-7-Part-P-Release-0-3-0-Interaction-Outcomes-Local-Bindings-And-Surface-Core.md) (the `/surface` core), plan [035](035-Phase-7-Part-V-Browser-Renderer-Cost-And-Resilience.md) (the focus snapshot bounded by the surface, one draw per implementation), plan [038](038-Phase-7-Part-Y-Rendering-Capabilities.md) (design-system motion, the `/dom` adapter) and plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md) (`validatePatched`, single-draw hydration). Followed by plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md), which releases it: this plan is numbered after the release plan because it was added later, and it executes before it. Source: the owner's client performance audit of 2026-12-04 and the owner's instruction of the same day, verbatim: "All of the changes and improvements should ship with 0.6.0". Two of the audit's items live in plan 050: the per-patch index and id-set copies (its Task 9) and the fixed per-node costs of `render()` (its Task 9a).

## Objectives

- Measure what a surface costs beside hand-written React for the same DOM, and gate it, so the cost an adopter feels is a row in `bun run bench`.
- Gate the three client costs no budget covers today: the first context build, the client heap per node, and the compiled validator in V8.
- Stop walking the whole tree on every `<Surface>` render to learn whether it is responsive.
- Take the per-node allocations that serve nothing out of the context build, and keep one record per tree node in the core instead of three.
- Draw an implementation with one fewer React component per node.
- Skip the motion diff for a design system that projects no motion, and stop forcing a style pass inside the first commit.
- Split the focus snapshot without one DOM call per tabbable element.

## Expected Outcome

- `plans/evidence/057-baseline.md` holds the audit's rows, measured again on the tree plan 049 left under plan 049's rule, and [`decision-logs/2026-12-17-1322-client-renderer-cost-for-0-5-0.md`](../decision-logs/2026-12-17-1322-client-renderer-cost-for-0-5-0.md) approves the design note and the budgets.
- `bun run bench` runs two new stages, `bench/surface-core.bench.ts` and `bench/surface-cost.bench.ts`, with budgets for the first context build, the core's heap per node, `<Surface>` against hand-written React (mount, one-row update and heap), a one-row update with focus inside the surface, and `validateTree` in Chromium.
- A `<Surface>` that renders again with the tree it already drew visits no tree node, and a one-row patch visits only the touched path, in the core and in both adapters.
- The core's heap per node is at most 70% of its baseline, and `slot()` builds no string after its first call for a kind, variant and slot.
- `/react` mounts one component fewer per node whose implementation declares no portal, with the same markup, hydration counts and error containment.
- A design system without motion costs an update no tree diff, and the first commit of a surface reads no computed style.
- `docs/model.md` "Performance" states what a surface costs beside hand-written React, with the bench that proves it.

This plan implements the client half of the performance work in roadmap Phase 7's 0.5.0. Spec sections touched: §6.3 (style props, unchanged in meaning), §10 (validation, measured only), §11 (renderer: the surface core, `<Surface>`, the `/dom` adapter, focus continuity and motion). Only Task 7 changes the spec's meaning, and only in when the `data-lf-motion` mark is set; its decision is taken in Task 1. Every item is an optimisation, and the roadmap allows an optimisation only when a measurement calls for it: the audit is that measurement, Task 1 repeats it under the gate rule, and an item whose baseline row no longer shows the cost is put to the owner as `decline`. No format, catalog, stored document or host contract changes. No version is bumped and nothing is published here.

The audit's figures, which Task 1 reproduces (Ryzen 9 PRO 7940HS, 16 logical CPUs, load average 10 to 36 from an unrelated campaign, so milliseconds are inflated and the ratios and heap figures are the reliable part; Bun 1.4.5, headless Chromium through Playwright 1.64.1, React 19.3.1 production build; the queue of `bench/fixtures/scale.ts`):

| Row | Hand-written React | `<Surface>` | Ratio |
|---|---:|---:|---:|
| Mount with style and layout, 4,994 nodes | 97.5 ms | 196.6 ms | 2.0× |
| Mount with style and layout, 675 nodes | 11.6 ms | 26.8 ms | 2.3× |
| One-row update, 4,994 nodes | 0.5–1.0 ms | 2.2–2.7 ms | 2–5× |
| Heap per node, 4,994 nodes | 931 B | 2,301 B | 2.5× |

- Hand-written React with a class boundary and a pass-through component around each node, as `<Surface>` adds them: 1,369 B per node, so the two wrappers are 438 B of the 1,370 B that `<Surface>` adds.
- Share of a one-row update's CPU at 4,994 nodes (Chromium profile): `applyIndexed` 23.0%, `surfaceAttributes` 13.2%, `item` 8.3%, garbage collection 7.5%, the motion `diff` 4.1%.
- Share of a mount's CPU at 4,994 nodes: the computed-style read in `motion.gate` 29.7% (a style pass moved into the commit, not added: the hand-written tree still owed 23.4 ms of style after its commit and the surface owed none), garbage collection 7.1%.
- Bun: the first context build is 0.95–1.76 µs per node, beside 1.5 µs per node budgeted for validation; the core retains 1,252–1,359 B per node beside 186–208 B for the tree itself; `slot("root")` is 0.17–0.26 µs per call.
- A scratch variant of `context()` with Task 3's changes: context build 24% lower, core heap 1,128 B per node (17% lower), `slot("root")` 0.011–0.014 µs.
- Three WeakMaps keyed by one node retain 448 B per node; one WeakMap holding one merged record retains 220 B.

## Rules for every task

1. **Law 2 is not weakened.** Nothing is drawn that the validator did not accept, and no check on an arriving tree is removed. A cache is keyed on the identity of an object the core accepted, never on its content, and a copy of a tree finds no entry.
2. **Law 3 is not weakened.** `styleDeclarations` keeps its check of every style prop it projects. Task 3 skips only the call for a node that carries no `style`.
3. **Measure, then change.** Each task names its row in `plans/evidence/057-baseline.md` and reports the same row afterwards, paired with `bench/ab.ts` against the task's parent commit. Timing assertions live in `bench/`, never in `bun run check`; a check that work is not done is an operation count in `src/__tests__/surface-core-work.test.ts`, as plan 033 Task 9 settled.
4. **Behaviour is pinned first.** Each task that restructures runs the suites that pin the adapters before and after: `rendererSuite`, `rendererBrowserSuite` and `domRendererBrowserSuite`, `surface-dom-parity.test.ts`, the React and DOM browser tests and the motion browser tests. A task that needs one of them changed says which case and why.
5. **Both engines.** A change to a hot path is measured in Bun (JavaScriptCore) and in Chromium (V8). A gain in one engine that costs the other more than 2% is not taken without the owner's word.
6. **Register.** A changed declaration has an entry in `scripts/release/api/register-0.5.0.json` and a line in `docs/adopters-0.5.md`. As drafted, no task changes a declaration.
7. **Reference hosts.** Synapta's operator surfaces and Clay's agent surface are the evidence that long lists and several surfaces on one page are common. Each task states the cost for any app; no shape is bent to either host.

## Handoffs from sibling plans

- **Plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) Task 1 names this plan in the 0.5.0 scope-extension decision**, and creates the register and the two documents this plan writes into. Task 1 here runs after it.
- **Plan 050 Task 9 owns the per-patch copies** (`new Map(indexTree(base))` at `src/validate/patch.ts:81`, and the two `Set` copies at `src/validate/patched.ts:208-209`). This plan's one-row update rows in `bench/surface-cost.bench.ts` are that task's client-side before and after. Whichever of the two runs second re-measures the row and sets its budget.
- **The every-change stream row comes here (plan 050 Task 10, F5; owner's approval 2026-12-07).** Plan 050 Task 9 brought `bench/stream-e2e.bench.ts`'s `streamE2e.4003.everyChange.ms` from 2,682 to 965 ms, against the 500 ms plan 046's handoff asked for, and left it recorded, not gated. What still grows with an appended list on every update is two sets of per-child identity passes over the growing parent, plus one copy of the children array per apply (about 8%, which an immutable tree needs):
  - `validatePatched`'s passes (`classify` with `queueMoved`, `leaveChildren` and `arriveChildren` in `src/validate/patched.ts`), about 24% of samples;
  - the surface core's passes (`drawnItems`, `subtreeOf` and `shareNodes` in `src/surface/core.ts`), about 20%.
  Removing the first alone leaves about 730 ms, so one task here owns both. Task 1 gave it to Task 9a. It skips an append's in-place prefix (the children before the first changed index that keep their identity) in both sets of passes, holds `validatePatched` to the whole walk with the existing differential and fuzz tests, and then gates the row under 500 ms CPU on a qualifying host, or records why not. Evidence: [plan 050 stream rows](evidence/050-baseline.md#the-stream-rows-after-task-9-2026-12-06), [plan 050 impact analysis](evidence/050-impact-analysis.md) F5.
- **Plans [051](051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md), [052](052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md) and [053](053-Phase-7-Part-AN-Layouts-As-Widgets-And-Customization-Records.md) also edit `src/surface/core.ts`, `src/react/renderer.tsx` and `src/dom/renderer.ts`** (the page fetcher, view state, shortcuts, drag and drop, the shadow-root mode and slot filling). Whichever plan runs later re-checks its citations in its Task 1. A field those plans add to a node context or to the per-node record goes into the one record Task 4 leaves, and a new per-node allocation is counted by Task 1's heap row.
- **Plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md) releases this plan**: its acceptance log, its benchmark record and its impact sweep cover plan 057 as they cover plans 050 to 055.

## Tasks

- [x] Task 1: Record the client baseline, add the missing bench rows and settle the design
  - Acceptance Criteria:
    - Functional:
      - `bench/surface-core.bench.ts` (Bun) reports, on the queue of `bench/fixtures/scale.ts` at 96 rows (675 nodes) and at `CAP_ROWS` (4,994 nodes): CPU per node for `createSurfaceCore().accept` of a tree the validator has already accepted, so the walk is skipped and what is timed is the context build; CPU per call of `slot("root")` over every context; and the heap the core retains per node, read with `heapStats()` after `Bun.gc(true)` as `bench/scale.bench.ts` reads it, beside the heap of the tree and of the acceptance record.
      - `bench/surface-cost.bench.ts` with its client `bench/surface-cost-client.tsx` (Chromium, React's production build, through `browserHost(…, production = true)`) draws the same queue three ways: through `<Surface>` with the fixture renderer of `src/__tests__/fixtures/react-surface.tsx`, through `/dom`'s `mount` with the fixture of `bench/dom-client.tsx`, and through hand-written memoised React components that produce the same elements, classes and inline styles from the same tree data. It asserts that the three draw the same number of elements, apart from the surface's own wrapper, portal and live regions.
      - For each of the three it reports, at 675 and 4,994 nodes, with the variants interleaved in one page: the mount (parse, commit, then one forced style and layout read, so each variant is charged the style and layout its tree owes); a one-row update (a `validatePatched` patch for the surface and `/dom`, new data sharing every other node for the hand-written tree); the same update with focus on a button inside the tree; and the heap retained per node, read through a CDP session (`HeapProfiler.collectGarbage`, then `Runtime.getHeapUsage`) in a fresh page per variant after one warm mount and unmount.
      - The same stage reports `validator.validateTree` in Chromium on the 679-node `agent-home` tree and on the cap tree, in µs per node, beside the Bun figure of `bench/validator.bench.ts` for the same trees.
      - Both files are stages in `scripts/bench.ts`. Every budget has a class: CPU rows `cpu`, heap rows `count`, browser milliseconds `wall`, and the surface-to-hand-written ratios `ratio`.
      - `plans/evidence/057-baseline.md` records every row on the tree as plan 049 left it, with host load, the audit's figure beside each, and the Chromium profile shares of a mount and of a one-row update at the cap. A row that no longer shows the audit's cost is put to the owner as `decline` for the task that names it.
      - `plans/evidence/057-client-cost-design.md` states the shapes Tasks 2 to 9a propose: the tree-identity memo in `surfaceAttributes` and the `responsive` aggregate; the shared empty `events` and `style` values and the per-catalog slot classes; the one record per tree node; the implementation element without the pass-through; the reordered motion check; the motion mark set after the first frame instead of after a forced style read; and the index split of the focus snapshot. Per item it states the law it touches and what holds it.
      - `decision-logs/<date>-client-renderer-cost-for-0-5-0.md` is written with `create-decision-log` after the owner approves the design note, the motion-mark timing of Task 7 (the one change of spec meaning) and each budget. Budgets follow plan 049's rule: about twice the highest quiet median for `cpu` and `wall` rows, the measured figure with stated headroom for `count` rows.
      - Every `file:line` this plan cites is re-checked against the tree, and Tasks 2 to 9a are amended before they start.
    - Performance: this task is the measurement. It changes no runtime code. Each new stage finishes within the 120 s stage limit.
    - Code Quality: the benches use `bench/metrics.ts` (`budget`, `metric`, `timed`) and `bench/fixtures/scale.ts`; no new harness and no new fixture tree. The hand-written components live in the bench client only and are never imported by `src/`.
    - Security: n/a — no runtime path changes. The design note states, per item, the law it touches.
  - Approach:
    - Skills to Use:
      - `investigate-first` — the baseline decides whether each item is still worth building.
      - `create-decision-log` — the design, the budgets and Task 7's timing need the owner's explicit approval.
      - `find-docs` — Playwright's CDP session and React's production build.
      - `liveframe-execution` — `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - Playwright 1.64.1, `class-cdpsession` (Context7 `/microsoft/playwright/v1.64.1`): `page.context().newCDPSession(page)` and `session.send(method, params?)`. Chromium only, so the heap rows are Chromium rows.
      - Chrome DevTools Protocol, `HeapProfiler.collectGarbage` and `Runtime.getHeapUsage` (`usedSize`).
      - Bun 1.4.5, `bun:jsc` `heapStats()` and `Bun.gc(true)`, as `bench/scale.bench.ts` uses them.
    - Documentation Reviewed:
      - `roadmap.md` §1 "Budgets on realistic sizes"; `decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md` (the budget classes); `plans/evidence/049-scale-baseline.md` (§ "Page rows": the cap arrival at 67–108 ms and arrival validation alone at 7.5–12.3 ms in Chromium, against 6.5–7.2 ms in Bun); `plans/evidence/022-browser-profile.md` (the last split of a browser update).
      - `bench/page.bench.ts` and `bench/page-client.tsx` (the host, the patch chain and the `flushSync` spans this stage reuses); `bench/patched.bench.ts` (the only gated row over the surface core, a one-row patch); `src/__tests__/bench-harness.test.ts:57` (`every_bench_file_is_a_stage_or_listed_as_excluded`).
    - Options Considered:
      - Reuse `bench/page.bench.ts` for the comparison — rejected: its rows are absolute times of `<Surface>` alone, and the figure an adopter needs is the ratio to the same DOM without Liveframe.
      - Compare against plain DOM calls instead of React — rejected as the only reference: a React host's alternative is React. `/dom` is measured in the same stage, against the same hand-written reference.
      - Gate the heap with `performance.memory` — rejected: it is coarse and bucketed; the CDP figure after a forced collection repeated within 1% in the audit.
    - Chosen Approach:
      - Two stages, one per engine, built from the audit's method, with the hand-written tree as the reference every later task is measured against.
    - API Notes and Examples:
      ```ts
      const cdp = await page.context().newCDPSession(page);
      for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage");
      const { usedSize } = await cdp.send("Runtime.getHeapUsage");
      ```
      ```bash
      bun --conditions liveframe:source bench/surface-core.bench.ts
      bun --conditions liveframe:source bench/surface-cost.bench.ts --out plans/evidence/057-surface-cost.md
      ```
    - Files to Create/Edit:
      - `bench/surface-core.bench.ts`, `bench/surface-cost.bench.ts`, `bench/surface-cost-client.tsx`: new.
      - `scripts/bench.ts`: the two stages, appended so earlier stages keep their order.
      - `plans/evidence/057-baseline.md`, `plans/evidence/057-client-cost-design.md`: new.
      - `decision-logs/<date>-client-renderer-cost-for-0-5-0.md`: new, after approval.
      - `docs/adopters-0.5.md`: a "Client cost" section, filled by the tasks below.
      - This plan: amended citations and tasks.
  - Test Cases to Write:
    - `every_bench_file_is_a_stage_or_listed_as_excluded` (existing): fails if either new file is not a stage.
    - `surface_cost_variants_draw_the_same_elements` (asserted inside the stage, as `bench/page.bench.ts` asserts its counts): fails if the hand-written tree, `/dom` and `<Surface>` stop drawing the same DOM, which would make the ratio meaningless.
  - Notes (executed 2026-12-17):
    - **Stages.** `bench/surface-core.bench.ts` (Bun) and `bench/surface-cost.bench.ts` with `bench/surface-cost-client.tsx` (Chromium, production React) are stages 29 and 30 of `scripts/bench.ts`. The Chromium stage runs in about 72–83 s; `--profile` adds the self-time shares of a `<Surface>` mount and of 30 one-row updates at the cap, with idle and `(program)` samples left out of the total.
    - **Amended in execution: the `/dom` fixture.** `bench/dom-client.tsx`'s implementations (`src/__tests__/fixtures/dom-renderer.ts`) wrap every node in a `display: contents` element and draw one span per slot, so they do not draw what `react-surface.tsx` draws, and the element counts could not match. The client defines `/dom` implementations that draw exactly what the React fixture draws for the queue's kinds (a `div` with the root slot's class, style and text; a `button` with its label span). All three variants then draw 963 and 7,133 elements.
    - **Amended in execution: the validator rows.** Both engines are timed by one method inside this stage (200 warm-ups, the median of five batches of 200, on one parsed tree): Chromium in wall time, Bun in process CPU time, which is steadier on a loaded host than reading `bench/validator.bench.ts`'s figure from another process.
    - **Baseline** ([`057-baseline.md`](evidence/057-baseline.md), [run record](evidence/057-surface-cost.md)). The host ran at load 30 to 61 from an unrelated build campaign, so no `wall` or `ratio` budget is proved; heap figures repeat to within 10 B. Every audit row still shows its cost, so no task is put as `decline`: `surfaceAttributes` 9.2% of an update, `getPropertyValue` 18.7% of a mount, the motion `diff` 2.7%, the core heap 1,428 B per node (up from 1,252–1,359 B: plans 051–053's context fields), `<Surface>` heap 3.1× hand-written React and `/dom` 1.56×, a focused update 3.3–4.7× an unfocused one. `applyIndexed` is gone from the update profile (plan 050 Task 9). The Chromium-to-Bun validator gap is 1.02–1.37×, smaller than plan 049's figure; Task 9 still gates the row and changes code only if its profile earns it.
    - **Handoff disposed.** The every-change stream row (plan 050 F5) read 759.7 ms CPU at 4,003 nodes; it is the new Task 9a, after Task 4 because both rewrite the core's per-child passes.
    - **Decision** ([2026-12-17 client renderer cost](../decision-logs/2026-12-17-1322-client-renderer-cost-for-0-5-0.md)): the owner approved the [design note](evidence/057-client-cost-design.md) as written, Task 7's motion-mark timing, and the budgets of baseline § "Proposed budgets" as provisional; they are set in both stages, and Task 10 sets the final figures from a quiet run.
    - **Citations** in Tasks 2 to 9 re-checked and amended: `src/surface/core.ts` grew to about 1,990 lines under plans 051–053, `Item` carries sixteen props, plan 053's `SlotNode` stays beside `PortalNode` in Task 5, and plan 052's ownership filter in `focusSnapshot` keeps document order for Task 8. Plan 050 Task 9 already removed the per-patch copies the handoff cites.
    - **`docs/adopters-0.5.md`'s "Client cost" section** is created by the first task that has an adopter-facing row, not here: Task 1 changes no runtime path.

- [x] Task 2: Answer whether a tree is responsive once per tree, not once per render
  - Acceptance Criteria:
    - Functional:
      - Today `surfaceAttributes` walks every node of the tree, allocating `Object.values(node.style ?? {})` per node, to learn whether any style value is responsive (`src/css/surface.ts:37-46`). `<Surface>` calls it on every render (`src/react/renderer.tsx:558`) and `/dom` on every draw and every `set` (`src/dom/renderer.ts:295`). A tree with no responsive value, the common case, is walked whole each time: on a patch, on a local write, and whenever the host's own component re-renders with the tree unchanged.
      - `surfaceAttributes` keeps the answer per tree object, so a second call with the same tree visits no node. Its signature, its result and its `density` rejection are unchanged, and a host that calls it directly gets the same strings.
      - The memo is keyed on the tree object's identity and holds only a boolean. A copy of a tree, or a tree no call has seen, is walked as today.
      - `<Surface>` rendered again with the tree it drew, and `/dom`'s `set` with no new tree, read no tree node.
    - Performance: the baseline row is `surfaceAttributes`' share of a one-row update at the cap (audit: 13.2%; Task 1: 9.2%). After this task a re-render with an unchanged tree costs no walk (an operation count), and the one-row update rows of `bench/surface-cost.bench.ts` do not regress. The walk that remains, once per accepted revision, is removed by Task 4.
    - Code Quality: one module-level `WeakMap<UiTree, boolean>` in `src/css/surface.ts`; no new export and no register entry. The walk itself stops allocating per node: it reads `node.style` with a `for…in` loop.
    - Security: law 2 — the function is documented for a validated tree, and the adapters pass only the tree their core accepted. The memo cannot change what is drawn, only which scope class the wrapper carries. A test covers a different tree object with the same content, which gets its own walk and its own answer.
  - Approach:
    - Skills to Use:
      - `surgical-patch` — one function, one cache.
      - `liveframe-execution` — `references/styling.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/css/surface.ts`, `src/validate/accepted.ts` (the pattern for a module-private record keyed by tree identity) and spec §6.4.
    - Documentation Reviewed:
      - Spec §6.4 ("Only a surface whose tree uses responsive values gains `lf_container`") and §11 (`surfaceAttributes({ theme, designSystem, tree, transparency?, density? })`); `docs/styling.md` on scope attributes.
    - Options Considered:
      - `useMemo` in `<Surface>` and a cached key in `/dom` — rejected: two copies of one rule, and a third-party adapter over `/surface` would keep the walk.
      - A `responsive` field on `SurfaceSnapshot` — rejected: a public addition for a fact `surfaceAttributes` can keep itself.
      - Record the fact in the validator's acceptance record — rejected here: `validatePatched` would have to maintain it for every operation. Task 4 keeps it in the core's per-node record, which is already maintained per touched node.
    - Chosen Approach:
      - A tree-identity memo inside `surfaceAttributes`, so every caller gains and nothing public changes.
    - API Notes and Examples: n/a — no public change.
    - Files to Create/Edit:
      - `src/css/surface.ts`: the memo and the allocation-free walk.
      - `src/__tests__/react-surface.test.tsx` and `src/__tests__/dom.test.ts`: the cases below (Task 1 re-check: the existing `lf_container` cases live in the renderer suites under `src/conformance/renderer/`).
      - `src/__tests__/surface-core-work.test.ts`: the operation count.
      - `plans/evidence/057-baseline.md`: the "after" column.
  - Test Cases to Write:
    - `surface_attributes_walks_a_tree_once`: a tree whose `style` getters count reads; the second call reads none. Fails if the memo is removed.
    - `an_equal_copy_of_a_tree_gets_its_own_answer`: a responsive tree and a non-responsive copy with the same ids give different classes. Fails if the memo keys on anything but identity.
    - `a_surface_rerendered_with_the_same_tree_reads_no_node`: `<Surface>` rendered twice with one tree object. Fails if the adapter walks again.
    - Existing responsive cases (`lf_container` present for a responsive value, absent otherwise, never on the portal) pass unchanged.
  - Notes (executed 2026-12-17):
    - **Change.** `src/css/surface.ts` keeps a module-private `WeakMap<UiTree, boolean>`; `isResponsive` walks a tree it has not seen with a `for…in` over `node.style` and no per-node allocation. Signature, result and the `density` rejection are unchanged; no export, no register entry, no spec or docs change.
    - **Amended in execution: where the adapter tests live.** `react-surface.test.tsx` and `dom.test.ts` run without a DOM and cannot re-render a surface, so the two adapter cases are browser tests: `a_surface_rerendered_with_the_same_tree_reads_no_node` in `react-browser.test.tsx` and `a_dom_surface_set_without_a_new_tree_reads_no_node` in `dom-browser.test.ts`. Both count `style` reads through `src/__tests__/fixtures/style-reads.ts`, installed after the tree is accepted: the validator refuses a node whose `style` is an accessor, so a counted tree cannot be the arrival. `surface_attributes_walks_a_tree_once` is in `surface-core-work.test.ts` and `an_equal_copy_of_a_tree_gets_its_own_answer` in `react-surface.test.tsx`. Each of the four fails with the memo removed.
    - **Measured** ([baseline § After Task 2](evidence/057-baseline.md#after-task-2-2026-12-17)). The walk's share of a one-row update at the cap fell from 9.2% to 6.0%: a patch makes a new tree object, so it still runs once per accepted revision, as this task expected, and Task 4 removes it. The A/B against `591958d` shows no regression (cap `<Surface>` update 0.909× [0.600, 0.955]; heap 1.000×). No Bun stage calls `surfaceAttributes`.
    - **Check.** `bun run check` passed build, generation, typecheck, lint and format; its test run failed 25 cases in `conformance-renderer-browser.test.tsx` and `conformance-dom-browser.test.ts` with "Target page, context or browser has been closed" under load 12 to 14. Both files rerun alone on a quieter host: 98 pass, 0 fail.
    - **For Task 4.** Patches copy on write (`own` in `src/validate/patch.ts`), so an accepted tree is never changed in place and the identity memo cannot go stale. Task 4's note to the memo can write into the same `WeakMap`.

- [x] Task 3: Take the allocations that serve nothing out of the context build
  - Acceptance Criteria:
    - Functional:
      - Today `context()` (`src/surface/core.ts:1190-1287`) does, for every node: an `Object.entries`, `map`, `fromEntries` and `freeze` chain to build `events`, with one frozen meta object per event, even when the node has no events (`:1202-1216`); a call to `styleDeclarations(node.style ?? {}, catalog)` that allocates an empty input, a result, a style object and a class array for a node without style (`:1199`); and a `slot()` that checks the slot name, joins the class and spreads an array on every call (`:1229-1233`). `build` allocates a `seen` array for a node that reads nothing (`:1761`), and `subtreeOf` a `Set` for a node with no bindings (`:1378`).
      - A node without `events` gets one shared frozen empty `events` object. Event metas are shared per `(type, confirm, irreversible)`: there are at most sixteen.
      - A node without `style` gets one shared frozen empty style and no call to `styleDeclarations`. A node with `style` is projected and checked as today.
      - `slot(name)` returns a string built once per `(kind, variant, axis values, slot)` for the catalog, kept beside the catalog's kind specs (`specsFor`, `:431-460`). The root slot adds the node's style-prop classes, joined once per context. An undeclared slot still throws `Undeclared slot: <kind>.<name>`.
      - `seen` is a shared empty array for a node that reads no local key, and `subtreeOf` allocates its `Set` only when a key is read.
      - `/dom`'s `cssStyle` (`src/dom/renderer.ts:139-148`, today keyed by the context in `styles` at `:136`) is keyed by the style object, so the shared empty style is converted once.
      - Every value an implementation receives is equal to today's. The only observable difference is identity: two nodes without style share one `style` object, which is frozen. `docs/renderer.md` states that `props`, `style` and `events` are read-only; if it did not before, `docs/migration-0.5.md` carries a heading for an implementation that assigned to `style` in place.
    - Performance: `bench/surface-core.bench.ts`: the first context build is at least 20% lower than Task 1's row at both sizes (audit variant: 24%), the core's heap per node at least 15% lower (audit variant: 17%), and `slot("root")` at most a tenth of its row. `bench/patched.bench.ts` and `bench/selection.bench.ts` do not regress. The mount rows of `bench/surface-cost.bench.ts` are reported in both engines.
    - Code Quality: the change stays in `src/surface/core.ts` and `src/dom/renderer.ts`. The shared values are module constants beside `NONE` and `NO_ERRORS` (`:403-406`). No class, no new module and no export.
    - Security: law 3 — `styleDeclarations` keeps its check for every style it projects (rule 2), and a test proves an invalid style value still throws at the projection. Law 2 — `emit` reads the same `node.events` and runs the same `carries` check; the shared metas hold no node data.
  - Approach:
    - Skills to Use:
      - `safe-refactor` — values pinned by the existing suites, then the allocations removed.
      - `karpathy-guidelines` — the smallest change that removes each allocation.
    - Library Documentation to Check Before Implementation:
      - none; read `src/surface/core.ts:403-460` and `:1190-1287`, `src/css/style-props.ts:139-171` and `src/css/names.ts` (`slotClass`).
    - Documentation Reviewed:
      - Spec §6.3 (style props), §11 ("`slot(name)`, the one recipe class for that slot; the root slot adds style-prop classes only"); `docs/renderer.md` on implementation props.
      - The audit's scratch variant and its three figures, in this plan's introduction.
    - Options Considered:
      - Skip the style check in the core, because the validator accepted the tree — rejected: it is law 3's check at the point of projection, it runs only for nodes that carry style, and the measured saving comes from the nodes that carry none.
      - Cache projected styles by content, so 713 rows with `{ gap: "space.2" }` share one object — rejected: building the key costs about what the projection costs.
      - Cache each context's slot strings on the context — rejected: per-node memory for strings that are equal across every node of a kind.
    - Chosen Approach:
      - Shared constants for the empty cases, and slot classes kept per catalog beside the kind specs.
    - API Notes and Examples: n/a — no public change.
    - Files to Create/Edit:
      - `src/surface/core.ts`: `context`, `specsFor`, `build`, `subtreeOf`.
      - `src/dom/renderer.ts`: `cssStyle`.
      - `src/__tests__/surface-core.test.ts`, `src/__tests__/surface-core-work.test.ts`, `src/__tests__/dom.test.ts`: the cases below.
      - `docs/renderer.md` (the read-only statement); `docs/migration-0.5.md` (tentative — only if the docs did not already say it); `docs/adopters-0.5.md`.
      - `plans/evidence/057-baseline.md`: the "after" columns.
  - Test Cases to Write:
    - `a_node_without_events_or_style_shares_the_empty_values`: identity across two nodes, both frozen. Fails if a per-node object returns.
    - `slot_returns_the_same_classes_as_before_for_every_kind_variant_and_axis`: the proof catalog's every kind, variant and axis combination against `slotClass` plus the node's style-prop classes. Fails on any drift in a class string.
    - `undeclared_slot_throws` (existing): fails if the cache answers a name the definition does not declare.
    - `an_invalid_style_value_still_throws_at_the_projection`: a context built for a node whose style the validator would reject. Fails if the check is skipped for a styled node.
    - `building_a_context_allocates_no_event_or_style_object_for_a_plain_node`: an operation count in `surface-core-work.test.ts`.
    - `rendererSuite`, `domRendererBrowserSuite` and `surface-dom-parity.test.ts` pass unchanged.
  - Notes (executed 2026-12-17):
    - **Change.** `src/surface/core.ts`: `NO_EVENTS`, `NO_STYLE` and `METAS` (sixteen frozen metas, by intent type and `confirm * 2 + irreversible`) beside `NONE`; `context()` builds `events` with a `for…in` only when the node has events, calls `styleDeclarations` only when it has `style`, and joins its style-prop classes once. `KindSpec` gains `slotClasses` (variant key, then slot, filled on first ask; an undeclared slot is never cached and still throws), and `slot("root")` answers from the context after its first call. `withKeys` lets `subtreeOf` allocate its `Set` only when a key is read, and `build` stores `NONE` as `seen` for a node that reads nothing. `src/dom/renderer.ts`: `cssStyle` is keyed by the style object. No export, no register entry, no spec change.
    - **Amended in execution: where the tests live.** The proof catalog declares no axes, so `slot_returns_the_same_classes_as_before_for_every_kind_variant_and_axis` runs over `conformance/corpus/common/axes-proof-catalog.json` (the proof kinds plus `button.tone`): every kind, variant and axis combination, with and without two responsive style props, each slot asked twice, against `slotClass` plus `styleDeclarations`' classes. `dom.test.ts` draws nothing, so the `/dom` case is `dom_nodes_without_style_share_one_converted_style` in `dom-browser.test.ts`, through a `styles` capture added to `src/__tests__/fixtures/dom-renderer.ts`. Added `nodes_with_events_of_one_kind_share_their_metas`. `an_invalid_style_value_still_throws_at_the_projection` changes a validated node's style before `accept`, which skips the walk for an accepted tree, so only the projection's check can refuse it. The two identity tests and the operation count fail on the parent commit; the slot and law-3 tests pass on both, as they pin values.
    - **Pinned counts updated** in `surface-core-work.test.ts`, each with a note: per arrival of the 103-context tree, 103 freezes and 103 `WeakMap` reads fewer (the events and the projection's catalog lookup), 103 `Map` reads more (the slot table) and 52 `Set`s fewer; the one-row patch path drops from 3 freezes, 2 `Set`s and 18 `WeakMap` reads to 1, 0 and 16. A plain node now costs five `WeakMap` reads in the core and no freeze or `Set` (`building_a_context_allocates_no_event_or_style_object_for_a_plain_node`).
    - **Measured** ([baseline § After Task 3](evidence/057-baseline.md#after-task-3-2026-12-17)), A/B against `a5d1cff`: first context build 0.583× (675 nodes) and 0.640× (cap); core heap 1,409 → 1,137 B and 1,428 → 1,156 B per node (0.81×); `slot("root")` 0.012 and 0.016 µs per call (target 0.030). `bench/patched.bench.ts` passes (0.973× [0.927, 0.994]) and `bench/selection.bench.ts` does not regress. Chromium retains 0.92× the heap per node for `<Surface>` and 0.91× for `/dom`; its mount rows ran under load 7 to 38 and prove nothing either way (control 0.13–2.7), so Task 10 reads them on a quiet host.
    - **Check.** `bun run check` passed build, generation, typecheck, lint and format; its first test run, beside another session's suite at load 15 to 25, failed 17 cases in `conformance-renderer-browser.test.tsx` and one in the starter's `browser.test.ts` (closed pages, timeouts). Both files pass alone, and a second full `bun run test` passed: 3,386 pass, 0 fail.
    - **Docs.** `docs/renderer.md` now states that `props`, `style` and `events` are read-only and shared where equal (it did not before), so `docs/migration-0.5.md` § "Other changes to check" carries the frozen empty `style` and `events`. `docs/adopters-0.5.md` gains its "Client cost" section with this row.
    - **For Task 4.** Its target already counts Tasks 3 and 4 together (≤ 1,000 B at the cap), so from 1,156 B it now needs about 14% more, not 30%; no amendment. The context still carries its `resource`, `upload`, `view` and `slot` closures, which this task left alone. The slot table sits on `KindSpec`, per catalog, and needs no field in the per-node record.

- [x] Task 4: Keep one record per tree node in the core, and carry the responsive answer in it
  - Acceptance Criteria:
    - Functional:
      - Today the core keeps three WeakMaps keyed by the same tree node: `entries`, `compiled` and `subtrees` (`src/surface/core.ts:1299-1301`). Each build looks a node up in two or three of them, and each holds its own entry per node (audit: 448 B per node for the three, 220 B for one merged record).
      - One `WeakMap<UiNode, …>` holds one record per node with what the three held: the compiled bindings, the subtree's reads, and the last build's entry. Reuse rules are unchanged: a node is rebuilt only when a local key it or its subtree reads changed, `shown` is honoured, and a failed node still blocks reuse of its ancestors.
      - The record also holds whether the node or anything beneath it carries a responsive style value, aggregated when the subtree is first read, under the same rule that skips a previous node's unchanged children. The core tells `surfaceAttributes`' memo (Task 2) the answer for each tree it accepts, so an accepted revision is never walked for it: a one-row patch reads the touched path only.
      - A tree the core did not accept still gets the walk.
    - Performance: `bench/surface-core.bench.ts`: the core's heap per node is at most 70% of Task 1's row after Tasks 3 and 4 together (1,428 B at the cap, so at most 1,000 B), and the first context build does not regress against Task 3. `bench/patched.bench.ts` stays within its 1 ms gate, and `surfaceAttributes` no longer appears in the Chromium profile of a one-row update at the cap (Task 1's row: 9.2%).
    - Code Quality: the record's type replaces `Entry` and `Subtree` (`:504-530`); `bindingsOf`, `subtreeOf` and `build` read one lookup per node. The responsive note is a module-private function of `src/css/surface.ts`, imported by path and not exported from `/css`. No new export.
    - Security: law 2 — the responsive answer is written only for a tree the core accepted, from records keyed by node identity; a forged or copied tree has no record and is walked. The answer chooses a scope class and nothing else.
  - Approach:
    - Skills to Use:
      - `safe-refactor` — behaviour pinned by `surface-core.test.ts`, `surface-core-work.test.ts`, `local-bindings.test.tsx`, `local-membership.test.tsx` and `shown-root.test.tsx` before the structure changes.
      - `liveframe-execution` — `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/surface/core.ts:1360-1408` and `:1584-1764`.
    - Documentation Reviewed:
      - Spec §8 (`when`, `bind`, `shown`) and §11 (node reuse); plan 036 Task 4 (module-level intent and context code in the core); plan 046 Task 4 (`accepting_a_patched_tree_visits_only_the_touched_path`).
      - The audit's micro-measure of three WeakMaps against one, in this plan's introduction.
    - Options Considered:
      - Contexts as class instances with `slot`, `emit` and `announce` on the prototype (measured at 189 B against 478 B per context in a JavaScriptCore micro-measure) — rejected: implementations receive the three as detached functions (`ImplementationProps`, `src/react/implement.ts:23`), so each node needs its three function objects whichever object holds them, and binding them in each adapter would allocate them again.
      - A symbol-keyed slot on the tree node instead of a WeakMap — rejected: accepted trees are data the host also holds, and the core writes nothing onto them.
      - Leave the three maps and add a fourth for the responsive flag — rejected: it adds the cost this task removes.
    - Chosen Approach:
      - One record per node, written by the functions that wrote the three maps, with the responsive aggregate beside the reads it is computed with.
    - API Notes and Examples: n/a — no public change.
    - Files to Create/Edit:
      - `src/surface/core.ts`: the record and its readers.
      - `src/css/surface.ts`: the module-private note the core calls.
      - `src/__tests__/surface-core-work.test.ts`, `src/__tests__/surface-core.test.ts`: the cases below.
      - `plans/evidence/057-baseline.md`: the "after" columns.
  - Test Cases to Write:
    - `surface_core_work_per_arrival_and_event_is_unchanged` (existing, `surface-core-work.test.ts:118`): its counts are restated for one lookup per node and fail if a second map returns.
    - `accepting_a_patched_tree_visits_only_the_touched_path` (existing, `:195`): now also counts `style` reads, and fails if a patched arrival is walked for responsiveness.
    - `a_patch_that_adds_the_first_responsive_value_adds_the_container_class`, `a_patch_that_removes_the_last_one_drops_it`: both adapters. Fail if the aggregate is stale after a patch.
    - `a_responsive_value_under_a_hidden_node_still_counts`: a node whose `when` is false. Fails if the aggregate follows drawn contexts instead of the tree, which `surfaceAttributes` walks whole.
    - `a_failed_node_still_blocks_reuse_of_its_ancestors` (existing, `:226`) passes unchanged.
  - Notes (executed 2026-12-17):
    - **Change.** `src/surface/core.ts`: `entries`, `compiled` and `subtrees` are one `records` table of `NodeRecord` (`bindings`, `subtree`, `entry`), made by `recordOf`. The subtree pass makes a node's record, and the build reads it once and passes it to `subtreeOf` and `bindingsOf`. A rebuild replaces the record's `entry`, where a new map entry was written, and `invalidate` clears `entry` where it deleted. `Entry` loses `reads` and `readers`, which were always the subtree's own, so the build reads them from the subtree. `Subtree` gains `responsive` (the node or anything beneath it) and `childrenRead` becomes `childrenNoted`, which also counts a responsive child. So a previous node's children are skipped by identity only when none reads anything or is responsive, and the aggregate cannot go stale behind the skip. `stage` notes the root's answer for the tree it accepted. `src/css/surface.ts` gains `hasResponsiveStyle` (the one per-node test, shared with `isResponsive`) and `noteResponsive`, both imported by path and not exported from `/css`. No export, no register entry, no spec change.
    - **Amended in execution: the record nests `Entry` and `Subtree` rather than replacing them.** The criterion's heap target is met with the two kept as the record's fields (994 B per node at the cap, against at most 1,000 B), and nesting leaves the reuse check and the subtree pass as they were. Flattening them into the record would need a "not yet found" flag for each half. It is the next lever if a field a later plan adds pushes the cap row past its target.
    - **Tests.** `surface_core_work_per_arrival_and_event_is_unchanged` is restated: an arrival does 212 table reads and 107 writes, where it did 520 and 312; a local write does 104 reads and no write, where it did 155 and 51. A plain node now costs two table reads, both of its one record, where it cost five. `accepting_a_patched_tree_visits_only_the_touched_path` counts `style` reads: 5 on the touched path (the new root and row each read by the subtree pass and their context, plus the root once by `shareNode`), then none when `surfaceAttributes` is asked about the patched tree. Its table counts go from 16 reads and 7 writes to 11 and 4. Added `a_patch_that_adds_the_first_responsive_value_adds_the_container_class` and `a_patch_that_removes_the_last_one_drops_it` to `react-browser.test.tsx` and `dom-browser.test.ts`, each followed by a sibling patch that must keep the answer, and `a_responsive_value_under_a_hidden_node_still_counts` to `surface-core.test.ts`. Mutation checks: dropping the note fails the touched-path and hidden-node cases. A skip that ignores responsiveness fails the "adds" case in both adapters, because the sibling patch then skips the responsive row.
    - **Measured** ([baseline § After Task 4](evidence/057-baseline.md#after-task-4-2026-12-17)), A/B against `9f7cfa8` at load 7 to 38. Core heap 1,156 → 994 B per node at the cap and 1,137 → 991 B at 675 nodes, 0.70× of Task 1's row with Task 3: met. First context build 0.940× at the cap. The 675-node gate came out "unusable" because its control moved (1.082×), with head ÷ base 0.995× [0.969, 1.075], so no regression. `bench/patched.bench.ts` 1.012× [0.989, 1.066], within its 1 ms gate. In the Chromium profile of a one-row update at the cap, neither `isResponsive` nor `surfaceAttributes` is among the listed functions any more (Task 2: 6.0%). Chromium's heap per node barely moves (`<Surface>` 0.997×, `/dom` 1.002×, within rule 5's 2%), because V8's weak tables cost little per entry. The Chromium update and mount rows ran under load up to 38 and prove nothing either way.
    - **Docs.** `docs/adopters-0.5.md` § "Client cost" gains this task's row.
    - **Check.** `bun run check` passed build, generation, typecheck, lint and format. Its test run, at load 27 to 53 from an unrelated campaign, ran past the command's 40-minute limit, with 3,281 passing and 110 failing in five files. The failures were closed browsers and timeouts, and a closed browser fails every case after it in its file. Rerun alone, each file passes: `conformance-renderer-browser.test.tsx` 55 of 55 at load 9, `dom-drag-browser.test.ts` 7, the starter's `dom-conformance.test.ts` 104 and `browser.test.ts` 47, and `cli-mcp.test.ts`, whose six timed-out cases pass alone. HEAD shows the same failure mode: `conformance-renderer-browser.test.tsx` lost three cases there at load 32.
    - **For Task 9a.** It skips an append's in-place prefix in `drawnItems`, `subtreeOf` and `shareNodes`. `subtreeOf`'s skip now keys on `childrenNoted`, so a prefix that holds a responsive or reading child is visited, and only by record lookup. The prefix skip must keep that rule, or the responsive answer goes stale (the two adapter cases above fail).

- [x] Task 5: Draw an implementation without the pass-through component
  - Acceptance Criteria:
    - Functional:
      - Today `/react` mounts three components per node: `Boundary`, then `Node` or `PortalNode`, then the implementation (`Boundary` at `src/react/renderer.tsx:152-175`, `Node` at `:177-180`, `PortalNode` at `:182-185`, chosen in `item` at `:294-334`). `Node` only spreads the item into the implementation, so each node carries one fiber and one copy of its sixteen props that draw nothing. Plan 053 added `SlotNode` (`:188-193`) for the catalog's slot kind, which reads `FillContext`; it stays. The audit measured the two wrappers together at 438 B per node, and `Node` at the same self time as `item` in a mount.
      - For an implementation that declares no portal and is not the catalog's slot kind, `item` creates the implementation's element once per context, inside the node's `Boundary`. `PortalNode` stays for an implementation declared with `{ portal: true }`, which is the only one that reads the portal context.
      - The per-node error boundary, the node fallback, `Diagnosed`, the cached element per context and the `key` are unchanged. An implementation receives the same props as today, `portal` absent unless declared.
      - Server markup, hydration markup and the hydration draw counts (`nodes + declared`, plan 046 Task 8) are unchanged.
    - Performance: `bench/surface-cost.bench.ts`: heap per node and the mount of `<Surface>` are lower than Task 1's rows in Chromium, and the task records how much of the 438 B the removed fiber was. `bench/page.bench.ts`'s hydration counts stay exact, and `bench/streaming.bench.ts`'s render counts stay exact. Whether the element's props are the item itself or one copy of it is decided by the heap row, and the task records both figures.
    - Code Quality: `Node` is deleted, not kept beside the new path. `item` stays one function. No export changes.
    - Security: law 2 — nothing about what is drawn changes; an implementation that throws still draws the fallback at its own node only, and `core.fail` still reports it.
  - Approach:
    - Skills to Use:
      - `safe-refactor` — the renderer suites and the hydration counts pin behaviour.
      - `find-docs` — React 19.3 element creation.
      - `liveframe-execution` — `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - React 19.3.1 (Context7 `/reactjs/react.dev`), `Component` reference: an error boundary is a class with `static getDerivedStateFromError`, so the per-node boundary must stay a class component.
      - `react/jsx-runtime` 19.3.1 (`node_modules/react/cjs/react-jsx-runtime.production.js:18`): `jsx(type, config)` copies the props only when `config` holds a `key`. Check the same line in the development build before relying on it.
    - Documentation Reviewed:
      - Spec §11 ("An implementation that throws renders `fallback` at that node"; hydration draws each implementation once); `docs/renderer.md` "Server rendering and hydration"; plan 035 Task 3 (one draw per implementation on a client mount); plan 046 Task 8 (the portal context that redraws only declared implementations).
    - Options Considered:
      - Remove `Boundary` too and catch errors once per surface — rejected: the spec requires the fallback at the failed node only.
      - One boundary per subtree of a fixed size — rejected: a failure would blank its siblings, which changes §11.
      - Keep `Node` and wrap it in `memo` — rejected: the cached element already makes React skip it; the cost is the fiber and the props copy, which `memo` adds to.
    - Chosen Approach:
      - The implementation's own element, created once in `item`, directly under the node's boundary.
    - API Notes and Examples:
      ```tsx
      const { Component, portal } = implementation[binding];
      const drawn = portal ? <PortalNode item={result} implementation={implementation} /> : <Component {...result} />;
      ```
    - Files to Create/Edit:
      - `src/react/renderer.tsx`: `item`; `Node` removed.
      - `src/__tests__/react-surface.test.tsx`, `src/__tests__/react-ssr.test.tsx`: the cases below.
      - `plans/evidence/057-baseline.md`: the "after" columns. `docs/adopters-0.5.md`: the client-cost row.
  - Test Cases to Write:
    - `an_implementation_mounts_directly_under_its_boundary`: the React test renderer's tree for one node holds the boundary and the implementation and nothing between. Fails if a pass-through returns.
    - `a_portal_implementation_still_redraws_when_the_portal_mounts_and_others_do_not`: fails if the portal context reaches an undeclared implementation.
    - `an_implementation_receives_the_same_props_as_before`: the prop names and values recorded by the fixture renderer's `observe`. Fails on a missing or extra prop.
    - `rendererSuite`, `rendererBrowserSuite`, `throwing_implementation_falls_back_at_that_node` and `implementation_failed_event_names_node` (existing tests) and the `hydration_renders_each_node_once_in_production` budget of `bench/page.bench.ts` pass unchanged.
  - Notes (executed 2026-12-17):
    - **Change.** `src/react/renderer.tsx`: `Node` is deleted. `item` draws an implementation that declares no portal, and is not the catalog's slot kind, as its own element directly under the node's `Boundary` (inside `Diagnosed` when the host flags nodes, as before). `PortalNode` and `SlotNode` stay. `Boundary`, the node fallback, the cached element per context and the `key` are unchanged. No export, no register entry, no spec change.
    - **The element's props are the item itself** (`jsx(Component, item)` from `react/jsx-runtime`), decided by the heap row as the criterion asks. Both forms were measured: the spread `<Component {...item} />` took the cap row from 2,355 to 2,231 B per node (0.947× [0.947, 0.948], A/B against `52d2f80`), and the item as props to 2,142 B (0.910×); at 675 nodes 2,628 → 2,505 → 2,416 B. So of the audit's 438 B for the two wrappers, the removed fiber with its props object was 124 B and the copy of the item's props 89 B; the rest is the `Boundary` §11 keeps. `jsx` keeps a config that holds no `key` in both the production and the development build. In development React freezes an element's props, so the item a parent reads from `items` is frozen there too; it was already `readonly` by type, and `docs/adopters-0.5.md` says so.
    - **Mount.** The A/B ran three rounds at load 3.4 to 8.6: the cap mount's point estimate is 0.910× [0.828, 1.015] and the 675-node mount's interval is 0.849 to 3.175, so neither is proved lower; they are reported. The `/dom` heap row, unchanged code, read 1.000×.
    - **Tests.** Added `an_implementation_mounts_directly_under_its_boundary` (the boundary element's only child is the implementation, and its props are the item, not a copy) and `an_implementation_receives_the_same_props_as_before` (the exact prop names per kind; `portal` only on the declared dialog) to `react-surface.test.tsx`. Mutation checks: with `Node` back, the first fails on the component's name; with the spread back, it fails on identity. The planned `a_portal_implementation_still_redraws_when_the_portal_mounts_and_others_do_not` already exists as `hydration_draws_each_implementation_once` in `react-browser.test.tsx` (the dialog draws twice, every other kind once), with `client_mount_passes_the_portal_on_the_first_draw`; it was not duplicated. The React browser, motion, renderer-conformance and parity suites pass unchanged. `bench/page.bench.ts`'s hydration counts (682, 4,997) and `bench/streaming.bench.ts`'s render counts (681 mount, 682 hydrate) are exact.
    - **Prerequisite fixed: a race in the starter's selection fixture.** In the full check, the starter's `select_all_over_a_handle_sends_one_small_selection` failed with this change in 8 of 13 runs alone (one cleared row, `t150`, missing), and on the parent in 0 of 9. A log of the table's selection changes showed the Row 150 press raising no change at all, and the same render counts on both sides (17, 52, 6, 2 per pass); with the log slowing the page down, the parent failed the same way twice. The fixture clicks as soon as both rows exist, while the last scroll step can still move the drawn window, so the press lands between rows; this change only moved the timing. `packages/starter/src/__tests__/browser-fixtures.ts` now presses a row's box again, up to five times, until the row reads `aria-selected="false"`. It then passed 6 of 6 at load 24 to 35.
    - **Measured** ([baseline § After Task 5](evidence/057-baseline.md#after-task-5-2026-12-17)). `docs/adopters-0.5.md` § "Client cost" gains this task's row.
    - **Check.** `bun run check` passed build, generation, typecheck, lint and format. Its test run, at load 8 to 56 from an unrelated campaign, took 58 minutes: 3,323 passing and 70 failing in five files. All were closed browsers and timeouts except the selection case above. Rerun alone after the fixture fix, each passes: `conformance-renderer-browser.test.tsx` 55 of 55, the starter's `browser.test.ts` 47, `dom-conformance.test.ts` 104, `suites.test.ts` 43, `data-table-browser.test.ts` 6 and `dom-kinds-browser.test.ts` 6, and `runner-quickjs`'s `runner.test.ts` 31. On the parent commit, `conformance-renderer-browser.test.tsx`'s first case timed out the same way at load 43 to 50.
    - **Host note.** `/tmp`, a 31 GB tmpfs, was full with other projects' files, so `bench/ab.ts` could not install its base worktree there; the runs used `TMPDIR=~/.cache/lf-tmp`.

- [x] Task 6: Ask whether the design system moves before diffing the drawn trees
  - Acceptance Criteria:
    - Functional:
      - Today `motion.before` diffs the previous and next context trees, building a `Map` of every child of each changed parent, and only then asks whether the design system projects motion (`src/dom/motion.ts:281-301`, the diff at `:291`, the question at `:293`). A design system without motion pays the diff on every update: 4.1% of a one-row update at the cap in the audit, 2.7% in Task 1's profile.
      - `before` asks first. When the design system projects no motion and no element is exiting, it returns without walking either tree.
      - With a design system that projects motion, the plan it returns is identical to today's for every case of the motion suites.
      - The question is still answered once per design-system identity per surface, from the wrapper's computed `--lf-motion`.
      - Spec §11 "Motion" says the adapter reads this "before a commit that removes a parent's children or changes their order". It now reads it before the first commit that changes the drawn tree. The sentence is corrected in this task.
    - Performance: `bench/motion.bench.ts`'s added-commit budgets hold with motion on. With motion off, the motion module does no work that grows with the tree on an update (an operation count over the contexts' `items`), and the one-row update rows of `bench/surface-cost.bench.ts` are reported.
    - Code Quality: a reorder of two statements and one early return in `src/dom/motion.ts`; both adapters gain it because both call `before`.
    - Security: n/a — motion reads computed style and boxes inside the surface only, as before. No law is touched.
  - Approach:
    - Skills to Use:
      - `surgical-patch`.
      - `liveframe-execution` — `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - none; read `src/dom/motion.ts:100-125`, `:199-206` and `:271-335`.
    - Documentation Reviewed:
      - Spec §6.2 ("A design system without motion projects exactly what it did before") and §11 "Motion"; plan 038 Task 3; `bench/motion.bench.ts`.
    - Options Considered:
      - Keep the order and make the diff cheaper — rejected: the cheapest diff is the one not run, and a design system without motion needs none.
      - Share the answer across the surfaces of a page — rejected: a sheet may load after one surface asked, and the per-surface rule is the spec's.
    - Chosen Approach:
      - Ask the cached question first.
    - API Notes and Examples: n/a — no public change.
    - Files to Create/Edit:
      - `src/dom/motion.ts`: `before`.
      - `docs/spec.md` §11 "Motion": the corrected sentence.
      - `src/__tests__/fixtures/motion-browser.ts` (the cases `react-motion-browser.test.tsx` and `dom-motion-browser.test.ts` both run) and `src/__tests__/dom.test.ts`: the cases below.
      - `plans/evidence/057-baseline.md`: the "after" column.
  - Test Cases to Write:
    - `a_design_system_without_motion_diffs_nothing_on_an_update`: contexts whose `items` getters count reads. Fails if the diff runs before the question.
    - `removed_row_plays_its_exit_before_it_is_gone`, `reordered_row_moves` and `system_without_motion_draws_revisions_at_once` (existing, both adapters) pass unchanged. They fail on any change to a plan.
    - `the_motion_question_is_read_once_per_identity`: fails if the reorder asks on every commit.
  - Notes (executed 2026-12-18):
    - **Change.** `src/dom/motion.ts` `before`: after it settles a pending plan, it asks the cached `using(scope, identity)` first and returns undefined when the design system projects no motion and no element is exiting. Only then does it diff the trees. The answer is reused for the later "no motion, only returning elements" branch, so `using` is still read once per identity. Both adapters gain it through `before`. The question is now answered on the first changed tree, not on the first structural change. In practice `gate` has usually already cached it at the first draw. No export, no register entry.
    - **Spec.** §11 "Motion": the adapter reads `--lf-motion` "before the first commit that changes the drawn tree", and without it, and with nothing exiting, compares no trees. The paragraph was shortened to stay under `spec_paragraphs_stay_short`'s 160 words (151).
    - **Tests.** Added `a_design_system_without_motion_diffs_nothing_on_an_update` and `the_motion_question_is_read_once_per_identity` to `src/__tests__/dom.test.ts`, as unit tests of `createMotion` with a stubbed `getComputedStyle` and contexts whose `items` getters count reads. They are not in `fixtures/motion-browser.ts`, because counting `items` reads needs the contexts, which the browser fixture does not expose. Both failed on the parent: the diff read `items` 4 times without motion, and an in-place update never asked the question. The motion browser suites (`removed_row_plays_its_exit_before_it_is_gone`, `reordered_row_moves`, `system_without_motion_draws_revisions_at_once` and the rest) pass unchanged in both adapters, 20 of 20.
    - **Measured** ([baseline § After Task 6](evidence/057-baseline.md#after-task-6-2026-12-18)), at load 17 to 74. Without motion, the motion module reads no context `items` on an update. `diff` is absent from the Chromium profile of a one-row update at the cap (Task 1: 2.7%). `bench/motion.bench.ts --production` A/B against `8451d01`: added commit 1.2 → 0.6 ms, interval spanning 1, so the 2 ms budget holds on head. One single run at load 44 missed it (4.0 ms), and its base side varied as widely. One-row update at the cap: `<Surface>` 2.4 ms, `/dom` 2.2 ms, hand-written 1.3 ms, reported.
    - **Docs.** `docs/adopters-0.5.md` § "Client cost" gains this task's row.
    - **Check.** `bun run check` ran in 51 minutes at load 5 to 74: 3,394 passing and 1 failing (`spec_paragraphs_stay_short`, from this task's spec sentence). After the sentence was shortened, the build, generation, typecheck, lint, format check and the two touched test files passed again.
    - **For Task 7.** `before` now reads `using` on every changed tree, so once `gate` stops reading the computed style in the first commit, the first update after the mount asks the question instead. That update reads the style the last frame computed, so the read forces no style pass unless the host wrote to the DOM in between. Task 7's citations of `using` and `gate` were moved to `:202-209` and `:275-282`.

- [x] Task 7: Set the motion mark after the first frame instead of forcing a style pass in the first commit
  - Acceptance Criteria:
    - Functional:
      - Today the commit that first draws a tree calls `motion.gate`, which reads the wrapper's computed style to ask whether the design system moves, forces layout with `offsetWidth` when it does, and then sets `data-lf-motion` (`using` at `src/dom/motion.ts:202-209`, `gate` at `:275-282`). The read styles every element the commit just inserted, inside the commit: 29.7% of a mount's CPU at the cap in the audit, 18.7% of attributed samples in Task 1's profile. The audit showed the style pass is moved, not added (the hand-written tree owed 23.4 ms of style after its commit and the surface owed none), so the cost is a longer blocking commit, a second pass when the host writes to the DOM afterwards in the same task, and a forced layout for a design system with motion.
      - With the owner's approval in Task 1, `gate` reads nothing. It asks for an animation frame, and in the frame after the one that first styles the tree it sets `data-lf-motion` on the wrapper and the portal container. The first tree therefore still never animates in.
      - A revision that arrives before the mark is set draws without enter motion, as part of the first draw. The spec says so.
      - A new `surfaceId` starts the sequence again. `halt` and `dispose` cancel a pending mark. A surface with no animation frames (the server, a detached document) is marked at once, as today.
      - The question "does this design system move" is then first asked by `before` (Task 6), before the first commit that changes the drawn tree.
      - Spec §11 "Motion" states when the mark is set. `docs/renderer.md` and `docs/styling.md` say the same where they describe motion.
      - If the owner declines the timing, this task is closed as declined in the decision log, the forced read stays, and `docs/model.md` records the cost.
    - Performance: `bench/surface-cost.bench.ts`: the Chromium profile of a mount at the cap shows no computed-style read from the motion module, and the mount without the forced style and layout read drops by the style pass Task 1 recorded. The mount row that charges style and layout to every variant does not regress. `bench/motion.bench.ts` holds its budgets with motion on.
    - Code Quality: the change stays in `src/dom/motion.ts`; both adapters call `gate` as they do now. No timer other than animation frames.
    - Security: n/a — no law is touched. The mark is an attribute on the surface's own wrapper and portal.
  - Approach:
    - Skills to Use:
      - `find-docs` — the order of animation-frame callbacks, style and paint, and `@starting-style`.
      - `liveframe-execution` — `references/renderer.md`, `references/styling.md`.
      - `surgical-patch`.
    - Library Documentation to Check Before Implementation:
      - HTML "update the rendering" (animation-frame callbacks run before that frame's style, layout and paint) and CSS Transitions Level 2 `@starting-style` (it applies to an element's first style update), on MDN. Record the pages and the browser versions tested.
      - Playwright 1.64.1 for the three engines the motion browser tests drive.
    - Documentation Reviewed:
      - Spec §6.2 (the enter rule is scoped by `[data-lf-motion]`) and §11 "Motion" ("sets `data-lf-motion` … once that tree is styled, so a first tree never animates in"); plan 038 Task 3 and `decision-logs/2026-11-19-1143-rendering-additions-for-0-4-0.md`; `src/dom/motion.ts:1-12` (the module's own statement that a commit forces no layout of its own).
    - Options Considered:
      - Read the style in the next animation frame, then set the mark — rejected: it still forces the pass, only later, and the frame after it styles the marked elements a second time.
      - Learn whether the design system moves from the design-system document — rejected: a surface is given an id and a version, not the document, and the sheet is the only thing both adapters can read.
      - Set the mark in the first commit and suppress the first enter another way — rejected: `@starting-style` applies at an element's first style, which is exactly the first tree.
    - Chosen Approach:
      - Let the first frame style the tree, and set the mark in the next one, with no read.
    - API Notes and Examples: n/a — no public change.
    - Files to Create/Edit:
      - `src/dom/motion.ts`: `gate`, `halt`, `dispose`.
      - `docs/spec.md` §11 "Motion"; `docs/renderer.md`; `docs/styling.md` (tentative — only where they state the mark's timing).
      - `src/__tests__/fixtures/motion-browser.ts` (the cases both motion test files run), and `src/__tests__/fixtures/react-motion-client.tsx` and `dom-motion-client.ts` (tentative — only if a client reads the mark synchronously, named by Task 1's re-check).
      - `plans/evidence/057-baseline.md`: the "after" columns. `docs/adopters-0.5.md`: the timing note.
  - Test Cases to Write:
    - `first_tree_plays_no_enter` (existing, both adapters, in each engine `LIVEFRAME_BROWSER` names): fails if the mark is set before the tree is styled.
    - `the_first_commit_reads_no_computed_style`: `getComputedStyle` wrapped on the page during a mount. Fails if the forced read returns.
    - `a_row_inserted_after_the_mark_enters`, `a_row_inserted_before_the_mark_does_not`: fail if the mark never arrives, or arrives in the first frame.
    - `a_new_surface_id_waits_for_its_own_mark`, `an_unmount_before_the_mark_sets_nothing`: fail on a leaked frame request.
    - `server_and_detached_documents_are_marked_at_once`: fails if a surface without animation frames is never marked.
  - Notes (executed 2026-12-18):
    - **Change.** `src/dom/motion.ts` `gate(scope)` reads no style and forces no layout; it loses its `identity` argument, and both adapters' calls drop it. It requests an animation frame. A frame callback that follows a commit (each `gate` call records one) waits one more frame; otherwise it sets `data-lf-motion` on the scope roots. So the mark arrives in the callbacks of the frame after the one that first styled the tree, and a revision drawn before the mark is styled unmarked too. That is why a callback that follows a commit waits rather than marking. A portal that mounts while the mark is pending joins it. Without `defaultView` or `requestAnimationFrame`, the roots are marked at once. `dispose` cancels a pending mark, and a new `surfaceId` gets a fresh `createMotion` in both adapters, so it waits for its own mark. No export, no register entry. `Motion` is internal.
    - **Deviation: `halt` keeps a pending mark.** The plan said `halt` cancels it. `/dom`'s `switchScope` calls `halt` and need not draw again, so a cancelled mark would never be set and the surface would never enter rows again. A switch does not restyle a first tree in a way `@starting-style` sees, so keeping the mark is safe. `dispose` cancels it, as planned.
    - **Spec and docs.** Spec §11 "Motion" states when the mark is set, reading no style, and that no tree drawn before the mark animates in (156 words, under `spec_paragraphs_stay_short`'s 160). `docs/renderer.md` § "Enter, exit and reorder motion" and `docs/styling.md` § motion say the same. `docs/adopters-0.5.md` § "Client cost" gains this task's row. `CHANGELOG.md` is left to Task 10, which owns its 0.5.0 lines.
    - **Tests.** In `src/__tests__/dom.test.ts`, with a stub frame clock and stub scope roots: `the_first_commit_reads_no_computed_style`, `a_row_inserted_before_the_mark_does_not_enter_and_one_after_it_does` (covers the planned "after" and "before" cases, and fails if the mark comes in the first frame), `a_portal_mounted_before_the_mark_is_marked_with_the_wrapper`, `a_new_surface_id_waits_for_its_own_mark`, `an_unmount_before_the_mark_sets_nothing` and `server_and_detached_documents_are_marked_at_once`. In `fixtures/motion-browser.ts`, for both adapters: `the_first_commit_reads_no_computed_style` (wraps `window.getComputedStyle` around the mount), `the_mark_waits_for_the_frame_that_styles_the_first_tree`, `a_row_inserted_before_the_mark_does_not_enter` and `a_row_inserted_after_the_mark_enters`. The fixture's `open` now waits for the mark, and `first_tree_plays_no_enter` waits for it again after the new `surfaceId`. No client reads the mark synchronously, so neither client changed. All six unit cases fail on `c776290`, and so do the three browser cases that read the mark's timing or the commit's style reads (run in `/dom`). Both motion suites pass 28 of 28 in Chromium, Firefox and WebKit (Playwright 1.64.1).
    - **Measured** ([baseline § After Task 7](evidence/057-baseline.md#after-task-7-2026-12-18)). `getPropertyValue` is gone from the Chromium profile of a cap mount (Task 1: 18.7%). Two single runs at load 9 to 11 put the cap commit alone at 2.94–2.95× hand-written React for `<Surface>` and 1.85–2.26× for `/dom`, against 5.03× and 5.64× in Task 1. The mount row that charges style and layout to every variant reads 1.94–2.12× and 1.39–1.65×, against 2.29× and 2.53×, so it does not regress. The surface-cost A/B against `c776290` ran at load 15 to 51, and every interval spans 1.
    - **Finding: the first update now pays the motion question.** `bench/motion.bench.ts`'s `motion.chromium.keyframeCommitAddedMs` went from 0.1 to 1.6 ms (16.0× [15.0, ∞], load 5 to 15). It still holds its 2 ms budget, as do every engine's rows. That row times the first update after a mount, inside a frame callback, where the keyframe system's infinite animation has already dirtied style. The one `--lf-motion` read that `gate` used to make in the mount commit now happens there. It is once per surface and bounded by what changed since the last frame, not by the tree. Reading the question in the mark's frame callback instead would take it out of every commit, but the design note rejected that read. **For Task 10:** this row is near its budget on a loaded host; put the alternative to the owner if a quiet run does not hold it.
    - **Check.** `bun run check` passed build, generation, typecheck, lint and format. Its test run took 84 minutes, and load rose from 10 to 35 during it from an unrelated campaign: 3,361 passing and 48 failing in five files. 35 of the failures were a closed browser and 9 were timeouts. Rerun alone with `--conditions liveframe:source`, `react-browser.test.tsx`, `agent-eval.test.ts`, `cli-mcp.test.ts` and the starter's `browser.test.ts` pass. `sdk-stream.test.ts` passes except `stream_patch_matches_diff_trees_in_effect`, which times out at 5 s (8.1–8.5 s) in three runs at load 27 to 33. That test imports only the SDK, the validator and the root export, none of which reaches `src/dom` or `src/react`, so this change cannot affect it. It is left for a quiet host.

- [x] Task 8: Split the focus snapshot by position, not by one DOM call per element
  - Acceptance Criteria:
    - Functional:
      - Today, before every update while focus is inside the surface, `focusSnapshot` queries every tabbable element of the wrapper and the portal and calls `compareDocumentPosition` on each to split them into those after and those before the focused element (`src/dom/focus.ts:89-122`, the loop at `:105-111`). The production row of `bench/streaming.bench.ts` read 0.500 ms at 5,000 host elements, the size of a whole hand-written update at the cap. Task 1's surface-cost stage measured a one-row update at the cap with focus inside at 3.3 to 4.7 times the same update without focus.
      - The query already returns document order, wrapper first, and plan 052's ownership filter (`:102-104`) keeps that order. When the focused element is in the list, the snapshot is the list split at its index. When it is not (a focused element the selector does not match), the current loop runs.
      - `after`, `before`, `focused` and `selection` are equal to today's for every case, and `restoreFocus` and `focusNearest` are untouched.
      - No style or layout is read, as today.
    - Performance: `bench/streaming.bench.ts --production`: the focus row at 5,000 host elements is at most half its Task 1 figure, and its budget is tightened to about twice the new median. `bench/surface-cost.bench.ts`'s one-row update with focus inside the surface is within 20% of the same update without focus.
    - Code Quality: one branch in `focusSnapshot`; the fallback is the existing loop, not a second implementation.
    - Security: n/a — no law is touched. The snapshot still reads only inside the surface's wrapper and portal, so a focused element elsewhere on the page is never moved.
  - Approach:
    - Skills to Use:
      - `surgical-patch`.
      - `liveframe-execution` — `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - DOM Standard, `querySelectorAll` (the result is in tree order) and `compareDocumentPosition` (a descendant is `FOLLOWING`, an ancestor `PRECEDING`), on MDN: the index split puts descendants after and ancestors before, as the bit test does.
    - Documentation Reviewed:
      - Spec §11 (focus continuity); plan 035 Task 2 (the snapshot bounded by the surface, with no style or layout read); `src/dom/focus.ts:1-88`.
    - Options Considered:
      - Skip the snapshot when the update cannot remove the focused element — rejected: an ancestor's implementation may stop drawing its children, and only the commit shows it.
      - Collect a bounded window of neighbours — rejected: the nearest candidates may be removed by the same update, and the rule tries every one in order.
    - Chosen Approach:
      - One `indexOf` in the list the query already returned, with the existing loop as the fallback.
    - API Notes and Examples: n/a — no public change.
    - Files to Create/Edit:
      - `src/dom/focus.ts`: `focusSnapshot`.
      - `src/__tests__/react-browser.test.tsx`, `src/__tests__/dom-browser.test.ts`: the cases below.
      - `bench/streaming.bench.ts`: the tightened budget. `plans/evidence/057-baseline.md`: the "after" column.
  - Test Cases to Write:
    - `the_snapshot_equals_the_position_compare_for_every_focus_place`: focus on the first, a middle, the last, a nested and a portal element, the index split against the loop. Fails on any difference in `after` or `before`.
    - `a_focused_element_the_selector_does_not_match_uses_the_compare`: a `contenteditable` element. Fails if the fallback is dropped.
    - The existing focus-continuity cases (successor, predecessor, wrapper, selection given back after a move) pass unchanged in three engines.
  - Notes (executed 2026-12-19):
    - **Change.** `src/dom/focus.ts` `focusSnapshot` takes `order.indexOf(focused)` and, when it is found, `after` and `before` are the list's slices on either side of it. The query is in tree order (ancestors before, descendants after), and both adapters append the portal container right after the wrapper (`src/dom/renderer.ts` `mount`, `src/react/renderer.tsx` `Surface`), so the split places each element as the position compare did. When the focused element is not in the list (a `contenteditable`, or an opener the selector does not match), the existing compare loop runs. That is the one branch. `restoreFocus` and `focusNearest` are untouched, and no style or layout is read. No export changed, so there is no register entry.
    - **Tests.** In `src/__tests__/dom-browser.test.ts`, over a hand-built wrapper and portal: `the_snapshot_equals_the_position_compare_for_every_focus_place` (focus on the first, a middle, an ancestor group, a nested, the last and a portal element, beside a nested surface whose button is filtered out) and `a_focused_element_the_selector_does_not_match_uses_the_compare` (a `contenteditable` paragraph). Each compares `after` and `before` with a reference position compare in the page. `src/__tests__/fixtures/dom-client.ts` exposes `focusSnapshot` for them. With the fallback disabled, the second case fails. **Deviation:** the plan also named `react-browser.test.tsx`, but `focusSnapshot` is the same framework-free function in both adapters and the cases build their own DOM, so running them on the React page would test nothing more. The existing focus-continuity cases pass in both. The DOM and React browser suites pass 89 of 89 in Chromium, Firefox and WebKit.
    - **Measured** ([baseline § After Task 8](evidence/057-baseline.md#after-task-8-2026-12-19)), A/B against `84aa622`, 5 rounds, load 11 to 75. The focused one-row cap update fell from 11.4 to 6.5 ms for `<Surface>` (0.581× [0.259, 0.991]) and from 11.6 to 5.8 ms for `/dom` (0.595× [0.253, 0.957]). The unfocused update is unchanged within the noise. `bench/surface-cost.bench.ts`'s `capSurfaceFocusedUpdateMs` is tightened from 30 to 15 ms. The streaming row `focus.host5000.diffMs` read 0.3 ms before and 0.4 ms after (0.800× [−1.500, 3.000]). It is a difference of two medians at Chromium's 0.1 ms timer, and that page's surface holds few tabbables, so the row can show neither the halving nor a regression. Its 0.5 ms budget stays: twice the new median would loosen it.
    - **Finding: the performance criterion "within 20% of the same update without focus" is not met.** The focused update is now 2.0× (`<Surface>`) and 1.8× (`/dom`) the unfocused one, against 3.7× before. The profile of the focused update names what remains: `querySelectorAll` 29.5% of samples, the `querySelector("[data-lf-ds]")` probe for a nested surface 6.6%, and copying the `NodeList`s about 12.5%. `focusSnapshot`'s own self time is 0.7%, and the compare is gone. These are the query the chosen design keeps, so no change inside it reaches 1.2×. The ways further change what the snapshot holds: fold the probe into the one query; keep the lists and the index and build `after` and `before` only on the rare path where focus was lost; or record the focused element's place and find its neighbours after the update. The last two are close to options this task rejected, so they are left to the owner. **For Task 10:** state the 1.8–2.0× in the cost table, and put these options to the owner with the quiet run's figure.
    - **Check.** `bun run check` passed build, generation, typecheck, lint and format. Its test run took 73 minutes at load 33 to 50: 3,409 passing, 6 skipped and 2 failing. The failures were `each_child_is_replaced_on_its_own` (`packages/runner-quickjs`, a `limit-exceeded` expectation after 5.2 s) and `acceptance_map_covers_every_bullet_of_plans_043_to_049` (a widget render inside a 20 s run). Each passes alone at load 15, and neither reaches `src/dom/focus.ts`.

- [x] Task 9: Measure the compiled validator in V8 and close what the profile names
  - Acceptance Criteria:
    - Functional:
      - Today every validator budget is measured in Bun, which runs JavaScriptCore, while most browsers that validate an arriving tree run V8. In Chromium `enterNode` (`src/validate/tree.ts:534`) is the Liveframe function with the most self time in a mount (3.2% in Task 1's profile), and plan 049 recorded the cap tree's arrival validation at 7.5–12.3 ms in Chromium against 6.5–7.2 ms in Bun. On one method in both engines, Task 1 measured the gap at 1.02–1.37× on a loaded host.
      - Task 1's stage gives `validateTree` in Chromium on the 679-node `agent-home` tree and the cap tree. This task profiles both in Chromium and lists the functions that cost more in V8 than in JavaScriptCore, with each one's share.
      - Each listed cause is fixed where a paired run shows at least 5% on the Chromium row and no more than 2% lost on the Bun row; otherwise it is recorded with its figure and left.
      - The validator accepts and rejects exactly what it did: every corpus case, every conformance vector and `tree-rule-parity.test.ts` (`corpus_trees_get_one_verdict_from_all_three`) pass unchanged, with identical errors.
      - If the profile names nothing that meets the bar, the task closes with the row gated and the finding recorded.
    - Performance: the Chromium `validateTree` rows are gated in µs per node from Task 1's baseline, and `bench/validator.bench.ts`'s 1.5 µs per node gate in Bun holds. Each fix reports both engines with `bench/ab.ts`.
    - Code Quality: fixes stay inside `src/validate/`. No engine-specific branch and no second code path; a change that helps V8 must be the code JavaScriptCore also runs.
    - Security: law 2 — the validator is the law. No check is removed, reordered across a rejection, or made conditional. The differential and parity tests are the proof, and the task adds a seeded comparison of errors before and after.
  - Approach:
    - Skills to Use:
      - `investigate-first` — the profile decides what, if anything, changes.
      - `safe-refactor` — errors pinned before any edit.
      - `liveframe-execution` — `references/formats.md`.
    - Library Documentation to Check Before Implementation:
      - Chrome DevTools Protocol `Profiler` domain (`start`, `stop`, `setSamplingInterval`) through Playwright's CDP session (Context7 `/microsoft/playwright/v1.64.1`, `class-cdpsession`).
    - Documentation Reviewed:
      - Spec §10; `decision-logs/2026-10-22-1540-typescript-runtime-render-budget.md`; plan 024's validator walk (`plans/evidence/024-validator-walk.md`) and its 10% gain gate; `plans/backlog.md` "Revisit validateJson prototype allocation only after a measured gain"; `plans/evidence/049-scale-baseline.md` § "Page rows".
    - Options Considered:
      - Run the whole of `bench/validator.bench.ts` in three browsers — rejected: one engine's row answers the question, and three browsers triple a stage that already takes 102 s.
      - Optimise for V8 first and accept a JavaScriptCore loss — rejected: servers validate in Bun, on every render.
    - Chosen Approach:
      - Gate the row first; change code only where a paired run in both engines earns it.
    - API Notes and Examples:
      ```bash
      bun bench/ab.ts <parent-commit> bench/validator.bench.ts --runs 9
      bun --conditions liveframe:source bench/surface-cost.bench.ts
      ```
    - Files to Create/Edit:
      - `src/validate/tree.ts`, `src/validate/structure.ts`, `src/validate/schema.ts` (tentative — named by the profile).
      - `bench/surface-cost.bench.ts`: the gate. `plans/evidence/057-validator-v8.md`: the profile, the causes and each paired figure.
      - `src/__tests__/tree.test.ts` or `corpus.test.ts` (tentative): the seeded error comparison.
  - Test Cases to Write:
    - `validator_errors_match_the_parent_commit_for_a_seeded_stream_of_broken_trees`: a kept copy of the walk as the oracle, as `src/__tests__/fixtures/diff-trees-0.2.2.ts` keeps one. Fails on any change in what is rejected, or in an error's kind, pointer or order.
    - `corpus_trees_get_one_verdict_from_all_three` and the corpus replay (existing) pass unchanged.
  - Notes (executed 2026-12-19):
    - **Profile** ([057-validator-v8.md](evidence/057-validator-v8.md)). `validateTree` on agent-home and the cap tree, profiled in Chromium (CDP `Profiler`) and in Bun (`--cpu-prof`). Both engines spend their time in the same functions: `walkJson`, `enterNode` with `checkId`, `walk`, `walkMembers` and the compiled node check. The shares differ by what each engine inlines. No function is hot in V8 and cold in JavaScriptCore. By minimums under load, Chromium ÷ Bun is 1.14× on agent-home and 0.85× on the cap tree, so there is no gap specific to V8 to close.
    - **What the profile names, in both engines: the id check.** `checkId` built `` `${parentId}/` `` for every node, sliced the rest of the id and tested it with the `keyPath` regular expression. With that test removed, the walk ran 20–25% faster in both engines (an upper bound).
    - **Change.** `src/validate/structure.ts` replaces the `keyPath` regular expression with `isKeyPath(value, start)`: a loop over char codes with a 128-entry table of the characters a segment keeps, which tests the same grammar in place. `checkId` checks for the `/` with `charCodeAt` and the parent's prefix with `startsWith(parentId)`, so it builds no string. `isNodeId` (a tree's `focus`) uses the same function. It is one code path in both engines, and no check is removed or reordered: the rejection branch, its message, kind and pointer are unchanged. `keyPath` was internal (not in the root export or `internal.ts`), so there is no register entry.
    - **Measured.** Paired A/B against `f0112ec`. The cap tree's Chromium row is 0.905× [0.870, 0.919] and its Bun row 0.863× [0.832, 0.886]. The agent-home Bun row is 0.860× [0.832, 0.869]. The agent-home Chromium row is inconclusive at 0.997× [0.908, 1.224], with a control interval just as wide (one-shot wall timing on a busy host); its unpaired minimums read about 12% faster. In `bench/validator.bench.ts`, 7 of the 8 gated `compiledCpuMs` rows pass at 0.79–0.91×, and the 5-node tree is inconclusive. The bar (at least 5% on a Chromium row, no Bun loss) is met, so the change is taken.
    - **Gates.** The Chromium rows `surfaceCost.validate.{agentHome,cap}.chromiumUsPerNode` were already gated at 6 µs per node (`wall`) by Task 1; the stage read 3.009 and 2.205 µs after the change and passed every budget. `bench/validator.bench.ts`'s 1.5 µs per node Bun budget is a `wall` budget. At load 14 it is missed before and after (2.1–3.4 µs per node after, lower than before), so "holds" is not proved on this host. **For Task 10:** re-read both on a quiet host and set the final figures.
    - **Tests.** In `src/__tests__/validator-rules.test.ts`, `is_key_path_matches_the_grammar_for_a_seeded_stream_of_ids` checks `isKeyPath` against the kept regular expression (`src/__tests__/fixtures/broken-ids.ts`) on 20,000 seeded ids, from offsets 0 and 5. `validator_errors_match_the_parent_commit_for_a_seeded_stream_of_broken_trees` compares 200 seeded trees' errors with `fixtures/broken-ids-baseline.json`, captured at `f0112ec` (375 errors; kind, pointer, node and text, in order). **Deviation:** the oracle is a golden captured from the parent commit, as `structure_pieces_match_tree_walk` keeps one, not a kept copy of the walk: only the id predicate changed. Mutations confirmed the new tests catch a broken change. Accepting lowercase hex or an empty segment fails the grammar test, and dropping the `/` check fails only the seeded-tree test.
    - **Check.** `bun run check:static` passed. The validator, corpus, parity, patch, stream and surface-core suites (22 files) passed 318 tests, with 2 skipped and 1 failing: `stream_patch_matches_diff_trees_in_effect` (`sdk-stream.test.ts`) timed out at 7.2 s against its 5 s limit, and it times out the same way at `f0112ec` in a separate worktree under the same load.
    - **For Task 9a.** It reuses this task's walk unchanged, and its differential tests must still match `broken-ids-baseline.json`.

- [x] Task 9a: Skip an append's in-place prefix in `validatePatched` and in the core (plan 050 F5)
  - Acceptance Criteria:
    - Functional:
      - Today an append to a parent's children costs per-child identity passes over the whole growing list on every update: `validatePatched`'s `classify` with `queueMoved` (`src/validate/patched.ts:98-160`), `leaveChildren` (`:229`) and `arriveChildren` (`:350`); and the core's `drawnItems` (`src/surface/core.ts:1641-1657`), `subtreeOf` (`:1374-1401`) and `shareNodes` (`src/surface/share.ts:77`). `drawnItems` and `subtreeOf` already keep the children still in place by identity, but each still loops over them to find where they end.
      - Each of these passes starts after the in-place prefix: the children before the first changed index that are the base's own child objects at the same positions. What each pass concludes for those children (unchanged, reused, not moved) is what it concludes today by visiting them.
      - `validatePatched` accepts and rejects exactly what the whole walk does, with identical errors.
    - Performance: `bench/stream-e2e.bench.ts`'s `streamE2e.4003.everyChange` drops under 500 ms CPU on a host that meets plan 049's quiet rule, and is then gated there as a `cpu` budget; otherwise the record says why not (Task 1: 759.7 ms CPU under load 30). `bench/patched.bench.ts` and the one-row update rows of `bench/surface-cost.bench.ts` do not regress.
    - Code Quality: the prefix is found once per changed parent and handed to the passes that need it; no second implementation of any pass.
    - Security: law 2 — the existing differential and fuzz tests of `validatePatched` against the whole walk are the proof; no check on an arriving node is skipped, only the revisit of a base child object the validator already accepted at that position.
  - Approach:
    - Skills to Use:
      - `investigate-first` — profile the every-change row first and confirm the passes named above are still where its time goes after Tasks 3 and 4.
      - `safe-refactor` — `validatePatched` pinned by the differential tests before the passes change.
      - `liveframe-execution` — `references/formats.md`, `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - Plan 050's [stream rows](evidence/050-baseline.md#the-stream-rows-after-task-9-2026-12-06) and [impact analysis](evidence/050-impact-analysis.md) F5; plan 046 Task 4 (the touched-path rule); spec §10.
    - Options Considered:
      - Fix only `validatePatched` — rejected: plan 050 measured that it leaves about 730 ms, because the core's passes are a fifth of the samples.
      - Put the task before Task 4 — rejected: Task 4 rewrites `subtreeOf` and the per-node record these passes read, so the skip is written once, against the new record.
    - Chosen Approach:
      - One prefix per changed parent, used by both sets of passes.
    - API Notes and Examples: n/a — no public change.
    - Files to Create/Edit:
      - `src/validate/patched.ts`, `src/surface/core.ts`, `src/surface/share.ts`.
      - `src/__tests__/patched.test.ts`, `src/__tests__/patch-differential.test.ts`, `src/__tests__/surface-core-work.test.ts`: the cases below.
      - `bench/stream-e2e.bench.ts`: the gate. `plans/evidence/057-baseline.md`: the "after" column.
  - Test Cases to Write:
    - `an_append_visits_only_the_new_children`: an operation count over a 4,000-child parent in both `validatePatched` and the core. Fails if either walks the prefix.
    - `a_child_replaced_inside_the_prefix_ends_it`: the base's child at index 3 replaced by an equal copy. Fails if the copy is trusted by content.
    - `appending_to_a_nested_list_does_table_work_independent_of_its_length` (existing) and the differential and fuzz tests pass unchanged.
  - Notes (executed 2026-12-19):
    - **Profile first** ([baseline § After Task 9a](evidence/057-baseline.md#after-task-9a-2026-12-19)). In Bun, the every-change row at 4,003 nodes still spent 25.9% of its self time in the six passes after Tasks 3 and 4. `leaveChildren` 6.6%, `queueMoved` 4.0% and `arriveChildren` 3.4% in `validatePatched`; `drawnItems` 6.1%, `shareNode` 3.0% and `subtreeOf` 2.8% in the core. That matches plan 050's split.
    - **Change.** `src/validate/patch.ts` records, for each children array an application copies, the number of the array it copied and the lowest index the application changed in the copy since (every `splice` and `swap` notes its index). `inPlacePrefix(after, before)`, `@internal` and not exported, answers how many leading children of `after` are `before`'s own objects at the same positions, or 0 for an array no application copied from `before`. A copy of a tree made elsewhere finds no entry, so it gets the full comparison. `validatePatched` finds the prefix once per rebuilt parent in `classify`, carries it in `Rebuilt`, and `queueMoved`, `leaveChildren` and `arriveChildren` start there. The core's `drawnItems` and `subtreeOf` (when the previous children are quiet) and `shareNode` (when no node failed) ask for it and start there. No export, no register entry, no spec change.
    - **The duplicate check over the skipped prefix.** `leaveChildren` found a base child kept in place and claimed again elsewhere under the same parent by visiting it. `classify` now counts the claims under each parent id, and `leaveChildren` requires every claim to be met among the children it visits. A claim on a prefix child goes unmet and falls back to the whole walk, as the visit did. Returning false only hands the patch to the whole walk, so the count can only cost speed, never a verdict.
    - **Amended in execution: the record names its source by a number.** The first version held the source array in the record. The source is itself a copy with a record, so the chain kept every earlier children array of a stream alive, and the first A/B read 6.17× on the every-change row. A `WeakRef` did not help, since it keeps its target alive until the current job ends and the stream runs in one chain of microtasks. Each source array now gets a number in a second `WeakMap`, and the record holds that number, so it holds no array. Per copy that is two `WeakMap` writes, and per lookup two reads.
    - **Tests.** `patched.test.ts` § "the in-place prefix": `an_append_visits_only_the_new_children` counts reads of a 4,000-child base array through a `Proxy`. Each kept child is read once, by the application's copy, where the parent commit read each four times. `a_child_replaced_inside_the_prefix_ends_it` sets an equal copy of row 3 and appends. The copy must be read more often by `validatePatched` than by applying the patch alone (checking the patch document reads it too), and the result must equal the whole walk's. `a_base_child_inserted_again_after_itself_is_placed_twice` inserts the base's own row 2 after row 4, so its first place is in the prefix, and must be rejected as the whole walk rejects it. `a_copy_of_the_result_finds_no_prefix` checks that `inPlacePrefix` answers 0 for a copied array on either side. `surface-core-work.test.ts` § "the in-place prefix": `an_append_visits_only_the_new_children` checks that the core reads none of the 4,000 kept rows, where the parent commit read each three times. `a_child_replaced_inside_the_prefix_ends_it` checks that the reuse pass still compares the equal copy and draws the accepted row's own object. Counts restated: a next revision does 213 `WeakMap` reads (211 before: two prefix lookups that find no record). The touched-path case does 17 (11 before: three passes, each reading the copy's record and its source's number). Mutation checks: dropping the claim count fails the placed-twice case. Not noting a `swap` fails both replaced-in-the-prefix cases and eleven differential and rejection cases. (The validator's case first checked only that the copy was read, which checking the patch document also does, so it missed this mutation. It now compares against applying the patch alone.) The old core fails the core's append case. `appending_to_a_nested_list_does_table_work_independent_of_its_length`, the corpus differential and the fuzzed stream pass unchanged.
    - **Measured** (paired A/B against `c616f97`, load 22 to 61). `streamE2e.4003.everyChange.cpuMs` 0.684× [0.654, 0.744] (1,794 → 1,256 ms), its client time 0.504×, `perFrame.cpuMs` 0.756×, the 1,003-node row 0.869×. `patched.accept4900.cpuMs` 0.759× [0.715, 0.929]: a one-row set at row 2,000 skips the 2,000 rows before it. Chromium: heap per node unchanged (1.000×, 0.999×). The one-row update rows read 1.08–1.44× with controls as wide (up to [0.894, 2.176]), two intervals wholly above 1, so they are unproven on this host. The head's Chromium profile of the cap update lists none of the new functions (floor 0.6%); `settle` holds 42.6% and the garbage collector 13.4%.
    - **Not met here: the 500 ms gate.** The every-change row read 1,256 ms CPU at load 22 to 44, on a host that does not meet plan 049's quiet rule, so it is not gated: a `cpu` budget throws on a miss. What still grows with the list on each update is the copy of the children array and of the contexts drawn for them, which an immutable tree needs. Task 10 is amended to read the row on a quiet host and gate it there if it is under 500 ms. The bench's header comment says so.
    - **Docs.** `docs/adopters-0.5.md` § "Client cost" gains this task's row.
    - **Check.** `bun run check:static` passes (lint included). The tests touched and their dependents, run with `--conditions liveframe:source`, pass 155/0: `patched`, `patch-differential`, `fine-patch`, `tree-patch`, `template-patch`, `surface-core-work`, `surface-core`, `validator-rules`. Without that condition, `tree-patch` resolves the package to a stale `dist/` and fails two cases. The full `bun run test` also ran, at load 30 to 60: 3,377 pass, 42 fail. One failure was real: this task's first comment in `patch.ts` cited the plan, which `source-comments.test.ts` forbids, and it is fixed. The other 41 were timeouts or a closed browser. Each failing file passed when rerun alone: `conformance-renderer-browser` 55/0, starter `data-table-browser` 6/0, `agent-eval`, `authoring`, `cli-mcp`, `runner-quickjs` (both files) and `sdk-stream`. `stream_patch_matches_diff_trees_in_effect` timed out alone twice, so it was compared with the parent commit. The whole file passed at both, alternating three times each (head 9.3–10.3 s, parent 8.9–10.2 s). A paired, interleaved in-process run of `applyPatch` read head ÷ parent 0.98 on the 200-patch burst and 1.02 on the re-sort.

- [x] Task 9b: Bound the focus snapshot by distance from the focused element, not by the surface's size
  - Added 2026-12-19 by Task 10 on the owner's instruction. Task 8's finding left a one-row update with focus inside at 1.9–2.0× the same update without focus (3.5–3.8 ms against 1.8–1.9 ms at 4,994 nodes, load 3), against its target of within 20%. The owner, asked whether to backlog Task 8's three options or accept 2×: "I do not accept 2x and we do everything necessary to get the performance back".
  - Acceptance Criteria:
    - Functional:
      - `focusSnapshot` walks out from the focused element in document order across the wrapper and the portal container, never into a nested surface, and keeps up to `NEAR` (32) tabbable candidates on each side. It runs no `querySelectorAll` over the surface and reads no style or layout.
      - Whenever a survivor lies among the kept candidates, focus moves exactly where the unbounded snapshot sent it. When a side held more than 32 and none of the kept candidates is left, focus moves to the first tabbable element in or after the focused element's nearest surviving ancestor, else the last one before it, else the wrapper. Spec §11 states the bound and the fallback.
      - `openOverlay` keeps an unbounded snapshot (`Infinity`): its opener's neighbours are needed when it closes, long after.
    - Performance: `surfaceCost.cap.{surface,dom}` focused one-row update within 20% of the same update without focus, paired with `bench/ab.ts` against the parent commit.
    - Code Quality: one walk, shared by the snapshot and the fallback; the position compare goes.
    - Security: no law touched. Candidates still come from the surface only, never from the host page or a nested surface.
  - Test Cases to Write:
    - `an_update_snapshot_keeps_the_nearest_candidates_on_each_side` (`dom-browser.test.ts`): 32 on each side of row 50 of 100, the ancestors kept, the overlay's unbounded snapshot keeps all 100; a removal inside them moves focus to the next row.
    - `a_removal_past_the_kept_candidates_moves_focus_into_the_nearest_surviving_ancestor`: rows 10 to 89 removed sends focus to row 0; the whole list removed sends it to the toolbar after it.
    - `the_snapshot_equals_the_position_compare_for_every_focus_place` and the renamed `a_focused_element_the_selector_does_not_match_is_placed_by_its_position` keep pinning the order against a position compare.

  - Notes (executed 2026-12-20):
    - **Change.** `src/dom/focus.ts`: `focusSnapshot(scope, focused, limit = NEAR)` steps through the wrapper and the portal container in document order (`following`, `preceding`), never into a nested surface's subtree, and keeps up to `NEAR` (32) candidates on each side. An element inside a shadow root of the surface's own is placed at its host. The snapshot gains `ancestors`, which is set only when a side held more than it kept, and `roots`. `focusNearest` tries the kept candidates as before. If none takes focus and `ancestors` is set, it walks forward from the nearest connected ancestor (that ancestor first), then backward from it. With no connected ancestor, it walks from the wrapper. Otherwise focus goes to the wrapper. The position compare and its bitmasks are gone. `src/dom/overlay.ts` passes `Infinity`. No export changed, so there is no register entry. `FocusSnapshot` and `focusSnapshot` are internal to `/dom` and `/react`.
    - **Spec.** §11 gains "The focus snapshot is bounded" (the 32 candidates and the fallback). The `focusContinuity` bullet was shortened so both bullets stay under `spec_paragraphs_stay_short`'s 160 words (115 and 100). `docs/renderer.md` § "Keep focus in the surface when a row disappears" says the same.
    - **Tests.** Added `an_update_snapshot_keeps_the_nearest_candidates_on_each_side` and `a_removal_past_the_kept_candidates_moves_focus_into_the_nearest_surviving_ancestor` to `dom-browser.test.ts`. `restoreFocus` is now exposed through `fixtures/dom-client.ts`. The editable-element case is renamed `a_focused_element_the_selector_does_not_match_is_placed_by_its_position`: the walk now places it, and the old compare is gone. Both snapshot cases still match a position compare.
    - **Measured** ([baseline § After Task 9b](evidence/057-baseline.md#after-task-9b-2026-12-20)). Paired A/B against `fa107cf`, 3 rounds at load 3 to 8. The cap focused update is 0.529× [0.528, 0.543] for `<Surface>` and 0.543× [0.514, 0.563] for `/dom`. At 675 nodes it is 0.800× for both. The unfocused update and the heap are unchanged. The focused update at the cap is now 1.8–1.9 ms against 1.7–1.9 ms unfocused, so the criterion is met. `focus.host5000.diffMs` reads 0.2 ms.
    - **Check.** `bun run check:static` passes. Tests that pass:
      - `dom-browser`, `react-browser`, `dom-overlay-browser`, `dom-isolation-browser`, `dom-element-browser`, `slot-fill-browser`, `focus-mark`, `surface-dom-parity`, both motion browser suites and `dom.test.ts`: 191 pass, 0 fail.
      - `conformance-renderer-browser`, `dom-keys-browser`, `dom-drag-browser` and `surface-live-browser`: 74 pass, 0 fail.
      - `conformance-dom-browser`: 42 pass, 1 fail. The failing case, `dom_suite_runs_the_slot_case_and_catches_a_renderer_that_ignores_fill`, failed after 20 ms, passes alone, and does not reach focus.
    - **Docs.** `CHANGELOG.md` § 0.5.0 Changed gains a line. This task's row in `docs/adopters-0.5.md` § "Client cost" is committed with Task 10, which adds that table's Task column.

- [x] Task 10: State what a surface costs, and set the final budgets
  - Acceptance Criteria:
    - Functional:
      - `docs/model.md` "Performance: where the time goes" gains a table of what `<Surface>` and `/dom` cost beside hand-written React for the same DOM: the mount, a one-row update and the heap per node, at the realistic size and at the node limit, with the bench that produces each figure and the date and host of the record.
      - `docs/renderer.md` gains a short "What a surface costs" section that links the table and says what an app controls: nodes on screen (windowing, `deferOffscreen`), patches instead of whole trees, and one renderer per page.
      - `docs/adopters-0.5.md` has one row per task of this plan, each saying whether an adopter must do anything. As drafted only Tasks 3 and 7 can.
      - `CHANGELOG.md` § 0.5.0 has a line per observable change: the shared frozen empty `style` (Task 3) and the motion mark's timing (Task 7).
      - Every budget of `bench/surface-core.bench.ts` and `bench/surface-cost.bench.ts` is set to its final figure from the rows after Tasks 2 to 9a, under plan 049's rule, and the owner confirms them.
      - (Added by Task 9a.) `bench/stream-e2e.bench.ts`'s `streamE2e.4003.everyChange.cpuMs` is read on a host that meets plan 049's quiet rule. If it is under 500 ms CPU there, it is gated as a `cpu` budget; otherwise the record says what is left (Task 9a read 1,256 ms CPU at load 22 to 44, 0.68× its parent).
      - The audit's ratios are restated with the figures after this plan; a ratio that did not improve is said so.
    - Performance: the two stages pass with their final budgets on a host that meets plan 049's quiet rule, or the record says which rows are still unproved and why.
    - Code Quality: the table is generated from the stage's `--out` record, not typed by hand, as `plans/evidence/049-scale-baseline.md`'s rows are.
    - Security: n/a — documentation and budgets.
  - Approach:
    - Skills to Use:
      - `verify-and-stop` — proof and documents only.
      - `liveframe-execution`.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `docs/model.md:135-188`; `docs/renderer.md`; `decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md` and the two decisions of 2026-12-04 on judging `wall` and `ratio` budgets against the last release.
    - Options Considered:
      - Leave the figures in `plans/evidence/` only — rejected: an adopter decides from the docs, and the model page already states the server's costs.
    - Chosen Approach:
      - One table in the model page, linked from the renderer guide, with budgets that hold the figures.
    - API Notes and Examples:
      ```bash
      bun run bench --only surface-core,surface-cost
      ```
    - Files to Create/Edit:
      - `docs/model.md`, `docs/renderer.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`.
      - `bench/surface-core.bench.ts`, `bench/surface-cost.bench.ts`: the final budgets. `bench/stream-e2e.bench.ts`: the every-change gate, if a quiet host earns it.
      - `plans/evidence/057-baseline.md`: the closing table.
  - Test Cases to Write:
    - `docs_links_resolve` (existing): fails if the new section links a page that is not shipped.
    - `renderer_guide_names_the_cost_table` in `src/__tests__/renderer-guide.test.tsx` (tentative — if the guide test already checks headings): fails if the section is removed.

  - Notes (executed 2026-12-20):
    - **Host.** The host never met plan 049's quiet rule. `scripts/bench-quiet.ts --only surface-core,surface-cost,stream-e2e,motion-production,validator --wait 300` found 1.96 cores busy outside the stages: another project's pilot, at 1.2 to 2 cores throughout. The closing record ran at load 2.4 to 3, after five loaded runs at load 16 to 62. Every budget passed there, so the `wall` and `ratio` rows are read on a near-quiet host, not proved under the rule ([baseline § After Task 10](evidence/057-baseline.md#after-task-10-2026-12-20)).
    - **Owner decisions** ([2026-12-20 decision](../decision-logs/2026-12-20-2015-client-renderer-final-budgets-and-bounded-focus-snapshot.md)):
      - The final budgets: "Confirm as proposed".
      - The every-change stream row: "Gate at 500 ms CPU now".
      - Task 8's focus finding: "I do not accept 2x and we do everything necessary to get the performance back". That became Task 9b, executed before this task closed.
    - **Budgets set.**
      - `surface-core`: context build 1.6 µs, `slot("root")` 0.06 µs, core heap 1,150 B.
      - `surface-cost`: heap 2,700 and 1,450 B; mount and heap ratios 3×; update ratio 4×; cap mount 170 ms; update 4 ms; focused update 4 ms; `validateTree` in Chromium 3 µs per node.
      - `stream-e2e`: `streamE2e.4003.everyChange.cpuMs` under 500 ms, `cpu`. It read 306 ms.
      - The focused-update budget is 4 ms, not the 8 ms the owner confirmed, by the same rule: Task 9b brought its median from 3.6 to 1.8–1.9 ms.
    - **Rows handed here.**
      - `bench/validator.bench.ts` (Task 9) passes every budget at load 3: agent-home 1.300 µs per node against 1.5. At load 44 it missed nine `wall` rows.
      - `motion.chromium.keyframeCommitAddedMs` (Task 7) reads 1.5 ms against 2 at load 3 (2.4 ms at load 21 to 28), so Task 7's alternative is not needed.
      - `focus.host5000.diffMs` reads 0.2 ms against 0.5.
    - **Docs.**
      - `docs/model.md` § "Performance" gains "What a surface costs in the browser", whose table is copied from the record. `bench/surface-cost.bench.ts` now prints that table in its `--out` record, and nothing in it is typed by hand. The stream table and its paragraph are updated for Task 9a.
      - `docs/renderer.md` gains "What a surface costs": nodes on screen, patches, and one renderer per page. The last item is corrected against the code: the slot table is cached per catalog object, not per renderer, so the guide says to pass one catalog object.
      - `docs/adopters-0.5.md` § "Client cost" gains a Task column and rows for Tasks 2, 9 and 9b. It now has one row per task that changed code, and says which rows need an adopter to act (Tasks 3 and 7, and 9b in its rare case).
      - `CHANGELOG.md` § 0.5.0 Changed gains the frozen empty `style` and `events`, the motion mark's timing, and the bounded focus snapshot. `docs/migration-0.5.md` § "Other changes to check" gains the motion mark.
    - **Audit ratios restated** (baseline § "The audit's ratios, after this plan").
      - `<Surface>`: cap mount 1.69× (audit 2.0×), realistic mount 1.77× (2.3×), cap update 1.42× (2–5×).
      - `/dom`: cap mount 1.44×, cap update 1.33×.
      - The heap ratio did not improve on the audit: 2.60× against 2.5×. `<Surface>` keeps less than the audit measured (2,142 B against 2,301 B), but the bench's hand-written reference keeps less too (825 B against 931 B), and plans 051 to 053 added context fields since. It did improve on Task 1's 3.10×.
    - **Tests.** Added `renderer_guide_names_the_cost_table` to `renderer-guide.test.tsx`. These pass: `bun run check:static`; `renderer-guide`, `docs-links`, `migration-guide`, `docs-wording`, `docs-spec-structure`, `acceptance-script`, `bench-harness` and `source-comments` (53 pass, 0 fail); and the starter's six browser suites (73 pass, 0 fail). The Task 9b runs above cover the adapters.

- [x] Task 10a: Name every observable change in the changelog and the renderer reference (Task 11 F1)
  - Added 2026-12-20 by Task 11, on the owner's disposition "Execute" for F1.
  - Acceptance Criteria:
    - Functional:
      - `CHANGELOG.md` § 0.5.0 Changed gains a line for Task 5: the pass-through component is gone, the item is the implementation's props, and a development build freezes it. `docs/migration-0.5.md` § "Other changes to check" says the same.
      - `.agents/skills/liveframe-execution/references/renderer.md` states the invariants this plan leaves: one per-node record in the core, the shared frozen empty values and per-catalog slot classes, the responsive memo and note, no pass-through in `/react`, the in-place prefix, the motion mark's timing and the bounded focus snapshot.
    - Performance: n/a — documentation.
    - Code Quality: every name the reference cites exists in the tree.
    - Security: n/a.
  - Approach:
    - Skills to Use: `verify-and-stop`.
    - Files to Create/Edit: `CHANGELOG.md`, `docs/migration-0.5.md`, `.agents/skills/liveframe-execution/references/renderer.md`.
  - Test Cases to Write:
    - none new; `migration-guide`, `docs-links`, `docs-wording` and `source-comments` pass.
  - Notes (executed 2026-12-20):
    - **Change.** `CHANGELOG.md` § 0.5.0 Changed gains "`<Surface>` draws an implementation directly under its node's error boundary", after the shared frozen `style` line. `docs/migration-0.5.md` § "Other changes to check" gains "`<Surface>` mounts one component fewer per node". The renderer reference gains "Client cost invariants" (seven items). `.claude/skills` is a link to `.agents/skills`, so one file changed. Every symbol it names (`records`, `NodeRecord`, `NO_STYLE`, `NO_EVENTS`, `METAS`, `KindSpec.slotClasses`, `noteResponsive`, `inPlacePrefix`, `drawnItems`, `subtreeOf`, `shareNode`, `NEAR`) exists.
    - **Check.** `bun run check:static` passes. `migration-guide`, `docs-links` and `docs-wording` pass (17 pass, 0 fail).

- [x] Task 10b: Share the `emit` and `resource` of a node that cannot use them (Task 11 F2)
  - Added 2026-12-20 by Task 11, on the owner's disposition "Execute" for F2. The heap ratio to hand-written React did not improve on the audit's (2.60× against 2.5×). Besides the per-node `Boundary` that §11 keeps, each context allocates five closures: `slot`, `emit`, `announce`, `resource` and `upload`.
  - Acceptance Criteria:
    - Functional:
      - A node without `events` gets one shared `emit` that returns undefined, which is what its own `emit` did on every call (`!node.events` returns before any work).
      - A node whose kind declares no handle prop gets one `resource` per kind and catalog, kept on `KindSpec`, that throws the same `RendererError` (`unknown-name` at `/props/<prop>`, "Not a handle prop of <kind>: <prop>") its own did.
      - `upload`, `announce` and `slot` stay per node: each reads the node's id or its classes. No value an implementation receives changes, only the identity of these two functions.
    - Performance: `bench/surface-core.bench.ts` core heap per node and `bench/surface-cost.bench.ts` heap rows are lower, paired with `bench/ab.ts` against the parent commit in both engines; the first context build does not regress. The task records how much of the heap ratio this moves.
    - Code Quality: two shared values beside `NO_EVENTS` and on `KindSpec`; no new module and no export.
    - Security: law 4 — a node without events still raises nothing; law 2 — a reader is still made only for a declared handle prop.
  - Approach:
    - Skills to Use: `surgical-patch`, `liveframe-execution` (`references/renderer.md`).
    - Options Considered:
      - Share `upload` for a kind with no `{ handle: "file" }` event — rejected: spec §11 lets any implementation upload, and `upload-rejected` names the node.
      - Methods on a shared prototype — rejected in Task 4: implementations receive the functions detached.
    - Files to Create/Edit: `src/surface/core.ts`; `src/__tests__/surface-core.test.ts`; `plans/evidence/057-baseline.md`; `docs/adopters-0.5.md` § "Client cost".
  - Test Cases to Write:
    - `a_node_without_events_or_handles_shares_emit_and_resource`: identity across two such nodes; `emit` returns undefined and raises nothing; `resource("x")` throws `unknown-name` naming the kind. Fails if a per-node closure returns.
    - Existing `resource`, `emit` and renderer suites pass unchanged.
  - Notes (executed 2026-12-20):
    - **Change.** `src/surface/core.ts`: `NO_EMIT` sits beside `NO_EVENTS`, and a node without `events` gets it in place of its own `emit`. `KindSpec.noResource` is made once per kind and catalog in `specsFor`, and a kind with no handle prop gives it to every node. It throws the same `RendererError` its own did. `upload`, `announce` and `slot` stay per node.
    - **Amended in execution: `deliver`.** Choosing `emit` with a ternary put its body one level deeper, and Biome scored it at 31 against the limit of 25. The second half of the body (the origin, navigation, the no-confirm refusal, the staged local writes and `offer`) moved unchanged into the module function `deliver`. A named `emit` built before the item would have allocated it for every node, so that was not used. No export, no register entry, no spec change.
    - **Docs.** `docs/adopters-0.5.md` § "Client cost" gains row 10b. The shared-values line in `CHANGELOG.md` and its migration bullet name the shared `emit` and `resource`.
    - **Measured** ([baseline § After Task 10b](evidence/057-baseline.md#after-task-10b-2026-12-20)). Paired A/B against `cc31080` at load 12 to 21:
      - Core heap per node in Bun: 991 → 940 B and 994 → 944 B (0.949×).
      - Chromium heap per node: `<Surface>` 2,142 → 2,098 B at the cap (0.979×), and `/dom` 1,177 → 1,129 B (0.960×).
      - `<Surface>`'s heap ratio to hand-written React: 2.60× → 2.54× at the cap, and 2.57× → 2.52× at 675 nodes.
      - First context build: 0.937× [0.804, 1.022] at the cap and 0.956× [0.866, 1.073] at 675 nodes over 18 rounds, so no regression shows.
      - The Chromium time rows are unusable: their controls ran from 1.0× to 6.2×.
    - **Not met: the audit's heap ratio.** The cap ratio is 2.54×, still above 2.5×. What `<Surface>` holds beyond `/dom`, about 970 B per node, is React's: the `Boundary` §11 keeps, the implementation's fiber, and the element.
    - **Tests.** Added `a_node_without_events_or_handles_shares_emit_and_resource` to `surface-core.test.ts`. It failed before the change, on `emit`'s identity. These pass:
      - `bun run check:static`.
      - 230 pass, 0 fail: `surface-core`, `surface-core-work`, `surface-resources`, `local-bindings`, `local-membership`, `react-surface`, `conformance-renderer`, `surface-dom-parity`, `migration-guide`, `docs-links`, `source-comments`, `portability` and `api-stability`.
      - Each file alone at load 26 to 42: `dom.test.ts` 11. Before `deliver` and again after it: `react-browser` 74, `dom-browser` 17 and `conformance-dom-browser` 43.
      - `conformance-renderer-browser` lost its first case to a 120 s timeout at load 26, and every case after it failed on the closed browser. Run alone, it passed 55 of 55.

- [x] Task 11: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional: `plans/evidence/057-impact-analysis.md` records each of the twelve impact areas, or `None — <reason>`. Findings go to the owner in one table with a recommended disposition. `execute` findings become tasks above this one; `backlog` findings go to `plans/backlog.md` and Further Actions.
    - Performance: the sweep lists every row of `plans/evidence/057-baseline.md` before and after, with host load, and says which budgets were proved on a qualifying host. It re-reads plan 050 Task 9's rows, which share the one-row update.
    - Code Quality: the sweep checks that the core holds one WeakMap per tree node, that `Node` is gone, and that no file under `conformance/` that existed before plan 050 changed.
    - Security: the sweep states, per task, the law it touches and the test that holds it, and confirms that no arrival check and no style check was removed.
  - Approach:
    - Skills to Use:
      - `create-plan` — "Final task: impact analysis".
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `references/liveframe.md` §5; Task 1's decision and design note.
    - Options Considered:
      - none beyond the standard sweep.
    - Chosen Approach:
      - One sweep after Task 10. It includes the demo host, the starter's implementations (does any assign to `style` or read the motion mark), the conformance pages, and what plans 051 to 053 added to a node context since Task 1.
    - API Notes and Examples:
      ```bash
      bun run check && bun run bench && bun run demo:test && bun run guide:test
      ```
    - Files to Create/Edit:
      - `plans/evidence/057-impact-analysis.md`; `plans/backlog.md`; `roadmap.md` §3; this plan's Compromises Made and Further Actions.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-12-20):
    - **Sweep** ([057-impact-analysis.md](evidence/057-impact-analysis.md)). It records all twelve areas, the law each task touches with the test that holds it, and every baseline row before and after with its load. It also re-reads plan 050 Task 9's rows: `patched.accept4900.cpuMs` 0.163 ms, and `applyPatch.chain100at4900.cpuMs` 3.45 ms against 8.0.
      - The core holds one per-node `WeakMap` (`records`), and `Node` is gone.
      - No file under `conformance/` changed in this plan. The one pre-050 file changed since, `conformance/runner/fixtures.json`, is plan 054's.
      - No arrival check and no style check was removed.
      - The starter and the demo host never write into `style` or `events` and never read `data-lf-motion`.
      - Plans 051 to 053 added no context field after Task 1 measured.
    - **Findings and dispositions** (owner, 2026-12-20):
      - F1 (docs) "Execute": Task 10a.
      - F2 (heap) "Execute", where backlog was recommended: Task 10b.
      - F3 (no `wall` or `ratio` budget proved under the quiet rule) "Plan 056 hosted run".
      - F4 and F5 "Update both": the existing backlog entries on a motion conformance case and on test timeouts under load.
    - **Verification.**
      - `bun run check` on `05e152e`: 3,422 pass, 6 skip, 0 fail in 54 minutes at load 4 to 11.
      - `bun run bench --only` with the thirteen stages in the plan's verification list: every stage passed, at load 4 rising to 28 from another project's builds. Two `wall` rows missed under that load (the keyframe commit at 2.5 ms against 2, and the validator's `core-queue.large`); both passed on Task 10's record at load 3.
      - `bun run guide:test` and `bun run release:gate` pass.
      - `bun run demo:test`: 157 of 158. `demo_preview_captures_every_cell` failed at load 24 and passed alone, 5 of 5, at load 30.
      - Tasks 10a and 10b ran `check:static` and their tests (see their notes).
    - **Close.** Compromises Made and Further Actions are filled. `roadmap.md` §3 marks the plan complete, with plan 056 next.

## Verification (whole plan)

- `bun run check`
- `bun run bench --only surface-core,surface-cost,patched,selection,streaming,streaming-production,stream-e2e,motion,motion-production,dom,dom-production,page,validator` (on a host that meets plan 049's quiet rule; otherwise record the load with the run)
- `bun test --conditions liveframe:source ./src/__tests__/surface-core.test.ts ./src/__tests__/surface-core-work.test.ts ./src/__tests__/surface-dom-parity.test.ts ./src/__tests__/react-surface.test.tsx ./src/__tests__/react-ssr.test.tsx ./src/__tests__/react-browser.test.tsx ./src/__tests__/dom-browser.test.ts ./src/__tests__/react-motion-browser.test.tsx ./src/__tests__/dom-motion-browser.test.ts ./src/__tests__/conformance-renderer.test.tsx ./src/__tests__/conformance-renderer-browser.test.tsx ./src/__tests__/conformance-dom-browser.test.ts ./src/__tests__/tree-rule-parity.test.ts ./src/__tests__/corpus.test.ts ./src/__tests__/api-stability.test.ts`
- `bun run demo:test` and `bun run guide:test`
- `bun run release:gate`

## Compromises Made

- **No `wall` or `ratio` budget was proved under plan 049's quiet rule.** Another project held 1.2 to 2 cores at the quietest. The closing record ran at load 2.4 to 3 and passed every budget, and the sweep's run at load 4 to 28 missed two `wall` rows (`motion.chromium.keyframeCommitAddedMs` 2.5 ms against 2, and the validator's `core-queue.large`). Plan 056's hosted run proves them (impact F3).
- **The heap ratio to hand-written React stays above the audit's.** It is 2.54× at the cap after Task 10b, against the audit's 2.5×, though it fell from Task 1's 3.10×. The rest is React's per-node `Boundary`, which §11 keeps, and the implementation's fiber.
- **Task 7 moved the one `--lf-motion` read to the first update.** That update pays about 1.5 ms in Chromium (budget 2 ms). Reading it in the mark's frame callback instead would take it out of every commit, but the design note rejected that read.
- **The focus snapshot is bounded at 32 candidates per side (Task 9b).** When an update removes the focused element and all 32 on a side that held more, focus now moves to the nearest surviving ancestor's first tabbable element, not the next survivor further on. The spec, the renderer guide and the adopter notes say so.

## Further Actions

- **Prove the client budgets on a quiet hosted runner** (P1, plan 056): the `wall` and `ratio` rows of `surface-core` and `surface-cost`, the keyframe commit, `focus.host5000.diffMs` and the every-change stream row. Carried by plan 056's handoff, so it has no backlog entry.
- **Add a motion case to the renderer conformance suites** (P3, existing backlog entry, updated): a case must wait for the mark (impact F4).
- **Stop browser and timing tests timing out under load in `bun run check`** (P3, existing backlog entry, updated) with this plan's runs (impact F5).
