# Phase 7 Part AU: Fix the Runner Memory Limit and Overlapping Style Props, and Release 0.6.0

Depends on: plans [058](058-Phase-7-Part-AS-Catalog-Structure.md) and [059](059-Phase-7-Part-AT-Renderers-Without-CSS.md), both complete and unreleased. Two decisions order this work: [release the structure table as 0.6.0](../decision-logs/2026-12-26-1739-release-the-structure-table-as-0-6-0.md) and [release renderers without CSS in 0.6.0](../decision-logs/2026-12-26-2314-release-renderers-without-css-in-0-6-0.md). The second requires two defects to be fixed first: F1 and F2 of [plan 059's impact analysis](evidence/059-impact-analysis.md). It expected a separate plan for them; the owner asked on 2026-12-26 for one plan that holds the fixes and the release, so Tasks 2–4 come before any release task. The release tasks follow plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md) and reuse its tools.

## Objectives

- Make `memoryBytes` a real bound on what a widget can hold in the QuickJS runner (F1).
- Make an update in `/react` draw what a fresh render draws when two style props set the same side or grid line (F2).
- Bring the release tooling, gates and documents to 0.6.0, and prove 0.5.0's stored documents still work.
- Prove plans 058 and 059 and the two fixes on the commit to tag, on a quiet host and in all three engines.
- Publish all four packages at `0.6.0-rc.1` under `next`, verify them from the registry, get the owner's go, then publish `0.6.0` under `latest`.

## Expected Outcome

- A render that holds more than `memoryBytes` ends as `limit-exceeded`, whatever the size or type of its allocations. The child stays within a small multiple of its bound; today it reaches gigabytes.
- No static style prop is written as a CSS shorthand that overlaps another prop's property. A shared browser case holds both adapters to it.
- `register-0.6.0*.json`, `docs/migration-0.6.md`, `docs/adopters-0.6.md`, `docs/compatibility.md` § 0.6.0 and `CHANGELOG.md` § 0.6.0 agree with each other and with the packages.
- `plans/evidence/060-*.md` holds the benchmark record, the acceptance log, the agent evaluation, the candidate record, the readiness review and the release record.
- All four packages are on npm at `0.6.0` with provenance. `latest` and `next` point at it. The `0.6.0*.json` baselines and empty `register-0.6.1*.json` files are in place.

This plan carries roadmap Phase 7's 0.6.0. It changes the meaning of spec §7.5 (what `memoryBytes` covers) and §6.3 (what the style props project to). No format, export or type changes, and no stored document breaks. **Not in this plan:** the sheet defects F3 and F4 of plan 059 (P2, by owner decision), the cumulative `render()` cost against 0.4.1 (P3), a real native client, and any new feature. Publishing cannot be undone, so the pushes, the tags and both publishes each wait for the owner's go in words.

## Rules for the release tasks

1. **One set of tools.** Use `scripts/bench-quiet.ts`, `scripts/release/*` and `scripts/agent-eval/*` as they are, changed only where a task says so. Write no second copy.
2. **Diagnose a red gate before editing it.** A failure that repeats is a defect. One that passes twice alone is recorded as load-only, with its load. No test that enforces a law is skipped, loosened or retried into passing.
3. **No budget moves without an owner decision log.**
4. **Measure what will be tagged.** The benchmark record and the evaluation run after the last change to shipped source. If shipped source changes later, they run again.
5. **Owner stops.** Each push, tag and publish needs its own go, recorded word for word. Approving the protected `release` environment on GitHub is the owner's act.

## Tasks

- [x] Task 1: Settle the two fix designs and the 0.6.0 gates with the owner
  - Acceptance Criteria:
    - Functional:
      - One decision log, approved by the owner, answers these questions. The recommended answer is given with each:
        1. **What `memoryBytes` covers.** The runtime's whole WebAssembly memory, engine and library code included: at least 16 MiB in effect, at most 2 GiB. A widget has about 23–25 MiB of the default 32 MiB, and its inputs come out of that: the request JSON is copied about three times. One string input above about 8 MiB (ASCII) or 4 million non-ASCII characters renders today and would end as `limit-exceeded`. The alternative is to raise the default to 64 MiB as well. This amends the `memoryBytes` rule of the [runner decision](../decision-logs/2026-11-08-2310-isolated-runner-starter-and-workspace.md) (line 17, first bullet of "Runner defaults and rules").
        2. **Where the memory cases live.** In the runner package's own tests, not in the published `runnerSuite`. The backlog entry asked for the suite. Task 2 gives the reason.
        3. **Top and bottom in vertical text.** Static `paddingTop`, `paddingBottom`, `marginTop` and `marginBottom` project to block start and end. Nothing changes in horizontal text, in either direction. The cost: in vertical text a plain `paddingTop` then sets the block start and a responsive one still the physical top; today both set the physical top.
        4. **Key order.** Between two static props the later key still wins, as today. A later tree that only reorders keys keeps the old drawing; that goes to the backlog. The alternative is to apply static props in the fixed `styleProps` order, which changes the first draw of some trees.
        5. **Time limit of the publish job.** 120 minutes instead of 75. The last two runs took 72.8 and 67.9, and the suite has grown.
        6. **Benchmark record.** `base` is `v0.5.0`. At most three full dispatches; then the best record goes to the owner. The log says that the new base hides the 0.5.0 `render()` cost against 0.4.1, which stays in the backlog.
        7. **Agent evaluation.** Run it on the same two model families through the owner's CLI logins, one run per cell. The changelog promises success rates "published with each release", so skipping it needs the owner's word.
        8. **No fresh-agent acceptance run.** Plans 058 and 059 changed no authoring path, and nothing promises one per release.
      - Every `file:line` in this plan is checked against the tree. A moved citation is corrected here.
      - The two backlog entries (`plans/backlog.md:1543`, `:1552`) carry Task 1's answers where they differ from the entry.
    - Performance: n/a — decision and bookkeeping.
    - Code Quality: one decision log. If an answer differs from the recommendation, the task that depends on it is amended before it starts.
    - Security: the answer to 1 must leave a bound that holds for every kind of allocation (law 1's isolation, spec §7.5).
  - Approach:
    - Skills to Use:
      - `create-decision-log` — meaning of a public option, and release gates.
      - `liveframe-execution` — authority order.
    - Library Documentation to Check Before Implementation:
      - npm trusted publishing (`bunx ctx7@latest`, `/websites/npmjs`). Checked on 2026-12-26: dist-tags over OIDC need npm ≥ 11.21.0, or ≥ 12.2.0 on 12.x, and "Allow npm dist-tag" is separate from publishing. `publish.yml:114` pins 12.2.1.
    - Documentation Reviewed:
      - Spec §6.3 (`docs/spec.md:521`), §7.5 (`:1210-1213`), §13; `docs/compatibility.md:50-51` (what a patch and a minor may break).
      - Decision `2026-12-20-2324` (the 0.5.0 gates); plan 056 Tasks 1 and 9 (the publish job outgrew its limit there too).
    - Options Considered:
      - Decide each point inside its task — rejected: a late answer would undo finished work, and the gates belong in one record.
    - Chosen Approach:
      - One decision before any code.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `decision-logs/<date>-release-0-6-0-gates.md`: new, after approval.
      - `plans/backlog.md`: status lines on the two entries, and the key-order item if the owner keeps today's rule.
      - This plan: corrected citations and amended tasks (tentative).
  - Test Cases to Write:
    - n/a — decision task.
  - Notes (executed 2026-12-27):
    - [Decision](../decision-logs/2026-12-27-0106-release-0-6-0-gates.md), approved by the owner. Seven answers follow the recommendation. **One differs:** `memoryBytes` covers the whole memory, and its default rises to 64 MiB. Tasks 2 and 7 are amended.
    - The citations were checked by the four reviews of the draft on 2026-12-27, on this same tree (`e2f12e8`); no code changed since.
    - The key-order gap is in `plans/backlog.md` as P3.
    - Checks: documents only. `docs-links`, `docs-wording` and `acceptance-script` pass.

- [x] Task 2: Make the QuickJS runner's memory limit hold for every allocation
  - Acceptance Criteria:
    - Functional:
      - The default is 64 MiB (was 32; Task 1's decision).
      - A widget that holds 128 MiB under the default limit ends as `limit-exceeded` ("Render stopped: memory"), whether it holds buffers, strings or arrays.
      - The kind is right even when memory is so full that the engine cannot build an error and throws `null`, both during a render and while the module loads. A time stop stays "timeout", even after a caught refusal. This holds when the memory cap is what stopped the widget. At very small limits (measured at 1 and 2 MiB) the engine's own count refuses first, the runner sees no refused growth, and a thrown `null` stays `render-failed`, as today.
      - A widget may catch the error during a render and return a valid tree, and the host accepts it. If the memory was still full when the render ended (the last growth was refused), the runtime is not kept, `reuse: "package"` included. A runtime that refused one large allocation and still has room may be kept: it stays under its cap. The next render on the runner succeeds.
      - A request too large for the memory ends as `limit-exceeded` without the render being called.
      - `memoryBytes` above 2 GiB throws `RangeError` in `quickjsRunner`. A value below 16 MiB is accepted; the memory's cap is then 16 MiB, and the engine's own limit still applies.
      - The whole package suite and every proof scenario still pass at the default limit. Renders that need more than the cap in total (widget data, inputs, configuration and code together) now fail; the changelog and the migration guide say so.
    - Performance: the compiled module is still shared. No budget in `bench/runner.bench.ts:346-367` changes. The survey measured no added cost (one-node render 68.3 against 69.1 ms); Task 8 confirms it on the quiet runner.
    - Code Quality: one small helper in `runtime.ts` and one optional field on the child's result. No new option, dependency or export.
    - Security: strengthens the isolation of spec §7.5 for authors nobody trusts. Every runtime gets **its own** `WebAssembly.Memory`: one memory given to two instances lets them corrupt each other (measured). The comment in the code says so, and a test proves separation.
  - Approach:
    - Skills to Use:
      - `surgical-patch`, `karpathy-guidelines`, `liveframe-execution` (read `references/preview.md`).
    - Library Documentation to Check Before Implementation:
      - `quickjs-emscripten-core` 0.32.0, `CustomizeVariantOptions#wasmMemory`, and `@jitl/quickjs-wasmfile-release-sync` 0.32.0. The docs say only "use the Memory when instantiating". Measured: the module accepts 256 to 32,768 pages. Outside that range the promise never settles, so the host must check the value.
    - Documentation Reviewed:
      - `packages/runner-quickjs/src/runtime.ts:72-190`, `index.ts:123-135` and `:369-383`, `protocol.ts:40-65`, `result.ts:73-111`; `docs/security.md:34,43`; [impact analysis F1](evidence/059-impact-analysis.md).
      - Survey of 2026-12-26, in the scratch directory and not committed. The cause is wider than the backlog says: the engine counts about 8 bytes per allocation whatever its size. The shipped `memoryBomb` is refused only after 4.4 s, with the child at 2.1 GiB; the prototype refuses it in 93 ms at 130 MiB.
    - Options Considered:
      - Cap at `memoryBytes` plus a fixed engine allowance — rejected: it hard-codes one engine build's figure, and a host cannot state its bound.
      - `initial` equal to `maximum` — rejected: no speed gain and more resident memory.
      - Poll `computeMemoryUsage()` — rejected: it cannot stop a native allocation, and it trapped on a deep heap.
      - An operating-system limit on the child — rejected: not portable to macOS and Windows.
      - Remove `setMemoryLimit` — rejected: it refuses one huge allocation at once and is the only bound below 16 MiB.
      - Recognise exhaustion by the error text alone — rejected: a full engine throws `null`.
      - A case in the published `runnerSuite` — rejected: with the suite's 100 ms limit an unbounded bomb passes on today's broken runner as a timeout. A bounded one would impose a heap size the spec never states on other hosts' runners.
    - Chosen Approach:
      - Each `open` builds a memory with a hard maximum and its own variant. The engine grows memory through that object, so the runner sees each refusal itself.
    - API Notes and Examples:
      ```ts
      // runtime.ts: a memory shared by two instances would let them corrupt each other, so one per runtime.
      const memory = new WebAssembly.Memory({ initial: 256, maximum: Math.max(256, Math.ceil(memoryBytes / 65536)) });
      let refused = false;
      memory.grow = (pages) => {
        refused = true; // the engine asks again for less: only the last answer counts
        const before = WebAssembly.Memory.prototype.grow.call(memory, pages);
        refused = false;
        return before;
      };
      newVariant(releaseSync, { wasmModule: wasm, wasmMemory: memory });
      ```
      When the last growth was refused, a failed load (`loaded.error`), a failed call (`result.error`) and a trap each return `{ error: "out of memory" }`, which `engineFailure` already maps to `limit-exceeded`. The exception is the engine's message `interrupted`, which stays a timeout. A load that succeeded but left the memory full is refused the same way.

      `context.newString` does not check for a failed allocation: it then writes at address 0 of the instance (measured with a 30 MiB input). So `call` reads the flag after each of its two `newString` calls (`runtime.ts:124-125`). If growth was refused, it does not call the render, returns `{ error: "out of memory" }`, and drops the instance as tainted without disposing it.

      An exhausted `{ json }` carries `exhausted: true`: the sandbox is dropped, and a `render-failed` result becomes `limit-exceeded`.
    - Files to Create/Edit:
      - `packages/runner-quickjs/src/runtime.ts`, `protocol.ts`, `index.ts` (the option's JSDoc, the upper bound, `finish`).
      - `packages/runner-quickjs/src/__tests__/runner.test.ts`, `engine.test.ts`.
      - `docs/spec.md:1210,1213`: each runtime has its own memory that cannot grow past `memoryBytes`, engine, kit and inputs included, with its range. A runtime whose memory was full when its render ended is not reused. Below 16 MiB a widget stopped by the engine's own count may be reported as `render-failed`. The bound is per runtime, not per child: with `reuse: "none"` the memories of finished renders are freed only when the child collects garbage, so several can be resident at once; with `reuse: "package"` a child holds up to `maxRuntimes` + 1 runtimes; `concurrency` multiplies both.
      - `docs/security.md:34,43` (resident figures taken again with `bun --conditions liveframe:source plans/evidence/031-soak.ts`, plus the peak of repeated memory bombs; the child's own memory and finished runtimes not yet collected are on top), `docs/packages.md:712-740` (what `memoryBytes` covers), `packages/runner-quickjs/README.md:21,40` (the same figures and their source).
      - `docs/renderer.md:1717`: the engine's limit counts no allocation by its size; a client's own engine needs a memory maximum.
      - `CHANGELOG.md`: a `Fixed` entry under Unreleased with the one action: raise `memoryBytes` if a trusted widget, or the inputs a host sends it, need more (allow about three times the size of the inputs' JSON).
  - Test Cases to Write:
    - `quickjs_large_allocations_count_toward_the_memory_limit`: 128 MiB as 1 MiB buffers, 1 MiB strings and large arrays, each in its own render and assertion, with `timeoutMs: 20_000` so a timeout cannot pass for memory and `60_000` as the test's own limit (Bun's default is 5 s; the next tests need one too). Fails today: all three return a tree.
    - `quickjs_memory_exhausted_by_small_values_is_limit_exceeded`: `let head: any = null; for (;;) head = [head];`, in a render and at module top level. Fails today with `render-failed`, because the engine throws `null`. Small strings or objects would not do: today's runner already reports those as memory. Also a widget that catches a refusal and then loops under a short limit: `timeout`, not `memory`.
    - `quickjs_inputs_larger_than_the_memory_are_limit_exceeded` (`engine.test.ts`): a 60 MiB string input under the default limit ends as out of memory, and the next render on the same engine succeeds. Fails if `call` goes on after a failed `newString`.
    - `quickjs_reuse_package_drops_a_runtime_that_ran_out_of_memory`: the widget catches the error and keeps its buffers; a counter in its module must start again. Fails if only `{ error }` drops the runtime.
    - `quickjs_rejects_invalid_options`: gains `memoryBytes: 2 ** 31 + 1`. Fails if the value reaches the child, which would then hang.
    - `quickjs_disposes_every_handle` (`engine.test.ts:87`): gains a buffer bomb, a normal render that grows past 16 MiB and is still kept, and two open runtimes that cannot see each other's globals. The last fails if one memory is shared.
  - Notes (executed 2026-12-27):
    - **As planned, with a 64 MiB default.** `cappedMemory` in `runtime.ts` gives each runtime its own memory and records a refused growth. `stopped()` turns a failure that names no limit into "out of memory" while the memory is full; a message that names one (`interrupted`, a stack overflow) stays. `call` throws after a failed `newString`, so the existing path for an engine that threw taints and forgets the instance.
    - The shared-memory check is a test of its own, `quickjs_runtimes_do_not_share_memory`, which also covers a kept runtime that grew past 16 MiB.
    - **Seen failing first.** Against the source of `a11701e`, five tests fail: large allocations, small values, the kept runtime, the option's bound and the oversized input.
    - **Measured** (Linux, load 25–37). `031-soak.ts`: 49–51 MiB at start, 72 steady, 90 with `reuse: "package"`. [`060-memory.ts`](evidence/060-memory.ts): peak 252 MiB over 40 bombs, 837 MiB with 17 kept packages of 40 MiB. A kept runtime capped at 16 MiB rendered 12,168 times with no failure and no restart, so it does not creep up to the cap.
    - **Load-only.** `each_child_is_replaced_on_its_own` stopped its slow widget at 5 s. That widget takes about 12 s at load 35, on the old and the new source alike. The two tests that use it now give it 40 s; no assertion changed. `lower_folds_the_same_in_every_engine` failed once beside other suites ("Render exceeded 100 ms", an in-process runner) and passed twice alone.
    - No API register entry: no declaration changed.
    - **Checks.** `check:static` passes. The runner package's suites (82 tests in `runner`, `runner-suite` and `engine`), and 14 test files that use the runner or read the changed documents pass, apart from the load failure above.

- [x] Task 3: Write static style props so that no two set the same property
  - Acceptance Criteria:
    - Functional:
      - Through `createRenderer` in a browser, changing, adding or removing a style prop, or switching it between a plain and a responsive value, leaves each computed style equal to a fresh mount of the same tree. This holds for every overlapping pair:
        - `padding` with each of its axis and side props, and an axis with its sides;
        - the same for `margin`;
        - `placeArea` with `columnSpan` and `rowSpan`.
      - A fresh draw is unchanged for every prop in horizontal text, left-to-right and right-to-left, in Chromium, WebKit and Firefox.
      - `styleDeclarations` writes four logical sides for `padding` and `margin`, and the four grid lines for the grid props. The later key still wins, unless Task 1 decided otherwise.
      - The responsive classes and every sheet keep their bytes.
    - Performance: `bun bench/ab.ts <commit before> bench/css.bench.ts --runs 3` shows `style_declarations_per_node` within the runs' spread, and the sheet rows equal. `surface.bundle.js` stays under its limits (`surface-bundle.test.ts:21`).
    - Code Quality: one optional field on `Mapping`. No adapter changes, no per-node detection of families.
    - Security: law 3 is untouched: the values still come from the same token functions.
  - Approach:
    - Skills to Use:
      - `surgical-patch`, `liveframe-execution` (read `references/styling.md`).
    - Library Documentation to Check Before Implementation:
      - none. React writes only the style keys that changed, and it warns against mixing a shorthand with its longhands; the survey measured this in Chromium with the pinned React.
    - Documentation Reviewed:
      - `src/css/style-props.ts:36-122` (mappings), `:125-126` and `:179-215` (responsive), `:139-171` (`styleDeclarations`); `graft callers styleDeclarations --depth all`: the one shipped caller is `context` (`src/surface/core.ts:1295`), and the structural conformance case (`src/conformance/renderer/structure.ts:138`) computes from it.
      - Survey of 2026-12-26: 28,224 transitions over all pairs. Today `/react` is wrong in 212. With logical sides it is wrong in none; `/dom` with the documented pattern is right in all, before and after. In vertical text 12 inset cases per engine are wrong today and stay so.
      - `docs/spec.md:488-534`; `docs/styling.md:204-220`; `docs/renderer.md:1351-1384` and `:1656-1690`.
    - Options Considered:
      - Physical top and bottom, as the backlog entry suggests — rejected: plain `padding` loses two sides in vertical text (measured).
      - Four physical sides — rejected: left and right are logical, so they would overlap and mirror wrongly in right-to-left text.
      - Rewrite the whole style in the `/react` adapter — rejected: the app's implementation hands the style to React, not the adapter.
      - Expand only when two props of a family meet — rejected: the keys would depend on a node's other props.
      - Expand the responsive rules too — rejected: they are already right, and the sheet would grow.
    - Chosen Approach:
      - `Mapping` gains `inline`, the longhands a static value is written as. The sheet keeps using `properties`.
    - API Notes and Examples:
      ```ts
      // Mapping: the longhands an inline style is written as; no two props set one side, so one may change alone.
      readonly inline?: readonly string[];
      // styleDeclarations, static branch
      for (const property of mapping.inline ?? mapping.properties) style[property] = mapping.value(value, catalog, property);
      ```
      `columnSpan: 2` becomes `gridColumnStart: "span 2"`, `gridColumnEnd: "auto"`. `placeArea` sets all four lines to the area's name.
    - Files to Create/Edit:
      - `src/css/style-props.ts`.
      - `src/__tests__/css-style-props.test.ts` (three tests assert the old keys: `every_style_prop_maps`, `place_area_rejects_a_name_outside_the_pattern`, `column_span_rejects_zero_fractions_and_thirteen`), `src/__tests__/react-browser.test.tsx`.
      - `docs/spec.md:495` (the grid props set the grid lines: `placeArea` all four, a span its start line with the end `auto`), `:521` and the text after the style table: in horizontal text top and bottom are the physical sides; in vertical text a plain value sets block start or end and a responsive value the physical side; inline declarations are longhands.
      - `docs/styling.md:204-222` (the key names; top and bottom) and `:255-258` (the grid lines); `docs/renderer.md:1351-1384`: "an implementation that overrides a side writes the longhand, not `padding`".
      - `CHANGELOG.md`: a `Fixed` entry, naming the changed keys of `NodeContext.style` for code that reads `style.padding`, `style.paddingTop` or `style.gridArea`.
  - Test Cases to Write:
    - `an_update_draws_what_a_fresh_render_draws_for_style_props_that_overlap` (`react-browser.test.tsx`): change, add, remove and static↔responsive over the pairs above. Written first; fails today for `padding` with `paddingTop`.
    - `no_two_inline_style_props_overlap` (`css-style-props.test.ts`): for every pair of style props, expands each written key to its longhands, turns each logical side into the physical side it has in horizontal left-to-right text, and fails when two different keys set one side or grid line. It catches `paddingTop` left physical beside a logical `padding`. The insets pass: they meet only in vertical text.
    - `static_padding_keeps_four_sides_in_vertical_writing`: fails with physical top and bottom.
    - Browser suites of both adapters and the starter: `react-browser`, `conformance-renderer-browser`, `conformance-dom-browser`, `native-values-browser` and the starter's `dom-conformance`. The survey got no clean run of the last ones on a busy machine, so the notes name each result.
  - Notes (executed 2026-12-27):
    - **As planned.** `Mapping` gains `inline?: readonly string[]`, used only by the static branch of `styleDeclarations`. `padding`/`margin` family props write logical longhands (`paddingBlockStart`/`End`, `paddingInlineStart`/`End`, `margin*`); `placeArea` writes all four grid lines; `columnSpan`/`rowSpan` write their start line (`span N`) and end line (`auto`). Responsive rules and sheets keep `properties` and unchanged bytes.
    - **Second review finding fixed:** `valuesOf` in `react-browser.test.tsx` now gives axis props (`paddingX`/`paddingY`/`marginX`/`marginY`) disjoint tokens (`["space.3", "space.5"]`) from side props (`["space.4", "space.6"]`), so all 8 axis+side pairs test distinct values on combined transitions.
    - **Seen failing first:** the regression test failed before the fix, and a physical top/bottom mutant is caught by `no_two_inline_style_props_overlap` and `static_padding_keeps_four_sides_in_vertical_writing`.
    - **Bench A/B** (`bun bench/ab.ts a11701e bench/css.bench.ts --runs 3`, load 25–40): `styleDeclarations.usPerNode` base 0.8250 vs head 0.8696 (`head/base` 1.086 [0.869, 1.436], inside `control/base` 1.209 [0.941, 1.685]); sheet generation ratios within control spread; `surface-bundle` passes within its size limits. Clean quiet-host figures come from Task 8.
    - **Checks:** `check:static`; `css`, `surface`, `dom`, `react`, `native-values`, `surface-bundle`, `native-values-browser` (5/5), `react-browser` (77/77 in Chromium; the 3 new style tests in Chromium, WebKit and Firefox), `conformance-renderer-browser` (59/59), `conformance-dom-browser` (48/48), starter `browser.test.ts` (49/49) and starter `dom-conformance.test.ts` (108/108) all pass.

- [x] Task 4: Hold every renderer to it with a shared conformance case
  - Acceptance Criteria:
    - Functional:
      - `rendererBrowserSuite` and `domRendererBrowserSuite` gain `a_style_update_draws_what_a_fresh_mount_draws`. It mounts the survival tree with `{ padding: a, paddingTop: a }` on its root, in that key order and with the root's own padding props dropped. It then sends a revision with `{ padding: b, paddingTop: a }` and compares the four computed paddings with a fresh mount. `a` and `b` are two space names whose lengths differ in the design system under test.
      - A catalog whose survival root does not allow both props, or that declares fewer than two space names, gets no such case, as `parts_are_built_as_the_catalog_says` does without a table. If no two names differ in length in a design system, the case returns for that system.
      - The case runs and passes for the reference fixtures and the starter in both adapters, and for the proof and the demo in `/react`, the only adapter whose suite they run. The notes say that it ran for each; if a survival root allows neither prop, that fixture is changed so it does.
    - Performance: two page loads for each theme and design system pair.
    - Code Quality: no new option, fixture type or page API.
    - Security: n/a — test code.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` (read `references/renderer.md`).
    - Library Documentation to Check Before Implementation:
      - none; local: `docs/conformance.md`.
    - Documentation Reviewed:
      - `src/conformance/renderer/browser.ts:278` (the survival case compares only a stale arrival), `structure.ts:131-164` (sees only a fresh draw), `parts.ts` (how a case leaves itself out).
    - Options Considered:
      - Only the repository's own test from Task 3 — rejected: an app's `/dom` implementation that patches only changed keys has the same defect and would not learn of it.
      - Test removal and switching here too — rejected: that would also fail implementations for another reason. Task 3 covers them.
      - A case in `nativeRendererSuite` — rejected: its driver reports no padding, and such a client does not read `context.style`.
    - Chosen Approach:
      - The one transition that failed, in the shared suite.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `src/conformance/renderer/browser.ts`; `src/__tests__/conformance-renderer-browser.test.tsx`, `src/__tests__/conformance-dom-browser.test.ts`; lists of case names that a run shows to need it (tentative).
      - `src/__tests__/fixtures/conformance-browser.tsx`, `src/__tests__/fixtures/conformance-dom.ts`: a `shorthand` mutant mode.
      - `docs/conformance.md:15` (the suite's row), a short section beside `:314`, and the `survival` row at `:397`; `docs/spec.md:2114-2116` (§13, the conformance subpaths) and the conformance contracts (about `:2274-2279`), which name the shared browser cases.
      - `CHANGELOG.md`: hosts that run the suites get a new case.
  - Test Cases to Write:
    - `a_style_update_draws_what_a_fresh_mount_draws` itself, in both adapters.
    - `style_update_case_fails_a_renderer_that_writes_shorthands`: one per adapter, through the fixtures' `?mutant=shorthand`. In React the root gets `padding` and `paddingTop` in place of the four longhands. In `/dom` it writes the same two and, on an update, only those that changed: the old mapping alone does not fail there, because the fixture rewrites the whole style. Without these the case could pass by checking nothing.
  - Notes (executed 2026-12-27):
    - **As planned.** `styleUpdateCases` (`src/conformance/renderer/style-update.ts`) adds `a_style_update_draws_what_a_fresh_mount_draws` to both `rendererBrowserSuite` and `domRendererBrowserSuite`, skipping when the survival root lacks `padding` or `paddingTop`, when the catalog has fewer than two space names, or when no two space names differ in length in a design system.
    - **Second review finding fixed:** moved the style-update clause ahead of the `structure`-conditional clause in `docs/spec.md` §13 so it does not read as requiring a `structure` table.
    - **Suite timeout:** raised `reference_fixture_passes_arrival_and_interaction_browser_cases` in `conformance-renderer-browser.test.tsx` from `120000` to `300000` (no assertion changed), matching `conformance-dom-browser.test.ts`'s `600000` room after the added case pushed the loop past 120 s at load 35.
    - **Ran and passed for every host:** reference fixtures (React `conformance-renderer-browser` 59/59, DOM `conformance-dom-browser` 48/48 plain and `<lf-surface>` shadow mode), starter (React `browser.test.ts` 49/49, DOM `dom-conformance.test.ts` 108/108 plain and `<lf-surface>` shadow mode), proof (`proof/tests/conformance-browser.test.ts` 3/3) and demo (`demo-host/tests/conformance-browser.test.ts` 48/48). All four catalogs' `stack` survival roots already declare both `padding` and `paddingTop` with 8 space names, so no fixture needed changing.
    - **Checks:** `check:static`, both `shorthand` mutant tests, both skip-guard tests, `docs-links`, `docs-wording`, `acceptance-script` and every suite above pass.

- [x] Task 5: Move the release gates and tooling to 0.6.0
  - Acceptance Criteria:
    - Functional:
      - `register-0.5.1{,-starter,-runner-quickjs,-a2ui}.json` are renamed to `register-0.6.0*`. The checkout matches the `0.5.0*.json` baselines through them, and they hold only `added` and `widened` entries.
      - `bench.yml`'s default `base` is `v0.5.0`. The A/B job takes `ab_args`, so a run can name the rows it gates. Its step gets `shell: bash`, which turns on `pipefail`: today the printed exit code is `tee`'s, always 0, even for `verdict: fail` (`plans/evidence/056-bench-ab-v0-4-1.md:136-137`).
      - The publish job's limit is the one Task 1 set. CI's limits stay: in the last run `check` took 33.8 of 75 minutes and the longest test shard about 23 of 45.
      - `docs-wording`'s check for later releases looks for 0.7.0 and 0.8.0. Until then no document can say "in 0.6.0".
      - `bun audit` reports no critical or high advisory: `cross-spawn` moves from 7.0.6 to at least 7.1.1, inside the range `^7.0.5` its parent asks for. `bun install --frozen-lockfile` passes, and only `bun.lock` changes.
      - `bench/css.bench.ts` prints its `browserSwitch` figures, so the record holds them.
      - The three backlog entries for these items are closed.
    - Performance: no budget changes.
    - Code Quality: names of tests that acceptance maps cite are kept.
    - Security: the workflow passes `ab_args` through the environment as `ARGS`, used unquoted after `--runs 5`, never pasted into the script. Its token stays read-only.
  - Approach:
    - Skills to Use:
      - `surgical-patch`, `liveframe-execution`.
    - Library Documentation to Check Before Implementation:
      - none: `timeout 120 bun audit fix` moves `cross-spawn` (measured on Bun 1.4.5 in a scratch copy: one line of `bun.lock`, no `package.json`, and a clean audit).
    - Documentation Reviewed:
      - `src/__tests__/api-stability.test.ts:1,27-30,50-53,149-184`; `src/__tests__/schemas.test.ts:230-233`; `src/__tests__/docs-wording.test.ts:142`; `src/__tests__/bench-harness.test.ts:155`; `bench/ab.ts:30-47` (by default it gates only rows ending in `cpuMs`); `.github/workflows/publish.yml:20`, `bench.yml:12,78`; `plans/backlog.md:1503,1511,1519`.
    - Options Considered:
      - Keep the name 0.5.1 — rejected: there is no such release, and the decision orders the rename.
      - Drop `bun run check` from the publish job, or split the job — rejected: it is the one clean full run on the tagged commit, and more jobs around a protected environment are more to get wrong.
    - Chosen Approach:
      - One commit of small edits before the documents, which depend on it.
    - API Notes and Examples:
      ```sh
      git mv scripts/release/api/register-0.5.1.json scripts/release/api/register-0.6.0.json   # and the three companions
      ```
    - Files to Create/Edit:
      - `scripts/release/api/register-0.6.0*.json` (renamed); `src/__tests__/api-stability.test.ts`; `src/__tests__/schemas.test.ts`; `docs/compatibility.md:19` (the names only; it keeps "The entry rules are those of the 0.3.0 gate.", which an acceptance map cites) and `:68`, whose last sentence becomes: "No 0.5.x patch was released. 0.6.0 compares against these baselines through the `register-0.6.0*.json` registers, which hold only `added` and `widened` entries." It still opens with "**The 0.5.x promise.**", which a map cites.
      - `.github/workflows/bench.yml`, `.github/workflows/publish.yml`; `src/__tests__/bench-harness.test.ts`; `scripts/bench-quiet.ts:26` (comment).
      - `src/__tests__/docs-wording.test.ts`; `bun.lock`; `bench/css.bench.ts`; `plans/evidence/053-impact-analysis.md:56` (`browserSwitch.threeNested.maxMs` is gated at 16.67 ms); `plans/backlog.md`.
  - Test Cases to Write:
    - `baseline_0_5_0_matches_the_checkout_through_the_0_6_0_register`, one per package, renamed from the 0.5.1 tests. Fails on an unregistered change.
    - `register_0_6_0_holds_only_additive_entries`: fails when a break slips into a release announced as additive.
    - `bench_and_publish_workflows_name_this_release_line` (`bench-harness.test.ts`): extends the existing assertion with the new base, `ab_args` and `shell: bash`; fails if one is lost.
    - `later_release_check_matches_only_releases_after_0_6_0` (`docs-wording.test.ts`): finds "in 0.7.0" and "from 0.8.0", not "in 0.6.0".
    - The tests that use `@modelcontextprotocol/client` run again after `cross-spawn` moves.
  - Notes (executed 2026-12-27, before Tasks 3 and 4, whose files it does not touch):
    - As planned. The registers are renamed and `schemas.test.ts` reads the 0.6.0 one. `cross-spawn` is 7.1.1 in `bun.lock`, one line; `bun audit` finds nothing in 97 packages.
    - `the_recorded_run_is_dispatched_on_a_hosted_runner` keeps its name and asserts the new base. The new workflow test covers `ab_args`, `shell: bash` and the publish limit.
    - All eight `browserSwitch` figures are printed (5.9–12.0 ms on this machine, limit 16.67).
    - Checks: `check:static`; the suites `api-stability`, `schemas`, `docs-wording`, `docs-links`, `bench-harness`, `bench-json`, `migration-guide`, `acceptance-script`, `workspace` and every test that uses the MCP client pass. One authoring test hit the in-process runner's 100 ms limit beside other suites and passed alone.

- [x] Task 6: Prove that documents stored under 0.5.0 stay valid
  - Acceptance Criteria:
    - Functional:
      - The corpus replay from `v0.2.3` passes with `v0.5.0` included and an empty exception list. The survey saw five tags and 120 cases for `v0.5.0`.
      - `stored-documents.ts --version 0.5.0` works. Today it stops with `Cannot find module './capabilities.json'`, because it does not write that block of the 0.5.0 guide.
      - `src/__tests__/fixtures/stored-0.5.0/` holds documents the published 0.5.0 packages wrote: the guide's documents and a `fileStore` with a package, placements, state and style records. It also holds what 0.5.0 introduced: a revision history, a scoped override, a placement with `widget.hash`, `order` and `bind`, and a served record (`liveframe-served/1`), the one stored format 0.5.0 added.
      - `liveframe check` passes on it with its own catalog and capabilities. `liveframe migrate --to 0.6.0` reports nothing to do. The checkout's `fileStore` reads each record as it was written.
      - Regenerating the 0.4.1 fixture gives the same bytes as before.
    - Performance: the replay takes under a second and stays outside `bun run check`.
    - Code Quality: one generator for both versions. The tests run over a list of versions, and the existing 0.4.1 test names stay.
    - Security: packages in the fixture are verified, never run by the checkout (law 1).
  - Approach:
    - Skills to Use:
      - `verify-and-stop`, `liveframe-execution` (read `references/storage.md`).
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `scripts/release/fixtures/stored-documents.ts:60-95`; `src/__tests__/stored-documents.test.ts`; plan 056 Task 3; `docs/compatibility.md:23-46` (the stored-document rule; a newer document may be refused by an older release, so the structure table is allowed).
    - Options Considered:
      - The replay alone — rejected: the corpus holds no `fileStore` directory.
    - Chosen Approach:
      - Fix the generator, add one fixture, run the same tests over both.
    - API Notes and Examples:
      ```sh
      timeout 300 bun scripts/release/fixtures/stored-documents.ts --version 0.5.0
      timeout 300 bun --conditions liveframe:source scripts/release/corpus-replay.ts --from v0.2.3
      ```
    - Files to Create/Edit:
      - `scripts/release/fixtures/stored-documents.ts`; `src/__tests__/fixtures/stored-0.5.0/` (new); `src/__tests__/stored-documents.test.ts`.
  - Test Cases to Write:
    - `documents_stored_by_0_5_0_pass_check_under_the_checkout`: fails when 0.6.0 rejects a document that 0.5.0 wrote, or when a stored format (`placement-override` and `liveframe-served/1` included) was skipped.
    - `checkout_file_store_reads_a_0_5_0_directory_unchanged`: fails when a record comes back different.
    - `migrate_finds_nothing_to_do_on_a_0_5_0_store`.
    - `replay_exceptions_name_no_0_5_tag`.
  - Notes (executed 2026-12-27, in a worktree; reviewed by a second reader, no finding):
    - One generator serves both versions. It now writes the guide's `capabilities.json`, without which 0.5.0's `app.ts` did not load. The fixture has 17 documents, 156 KB, written by the published 0.5.0 packages; each fixture regenerates byte for byte.
    - Beside what the 0.4.1 fixture holds, it has a placement history, a hash pin, an order, an override, a second widget whose placement binds to the first's state, and a served record drawn by 0.5.0 itself.
    - **Added:** the read test also loads the placements and revives the served record, which shows the same meaning and not only the same bytes.
    - **Deviation:** each test has a literal title instead of a loop over versions, because `acceptance.ts` finds a cited test by its title in the source.
    - `liveframe check`: 17 files, 0 failed, 1 skipped (`scenarios.json`, as for 0.4.1). `liveframe migrate --to 0.6.0` prints "nothing to migrate". The replay covers five tags with no exception, in 1.5 s at load 44.
    - The first three new tests failed before the fixture existed. `replay_exceptions_name_no_0_5_tag` passed from the start, since the list is empty.
    - `every_streamed_tree_validates_with_references_and_fragments` (`sdk-stream`) took 5.1 s against bun's 5 s limit at load 44, and passes with a longer limit. It uses nothing from this task.

- [x] Task 7: Write the 0.6.0 documents
  - Acceptance Criteria:
    - Functional:
      - `CHANGELOG.md` has `## 0.6.0 — unreleased` with Added, Changed (action needed) and Fixed. Each register entry is named; `NodeContext` and `catalog.json` are missing today.
      - `docs/migration-0.6.md` is short and opens by saying nothing stored breaks. Under "Action needed" it covers:
        - a catalog derived from the starter's by taking out a kind, variant or slot must trim `structure`;
        - a hand-built `NodeContext` gains `recipe`;
        - browser conformance suites gain two cases;
        - code that reads `style.padding` or overrides it uses longhands;
        - a trusted widget that needs more than `memoryBytes`, or a render whose inputs are larger than about a quarter of it, now gets `limit-exceeded`; the default is 64 MiB, was 32;
        - every validator is updated before a catalog that has the table is installed.
      - `docs/adopters-0.6.md` has one row per shipped item (problem, API, spec section, limit), each register `hostAction` that is not `None.` word for word, and the known limits: no real native client has used the suite, sheet defects F3 and F4, and plan 059's accepted F5 and F6.
      - `docs/compatibility.md` gains `## The 0.6.0 gate` and `## 0.6.0`: additive; the subpath `surface.bundle.js`; a 0.5.0 validator refuses a catalog with the table; four packages at one version, companions on `~0.6.0`; the stored-document result; the two behaviour fixes; the 0.6.x promise through `register-0.6.1*.json`. The release checklist gains the agent evaluation. Its step 2 keeps its first sentence, which a map cites, and gains: "A later commit may be tagged on the same record when only versions, documents, tests and evidence differ."
      - `docs/security.md` gains a 0.6.0 audit: the structure table (law 3), `resolveDesign`, `surface.bundle.js` and `nativeRendererSuite` (laws 2 and 4), and the memory cap, each with its rejection test.
      - `README.md` links the new pages. No page claims that 0.6.0 is published.
    - Performance: n/a — documentation. Timing figures come only from Task 8's record, and the runner's resident memory from Task 2's soak run.
    - Code Quality: written for outsiders. Sentences that acceptance maps look up in `docs/compatibility.md` (`:19,35,46,58,66,68,278`) keep the quoted words.
    - Security: a surface without a rejection test is a finding, not a sentence.
  - Approach:
    - Skills to Use:
      - `liveframe-execution`.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `docs/migration-0.4.md` (the additive form; the 0.5 form needs a "Breaking changes" section); `docs/adopters-0.5.md`; `src/__tests__/migration-guide.test.ts:104`; `src/__tests__/docs-wording.test.ts:79,125`; `src/__tests__/api-stability.test.ts:349`.
      - Core `files` ships all of `docs/` and the numbered registers, so the archive rules need no change.
    - Options Considered:
      - Changelog only — rejected: decision 2026-12-26-1739 asks for both notes.
      - `changed` register entries for the two fixes — rejected: no declaration changes, and 0.4.1 set the precedent of describing a repaired contract in prose.
    - Chosen Approach:
      - One pass, driven by the registers.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `CHANGELOG.md`; `docs/migration-0.6.md` (new); `docs/adopters-0.6.md` (new); `docs/compatibility.md`; `docs/security.md`; `docs/security-checklist.md` (tentative); `README.md:240-241`; `packages/*/README.md` (tentative).
      - `src/__tests__/migration-guide.test.ts`, `docs-wording.test.ts`, `api-stability.test.ts`.
  - Test Cases to Write:
    - `changelog_0_6_0_has_a_line_for_every_register_entry`: fails today, for the two names above.
    - `every_0_6_migration_sample_compiles`.
    - `register_host_actions_appear_in_adopter_notes`: gains the 0.6.0 registers.
  - Notes (executed 2026-12-27):
    - **As planned.** `CHANGELOG.md` has `## 0.6.0 — unreleased` with Added, Changed (action needed) and Fixed, naming every entry in `register-0.6.0*.json` (`NodeContext` and `catalog.json` included) and both repairs. `docs/migration-0.6.md`, `docs/adopters-0.6.md`, `docs/compatibility.md` (`## The 0.6.0 gate`, `## 0.6.0`, updated checklist), `docs/security.md` (`## 0.6.0 audit`) and `README.md` are in place and agree with the merged code of Tasks 2–6.
    - **Tests added:** `changelog_0_6_0_has_a_line_for_every_register_entry`, `every_0_6_migration_sample_compiles` (3 samples), and `register_host_actions_appear_in_adopter_notes` extended with the four 0.6.0 registers.
    - **Checks:** `check:static`, `api-stability` (26/26), `docs-wording` (11/11), `docs-links` (2/2), `migration-guide` (8/8) and existing acceptance maps (`026`–`056`) pass.

- [x] Task 8: Prove the commit in CI and on a quiet host
  - Acceptance Criteria:
    - Functional:
      - The full `bun run check` passes locally on the commit. Plan 059 closed with one load-related failure and did not repeat the full run, so this is the first clean one for 058 and 059.
      - The local gates pass: `release:versions`, corpus replay, `release:gate`, peer floors, `demo:test`, `guide:test`.
      - With the owner's go, `main` is pushed. No CI has run on any commit since 0.5.0. The run is green in every job: Chromium, WebKit and Firefox, macOS and Windows, and the bench step. The notes give each job's minutes against its limit. `Tests (firefox, 2/4)` hung and was cancelled after 55 minutes in run 51040025581, then passed in about 20 in the next run. If a shard hangs again, name the test it stopped in; do not only re-run it.
      - A `bench.yml` dispatch on that commit with `base` `v0.5.0` is a clean pass under the standing rule. Its artifact is `plans/evidence/060-bench.md`.
      - **Plan 059's F7:** an A/B dispatch of `bench/surface-core.bench.ts` against `c7c8371`, gating `surfaceCore.realistic.buildUsPerNode` and `surfaceCore.cap.buildUsPerNode`, ends in `verdict: pass` (the whole interval at or below 1.02). It covers `recipe` and Task 3 together. On `fail`, a second dispatch against `e2f12e8` tells them apart. On `inconclusive`, `unusable` or a missing row, dispatch once more with `--max-runs 20`. If that does not decide it either, the figures go to the owner in Task 11, and F7 is not reported as confirmed.
      - **The update half of plan 059's 2% budget** (added 2026-12-27; Task 9's review found that it was never measured against the parent commit): the same dispatch also compares `bench/surface-cost.bench.ts`, which has the update rows, with `c7c8371`. The figures are recorded, and a fall goes to Task 11.
      - The runner stage shows Task 2's cost, against the unchanged budgets.
    - Performance: this task is the proof. A budget that fails on a qualifying host reopens the task that caused it.
    - Code Quality: no retry wrapper and no skipped test.
    - Security: the macOS and Windows jobs run Task 2's memory tests, which the survey could not check there.
  - Approach:
    - Skills to Use:
      - `verify-and-stop`; `investigate-first` for a failure.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `docs/compatibility.md:277-282` (the checklist); `scripts/bench-quiet.ts:1-30`; `plans/evidence/056-bench.md`; decisions `2026-12-04-0300` and `-0353`.
      - CI run 51052269073 on the 0.5.0 release commit failed in `bench/template.bench.ts`; publishing does not run that stage. The next run passed.
    - Options Considered:
      - Bench on the workstation — rejected: it is never quiet.
    - Chosen Approach:
      - The checklist as it stands, on one pushed commit.
    - API Notes and Examples:
      ```sh
      gh workflow run bench.yml --ref main -f base=v0.5.0
      gh workflow run bench.yml --ref main -f ab_base=c7c8371 -f ab_files=bench/surface-core.bench.ts \
        -f ab_args="--gate surfaceCore.realistic.buildUsPerNode --gate surfaceCore.cap.buildUsPerNode"
      gh run download <run-id> -n bench-record -D <dir>
      ```
    - Files to Create/Edit:
      - `plans/evidence/060-bench.md`, `plans/evidence/060-bench-ab.md`; `docs/model.md:209-224` (the cost table, if the figures moved; tentative). `056-acceptance-map.json` quotes its lines `:211` and `:220`, so those needles change in the same commit.
  - Test Cases to Write:
    - n/a — verification.
  - Notes (executed 2026-12-27):
    - **Local gates on `f7f14ed`:** full `bun run check` passed (**3,545 pass, 6 skip, 0 fail** across 265 files, 1h 2m 51s). `release:versions` (4 packages at `0.5.0`), `corpus-replay --from v0.2.3` (5 tags, 0 exceptions, 0.5 s), `bun audit --audit-level=high` (0 vulnerabilities in 97 packages), `release:gate` (all 4 packages), `demo:test` (162/162), `guide:test` (7.4 s) and `peer-floors.ts` (`react@19.0.0`/`react-dom@19.0.0` 232/232, `playwright@1.49.0` 26/26 after one load-48 `Render exceeded 100 ms` timeout, `@modelcontextprotocol/server@2.0.0` 105/105) all passed.
    - **Owner push goes (recorded word for word):** `"go ahead"` (pushed `f7f14ed` to `origin/main`); `"go"` (pushed test-only CI fix `d780377` to `origin/main`; shipped-source diff between `f7f14ed` and `d780377` is empty).
    - **CI diagnosis on `f7f14ed` (run `52082103034`):** 11/15 jobs passed (all 4 Firefox shards, `windows-latest`, 3/4 Chromium, 3/4 WebKit). Four failures diagnosed: (1) `surface_bundle_survives_hostile_text` in `Tests (chromium, 3/4)` and `platforms (macos-latest)` overflowed Bun's host stack in unoptimized WASM frames before QuickJS's 128 KiB stack check fired, unwinding through WASM and aborting `JS_FreeRuntime` (`list_empty(&rt->gc_obj_list)`); fixed test-only in `packages/runner-quickjs/src/__tests__/surface-engine.ts` (`64 << 10`) and `surface-bundle.test.ts` (assert QuickJS `SyntaxError`, not host `RangeError`). (2) `Tests (webkit, 1/4)` timed out in `native-values-browser.test.ts` `afterAll` (`browser.close()` took ~27–30+ s tearing down WebKit after hostile sheets, vs 30 s limit); raised `afterAll` timeout to `WAIT` (`120_000`, no assertion changed). (3) `check` hit `bench/template.bench.ts` `27.39 vs 25 ns/step` CPU jitter (passed Run 1 of `bench-record`).
    - **Green CI on `d780377` (run `52106538401`):** all **15/15 jobs passed**, including macOS and Windows running Task 2's memory tests: `check` 32.9/75 m; `Tests (chromium, 1–4/4)` 10.6, 11.3, 19.3, 8.3 / 45 m; `Tests (webkit, 1–4/4)` 13.5, 15.3, 21.8, 6.5 / 45 m; `Tests (firefox, 1–4/4)` 16.1, 16.4, 24.8, 11.9 / 45 m; `platforms (macos-latest)` 23.9/45 m; `platforms (windows-latest)` 14.6/45 m.
    - **Quiet-host benchmark record (`52082128442`, `base=v0.5.0`, [`060-bench.md`](evidence/060-bench.md)):** **clean pass**, every one of 30 stages passed on Run 1 (`Other cores` 0.02–0.72). `bench/runner.bench.ts` passed all unchanged budgets (`quickjs none smallest` 40.2 ms, `package smallest` 0.50 ms, `none agent-home` 82.2 ms, `package agent-home` 36.7 ms, child cold start 18.5 ms vs 60, hold/kill/recover 272.6 ms vs 300, concurrency 2 89.2 ms vs <250). `docs/model.md` cost table did not regress (heap +4–5 B, absolute mount/update faster) and was left untouched.
    - **A/B vs `c7c8371` ([`060-bench-ab.md`](evidence/060-bench-ab.md)):** `surface-core` (`52082132820` 10 rounds; `52082366390` 20 rounds) ended `inconclusive` (realistic `1.008 [0.957, 1.030]` vs control `0.997`, cap `1.035 [0.961, 1.180]` vs control `1.010`, all heap ratios `1.000`); F7 is not reported as confirmed and goes to Task 11. `surface-cost` (`52082158636`, 10 rounds) had realistic update ratios `1.000`, cap DOM `1.084` (`inconclusive`), and `cap.surface.updateMs` `1.087 [1.042, 1.250]` (`fail`, while unchanged `cap.hand.updateMs` shifted `1.183`, leaving `cap.surface.updateRatio` at `0.986` and `cap.dom.updateRatio` at `0.979`); carried to Task 11.

- [x] Task 9: Record the acceptance log and the agent evaluation
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/060-acceptance.md` has one row for each of the 94 acceptance bullets of plans 058 and 059, joined through `060-acceptance-map.json`. Each row is `pass`, `n/a`, or `declined` with its decision. Tasks 2–8 of this plan are proved in their notes, as plan 056 did.
      - The logs `042`, `049` and `056` still resolve: `acceptance-script.test.ts` passes.
      - The evaluation of plan 055 runs on the checkout under Task 1's terms. `compare.ts` lists each fall against `056-agent-eval.json`, and each fall goes to Task 11's review.
    - Performance: rows cite `060-bench.md`. Token counts are reported, not budgeted.
    - Code Quality: the existing generator and harness, unchanged. Proof paths use `.agents/`, not `.claude/`, which a clean checkout does not have.
    - Security: no key, token or account name reaches a committed file. The evidence is searched before it is saved.
  - Approach:
    - Skills to Use:
      - `verify-and-stop`; `claude-api` only if a model id must be replaced.
    - Library Documentation to Check Before Implementation:
      - The current status of the two model ids of `056-agent-eval.json` (`find-docs`), on the day of the run.
    - Documentation Reviewed:
      - `scripts/release/acceptance.ts`; `src/__tests__/acceptance-script.test.ts`; plan 056 Tasks 5 and 7; `CHANGELOG.md:19` and `docs/adopters-0.5.md:60` (the promise of an evaluation per release).
    - Options Considered:
      - Put this plan's own bullets in the map — rejected: its release rows could not pass until after the release, and each fix already names its tests.
    - Chosen Approach:
      - One map for the two feature plans, and one evaluation run.
    - API Notes and Examples:
      ```sh
      bun scripts/release/acceptance.ts --plans 058-059 --map plans/evidence/060-acceptance-map.json \
        --bench plans/evidence/060-bench.md --out plans/evidence/060-acceptance.md
      bun run eval:agents -- --adapters claude-cli,codex-cli --anthropic-model claude-haiku-5-5 --openai-model gpt-6-luna \
        --mode both --out plans/evidence/060-agent-eval.json   # the ids of 056, unless one is retired
      bun scripts/agent-eval/compare.ts plans/evidence/056-agent-eval.json plans/evidence/060-agent-eval.json
      ```
      The harness also writes `060-agent-eval.md`. Its tables go into `060-agent-evaluation.md` with the output of `compare.ts`; the generated file is not committed.
    - Files to Create/Edit:
      - `plans/evidence/060-acceptance-map.json`, `060-acceptance.md`, `060-agent-eval.json`, `060-agent-evaluation.md`; `src/__tests__/acceptance-script.test.ts`.
  - Test Cases to Write:
    - `acceptance_map_covers_every_bullet_of_plans_058_and_059`: fails on an unmapped bullet or a stale key.
  - Notes (executed 2026-12-27):
    - **Acceptance log ([`060-acceptance-map.json`](evidence/060-acceptance-map.json), [`060-acceptance.md`](evidence/060-acceptance.md)):** covers all 94 acceptance bullets of plans 058 and 059: `{"pass":94,"fail":0,"pending":0,"declined":0,"n/a":0,"unmapped":0}`. Updated `059.T3.F2` to match `stackBytes = 64 << 10` and `059.T2.P1` with Task 8's `060-bench.md` and `060-bench-ab.md` figures. Zero `.claude/` paths.
    - **Agent evaluation ([`060-agent-eval.json`](evidence/060-agent-eval.json), [`060-agent-evaluation.md`](evidence/060-agent-evaluation.md)):** ran on `7204c69` (same shipped source as `f7f14ed`) using `claude-haiku-5-5` (Claude Code 2.1.358) and `gpt-6-luna` (codex-cli 0.180.0) through CLI logins with `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` unset (no API spend); both model ids confirmed Active on 2026-12-27 via `ctx7`. Totals beside 0.5.0: `claude-haiku-5-5` ordinary 4/9 first, 8/9 final (was 5/9, 8/9), strict 1/6 first, 5/6 final (was 3/6, 6/6); `gpt-6-luna` ordinary 3/9 first, 8/9 final (was 3/9, 8/9), strict 3/6 first, 5/6 final (was 3/6, 5/6). `compare.ts` listed 5 first-pass falls (3 Anthropic, 2 OpenAI), all carried to Task 11. Generated `060-agent-eval.md` removed, not committed; raw transcripts stay local in git-ignored `evidence/agent-eval/`.
    - **Evidence scan:** confirmed no keys, tokens, prompts, answers or email addresses in any committed evidence file.
    - **Checks:** `check:static`, `acceptance-script.test.ts` (12/12, covering `026`–`059`), `docs-links` and `docs-wording` pass.

- [x] Task 10: Publish `0.6.0-rc.1` under `next` and verify it from the registry
  - Acceptance Criteria:
    - Functional:
      - One commit sets all four packages to `0.6.0-rc.1` with companions on `~0.6.0-0`, so the starter can no longer be installed beside a core without `structureCss`. The same commit generates the four `0.6.0*.json` baselines from a fresh build, adds four empty `register-0.6.1*.json`, and moves the API gate to them.
      - `release:versions --tag v0.6.0-rc.1` and `release:gate` pass. With the owner's go the commit is pushed, and **its CI run is green before the tag is pushed**.
      - **Same source as measured.** Before the tag, `git diff --stat <commit measured in Tasks 8 and 9> <commit to tag> -- src schemas conformance scripts bench 'packages/*/src' ':!**/__tests__/**' ':!scripts/release'` prints nothing, and the output goes into the release record. If it names a file, Tasks 8 and 9 run again first.
      - With the owner's go, the tag is set on the commit whose CI run passed and pushed, and the owner approves the `release` environment. The workflow publishes all four packages under `next`, with provenance. `latest` stays `0.5.0`.
      - Checked from the registry in a fresh directory. The core's archive took about 10 minutes to appear last time.
        - the archive gate per package;
        - the installed API against the baselines;
        - `surface.bundle.js` imports with no other package;
        - `liveframe check` from the installed package on the 0.5.0 fixture;
        - the getting-started guide and the demo with `--registry`;
        - `npm audit signatures --include-attestations`;
        - `npm view <package> dist-tags`.
    - Performance: n/a.
    - Code Quality: only CI publishes.
    - Security: each provenance statement names this repository, `publish.yml`, the tag and its commit.
  - Approach:
    - Skills to Use:
      - `liveframe-execution`, `verify-and-stop`.
    - Library Documentation to Check Before Implementation:
      - npm trusted publishing, again on the day, against the pinned npm 12.2.1.
    - Documentation Reviewed:
      - Plan 056 Task 9 and its notes; `plans/evidence/056-release-candidate.md`; `.github/workflows/publish.yml`; commit `a63ebc9` (the files a candidate changes).
      - No package is new, so no name or publisher has to be set up. The 0.5.0 run proved both permissions on 2026-12-22.
    - Options Considered:
      - Go straight to `0.6.0` — rejected: the candidate is the only test of the registry path, and a publish cannot be undone.
      - Generate the baselines after the final tag — rejected: the API could drift first.
    - Chosen Approach:
      - The candidate pattern of 0.5.0, with a green CI run required before the tag.
    - API Notes and Examples:
      ```sh
      bun run build && bun scripts/release/api-surface.ts . --out scripts/release/api/0.6.0.json --from "v0.6.0-rc.1 checkout"
      git push origin main                                                     # owner's go; wait for CI
      gh run list --workflow ci.yml --commit <sha> --json conclusion,headSha   # must be success
      git tag v0.6.0-rc.1 <sha> && git push origin v0.6.0-rc.1                 # owner's go; the commit CI passed on
      ```
    - Files to Create/Edit:
      - `package.json`, `packages/*/package.json`, `packages/*/README.md:5`, `bun.lock`, `src/__tests__/workspace.test.ts:49`.
      - `scripts/release/api/0.6.0*.json`, `register-0.6.1*.json` (new); `src/__tests__/api-stability.test.ts`; `docs/compatibility.md` § The 0.6.0 gate.
      - `plans/evidence/060-release-candidate.md` (new).
  - Test Cases to Write:
    - `baseline_0_6_0_matches_the_checkout_through_the_0_6_1_register`, one per package: fails on an unregistered change.
    - `register_0_6_1_holds_only_additive_entries`.
    - Task 5's tests become comparisons between the two baselines and keep their names.
  - Notes (executed 2026-12-27/28):
    - **Candidate commit `2d78de8`** (prepared before this completion pass): all four packages at `0.6.0-rc.1` with companions on `~0.6.0-0`, four `0.6.0*.json` baselines from the bump checkout, four empty `register-0.6.1*.json` registers, and the API gate moved to them (Task 5's tests became baseline-to-baseline comparisons and kept their names). Local `release:versions --tag v0.6.0-rc.1`, `release:gate`, `check:static` and the API/workspace/docs/schema suites passed. Shipped-source diff vs `f7f14ed` and `7204c69` was empty. Full record in [`060-release-candidate.md`](evidence/060-release-candidate.md).
    - **Owner go (word for word):** "go" to push `main` (`d780377..2d78de8`); "go" to push tag `v0.6.0-rc.1` on `2d78de8`; "approved" for the protected `release` environment deployment.
    - **CI green before tag:** run [`52121606732`](https://github.com/ashiqrniloy/liveframe/actions/runs/52121606732). Attempt 1 failed once in `Tests (firefox, 1/4)`: `starter_passes_dom_renderer_browser_suite_inside_lf_surface_in_shadow_mode (firefox) > focus_scroll_and_local_state_survive_revisions` (`Scroll offset lost: expected 32, received 31, revision 3`). Passed twice alone locally at load 83–91 and 78–87 (33.73 s, 24.30 s): recorded as load-only, no code changed. Attempt 2 (`--failed` rerun) passed all 15/15 jobs.
    - **Publish run [`52129596410`](https://github.com/ashiqrniloy/liveframe/actions/runs/52129596410) passed:** `bun run check` 3,551 pass, 6 skip, 0 fail (3,557 tests, 265 files, 3,128.56 s); archive gates 17/2/2/3 steps; peer floors React 232, Playwright 26, server 105, zero failures; `demo:test` 162 pass (83.36 s). All four published under `next` with GitHub Actions provenance (log indices 4599534768, 4599535794, 4599537012, 4599537997); `latest` stayed `0.5.0`.
    - **Registry verification (fresh directories):** `next` = `0.6.0-rc.1` and `latest` = `0.5.0` for all four; archive gates per package passed (17 steps 8.0 s, 2 steps 1.4 s, 2 steps 6.0 s, 3 steps 3.5 s); fresh `bun install` of the four exact `0.6.0-rc.1` versions gave zero API differences against the `0.6.0*.json` baselines; core-only consumer imported `dist/surface.bundle.js` with no other `@arnilo` package; installed `liveframe check` on `stored-0.5.0` reported 17 files, 0 failed, 1 skipped (migrate: "nothing to migrate"); `getting-started-test --registry` passed in 4.1 s; `demo-test --registry` 162 passed in 89.00 s; `npm audit signatures --include-attestations` gave `invalid: []`, `missing: []` with two bundles per package; every SLSA statement names this repository, `.github/workflows/publish.yml`, `refs/tags/v0.6.0-rc.1` and commit `2d78de8525be02cfbe16a4b46d8fd2524aa8044e`.
    - **Process note:** a status-polling command used a wrong `gh` JSON field (`currentAttempt`) and looped after the run had already completed; no test, gate or publication was affected.

- [x] Task 11: Review readiness with the owner, publish `0.6.0` and verify it
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/060-release-readiness-review.md` lists each item as `fixed` with proof, `declined` with its decision, or `deferred` with the owner's approval. It covers:
        - Task 1's answers and both fixes;
        - each finding of plans 058 and 059, and each open P1 in the backlog, with settled entries closed by an **added** status line (`plans/backlog.md:1300` needs one). No existing line is rewritten: acceptance maps quote some;
        - Tasks 6, 8, 9 and 10, the evaluation's falls included;
        - a first pass over the twelve impact areas for Tasks 2–7, so a defect in them is found before the release and not after;
        - the four laws.
      - The owner answers go or no-go, recorded word for word.
      - After the go, one commit sets `0.6.0` and `~0.6.0`, dates the changelog, and removes "unreleased" from the 0.6 pages. It updates `README.md:245` and `SECURITY.md:5`, with the acceptance-map lines that quote them (`042-acceptance-map.json:936,941`, `049-acceptance-map.json:5216,5217`).
      - On that commit `bun run check`, `release:gate`, peer floors, `demo:test` and the replay pass, and its CI run is green. Then the tag is pushed and CI publishes under `latest` and moves `next`.
      - **Same source as measured.** Task 10's check on the measured source holds for this commit too: `git diff --stat <commit measured in Tasks 8 and 9> <commit to tag> -- src schemas conformance scripts bench 'packages/*/src' ':!**/__tests__/**' ':!scripts/release'` prints nothing.
      - Task 10's registry checks are repeated into `plans/evidence/060-release.md`. `roadmap.md` §3 and `plans/README.md` record 0.6.0 as published, and `roadmap.md:141` no longer says that no 0.6.0 is planned.
    - Performance: cites Task 8.
    - Code Quality: only CI publishes. Baselines change only if a declaration did.
    - Security: provenance checked for each package.
  - Approach:
    - Skills to Use:
      - `liveframe-execution`, `verify-and-stop`, `create-decision-log` (the go and any deferral).
    - Library Documentation to Check Before Implementation:
      - none beyond Task 10.
    - Documentation Reviewed:
      - `plans/evidence/056-release-readiness-review.md`, `056-release.md`; commits `caba035` (release) and `a818c25` (close-out).
    - Options Considered:
      - Keep the impact sweep only for Task 12 — rejected: a defect found there would already be published.
    - Chosen Approach:
      - The 0.5.0 pattern, with the early sweep and the green CI run added.
    - API Notes and Examples:
      ```sh
      git tag v0.6.0 <sha> && git push origin v0.6.0      # owner's go; the commit CI passed on
      ```
    - Files to Create/Edit:
      - `plans/evidence/060-release-readiness-review.md`, `060-release.md`; `decision-logs/<date>-go-on-0-6-0.md`.
      - `package.json`, `packages/*/package.json`, `packages/*/README.md`, `bun.lock`, `src/__tests__/workspace.test.ts:49`, `CHANGELOG.md`, `README.md`, `SECURITY.md`, `docs/compatibility.md`, `docs/migration-0.6.md`, `docs/adopters-0.6.md`, the two acceptance maps.
      - `roadmap.md`, `plans/README.md`, `plans/backlog.md`.
  - Test Cases to Write:
    - n/a — release verification; the tests of Tasks 5–10 run again.
  - Notes (executed 2026-12-28):
    - **Owner go (word for word):** "owner readiness has been confirmed. your job is to publish and verify. update the plan once done". The answer and every deferral past 0.6.0 (F7 and the update half, the five agent-evaluation falls, the demo-dialog P1) are recorded in [decision-logs/2026-12-28-0401-go-on-0-6-0.md](../decision-logs/2026-12-28-0401-go-on-0-6-0.md); the [readiness review](evidence/060-release-readiness-review.md) marks each item fixed, declined with its decision, or deferred with that approval, and the settled backlog P1s carry added closing status lines with no existing line rewritten.
    - **Release commit `ec36e10`** (`Plan 060 T11: Prepare the 0.6.0 release`): all four packages at `0.6.0`, companions peering `~0.6.0`, `bun.lock`, companion READMEs, `CHANGELOG.md` dated 2026-12-28 with "unreleased" removed from the 0.6 pages, `README.md`/`SECURITY.md` at 0.6.0/0.6.x, and the `042`/`049` acceptance-map needles moved. No declaration changed, so the `0.6.0*.json` baselines and `register-0.6.1*.json` registers are unchanged. Same source as measured: `git diff --stat f7f14ed ec36e10` and `git diff --stat 7204c69 ec36e10` over the shipped paths print nothing. Local `check:static`, `release:versions --tag v0.6.0`, corpus replay (5 tags, 0 exceptions), `release:gate` and 83 targeted tests passed.
    - **CI green before the tag** ([run 52178472265](https://github.com/ashiqrniloy/liveframe/actions/runs/52178472265), attempt 3): attempt 1 failed `check` in `bench/template.bench.ts` (RSS `fanOut16` 1,048,576 bytes against 1 MiB) and the known Firefox scroll case (`expected 32, received 31, revision 3`, load-only as in Task 10); attempt 2 (`--failed`) was green there but failed `check` on the template CPU row (27.46 vs 25 ns/step). The template stage alone passed twice (22.86 and 19.91 ns/step; the same source passed the full `check` in Task 8, on the quiet host and in the `0.6.0-rc.1` publish run), recorded as load-only hosted-runner variance with no code or budget change. Attempt 3 passed all 15/15 jobs.
    - **Publish and registry verification ([060-release.md](evidence/060-release.md)).** Tag `v0.6.0` on `ec36e10` pushed with the owner's go; the protected `release` deployment was approved under that go and [Publish run 52247976879](https://github.com/ashiqrniloy/liveframe/actions/runs/52247976879) passed (`bun run check` 3,551 pass, 6 skip, 0 fail; corpus replay, bundled audit, SBOM and archive gates 17/2/2/3 passed; peer floors React 232, Playwright 26, server 105; demo 162 pass). All four published under `latest` with provenance and `next` moved to `0.6.0`. From the registry: dist-tags `latest`/`next` `0.6.0` for all four, archive gates pass, fresh-consumer API comparisons show zero differences, core-only `surface.bundle.js` imports (46 exports), installed `liveframe check` on `stored-0.5.0` reports 17 files/0 failed/1 skipped (migrate: "nothing to migrate"), getting-started `--registry` passes in 4.5 s, demo `--registry` passes 162, `npm audit signatures` reports `invalid: []`, `missing: []` with two bundles each, and every SLSA statement names this repository, `publish.yml`, `refs/tags/v0.6.0` and commit `ec36e10`.
    - **Close-out.** `roadmap.md` §3 records 0.6.0 as published and its 2026-12-05 bullet no longer says no 0.6.0 is planned; `plans/README.md` records the publish. Task 12 remains the release-level impact analysis.

- [ ] Task 12: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional:
      - The twelve impact areas are swept against 0.6.0 as published (plans 058–060, the four archives, the outsider documents) and recorded in `plans/evidence/060-impact-analysis.md`, each filled or `None — <reason>`.
      - The findings go to the owner in one table with a recommended disposition. `execute` findings become tasks above this one; `backlog` findings go to `plans/backlog.md` and Further Actions.
      - It tells the owner that 0.5.0 and 0.6.0 are two minors in a row without a break to a stored format, which is one of the criteria for 1.0 (`docs/compatibility.md:43`).
    - Performance: each budget and gated row this plan touched is listed with its figure.
    - Code Quality: findings cite `file:line`.
    - Security: the four laws are reviewed for the memory cap, the style projection and the surfaces of 058 and 059, each with the test that holds it.
  - Approach:
    - Skills to Use:
      - `create-plan` — the final task and the backlog handoff.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `create-plan`'s `references/liveframe.md` §5; `plans/evidence/056-impact-analysis.md`.
    - Options Considered:
      - none beyond the standard sweep.
    - Chosen Approach:
      - One sweep after the release, on top of the one in Task 11.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `plans/evidence/060-impact-analysis.md`; `plans/backlog.md`; `roadmap.md`; `plans/README.md`; this plan's last two sections.
  - Test Cases to Write:
    - none new.

## Verification (whole plan)

- `timeout 5400 bun run check` (it took 63 minutes on the loaded workstation)
- `timeout 120 bun run release:versions`, then `timeout 120 bun scripts/release/versions.ts --tag v0.6.0`
- `timeout 300 bun --conditions liveframe:source scripts/release/corpus-replay.ts --from v0.2.3`
- `timeout 900 bun run release:gate`; `timeout 2400 bun scripts/release/peer-floors.ts`
- `timeout 900 bun run demo:test`; `timeout 900 bun run guide:test`
- `timeout 60 bun audit --audit-level=high`
- The CI run on each tagged commit, WebKit, Firefox, macOS and Windows included
- The `bench.yml` record and A/B run of Task 8
- `timeout 900 bun scripts/getting-started-test.ts --registry`; `timeout 900 bun scripts/demo-test.ts --registry`
- `npm view <package> dist-tags` for each of the four packages

## Compromises Made

- To be filled after tasks are completed and tests pass.

## Further Actions

- To be filled after task completion with improvements, rationale, and priority.
