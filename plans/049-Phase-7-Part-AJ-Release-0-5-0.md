# Phase 7 Part AJ: Release 0.5.0

Depends on: plans [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md)–[048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md) complete (the 0.5.0 scope decision, the `0.4.1*.json` baselines and `register-0.5.0*.json` come from plan 043). Followed by plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md). Source: [`requests/synapta-0.4.0-requests.md`](requests/synapta-0.4.0-requests.md) LF-41 and four backlog items it raises: "Re-run the full benchmark suite on a quiet host", "Gate the remaining request-time pipeline budgets in `bench/host.bench.ts`", G29 in "Later-phase gaps from the Phase 0 reports", and "Run the new packages on macOS and Windows".

**Amended 2026-12-05** ([decision](../decision-logs/2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md)). The owner halted the 0.5.0 release. Plans 050–055 and 057 now ship in 0.5.0 too, and plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md) releases it. This plan ends with its Task 14 impact analysis. Tasks 12 and 13 moved to plan 056. The candidate bump was reverted: the packages stay at `0.4.1`, and the gate compares the checkout against the `0.4.1*.json` baselines through `register-0.5.0*.json`. The objectives and outcomes below that name the candidate, the publish or the `0.5.0*.json` baselines are plan 056's.

## Objectives

- Decide, with the owner, a benchmark gate rule that can pass, and which budgets CI enforces.
- Run every bench stage independently and make a missed budget fail CI.
- Gate the request-time pipeline rows that `bench/host.bench.ts` measures but does not enforce.
- Add benches at the sizes an adopter runs: a tree at the 5,000-node cap, a burst of patches and a full re-sort, twelve surfaces on one page, 1,000 viewers of one placement, a store with simulated latency, a stream end to end and a production hydration. Each has a budget.
- Run the companion packages on macOS and Windows, then claim the platforms or document what fails.
- Run the native forced-colours and assistive-technology audit (G29), or record the owner's decision not to.
- Document 0.5.0, prove every acceptance criterion of plans 043–048, record one clean benchmark pass, run the agent acceptance test, publish `0.5.0-rc.1` under `next`, then `0.5.0` under `latest`, and verify both from the registry.

## Expected Outcome

- `decision-logs/<date>-benchmark-gate-rule-and-0-5-0-release-gates.md` records the gate rule, the CI enforcement, the G29 disposition and the platform claim, approved by the owner.
- `bun run bench` runs every stage and reports each exit code. CI's bench step has no `continue-on-error` for the budgets the decision makes enforceable.
- `bench/host.bench.ts` gates every row that `plans/evidence/034-baseline.md` budgets.
- `bench/scale.bench.ts` and `bench/page.bench.ts` exist, are stages of `bun run bench`, and carry owner-confirmed budgets recorded in `plans/evidence/049-scale-baseline.md`.
- `plans/evidence/049-bench.md` is one clean pass under the decided rule. The backlog entry "Re-run the full benchmark suite on a quiet host" is closed, or stays open under a new owner decision log.
- CI has a macOS job and a Windows job for the three companion packages; the READMEs claim what passed.
- `plans/evidence/049-g29-audit.md` holds filled results, or the decision log says who owns the gap.
- `CHANGELOG.md` § 0.5.0, `docs/compatibility.md` § 0.5.0, `docs/migration-0.5.md` and `docs/adopters-0.5.md` are complete.
- `plans/evidence/049-acceptance.md` lists every acceptance bullet of plans 043–048 with its proof.
- All four packages are on npm at `0.5.0` with provenance; `latest` and `next` point at `0.5.0`; `scripts/release/api/` holds the `0.5.0*.json` baselines and empty `register-0.5.1*.json` files.

This plan implements the release step of roadmap Phase 7's 0.5.0 and the benchmark request LF-41. It changes no format, export or spec meaning: benches, CI and documents only. A defect that a bench or an acceptance row finds reopens the owning plan's task, or becomes a numbered follow-up here before the release candidate. Not shipped here: the shared render cache (LF-29) and the runner throughput work (LF-32), which are plan 050; this plan records their baselines. Spec sections touched: none in meaning; §13 (release automation and benchmarks) is the section the work serves. Publishing needs the owner's explicit go: Task 12 for the candidate and Task 13 for the release. Pushing `main` or a tag also needs the owner's go.

## Rules for every task

1. **A budget comes from a measurement.** A new budget is the measured figure under the decided rule plus stated headroom, confirmed by the owner in the task notes, as plan 034 Task 1 did. No existing threshold moves without a decision log.
2. **Wall-clock assertions stay out of `bun run check`** (plan 033 G1). Benches live in `bench/` and run through `bun run bench`.
3. **Realistic sizes first** (roadmap §1, "Budgets on realistic sizes"). The cap-size rows are stress rows with their own limits. They do not replace the 679-node rows.
4. **Benches read public exports.** A bench that needs an API from plans 043–048 uses it as shipped. If the shape differs from what this plan assumes, amend the task before it starts.
5. **No bench rewrites a tracked file.** A bench writes its record only to a path given with `--out` (backlog "Stop `bench/streaming.bench.ts` rewriting a tracked evidence file" shows the cost).

## Handoffs from sibling plans

The sixteen plans of this family were drafted in parallel from one request document. These are the points the other plans' surveys raised that bear on this one. Settle each before the task it names starts. Where a sibling plan has changed since, its file wins and this list is amended.

- **Run plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md)'s gates**: `scripts/release/corpus-replay.ts` with its exceptions file, and `liveframe check` on the demo host's and the guide's documents.
- **One migration heading for the starter catalog.** Plans 043 (`image.src`), [047](047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md) (parent kinds) and [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md) (icon set) share one decision made in plan 043 Task 1. **Decided 2026-11-24** ([decision](../decision-logs/2026-11-24-2209-release-0-5-0-scope.md)): `starter.ui@2` ships beside an unchanged `starter.ui@1`; the heading explains moving a design system, implementations and stored trees to `@2` when the adopter chooses.
- **Two behaviour-only breaks need regression evidence, not a register entry**: overlay responsive values following the surface (plan 048) and emits sent one at a time (plan [044](044-Phase-7-Part-AE-Intent-Boundary.md)).
- **The acceptance map covers** plan 044's `conformance-host.test.ts` and `demo_host_passes_host_suite`, plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md)'s `servedSuite` and two-process test, and plan 043's replay test.
- **Bench ownership.** Plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md) owns the end-to-end stream gate in `bench/stream-e2e.bench.ts` (plan [042](042-Phase-7-Part-AC-Release-0-4-1.md)'s `bench/stream-loop.bench.ts` stays as the 0.4.1 loop's record) and the hydration draw count, gated in every run of `bench/streaming.bench.ts`. Plan 045 adds three host rows. Plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) tightens Task 4's 1,000-viewer row and adds no second bench.
- **Plan 048's impact analysis (2026-12-03, [record](evidence/048-impact-analysis.md)) hands over three points.** Task 10 records plan 048's rows on the decided host: `bench/validator.bench.ts` (`icons.*`, and the absolute `agent-home` and `bindings` gates that missed on its base `f8226cc` and head alike at load 7–19), `bench/css.bench.ts` (`browserSwitch.*`, including `starterDensity`, whose maxima rose in two of three loaded head runs and matched the base in the quietest), `bench/motion.bench.ts` (the `keyframe*` rows) and `bench/dom.bench.ts` (`overlay.*`). Task 8's `docs/security.md` review covers plan 048's additions: gradients and named motions as role-only, generated CSS, the declared icon set, announcements as bounded text that is never an intent, the overlay helpers (dismissal never emits), and the strict-CSP finding that only server-rendered `style` attributes need `style-src-attr 'unsafe-inline'`. `starter.ui@1` gained additive props in plan 048 Task 5 (the pinned column), so describe it as keeping every prop type, not as unchanged.
- **Plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md) reuses** this plan's gate rule, its independent stage runner, the `declined` acceptance status, `plans/evidence/049-acceptance.md` and the `0.5.0*.json` baselines. Keep those names.

## Tasks

- [x] Task 1: Decide the benchmark gate rule and the 0.5.0 release gates (LF-41; backlog "Re-run the full benchmark suite on a quiet host")
  - Acceptance Criteria:
    - Functional:
      - A decision log, approved by the owner, records:
        1. **The gate rule.** One of the options below, or the owner's own. The rule must be one that a named host can pass: the log names the host and why the rule fits it.
        2. **CI enforcement.** Which budget classes fail CI on every push, and which are judged only in the recorded release run.
        3. **G29.** The owner runs the audit (machine, OS, browser and assistive technology named), names someone who will, or declines it again. A decline names who owns the gap.
        4. **Platforms.** Whether a failing macOS or Windows job blocks the release, or is documented as a limitation.
        5. **Open items.** Any LF item of plans 043–048 that was declined or moved, with its decision log, so Task 9 and Task 13 do not count it as missing.
      - The proposal put to the owner for item 1 is the two-class rule: budgets on process CPU time or on a count are enforced everywhere; budgets on wall time or on a thin ratio are enforced only when the other processes on the host use less than a stated number of cores during the stage.
      - `plans/backlog.md` gets a status line on each of the four entries this plan carries, naming this plan.
    - Performance: n/a — decision. The log restates that no budget is relaxed by the rule change.
    - Code Quality: one decision log. It supersedes the quiet definition of `decision-logs/2026-11-09-2106-close-plan-032-task-3-on-partial-quiet-host-proof.md` only if the owner changes it, and says so.
    - Security: n/a — no runtime path. A bench gate that can pass is what protects the validation budget of law 2 from silent regression.
  - Approach:
    - Skills to Use:
      - `create-decision-log` — a gate rule and a release gate are project decisions that need explicit approval.
      - `liveframe-execution` — authority order and the roadmap's state rules.
    - Library Documentation to Check Before Implementation:
      - none. Read `scripts/bench-quiet.ts:1-22` (the rule and exit codes) and `:118-165` (per-stage CPU and the `foreign` figure).
    - Documentation Reviewed:
      - `plans/evidence/040-bench-attempt-best.md`: three attempts; peak whole-host CPU 53.6%; the validator stage read 1.520 and 1.751 µs/node against 1.5 at 13.1% host CPU. `plans/evidence/040-bench-task-8-rerun.md`: all 15 stages exit 0, peak 29.3%.
      - `decision-logs/2026-11-09-2106-close-plan-032-task-3-on-partial-quiet-host-proof.md`: on the 16-CPU host one stage uses about 7.5% and the idle desktop about 3%, so the 10% rule leaves almost no margin. The alternative "quiet as host CPU excluding the benchmark" was offered and not chosen.
      - `decision-logs/2026-11-21-2218-close-plan-040-task-5-on-partial-benchmark-evidence.md` and `decision-logs/2026-11-22-0347-go-on-0-4-0.md`: 28 acceptance rows of plan 040 are still pending.
      - `.github/workflows/ci.yml:58-60`: `bun run bench` runs with `continue-on-error: true`, so no budget fails CI today.
      - `bench/metrics.ts:22-35`: `timed()` already returns process CPU time, and `budget()` throws unless `--json` is given.
    - Options Considered:
      - Keep the 10% whole-host rule and wait for an idle host — rejected as the proposal: it has not passed in three releases, and on a 4-CPU CI runner one bench thread alone is 25% of the host, so it can never pass there.
      - Quiet means other processes' CPU below a threshold, the benchmark excluded — part of the proposal, for wall-clock rows only. `bench-quiet.ts` already measures it as "Other processes (cores)".
      - Gate everything on paired ratios against the last tag with `bench/ab.ts` — rejected as the only rule: its control was unusable at load 6–28 (backlog "Let `bench/ab.ts` decide 2% on a host that is never idle"), and an absolute budget is what an adopter plans on.
      - A dedicated bare-metal runner — left to the owner: it costs money and upkeep, and the two-class rule does not need it.
    - Chosen Approach:
      - Put the two-class rule to the owner with the evidence above, and write the tasks below to that rule. If the decision differs, amend Tasks 2, 3 and 10 before they start.
    - API Notes and Examples:
      ```sh
      bun scripts/bench-quiet.ts --max-foreign 1.0 --out plans/evidence/049-bench.md   # Task 2's flag; 1.0 core decided in the notes below
      ```
    - Files to Create/Edit:
      - `decision-logs/<date>-benchmark-gate-rule-and-0-5-0-release-gates.md`: new, after approval.
      - `plans/backlog.md`: status lines on the four carried entries.
      - This plan: amended tasks if the decision differs (tentative).
  - Test Cases to Write:
    - n/a — decision task.
  - Notes (executed 2026-12-03):
    - [Decision log](../decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md), approved by the owner on 2026-12-03 through four explicit choices:
      1. **Gate rule.** Two-class. `cpu` and `count` budgets are always enforced. `wall` and `ratio` budgets are enforced only in a stage where processes outside the stage's own process tree used ≤ 1.0 core; browsers and other children count as the stage's own. The host is the owner's workstation: Ryzen 9 PRO 7940HS, 16 logical CPUs, Linux. A non-qualifying stage is re-run on its own, up to three times. A miss on a qualifying run is final. A clean pass is one qualifying exit-0 run per stage. The rule supersedes the 10% whole-host definition of the plan 032 log, and it also defines the "clean quiet-host benchmark pass" in the 0.5.0 scope decision's 1.0 criteria. No budget is relaxed.
      2. **CI.** `cpu` and `count` budgets fail CI on every push. `wall` and `ratio` budgets are judged only in Task 10's recorded run. Task 2 first checks one CI run. A `cpu` budget that misses only because of CI hardware is reported, not loosened, and becomes release-run-only.
      3. **G29.** Declined again for 0.5.0. The owner wrote: "For now, ignore windows. Record for later support". The owner owns the gap. The backlog entry stays open at P2, and the gap is a known limitation in `CHANGELOG.md` 0.5.0.
      4. **Platforms.** A red macOS or Windows job does not block the release. It is documented as a known limitation, and only green platforms are claimed.
      5. **Open items.** No whole LF item of plans 043–048 was declined or moved. Two parts are excluded by decision: LF-36's 1.5× bound (moved to plan 050, decision 2026-11-29) and LF-43's "larger events" (declined, decision 2026-11-30, option 7).
    - The 0.5-core draft threshold was dropped because the idle desktop alone uses 0.4–0.5 cores.
    - Finding for Task 2: the browser stages (`css`, `dom`, `motion`) read 1.2–3.3 "other process" cores in both plan 040 records, while the other stages read 0.35–1.9. This is consistent with `proc.resourceUsage()` not counting the stage's Chromium processes. Unconfirmed: Task 2 must measure the whole process tree, or no browser stage can qualify.
    - Finding for Task 2: some gates bypass `budget()`. `bench/starter-content.bench.ts`, `css-csp.bench.ts`, `format-install.bench.ts` and `stream-loop.bench.ts` call none, but contain `assert` or `throw` gates. Four bench files are not in the `bench` script: `authoring`, `css-csp`, `format-install` and `store-load`. The task text named only two.
    - `plans/backlog.md`: status lines dated 2026-12-03 on the four carried entries ("Re-run the full benchmark suite on a quiet host", "Gate the remaining request-time pipeline budgets", G29, "Run the new packages on macOS and Windows").
    - Tasks 2, 7 and 10 amended below to the decided rule.

