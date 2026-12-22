# Phase 7 Part AQ: Release 0.5.0

Depends on: plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md) complete through its Task 14, and plans [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md)–[055](055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md) and plan [057](057-Phase-7-Part-AR-Client-Renderer-Cost-And-Memory.md) complete (`register-0.5.0*.json`, `docs/migration-0.5.md` and `docs/adopters-0.5.md` come from plan 043; the 0.5.0 scope-extension decision from plan 050). It reuses, and does not redefine: the benchmark gate rule, the independent bench runner, the `declined` acceptance status, the acceptance map and the release-candidate record of plan 049; the stored-document rule, `liveframe check`, `liveframe migrate` and `scripts/release/corpus-replay.ts` of plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md) (LF-63); the adopter responsibility checklist of plan [042](042-Phase-7-Part-AC-Release-0-4-1.md) (LF-65); and the agent evaluation harness of plan 055 (LF-60). This is the last plan of the family. Source: [`requests/synapta-0.4.0-requests.md`](requests/synapta-0.4.0-requests.md), its 0.5.0 targets and its adoption gate ("every item here settled in Liveframe before Synapta adopts it").

**Amended 2026-12-05** ([decision](../decision-logs/2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md)). The owner halted 0.5.0 before its candidate was tagged. This plan now releases one 0.5.0 that holds plans 043–055 and 057. It was drafted as the 0.6.0 release. It takes over plan 049's Tasks 12 and 13: its Task 9 is the candidate and its Task 10 the readiness review and publish. The API gate compares the checkout against the `0.4.1*.json` baselines through `register-0.5.0*.json`, and Task 9 generates the first `0.5.0*.json` baselines. The [0.5.0 scope decision](../decision-logs/2026-11-24-2209-release-0-5-0-scope.md)'s stored-document rule binds the whole release: every 0.4.1 document stays valid with the same meaning, and no `liveframe migrate` step may be needed. Plan 049's record of the halted candidate is [`049-release-candidate.md`](evidence/049-release-candidate.md). The owner's quotes keep "0.6.0" as spoken.

## Objectives

- Record the 0.5.0 release gates with the owner: what shipped, what was declined or moved, whether a new package is published for the first time, and the models and spend of the agent evaluation.
- Make the release gates green and trustworthy on the commit to tag, for every workspace package.
- Prove the stored-document rule across the release: every document that was valid under 0.4.1 is valid, with the same meaning, under 0.5.0, with no `liveframe migrate` step.
- Document 0.5.0 for outsiders and adopters.
- Prove every acceptance criterion of plans 043–055 and 057, record one benchmark pass under the decided rule, and run the agent evaluation and the agent acceptance test on the 0.5.0 paths.
- Write the adoption-gate table for the whole request document: each of LF-18 to LF-65 and each of the seventeen raised backlog items is delivered or declined, with its proof.
- Publish every package at `0.5.0-rc.1` under `next`, verify from the registry, review readiness with the owner, then publish `0.5.0` under `latest` and `next` and verify again.

## Expected Outcome

- `decision-logs/<date>-release-0-5-0-gates.md` records the items above, approved by the owner.
- `scripts/release/corpus-replay.ts` passes from `v0.2.3` through `v0.4.1` against the checkout, and its exception list holds no entry for a `v0.4.x` tag.
- `CHANGELOG.md` § 0.5.0, `docs/compatibility.md` § 0.5.0 (the 0.5.x promise), `docs/migration-0.5.md`, `docs/adopters-0.5.md`, `docs/security.md` and the adopter responsibility checklist are complete and current.
- `plans/evidence/056-acceptance.md` lists every acceptance bullet of plans 043–055 and 057 with its proof and result. Plan 049's map covers plans 043–049, and this plan's map covers plans 050–055 and 057.
- `plans/evidence/056-bench.md` is one clean pass under plan 049's rule, or an owner decision log closes it on partial proof.
- `plans/evidence/056-agent-evaluation.md` holds the release report of the evaluation harness on at least two model families, and `plans/evidence/056-agent-acceptance.md` holds a fresh-agent run on the 0.5.0 paths.
- `plans/evidence/056-adoption-gate.md` has one row per request item and raised backlog item. A test fails when a row is missing or names a proof that does not exist. The backlog entry "Hand adopter gaps to Synapta and Clay" points to it.
- Every package is on npm at `0.5.0` with provenance; `latest` and `next` point at `0.5.0`; `scripts/release/api/` holds the `0.5.0*.json` baselines and empty `register-0.5.1*.json` files.

This plan implements the release step of roadmap Phase 7's 0.5.0 and closes the request document's adoption gate on the Liveframe side. It changes no format, export or spec meaning: documents, gates, evidence and version numbers only. A defect that a gate, an acceptance row or the adoption-gate table finds reopens the owning plan's task, or becomes a numbered follow-up here before the release candidate. Not shipped here: any feature. Phase 7's own Done criterion (both apps render a production surface through Liveframe) stays adopter-side and stays open. Spec sections touched: none in meaning; §13 (packages and release automation) only if Task 1 records a package that plan 052 added and the spec's package list missed. Publishing needs the owner's explicit go: Task 9 for the candidate and Task 10 for the release. Pushing `main` or a tag also needs the owner's go.

## Rules for every task

1. **Reuse the family's release machinery.** The gate rule and budget classes, `scripts/bench.ts`, `scripts/bench-quiet.ts`, `scripts/release/acceptance.ts` with its `declined` status, `scripts/release/corpus-replay.ts`, `liveframe check` and `liveframe migrate` are used as plans 043 and 049 left them. If one is missing or shaped differently, amend the task before it starts; do not write a second copy.
2. **A red gate is diagnosed before it is edited.** A failure that repeats is a defect in the owning plan. A failure that passes twice alone is recorded as load-only with the load it was seen at. No law-enforcing test is skipped, loosened or retried into passing.
3. **No threshold moves and no item is marked delivered without evidence.** A budget changes only by an owner decision log. A request item is `delivered` only when a named test or record proves its acceptance list.
4. **The problem class first.** The adoption-gate table records what a reference host can rely on and what it still owns. Nothing in this plan bends the library to one adopter.
5. **Owner stops.** A decision log is created only after the owner approves it. A push, a tag and each publish wait for the owner's go, given in words and recorded.

## Handoffs from sibling plans

The sixteen plans of this family were drafted in parallel from one request document. These are the points the other plans' surveys raised that bear on this one. Settle each before the task it names starts. Where a sibling plan has changed since, its file wins and this list is amended.

- **No new package to claim, as drafted.** Plan [052](052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md) ships the custom element as the subpath `/dom/element` and the DOM registry as `@arnilo/liveframe-starter/dom`. Task 1's first-publish step applies only if its decision changed that.
- **The starter's React peers become optional** (plan 052). The peer-floor and archive gates in Task 2 include an install with no React.
- **Four registers from plan 043**: `register-0.5.0.json`, `-starter`, `-runner-quickjs` and `-a2ui`. Plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) adds a `concurrency` option to the runner.
- **From plan 049's halted candidate** ([decision](../decision-logs/2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md)):
  - The CI `check` job ran 72.5–75.8 minutes against its 75-minute limit. Run 47422496813 was cancelled at the bench step after every gating step had passed. Before Task 9's tag, the owner decides how CI fits the combined release: raise `timeout-minutes`, or split the job. This is not a budget, but it is recorded in Task 1's log.
  - The owner confirmed on 2026-12-05 that the four trusted publishers allow `npm publish` and `npm dist-tag`. Task 9 re-checks this, because a new package or changed settings would void it.
  - The release commit carries plan 049 Task 13's items: `SECURITY.md` names 0.5.x as supported, `no_doc_presents_a_later_release_item_as_shipped` checks the releases after 0.5.0, and the `cross-spawn` dev advisory (GHSA-ghv9-86vm-4v8m) is fixed or deferred.
  - Plan 049's open findings go to Task 10's readiness review: Task 11's F8 and F9b, and the gap in Task 11d where `liveframe check` without `--catalog` passes a stored style record whose body is broken. Plan 049's Task 14 impact findings join them.
- **New shipped data paths need `exports` and baseline coverage** (plan [053](053-Phase-7-Part-AN-Layouts-As-Widgets-And-Customization-Records.md)): `conformance/override/*`, `conformance/corpus/placement-override/`, `package-change/` and `placement-rebase/`.
- **Task 7 reads plan [055](055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md)'s outputs**: `scripts/agent-eval/compare.ts` and `plans/evidence/055-agent-eval.md`.
- **Plan [057](057-Phase-7-Part-AR-Client-Renderer-Cost-And-Memory.md) joined the family on 2026-12-04** (the owner's client performance audit; owner's instruction, verbatim: "All of the changes and improvements should ship with 0.6.0"). It is numbered after this plan and executes before it. Task 1 lists its tasks under "Scope as built", Task 5's log covers its acceptance bullets, Task 6's record includes its two stages (`surface-core` and `surface-cost`) and the rows plan 050's Tasks 9 and 9a re-measure, Task 4 checks its lines in `CHANGELOG.md`, `docs/model.md` and `docs/adopters-0.5.md`, and Task 11's sweep reads its impact analysis. `scripts/release/acceptance.ts` takes one range today (`:164`), so Task 5 lets `--plans` take comma-separated ranges.
- **The recorded benchmark run is a hosted dispatch** (plan 049 Task 14, finding F3, 2026-12-17). Since [decision 2026-12-04 01:50](../decision-logs/2026-12-04-0150-recorded-benchmark-run-on-a-github-hosted-runner.md) the record is taken by dispatching `.github/workflows/bench.yml` on the commit to tag, and its `bench-record` artifact is the record. It is not a local `bench-quiet.ts` run on the workstation. A missed `wall` or `ratio` budget is judged against `--base` (the last release, `v0.4.1`) by [decision 03:00](../decision-logs/2026-12-04-0300-judge-wall-and-ratio-budgets-against-the-last-release.md), and a budget the base cannot reach by the head majority ([decision 03:53](../decision-logs/2026-12-04-0353-judge-budgets-newer-than-the-base-by-the-head-majority.md)). The runner's CPU changes between dispatches (four models in plan 049's five attempts). Two budgets had little margin there: `pack-libraries` (`v0.4.1` 1.057, head 1.071 against 1.05 on a Xeon 6975P-C) and `streamElements` with a take per push (2.64× against 3× after plan 049 Task 10a). The `ab` job can now run browser stages and QuickJS rows (plan 049 Task 14b), so the 2% A/B gates that plan 052 F7 hands here (`selection`, `validator`, `render`, `dom`) can be dispatched with `ab_base`. Task 1's benchmark item and Task 6 use this, and `docs/compatibility.md`'s release checklist step 2 states it.
- **The three gate states match plan [041](041-Phase-7-Part-AB-Request-Scope-And-0-4-1-Security-Hardening.md)'s scope decision**: `delivered`, `declined`, `open`.

## Tasks