- [x] Task 2: Run every bench stage independently and let CI enforce the budgets (LF-41)
  - Acceptance Criteria:
    - Functional:
      - `bun run bench` runs every stage even when an earlier one fails, prints one line per stage with its exit code, and exits non-zero if any stage did. Today the `&&` chain in `package.json:179` stops at the first failure.
      - `budget()` takes a class. Under the two-class rule a `cpu` or `count` budget always throws when missed. A `wall` or `ratio` budget throws only when the stage is told the host qualifies; otherwise it prints the figure and a `not enforced` line.
      - `scripts/bench-quiet.ts` reads its stage list from the same source as `bun run bench`, applies Task 1's rule, and keeps its four exit codes. Its record header no longer says "Plan 032 Task 3". Under Task 1's decision:
        - `--max-cpu` is replaced by `--max-foreign 1.0`, in cores.
        - "Other processes" excludes the stage's whole process tree, including the browsers it launches, not only the direct child's `resourceUsage()`.
        - A non-qualifying stage is re-run on its own, up to three times.
        - A missed budget on a qualifying run is final.
      - Every existing `budget(` call is classified (about 60 calls in 14 files). The class of each is listed in `plans/evidence/049-scale-baseline.md`. So are the timing gates written as bare `assert` or `throw` (for example in `starter-content`, `css-csp`, `format-install` and `stream-loop`): each becomes a classified `budget()`, or is recorded as a correctness check that is not a budget.
      - `bench/store-load.bench.ts`, `bench/format-install.bench.ts`, `bench/authoring.bench.ts` and `bench/css-csp.bench.ts` are not in the `bench` script today. Each is added as a stage or deleted, with the reason in the task notes.
      - CI's bench step drops `continue-on-error` and enforces `cpu` and `count`, never `wall` or `ratio`. Before it drops the flag, one CI run checks the `cpu` budgets. A `cpu` budget that misses only on CI hardware is reported to the owner, not loosened, and is marked release-run-only in the notes. LF-41 acceptance: CI fails on a regression of any budget the decision makes enforceable; the rest fail the recorded release run of Task 10.
    - Performance: the harness adds no work inside a timed region. The stage list and total run time are recorded before and after.
    - Code Quality: one stage list (an array in `scripts/bench.ts`), read by the runner and by `bench-quiet.ts`. No second budget helper.
    - Security: n/a — bench tooling. No law test is weakened: `bun run check` is unchanged.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — Bun is the only tool runner; benches stay out of `bun run check`.
      - `safe-refactor` — the classification changes no measured figure.
    - Library Documentation to Check Before Implementation:
      - GitHub Actions (`continue-on-error`, step exit status): the executor's first step, with `find-docs`; pin the answer in the notes. Not looked up while drafting.
    - Documentation Reviewed:
      - `package.json:179` (the chain); `scripts/bench-quiet.ts:66-73` (stages parsed from the `bench` script by splitting on `&&`); `bench/metrics.ts:32-35`.
      - Backlog "Decide the validator gate's headroom and run bench stages independently": `core-queue.full` reads 1.47–1.62 µs/node against 1.5 on unchanged code. This task delivers its second half. Its first half (the headroom) is a threshold and stays the owner's, raised at Task 1 if they wish.
    - Options Considered:
      - Replace `&&` with `;` in the script — rejected: the exit status is then the last stage's only.
      - Convert every wall budget to a CPU budget — rejected: browser frame times and `µs/node` medians are wall figures by nature, and a silent conversion would change what a published budget means.
    - Chosen Approach:
      - A small runner script and a class argument on `budget()`. Classes are declared at the call site, so a reader sees which rule protects a figure.
    - API Notes and Examples:
      ```ts
      // bench/metrics.ts
      export type BudgetClass = "cpu" | "count" | "wall" | "ratio";
      export function budget(ok: boolean, message: string, kind: BudgetClass = "wall"): void;
      // enforced when kind is cpu or count, or when LIVEFRAME_BENCH_ENFORCE_WALL=1 (set by bench-quiet.ts for a qualifying stage)
      ```
    - Files to Create/Edit:
      - `scripts/bench.ts`: new; the stage list and the independent runner.
      - `package.json`: `bench` becomes `bun scripts/bench.ts`.
      - `bench/metrics.ts`: the class argument.
      - `bench/*.bench.ts`: classify each `budget(` call.
      - `scripts/bench-quiet.ts`: shared stage list, Task 1's rule, a neutral header.
      - `.github/workflows/ci.yml`: the bench step.
      - `src/__tests__/bench-harness.test.ts`: new.
      - `plans/evidence/049-scale-baseline.md`: new; the class table.
      - `plans/backlog.md`: a status line on "Decide the validator gate's headroom and run bench stages independently".
  - Test Cases to Write:
    - `bench_runner_runs_every_stage_after_a_failure`: two fixture stages, the first exits 1; fails if the second does not run or the exit status is 0.
    - `cpu_and_count_budgets_always_throw`: fails if a missed `cpu` budget is only printed.
    - `wall_budgets_are_reported_unless_the_host_qualifies`: fails if a missed `wall` budget throws without the flag, or does not throw with it.
    - `every_bench_file_is_a_stage_or_listed_as_excluded`: reads `bench/*.bench.ts` against the stage list; fails when a new bench file is not run.
  - Notes (executed 2026-12-03):
    - **Runner.** `scripts/bench.ts` holds the one stage list (`stages`, plus `excluded` with reasons) and the runner. `bun run bench` is now `bun scripts/bench.ts [--only a,b]`. It runs each stage in its own process, prints `ok`/`FAIL`, the exit code and the seconds for each stage, and exits 1 if any stage failed. An unknown `--only` name is refused.
    - **Budget classes.** `budget(ok, message, kind)` in `bench/metrics.ts` takes a required `BudgetClass`, `"cpu" | "count" | "wall" | "ratio"`. The plan's sketch had a default of `"wall"`; making the class required means the typechecker rejects an unclassified budget. `cpu` and `count` misses always throw. `wall` and `ratio` misses throw only under `LIVEFRAME_BENCH_ENFORCE_WALL=1`; otherwise they print `budget missed (<class>, not enforced): …`. Every miss first prints `budget missed (<class>)`, which `bench-quiet.ts` parses. `--json` (`bench/ab.ts`) still only reports.
    - **Classification.** 79 `budget()` calls in 18 files: 26 `cpu`, 9 `count`, 31 `wall`, 13 `ratio`. The table and the rules are in [`plans/evidence/049-scale-baseline.md`](evidence/049-scale-baseline.md). Eight timing gates that bypassed `budget()` are now classified budgets: five in `validator` and `render` through a `failed` flag, and the `store-load` one-verification `throw`. Each remaining `assert` or `throw` is a correctness check. `starter-content`, `stream-loop` and `format-install` record figures and gate none. No measurement changed.
    - **The four unlisted bench files.** `store-load` (verified-cache reuse; its check is now a `count` budget), `format-install` (install-validator medians, recorded) and `authoring` (RSS growth on a refused 9 MiB draft, `count`) are stages, appended after the existing 18 so those keep their order. Together they add about 11 s. `css-csp` is excluded: it is plan 048 Task 12's evaluation prototype, gates nothing and drives three browsers.
    - **`scripts/bench-quiet.ts`** now applies Task 1's rule:
      - It reads `stages` from `scripts/bench.ts` and has a neutral `# Benchmark record` header.
      - `--max-foreign 1.0` (cores) replaces `--max-cpu`, and `--retries 3` is added.
      - Each stage runs with `LIVEFRAME_BENCH_ENFORCE_WALL=1`. "Other cores" is host busy time minus the CPU of the stage's whole process tree, browsers included. The tree is read from `/proc/<pid>/stat` every 250 ms; it is no longer the direct child's `resourceUsage()`.
      - A qualifying run is final. A run that does not qualify is repeated, up to three times, unless it failed for a reason load cannot cause: a `cpu` or `count` miss, or a correctness check (`verdict()`, tested).
      - The four exit codes keep their meaning: 0 clean, 1 failed, 2 host never qualified, 3 some stage never qualified.
      - Smoke runs on 2026-12-03 at about 8.7 busy cores: the default limit exits 2 ("8.67 cores busy, needs ≤ 1"). With `--max-foreign 64`, `css` qualified, and its `wall` miss (starter switch 16.80 ms against 16.67 ms) was a final fail. The browser stage read 8.69 other cores, the same as the host's background load. This confirms Task 1's finding that the old figure left out the stage's Chromium processes.
    - **CI.** The bench step is renamed "Bench (cpu and count budgets enforced)" and has no `continue-on-error`. GitHub Actions docs (Context7 `/websites/github_en_actions`, `jobs.<job_id>.steps[*].continue-on-error`): the flag "prevents a job from failing when a step fails", so without it a non-zero exit fails the job.
    - **Not done: the CI run of the `cpu` budgets.** It needs a push, and pushing needs the owner's go. Until a CI run checks them, the `cpu` budgets' behaviour on CI hardware is unconfirmed. A `cpu` budget that misses only on CI is to be reported to the owner and marked release-run-only, not loosened.
    - **Finding: four `cpu` budgets miss on this host under the current load.** The first full `bun run bench` took 582 s at load average about 20, from the owner's other workloads (`rustfs`, `clay-server`, `msedge`, `openfga`, kube). All 21 stages ran, and four exited 1 on `cpu` budgets. The same four missed again in an `--only` re-run at load 18.7. Figures are in the evidence file:
      - `patched.accept4900`: 1.07–1.32 ms against < 1 ms; earlier 0.61 ms.
      - template worst operator: 29–34 ns/step against 25; earlier 9.4–9.8.
      - `renderPlacement` pipeline overhead: 0.205–0.230 ms against 0.2.
      - `verifyPackage` agent-home: 24.0 ms against 20; earlier 9.9–10.5.
    - What the A/B showed: `bench/ab.ts v0.4.1 bench/template.bench.ts --runs 3` read `v0.4.1` itself at 19.5 ns/step at this load, against 9.4 quiet. So most of the rise is load: SMT and clock sharing inflate CPU time too. Head/base was 1.14 [1.008, 1.436], inconclusive. These figures would also fail CI if a CI runner behaved like this host. Task 10's recorded run, or the CI check above, must settle whether any of the four is a regression; the owner decides any reclassification. No threshold was moved.
    - Stage list and run time before and after: before, 18 stages in a `&&` chain; after, 21 stages, 582 s on the loaded host. Details are in the evidence file.
    - Tests: `src/__tests__/bench-harness.test.ts` has the four named cases and three more: `bench_script_exits_non_zero_when_a_stage_fails` (refused `--only`, and the `bench` script), `a_run_that_does_not_qualify_is_retried_only_for_load_sensitive_misses` and `ci_enforces_the_bench_step`.
    - `plans/backlog.md`: status line on "Decide the validator gate's headroom and run bench stages independently". The second half is done; the headroom stays the owner's.
    - `bun run check` (2026-12-03, load about 20): build, gen check, typecheck, lint and format pass; 2,701 of 2,702 tests pass. The one failure, `stream_patch_matches_diff_trees_in_effect` (7.1 s), is a timeout under load in a file this task does not touch. Its file re-run alone passes 26/26.
    - Prerequisite fix: Task 1 replaced the line "Status: scheduled in [plan 049](…) as part of LF-41." in "Re-run the full benchmark suite on a quiet host". Plan 042's acceptance map quotes that line, so `acceptance_map_covers_every_bullet_of_plans_041_to_042` failed from Task 1's commit on. The line is restored above Task 1's dated status line, the same way the other three carried entries keep both.

- [x] Task 3: Gate the remaining request-time pipeline budgets (backlog "Gate the remaining request-time pipeline budgets in `bench/host.bench.ts`")
  - Acceptance Criteria:
    - Functional:
      - Each of the 20 rows budgeted in `plans/evidence/034-baseline.md` §4 has a `budget()` call in `bench/host.bench.ts`. Five have one today (`bench/host.bench.ts:561-574`); the other fifteen are emitted as metrics only (`:540-560`).
      - The budgets are the confirmed figures of that table, for example `code_render_verified_ms` ≤ 20, `code_skipped_ms` ≤ 8, `code_split_render_key_ms` ≤ 1, `code_split_runner_ms` ≤ 5. All are process CPU medians, so their class is `cpu`.
      - A row that fails on first run is not loosened. It is reported to the owner with the figure, and the owning plan's task is reopened or the budget is re-confirmed in the notes.
      - If plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md) (LF-30) changed the load path, the split rows still name the steps of spec §7.7 they measure.
    - Performance: this task is the gate. The bench's run time grows by no more than 10%.
    - Code Quality: the budgets sit next to the metrics they gate, in one table-driven loop; no figure is written twice.
    - Security: the validate-tree row (`code_split_validate_tree_ms`) is the host's law 2 check; gating it means a slower validator cannot ship unnoticed.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md` for the host pipeline.
      - `surgical-patch` — gates only; no measurement changes.
    - Library Documentation to Check Before Implementation:
      - none; read `bench/host.bench.ts:391-402` (`timeCode`, the median CPU sampler) and `:500-575`.
    - Documentation Reviewed:
      - `plans/evidence/034-baseline.md:47-79` (the 20 rows and their budgets); `plans/evidence/034-impact-analysis.md` F5; the backlog entry.
    - Options Considered:
      - Gate through `bench/ab.ts` ratios against `v0.4.1` — rejected: the table already holds owner-confirmed absolute CPU budgets.
    - Chosen Approach:
      - One `[metric, value, limit]` table that both records the metric and asserts the budget.
    - API Notes and Examples:
      ```ts
      for (const [name, value, limit] of rows) {
        metric(name, value);
        budget(value <= limit, `${name} ${value.toFixed(3)} ms exceeds the ${limit} ms budget`, "cpu");
      }
      ```
    - Files to Create/Edit:
      - `bench/host.bench.ts`: the table and the fifteen gates.
      - `plans/backlog.md`: close the entry with a pointer to the run.
  - Test Cases to Write:
    - `host_bench_gates_every_budgeted_row`: parses the metric keys of `plans/evidence/034-baseline.md` §4 and the bench's table; fails when a budgeted row has no gate.
  - Notes (executed 2026-12-03):
    - **Gates.** `bench/host.bench.ts` has one `pipelineRows` table of `[metric, value, limit]` for the 20 rows of `plans/evidence/034-baseline.md` §4, at the confirmed limits. It replaces the 20 `metric()` lines and the four single gates on `homeLoadVerified`, `homeFileLoadVerified`, `homeVerifyVerified` and `homeEquality`. All 20 rows are `cpu`. All metrics are recorded before the first gate, because a `cpu` miss throws and would otherwise hide the rows after it. No measurement changed. The fifth gate the plan counted, template `load <= 0.8`, is not a §4 row and stays as it was. So do the plan 045 gates (`reviveServed`, session render).
    - **Spec §7.7 naming.** Plan 045 added the revive and session rows beside the split, but it did not change what the split measures, so the §4 table still names the steps.
    - **Test.** `host_bench_gates_every_budgeted_row` in `src/__tests__/bench-harness.test.ts` reads each `code_*` key and bold `≤` limit from §4. It checks that the bench's table holds the same 20 pairs, in order, and that the loop gates them as `cpu`.
    - **First run: three rows miss under heavy load. Reported to the owner, not loosened.** `bun run bench --only host` took 85 s at load average 18.6. It exited 1 at the known pipeline-overhead miss of Task 2 (0.223 ms against 0.2) before the table. A `--json` run at load average 34.6 read every row:
      - `code_render_verified_ms` 25.17 ms against 20 (quiet record 6.6–7.1).
      - `code_split_runner_ms` 5.95 against 5 (quiet 2.1–2.3).
      - `code_load_verified_ms` 6.57 against 5, a row that was gated before this task (quiet 1.7–2.1).
      - `reviveServed`, which is not a §4 row, read 12.12 against 12.
      - The other 17 rows pass.
      - Every row read 2.5–4× its quiet figure. This matches Task 2's A/B finding that load inflates CPU time on this host, so a regression is unlikely. No owning task is reopened yet. The owner re-confirms these budgets, or Task 10's recorded run (or Task 2's CI check) shows a real miss and reopens the owning task. The full table is in [`plans/evidence/049-scale-baseline.md`](evidence/049-scale-baseline.md) § "Request-time pipeline gates".
    - **Run time.** The gates add no timed work: the stage runs the same samplers, plus 20 comparisons after them. The 10% limit holds by construction. Stage wall time was 85 s at load 18.6.
    - `plans/backlog.md`: "Gate the remaining request-time pipeline budgets in `bench/host.bench.ts`" is closed with a pointer to the run. The class table in the evidence file now shows the table-driven call.
    - `bun run check` (2026-12-03, load average 14–35): build, gen check, typecheck, lint and format pass. 2,679 of 2,697 tests pass. The 18 failures are in `src/__tests__/conformance-renderer-browser.test.tsx` (17) and `proof/tests/preview-browser.test.ts` (1). The first failure was a 30 s timeout, and after it every case read "Target page, context or browser has been closed". This task touches neither file. Re-run alone, the two files pass 46/46.

- [x] Task 4: Add the server-side benches at adopter scale (LF-41)
  - Acceptance Criteria:
    - Functional:
      - `bench/scale.bench.ts` is a stage. A generator builds deterministic trees of a requested node count from the proof catalog's queue rows, including one within 100 nodes of `DEFAULT_LIMITS.nodes` (`src/validate/tree.ts:30`). It measures and budgets:
        1. **A tree at the cap:** `validateTree`, `render()` and `renderKey` on the cap tree, in µs per node and in ms.
        2. **A burst of patches:** 200 one-row patches applied in sequence to the cap tree (`applyPatch`, and the incremental validation of plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md), LF-35), plus the patch bytes.
        3. **A full re-sort:** `diffTrees` between the cap tree and the same rows in reverse order, the patch's operation count and bytes, and `applyPatch` of it.
        4. **1,000 viewers of one placement:** `renderPlacement` for 1,000 viewer scopes with equal inputs, as total CPU and per viewer, and the retained heap per `Served` record.
        5. **A store with simulated latency:** a bench-local wrapper that delays every `Store` call by a fixed time and counts calls. It reports round trips and wall time for one placement and for a twelve-placement page, through the batch calls of plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md) (LF-30) where they exist (`Store.load`, `renderPlacements`). It also counts the `setState` path, which reads separately in two rounds because it brings its own state, and a `createSession` render over a `ServedStore` wrapped with the same delay, which pays one `get`, one revive (package read, validator compile, tree validation), the record's JSON copy and one `put`. The session row decides plan 045's Further Action "A host-owned revive cache": add the cache only if revive dominates that row.
      - Each row has a budget in `plans/evidence/049-scale-baseline.md`, set under rule 1 and confirmed by the owner. Round-trip counts are `count` budgets.
      - The 1,000-viewer row is a baseline for 0.5.0: it shows the cost before the shared render cache of plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) (LF-29). Its budget is per viewer.
      - A row that measures an API a plan declined is removed with a note, not faked.
    - Performance: the stage finishes in under 60 s. The cap rows are stress rows under roadmap §1; the per-node figures are compared with the 679-node rows in the record, and a per-node cost more than 1.5× the realistic row is reported as a finding.
    - Code Quality: one bench file and one fixture module under `bench/`; the latency wrapper is bench code, not a new export. Samplers reuse `timed()` and the median-of-batches pattern of `bench/host.bench.ts:391-402`.
    - Security: the 1,000-viewer row asserts that two viewers with different resolved data get different trees (law 4), so the baseline cannot later be "improved" by sharing across data.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md` and `references/formats.md`.
      - `investigate-first` — when a cap row is far from linear.
    - Library Documentation to Check Before Implementation:
      - Bun 1.4.2, heap measurement (`bun:jsc` `heapStats`, `Bun.gc(true)`): the executor's first step with `find-docs`; record the exact calls. Not looked up while drafting.
    - Documentation Reviewed:
      - LF-41's Problem list; `bench/validator.bench.ts:169-178` (`applyPatch` ≤ 0.5 ms and `diffTrees` ≤ 1.5 ms on 679 nodes); `bench/host.bench.ts:213-219` (pipeline overhead, `dependents` over 1,000 placements).
      - The request's audit figures, to be reproduced, not trusted: 7.9 ms to accept a one-row patch at 4,903 nodes (LF-35); 6 ms for 200 operations on 5,000 rows (LF-38); 7.1 ms per verified render (LF-29).
      - `src/store/index.ts` (`Store`), `src/host/render.ts` (`renderPlacement`, `Served`).
    - Options Considered:
      - Extend `validator.bench.ts` and `host.bench.ts` with cap rows — rejected: both are already long, and a separate stage keeps the realistic rows' run time and gates unchanged.
      - Simulate latency with a real database — rejected: a host dependency in a bench, and the question is round trips, which a counting wrapper answers exactly.
    - Chosen Approach:
      - One scale stage built on public exports, with a deterministic generator so the cap tree is the same on every host.
    - API Notes and Examples:
      ```ts
      // bench/fixtures/scale.ts
      export function queueTree(nodes: number, revision?: number): UiTree;      // deterministic, validated by the caller
      export function slowStore(inner: Store, ms: number): Store & { readonly calls: () => number };
      ```
    - Files to Create/Edit:
      - `bench/scale.bench.ts`, `bench/fixtures/scale.ts`: new.
      - `scripts/bench.ts`: the new stage.
      - `plans/evidence/049-scale-baseline.md`: measured figures, proposed and confirmed budgets.
      - `src/__tests__/bench-harness.test.ts`: the generator tests below.
  - Test Cases to Write:
    - `scale_tree_is_deterministic_and_valid_at_the_cap`: the generator's cap tree validates with default limits and is byte-identical on two calls; fails if the generator drifts or exceeds the cap.
    - `scale_tree_one_over_the_cap_is_refused`: `limit-exceeded` at one node over; fails if the fixture and the limit disagree.
    - `slow_store_counts_every_call`: fails if a `Store` method added by plan 045 bypasses the wrapper.
  - Notes (executed 2026-12-03):
    - **Stage.** `bench/scale.bench.ts` is the 22nd stage of `scripts/bench.ts`, appended so the earlier stages keep their order. It takes about 17 s, well under the 60 s limit. The fixture is `bench/fixtures/scale.ts`. Every row records its metric before the first gate, and one table-driven `budget()` call gates all 20 rows, each with its own class: 8 `cpu`, 8 `count` and 4 `wall`. The class table in the evidence file lists it.
    - **Generator: the parameter is the row count, not the node count.** `queueTree(rows, { revision, reversed })` builds the proof's queue with `3 + 7 × rows` nodes. The sketch's `queueTree(nodes)` cannot hit every count with 7-node rows. `CAP_ROWS` = 713 gives 4,994 nodes, within 100 of `DEFAULT_LIMITS.nodes`. 714 rows gives exactly 5,001 nodes, which is refused. `queueWidget` is the same queue as widget code, and the bench asserts that its `render()` output equals `queueTree`. `queueValidator()` is the `synthetic-queue` manifest with its row source widened to 1,000. `render()` checks inputs against the manifest, so the proof's agent-home manifest could not be used. `slowStore(inner, ms)` wraps every function-valued property of a `Store` or a `ServedStore`, and it counts calls and sequential rounds.
    - **Heap.** Bun 1.4.2 docs (Context7 `/oven-sh/bun/bun-v1.4.2`, `docs/project/benchmarking.mdx`): `Bun.gc(true)` collects synchronously, and `heapStats()` from `bun:jsc` returns `heapSize` and `extraMemorySize`. The row is their sum after a forced collection, divided by the 1,000 retained `Served` records. Bun 1.4.5 is installed.
    - **Budgets.** Confirmed by the owner on 2026-12-03: about 2× the measured figure for `cpu` and `wall` rows, round trips exact, and some headroom for bytes and heap. Measured over four runs at load average 2.6–4.5. The table is in [`plans/evidence/049-scale-baseline.md`](evidence/049-scale-baseline.md#scale-rows-plan-049-task-4-2026-12-03) § "Scale rows". Highlights:
      - Cap tree: `validateTree` 6.5–7.2 ms (budget 15), `render()` 15.4–15.8 ms (32).
      - Burst: `validatePatched` 0.26–0.34 ms per patch (0.7).
      - Re-sort: 712 operations in 36,916 bytes (713 and 40,000), `diffTrees` 3.3–3.5 ms (7).
      - 1,000 viewers: 8.4–8.9 ms CPU per viewer (18), 398–399 KiB retained per `Served` (512 KiB).
      - Rounds at 5 ms latency: one placement 1, a page of twelve 1, `setState` 2, a changed session render 4.
    - **Per-node comparison.** The cap rows are compared with the same queue at 96 rows (675 nodes, the agent-home size), not with agent-home itself, so the shape is the same and only the size differs. `validateTree` read 1.17–1.30×, `render()` 1.32–1.38× and `renderKey` 1.16–1.37×. None exceeds 1.5×, so no finding.
    - **Law 4.** The viewer section asserts that a viewer whose resolver answers different data gets a different tree. It also asserts that equal inputs give one render key, which is the baseline that plan 050's shared render cache must improve on without sharing across data.
    - **Session row.** A skipped session render writes nothing (`src/host/session.ts`, N.2 step 3), so the plan's "one `put`" holds only for a render that changed. The row alternates two data sets, so every measured render changes and pays the write. It takes four rounds: served-store `get`, `getPackage` for the revive, `Store.load`, served-store `put`.
    - **Plan 045's revive cache: not added.** `reviveServed` is 26–30% of a changed session render's CPU and 45–49% of a skipped one's. It dominates neither, so the plan's rule says no cache. The backlog entry "Decide whether a session-heavy host needs a host-owned revive cache" is closed with that figure. The skipped share is near half, so plan 050 should re-read the row when it changes the render path.
    - **Finding (no task reopened):** chained `applyPatch` costs about twice `validatePatched` at the cap: 0.53–0.75 ms against 0.26–0.34 ms per patch. `applyIndexed` copies the base's index on every patch (`src/validate/patch.ts:81`), but only `validatePatched` keeps the result's index (`src/validate/patched.ts:44,50`). So a chain of plain `applyPatch` calls also walks the tree again each time. Clients accept through `validatePatched`, and both rows are within budget. The O(nodes) index copy per patch is the floor of both rows at the cap, and is a candidate for plan 050's throughput work.
    - **No row removed.** Every API the task names shipped: `validatePatched` (plan 046), and `Store.load`, `renderPlacements` and `createSession` (plan 045).
    - **Audit figures reproduced:** LF-35's 7.9 ms accept is now 0.26–0.34 ms with `validatePatched`. LF-38's 6 ms for 200 operations compares with a 712-move re-sort in 3.3–3.5 ms. LF-29's 7.1 ms per verified render reads 8.4–8.9 ms per first render in a fresh scope.
    - Tests: `scale_tree_is_deterministic_and_valid_at_the_cap`, `scale_tree_one_over_the_cap_is_refused` and `slow_store_counts_every_call` in `src/__tests__/bench-harness.test.ts`. The last one calls every function of `memoryStore()` at once, including `load`, `claimIntent` and `putStateIf`, and checks that each call is counted and that they share one round.

- [x] Task 5: Add the browser-side benches at adopter scale (LF-41)
  - Acceptance Criteria:
    - Functional:
      - `bench/page.bench.ts` is a stage that runs in Chromium on the production React build. It measures and budgets:
        1. **Twelve surfaces on one page:** mount of twelve `<Surface>`s, and a one-row patch to one of them while the other eleven stay untouched (their implementations render zero times, a `count` budget).
        2. **The cap tree in the browser:** arrival validation plus commit for the cap tree, a burst of 100 one-row patches at ten a second and faster, and the full re-sort patch.
        3. **A production hydration:** `hydrateRoot` of the 679-node tree and of the cap tree, with the render count per node. Plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md) (LF-39) sets the count: the node count plus one redraw per node whose implementation declares `{ portal: true }` (`plans/evidence/046-hydration.md`); this bench gates it on the production build.
      - **A stream end to end** is a stage. Plan 046 (LF-36) owns that bench, `bench/stream-e2e.bench.ts`, and its budgets: on the per-frame row (one take per 1,024 characters) a 4,003-node stream under 500 ms in total and patch bytes under 2.5 times the document. The every-change row is recorded, not gated, and the 1.5 times bound moved to plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md)'s multi-node insert (decision 2026-11-29). This task only confirms it is in the stage list and classified; if it is missing, that is a finding against plan 046, not new work here.
      - `bun run bench` runs `bench/streaming.bench.ts` with `--production` as a stage. Today the suite runs the development build only, though the flag exists (`bench/streaming.bench.ts:27`, gates at `:368-390`).
      - Each row has a budget in `plans/evidence/049-scale-baseline.md`, confirmed by the owner. Frame-time rows use p95 against 16.67 ms, as `bench/streaming.bench.ts:484` does.
    - Performance: the stage finishes in under 120 s. No existing browser row's figure changes.
    - Code Quality: the client reuses `browserHost` and the sample types of `bench/streaming.bench.ts:154-171`; one client file. No test-only export is added to `src/`.
    - Security: the twelve-surface row asserts that a patch for one surface id is refused by the other eleven (law 2, `stale-patch` or a surface mismatch), so isolation is measured, not assumed.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`.
      - `find-docs` — React and Playwright, below.
    - Library Documentation to Check Before Implementation:
      - React 19.3 (`hydrateRoot`, `flushSync`, the Profiler in production builds) and Playwright 1.64 (`page.evaluate`, CPU throttling through a CDP session): the executor's first step; record version and API. Not looked up while drafting.
    - Documentation Reviewed:
      - `bench/streaming.bench.ts:329-390` (mount summary; since plan 046 Task 8, `createRoot` draws each node once and `hydrateRoot` once plus one redraw per portal-declaring node, gated in every run); `plans/evidence/035-browser-baseline.md`.
      - `bench/dom.bench.ts`, `bench/motion.bench.ts` (the `/dom` and motion clients, same host helper).
      - LF-41's Problem says "Hydration is measured on the development build only". That holds for `bun run bench`, not for the bench file, which already has a production mode. So this task adds a stage and cap-size rows, not a new measurement method.
    - Options Considered:
      - Add the rows to `streaming.bench.ts` — rejected: it is 500 lines and writes its own report format; a second stage keeps both readable.
      - Measure twelve surfaces under jsdom — rejected: frame time and style recalculation are what a page with twelve surfaces pays.
    - Chosen Approach:
      - One page stage on the production build, reusing the existing browser host.
    - API Notes and Examples:
      ```sh
      bun --conditions liveframe:source bench/page.bench.ts --out /tmp/page.md
      ```
    - Files to Create/Edit:
      - `bench/page.bench.ts`, `bench/page-client.tsx`: new.
      - `scripts/bench.ts`: the page stage and the `--production` streaming stage.
      - `plans/evidence/049-scale-baseline.md`: figures and budgets.
  - Test Cases to Write:
    - `every_bench_file_is_a_stage_or_listed_as_excluded` (Task 2) covers the new file.
    - The bench's own assertions: `untouched_surfaces_render_zero_times`, `a_patch_for_another_surface_is_refused`, `hydration_renders_each_node_once_in_production` (once, plus one redraw per portal-declaring node). Each is a `count` budget and fails on any host.
  - Notes (executed 2026-12-03):
    - **Stages.** `bench/page.bench.ts` (client `bench/page-client.tsx`) is the 23rd stage. `bench/streaming.bench.ts --production` is the 24th, named `streaming-production`. One file now runs as two stages, so `Stage` takes an optional `name`, and `every_bench_file_is_a_stage_or_listed_as_excluded` checks that stage names are unique instead of files. It also checks that `--only streaming-production` selects the production stage. `scripts/bench.ts` and `scripts/bench-quiet.ts` label a stage by its file and arguments (`stageLabel`), so a record tells the two streaming stages apart. Each new stage takes about 20 s, under the 120 s limit.
    - **The page bench** runs on the production build through `browserHost(…, true)` and the proof sheets. It reuses the trees of `bench/fixtures/scale.ts`, and its sample shapes follow `bench/streaming-client.tsx`. No export was added to `src/`. Rows:
      - **Twelve surfaces:** twelve 96-row queues (675 nodes each) in one React root, each with its own renderer so renders are counted per surface. 20 one-row patches go to one surface. Each patch is first offered to the other eleven, which must refuse it.
      - **The cap tree:** arrival; a burst of 100 one-row patches at 10/s and unpaced; and a re-sort chain.
      - **Hydration:** `hydrateRoot` of agent-home and of the cap tree, each with one open dialog (681 and 4,996 nodes).
      - Every metric is recorded before one table-driven `budget()` call gates the 12 rows: 4 `count` and 8 `wall`.
    - **Budgets, confirmed by the owner on 2026-12-03.** Wall rows are about 2× the highest measured median: mount 400 ms, arrival 220, re-sort 40, hydration 35 and 300. The patch rows are p95 against one frame, 16.67 ms. Counts are exact. Measured over five runs at load average 4.1–6.8:
      - Twelve-surface mount: 108–204 ms.
      - Patch among twelve: p95 1.6–5.8 ms.
      - Cap arrival: 67–108 ms.
      - Cap burst p95: 1.8–2.7 ms at 10/s, 1.7–3.2 ms unpaced.
      - Re-sort: 11.5–18.3 ms.
      - Hydration: 5.5–17.1 ms and 62–149 ms.
      - The table is in [`plans/evidence/049-scale-baseline.md`](evidence/049-scale-baseline.md) § "Page rows". The final run, with `LIVEFRAME_BENCH_ENFORCE_WALL=1`, exited 0.
    - **Law 2 isolation, measured.** The other eleven surfaces rendered 0 implementations over 20 patches. All 220 offers were refused, every one with `stale-patch` (the patch names another surface).
    - **Hydration count on the production build:** 682 = 681 + 1 and 4,997 = 4,996 + 1, the count plan 046 Task 8 set, with no recoverable errors.
    - **Stream end to end:** `bench/stream-e2e.bench.ts` was already a stage and classified (`wall` total time, `count` bytes ratio). No finding against plan 046.
    - **Library docs.** React (Context7 `/reactjs/react.dev`): `hydrateRoot`'s `onRecoverableError` reports recoverable (mismatch) errors, which the bench turns into a failure. React 19.3.1 is installed. Playwright 1.64.1: only `page.evaluate` is used. CPU throttling through CDP was not needed, because the rows measure the host as it is, so it was not looked up.
    - **Finding, not gated by this task:** in the `streaming-production` stage, the existing focus-continuity row at 5,000 host elements read exactly 0.500 ms against `< 0.5`. That is a `wall` miss, printed `not enforced`, at Chromium's 0.1 ms timer resolution. Task 10's qualifying run judges it. No threshold moved.
    - Tests: `bench-harness.test.ts` passes (11 tests). The three named assertions are the bench's `count` rows, so they fail on any host.
    - `bun run check` (2026-12-03): build, gen check, typecheck, lint and format pass; 2,706 tests across 212 files, 0 fail.