- [x] Task 1: Record the 0.5.0 release gates and re-check this plan against the tree
  - Acceptance Criteria:
    - Functional:
      - A decision log, approved by the owner, records:
        1. **Scope as built.** Every LF item and backlog item that plans 043–055 and 057 hold is `shipped`, `declined` (with its decision log and the owner of the problem) or `moved` (with the release it moved to). Tasks 5, 8 and 10 read this list, so a declined item is not counted as missing.
        2. **Packages.** The list from `packageDirs()` (`scripts/release/packages.ts:17-25`). If plan [052](052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md) shipped the custom element (LF-40) as a new package, the owner claims its name with a `0.0.0-stage` token publish and configures its trusted publisher (repository `ashiqrniloy/liveframe`, workflow `publish.yml`, environment `release`, **Allow npm publish** and **Allow npm dist-tag**) no more than 2 days before the candidate tag, as plan 040 did for `@arnilo/liveframe-a2ui`. If it shipped as a subpath, the log says so and no claim is needed.
        3. **The benchmark rule.** Plan 049's decided rule stands for Task 6, with the number of attempts and the fallback if no qualifying run is obtained.
        4. **The agent evaluation.** The model families for Task 7 (at least two), the spending limit, and where keys come from. Keys are never written to the repository or to evidence.
        5. **CI time.** How the CI `check` job fits the combined release (see the handoff above).
        6. **The adoption gate.** What `settled` means for Task 8: delivered with proof, or declined with a decision log that names who owns the problem. A row that is neither is `open`, and an open row is put to the owner in Task 10.
      - Every `file:line` in this plan is checked against the tree after plans 050–055 and 057. A citation that moved is corrected in the task that carries it, before that task starts. The same holds for any script, test or evidence name of plans 043, 049 and 055 that this plan assumes.
      - `plans/backlog.md` gets a status line on "Hand adopter gaps to Synapta and Clay" naming this plan.
    - Performance: n/a — decision and bookkeeping.
    - Code Quality: one decision log. It supersedes nothing in plan 050's scope decision or plan 049's gate decision; where the owner changes either, the log says which sentence it replaces.
    - Security: n/a — no runtime path. The first-publish method keeps provenance for every published version of a new package, the candidate included.
  - Approach:
    - Skills to Use:
      - `create-decision-log` — release gates and a first publish are project decisions that need explicit approval.
      - `liveframe-execution` — authority order and the roadmap's state rules.
    - Library Documentation to Check Before Implementation:
      - npm trusted publishing (Context7 `/websites/npmjs`, docs.npmjs.com/trusted-publishers, checked 2026-11-22): a new trusted publisher configuration must complete its first successful publish within 2 days or it expires and must be deleted and recreated; `npm publish` and `npm dist-tag` are independent allowed actions, both off unless selected; dist-tags over OIDC need npm ≥ 11.21.0, or ≥ 12.2.0 on 12.x. Re-check at execution against the npm version `publish.yml` pins.
    - Documentation Reviewed:
      - Plan 040 Task 1 and its notes (the A2UI claim and the 2-day window); `docs/compatibility.md:264` (the claim and publisher steps as a runbook, in "Release process").
      - Plan 049 Task 1 (the two-class gate rule it proposes); plan 050 (the 0.5.0 scope-extension decision and registers); plan 052 (LF-40's delivery form).
      - The request document's "Adoption gate" line and its "Decisions needed before any plan" list.
    - Options Considered:
      - Fold these points into plan 050's scope decision — rejected: that decision is made before the work, and this one records what was built and how it is released.
      - Publish a new package's candidate by token, without provenance — rejected: 0.3.0-rc.1's companions shipped that way and plan 040 corrected it.
    - Chosen Approach:
      - One gates decision before any release work, as plans 040 and 049 do, joined with the citation re-check that every 0.5.0 plan carries.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `decision-logs/<date>-release-0-5-0-gates.md`: new, after approval.
      - `plans/backlog.md`: the status line.
      - This plan: corrected citations and amended tasks (tentative — only where the tree or a sibling plan differs).
  - Test Cases to Write:
    - n/a — decision task.
  - Notes (executed 2026-12-20):
    - **Decision.** [`decision-logs/2026-12-20-2324-release-0-5-0-gates.md`](../decision-logs/2026-12-20-2324-release-0-5-0-gates.md), approved by the owner on 2026-12-20. The owner chose the recommended option to each question:
      - benchmark: three dispatches, then the owner;
      - agent evaluation: the 055 models through the CLI adapters, one run per cell;
      - CI time: split WebKit and Firefox out of `check`;
      - scope, packages and the adoption gate: as drafted.
      It replaces only plan 049's attempt count for the recorded run.
    - **Scope as built.** Every LF and backlog item of plans 043–055 and 057 shipped; none is moved out of 0.5.0. Each declined part has its log:
      - LF-23's `AbortSignal`;
      - LF-43's "larger events";
      - LF-40's `@scope` mode;
      - LF-53's `$count`;
      - G29, which the owner owns.

      The atomic-class CSP build moves to a later minor release (plan 048 Task 12; backlog P2). LF-36's 1.5× byte bound, moved from plan 046, was delivered by plan 050 Task 8 (`bench/stream-e2e.bench.ts:47`). No task box is unchecked in plans 043–055 or 057.

      Three acceptance narrowings rest on the owner's impact-analysis dispositions, not on a log of their own: plan 050 Task 3's gate scope, plan 050 Task 7's three of four throughput rows, and plan 057's heap ratio (2.54–2.60× against 2.5×). Task 5's map cites those dispositions.
    - **Packages.** There are four, from `packageDirs()`. LF-40 shipped as subpaths (`/dom/element` on the core, `/dom` on the starter), so there is no name claim and no new publisher.
    - **Trusted publishing** was re-checked with Context7 (`/websites/npmjs`, 2026-12-20). The 2-day first-publish window and the independent `npm publish` and `npm dist-tag` actions are unchanged. Dist-tags still need npm ≥ 11.21.0 or ≥ 12.2.0, and `publish.yml` pins 12.2.1.
    - **CI evidence.** No CI run exists since `a8b42dd` (2026-12-05), and `main` is 90 commits ahead of `origin/main`. The last green run, 47445987874, took 69 minutes: `bun run check` 16, WebKit 17.5, Firefox 19, peer floors 7.5 and bench 6.5. Task 2 was amended to carry the split.
    - **Citation re-check.** Moved citations were corrected in place:
      - `packages.ts` `archiveRules` is now `:35-49`;
      - the release runbook is `docs/compatibility.md:262-275` (was `:197-209`; the claim step is `:264`);
      - `api-stability.test.ts`: `register_host_actions_appear_in_adopter_notes` is `:297` (was `:244`), and the baseline tests are `:82-133` (was `:72-94`);
      - `migration-guide.test.ts:101-119` (was `:92-93`);
      - `bench-quiet.ts:1-30`;
      - `prepare.ts:1-15`;
      - `plans/backlog.md:92` (was `:85`);
      - `acceptance-script.test.ts:71-124`.

      `publish.yml` has four `for dir in . packages/*` loops, not three. These still stand: `workspace.test.ts:40`, `docs-wording.test.ts:68`, `acceptance.ts:164` and `:439-451`, the three gate test names, `every_bench_file_is_a_stage_or_listed_as_excluded`, `scripts/agent-eval/compare.ts`, `plans/evidence/055-agent-eval.md`, `corpus-replay.ts` with an empty exceptions file, `liveframe migrate`, and the request document's 48 LF rows, 17 raised backlog rows and 6 boundary bullets.
    - **Findings for later tasks:**
      - Task 4's tests `every_0_5_migration_sample_compiles` and `every_0_5_break_has_a_migration_heading_and_a_changelog_line` already exist. Task 4 was amended to re-run them, not write copies.
      - Plan 053's data paths are already exported: `./conformance/override/*`, and the three corpus directories under `./conformance/corpus/*`. Task 2 only confirms the baselines cover them.
      - The committed `plans/evidence/049-acceptance.md` shows 0 `declined`, although its map marks 14 rows declined (plan 049 Tasks 12 and 13, moved by the hold decision). Task 5's regeneration on the release commit corrects it.
    - **Backlog.** "Hand adopter gaps to Synapta and Clay" has a status line naming this plan.
    - Checks: documentation and decision only. No code changed, so no test ran.

- [x] Task 2: Make the release gates green and trustworthy for every package
  - Acceptance Criteria:
    - Functional:
      - With the owner's go to push `main`, CI is green on the pushed commit: Chromium, WebKit, Firefox, the archive gate for every package, peer floors, demo, guide, the enforced bench classes and the `platforms` job of plan 049 (or its recorded disposition). The run id is in the notes.
      - `register-0.5.0*.json` holds no stale entry and no shipped `deferred` entry, and every `removed` or `changed` entry names a heading that exists in `docs/migration-0.5.md`. The existing gate tests prove this (`src/__tests__/api-stability.test.ts`: `stale_register_entry_fails`, `deferred_entry_with_shipped_change_fails`, `register_break_without_migration_heading_fails`); this task only confirms they read the 0.5.0 registers.
      - If Task 1 recorded a new package, every release surface covers it: `archiveRules` (`scripts/release/packages.ts:35-49`) has its entry; `workspace_lists_the_core_then_both_packages` (`src/__tests__/workspace.test.ts:40`) lists it; `publish.yml`'s `for dir in . packages/*` loops stage, publish and tag it; the SBOM step writes one for it; `SECURITY.md` and the release checklist name it (`security_policy_and_release_checklist_name_every_package`, `src/__tests__/docs-wording.test.ts:68`); the `platforms` job runs it.
      - `bun run release:versions` passes with every companion peering on the lockstep range (`scripts/release/versions.ts`).
      - **CI time (amended by Task 1, [gates decision](../decision-logs/2026-12-20-2324-release-0-5-0-gates.md) item 5).** The WebKit and Firefox browser suites (`.github/workflows/ci.yml`, "Browser suites (WebKit)" and "Browser suites (Firefox)") move out of the `check` job into their own job or jobs. These run in parallel, install only the browser they need, and each keep a `timeout-minutes`. No suite is skipped, and no `timeout-minutes` is raised to make a job fit. The pushed run's notes give each job's duration against its limit.
    - Performance: no budget changes. A raised test timeout is not a performance claim and is recorded with the load it was needed at.
    - Code Quality: no retry wrapper and no skipped test is added to make a gate pass. A package's archive rule is one entry beside the others.
    - Security: no law-enforcing assertion is weakened. A new package's archive forbids what the core's archive forbids unless the package's purpose needs it, and the reason is in the rule's comment.
  - Approach:
    - Skills to Use:
      - `investigate-first` — separate load failures from defects before editing.
      - `surgical-patch` — a timeout or an archive rule.
      - `liveframe-execution`.
    - Library Documentation to Check Before Implementation:
      - none. Read `.github/workflows/ci.yml` and `.github/workflows/publish.yml` as plans 049 and 052 left them.
    - Documentation Reviewed:
      - Plan 040 Task 2 and its notes (every red gate of that release, and which were load-only); plan 049's gate task.
      - `scripts/release/packages.ts:17-49`; `src/__tests__/workspace.test.ts:40-52`; `.github/workflows/publish.yml` (the four `for dir in . packages/*` loops, `:45`, `:61`, `:79`, `:90`); `.github/workflows/ci.yml:12-69` (the `check` job); `docs/compatibility.md:262-275`.
    - Options Considered:
      - Re-run CI until it is green — rejected: the release checklist needs gates that mean something.
      - Leave a new package's release wiring to plan 052 — rejected as the only check: that plan adds the package, but only a release pass sees every surface a publish touches.
    - Chosen Approach:
      - Reproduce, then fix or record each failure, and walk the package list across every release surface once.
    - API Notes and Examples:
      ```sh
      timeout 120 bun run release:versions
      timeout 900 bun run release:gate
      ```
    - Files to Create/Edit:
      - `.github/workflows/ci.yml`: the browser-suite job split (Task 1's decision).
      - `scripts/release/packages.ts`, `src/__tests__/workspace.test.ts`, `SECURITY.md`, `docs/compatibility.md` (tentative — only for a new package that plan 052 left uncovered; Task 1 found none).
      - Test files whose timeouts a diagnosed load failure needs (tentative).
  - Test Cases to Write:
    - `every_workspace_package_has_an_archive_rule`: reads `packageDirs()` against `archiveRules`; fails when a package is added with no rule. Written only if no existing test already fails for that case.
    - Existing gate tests named above pass against the 0.5.0 registers.
  - Notes (executed 2026-12-21):
    - **CI is green on the pushed commit:** run [50751885749](https://github.com/ashiqrniloy/liveframe/actions/runs/50751885749) on `b2f4c51`, with the owner's go to push `main` (2026-12-21). Each job against its limit:

      | Job | Minutes | Limit |
      |---|---|---|
      | `check` (static checks, versions, audits, corpus replay, SBOM, archive gate, peer floors, demo, guide, bench) | 31.7 | 75 |
      | Tests, Chromium shards 1–4 | 13.1, 6.3, 8.7, 20.5 | 45 |
      | Tests, WebKit shards 1–4 | 13.6, 8.1, 8.9, 21.2 | 45 |
      | Tests, Firefox shards 1–4 | 13.8, 9.0, 9.6, 25.1 | 45 |
      | `platforms` macOS / Windows | 21.6 / 16.3 | 45 |

    - **CI split (gates decision item 5), as built.** The suite had grown from 16 to 46 minutes under Chromium since the last green run (47445987874). With WebKit and Firefox in two jobs of their own, run 50726873246 hit every limit: `check` at 75, both engine jobs at 45. So `check` now runs `check:static` and the release gates. A `tests` matrix runs the whole suite in each of Chromium, WebKit and Firefox as four `bun test --shard` shards.
      - No suite is skipped: the shards cover all 251 test files, 63 + 63 + 63 + 62.
      - No limit was raised.
      - Each job installs Chromium beside its own engine, because the suites under `proof/tests/` launch Chromium whatever the engine.
      - `ci_runs_every_shard_of_the_suite_in_every_engine` (`src/__tests__/bench-harness.test.ts`) guards the matrix.
    - **Bun pin.** Bun 1.4.2 and 1.4.3 cannot install the workspace once the starter declares optional peers (plan 052 T9, `9d67673`, found by bisect). Every job of run 50696317222 failed at `bun install`. The repository pin moved to 1.4.5, and the public floor stays at 1.4.2, which still installs the packed archives ([decision](../decision-logs/2026-12-21-1015-pin-bun-1-4-5-for-the-repository.md), owner's choice). 1.4.5 also brings `bun test --shard`.
    - **Defects found and fixed** (each repeated, so none is load-only):
      - `every_styled_state_is_reachable` failed in Firefox for `menuItem.default.focus` under `/dom`, both modes, on every run since plan 052 T9.
        - Cause: the fixture opened the menu by a click, and its ArrowDown left focus on the menu's only item. Chromium marks such an element `:focus-visible` on a key press, but Firefox does not.
        - Fix: the fixture now reaches the state from the keyboard (focus the trigger, then ArrowDown). The assertion is unchanged.
      - `starter_dom_entry_resolves_without_react_installed` failed on macOS. It spawned the `timeout` executable, which macOS lacks; it now uses `Bun.spawnSync`'s `timeout` option.
      - `data_table_scrolls_a_long_source_without_an_intent` failed in two runs, on WebKit and on macOS Chromium.
        - First cause: its page-loading `beforeEach` ran under bun's 5 s hook default.
        - Second cause: its fixed 16 ms scroll steps were not tied to frames. The table reads on from the frame's `scroll` event, so on a loaded runner the steps merged into a scroll that stopped at the end of what was loaded.
        - Fix: the steps now wait two frames each, up to a bound. The assertions are unchanged.
        - Not reproduced locally, even at 3× and 6× CPU throttle. Each step costs about 200 ms locally in this development-mode React page, the same at plan 051 (`1c54b32`) and before plan 057, so this is not a regression.
      - `chart_has_a_name_and_a_text_alternative` hit the same 5 s hook default in WebKit. Every page-loading `beforeEach` in `packages/starter/src/__tests__/` now has a 20 s limit: `content`, `controls`, `dom-kinds`, `windowed` and `data-table`. This is a raised test timeout, needed on GitHub's hosted runners; it is not a performance claim.
    - **Load-only** (passed twice or more alone, recorded, not edited):
      - Locally, at load average 8–13, with a suspend during the run:
        - `authoring_results_match_mcp_json` ("Render exceeded 100 ms");
        - `scripted_adapter_run_reports_first_pass_validity_and_repair_turns`;
        - four WebKit tests in `preview-libraries`, `sdk-stream`, `preview-session` and `react-browser`;
        - a Firefox browser crash that failed the rest of `packages/starter/src/__tests__/browser.test.ts`;
        - the bench `cpu` row "template worst operator per step", at 31.19 ns against 25. Run alone it gave 19.12 and 17.91.
      - In CI run 50746744547, `focus_scroll_and_local_state_survive_revisions` failed once in Firefox, shadow mode: scroll 31 against 32. The scroll range shrank by a pixel. It passed in the two CI runs before and five times locally. This is a §11 law check and is not loosened.
    - **Gates confirmed:**
      - `bun run release:versions`: four packages at 0.4.1 on the lockstep range.
      - `bun run release:gate`: every package. This includes "installed package DOM entry resolves without optional peers" for the starter, and `starter_dom_entry_resolves_without_react_installed` installs the core and starter with no React.
      - The 0.5.0 registers are read by `baseline_0_4_1_matches_the_checkout_through_the_0_5_0_register` and its companion-package test, through `migration050`. These go through `compareApiSurface`, whose stale, shipped-`deferred` and missing-heading failures the three named gate tests prove.
      - The baselines hash `conformance/override` and the whole `conformance/corpus` tree, so plan 053's paths are covered.
      - The `platforms` job is green on macOS and Windows.
      - There is no new package (Task 1), so no release surface changed. `every_workspace_package_has_an_archive_rule` was not written: `each_package_archive_matches_exports` (`src/__tests__/workspace.test.ts`) already fails for a package with no rule, and `archive-gate.ts` throws for one.
    - **Checks:**
      - `bun run check:static` passed.
      - Locally, every step of the CI job before the split. `bun run test` ran on Chromium, WebKit and Firefox, and the failures are diagnosed above.
      - The changed test files in all three engines.
      - The full CI run above.

- [x] Task 3: Prove that documents stored under 0.4.1 stay valid under 0.5.0 (LF-63's rule at its first release)
  - Acceptance Criteria:
    - Functional:
      - `bun --conditions liveframe:source scripts/release/corpus-replay.ts --from v0.2.3` passes against the checkout, with `v0.4.0` and `v0.4.1` included. Every case a release expected valid is valid now, or is in `scripts/release/corpus-replay.exceptions.json` with the register break entry that allowed it.
      - No exception names a `v0.4.x` tag. The [0.5.0 scope decision](../decision-logs/2026-11-24-2209-release-0-5-0-scope.md) allows no stored-document break against 0.4.1, and the 2026-12-05 decision keeps that rule for plans 050–057 ([decision](../decision-logs/2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md)). An exception for a `v0.4.x` tag fails this task. The break is withdrawn in the owning plan's reopened task, or the owner decides otherwise in a decision log.
      - A directory of documents written by the published 0.4.1 packages is kept as a fixture: the getting-started guide's documents and a `fileStore` directory with a package, a placement, state and a style record. `liveframe check` passes on it under the checkout, and `liveframe migrate --to 0.5.0` reports nothing to do.
      - `docs/compatibility.md` § 0.5.0 states the result in one paragraph: every stored format of 0.4.1 is untouched in meaning.
      - The replay is a step of the release checklist (`docs/compatibility.md`, "Release process") and of `publish.yml`, if plan 043 did not already place it there.
    - Performance: the replay stays outside `bun run check`, within the time plan 043 budgets for it.
    - Code Quality: no second replay and no second document walker. The fixture directory is produced by one script that installs the published 0.4.1 archives, so it can be regenerated.
    - Security: law 2 — the replay runs old documents through the checkout's validators only; it never runs widget code. A package in the fixture is verified, not executed.
  - Approach:
    - Skills to Use:
      - `verify-and-stop` — proof only.
      - `liveframe-execution`.
    - Library Documentation to Check Before Implementation:
      - none. Read plan 043's notes for the replay's flags and the exception file's shape.
    - Documentation Reviewed:
      - Plan 043: the stability rule ("a `/1` document valid under 0.5.0 is valid under every later release of that format version"), its findings S1 and S2, `scripts/release/corpus-replay.ts`, `liveframe check <dir>`, `liveframe migrate <dir> --to <version> [--write]`.
      - The 0.5.0 scope decision (no break to a stored document); request LF-63's acceptance ("The corpus is replayed against every release from 0.2.3 onward in CI").
    - Options Considered:
      - Trust the per-plan corpus tests of plans 043–055 and 057 — rejected: they prove the checkout's own corpus, not that an older release's valid documents survived.
      - Check only the corpus, not a real stored directory — rejected: placements, state and style records are stored documents too, and the corpus does not hold a `fileStore` layout.
      - Allow a break carried by a `liveframe migrate` step, as the 0.6.0 draft did — rejected by the owner on 2026-12-05.
    - Chosen Approach:
      - The replay as plan 043 built it, with no exception for a `v0.4.x` tag, and one fixture directory from the published 0.4.1 archives.
    - API Notes and Examples:
      ```sh
      bun --conditions liveframe:source scripts/release/corpus-replay.ts --from v0.2.3
      bun src/cli/liveframe.ts check src/__tests__/fixtures/stored-0.4.1
      bun src/cli/liveframe.ts migrate src/__tests__/fixtures/stored-0.4.1 --to 0.5.0   # must report nothing to do
      ```
    - Files to Create/Edit:
      - `src/__tests__/fixtures/stored-0.4.1/`: new; the stored documents.
      - `scripts/release/fixtures/stored-documents.ts`: new; regenerates the fixture from the registry archives of a named version.
      - `src/__tests__/stored-documents.test.ts`: new.
      - `docs/compatibility.md`; `.github/workflows/publish.yml` (tentative — only if the replay is not yet a publish step).
  - Test Cases to Write:
    - `documents_stored_by_0_4_1_pass_check_under_the_checkout`: fails when a change of this release rejects a document that 0.4.1 wrote.
    - `migrate_finds_nothing_to_do_on_a_0_4_1_store`: fails when any registered step applies to the fixture.
    - `replay_exceptions_name_no_0_4_tag`: fails when `corpus-replay.exceptions.json` holds an entry for a `v0.4.x` tag.
    - CI evidence: the replay output over every tag, logged in the task notes.
  - Notes (executed 2026-12-21):
    - **Replay.** `bun --conditions liveframe:source scripts/release/corpus-replay.ts --from v0.2.3` passes against the checkout in 0.3 s. It replays 12 once-valid cases of `v0.2.3`, 32 of `v0.3.0`, 44 of `v0.4.0` and 46 of `v0.4.1`, with 0 exceptions. `corpus-replay.exceptions.json` is `[]`, so no exception names a `v0.4.x` tag. CI's `check` job already runs the replay (green in run 50751885749, Task 2).
    - **Fixture.** `scripts/release/fixtures/stored-documents.ts --version 0.4.1` writes `src/__tests__/fixtures/stored-0.4.1/`. In a fresh directory it runs the guide's own `bun add` line from the `v0.4.1` tag, with each `@arnilo/` package pinned to `0.4.1` from the registry. It writes that tag's `app.ts`, `widget.ts` and `widget/*.json`, then runs a writer that imports only the installed packages. The writer packs and verifies the guide's widget and stores it in a `fileStore` with:
      - the `hello` placement;
      - two states, scope `""` and scope `grace`;
      - a theme style record and a design-system style record (the starter's light theme and design system).

      The directory also holds the guide's widget documents, and the catalog and capabilities to check them with: 11 documents. Regenerating into a scratch directory gives a byte-identical copy. The fixture keeps 0.4.1's own file names, `design%53ystem` among them, and the checkout's `fileStore` reads them.
    - **`liveframe check`** on the fixture with `--catalog` and `--capabilities` (the fixture's own files) reports 11 files, 0 failed and 1 skipped (`widget/scenarios.json`, which has no format). Without the install flags, the package, manifest and template fail with "needs --catalog and --capabilities to be checked". That is the command's documented behaviour, not a break, so the task's API example needs the two flags.
    - **`liveframe migrate <fixture> --to 0.5.0`** prints "nothing to migrate" and exits 0.
    - **Tests** (`src/__tests__/stored-documents.test.ts`):
      - `documents_stored_by_0_4_1_pass_check_under_the_checkout`: also asserts that every stored format (package, manifest, template, placement, state, style) was checked, not skipped.
      - `checkout_file_store_reads_a_0_4_1_directory_unchanged`: added for "the same meaning". The checkout's `fileStore` reads back each package, placement, state and style record as 0.4.1 wrote it.
      - `migrate_finds_nothing_to_do_on_a_0_4_1_store`.
      - `replay_exceptions_name_no_0_4_tag`.
    - **Release wiring.** `publish.yml` did not run the replay. It now checks out with full history and tags, and runs the replay after `bun run check`. The release checklist's step 1 and the "Release process" paragraph name it, and so does the "Stored documents" section: CI runs it after `check:static` since Task 2's split.
    - **`docs/compatibility.md` § 0.5.0** gains the "Stored documents" paragraph. Task 4 keeps it when it writes the rest of the section.
    - **Performance.** The replay stays outside `bun run check` (0.3 s here, with a 300 s step limit). The new test file runs in about 140 ms.
    - **Law 2.** The replay and `liveframe check` only validate. The fixture's package is verified by the checkout and never run.
    - **Checks:**
      - `bun run check:static` passed.
      - These tests passed: `stored-documents`, `cli-check`, `cli-migrate`, `corpus-replay`, `docs-wording`, `docs-links`, `docs-spec-structure` and `validator-tree` (it globs fixtures).
      - No adapter changed, so no browser suite was needed.

- [x] Task 4: Write the release documentation
  - Acceptance Criteria:
    - Functional:
      - `CHANGELOG.md` has `## 0.5.0 — unreleased` (Task 10 dates it) with a line for every `register-0.5.0*.json` entry and a `Changed` (action needed) entry that links each break's heading in `docs/migration-0.5.md`.
      - `docs/migration-0.5.md` has, for every `removed` or `changed` register entry, a before, an after, a sample that CI parses and an adopter checklist. `docs/adopters-0.5.md` has one row per LF item of plans 050–055 and one per task of plan 057 (the problem in general terms, the shipped API, the spec section, the limitation), a Synapta section, a Clay section and a "Not delivered" table with every declined or moved item of Task 1.
      - `docs/compatibility.md` gains `## 0.5.0`: what breaks, what is additive, every package at one version, companions peering on `~0.5.0` (`~0.5.0-0` for the candidate), the stored-document result of Task 3, and the 0.5.x promise (patches compare against the `0.5.0*.json` baselines through `register-0.5.1*.json`, additive only).
      - `docs/security.md` is reviewed against what 0.5.0 shipped, each with the law it touches: resource handles and validated pages (law 2), view state that grants nothing, upload handles the app issued (law 4), shortcuts and drag payloads bound to offered events, the custom element's isolation mode, slot nodes and nested surfaces, cross-surface bindings resolved by the host, placement revisions and scoped overrides, `classifyPackageChange`, the authoring `open`, patch, `diff` and propose hooks (spec §14 rule 2), data-bound ephemeral surfaces, the new template operators and their cost bounds, the shared render cache, `renderMany`, the skipped repeat validation and the finer patch operations.
      - The adopter responsibility checklist of plan 042 (LF-65) gains a row for each 0.5.0 surface that leaves a duty with the app, each row linking its test or its request.
      - `README.md`, `SECURITY.md` and the package READMEs are current. `docs-wording`, `docs-links` and `docs-spec-structure` pass. No doc calls a shipped API "planned".
    - Performance: n/a — documentation. Published figures cite Task 6's record only.
    - Code Quality: docs only; every migration sample is tested; rows follow the 0.4 and 0.5 formats.
    - Security: the `docs/security.md` review above, against the four laws. A surface with no rejection test is a finding, not a sentence.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — docs are for outsiders; the spec wins on conflict.
    - Library Documentation to Check Before Implementation:
      - none. Local: `register-0.5.0*.json`, `docs/migration-0.5.md` and `docs/adopters-0.5.md` (heading and row formats).
    - Documentation Reviewed:
      - Plan 040 Task 3 and plan 049's documentation task (the pattern); `docs/adopters-0.4.md` (sections: one per theme, Synapta, Clay, Not delivered).
      - `src/__tests__/migration-guide.test.ts:101-119` (one sample check per guide; the 0.5 guide's structure, samples and changelog lines at `:108`, `:109` and `:119`); `src/__tests__/docs-wording.test.ts:26-135` (`adopter_notes_0_5_name_every_request_item_of_plans_043_to_048` at `:93`); `src/__tests__/api-stability.test.ts:297` (`register_host_actions_appear_in_adopter_notes`).
    - Options Considered:
      - Leave the documents to each plan's tasks — rejected: plans 050–055 and 057 add their headings and rows, but only a release pass can check that every register entry has one and every LF item has a row.
    - Chosen Approach:
      - One documentation pass driven by the registers and by Task 1's scope list.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `CHANGELOG.md`; `docs/compatibility.md`; `docs/migration-0.5.md`; `docs/adopters-0.5.md`; `docs/security.md`; the checklist page of plan 042; `README.md`; `SECURITY.md`; `packages/*/README.md`.
      - `src/__tests__/migration-guide.test.ts`; `src/__tests__/docs-wording.test.ts`.
  - Test Cases to Write:
    - `every_0_5_migration_sample_compiles` and `every_0_5_break_has_a_migration_heading_and_a_changelog_line` already exist (`src/__tests__/migration-guide.test.ts:109`, `:119`; found by Task 1). This task re-runs them against the final registers and raises `checkSamples`'s minimum (14) if plans 050–057 added samples. It adds no second copy.
    - `adopter_notes_0_5_name_every_request_item_of_plans_050_to_055`: written beside `adopter_notes_0_5_name_every_request_item_of_plans_043_to_048` (`src/__tests__/docs-wording.test.ts:93`), sharing its helper. Fails when an LF id held by those plans is in neither table.
  - Notes (executed 2026-12-21):
    - **Most of the documents were already written** by plans 043–055 and 057. This pass checked each against the registers and Task 1's scope list and filled the gaps.
    - **`CHANGELOG.md` § 0.5.0.** Every one of the 396 entries in the four `register-0.5.0*.json` files is named in the section, and each of the 20 break entries has a `Changed` line that links its heading. "Known limitations" gains the parts Task 1 recorded as declined or moved:
      - LF-23's `AbortSignal`;
      - LF-40's `@scope` mode;
      - LF-43's "larger events" and LF-53's `$count`;
      - the atomic-class CSP route.

      G29 was already there.
    - **`docs/migration-0.5.md`** has a heading with a before, an after, a sample and a checklist for each of the 13 migration headings the registers name. It holds 15 `ts`/`tsx` samples, so `checkSamples`' minimum rose from 14 to 15.
    - **`docs/adopters-0.5.md`:**
      - Every LF item of plans 050–055 has a row.
      - The "Client cost" table has one row per plan 057 task that changed code (2–9b, 10b). Its intro now also accounts for Tasks 10a and 11.
      - New "Synapta" and "Clay" sections. Clay's section names the three needs Clay's request had left "considered and not filed" (shortcuts, live primitives and nested surfaces), which 0.5.0 now routes. It also names two Clay backlog items that stay open. (A third, implementation types for JSON-loaded catalogs, was closed by plan 017.)
      - "Not delivered" gains LF-23's `AbortSignal`, LF-40's `@scope` mode and the moved atomic-class CSP route, beside LF-43, LF-53 and G29.
    - **`docs/compatibility.md` § 0.5.0.**
      - The breaks paragraph gains the one it missed: runners pass a template package's libraries to `renderTemplatePackage` (LF-53).
      - Task 3's stored-document result moved from the `fileStore` layout section into § 0.5.0, as "The proof".
      - The packages paragraph, the peer ranges and the 0.5.x promise were already current.
    - **`docs/security.md` § "0.5.0 audit"** already covered each surface the criteria list, each with its law and a rejection test, except two. These were added:
      - LF-44 view state, laws 2 and 4 (`view_state_never_reaches_an_intent_or_origin`, `invalid_stored_view_state_is_dropped_with_an_event`);
      - plan 057's validator changes, law 2: the in-place key-path check (`is_key_path_matches_the_grammar_for_a_seeded_stream_of_ids`) and the identity-only prefix skip (`a_child_replaced_inside_the_prefix_ends_it`).

      No surface lacks a rejection test, so there is no finding.
    - **`docs/security-checklist.md`** (plan 042's checklist) gains three rows for 0.5.0 surfaces that leave a duty with the app, each linking its tests:
      - who may change a placement, its overrides and its bindings;
      - shared renders across viewers (`renderCache`);
      - embedding a surface in a page (shadow isolation stops styles, not script).

      Handles, uploads, served sessions, `authorize`, proposals, authoring hooks, `classifyPackageChange` and drafts already had rows.
    - **`docs/model.md`.** Plan 057's handoff line: the core heap prose said 991–994 B, which predates Task 10b. It now says 940–944 B and gives Task 10b's paired figures. The table stays the Task 10 record, and Task 6 was amended to refresh it from its own record.
    - **`README.md`, `SECURITY.md` and the package READMEs** name the 0.5.0 subpaths and features. Their version lines (latest release 0.4.1, peers on `~0.4.1`, "currently 0.4.x" in `SECURITY.md`) are true of the tree today. They change with the version bump: Task 9 for the peers, and the release commit for `SECURITY.md` (handoff from plan 049 Task 13).
    - **Test.** `adopter_notes_0_5_name_every_request_item_of_plans_050_to_055` reads the 20 LF rows of the [scope-extension decision](../decision-logs/2026-12-05-1641-release-0-5-0-scope-extension.md)'s "Rows" table.
      - It shares `absentFromAdopterNotes050` with the 043–048 test. The helper's row pattern now accepts a qualified id such as `| LF-53 (case) |`.
      - Seen failing with the LF-56 row renamed.
    - **Checks:**
      - `bun run check:static` passed.
      - These tests passed: `migration-guide`, `docs-wording`, `docs-links`, `docs-spec-structure`, `api-stability`, `cli-check`, `stored-documents` and `corpus-replay`.
      - No code changed outside tests, so no dependents or browser suites ran.

- [x] Task 5: Prove every acceptance criterion of plans 043–055 and 057 against the checkout
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/056-acceptance.md` is generated with one row per acceptance bullet of plans 050–055 and 057, joined through `plans/evidence/056-acceptance-map.json`.
      - Plan 049's log for plans 043–049 (`plans/evidence/049-acceptance.md`, from `plans/evidence/049-acceptance-map.json`) is regenerated on the same commit. Every row reads `pass`, `declined` or `n/a`, so a later plan cannot have broken an earlier plan's proof unnoticed (amended 2026-12-05).
      - Every row is `pass`, `n/a`, `pending` (a bench row waiting on Task 6), `declined` with its decision log, or names a follow-up task added above Task 9 and executed before the candidate.
      - Rows still `pending` in `plans/evidence/049-acceptance.md` or `plans/evidence/042-acceptance.md`, if any, are listed with the stage that settles each in Task 6.
    - Performance: bench rows cite `plans/evidence/056-bench.md`.
    - Code Quality: the same generator and map format as plans 032, 040 and 049 (`scripts/release/acceptance.ts`, options `--plans`, `--map`, `--bench`, `--out`); no second generator. `--plans` gains comma-separated ranges (`050-055,057`), because plan 057 is numbered after this plan; a single range behaves as before.
    - Security: every row that enforces a law cites a test that fails when the law is broken. Examples: a page that fails its row schema is never read by an implementation; an upload handle the app did not issue is refused; a drop payload the tree did not offer is refused; a render-cache hit never serves another viewer's data; an authoring hook installs nothing.
  - Approach:
    - Skills to Use:
      - `verify-and-stop` — proof only, no scope growth.
      - `liveframe-execution`.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - Plan 040 Task 4 notes (440 rows; the map rules; re-run on a miss); plan 049's acceptance task (the `declined` status); `scripts/release/acceptance.ts:439-451`.
    - Options Considered:
      - A manual checklist — rejected for the reason plans 032 and 040 give: a script can be re-run.
    - Chosen Approach:
      - The generated acceptance log.
    - API Notes and Examples:
      ```sh
      bun scripts/release/acceptance.ts --plans 050-055,057 --map plans/evidence/056-acceptance-map.json \
        --bench plans/evidence/056-bench.md --out plans/evidence/056-acceptance.md
      ```
    - Files to Create/Edit:
      - `plans/evidence/056-acceptance-map.json` (new); `plans/evidence/056-acceptance.md` (generated).
      - `scripts/release/acceptance.ts`: `--plans` takes comma-separated ranges.
      - `src/__tests__/acceptance-script.test.ts`.
  - Test Cases to Write:
    - `acceptance_map_covers_every_bullet_of_plans_050_to_055_and_057`: the real plans against the real map, without running the proofs; fails on an unmapped bullet or a stale key.
    - `plans_option_takes_comma_separated_ranges`: `050-055,057` reads seven plans and skips 056; `026-031` reads what it read before. Fails if a list is parsed as one range.
  - Notes (executed 2026-12-21):
    - **Generator.** `--plans` now takes comma-separated ranges (`planFiles`, `scripts/release/acceptance.ts`); a single range reads what it read before.
      - `runCommand`'s own cap rose from 900 s to an hour. Each mapped command bounds itself with `timeout <s>`, and the old cap would kill a command that its own `timeout` still allowed.
      - Tests: `plans_option_takes_comma_separated_ranges` (seen failing before the change: `050-055,057` read no plan) and `acceptance_map_covers_every_bullet_of_plans_050_to_055_and_057`.
    - **`plans/evidence/056-acceptance.md`** covers 791 bullets: 698 `pass`, 74 `pending`, 19 `n/a`, 0 `fail`, 0 `unmapped`. Per plan, pass/pending/n/a: 050 119/15/4, 051 103/8/0, 052 87/7/1, 053 104/9/1, 054 87/9/0, 055 103/2/6, 057 95/24/7. All 534 named tests passed on their first run, and all 21 commands passed (`demo:test` on its second run).
      - 73 `pending` rows are bench rows waiting on Task 6's `plans/evidence/056-bench.md`.
      - One is not a bench row: `055.T12.F3` waits on Task 7's `plans/evidence/056-agent-evaluation.md` (`due: "056 T7"`). Task 7 was amended to regenerate this log, after which the row must read `pass`.
      - No row is `declined`. The declined parts that Task 1 lists sit inside bullets that were otherwise delivered, so those rows pass on the delivered part and their notes name the decline and its log: LF-40's `@scope` mode (`052.T1.F2`, `052.T6.F4`) and LF-53's `$count` (`054.EO.2`, `054.T1.F3`).
      - The owner's three narrowings are cited by their impact-analysis dispositions: plan 050 Task 3's gate scope (`050.T3.P1`), the three of four throughput rows (`050.T7.P1`), and plan 057's heap ratio (`057.T10.F7`, `057.T10b.P1`).
      - Bullets whose shipped shape differs from the text carry a note citing the owning task's notes. Examples: 052 Task 4's `limit-exceeded` for over 512 sources; 054 Task 4's format rates (64, after Task 9a F8); 057 Task 8, superseded by Task 9b.
      - Some proofs are commands: shared-suite cases whose titles are built at run time (QuickJS runner suite, storeSuite cases, starter browser cases, motion cases defined in a fixture), and the demo's tests under `examples/`, which the script does not search for titles.
      - Security rows cite rejection tests.
    - **Carried rows.** `plans/evidence/049-acceptance.md` has no `pending` row after regeneration. `plans/evidence/042-acceptance.md` still has 20, all bench rows that plan 042's record never settled. The 056 map carries each with the stage that settles it in Task 6 (`template`, `host`, `runner`, `a2ui`, `validator`, `stream-loop`, `stream-elements`). The generator fails if one is not carried.
    - **`plans/evidence/049-acceptance.md`**, regenerated on this commit: 712 `pass`, 15 `declined`, 47 `n/a`, 0 `fail`. That corrects Task 1's finding of 0 `declined`.
      - `049.EO.10` (all four packages at `0.5.0` on npm) was still `pending` on plan 049 Task 13. It is now `declined` under the hold decision, like the Task 12 and 13 rows, with a note that this plan's Tasks 9 and 10 carry it.
    - **Finding: the browser conformance command outgrew its limits on a loaded host (load-only).** The command is `044.T10` in the 049 map: the React, DOM, starter and proof renderer browser suites together.
      - It failed in four runs at load 17–60 (other projects' builds on the workstation).
      - Each failure was a 120 s in-test limit or a 10 s `goto`, followed by every later test failing with "browser has been closed".
      - At load 6–10 it failed the same 3 tests twice. Those were the last tests to run, cut off when the command's own `timeout 1500` (and the generator's 900 s cap) signalled the process group, Chromium included. The command took about 1,770 s.
      - Alone, every case passed: the 41 proof-host cases took 84–157 s in total; the renderer browser file passed alone (55 tests, 882 s at load 5); the three cut-off tests passed alone.
      - The command now has `timeout 3000`. It passed on its first run in 1,820 s at load about 5. On 2026-12-14 it took 1,716 s over two runs. No test, budget or in-test limit changed.
      - The proof host's renderer case loop sums to 84 s at low load, against its 120 s limit. It leaves little margin as plans add shared cases. This goes to Task 10's readiness review.
      - Row `047.T9a.F1` (authoring, cli-mcp and local-membership) failed once in a loaded run and then passed twice alone (152 tests at load 10–15): load-only.
    - **Checks:**
      - `bun run check:static` passed.
      - `acceptance-script.test.ts` passed: 11 tests, 2 of them new.
      - Both full acceptance runs are as above.
      - The browser suites ran as part of both logs.
      - The generator is a release script with no dependents outside its test.

- [x] Task 6: Run the whole benchmark suite under the decided rule and record a pass
  - Acceptance Criteria:
    - Functional:
      - A dispatch of `.github/workflows/bench.yml` on the commit to tag (`base` `v0.4.1`) runs every stage of `bun run bench` under plan 049's rule as amended on 2026-12-04 (see the handoffs), with the runner's CPU named; its `bench-record` artifact is saved as `plans/evidence/056-bench.md`. That includes the stages plans 050–055 and 057 added: 1,000 viewers through the shared render cache (LF-29), the saving from the skipped repeat validation (LF-31), renders per second at concurrency 1, 4 and 16 and the kit-only baseline (LF-32), patch bytes and apply time for a one-point chart update (LF-38), scroll latency over a resource handle (LF-37), the cost bounds of the new template operators (LF-53), and the 2026-12-04 audit's rows: plan 057's `surface-core` and `surface-cost` stages (the first context build, the core's heap per node, `<Surface>` and `/dom` against hand-written React, the focused one-row update and `validateTree` in Chromium), and the one-row patch accept and the cap `render()` row that plan 050's Tasks 9 and 9a re-measure.
      - A budget that fails on a qualifying host stops the task: the owning plan's task is reopened. No threshold changes without an owner decision log.
      - **Amended by plan 050 Task 10 (2026-12-07, F9).** Plan 050 proved none of its wall or ratio budgets on a qualifying host, and left four to be set from this run. The record names each figure: `bench/render.bench.ts`'s 3 µs/node rows (both sides missed at load 13 to 25) and `bench/scale.bench.ts`'s cap `render()` budget (32 ms; 19.72 ms CPU at load 13 to 40 after Task 9a), which the owner may tighten from it; `bench/runner-kit.bench.ts`'s 10 ms warm and 25 ms first budgets, set at about twice a loaded figure for this run to tighten; `quickjs_throughput_scales_with_concurrency`, never run quietly; and `patched.accept4900.cpuMs` (0.75 ms) and `applyPatch.ops200rows5000.cpuMs` (2 ms), whose loaded runs came near their limits. A tightened budget needs the owner's decision log, as above.
      - Task 1 allows at most three full dispatches, plus the `ab_base` dispatches for the 2% gates that plans 051, 052 and 057 hand on ([gates decision](../decision-logs/2026-12-20-2324-release-0-5-0-gates.md) item 3).
      - If no qualifying pass is obtained after the attempts Task 1 allows, the best record goes to Task 10's readiness review under a new decision log, and the release notes claim no performance proof.
      - Task 5's log is regenerated so its `pending` rows turn `pass`.
      - **Amended by Task 4 (2026-12-21).** `docs/model.md` § "What a surface costs in the browser" holds plan 057's Task 10 record, which predates Task 10b. If this run records `bench/surface-cost.bench.ts`, its table is refreshed from the record and the prose sentence on Task 10b's paired figures is dropped.
    - Performance: this task is the proof. The record lists every budget, its class, the figure and the limit.
    - Code Quality: the existing runner and sampler; no new harness.
    - Security: n/a — measurement.
  - Approach:
    - Skills to Use:
      - `verify-and-stop`.
      - `investigate-first` — if a budget fails on a qualifying host.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - Plan 049: its gate decision, `scripts/bench.ts`, the budget classes and `plans/evidence/049-bench.md` (the baselines plan 050 inherited).
      - `scripts/bench-quiet.ts:1-30` (the rule, `--base` and the four exit codes, as plan 049 left them; `bench.yml` runs it); plan 040 Task 5 notes (three attempts, none qualifying).
    - Options Considered:
      - Reuse plan 049's record for the stages 0.5.0 did not touch — rejected: LF-31 and LF-38 change the validation and patch paths that most stages cross.
    - Chosen Approach:
      - One recorded run of every stage under the rule that plan 049 chose so that it can pass.
    - API Notes and Examples:
      ```sh
      gh workflow run bench.yml --ref main -f base=v0.4.1                      # owner's go to push first
      gh workflow run bench.yml --ref main -f ab_base=v0.4.1 -f ab_files="bench/selection.bench.ts bench/dom.bench.ts"
      gh run download <run-id> -n bench-record -D <dir>                        # then copy bench.md to plans/evidence/056-bench.md
      ```
    - Files to Create/Edit:
      - `plans/evidence/056-bench.md`, or `056-bench-attempt-*.md` if not clean.
      - `plans/evidence/056-acceptance.md` (regenerated); `plans/backlog.md` (status lines on any bench entry still open).
  - Test Cases to Write:
    - n/a — measurement task. Plan 049's `every_bench_file_is_a_stage_or_listed_as_excluded` already fails when a 0.5.0 bench file is not run.
  - Notes (executed 2026-12-21):
    - **Record.** One clean pass on the first full dispatch: `.github/workflows/bench.yml` run [50848448509](https://github.com/ashiqrniloy/liveframe/actions/runs/50848448509) on `55feff5` (`base=v0.4.1`), after the owner's go to push `main`. Host: Bun 1.4.5; linux 7.0.0-1024-azure; AMD EPYC 9V45; 4 logical CPUs. All 30 stages passed on a qualifying run; the largest stage-tree-external CPU figure was 0.53 cores (`bench/authoring.bench.ts`), peak 0.79 (`bench/runner.bench.ts`). The `bench-record` artifact is `plans/evidence/056-bench.md`.
    - **One compared wall miss.** `bench/runner.bench.ts`'s `quickjs none twelve-widget page: renderMany` missed in the qualifying run (944.2 ms against 12 renders' 943.7 ms). In the 3 head re-runs it missed 0 of 3; the base `v0.4.1` cannot reach the 0.5.0 API, so the head majority passed it (decision 2026-12-04 03:53), and the rule records a pass.
    - **Figures handed on by plan 050 Task 10 F9** (all under their fixed limits; no budget was tightened, and a tightening remains the owner's decision):
      - `bench/render.bench.ts` 3 µs/node rows: agent-home 1.892; core-queue small/medium/large/full 1.791 / 1.923 / 1.966 / 1.941 µs/node.
      - `bench/scale.bench.ts`: cap `render()` 14.457 ms CPU (budget 32), cap `validateTree` 6.106 ms (budget 15); shared viewer 1.757 ms CPU (budget 9), 1,000 viewers on 0 runner calls after the warm-up, misses 4.186 ms (recorded).
      - `bench/runner-kit.bench.ts`: agent-home/ready warm 1.873 ms CPU and first 4.641 ms (budgets 10 and 25); bundle/module warm ratio 0.969 (budget 1.10).
      - `quickjs_throughput_scales_with_concurrency` is not gated on 4 logical CPUs (under 8); the rows are reported: `none` smallest 25.7 / 54.1 / 40.4 renders/s at concurrency 1 / 4 / 16, `none` agent-home 12.9 / 28.5 / 22.3, `package` smallest 1629.2 / 1577.4 / 709.6, `package` agent-home 26.3 / 56.7 / 45.9.
      - `bench/patched.bench.ts` `patched.accept4900.cpuMs` 0.1287 ms (budget 0.75); `bench/validator.bench.ts` `applyPatch.ops200rows5000.cpuMs` 0.4144 ms (budget 2).
      - Other carried rows: resource-scroll latency median 64.3 ms (p95 81.6 ms); `bench/surface-core.bench.ts` first context build 0.641 / 0.891 µs/node, `slot("root")` 0.0074 / 0.0072 µs, core heap 940 / 944 B; `bench/surface-cost.bench.ts` passed every budget (cap `<Surface>` mount 68.9 ms, one-row update 1.6 ms, focused update 1.5 ms; Chromium `validateTree` 1.233 / 1.035 µs/node); `streaming-production` `focus.host5000.diffMs` 0.3 ms (budget 0.5); `motion-production` `chromium.keyframeCommitAddedMs` 1.1 ms (budget 2).
    - **A/B dispatch** (run [50852073588](https://github.com/ashiqrniloy/liveframe/actions/runs/50852073588), `ab_base=v0.4.1`, 5 rounds; raw output saved as `plans/evidence/056-bench-ab-v0-4-1.md`). Under decision 2026-12-04 03:00 this is evidence, not the release gate:
      - `selection`: every head/base interval spans 1 or is below it (no 2% regression); `localToggle.256.medianMs` is missing on `v0.4.1`, which lacks the API.
      - `render`: gated CPU rows miss the 2% bound against `v0.4.1` — agent-home `renderCpuMs` 1.159 [1.057, 1.320], core-queue small 1.431 [1.135, 1.537], medium 1.180, large 1.206, full 1.229, rack-module 1.137, agent-home-elements 1.047; the validation rows are mostly inconclusive and agent-home validation is unchanged. This is the cumulative cost of 0.5.0 `render()` (its seal and accepted-record walk from plan 050 Task 2, plus the node-context and check fields of plans 051–054), not a plan 052-only change; the absolute render budgets pass (1.8–1.9 µs/node). **Finding for plan 056 Task 10's readiness review.**
      - `validator` and `dom`: `v0.4.1` cannot run the head's bench file (`indexTree` from plan 046 and 0.5.0 adapter APIs), so the base side wrote no metrics and there is no A/B verdict. `dom`'s 2% shadow ratios are same-process budgets and passed in the record (Chromium production mount ×0.98, update ×0.96); the validator's fixed budgets passed in the record.
    - **Documentation.** `docs/model.md` § "What a surface costs in the browser" now carries the 2026-12-21 table and host line copied from the record, and the prose sentence on Task 10b's paired figures is dropped (Task 4's amendment). The two `057.T10.F1` doc needles in `plans/evidence/056-acceptance-map.json` follow the changed table and header.
    - **Acceptance log.** `plans/evidence/056-acceptance.md` regenerated against the record: 771 pass, 19 n/a, 0 fail; the one remaining pending row is `055.T12.F3`, due from Task 7. All 74 bench-pending rows turned pass, and all 534 named tests and 21 commands passed again.
    - **Checks:** `bun run check:static` passed; the doc tests and `acceptance-script`, `migration-guide` and `renderer-guide` passed (listed in the commit's run). No source file changed.

- [x] Task 7: Run the agent evaluation and the agent acceptance test on the 0.5.0 paths
  - Acceptance Criteria:
    - Functional:
      - **Evaluation (LF-60).** Plan 055's harness runs its task set (surfaces at three sizes across element JSON, template and TSX) against the release checkout on the model families Task 1 named ([gates decision](../decision-logs/2026-12-20-2324-release-0-5-0-gates.md) item 4):
        - the models are `claude-haiku-5-5` and `gpt-6-luna`;
        - they run through the `claude-cli` and `codex-cli` adapters on the owner's logins, one run per cell, `--mode both`, with no API key and no API spend;
        - the report goes to `plans/evidence/056-agent-eval.json`, and `bun scripts/agent-eval/compare.ts plans/evidence/055-agent-eval.json plans/evidence/056-agent-eval.json` lists the falls;
        - a retired model id is replaced by the newest model of the same family and tier, and the evidence names the replacement. `plans/evidence/056-agent-evaluation.md` reports, per path, size and model: first-pass validity, repair turns, tokens and errors by kind, each beside the figure of plan 055's recorded run. A drop in first-pass validity is listed as a finding and carried into Task 10's readiness review. This is the request's acceptance: a regression in first-pass validity appears in release evidence.
      - **Acceptance.** A fresh agent works from only the packed archives' READMEs and docs, the `liveframe mcp` tools and a demo-shaped host built by `scripts/agent-acceptance/prepare.ts`. Using the APIs as plans 050–055 and 057 shipped them, it:
        1. opens an installed template package, changes one prop with a structural patch, reads the diff (manifest delta, tree delta, capture pair) and raises a proposal through the host's hook, with no full rewrite (LF-57, LF-56); on a host without the hooks, it reads that the host does not offer them;
        2. streams a data-bound ephemeral surface that binds a table to a declared source, sees rows the model never emitted, fixes a deliberately bad node from the error reported at the chunk that closed it, and uses `check_elements` and the digest by kind to do so (LF-54, LF-58, LF-59);
        3. writes a widget with a handle-backed table, declared view state, a select-all bulk action, a keyboard shortcut and a reorder, and previews it against live data with no action dispatched (LF-37, LF-44, LF-43, LF-46, LF-47, LF-61);
        4. installs a layout widget with three slots, replaces it to rearrange the page with no deployment, rolls a placement back one revision without touching state, and reads `classifyPackageChange` and the rebase result on an upgrade (LF-52, LF-55, LF-56).
      - A step whose LF item Task 1 lists as declined is dropped with a note. The transcript, tool calls and outcome are in `plans/evidence/056-agent-acceptance.md`.
      - **Amended by Task 5 (2026-12-21).** Row `055.T12.F3` of `plans/evidence/056-acceptance.md` is `pending` with `due: "056 T7"`: its proof is `plans/evidence/056-agent-evaluation.md` naming `compare.ts`. Once that record exists, Task 5's log is regenerated, and the row must read `pass`.
    - Performance: n/a. Token counts are reported, not budgeted.
    - Code Quality: the evaluation is plan 055's harness, unchanged; the acceptance run extends `scripts/agent-acceptance/` (`prepare.ts`, `mcp-session.ts`, `digest-run.ts`). Nothing is copied.
    - Security: law 4 and spec §14 rule 2 — the transcript shows that no MCP tool or authoring hook installed, placed, approved or dispatched anything, and that the model was sent the shape of the bound source, never its rows. No API key, token or account name appears in a committed file; the evidence is searched for the key prefixes before it is saved.
  - Approach:
    - Skills to Use:
      - `liveframe-execution`.
      - `run` — the demo-shaped host.
      - `claude-api` — only if a model adapter of the harness needs a current model id or parameter.
    - Library Documentation to Check Before Implementation:
      - The model providers' APIs are reached through plan 055's adapters. At execution, confirm each adapter's model id is current with `find-docs`, and record the ids and dates in the evidence. Not looked up while drafting: the families are Task 1's choice.
    - Documentation Reviewed:
      - Plan 055 (LF-60: the task set, the runner with a model adapter, the report per release; LF-57, LF-59, LF-61); plan 054 (LF-54, LF-58); plan 040 Task 6 and `plans/evidence/040-agent-acceptance.md` (the fresh-agent pattern and its findings).
      - `scripts/agent-acceptance/prepare.ts:1-15` (the host is built outside the repository from the packed archives; plan 049 Task 11's 0.5.0 paths).
      - Request LF-60: the 0.4.0 run was one run per path on one unnamed model family.
    - Options Considered:
      - Run only the harness — rejected: it measures how often a model produces a valid surface, not whether an outsider can use the release from its docs.
      - Run only the fresh-agent test — rejected: one run per path is what LF-60 found insufficient.
    - Chosen Approach:
      - Both: the harness for rates, the fresh-agent run for the docs. A capability gap is a finding, and the owner decides whether it is fixed before the candidate.
    - API Notes and Examples:
      ```sh
      timeout 900 bun scripts/agent-acceptance/prepare.ts --out <empty dir outside the repo>
      # the evaluation command is the one plan 055's notes record; its --out is plans/evidence/056-agent-eval.json
      # the comparison report is plans/evidence/056-agent-evaluation.md
      ```
    - Files to Create/Edit:
      - `plans/evidence/056-agent-evaluation.md` and `plans/evidence/056-agent-eval.json` (the harness report `compare.ts` reads next release); `plans/evidence/056-agent-acceptance.md`.
      - `scripts/agent-acceptance/prepare.ts` and `scripts/agent-acceptance/fixtures/*` (extended for the four paths).
  - Test Cases to Write:
    - n/a — evaluation and acceptance runs. The harness's own tests are plan 055's.
  - Notes (executed 2026-12-21 and 2026-12-22):
    - **Model ids.** Looked up on 2026-12-21 with `bunx ctx7@latest` (`/websites/platform_claude_en` and `/websites/developers_openai_api`): `claude-haiku-5-5` is Active (tentative retirement not sooner than 2027-10-07); `gpt-6-luna` is current (it replaces the deprecated `gpt-5.4-nano`). No replacement was needed. `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` were unset; the adapters used the operator's Claude Code 2.1.353 and codex-cli 0.179.0 logins, with no API spend.
    - **Evaluation.** Ran `bun run eval:agents -- --adapters claude-cli,codex-cli --anthropic-model claude-haiku-5-5 --openai-model gpt-6-luna --mode both --out plans/evidence/056-agent-eval.json` on checkout `b9ec40b` plus this task's acceptance-script changes; the harness is unchanged. 30 rows, one run per cell; raw transcripts are local under `evidence/agent-eval/transcripts-2026-12-21-b9ec40b.jsonl`. `bun scripts/agent-eval/compare.ts plans/evidence/055-agent-eval.json plans/evidence/056-agent-eval.json` lists two first-pass validity falls, both ordinary template/medium: `claude-haiku-5-5` 1/1 → 0/1 (repaired to 1/1 in 1 turn; `invalid-document 1`) and `gpt-6-luna` 1/1 → 0/1 (repaired to 1/1 in 1 turn; `invalid-document 1`). Both are carried to Task 10. Totals: `claude-haiku-5-5` ordinary 5/9 first pass and 8/9 final unchanged, strict 3/6 and 6/6 unchanged; `gpt-6-luna` ordinary first pass 4/9 → 3/9 and final 6/9 → 8/9, strict first pass 3/6 unchanged and final 4/6 → 5/6. No other cell fell and one cell improved first pass (Haiku ordinary TSX/medium). `plans/evidence/056-agent-evaluation.md` gives per mode, path, size and model first-pass/final validity, repairs, tokens and errors beside plan 055's figures, plus the model-id dates and two falls.
    - **Acceptance host and scripts.** `prepare.ts` now also adds the `region` slot primitive (new fixture) to the host catalog, copies the two three-slot layout widgets, packs `acceptance.status-card@1.0.0` into `installed/status-card`, writes `mcp.base.ts`/`mcp.config.ts` with the runner, `loadPackage` and proposal hooks and the live `resolvePreviewSource`, writes `mcp.bare.config.ts` without those hooks, adds `stream/ephemeral.manifest.json` and `stream/bad-bound.json`, copies `digest-run.ts` and the demo client/view page, and patches a `/preview-source` route into the host. `mcp-session.ts` takes `--config` and substitutes `$LAST_PROPOSED_PACKAGE`; `digest-run.ts` is host-aware and has `digest`, `check` and `stream` modes. New fixtures: `region.tsx`, `bound/ephemeral.manifest.json`, `bound/bad-bound.json`. No library source or docs changed; the evaluation harness is unchanged.
    - **Fresh-agent acceptance.** Prepared from the four packed archives at `/tmp/lf-056-t7-clean`; one fresh Claude Code 2.1.353 session with model `claude-sonnet-5-5`, no inherited conversation, no Liveframe repository reads, working only in the prepared host from installed package READMEs/docs, MCP tools and host scripts; raw transcript local under `evidence/056-agent-acceptance/claude-stream.jsonl`. All four paths pass, with calls, outputs and host debug logs in `plans/evidence/056-agent-acceptance.md`:
      1. Bare host: `open_package`, `propose_install` and `propose_placement` each returned `not-offered`. Hooked host: `open_package` → `patch_template` one `set` op at `/root/children/1/props/text` → `diff_packages` with capture (manifest `content.code: true`, one tree `set` patch, 3 cells per side all errors empty) → `propose_install` `prop-install-1` → `propose_placement` `prop-placement-2`; no `pack_draft`, no whole template sent, nothing installed or placed.
      2. Digest by kind and bound digest; bad stream reported `invalid-prop` at chunk 1792 that closed `root/table/t1/owner/owner-text`; the agent fixed `label` → `text`, verified with `check_elements` (`nodes: 3` with sources, 17 with sample data), and streamed the fixed document to `ok: true`, 87 nodes with 12 host rows t1–t12 from a document holding only `$each`/`$path`.
      3. Authored template widget with `dataTable` on the host `tasks.log` handle, local selection carry, `tasks.archive` `fromLocal`, `mod+shift+a` shortcut, `stack` `onReorder`, catalog view state; live preview replaced the fixture token with a host-issued handle and captured 3 cells with no errors; debug log before and after was identical with `dispatchCalls: []`.
      4. Installed hello, layout-stacked and layout-columns; stacked order top/main/side, pressed hello count 1; replaced `page` with layout-columns via `PUT /placements/page` (same server/bundle) and reloaded to top/side/main with count still 1; hello 1.1.0 upgrade returned `classifyPackageChange` empty/none and `fits: true`, approval wrote revision 1 (history `0.json`); `fileStore` rollback wrote revision 2 with hello 1.0.0, state file byte-identical and surface count 1. No action dispatched; final `/debug/log` has `dispatchCalls: []`.
    - **Findings carried to Task 10** (Task 10's acceptance amended): F1 LF-54/LF-59 — `generated_types` digest drops `bound` when `kinds` is set (returns the unbound per-kind digest; docs silent). F2 LF-37/LF-61 — the preview page passes no `resources` reader to `<Preview>`, so a live `dataTable` shows "Rows could not be loaded" though the live handle is issued and validated. F3 LF-57/LF-56 — `patch_template` keeps version 1.0.0 while the hash changes, so installing it hits `version-conflict`; docs do not say to bump and no tool edits the manifest. F4 LF-57/LF-56 — template `action` events require `args` even when `fromLocal` fills every argument. Observations F5–F10: host `tasks.archive` shape differs from the SDK Audit example; capture widths are fixed by the host page and only learnable from the error; the upgrade response has no stored revision and first `PUT` leaves no revision/history; bound `check_elements` count is 3 without data vs 17 with sample data / 87 streamed; `demo.tasks` lacks `owner`; local selection bounds follow `tasks.archive` (16×32) rather than the table carry (256×128). None invalidates a later task; Task 10 decides whether to fix F1–F4.
    - **Acceptance log.** Regenerated `plans/evidence/056-acceptance.md`: 772 pass, 0 pending, 0 declined, 19 n/a, 0 fail, 0 unmapped; `055.T12.F3` now reads `pass`.
    - **Checks.** `bun run check:static` passed; targeted tests `agent-eval`, `acceptance-script`, `docs-wording`, `docs-links`, `docs-spec-structure` passed (listed in the commit run). No source file changed.

- [x] Task 8: Write the adoption-gate table for the whole request document and hand it to the reference host
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/056-adoption-gate.md` has three tables:
        1. **Requests.** One row for each of LF-18 to LF-65 (48 rows). Columns: id, title, status, release, plan and task, proof, what the app still owns, decision log. LF-26 and LF-36 name both of their releases.
        2. **Raised backlog items.** One row for each of the seventeen headings in the request document's "Backlog items this adoption needs" table, with the same columns.
        3. **Boundary decisions.** One row for each bullet of "Decisions needed before any plan", linking the decision log that settled it and the spec section it changed or kept.
      - A status is `delivered`, `declined` or `open`. `delivered` names the release (`0.4.1` or `0.5.0`), links the plan, and names at least one test in the checkout or one row of a bench record that proves the item's acceptance list, with the row ids of the release's acceptance log (`042-acceptance.md`, `049-acceptance.md` or `056-acceptance.md`). `declined` links a decision log that names who owns the problem. `open` says what is missing.
      - Every named test exists in the checkout, so `bun run check` runs it on the release commit. An item delivered in 0.4.1 or by plans 043–049 is therefore re-proved against the release, not only cited.
      - The file ends with the count of each status and one sentence: the gate is met when no row is `open`. Open rows go to the owner in Task 10. Until the release is verified from the registry, 0.5.0 rows read `0.5.0 (candidate)`.
      - The backlog entry "Hand adopter gaps to Synapta and Clay" (`plans/backlog.md:92`) gains a 0.5.0 bullet that links the table and `docs/adopters-0.5.md`, and lists what the adopter still owns: the declined rows, and the duties in the adopter responsibility checklist. It states that the table is not evidence that either production host conforms.
    - Performance: n/a — evidence. Bench-proved rows cite Task 6's record.
    - Code Quality: one hand-written table and one test that reads it. The test takes its id lists from the request document, so the table cannot drift from the request.
    - Security: each row for a security item (LF-18 to LF-22, LF-25 to LF-27) names the rejection test, not only the feature test. The "still owns" column repeats the app's duty wherever the library adds an interface and no policy: `authorize`, approval, admission, storage, the upload check.
  - Approach:
    - Skills to Use:
      - `verify-and-stop` — the table records proof; it adds no feature.
      - `liveframe-execution` — problem class first; record the adopter's gap, never bend the design to it.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - The request document: "Adoption gate" ("Settled means delivered, or declined with a decision log that says who owns the problem instead"), the Summary table (48 ids), "Backlog items this adoption needs" (17 rows), "Decisions needed before any plan" (6 bullets).
      - Plan [041](041-Phase-7-Part-AB-Request-Scope-And-0-4-1-Security-Hardening.md)'s scope decision (each item's release and plan); the Notes and acceptance logs of plans 041–055; Task 1's scope list.
      - `plans/backlog.md:92-114` (the handoff entry and its rule: record gaps for the adopters, never bend the library to them); `plans/requests/synapta-adoption-requests.md:4` (the "Delivery status" line an earlier request document carries).
      - `src/__tests__/acceptance-script.test.ts:71-124` (tests over plan evidence already run in `bun run check`).
    - Options Considered:
      - Generate the table from the three acceptance logs — rejected: they were produced at three commits by three release plans, and joining them needs a title convention the generator would have to trust. The table cites their row ids and the test checks that the named proofs exist.
      - Keep the gate inside the readiness review — rejected: the review is a go or no-go for one release; the gate covers three releases and is what the reference host reads.
      - Mark a moved or deferred item as settled — rejected: the request defines settled as delivered or declined, so anything else is `open`.
    - Chosen Approach:
      - Write the table by hand from the plans' notes, and guard it with a test that fails on a missing id, an unknown status, a named test that does not exist or a decision-log link that does not resolve.
    - API Notes and Examples:
      ```md
      | ID | Title | Status | Release | Plan | Proof | The app still owns | Decision log |
      |---|---|---|---|---|---|---|---|
      | LF-19 | A placement cannot pin a package's content | delivered | 0.5.0 | [043](../043-…md) | `<test name>`; 049-acceptance `043.T5.F1` | signatures, allowlists and revocation behind `admit` | <link> |
      ```
    - Files to Create/Edit:
      - `plans/evidence/056-adoption-gate.md`: new.
      - `src/__tests__/adoption-gate.test.ts`: new.
      - `plans/backlog.md`: the 0.5.0 bullet on "Hand adopter gaps to Synapta and Clay".
      - This plan: a numbered follow-up task above Task 9 for each `open` row the owner wants closed before the candidate (tentative).
  - Test Cases to Write:
    - `adoption_gate_has_a_row_for_every_request_and_raised_backlog_item`: parses the request document's two tables; fails when an LF id or a backlog heading has no row, or has two.
    - `adoption_gate_delivered_rows_name_proofs_that_exist`: fails when a named test is not found in the checkout or a plan link does not resolve.
    - `adoption_gate_declined_rows_link_an_existing_decision_log`: fails when the link is missing or the file is.
    - `adoption_gate_counts_match_its_rows`: fails when the closing counts disagree with the tables, so an `open` row cannot be hidden.
  - Notes (executed 2026-12-22):
    - **Table.** `plans/evidence/056-adoption-gate.md` has the three tables: 48 requests (LF-18 to LF-65, titles taken from the request Summary), 17 raised backlog headings and 6 boundary decisions from "Decisions needed before any plan". Requests: 48 delivered. Backlog: 16 delivered, 1 declined (G29, owner holds the gap per the 2026-12-03 decision); 0 open. Counts: 64 delivered, 1 declined, 0 open, so no follow-up task is added above Task 9. Releases: 0.4.1 rows name 0.4.1; 0.5.0 rows read `0.5.0 (candidate)`; LF-26 and LF-36 name both releases. Every delivered row names a plan link with task ids, at least one proof test (all found in the checkout), at least one pass row in `042`/`049`/`056-acceptance.md`, and bench-proved rows cite `056-bench.md` stage rows. Declined rows link a decision log that names the owner; all plan, decision-log and boundary links resolve.
    - **Findings for Task 10.** Task 7's F1–F4 are recorded in the LF-57, LF-59 and LF-61 "still owns" cells (digest `kinds` drops `bound`, preview page has no resources reader, patched package keeps its version, template action needs `args`). They remain Task 10 readiness items; no request row is open because its named proof tests and acceptance rows pass. The table is not evidence that either production host conforms.
    - **Backlog.** `plans/backlog.md` "Hand adopter gaps to Synapta and Clay" gains the 0.5.0 bullet linking `plans/evidence/056-adoption-gate.md` and `docs/adopters-0.5.md`, lists the declined row (G29), the declined parts and moved atomic-class route, and the duties in `docs/security-checklist.md`, and states the table is not evidence that either production host conforms. Its status line names Task 8.
    - **Checks.** `bun run check:static` passed; `adoption-gate`, `acceptance-script`, `docs-links` and `docs-wording` tests passed. No runtime, spec, shipped-doc or export changed.

- [x] Task 9: Bump to `0.5.0-rc.1`, set the 0.5.0 API baselines, publish under `next` and verify from the registry
  - Acceptance Criteria:
    - Functional:
      - Prerequisites, before the tag: every package's trusted publisher allows `npm publish` and `npm dist-tag`; a new package of Task 1 has its `0.0.0-stage` claim and a publisher no more than 2 days old.
      - One commit: every package at `0.5.0-rc.1`, companions peering on `~0.5.0-0`; `src/__tests__/workspace.test.ts`, the companion READMEs and `bun.lock` updated; one `0.5.0*.json` baseline per package generated from the checkout with `scripts/release/api-surface.ts`; empty `register-0.5.1*.json`; `api-stability.test.ts` switched to the 0.5.0 baselines, with the earlier baselines and registers kept as history.
      - `release:versions --tag v0.5.0-rc.1` passes. With the owner's go, the tag is pushed and the protected workflow publishes every package under `next` with provenance.
      - From a fresh directory: each package's archive gate against the registry (`archive-gate.ts --dir <dir> --package <name>@0.5.0-rc.1`); the installed API against the baselines; `getting-started-test.ts --registry` and `demo-test.ts --registry`; `liveframe check` from the installed package on Task 3's fixture, with `--catalog` and `--capabilities` set to the fixture's `catalog.json` and `capabilities.json` (amended by Task 3); `npm audit signatures --include-attestations` with an empty cache; `npm view <pkg> dist-tags` reads `next` = `0.5.0-rc.1` for each.
      - `plans/evidence/056-release-candidate.md` records the commands and outputs.
    - Performance: n/a.
    - Code Quality: CI publishes; no manual publish beyond Task 1's name claim.
    - Security: every package has provenance attestations at `0.5.0-rc.1`.
  - Approach:
    - Skills to Use:
      - `liveframe-execution`.
      - `verify-and-stop`.
    - Library Documentation to Check Before Implementation:
      - npm trusted publishing and `npm dist-tag` (see Task 1's record); re-check against the npm version `publish.yml` pins (12.2.1 at 0.4.0).
    - Documentation Reviewed:
      - Plan 040 Task 7 and its notes; plan 049's candidate task; `plans/evidence/040-release-candidate.md`; `.github/workflows/publish.yml`; `docs/compatibility.md:262-275`.
      - `src/__tests__/api-stability.test.ts:82-133` (the baseline tests per release for the core, the companions and A2UI; `register_0_4_1_holds_only_additive_entries` at `:94`; the 0.4.1 baselines through the 0.5.0 registers at `:117` and `:122`).
    - Options Considered:
      - Generate the baselines after the final tag — rejected for the reason plan 040 gives: baselines in the bump commit pin the API before anything can drift.
    - Chosen Approach:
      - The established release-candidate pattern, with the stored-document check added to the registry verification.
    - API Notes and Examples:
      ```sh
      bun run build && bun scripts/release/api-surface.ts . --out scripts/release/api/0.5.0.json --from "v0.5.0-rc.1 checkout"
      git tag v0.5.0-rc.1 && git push origin main v0.5.0-rc.1   # owner's go
      ```
    - Files to Create/Edit:
      - `package.json` and `packages/*/package.json`; `packages/*/README.md`; `bun.lock`; `src/__tests__/workspace.test.ts`.
      - `scripts/release/api/0.5.0*.json`; `scripts/release/api/register-0.5.1*.json`.
      - `src/__tests__/api-stability.test.ts`; `docs/compatibility.md`; `plans/evidence/056-release-candidate.md`.
  - Test Cases to Write:
    - `baseline_0_5_0_matches_the_checkout_through_the_0_5_1_register`, one per package.
    - `register_0_5_1_holds_only_additive_entries`.

      Each breaks on an unregistered declaration change.
  - Notes (executed 2026-12-22):
    - **Bump and API gate.** All four packages are at `0.5.0-rc.1` with companion peers at `~0.5.0-0`, `bun.lock`, the companion READMEs and `src/__tests__/workspace.test.ts` updated. The four `0.5.0*.json` baselines (core 415 declarations, starter 168, A2UI 6, QuickJS runner 3) were generated from the checkout with `api-surface.ts`, and four empty `register-0.5.1*.json` registers were added. `api-stability.test.ts` compares the checkout against the 0.5.0 baselines through the 0.5.1 registers, keeps the earlier baselines and registers as history, and retains the historical test names for the acceptance maps. `docs/compatibility.md` moves the gate to the new baselines. `release:versions --tag v0.5.0-rc.1` reports `4 packages at 0.5.0-rc.1`; `api-stability` and `workspace` pass 35 tests; `check:static` passes.
    - **Prerequisites found by the tag's Publish run.** The local `bun run check` could not pass under host load 16–110 (browser test timeout), so the tag's clean GitHub runner check was authoritative. Two defects blocked the publish workflow first:
      - the publish job's 45-minute timeout was shorter than `bun run check` plus the release gates now that the suite has 3,446 tests; `5713a1d` raised it to 75 minutes (only the publish job; the CI `check` split of Task 2 is unchanged, and no test or gate is skipped);
      - `plans/evidence/056-acceptance-map.json` cited three proof paths through `.claude/skills`, an absolute symlink that is absent on a clean checkout; `785564b` points them at the tracked `.agents/skills` files, and `acceptance-script.test.ts` passes 11 tests locally.
    - **Publish.** With the owner's go, `v0.5.0-rc.1` was pushed at `785564b` (the tag was moved through the prerequisite commits before any package was published; no manual publish was made). The protected `release` deployment was approved, and [Publish run 51022206621](https://github.com/ashiqrniloy/liveframe/actions/runs/51022206621) passed: `bun run check` 3,440 passed, 6 skipped, 0 failed; corpus replay, bundled audit, SBOM and archive gates passed; all three peer floors passed; demo 158 passed; all four packages published under `next` with signed provenance. The [release candidate record](evidence/056-release-candidate.md) has the commands, failure history and outputs; the two earlier runs published nothing.
    - **Registry verification.** `next` is `0.5.0-rc.1` and `latest` is `0.4.1` for all four packages. Each package passed its archive gate against the registry; a fresh consumer's installed APIs match the four `0.5.0*.json` baselines with zero differences; `liveframe check` from the installed package on Task 3's fixture reported 11 files, 0 failed, 1 skipped; the registry getting-started guide passed (3.0 s); the registry demo passed 158 tests (119.88 s); `npm audit signatures --include-attestations` with an empty cache reported `invalid: []`, `missing: []` and two attestation bundles per package; each SLSA provenance statement names `ashiqrniloy/liveframe`, `.github/workflows/publish.yml`, `refs/tags/v0.5.0-rc.1` and commit `785564b`. Trusted publishing settings could not be read non-interactively (`npm trust list` returned 401); the owner's 2026-12-05 confirmation of both publish and dist-tag permissions was re-checked against the npm 12.2.1 docs and the publish run proved publish with provenance. No new package or `0.0.0-stage` claim was needed.

- [x] Task 10: Review readiness with the owner, then publish `0.5.0` and verify it from the registry
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/056-release-readiness-review.md` lists every item as `fixed` with evidence, `declined` with its decision log, or `deferred` with the owner's approval: Task 1's scope list; every open backlog P1; every impact finding of plans 043–055 and 057 (plan 049's Task 14 included); plan 049's open findings named in the handoffs above; Task 3's stored-document result; Task 6's budget table; Task 7's evaluation and acceptance-run findings (the first-pass drops and F1–F10); the adoption-gate counts and every `open` row of Task 8; Task 9's registry verification; the four laws reviewed against those rows. The owner answers go or no-go, recorded verbatim. A deferral past 0.5.0 gets a decision log.
      - If the owner gives the go with a row still `open`, the gate file and the release notes say plainly that the adoption gate is not met and list those rows.
      - After the go: every package at `0.5.0`, peers `~0.5.0`, `CHANGELOG.md` dated; baselines regenerated only if a declaration changed since the candidate; `release:versions --tag v0.5.0`, `bun run check`, `release:gate`, peer floors, `demo:test` and the corpus replay pass on the commit; the tag is pushed, CI publishes under `latest`, and `next` moves to `0.5.0`.
      - Task 9's registry verification is repeated and recorded in `plans/evidence/056-release.md`. Then the adoption-gate table's 0.5.0 rows drop "(candidate)", and the request document gains a "Delivery status" line that links the table and `docs/adopters-0.5.md`. `roadmap.md` §3 records Phase 7's 0.5.0 as published and the request document's gate as met or not.
    - Performance: cites Task 6.
    - Code Quality: CI only.
    - Security: provenance verified for each package; the four laws reviewed in the readiness document.
  - Approach:
    - Skills to Use:
      - `liveframe-execution`.
      - `verify-and-stop`.
      - `create-decision-log` — for the go and for deferrals.
    - Library Documentation to Check Before Implementation:
      - none beyond Task 9.
    - Documentation Reviewed:
      - `plans/evidence/040-release-readiness-review.md` and `plans/evidence/040-release.md` (the pattern); `decision-logs/2026-11-22-0347-go-on-0-4-0.md`; plan 049's readiness task.
    - Options Considered:
      - Separate review and publish tasks — merged, as plans 040 and 049 did: the publish is mechanical once the go is given, and the go stays a hard stop inside the task.
      - Hold the release until no gate row is open — left to the owner: the gate is the adopter's condition for adopting, not this repository's condition for publishing.
    - Chosen Approach:
      - The established readiness review and final-release pattern, with the adoption gate as one of its inputs.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `plans/evidence/056-release-readiness-review.md`; `plans/evidence/056-release.md`; `plans/evidence/056-adoption-gate.md`.
      - `package.json` and `packages/*/package.json`; `packages/*/README.md`; `bun.lock`; `src/__tests__/workspace.test.ts`; `CHANGELOG.md`; `docs/compatibility.md`.
      - `scripts/release/api/0.5.0*.json` (only if changed); `plans/requests/synapta-0.4.0-requests.md` (the status line only); `roadmap.md`; `decision-logs/<date>-go-on-0-5-0.md`.
  - Test Cases to Write:
    - n/a — release verification. Task 9's API tests and Task 8's gate tests re-run on the final commit.
  - Notes (executed 2026-12-22):
    - **Owner go and dispositions.** The owner answered verbatim: "Approve all proposed dispositions and go". The answer and every deferral past 0.5.0 are recorded in [decision-logs/2026-12-22-1720-go-on-0-5-0.md](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md); [056-release-readiness-review.md](evidence/056-release-readiness-review.md) marks every scope item, open P1, impact finding, Task 3 result, Task 6 budget/A-B finding, Task 7 finding, carried plan 049 finding, adoption-gate count and Task 9 verification as fixed, declined with a decision log or deferred with owner approval, and reviews the four laws. Adoption gate: 64 delivered, 1 declined (G29), 0 open.
    - **Release commit.** `caba035` (`Plan 056 T10: Prepare the 0.5.0 release`) has all four packages at `0.5.0`, companions peering `~0.5.0`, `bun.lock`, companion READMEs, `CHANGELOG.md` dated 2026-12-22, `SECURITY.md` at 0.5.x, README/adopter/migration/compatibility release text, updated `042`/`049` acceptance-map release needles and `workspace.test.ts`. No declaration changed, so the `0.5.0*.json` baselines and `0.5.1` registers were not regenerated. Local `check:static`, `release:versions --tag v0.5.0`, corpus replay, `release:gate` and targeted 65 tests passed.
    - **Publish and registry verification.** `v0.5.0` was pushed at `caba035` with the owner's go; the protected deployment was approved and [Publish run 51052268968](https://github.com/ashiqrniloy/liveframe/actions/runs/51052268968) passed (`bun run check` 3,440 passed/6 skipped/0 failed; corpus replay, bundled audit, SBOM, archive gates, all three peer floors, demo 158 passed; all four published under `latest` and `next` moved to `0.5.0`). Registry checks in [056-release.md](evidence/056-release.md): all four archive gates, fresh consumer API comparisons zero differences, installed `liveframe check` 11 files/0 failed/1 skipped, getting-started 7.0 s, demo 158 passed, `npm audit signatures` invalid/missing empty with two bundles each, SLSA provenance names `v0.5.0` and `caba035`.
    - **Close-out.** `056-adoption-gate.md` rows drop the candidate marker and state the gate is met; `plans/requests/synapta-0.4.0-requests.md` has the Delivery status line; `roadmap.md` §3 records 0.5.0 published and the gate met; `docs/compatibility.md`, `docs/adopters-0.5.md` and `docs/migration-0.5.md` record the release. Task 11 remains the release-level architectural impact sweep.

- [x] Task 11: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional:
      - The twelve impact areas are swept against the whole 0.5.0 release (plans 043–057, every published package, the registry archives and the outsider docs) and recorded in `plans/evidence/056-impact-analysis.md`, each area filled or `None — <reason>`.
      - The sweep also closes the family: it lists every `open` or `declined` row of the adoption gate with where it now lives (a decision log, a backlog entry, or the adopter).
      - Findings go to the owner in one table with a recommended disposition. `execute` findings become tasks above this one; `backlog` findings go to `plans/backlog.md` and Further Actions.
      - `plans/README.md` and `roadmap.md` §3 record plan 056's actual status.
    - Performance: the sweep lists every budget plans 050–055 and 057 added, with its figure in Task 6's record.
    - Code Quality: findings cite `file:line`; the sweep checks that every register entry has a migration or changelog line.
    - Security: the four laws reviewed across every 0.5.0 surface named in Task 4, each with the rejection test that holds it.
  - Approach:
    - Skills to Use:
      - `create-plan` — "Final task: impact analysis" and the backlog handoff.
      - `liveframe-execution`.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `references/liveframe.md` §5; the impact analyses of plans 050–055 and 057; `plans/evidence/040-impact-analysis.md` (the release-level pattern).
    - Options Considered:
      - none beyond the standard sweep.
    - Chosen Approach:
      - One release-level sweep after Task 10.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `plans/evidence/056-impact-analysis.md`; `plans/backlog.md`; `roadmap.md`; `plans/README.md`; this plan's Compromises Made and Further Actions.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-12-22):
    - **Sweep and close-out.** [056-impact-analysis.md](evidence/056-impact-analysis.md) sweeps the twelve areas against the published `0.5.0` release, closes the adoption gate (64 delivered, 1 declined G29, 0 open; declined parts mapped to decision logs/backlog/adopter), tables all 46 security-audit surfaces with their rejection tests, and lists every budget added by plans 050–055 and 057 with its figure in Task 6's record.
    - **Owner dispositions.** The three new findings F1–F3 went to the owner in one table with recommended dispositions; the owner answered verbatim `Approve all three backlog P3 dispositions`. All three are added to [plans/backlog.md](../backlog.md) and Further Actions: move the docs-wording later-release test past 0.5.0, update `cross-spawn` to clear the dev advisory, and print the CSS bench `browserSwitch` metrics. Task 10's owner-approved deferrals (Task 7 F1–F4/F6, plan 049 F8/F9b and the style-record check gap, the renderer A/B cost) have backlog entries after this handoff.
    - **Status.** [plans/README.md](README.md) and [roadmap.md](../roadmap.md) §3 record plan 056 complete. No source, format or threshold changed in Task 11; `bun run check:static` and the targeted docs/acceptance tests passed.

## Verification (whole plan)

- `timeout 1500 bun run check`
- `LIVEFRAME_BROWSER=webkit timeout 1500 bun run test` and `LIVEFRAME_BROWSER=firefox timeout 1500 bun run test`
- `timeout 2400 bun scripts/release/peer-floors.ts`
- `timeout 900 bun run release:gate`, `timeout 900 bun run demo:test`, `timeout 900 bun run guide:test`
- `timeout 300 bun --conditions liveframe:source scripts/release/corpus-replay.ts --from v0.2.3`
- `timeout 120 bun src/cli/liveframe.ts check src/__tests__/fixtures/stored-0.4.1`
- `timeout 1800 bun run bench` (every stage runs; enforced classes fail the run)
- A dispatch of `.github/workflows/bench.yml` on the release commit (`base` `v0.4.1`); its record saved as `plans/evidence/056-bench.md`
- `bun scripts/release/acceptance.ts --plans 050-055,057 --map plans/evidence/056-acceptance-map.json --bench plans/evidence/056-bench.md --out plans/evidence/056-acceptance.md`, and plan 049's `--plans 043-049` log re-run on the release commit
- `timeout 120 bun test --conditions liveframe:source ./src/__tests__/adoption-gate.test.ts ./src/__tests__/stored-documents.test.ts`
- `timeout 120 bun scripts/release/versions.ts --tag v0.5.0`
- `timeout 900 bun scripts/getting-started-test.ts --registry` and `timeout 900 bun scripts/demo-test.ts --registry`
- `npm view <package> dist-tags` for every package of `packageDirs()`
- The CI run on the tagged commit, including the `platforms` job

## Compromises Made

- **The release record omits one budget figure.** Task 6's record reports the CSS stage passing but not `browserSwitch.threeNested.maxMs`, because `bench/css.bench.ts` records the metric without printing it. No budget changed; finding F3 is backlogged P3 rather than rerunning the suite after the release.
- **Task 10's readiness review missed two carry-overs.** The docs-wording later-release check still included 0.5.0 and the `cross-spawn` dev advisory was unlisted. Task 11 put both in the owner table; the owner approved backlog P3 and no shipped package or threshold changed. Task 10's other approved deferrals were recorded in the go log but had not been added to the backlog until this handoff.

## Further Actions

- **P3: Move the docs-wording later-release test past 0.5.0** (impact F1) — the regexp still treats 0.5.0 as a later release; backlog entry `Move the docs-wording later-release test past 0.5.0`.
- **P3: Update cross-spawn to clear the dev advisory** (impact F2) — repository-only MCP client dependency, not shipped; update the lock and verify `bun audit`; backlog entry `Update cross-spawn to clear the dev advisory`.
- **P3: Print the CSS bench `browserSwitch` metrics** (impact F3) — the Task 6 record lacks `browserSwitch.threeNested.maxMs`; backlog entry of that name.
- **P3: Clarify the `generated_types` digest with `kinds` and `bound`** (Task 10 approved deferral, Task 7 F1) — backlog entry of that name.
- **P3: Give the preview page a resources reader** (Task 10 approved deferral, Task 7 F2) — backlog entry of that name.
- **P3: Tell authors to bump a template widget's version after `patch_template`** (Task 10 approved deferral, Task 7 F3) — backlog entry of that name.
- **P3: Pass action args in the template action example** (Task 10 approved deferral, Task 7 F4) — backlog entry of that name.
- **P3: List capture widths in the capture error** (Task 10 approved deferral, Task 7 F6 / plan 049 F8) — backlog entry of that name.
- **P3: Check a style record's body in `liveframe check` without a catalog** (Task 10 approved deferral, plan 049 Task 11d gap) — backlog entry of that name.
- **P3: Trim the cumulative 0.5.0 `render()` cost against v0.4.1** (Task 10 approved deferral, Task 6 A/B) — backlog entry of that name.
- **P4: Document `pack_draft` icons and digest local intents** (Task 10 approved deferral, plan 049 F9b) — backlog entry of that name.