- [x] Task 6: Run the companion packages on macOS and Windows (backlog "Run the new packages on macOS and Windows")
  - Acceptance Criteria:
    - Functional:
      - CI has a `platforms` job with a matrix of `macos-latest` and `windows-latest`. It installs with Bun, builds, and runs the tests and the archive gate of `@arnilo/liveframe-runner-quickjs`, `@arnilo/liveframe-starter` and `@arnilo/liveframe-a2ui`.
      - Each failure is fixed in the package, or documented with the failing case and its cause. The runner paths to check first: `Bun.spawn([process.execPath, …])` and IPC (`packages/runner-quickjs/src/index.ts:87`), `proc.kill("SIGKILL")` (`:77`, `:148`), and the wasm and kit paths through `import.meta.resolve` (`packages/runner-quickjs/src/child.ts:12-14`).
      - `packages/runner-quickjs/README.md:42` ("Only Linux has been measured") and the starter and A2UI READMEs say what passed on each platform, with the CI run id. A platform is claimed only if its job is green.
      - Per Task 1 (decided 2026-12-03), a red job does not block the release. It is listed in `CHANGELOG.md` as a known limitation.
    - Performance: the Linux runner budgets (`bench/runner.bench.ts:179-200`) are not run on the new platforms; the READMEs keep saying the timings are Linux figures.
    - Code Quality: no platform branch in `src/` unless a failure needs one; a branch has a test on the platform that needs it.
    - Security: the isolation cases of `runnerSuite()` (kill on timeout, recovery on a fresh child) must pass on a platform before the README calls the runner an isolation boundary there. A platform where the kill does not hold is documented as not isolated.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — Bun only; no Node-only tool in the new job.
      - `investigate-first` — a platform failure is diagnosed before it is patched.
    - Library Documentation to Check Before Implementation:
      - Bun 1.4.2, `docs/runtime/child-process.mdx` (`/oven-sh/bun/bun-v1.4.2`, checked 2026-11-22 via Context7): `Bun.spawn` takes `ipc`, `killSignal`, `windowsHide` and `windowsVerbatimArguments`; `proc.kill()` takes a signal name or number. The page does not say how `SIGKILL` maps on Windows. Confirm that on the Windows job before relying on it.
      - `oven-sh/setup-bun` on Windows and macOS runners, and Playwright browser install on both: the executor's first step with `find-docs`.
    - Documentation Reviewed:
      - The backlog entry (031 F6); `.github/workflows/ci.yml:11-23` (one `ubuntu-latest` job, Bun 1.4.2).
      - `scripts/release/archive-gate.ts:51-77` (spawns `bun` and uses `tmpdir()`; no shell). Core tests do spawn the `timeout` binary (`src/__tests__/docs-links.test.ts`), which is why this job runs the packages' tests, not `bun run check`.
    - Options Considered:
      - Run the whole `bun run check` on three platforms — rejected for this plan: it triples a 75-minute job and the core's portability is covered by the host-API-free scan; the backlog entry asks for the packages.
      - Claim the platforms from local runs — rejected: a claim an adopter relies on needs a job that keeps it true.
    - Chosen Approach:
      - A small matrix job for the three packages, then READMEs that say exactly what it proves.
    - API Notes and Examples:
      ```yaml
      platforms:
        strategy: { fail-fast: false, matrix: { os: [macos-latest, windows-latest] } }
        runs-on: ${{ matrix.os }}
      ```
    - Files to Create/Edit:
      - `.github/workflows/ci.yml`: the `platforms` job.
      - `packages/runner-quickjs/README.md`, `packages/starter/README.md`, `packages/a2ui/README.md`: platform statements.
      - `packages/*/src/**` (tentative — only where a platform failure is a defect).
      - `plans/backlog.md`: close or update the entry.
  - Test Cases to Write:
    - `ci_runs_the_companion_packages_on_three_platforms`: reads `ci.yml`; fails if the matrix loses a platform or a package.
    - A regression test per platform defect fixed, named in the notes.
  - Notes (executed 2026-12-03):
    - **The job.** `.github/workflows/ci.yml` has a `platforms` job with a matrix of `macos-latest` and `windows-latest` (`fail-fast: false`, 45 minutes, `bash` on both). It sets up Bun 1.4.2, installs, installs Playwright's Chromium, builds, runs `bun test --conditions liveframe:source` over the three packages, and runs `scripts/release/archive-gate.ts --dir` for each. It has no `continue-on-error`. Linux stays the `check` job. Setup is only `oven-sh/setup-bun` and `bunx playwright install chromium` (no `--with-deps` off Linux), and no Node-only tool was added.
    - **Green on both:** [run 47104284949](https://github.com/ashiqrniloy/liveframe/actions/runs/47104284949) at `3027738`, on PR #1 (draft branch `plan-049-t6-platforms`, the owner's choice of how to run CI without pushing `main`).
      - macOS 26.7.2 (job 144245814333): 179 tests pass, 0 fail; the three archive gates pass.
      - Windows Server 2025 10.0.26100 (job 144245814447): 179 tests pass, 0 fail; the three archive gates pass.
      - Both run every `runnerSuite()` isolation case, including `runner_isolation_infinite_loop` and `runner_isolation_native_hold`, plus `quickjs_native_hold_is_killed_and_recovers`. The starter's renderer browser suites run in Chromium.
    - **`SIGKILL` on Windows holds.** The Bun docs leave the mapping open. On the Windows job, `proc.kill("SIGKILL")` ended a child stuck in a native call, and the next render got a fresh child, so the README calls the runner an isolation boundary on all three platforms. `Bun.spawn([process.execPath, …])` with IPC and the wasm and kit paths through `import.meta.resolve` and `fileURLToPath` (`packages/runner-quickjs/src/child.ts:12-14`) needed no change.
    - **Windows defects, diagnosed from the job logs before patching.** All four were in the repository's scripts and tests. None was in a package's shipped code, so `src/` and `packages/*/src` (outside tests) have no platform branch.
      1. *URL pathnames used as file paths.* `new URL(…).pathname` gives `/D:/a/…` on Windows. It is now `fileURLToPath(…)` in `scripts/build.ts` (which also joins `.d.ts` paths instead of building `file://` URLs), `scripts/release/packages.ts`, `src/__tests__/fixtures/widgets/drafts.ts`, and the starter's `rich-text.test.ts` and four `*-browser.test.ts` client entry points. Core-only tests still use the pattern. The job does not run them, and `bun run check` stays Linux (Options Considered).
      2. *`\`-separated glob paths.* `Bun.Glob` yields `\` on Windows. `drafts.ts` keys the widget sources by `/` paths, and the archive gate's `installedFiles()` compares `/` paths with the exports map.
      3. *GNU tar.* Git Bash's `tar` reads `C:\…` as a remote host. The archive gate now runs `tar` from the tarball's directory with a relative name, which works with GNU tar and bsdtar.
      4. *CRLF checkouts.* Windows runners check out with `core.autocrlf=true`, so the built `catalog.digest.md` began `# starter.ui@1\r\n` and the starter's smoke refused it. A new `.gitattributes` (`* text=auto eol=lf`) checks every file out with LF. Every indexed file was already LF or binary, so no content changed.
    - **Regression tests.** The Windows job is the regression test for all four: each defect failed a named step there (`bun run build`; then `starter_source_has_no_inner_html`, the four browser suites, and the runner tests that load `drafts.ts`; then the runner and starter archive gates). `ci_runs_the_companion_packages_on_three_platforms` (`src/__tests__/bench-harness.test.ts`) fails if the job loses a platform, a package's tests or its archive gate, or gains a `continue-on-error`. No test runs only on one platform, because no branch was added.
    - **Docs.** The runner README's "Only Linux has been measured" line now says all three platforms pass and only Linux is measured, with the run id. The starter and A2UI READMEs carry the same statement. `CHANGELOG.md` Unreleased § Added records the job and `.gitattributes`. No job is red, so no known-limitation line was added. The Linux runner budgets (`bench/runner.bench.ts`) are not run on the new platforms.
    - **Backlog.** "Run the new packages on macOS and Windows" is closed.
    - **Finding against plan 043 Task 10, fixed here (a prerequisite for a green PR).** The PR's Linux `check` job failed `bun run release:gate` at the core's step `liveframe mcp over stdio`. The cause was LF-26 (`3b14a49`): `liveframe mcp` now exits 2 at `/runner` for a config with neither `runner` nor `trustDrafts: true`, but the config the archive gate writes was still `{ catalog, capabilities }`. The gate is not part of `bun run check`, and `main` had not been pushed since, so nothing ran it. With the change stashed it fails the same way, so this task did not cause it. The gate's config now sets `trustDrafts: true`, because its drafts are its own fixtures, and all 15 core steps pass locally. Task 9's acceptance map should name this gate run as LF-26's installed-archive proof. In the same run, the three companion gates passed on Linux.
    - **Final CI run: [47114031438](https://github.com/ashiqrniloy/liveframe/actions/runs/47114031438) at `6c90406`.** `platforms (macos-latest)` and `platforms (windows-latest)` passed. In `check`, all four archive gates pass on Linux: the core's 15 steps and each package's 2.
    - **Finding against plan 046 Task 9, not fixed here (outside this task).** The same `check` job then fails `scripts/release/peer-floors.ts` at the React floor (`react@19.0.0`, `react-dom@19.0.0`). The error is `SyntaxError: Export named 'renderToPipeableStream' not found in module …/react-dom/server.bun.js`, from `src/__tests__/react-ssr.test.tsx`, which `acf27d5` (LF-39) added. React 19.0.0's Bun server entry does not export the streaming renderer. The fix is either to import it from an entry the floor has, or to raise the React peer floor (a compatibility decision). This failure predates the task: earlier runs never reached the step because the archive gate failed first. It blocks a green `check` on `main` and must be closed before Task 12's candidate.
    - `bun run check` (2026-12-03): build, gen check, typecheck, lint and format pass. Tests: 2,700 pass, 6 skip, 1 fail across 212 files. The failure was `all_proof_scenarios_render_with_both_scoped_design_systems` (`proof/tests/switch.test.ts`), a 5 s Playwright `goto` timeout at load average above 5. It is unrelated to this task, and the file passed on rerun (4 of 4). The Linux `check` job on the PR runs the same suite with these changes.

- [x] Task 7: Run the native forced-colours and assistive-technology audit (backlog G29, in "Later-phase gaps from the Phase 0 reports")
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/049-g29-audit.md` extends the 61-row definition of `plans/evidence/020-g29-audit.md` with rows for what shipped since 0.2.0: recipe motion under reduced motion, the `/dom` adapter, the starter's controls and table, and from 0.5.0 the overlay helpers and announcement queue of plan [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md) (LF-50) and its new layout props (LF-45).
      - Under Task 1's disposition, one of:
        - the audit is run on native Windows with forced colours and at least one screen reader, the machine, OS, browser and assistive-technology versions are recorded, and every row has a result; each fail is fixed before the candidate or deferred with the owner's approval;
        - the owner declines again: the decision log names who owns the gap, `CHANGELOG.md` 0.5.0 lists it as a known limitation, and the backlog entry stays open at P2.
      - **Decided 2026-12-03** ([decision](../decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md)): the decline path. The owner owns the gap, and G29 stays open at P2 as later Windows support. This task writes the extended definition with empty result cells and the `CHANGELOG.md` known-limitation line.
      - The agent cannot run Windows or a screen reader from this host. It prepares the pages, the checklist and the automated baseline, and never fills a result cell it did not observe.
    - Performance: n/a — manual audit.
    - Code Quality: one record; the automated baseline table is extended, not copied.
    - Security: n/a — no authority path. Law 3 is the related one: forced colours must override theme colours, which the automated baseline already proves in Chromium and Firefox.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/styling.md` for the forced-colours rules.
      - `run` — the demo host and the starter pages the auditor opens.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - Plan 020 Task 2 and `plans/evidence/020-g29-audit.md` (written 2026-10-29; run waived by the owner, verbatim "I don't care about windows").
      - The backlog entry; the request document's backlog table (G29 raised to P2 because an adopter's accessibility acceptance needs forced colours and screen-reader behaviour).
    - Options Considered:
      - Close G29 on the Chromium `forced-colors` emulation alone — rejected: emulation does not show the OS palette, native control geometry or a screen reader's output, which is the gap.
    - Chosen Approach:
      - Extend the definition, then run it or record the decline. Either outcome settles the item for the adoption gate.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `plans/evidence/049-g29-audit.md`: new.
      - `plans/backlog.md`: the G29 bullet.
      - `CHANGELOG.md`: a known-limitation line if declined (carried into Task 8).
  - Test Cases to Write:
    - n/a — manual audit. A defect it finds gets a regression test in the owning suite where automation can reach it.
  - Notes (executed 2026-12-03):
    - **Disposition: declined, as Task 1 decided.** The audit was not run. The owner owns the gap ("For now, ignore windows. Record for later support"). No result cell was filled.
    - **The record.** `plans/evidence/049-g29-audit.md` extends `020-g29-audit.md` by reference: 020's setup, pages, 61 rows and automated baseline stay in force and are not copied. It adds an "Automated coverage added since 020" table (16 test groups: motion and reduced motion in `/react` and `/dom`, the gradient under forced colours, `/dom` portal scope, focus continuity, density, the starter's controls, table, chart and overlays, `openOverlay`, announcements, overlay responsive values, the layout props and the forced-colours capture). It also adds six sections with 49 rows: 9 motion (6), 10 `/dom` (6), 11 starter controls and table (13), 12 overlay helpers (8), 13 announcements (8) and 14 layout props (8). Then comes a machine record and one result sheet for all 110 rows, keyed by ID.
    - **Finding: sections 9–14 have no auditor page.** No proof or demo page draws the starter's kinds, a `/dom` surface, `openOverlay` or `announce`. Only the browser tests draw them, from fixture clients served on random ports. The record lists each client and the test that serves it, and makes serving them on fixed ports the first step of a run. This is part of the gap the owner holds, so it was not built here.
    - **Docs.** `CHANGELOG.md` Unreleased has a new `Known limitations:` block with the G29 line, which Task 8 carries into § 0.5.0. The backlog G29 entry gains a Task 7 status line and stays open at P2.
    - Task 13's readiness review should list G29 as `declined`, citing this record and the Task 1 decision log.
    - `bun run check` (2026-12-03): build, gen check, typecheck, lint and format pass. Tests: 2,700 pass, 6 skip, 1 fail across 212 files. The failure was `mcp_pack_draft_template_inline` (`src/__tests__/cli-mcp.test.ts`). Rerun alone, the file failed a different case, `render_all_matches_session_check`. In both, the in-process session check reported `invalid-children` ("one SDK element from the widget") at load average about 8, while another session was editing and building bench files in the same checkout. This task changes only Markdown, so it cannot cause the failure. Recheck the file on a quiet checkout before Task 8.

- [x] Task 8: Make the release gates green and write the release documentation
  - Acceptance Criteria:
    - Functional:
      - With the owner's go to push `main`, CI is green on the pushed commit: Chromium, WebKit, Firefox, the archive gate for all four packages, peer floors, demo, guide, the enforced bench classes and the `platforms` job (or its Task 1 disposition). The run id is in the notes.
      - `CHANGELOG.md` has `## 0.5.0 — unreleased` with a line for every `register-0.5.0*.json` entry, and `Changed` (action needed) entries that link each break's heading in `docs/migration-0.5.md`.
      - `docs/migration-0.5.md` has, for every `removed` or `changed` register entry, a before, an after, a sample that CI parses and an adopter checklist. A `widened` union that breaks narrowing code gets an "Other changes to check" bullet (plan 047 Task 9a wrote the one for `TreeIntent`, `EventMeta.type` and `Events<D>` gaining `navigate`). `docs/adopters-0.5.md` has one row per LF item of plans 043–048 (the problem in general terms, the shipped API, the spec section, the limitation) and a "Not delivered" table with every declined or moved item.
      - `docs/compatibility.md` gains `## 0.5.0`: what breaks, what is additive, four packages at one version, companions peering on `~0.5.0` (`~0.5.0-0` for the candidate), and the 0.5.x promise (patches compare against the `0.5.0*.json` baselines through `register-0.5.1*.json`, additive only).
      - `README.md`, `SECURITY.md` and the package READMEs are current. `docs/security.md` is reviewed against what 0.5.0 shipped: placement hash pins and `admit`, URL host rules, confirmed intents and intent identity, the persisted served record, the client transport helper, URL-bound state and the navigation intent, and plan 048's additions (see its handoff above).
      - `docs-wording`, `docs-links` and `docs-spec-structure` pass. No doc calls a shipped API "planned".
    - Performance: n/a — documentation and gates. Published figures cite Task 10's record only.
    - Code Quality: docs only; every migration sample is tested; no retry wrapper is added to make a gate pass.
    - Security: the `docs/security.md` review above, against the four laws; no law-enforcing test is skipped or loosened to get CI green.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — docs are for outsiders; the spec wins on conflict.
      - `investigate-first` — a red gate is diagnosed as load or defect before any edit.
    - Library Documentation to Check Before Implementation:
      - none. Local: `register-0.5.0*.json`, `docs/migration-0.4.md` and `docs/adopters-0.4.md` (the row and heading formats).
    - Documentation Reviewed:
      - Plan 040 Tasks 2 and 3 and their notes (the gate fixes and the documentation pattern); `docs/compatibility.md` "The 0.3.0 gate" (what a break entry needs) and "Release process".
      - `src/__tests__/migration-guide.test.ts`, `src/__tests__/docs-wording.test.ts` (the checks 0.4.0 added).
    - Options Considered:
      - Leave the migration guide to each plan's tasks and skip a release-level pass — rejected: plans 043–048 add their headings, but only this pass can check that every register entry has one and that the adopter notes cover every LF item.
    - Chosen Approach:
      - The 0.4.0 pattern: reproduce and fix or record each red gate, then one documentation pass driven by the registers.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `CHANGELOG.md`; `docs/compatibility.md`; `docs/migration-0.5.md`; `docs/adopters-0.5.md`; `README.md`; `SECURITY.md`; `docs/security.md`; `packages/*/README.md`.
      - `src/__tests__/migration-guide.test.ts`; `src/__tests__/docs-wording.test.ts`.
  - Test Cases to Write:
    - `every_0_5_migration_sample_compiles`: fails on a sample that imports a name the checkout does not export.
    - `every_0_5_break_has_a_migration_heading_and_a_changelog_line`: reads the registers; fails on a `removed` or `changed` entry with neither.
    - `adopter_notes_0_5_name_every_request_item_of_plans_043_to_048`: fails when an LF id held by those plans is absent from both tables.
  - Notes (executed 2026-12-03):
    - **CI is green: [run 47142096410](https://github.com/ashiqrniloy/liveframe/actions/runs/47142096410) at `5a92ab6`**, on draft PR #2 (branch `plan-049-t8-release-gates`). `main` was not pushed: the owner chose a draft PR branch, as in Task 6. Task 13 runs the gates again on the pushed `main` commit.
      - `check` (job 144380088064, 1 h 9 min):
        - `bun run check`: 2,704 pass, 0 fail.
        - The production audit passes.
        - The WebKit and Firefox browser suites pass.
        - The archive gate passes for all four packages.
        - Peer floors pass:
          - React 19.0.0: 194 pass.
          - Playwright 1.49.0: 24 pass.
          - `@modelcontextprotocol/server` 2.0.0: 97 pass.
        - `demo:test` and the getting-started guide pass.
        - In the bench step, every stage passes its `cpu` and `count` budgets, scale and page stages included.
      - `platforms (macos-latest)` and `platforms (windows-latest)` pass: package tests and three archive gates on each.
      - The run's one error annotation is the informational `bun audit` step (`continue-on-error`). It is a dev-only, transitive advisory: `cross-spawn@7.0.6` through `@modelcontextprotocol/client`, GHSA-ghv9-86vm-4v8m, critical, Windows batch files. It is not shipped code, so it is not fixed here. Task 13's readiness review lists it, and `bun audit fix` within ranges is the likely fix.
    - **The React floor fix (plan 046 Task 9 finding, closed).** `src/__tests__/react-ssr.test.tsx` now imports `renderToPipeableStream` from `react-dom/server.node`. React 19.0.0's `server.bun.js` lacks it, and `server.node` exists at the floor and at the current version. The React peer floor stays `^19.0.0`, and no test was loosened. This was committed alone (`3586b22`).
    - **The release documentation (`5a92ab6`):**
      - **`CHANGELOG.md`**
        - `## Unreleased` became `## 0.5.0 — unreleased`, with an intro paragraph that names the LF items. It says no stored document breaks, and links the migration guide, the adopter notes and `docs/compatibility.md#050`.
        - "`Store` lists in pages and deletes packages (LF-33)" moved from Added to Changed.
        - A generated `### API register entries` block covers all 242 entries:
          - core: 134 (52 added, 63 widened, 19 changed)
          - starter: 108 (72 added, 36 widened)
          - runner and A2UI: none
          Entries that share a subpath, change and reason are grouped, and each changed entry links its migration heading. The G29 known-limitation line from Task 7 stays.
      - **`docs/migration-0.5.md`**
        - Its intro says every registered break has a heading. It has 12 break headings and 14 tested samples.
        - "Other changes to check" gains two bullets: `SurfaceEvent` gaining `intent-failed` and the `no-confirm` reason, and `alternate` becoming a library state (a catalog listing it in `vocabulary.states` is now `invalid-document`).
      - **`docs/adopters-0.5.md`**
        - The LF-41 row is filled in.
        - A new `## Not delivered` table lists:
          - LF-36's 1.5× bound, moved to plan 050 (decision 2026-11-29).
          - LF-43's larger events, declined (2026-11-30).
          - G29, declined (2026-12-03).
          - The items the scope decision gave to 0.6.0.
      - **`docs/compatibility.md`** has `## 0.5.0`: the breaks, no stored-document break, four packages at one version with peers on `~0.5.0` (`~0.5.0-0` for the candidate), and the 0.5.x promise.
      - **`README.md`** lists both 0.5 guides and says 0.5.0 is being prepared. The starter README covers the `@2` parent kinds and its eleven declared icons.
      - **`docs/security.md`** has a `## 0.5.0 audit` section covering pins and `admit`, URL hosts, the authoring boundary, confirmed intents and intent identity, the served record, the transport, URL state and navigation, and plan 048's gradients, motions, icons, announcements and overlays. It also has the strict-CSP `style-src-attr` note. Each item cites a test by file and name, checked by `docs-links`.
      - `SECURITY.md` is current: 0.5.0 is unpublished, so "currently 0.4.x" still holds.
    - **New tests:**
      - In `src/__tests__/migration-guide.test.ts`:
        - `every_0_5_migration_sample_compiles` requires at least 14 samples.
        - `every_0_5_break_has_a_migration_heading_and_a_changelog_line` requires every register name to appear in § 0.5.0, and every changed or removed entry to have a Changed line linking `docs/migration-0.5.md#<anchor>`.
        - `migration_0_5_guide_is_structured` now checks the breaks only. Samples moved to the new test.
      - In `src/__tests__/docs-wording.test.ts`:
        - `adopter_notes_0_5_name_every_request_item_of_plans_043_to_048` reads the scope decision's Items table (at least 20 ids for plans 043–048). It requires each id as a row or in the first cell of the Not delivered table.
        - `shippedText` also drops that table from the later-release check.
      - Mutation check: deleting an adopter row, or breaking a Changed link, failed the matching test.
    - `bun run check` (2026-12-03, load average 45–51 from other work on the host): build, gen check, typecheck, lint and format pass.
      - Tests: 2,696 pass, 6 skip, 8 fail.
      - All 8 failures were in `conformance-renderer-browser.test.tsx`, `dom-browser.test.ts` and `react-browser.test.tsx` ("Target page, context or browser has been closed" and timeouts). Rerun alone, the three files passed 119 of 119. CI's run above passed all of them.
      - `cli-mcp.test.ts`, which Task 7 asked to recheck, passed.
    - **Tasks 4 and 5** were ticked but uncommitted, and are now committed separately as `7b2a606` and `73fa9c0`.
    - **Findings for later tasks:**
      - Task 12 changes the package READMEs' `~0.4.1` peer lines, as it already says.
      - Task 13 (amended below) must:
        - move `SECURITY.md`'s supported line to 0.5.x
        - move the `no_doc_presents_a_later_release_item_as_shipped` pattern from `0.(5|6).0` to the next releases, because "in 0.5.0" becomes true at release
        - list the `cross-spawn` dev advisory

- [x] Task 9: Prove every acceptance criterion of plans 043–048 against the checkout
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/049-acceptance.md` is generated with one row per acceptance bullet of plans 043–048, joined through `plans/evidence/049-acceptance-map.json`. This plan's own bench bullets (Tasks 2–5) are rows too.
      - Every row is `pass`, `n/a`, `pending` (a bench row waiting on Task 10), `declined` with its decision log, or names a follow-up task added above Task 12 and executed before the candidate.
      - The 28 rows of `plans/evidence/040-acceptance.md` that are still `pending` are listed with the stage that will settle each in Task 10.
    - Performance: bench rows cite `plans/evidence/049-bench.md`.
    - Code Quality: the same generator and map format as plans 032 and 040; a `declined` status is the only addition, and only if the generator lacks one.
    - Security: every row that enforces a law cites a test that fails when the law is broken, for example a swapped package under a pinned hash runs no code, an off-list URL is `invalid-prop`, an unconfirmed irreversible intent is refused before `authorize`, and a duplicate intent dispatches once.
  - Approach:
    - Skills to Use:
      - `verify-and-stop` — proof only, no scope growth.
      - `liveframe-execution`.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - Plan 040 Task 4 notes (440 rows; map rules; re-run on miss); `scripts/release/acceptance.ts:439-451` (`--plans`, `--map`, `--bench`, `--out`, `--skip-runs`).
    - Options Considered:
      - A manual checklist — rejected for the reason plans 032 and 040 give: a script can be re-run.
    - Chosen Approach:
      - The generated acceptance log.
    - API Notes and Examples:
      ```sh
      bun scripts/release/acceptance.ts --plans 043-049 --map plans/evidence/049-acceptance-map.json \
        --bench plans/evidence/049-bench.md --out plans/evidence/049-acceptance.md
      ```
    - Files to Create/Edit:
      - `plans/evidence/049-acceptance-map.json` (new); `plans/evidence/049-acceptance.md` (generated).
      - `scripts/release/acceptance.ts` (tentative — only for the `declined` status).
      - `src/__tests__/acceptance-script.test.ts`.
  - Test Cases to Write:
    - `acceptance_map_covers_every_bullet_of_plans_043_to_049`: the real plans against the real map, without running the proofs; fails on an unmapped bullet or a stale key.
    - `a_declined_row_names_an_existing_decision_log`: fails when the cited file is missing.
  - Notes (executed 2026-12-04):
    - **The log.** `plans/evidence/049-acceptance.md` is generated from `plans/evidence/049-acceptance-map.json` by the command in the API Notes. It has 727 rows over plans 043–049: 593 `pass`, 102 `pending`, 32 `n/a`, 0 `declined`, 0 `fail`, 0 `unmapped`. The generator exits 0. The run named 466 tests, found all 466 in the JUnit report, and needed no second run. All 35 distinct commands pass, including `demo:test` and `guide:test`.
    - **Pending rows.** There are 102, and each waits on a later task of this plan:
      - The bench rows of every plan wait on Task 10's `plans/evidence/049-bench.md`: 043 (4), 044 (4), 045 (5), 046 (15), 047 (7) and 048 (10), plus this plan's bench rows.
      - The rest are this plan's Tasks 9a and 10–14, mapped with `due` and the record each task writes.
      - No row names a follow-up task other than Task 9a (below).
    - **Generator additions** (`scripts/release/acceptance.ts`):
      - A `declined` proof (a decision-log path) gives the row the status `declined`. A missing log is a failure.
      - A map-level `carried` block lists the rows of an earlier log that are still `pending`. The run fails when a pending row there is not listed, or a listed id is not in that log. Its status is read from that log, so the list stays true after Task 10 regenerates it.
      - The summary gains a `declined` column.
    - **Tests:**
      - `acceptance_map_covers_every_bullet_of_plans_043_to_049`
      - `a_declined_row_names_an_existing_decision_log`
      - `carried_rows_list_every_pending_row_of_the_earlier_log`
    - **No row is `declined`.** Every item in the decision logs of plans 043–048 was approved. The two moves are already in the plan text:
      - Plan 046's 1.5× bound: the criteria were rewritten to the 2.5× gate, and the bound moved to plan 050 by `2026-11-29-0216`.
      - Its every-change 500 ms row: 046 Task 7's criterion was amended to gate only the per-frame row.
      Each row proves the amended text, with a note.
    - **The 28 pending rows of `plans/evidence/040-acceptance.md`** are listed in the log's "Rows carried from" table, each with the Task 10 stage that settles it. (`grep -c "| pending |"` gives 29, because the summary header also contains the word.)
    - **Finding, which adds Task 9a.** Two budgets are evaluated only under `--production`, and `scripts/bench.ts` runs both stages without it, so the quiet-host record would show the stage as `pass` without checking the budget:
      - `bench/motion.bench.ts` (plan 048's keyframe commit and plan 038's motion budget; `:123-133`)
      - `bench/dom.bench.ts` (the `/dom` vs `/react` ratio; `:89-94`)
      Task 9a adds the two stages. Rows `048.T7.P1`, `049.EO.5`, `049.T10.P1` and the carried `038.T3.P1` and `038.T5.P1` cite the `--production` needles.
    - **Findings recorded in the map's notes, for Task 13's readiness review and Task 14:**
      - **046 Task 7.** The recorded every-change row at 1,003 nodes grows faster than linearly: 7.4× and 12.5× for four times the document. That cost moved to plan 050 by the owner's choice, recorded in plan notes, with no decision log.
      - **048 Task 4.** `browserSwitch.starterDensity.maxMs` was once 17.4 ms under load, against a 16.67 ms budget. Task 10 settles it.
      - **047.** The 2% budget was never measured on a quiet host (F13). Task 10 settles it.
      - **Bullets whose wording differs from what shipped.** Each was already recorded in its plan's notes or design:
        - 044 Task 3 mints 22 characters from 22 bytes, not "16 bytes base64url".
        - 048 Task 6 reports a literal gradient stop as `colour-outside-theme`.
        - 048 Task 8 reports an undeclared compound axis as `unknown-name`.
        - 048 Task 11's server draws an empty portal element. It draws no portal content.
        - 043 Task 2's "ten tags" is four release tags, because candidates are skipped.
        - 045 Task 10's single `applyPatch` became `validatePatched` in plan 046.
      - **Partial proofs:**
        - The demo host still skips two `hostSuite()` cases (044 F7, in the backlog).
        - 046 Task 10b's Firefox and WebKit passes are recorded only in its notes, because the generator runs Chromium.
        - 048 Task 4's "density adds no combination" and Task 9's "one closure per vocabulary" have no direct test. Those rows rest on spec text.
      - **Untracked files.** Needles into the untracked plans 050, 052 and 054 were dropped, so the map holds on a clean checkout.
    - **A command timeout, not a defect.** On the first full run, `044.T10` (four browser conformance files) hit its 600 s `timeout` twice. Rerun alone, the four files passed 99 of 99 in 804 s at load average about 6, so the command's timeout is now 1,500 s. The second full run passed every command on the first try.
    - `bun run check` (2026-12-04): build, gen check, typecheck, lint and format pass. Tests: 2,707 pass, 6 skip, 0 fail across 212 files.

- [x] Task 9a: Run the motion and `/dom` stages on the production build (found by Task 9)
  - Acceptance Criteria:
    - Functional:
      - `scripts/bench.ts` stages gain `bench/motion.bench.ts --production` and `bench/dom.bench.ts --production`, next to `bench/streaming.bench.ts --production`. The development stages stay, because they record the development rows.
      - Running either new stage on Chromium evaluates its budget:
        - motion: `motion adds … ms to the commit` and `keyframe motion adds …`, each at most 2 ms (wall)
        - dom: `/dom … is slower than /react's` (ratio)
        Both are wall or ratio budgets, so under Task 1's rule they are enforced on a qualifying run and recorded otherwise.
      - `plans/evidence/040-acceptance-map.json` rows `038.T3.P1` and `038.T5.P1` cite the `--production` stage needles, so that Task 10's regeneration of the 040 log proves the gated budget.
    - Performance: adds two browser stages to `bun run bench` and the quiet-host run. Record their times in the notes.
    - Code Quality: two stage entries; no new harness.
    - Security: n/a.
  - Approach:
    - Skills to Use:
      - `liveframe-execution`
      - `surgical-patch`
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - Task 9's notes, and the budget lines named above: `bench/motion.bench.ts:123-133` and `bench/dom.bench.ts:89-94`, both inside `if (name === "chromium" && production)`.
    - Options Considered:
      - Drop the production guard so that the development stage gates — rejected: the budgets were set against the production build (plans 038 and 048), and the development build includes Profiler instrumentation.
    - Chosen Approach:
      - Add the stages, as Task 5 did for streaming.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `scripts/bench.ts`
      - `src/__tests__/bench-harness.test.ts`
      - `plans/evidence/040-acceptance-map.json`
  - Test Cases to Write:
    - `every_production_gated_budget_has_a_production_stage`. It reads each `bench/*.bench.ts` that calls `budget(` inside a `production` guard, and fails when `stages` has no `--production` entry for that file.
  - Notes (executed 2026-12-04):
    - **Stages.** `scripts/bench.ts` gains `motion-production` (`bench/motion.bench.ts --production`) and `dom-production` (`bench/dom.bench.ts --production`) after `streaming-production`. The development stages `motion` and `dom` stay.
    - **Test.** `every_production_gated_budget_has_a_production_stage` in `src/__tests__/bench-harness.test.ts` finds a guarded budget by an `if (…production…)` whose body starts with `budget(`. It also pins the set it finds (`dom`, `motion`, `streaming`), so a new production-only budget has to be looked at. It failed on `bench/dom.bench.ts` before the stages were added.
    - **Maps.** `plans/evidence/040-acceptance-map.json` rows `038.T3.P1` and `038.T5.P1` now also cite `| \`bench/motion.bench.ts --production\` | pass |` and `| \`bench/dom.bench.ts --production\` | pass |`. The development needles stay, because the development stages still run. In `plans/evidence/049-acceptance-map.json`, the `049.T9a.*` rows lose `due`, and `049.T9a.F1` cites the new test. `049.T9a.F2` stays `pending` until Task 10's record exists.
    - **Task 9a stage times** (`bun scripts/bench.ts --only motion-production,dom-production`, load average 10.8, so not a qualifying run). Both stages exited 0, with no budget-miss line:
      - `motion-production`: 52 s. Chromium commit added 0.300 ms (motion) and 0.000 ms (keyframe), against 2 ms each.
      - `dom-production`: 46 s. Chromium `/dom` vs `/react`: mount ×0.86 (95% 0.74–1.10), patch ×0.81 (95% 0.75–0.84).
      - Together they add about 100 s to `bun run bench` and to the quiet-host run.
    - **Acceptance dry run** (`--skip-runs`, output outside the repo): `049.T9a.F1`, `F3`, `P1` and `Q1` pass and `F2` is `pending`, so the log's pending count falls from 102 to 98. The tracked `plans/evidence/049-acceptance.md` is regenerated by Task 10.
    - `bun run check` (2026-12-04, load average 6–11): build, gen check, typecheck, lint and format pass. Tests: 2,706 pass, 6 skip, 2 fail of 2,714. Both failures were in `packages/starter/src/__tests__/windowed-browser.test.ts` (`Target page, context or browser has been closed`), which this task does not touch. Rerun alone, the file passed 3 of 3.

- [x] Task 10: Run the whole suite under the decided rule and record a clean pass (LF-41; backlog "Re-run the full benchmark suite on a quiet host")
  - Acceptance Criteria:
    - Functional:
      - `bun scripts/bench-quiet.ts` runs every stage, including the scale, page, stream and production-hydration stages, on a GitHub-hosted runner through `.github/workflows/bench.yml` (amended 2026-12-04 by [decision](../decision-logs/2026-12-04-0150-recorded-benchmark-run-on-a-github-hosted-runner.md): the owner's workstation is never quiet). The uploaded record is committed as `plans/evidence/049-bench.md`. LF-41 acceptance: the record is a clean pass under Task 1's rule, with the host named.
      - A budget that fails on a qualifying host stops the task: the owning plan's task is reopened. No threshold changes without an owner decision log.
      - On a clean pass these close with a pointer to the record: the backlog entries "Re-run the full benchmark suite on a quiet host" and "Re-measure the browser renderer's wall times on a quiet host and make the focus gate load-resistant"; plan 025 Task 8; 036 F12; 037 F5; the 28 pending rows of plan 040, by regenerating `plans/evidence/040-acceptance.md` against the new record.
      - If no clean pass is obtained after the attempts Task 1 allows (three runs per stage that does not qualify), the best record goes to Task 13's readiness review and the entries stay open under a new decision log. A release note then claims no performance proof.
      - Task 9's log is regenerated so its `pending` rows turn `pass`.
      - Plan 047's 2% budget for documents that use none of its additions is settled here, paired against `09cd978` (plan 047's base): `bench/validator.bench.ts` (and its `parents` row) and `bench/selection.bench.ts` (and its `localToggle.256.medianMs` row). Plan 047 Task 9's A/B is in `plans/evidence/047-impact-analysis.md`.
    - Performance: this task is the proof. The record lists every budget, its class, the figure and the limit.
    - Code Quality: the existing sampler; no new harness beyond Task 2.
    - Security: n/a.
  - Approach:
    - Skills to Use:
      - `verify-and-stop`.
      - `investigate-first` — if a budget fails on a qualifying host.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - Plan 032 Task 3 and plan 040 Task 5 notes: load average is not usable; spin the governor up before the first stage; `pack-libraries` and `template` are thin-margin ratio gates; `core-queue.full` sits at its limit on unchanged code.
      - `plans/evidence/040-bench-attempt-best.md`, `plans/evidence/040-bench-task-8-rerun.md`.
    - Options Considered:
      - Release with the proof open a fourth time — only by an explicit owner decision log; the request's adoption gate asks for the pass.
    - Chosen Approach:
      - One recorded run under the rule Task 1 chose so that it can pass.
    - API Notes and Examples:
      ```sh
      gh workflow run bench.yml --ref main          # on the release commit, after the push
      gh run download <run-id> -n bench-record     # then commit bench.md as plans/evidence/049-bench.md
      ```
    - Files to Create/Edit:
      - `.github/workflows/bench.yml`: new, the dispatched recorded run.
      - `plans/evidence/049-bench.md`, or `049-bench-attempt-*.md` if not clean.
      - `plans/evidence/040-acceptance.md` (regenerated); `plans/backlog.md`; `plans/025-Phase-7-Part-L-Release-0-2-3-Simplification-And-Release.md` (Task 8 note).
  - Test Cases to Write:
    - n/a — measurement task.
  - Notes (executed 2026-12-04):
    - **Host.** On 2026-12-04 the workstation had 4–5 busy cores from the owner's other work, and the owner said a quiet host is never possible. [Decision 2026-12-04](../decision-logs/2026-12-04-0150-recorded-benchmark-run-on-a-github-hosted-runner.md) moves the recorded run to a GitHub-hosted runner: `.github/workflows/bench.yml`, dispatched by hand, with the record uploaded as an artifact. Task 1's rule is otherwise unchanged. Test: `the_recorded_run_is_dispatched_on_a_hosted_runner`.
    - **The runner is quiet.** Every stage that ran longer than one tree read measured 0.00–0.34 other cores, against the 1.0 limit.
    - **Attempt 1** ([record](evidence/049-bench-attempt-1.md), run 47193691607, `883838c`, Intel Xeon Platinum 8573C, 4 CPUs). Four stages failed on qualifying runs:
      - validator `agent-home`: 1.655 µs/node against 1.5 (`wall`).
      - render `agent-home elements`: 3.203 µs/node against 3 (`wall`).
      - `streamElements`, a take per push: 3.04× against 3× (`ratio`).
      - `quickjs none agent-home`: 113.5 ms against 110 (`wall`).
      - Separately, `store-load` and `authoring` never qualified (1.4–2.3 "other" cores).
    - **Harness fix (prerequisite).** `store-load` and `authoring` end in about 0.2 s, before the first 250 ms tree read, so their own CPU counted as foreign. `scripts/bench-quiet.ts` `foreignCores()` now floors the tree's CPU at the direct child's own CPU from `resourceUsage()` at exit. Bun returns those figures as `bigint` at runtime. Test: `a_stage_shorter_than_one_tree_read_counts_its_own_cpu`. Locally both stages now count their own CPU (4.25 other cores on the loaded host, matching its load).
    - **Attempt 2** ([record](evidence/049-bench-attempt-2.md), run 47195949338, `ea8f736`, AMD EPYC 9V74, 4 CPUs). 25 of 26 stages passed on qualifying runs, including the four that missed in attempt 1 and both short stages. `pack-libraries` failed on a qualifying run: rendering with libraries was 7.5% above bundled, against a 5% limit (`ratio`). Its seven per-process ratios spread from 1.007 to 1.094. In attempt 1, on unchanged code, it read 4.9% (1.029–1.081) and passed. Under the rule, this miss is final.
    - **The hosted runner's hardware changes between dispatches** (Xeon 8573C, then EPYC 9V74). The decision log's revisit condition holds: on unchanged code, figures moved by more than some budgets' margins.
    - **A/B against `v0.4.1` on one runner** ([output](evidence/049-bench-ab-v0-4-1.md), run 47195954888). The new `ab` job of `bench.yml` takes `ab_base` and `ab_files`. Results:
      - Attempt 1's validator and render misses are hardware, not regressions. On that runner, `v0.4.1` itself read `agent-home.compiledUsPerNode` 1.764 (head 1.770, head/base 1.003 [0.967, 1.039]) and `agent-home-elements.usPerNode` 3.500 (head 3.503), both over their budgets.
      - `stream-elements` exited 1 on every side on the runner, and the QuickJS rows were not emitted, so those two are not settled by the A/B. Locally, with the same flags, `stream-elements` runs and reads 3.00× at load 4–13.
    - **Plan 047's 2% budget, A/B against `09cd978`** ([output](evidence/049-bench-ab-09cd978.md), run 47195963864):
      - Document rows: head/base medians 0.984–1.025. Every gated `compiledCpuMs` row is inconclusive: its interval straddles 1.02, and none lies wholly above it.
      - `parents.withUsPerNode` 1.023 [1.009, 1.073], with control 1.016 [1.004, 1.172].
      - **Finding:** `validateCatalog.cpuMs` fails at 1.218 [1.155, 1.963]. It is catalog validation, not a document that uses none of plan 047's additions. Plan 048's catalog additions are the likely cause; unconfirmed.
      - `bench/selection.bench.ts` emitted no rows under `ab.ts`, so `localToggle.256.medianMs` is not settled.
    - **Status after attempt 2.** No clean pass. Under the rule, `pack-libraries`' qualifying miss stopped the task, and the owner chose to judge `wall` and `ratio` budgets against the last release.
    - **[Decision 2026-12-04, 03:00](../decision-logs/2026-12-04-0300-judge-wall-and-ratio-budgets-against-the-last-release.md).**
      - `cpu` and `count` budgets stay fixed limits.
      - A qualifying run that misses a `wall` or `ratio` budget is compared against `--base v0.4.1` on the same runner: three head runs and three base runs, interleaved. The budget fails only if the head misses it more often.
      - When a base run never reaches the budget, the fixed limit stands.
    - **What changed in the code:**
      - `bench/metrics.ts`: `wall` and `ratio` misses only print, so a stage reaches every budget. `LIVEFRAME_BENCH_ENFORCE_WALL` is gone. Under `--json` a met budget prints `budget met (…)`, so a run shows which budgets it reached.
      - `scripts/bench-quiet.ts`: `verdict()` returns `compare`. `softMisses()` masks figures to `#`, so one budget matches across runs and sides. `judge()` applies the counting rule.
      - The base is a worktree of `--base` with its install, its build (the QuickJS child loads a built bundle) and the head's `bench/`.
      - The record lists each compared budget with both counts.
      - `bench.yml` passes `--base` (input, default `v0.4.1`) with full history.
      - Tests: `wall_and_ratio_budgets_are_reported_not_thrown`, `a_missed_wall_budget_fails_only_when_the_head_misses_it_more_often_than_the_base`, and the updated verdict and workflow cases. In `049-acceptance-map.json`, `049.T2.F2` now cites the renamed test.
      - Local smoke run (`--only validator --base v0.4.1`, 5.5 other cores): the comparison ran and the worktree was removed afterwards.
    - **Attempt 3** ([record](evidence/049-bench-attempt-3.md), run 47204076095, `63724f7`, Intel Xeon Platinum 8370C):
      - The validator and render misses were all matched by `v0.4.1` on the same runner (3 of 3 against 3 of 3, and 2 against 3), so they pass.
      - `pack-libraries` read 5.7%; the head missed it 3 times, the base 2, so it failed.
      - The QuickJS rows were "not reached by the base", because the base was not built. That is now fixed.
    - **Attempt 4** ([record](evidence/049-bench-attempt-4.md), run 47207130153, `60100ee`, Intel Xeon 6975P-C):
      - The validator, render and QuickJS stages pass.
      - `pack-libraries` passes: 7.8%, missed twice by each side.
      - Two budgets the base cannot reach fail on their fixed limits:
        - `streamElements, a take per push` read 3.09× against 3×. The head missed it in 3 of 3 re-runs. At `v0.4.1` the bench stops at `stream.take is not a function`: the pull stream is plan 046's.
        - `dom-production`: `/dom` mount ×1.04 (95% 1.01–1.08) against `/react`, a `verdict(ratio, 1)` budget. The head missed it in 0 of 3 re-runs. At `v0.4.1` the bench cannot import `openOverlay` (plan 048).
    - **`pack-libraries` A/B against `v0.4.1`** ([output](evidence/049-bench-ab-v0-4-1-pack-libraries.md), run 47207137354): `render_libraries_ratio` reads 1.057 (base) against 1.071 (head), head/base 1.021 [1.009, 1.026], control 1.002 [0.971, 1.033].
      - The ratio rose by about 1.4 points since `v0.4.1`.
      - On that runner both versions are above the 5% limit.
    - **Across four runner CPUs**, `streamElements, a take per push` read 3.04× (Xeon 8573C), under 3× (EPYC 9V74 and Xeon 8370C), 3.09× (Xeon 6975P-C), and 3.00× on the workstation. It is a 0.5.0 budget with no margin on some hardware.
    - **Status after attempt 4.** No clean pass: two budgets the base cannot reach failed on their fixed limits, so the owner decided (below).
    - **[Decision 2026-12-04, 03:53](../decision-logs/2026-12-04-0353-judge-budgets-newer-than-the-base-by-the-head-majority.md).** A missed budget the base never reaches fails when most of the head's three re-runs miss it. `judge()` applies it. Test cases were added to `a_missed_wall_budget_fails_only_when_the_head_misses_it_more_often_than_the_base`.
      - Under this rule, attempt 4's `dom-production` miss passes (0 of 3).
      - `streamElements, a take per push` still fails (3 of 3), so plan 046 Task 5 is reopened as Task 10a below. Task 10 records again after Task 10a.
    - **Attempt 5: clean pass** ([record](evidence/049-bench.md), run 47217756890, `5a34577`, Intel Xeon 6975P-C, 4 CPUs), after Task 10a.
      - All 26 stages passed on their first, qualifying run. Other processes averaged 0.00–0.36 cores per stage.
      - `streamElements` (Task 10a's denominator): a take per push 2.64× `JSON.parse` + `renderElements`, one take 1.85×, against 3× each.
      - One budget was compared: `dom-production`'s `/dom` mount ratio (×1.04) missed on the recorded run, then in 1 of 3 head re-runs; `v0.4.1` cannot reach it, so the head majority passes it.
      - `scripts/bench-quiet.ts`'s rule line now also states the head-majority case. The committed record predates that wording; its compared-budget table shows the case.
    - **Closures**, each pointing at the record:
      - `plans/backlog.md`: "Re-run the full benchmark suite on a quiet host" and "Re-measure the browser renderer's wall times on a quiet host and make the focus gate load-resistant" are closed. "Phase 1 performance gate: 3 µs per node" gains a measured line that closes plan 036 F12 and plan 037 F5.
      - Plan 025 Task 8 is ticked with a closing note.
    - **Plan 040's log** (`plans/evidence/040-acceptance.md`), regenerated against this record: its 28 pending rows now pass. The first regeneration failed six `037.T8` rows: the four-file conformance command hit its 300 s timeout. `conformance-renderer-browser.test.tsx` alone now takes 472 s on the loaded workstation (39/39 pass), since plan 048's overlay cases; on 2026-11-21 the command took 271 s. `040-acceptance-map.json` gives `037.T8` `timeout 1500`, as `049-acceptance-map.json` already does for the same file.
    - **Task 9's log** (`plans/evidence/049-acceptance.md`), regenerated: 675 pass, 0 fail, 32 n/a; the 25 pending rows all belong to Tasks 11–14.
    - **Plan 047's 2% budget** is settled as far as the hosted A/B can settle it ([output](evidence/049-bench-ab-09cd978.md)). No document row is a regression: none lies wholly above 1.02, and every gated row is inconclusive (medians 0.984–1.025). `bench/selection.bench.ts` emitted no rows under `ab.ts`, so `localToggle.256.medianMs` is unsettled; its budget passed in the record. The `validateCatalog.cpuMs` finding (1.218 [1.155, 1.963]) goes to Task 14's sweep.
    - `bun run check`: passes when each failing file is run alone. Under the workstation's load, full runs failed only in browser files (`renderer-browser`, `cli-mcp`, `conformance-renderer-browser`), each of which passes alone. Two earlier full runs this task passed: 2,709 and 2,711 tests.

- [x] Task 10a: Make `streamElements` with a take per push hold its 3× budget on every runner (found by Task 10; reopens plan 046 Task 5)
  - Acceptance Criteria:
    - Functional:
      - `bench/stream-elements.bench.ts`, `streamElements, a take per push`, reads at most 3× `JSON.parse` + `renderElements` with margin: at most 2.7× on the workstation and on the hosted runner. The limit does not move; the denominator is now what a host that waits for the whole text pays (amended 2026-12-04 by [decision](../decision-logs/2026-12-04-0427-measure-the-element-stream-against-parse-and-render.md), after the investigation below; it read `renderElements` before).
      - The pull stream's contract (spec §7.2) is unchanged:
        - every taken tree is valid and fits `limits.bytes` (`taken_trees_fit_the_byte_budget`);
        - `end()` equals `renderElements` (`stream_end_equals_renderElements`);
        - tree-rule parity holds (`tree-rule-parity.test.ts`).
    - Performance: `bench/ab.ts 60100ee bench/stream-elements.bench.ts --gate stream.agentHome.streamCpuMs` shows head/base below 1, or the wall ratio row drops below 2.7×. The `renderElements` rows do not regress.
    - Code Quality: the change stays in `src/sdk/stream.ts`'s stream build, or, under the amended criterion, in the bench. No new export.
    - Security: law 2. Every taken tree still passes the byte budget and the compiled validator.
  - Approach:
    - Skills to Use: `liveframe-execution` (`references/sdk.md`); `investigate-first` (find where take per push spends its time before changing anything).
    - Documentation Reviewed: plan 046 Task 5 notes. The byte-budget fix (`shell()` measuring each drawn shell's bytes with `walkJson`) moved the ratio from 2.75× to 2.90×, "so its 3 times budget has a thin margin". Evidence: `plans/evidence/049-bench-attempt-1.md` (3.04×), `049-bench-attempt-4.md` (3.09×).
    - Chosen Approach: profile one take per push over the agent-home document. Then remove repeated work across takes, for example re-measuring shells whose bytes have not changed since the last take.
  - Test Cases to Write:
    - The existing stream contract tests above must still pass. Add a test only if the change adds a cache, and make it fail when a cached measure goes stale (a shell that grows between two takes).
  - Notes (investigation 2026-12-04; not ticked):
    - **Workstation timings** (agent-home, 64-character chunks, 400 runs each, load average about 4): `renderElements` 2.18 ms; push only 5.66 ms; one take 5.08 ms; a take per push 6.65 ms, which is 3.05×.
    - **CPU profile** (`bun --cpu-prof`, 3,000 take-per-push streams):
      - `push` is 77.8% inclusive and `take` 17.8% (`snapshot` 13.4%, `streamPatch` 4.0%).
      - Inside push, the costs `renderElements` also pays: `whole` (17.0%), `openNode` (7.1%) and the converters (about 11%).
      - The costs only the stream pays come from reading JSON text, about 30%: `JSON.parse` of non-element containers 8.4%, `feed` 6.7%, `setMember` 5.1%, `scanRaw` 4.8%, `scanString` 1.3%.
      - The bench gives `renderElements` an already parsed document. Its own floor line, `JSON.parse` + `renderElements`, reads about 1.17× `renderElements`.
    - **Take-side waste is small.** `snapshot`'s own time (4.2%, the `shown.slice()` copies and count updates) and `shell`'s own time (2.5%) are the parts a take repeats. A shell's `checkNode` (2.2%) and byte walk (2.1%) already run once per node. Removing all of it saves at most about 7%, short of the 13% needed for 2.7×.
    - **A shortcut that was considered and rejected:** parsing an element object natively when it closes in the same chunk would cut the reader's cost at 64-character chunks. A model's stream arrives in a few characters per chunk, though, so it would only move the bench, not the product.
    - **Finding for the owner:** the 3× budget compares a stream that reads text with a render that does not. Most of the 2.15–3.09× spread across hosts is the cost of reading JSON in JavaScript against native parsing, which varies by CPU. Task 10a cannot reach 2.7× without changing what the budget measures or what it allows.
  - Notes (executed 2026-12-04):
    - **[Decision 2026-12-04, 04:27](../decision-logs/2026-12-04-0427-measure-the-element-stream-against-parse-and-render.md).** The owner chose to compare the stream with `JSON.parse` + `renderElements`. The limit stays 3×.
    - **Bench.** `bench/stream-elements.bench.ts` times `JSON.parse` + `renderElements` in each batch, next to the stream.
      - Both stream budgets (a take per push, one take) divide by it.
      - `renderElements` alone is still printed and recorded as `stream.agentHome.renderMs`; the new metric is `stream.agentHome.parseRenderMs`.
      - The unused `measure()` helper was removed.
      - The expression row is unchanged.
    - **Task 10a ratio** (workstation, load average about 4): a take per push 2.48× and one take 1.83× `JSON.parse` + `renderElements`. On the same host before the change they read 3.05× and 2.15× `renderElements`. The hosted-runner figure is in Task 10's record.
    - The stream code is unchanged, so `taken_trees_fit_the_byte_budget`, `stream_end_equals_renderElements` and tree-rule parity are untouched. `plans/evidence/049-scale-baseline.md`'s class table names the new denominator and the shifted line numbers.
    - `bun run check` after the harness fix (2026-12-04, host loaded): build, gen check, typecheck, lint and format pass. Tests: 2,709 pass, 6 skip, 1 fail of 2,716. The failure, `dialog_exit_animates_then_unmounts_and_reduced_motion_skips_exit` in `proof/tests/renderer-browser.test.tsx`, was a navigation timeout; this task does not touch the file. Rerun alone, it passed 15 of 15.

- [x] Task 11: Run the agent acceptance test on the 0.5.0 paths
  - Acceptance Criteria:
    - Functional:
      - A fresh agent works from only the packed archives' READMEs and docs, the `liveframe mcp` tools and a demo-shaped host built by `scripts/agent-acceptance/prepare.ts`. Using the APIs as plans 043–048 shipped them, it:
        1. starts authoring with an explicit runner (LF-26) and writes a widget that uses an array in local state with a bulk selection (LF-43), a layout prop new in 0.5.0 (LF-45), a declared icon name (LF-51) and a navigation intent (LF-48), then validates, renders and captures it;
        2. runs `liveframe check` on a directory of documents with one deliberate failure and fixes it from the reported migration heading (LF-63);
        3. installs the widget, places it with a pinned hash (LF-19), and sees a swapped package refused;
        4. builds the browser side with the client transport helper (LF-62) on a session-backed host (LF-28), fires two fast emits and sees both take effect (LF-42), and sees an irreversible action refused without confirmation and dispatched once with it (LF-22, LF-23).
      - A step whose LF item was declined is dropped with a note. The transcript, tool calls and outcome are in `plans/evidence/049-agent-acceptance.md`.
    - Performance: n/a.
    - Code Quality: scripted parts extend `scripts/agent-acceptance/` (`prepare.ts`, `mcp-session.ts`, `digest-run.ts`); nothing is copied.
    - Security: law 4 — the transcript shows that no MCP tool dispatched an action, that the swapped package ran no code, and that the unconfirmed intent never reached `dispatch`.
  - Approach:
    - Skills to Use:
      - `liveframe-execution`.
      - `run` — the demo-shaped host.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - Plan 040 Task 6 and `plans/evidence/040-agent-acceptance.md` (the four-path pattern and its two host-guide discrepancies).
    - Options Considered:
      - Rely on the per-plan tests — rejected: they prove the code, not that an outsider can use it from the docs.
    - Chosen Approach:
      - The established fresh-agent pattern on the 0.5.0 paths. A capability gap is a finding; the owner decides whether it is fixed before the candidate.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `plans/evidence/049-agent-acceptance.md`.
      - `scripts/agent-acceptance/prepare.ts` and `scripts/agent-acceptance/fixtures/*` (extended for the paths above).
  - Test Cases to Write:
    - n/a — acceptance run.
  - Notes (executed 2026-12-04):
    - **Record.** The [acceptance transcript](evidence/049-agent-acceptance.md) records all four paths. A fresh agent ran them against archives packed from `50726ee`, which still read `0.4.1` until Task 12. All four passed, and no step was dropped. Raw calls, captures, logs and the agent's scripts are local under `evidence/049-agent-acceptance/`.
    - **`prepare.ts` extended.** The host now:
      - uses `starter.ui@2` plus a selection-carry primitive (`fixtures/row-picker.tsx`);
      - offers `tasks.archive`, a confirm-required, irreversible action that takes a selection;
      - logs every runner and `dispatch` call at `GET /debug/log`;
      - ships `mcp.config.ts` without a runner, a `stored/` directory with one bad pin, and no browser client.
      
      The earlier fixtures (`libraries/rows`, the notes draft, the guide's hello widget) are retargeted to `starter.ui@2`. The generated `app.ts` now exports `validatorFor`.
    - **Law 4 held.** No MCP tool dispatched. The swapped package was refused as `hash-mismatch` with no runner call. The unconfirmed archive never reached `dispatch`; once confirmed, it dispatched once.
    - **Findings for Task 13** (the transcript has file:line for each):
      - **F1, P1 candidate.** The demo host pairs `fileStore` claims with an in-memory `ServedStore`. After a restart, every intent is refused as `duplicate` until the served revision passes the stored claim revision.
      - **F2.** LF-23's "at most once" holds within one revision only; `idempotencyKey` is the cross-revision guard.
      - **F3.** `liveframe check` names no migration heading in 0.5.0, because no register entry lists `documents`.
      - **F4–F9.** Documentation and CLI gaps: `check` needs catalog and capabilities files; `docs/demo-agent.md` is out of date; `docs/mcp.md`'s first config uses `workerRunner()`; the CLI usage lists only `gen`; capture widths are hard to discover; minor digest and pack gaps.
      
      Task 13 is amended to list them.
    - `bun run check` (2026-12-04, load average 21–23) passed build, gen check, typecheck, lint and format. Tests: 2,697 pass, 6 skip, 14 fail, and the run reached its 1,500 s timeout. The failures the log names are all in `packages/starter/src/__tests__/browser.test.ts`, after Chromium closed under load (`newPage: Target page, context or browser has been closed`). This task does not touch that file. Rerun alone, it passed 26 of 26.

- [x] Task 11a: Keep the demo host's served revisions across a restart (Task 11 finding F1)
  - Acceptance Criteria:
    - Functional: after a restart, and after a placement is placed again and the host restarted, the demo host dispatches the next intent. No `intent-refused` event is raised.
    - Performance: n/a.
    - Code Quality: the demo host keeps its served records in a `ServedStore` of its own that passes `servedSuite()`. No library change.
    - Security: law 4 unchanged. A claim still refuses a repeated `intentId` within a revision.
  - Approach:
    - Skills to Use: `liveframe-execution`; `surgical-patch`.
    - Cause: `fileStore` keeps intent claims on disk with their revision, and refuses a claim at an older revision (`src/store/claims.ts:13`). The demo host kept its `ServedStore` in memory (`memoryServedStore()`), so its revisions began again at 1 after a restart, and every intent was refused as `duplicate`. The replaced-placement `floors` map was in memory too.
    - Chosen Approach: put served records on disk beside the `fileStore`, and persist the floors. Options rejected:
      - Clearing claims at start-up: it would reopen double submits across a restart.
      - Seeding revisions from the claims: the `Store` interface does not expose them.
  - Test Cases to Write:
    - `intents_after_restart_are_not_refused_as_duplicates` (`examples/demo-host/tests/state.test.ts`). It failed before the fix ("Pressed 2 times"), and fails again if the floors are not reloaded.
    - `demo_served_store_passes_served_suite` (`examples/demo-host/tests/served-store.test.ts`).
  - Notes (executed 2026-12-04):
    - `examples/demo-host/served-store.ts` adds `fileServedStore(dir)`:
      - one JSON file per key, named by the key's SHA-256;
      - compare-and-set serialised per key in one process;
      - writes through a temporary file renamed into place;
      - keys outside 1 to 512 code points rejected at `/key`.
      
      `servedSuite()` caught a missing key check before it passed.
    - `server.ts` uses that store under `.data/served/` and keeps the replaced-placement floors in `.data/floors.json`.
    - `scripts/agent-acceptance/prepare.ts` copies the new file, and the acceptance host still builds and typechecks.
    - Docs: `docs/host.md` "Double submits" now says what a claim at an older revision does and that served revisions must last as long as claims. `examples/demo-host/README.md` names `.data/served/`. No spec change: §7.4 already states the claim rule.
    - `demo:test`: 116 pass. `bun run check` (load average 25–28): 2,711 pass, 6 skip, 0 fail.

- [x] Task 11b: Say that a claim holds within one revision, and run each demo operation once per emit (Task 11 finding F2)
  - Acceptance Criteria:
    - Functional: in the demo host, one emit whose origin is posted again at a newer revision runs its operation once and gets the first result; the next emit runs it again.
    - Performance: n/a.
    - Code Quality: no library change. The spec, `docs/host.md`, `docs/adopters-0.5.md` (LF-23), `docs/security-checklist.md` and `docs/security.md` say "at most once per revision" and name `idempotencyKey` as the guard across revisions.
    - Security: law 4 unchanged. Claims still refuse a repeated `intentId` within a revision.
  - Approach:
    - Skills to Use: `liveframe-execution`; `surgical-patch`.
    - Cause: the reference stores keep claims for the newest revision only (`src/store/claims.ts:12`), as §7.4 allows. The docs and §7.7 H2b said one intent id dispatches at most once, without the revision. The `idempotencyKey` (§7.7) leaves the revision out, but the demo's `dispatch` ignored it.
    - Chosen Approach: correct the wording, and have the demo's `dispatch` keep each result by viewer and `idempotencyKey` for as long as the state the operation changed (memory). Options rejected:
      - Keeping claims across revisions in the reference stores: §7.4 bounds claims by revision on purpose, and a poster who can move a revision can as easily mint a new id. Not a 0.5.0 change.
  - Test Cases to Write:
    - `one_emit_runs_its_operation_once_across_revisions` (`examples/demo-host/tests/intents.test.ts`). It fails when `dispatch` bypasses the kept results.
  - Notes (executed 2026-12-04):
    - `examples/demo-host/server.ts`: the operations move to `operate`; `dispatch` returns the kept promise for a known viewer and key, so concurrent repeats share one run. An origin without a key runs as before.
    - `scripts/agent-acceptance/prepare.ts` logs every `dispatch` call at the new signature; the archive branch now runs once per emit.
    - Spec §7.7: H2b and the session-intents paragraph say "within one revision", and a new **Claims and revisions** bullet says what a moved revision does and that the idempotency key is the guard across revisions. This corrects the wording; the behaviour is unchanged.
    - `demo:test`: 117 pass. `bun run check` (load average 22–24): 2,711 pass, 6 skip, 0 fail.
    - `plans/evidence/049-acceptance-map.json` maps Tasks 11a and 11b. Task 11a's bullets had not been mapped; its demo tests are cited by file, as the map finds only the library's tests.

- [x] Task 11c: Say what a `liveframe check` failure without a heading means, and where a pin's hash comes from (Task 11 finding F3)
  - Acceptance Criteria:
    - Functional: `docs/packages.md` and `docs/compatibility.md` say that a failure without `migration` is a wrong document to fix at its pointer, and that 0.5.0 names no heading. `docs/packages.md` says a pin is copied from the approved package's `hash` (its stored document, `pack()` or `pack_draft`), never typed, and names `packageHash` to check a copy.
    - Performance: n/a.
    - Code Quality: no library change and no register change.
    - Security: n/a. A hand-typed pin still fails closed.
  - Approach:
    - Skills to Use: `liveframe-execution`; `surgical-patch`.
    - Cause: in 0.5.0 no register entry lists `documents`, so `liveframe check` names no heading. That is correct: every removed or changed 0.5.0 entry is an API or behaviour change, and `widget.hash` is an added field. The docs described the heading but not its absence, and gave no source for a pin's hash.
    - Chosen Approach: document both. Option rejected: a `documents` entry for `/widget/hash`, because no 0.5.0 break makes a stored placement invalid, so the heading would explain nothing.
  - Test Cases to Write:
    - `a_hand_typed_pin_fails_at_its_pointer_with_no_heading_and_the_package_hash_fixes_it` (`src/__tests__/cli-check.test.ts`): the shipped registers list no stored-document break; the acceptance run's hand-typed pin fails at `/widget/hash` without `migration`; the stored package's `hash` passes.
  - Notes (executed 2026-12-04):
    - The test fails if a release register gains a `documents` entry, which is when the two docs need changing.
    - `bun run check`: 2,712 pass, 6 skip, 0 fail.

- [x] Task 11d: Say which documents `liveframe check` needs the catalog for, and how a host that builds it in code writes the files (Task 11 finding F4)
  - Acceptance Criteria:
    - Functional: `docs/packages.md` says the two flags go together, what is checked without them, that a theme or design system uses only the catalog (with a valid empty capabilities file to check those alone), and shows a host writing its validated catalog and capabilities as JSON. `docs/compatibility.md` links to it.
    - Performance: n/a.
    - Code Quality: no CLI or library change.
    - Security: n/a. `check` still reads only and runs no widget code.
  - Approach:
    - Skills to Use: `liveframe-execution`; `surgical-patch`.
    - Cause: a theme is checked against the catalog's vocabulary, so it cannot be checked without one, and the CLI takes the flags as a pair. The docs named the flags but not which documents need them, nor how to get the files when the catalog is built in code. The agent found `JSON.stringify(catalog)` by itself.
    - Chosen Approach: document it. Option rejected: accepting `--catalog` without `--capabilities` in 0.5.0, a CLI change in the release candidate for what an empty capabilities file already does.
  - Test Cases to Write:
    - `a_catalog_and_capabilities_built_in_code_are_written_for_check` (`src/__tests__/cli-check.test.ts`): the validated values written as JSON check themes through the CLI, so does the empty capabilities file, and without the flags a style record's body is not checked.
  - Notes (executed 2026-12-04):
    - Writing the doc found a gap: without the flags, a style record passes on its own fields with its body unchecked, while a bare theme fails. The doc now says so, and the test pins it. Task 13 decides whether 0.5.x should fail such a record instead (finding F4 in `plans/evidence/049-agent-acceptance.md`).
    - `bun run check`: 2,713 pass, 6 skip, 0 fail. An earlier run at load 27 timed out `starter_overlays_open_in_the_surface_portal_after_hydration` (5 s); its file passed 26 of 26 twice alone.

- [x] Task 11e: Bring `docs/demo-agent.md`'s intent step up to 0.5 (Task 11 finding F5)
  - Acceptance Criteria:
    - Functional: the walkthrough's intent body carries `intentId`, says when to add `confirmed` and what `accepted` does, and says what each status means: 409 stale, 400 malformed, forged or unoffered, and 200 for a well-formed post the host refuses without dispatching.
    - Performance: n/a.
    - Code Quality: no demo or library change. A demo test holds each claim.
    - Security: law 4 unchanged. The doc still tells the agent not to send intents unless the operator asks, and to send `confirmed` only after the operator approves.
  - Approach:
    - Skills to Use: `liveframe-execution`; `surgical-patch`.
    - Cause: the intent step predates 0.5. Its body had no `intentId`, so the demo host refuses it, and it said a refused intent is 400.
    - Chosen Approach: rewrite the step from what the demo answers, probed first. The runner paragraph stays: the demo's own `mcp.config.ts` does use `workerRunner()`, and the doc already says to run only trusted drafts (F6 covers the MCP guide).
  - Test Cases to Write:
    - `the_agent_walkthrough_intent_body_and_statuses_hold` (`examples/demo-host/tests/intents.test.ts`).
  - Notes (executed 2026-12-04):
    - The probe found two facts the old step missed. A refused post still raises the revision, so the agent must copy the origin from the newest frame. Within one answer the first frame is a whole tree and each later one a patch, with or without `accepted`. Both are now in the doc and the test.
    - The closing line now names `.data/` and served surfaces, which persist since Task 11a.
    - `bun run check`: 2,712 pass, 6 skip, 1 fail: `authoring_results_match_mcp_json` hit its 100 ms render timeout at load 22. That test is untouched here and passed 3 of 3 alone. Task 11f's full check covers these files unchanged.

- [x] Task 11f: Lead the MCP guide with an isolated runner (Task 11 finding F6)
  - Acceptance Criteria:
    - Functional: the first `liveframe mcp` config in `docs/mcp.md` uses `quickjsRunner()`, its install step adds the package, and the `runner` bullet says the runner check accepts `workerRunner()` and `inProcessRunner()`, which run drafts with the server's permissions.
    - Performance: n/a.
    - Code Quality: the guide's config is still the fixture `mcp_guide_config_starts_and_lists_the_tools` starts, so the copied text runs.
    - Security: law 1 unchanged; the guide no longer leads an untrusted agent's host to a runner with process permissions.
  - Approach:
    - Skills to Use: `liveframe-execution`; `surgical-patch`.
    - Cause: the guide's first config, the one hosts copy, passed `workerRunner()`. That satisfies the 0.5 runner check (LF-26) while running drafts with the server's permissions, and the isolated example came later.
    - Chosen Approach: swap the first config to `quickjsRunner()` and fold the later QuickJS example into a pointer to it. Option rejected: a warning for an explicit `workerRunner()`, which the server cannot tell apart from any other runner a host passes.
  - Test Cases to Write:
    - `mcp_guide_config_starts_and_lists_the_tools` (`src/__tests__/mcp-guide.test.ts`) now also asserts that the first config uses `quickjsRunner()` and comes before any `workerRunner()` in the guide.
  - Notes (executed 2026-12-04):
    - `docs/migration-0.5.md` already leads with `quickjsRunner()`; no change there.
    - `bun run check` (load average 26–32): 2,713 pass, 6 skip, 0 fail. The run also covers Task 11e's files unchanged.

- [x] Task 11g: List every command in the CLI's usage text (Task 11 finding F7)
  - Acceptance Criteria:
    - Functional: `liveframe` with no command, an unknown one, `preview` without `capture`, or `--help` exits 2 with every command's usage line: `gen`, `check`, `check-packages`, `migrate`, `preview capture` and `mcp`. A known command's own usage error is unchanged.
    - Performance: n/a.
    - Code Quality: the list is built from each command's existing usage constant, so a changed flag shows in both places.
    - Security: n/a.
  - Approach:
    - Skills to Use: `liveframe-execution`; `surgical-patch`.
    - Cause: `main` fell through to `gen` for anything it did not recognise, so the only usage an agent saw was `gen`'s.
    - Chosen Approach: throw the combined usage when the first argument is not `gen` after the other commands are matched. Option rejected: a `--help` that exits 0, a new behaviour for 0.5.0 that nothing needs.
  - Test Cases to Write:
    - `cli_without_a_known_command_lists_every_command` (`src/__tests__/sdk-gen.test.ts`).
  - Notes (executed 2026-12-04):
    - Spec §13's CLI paragraph says what no command or an unknown one prints. `mcp`'s usage line became a constant so it is not written twice.
    - `bun run check` (load average 17–25): 2,714 pass, 6 skip, 0 fail.

- [x] Task 11h: Build the checkout in the peer-floor copy (CI failure on the candidate commit)
  - Acceptance Criteria:
    - Functional: `bun scripts/release/peer-floors.ts` passes all three floors. `mcp_guide_config_starts_and_lists_the_tools` starts the guide's QuickJS config in the floor copy.
    - Performance: n/a.
    - Code Quality: the floor copy builds the way CI's checkout does. The test and the guide keep the isolated runner.
    - Security: n/a.
  - Approach:
    - Skills to Use: `liveframe-execution`; `surgical-patch`.
    - Cause: CI run 47408255345 failed on `2428b0a` in the peer-floors step. Task 11f made the guide config start `quickjsRunner()`. The runner's child loads `@arnilo/liveframe/runner-kit.bundle.js`, which exists only in a built `dist/`. The floor copy took the sources but never built them, so the child exited before it was ready.
    - Chosen Approach: run `bun run build` in the copy after install. Options rejected: copying the root `dist/` (it may be absent or stale), and taking QuickJS out of the guide config (that undoes F6).
  - Test Cases to Write: none new. The floor run itself proves it: `mcp_guide_config_starts_and_lists_the_tools` failed in the copy before the build and passes after it.
  - Notes (executed 2026-12-05):
    - Reproduced locally: the child failed with "Cannot find module '@arnilo/liveframe/runner-kit.bundle.js'". After the change, all three floors pass (see the [release-candidate record](evidence/049-release-candidate.md)).

- [x] Task 12: Bump to `0.5.0-rc.1`, set the 0.5.0 API baselines, publish under `next` and verify from the registry — stopped and moved to plan 056 ([decision](../decision-logs/2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md))
  - Acceptance Criteria:
    - Functional:
      - Prerequisite, before the tag: all four packages' trusted publishers still allow `npm publish` and `npm dist-tag`.
      - One commit: all four packages at `0.5.0-rc.1`, companions peering on `~0.5.0-0`; `src/__tests__/workspace.test.ts`, the companion READMEs and `bun.lock` updated; baselines `0.5.0.json`, `0.5.0-runner-quickjs.json`, `0.5.0-starter.json` and `0.5.0-a2ui.json` generated from the checkout; empty `register-0.5.1*.json`; `api-stability.test.ts` switched to the 0.5.0 baselines with the earlier baselines and registers kept as history.
      - `release:versions --tag v0.5.0-rc.1` passes. With the owner's go, the tag is pushed and the protected workflow publishes all four packages under `next` with provenance.
      - From a fresh directory: each package's archive gate against the registry; the installed API against the baselines; `getting-started-test.ts --registry` and `demo-test.ts --registry`; `npm audit signatures --include-attestations` with an empty cache; `npm view <pkg> dist-tags` for all four reads `next` = `0.5.0-rc.1`.
      - `plans/evidence/049-release-candidate.md` records the commands and outputs.
    - Performance: n/a.
    - Code Quality: CI publishes; no manual publish.
    - Security: every package has provenance attestations at `0.5.0-rc.1`.
  - Approach:
    - Skills to Use:
      - `liveframe-execution`.
      - `verify-and-stop`.
    - Library Documentation to Check Before Implementation:
      - npm trusted publishing and `npm dist-tag` (`find-docs`, the npm CLI version `publish.yml` pins): re-check at execution, as plan 040 Task 7 did with npm 12.2.1.
    - Documentation Reviewed:
      - Plan 040 Task 7 and its notes; `plans/evidence/040-release-candidate.md`; `.github/workflows/publish.yml`; `docs/compatibility.md` "Release process"; `scripts/release/versions.ts` (the exact companion peer range rule).
    - Options Considered:
      - Generate the baselines after the final tag — rejected for the reason plan 040 gives: baselines in the bump commit pin the API before anything can drift.
    - Chosen Approach:
      - The established release-candidate pattern.
    - API Notes and Examples:
      ```sh
      bun run build && bun scripts/release/api-surface.ts . --out scripts/release/api/0.5.0.json --from "v0.5.0-rc.1 checkout"
      git tag v0.5.0-rc.1 && git push origin main v0.5.0-rc.1   # owner's go
      ```
    - Files to Create/Edit:
      - `package.json` and `packages/*/package.json`; `packages/*/README.md`; `bun.lock`; `src/__tests__/workspace.test.ts`.
      - `scripts/release/api/0.5.0*.json` (×4); `scripts/release/api/register-0.5.1*.json`.
      - `src/__tests__/api-stability.test.ts`; `docs/compatibility.md`; `plans/evidence/049-release-candidate.md`.
  - Test Cases to Write:
    - `baseline_0_5_0_matches_the_checkout_through_the_0_5_1_register`, one per package.
    - `register_0_5_1_holds_only_additive_entries`.

      Each breaks on an unregistered declaration change.
  - Notes (stopped 2026-12-05):
    - The bump commit puts all four packages at `0.5.0-rc.1` with the companions on `~0.5.0-0`, generates the four `0.5.0*.json` baselines from the checkout and adds four empty `register-0.5.1*.json`. `api-stability.test.ts` now checks the checkout against the 0.5.0 baselines (one test per package) and keeps the old test names as baseline-to-baseline checks of the 0.4.1 to 0.5.0 transition, so the earlier acceptance maps still resolve.
    - Locally: `release:versions` passed, `bun run check` passed on its third run (2,719 passed, 6 skipped, 0 failed), and `guide:test`, `demo:test` (118 of 118) and all four archive gates passed. The first two check runs and the first core gate failed only on timeouts and render limits at load 35–44; every failing file passed when rerun. See [the record](evidence/049-release-candidate.md).
    - Finding for Task 14: three `liveframe mcp` servers started by this repo's tests were still running with no parent, one using a full core for 22 hours. A cut-short `cli-mcp` run can leave its server behind.
    - The owner confirmed the trusted publishers and approved the push. `2428b0a` went to `main`. CI run 47408255345 failed in peer floors (fixed by Task 11h, `7b9c74a`). CI run 47422496813 passed every gating step, then hit the `check` job's 75-minute limit during the bench step. Its rerun was cancelled when the owner halted the release. No tag was pushed and nothing was published.
    - The owner halted 0.5.0 and moved this task and Task 13 to plan 056 ([decision](../decision-logs/2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md)). The bump's code was reverted: versions are back at `0.4.1`, the `0.5.0*.json` baselines and `register-0.5.1*.json` are deleted, and `api-stability.test.ts` and `docs/compatibility.md` are as they were before the bump. [The record](evidence/049-release-candidate.md) keeps what was run.
    - For plan 056: the CI `check` job takes 72.5–75.8 minutes against a 75-minute limit.

- [x] Task 13: Review readiness with the owner, then publish `0.5.0` and verify it from the registry — moved to plan 056 ([decision](../decision-logs/2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md))
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/049-release-readiness-review.md` lists every item as `fixed` with evidence, `declined` with its decision log, or `deferred` with the owner's approval: every LF item and backlog item that plans 043–049 hold; every open backlog P1; every impact finding of plans 043–048; Task 11's acceptance findings F1–F9 (`plans/evidence/049-agent-acceptance.md`); Task 10's budget table; Task 7's audit result; Task 6's platform result; Task 12's registry verification; the four laws reviewed against those rows. The owner answers go or no-go, recorded verbatim. A deferral past 0.5.0 gets a decision log.
      - After the go: all four packages at `0.5.0`, peers `~0.5.0`, `CHANGELOG.md` dated; baselines regenerated only if a declaration changed since the candidate; `release:versions --tag v0.5.0`, `bun run check`, `release:gate`, peer floors and `demo:test` pass on the commit; the tag is pushed, CI publishes under `latest`, and `next` moves to `0.5.0`.
      - In the release commit (found in Task 8): `SECURITY.md` names 0.5.x as supported, and `no_doc_presents_a_later_release_item_as_shipped` checks the releases after 0.5.0. The readiness review lists the `cross-spawn` dev advisory (GHSA-ghv9-86vm-4v8m) as fixed or deferred.
      - Task 12's registry verification is repeated and recorded in `plans/evidence/049-release.md`. `roadmap.md` §3 records Phase 7's 0.5.0 as published.
    - Performance: cites Task 10.
    - Code Quality: CI only.
    - Security: provenance verified for each package; the four laws reviewed in the readiness document.
  - Approach:
    - Skills to Use:
      - `liveframe-execution`.
      - `verify-and-stop`.
      - `create-decision-log` — for the go and for deferrals.
    - Library Documentation to Check Before Implementation:
      - none beyond Task 12.
    - Documentation Reviewed:
      - `plans/evidence/040-release-readiness-review.md` (sections: owner go, release scope, open P1 backlog, impact findings, budget evidence, registry verification, four laws); `plans/evidence/040-release.md`; `decision-logs/2026-11-22-0347-go-on-0-4-0.md`.
    - Options Considered:
      - Separate review and publish tasks — merged, as plan 040 did: the publish is mechanical once the go is given, and the go stays a hard stop inside the task.
    - Chosen Approach:
      - The established readiness review and final-release pattern.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `plans/evidence/049-release-readiness-review.md`; `plans/evidence/049-release.md`.
      - `package.json` (×4); `packages/*/README.md`; `bun.lock`; `src/__tests__/workspace.test.ts`; `CHANGELOG.md`; `docs/compatibility.md`.
      - `scripts/release/api/0.5.0*.json` (only if changed); `roadmap.md`; `decision-logs/<date>-go-on-0-5-0.md`.
  - Test Cases to Write:
    - n/a — release verification. Task 12's API tests re-run on the final commit.

- [x] Task 14a: Complete the 0.5.0 security audit for plans 043–048, and state the recorded benchmark run in the release process (Task 14 findings F1 and F5)
  - Acceptance Criteria:
    - Functional:
      - `docs/security.md` § "0.5.0 audit" has a bullet for LF-35, LF-36, LF-39, LF-42, LF-43, LF-45 and LF-63. Each bullet names the law it touches and cites at least one rejection test, each name with its own link, so `security_guide_citations_name_existing_tests` checks every one.
      - `docs/compatibility.md`'s 1.0 criterion says what "a clean quiet-host benchmark pass" means since the 2026-12-03 and 2026-12-04 decisions, and the release checklist has a step for the recorded run (`bench.yml` dispatched on the commit to tag, judged against the last release).
    - Performance: n/a — documentation.
    - Code Quality: docs only. The one acceptance-map needle that quotes the 1.0 criterion follows the new text.
    - Security: this task is the audit; no claim without a test that fails when the law is broken.
  - Approach:
    - Skills to Use: `liveframe-execution`.
    - Library Documentation to Check Before Implementation: none.
    - Documentation Reviewed: the laws tables of plans 044, 046, 047 and 048's impact analyses; `src/__tests__/security-guide.test.ts:12-39` (the citation form).
    - Options Considered: hand the bullets to plan 056 Task 4 — not selected by the owner; that task reviews plans 050–057 only.
    - Chosen Approach: one bullet per item, in plan order, from the rejection tests the plans already named.
    - API Notes and Examples: n/a.
    - Files to Create/Edit: `docs/security.md`; `docs/compatibility.md`; `plans/evidence/049-acceptance-map.json` (row `043.T4.F4`'s needle).
  - Test Cases to Write:
    - none new. `security_guide_citations_name_existing_tests` covers every new citation.
  - Notes (executed 2026-12-17):
    - Seven bullets added, with 20 citations. The citation check reads only the first name after a link, so each name got its own link. Mutation check: renaming one cited test to `held_emit_bogus_name` failed `security_guide_citations_name_existing_tests` ("cites held_emit_bogus_name, which src/__tests__/surface-core.test.ts does not declare"). Before the per-name links, the same mutation passed, which is why they were added.
    - LF-36's bullet cites `taken_trees_fit_the_byte_budget` and refers to the transport bullet for the tampered-patch test it already cites.
    - `docs/compatibility.md`: the 1.0 criterion keeps the scope decision's words and adds the definition, linking decisions 2026-12-03 and 2026-12-04 01:50. The release checklist gains step 2 (the recorded run, with both judging decisions linked). Steps 3–6 are renumbered, and nothing cites them by number.
    - `049-acceptance-map.json` row `043.T4.F4` now quotes "- a clean quiet-host benchmark pass, which since 0.5.0 means".
    - Tests: `security-guide`, `docs-links`, `docs-wording`, `docs-spec-structure` and `acceptance-script` pass (31). Rows `049.T14a.*` are mapped in `049-acceptance-map.json`. `bun run check`: see Task 14's notes.

- [x] Task 14b: Let the hosted A/B job run browser stages and QuickJS rows (Task 14 finding F2)
  - Acceptance Criteria:
    - Functional:
      - `.github/workflows/bench.yml`'s `ab` job installs the three Playwright browsers and builds the head, as the record job does (`:36-38`).
      - `bench/ab.ts` builds its base worktree after installing it, as `scripts/bench-quiet.ts` does, so the QuickJS child finds its bundle on both sides.
    - Performance: n/a — the A/B reports; it gates nothing. The job runs longer by one install and two builds.
    - Code Quality: two workflow lines and one driver line. No new script.
    - Security: n/a — no runtime path; the workflow keeps `permissions: contents: read`.
  - Approach:
    - Skills to Use: `surgical-patch`; `liveframe-execution`.
    - Library Documentation to Check Before Implementation: none; the steps copy the record job of the same workflow.
    - Documentation Reviewed: `plans/evidence/049-bench-ab-09cd978.md` (every `selection` run exited 1 on both sides); Task 10's notes (QuickJS rows not emitted); backlog "Re-run the full benchmark suite on a quiet host", plan 052 F7 (its 2% A/B gates go to plan 056 Task 6).
    - Options Considered: build the base only in the workflow — not selected: a local `ab.ts` run against a tag would still miss the QuickJS bundle.
    - Chosen Approach: the same setup on both sides of the A/B as in the recorded run.
    - API Notes and Examples: n/a.
    - Files to Create/Edit: `.github/workflows/bench.yml`; `bench/ab.ts`; `src/__tests__/bench-harness.test.ts`.
  - Test Cases to Write:
    - `ab_job_installs_browsers_and_builds_both_sides`: fails if the `ab` job loses either step or `ab.ts` stops building the base.
  - Notes (executed 2026-12-17):
    - `ab_job_installs_browsers_and_builds_both_sides` failed with the workflow and driver changes stashed, and passes with them (`bench-harness.test.ts`: 17 pass).
    - Local smoke: `bun bench/ab.ts v0.4.1 bench/hash.bench.ts --runs 2` built the `v0.4.1` worktree, ran six rounds with exit 0 and removed its worktree. Its verdict (`fail` on two rounds, at load 2–7, head `5835b7b` with plans 050–055) proves only the mechanics and is not a finding. `--runs 1` is refused as usage (the minimum is 2).
    - The cause of the hosted `selection` failures (no browsers installed) is inferred from the job's steps; the first dispatch of plan 056 Task 6 confirms it.

- [x] Task 14: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional:
      - The twelve impact areas are swept against plans 043–049's work on `main`, the locally packed archives and the outsider docs. Nothing was published, so there are no registry archives (**amended 2026-12-05**) and recorded in `plans/evidence/049-impact-analysis.md`, each area filled or `None — <reason>`.
      - Findings go to the owner in one table with a recommended disposition. `execute` findings become tasks above this one; `backlog` findings go to `plans/backlog.md` and Further Actions.
      - `plans/README.md` and `roadmap.md` §3 record plan 049's actual status.
    - Performance: the sweep lists every budget added in Tasks 3–5 with its figure in Task 10's record, and every baseline that plan 050 inherits (1,000 viewers, runner throughput).
    - Code Quality: findings cite `file:line`; the sweep checks that every register entry has a migration or changelog line.
    - Security: the four laws reviewed across every 0.5.0 surface, each with the rejection test that holds it.
  - Approach:
    - Skills to Use:
      - `create-plan` — "Final task: impact analysis" and the backlog handoff.
      - `liveframe-execution`.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `references/liveframe.md` §5; the impact analyses of plans 043–048; `plans/evidence/040-impact-analysis.md` (the release-level pattern).
    - Options Considered:
      - none beyond the standard sweep.
    - Chosen Approach:
      - One sweep of plans 043–049 after Task 12 stopped. Plan 056 sweeps the combined release.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `plans/evidence/049-impact-analysis.md`; `plans/backlog.md`; `roadmap.md`; `plans/README.md`; this plan's Compromises Made and Further Actions.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-12-17):
    - **Order.** Plan 056 Task 1 was asked for first. Plan 057 had no task done and this task was open, so the owner chose "Stop; do 049 T14 first", which is the roadmap order.
    - **The sweep** is [`plans/evidence/049-impact-analysis.md`](evidence/049-impact-analysis.md). It holds the twelve areas, a laws table for every 0.5.0 item of plans 043–048 with its rejection test, the budgets of Tasks 3–5 with their figures in the recorded run (every one passed), and what plan 050 did with each baseline it inherited (1,000 viewers, runner throughput, the per-patch index copy, `reviveServed`, the every-change stream row).
    - **Findings and the owner's dispositions (all as recommended):** F1 and F5 executed in Task 14a, F2 in Task 14b; F3 amended in plan 056 (a handoff, Task 6 and the Verification line); F4 backlogged P4. Items already handed to plan 056 are listed in the record and not counted again.
    - **Release-level checks on `5835b7b`:** every register name has a `CHANGELOG.md` § 0.5.0 line, and every `changed` entry has a migration heading. `migration-guide`, `docs-wording`, `api-stability`, `acceptance-script`, `bench-harness` and `docs-links` pass (63 tests).
    - `roadmap.md` §3 and `plans/README.md` record the plan as complete. Plan 056 is next after plan 057.
    - **Acceptance map.** `049-acceptance-map.json` maps Tasks 14a and 14b, and the Task 14 rows lose `due`. The dry run (`--skip-runs`) reads 712 pass, 1 pending (`049.EO.10`, the publish, now plan 056's), 14 declined, 47 n/a, 0 fail and 0 unmapped. The first full check found the 7 unmapped rows (`acceptance_map_covers_every_bullet_of_plans_043_to_049`), and this fixed them.
    - `bun run check` (2026-12-17, load average 13–15 from other work on the host): build, gen check, typecheck, lint and format pass. An earlier run failed the format check on Task 14b's new test, which is now formatted. Tests: 3,357 pass, 6 skip, 19 fail of 3,382, and the run reached its 1,500 s timeout. One failure was the acceptance map, fixed above (`acceptance-script.test.ts` now passes 9 of 9). The other 18 were all in `src/__tests__/conformance-renderer-browser.test.tsx`, which this plan's last tasks do not touch. Rerun alone, that file passed 55 of 55.

## Verification (whole plan)

- `timeout 1500 bun run check`
- `LIVEFRAME_BROWSER=webkit timeout 1500 bun run test` and `LIVEFRAME_BROWSER=firefox timeout 1500 bun run test`
- `timeout 2400 bun scripts/release/peer-floors.ts`
- `timeout 900 bun run release:gate`, `timeout 900 bun run demo:test`, `timeout 900 bun run guide:test`
- `timeout 1800 bun run bench` (every stage runs; enforced classes fail the run)
- `bun scripts/bench-quiet.ts --out plans/evidence/049-bench.md`
- `bun scripts/release/acceptance.ts --plans 043-049 --map plans/evidence/049-acceptance-map.json --bench plans/evidence/049-bench.md --out plans/evidence/049-acceptance.md`
- The CI run on `main`, including the `platforms` job.
- The registry checks (`versions.ts --tag`, `--registry` guide and demo runs, `npm view … dist-tags`) moved to plan 056 with Tasks 12 and 13.

## Compromises Made

- **The recorded run is on a GitHub-hosted runner, not the named workstation.** The workstation was never quiet enough, so [decision 2026-12-04 01:50](../decision-logs/2026-12-04-0150-recorded-benchmark-run-on-a-github-hosted-runner.md) moved the run. The runner's CPU changes between dispatches, so two later decisions judge a missed `wall` or `ratio` budget against `v0.4.1` on the same runner, and by the head majority when the base cannot reach it. Task 1's fixed rule holds only for `cpu` and `count` budgets.
- **G29 is declined again.** The owner holds the gap ("For now, ignore windows. Record for later support"); the backlog entry stays open at P2 and `CHANGELOG.md` § 0.5.0 lists it.
- **No candidate was published.** The owner halted 0.5.0 on 2026-12-05. Tasks 12 and 13, the `cross-spawn` dev advisory, `SECURITY.md`'s supported line, the CI `check` job's 75-minute limit, and Task 11's open findings F8, F9b and the Task 11d style-record gap went to plan 056.
- **Some acceptance rows rest on spec text or notes.** Plan 048 Task 4's "density adds no combination" and Task 9's "one closure per vocabulary" have no direct test, and plan 046 Task 10b's Firefox and WebKit passes are recorded only in its notes (Task 9).

## Further Actions

- **Attribute the rise in `validateCatalog`'s cost since plan 047** (P4, backlog). It is 1.22× slower at install, and no budget gates it (Task 14 F4).
- **Record 0.5.0's benchmark run as a hosted dispatch, with the A/B gates plan 052 handed on** (plan 056 Task 6, amended by Task 14 F3). The `ab` job can now run them (Task 14b).
- Carried, not new: G29 (backlog, P2); the demo host's two skipped `hostSuite()` cases (backlog, plan 044 F7); the validator gate's headroom (backlog "Decide the validator gate's headroom and run bench stages independently", the owner's).
