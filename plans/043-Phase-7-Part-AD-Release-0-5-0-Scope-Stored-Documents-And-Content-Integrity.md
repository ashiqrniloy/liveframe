# Phase 7 Part AD: 0.5.0 Scope, Stored Documents and Content Integrity

Depends on: plan [042](042-Phase-7-Part-AC-Release-0-4-1.md) complete (0.4.1 published, so the `v0.4.1` tag exists) and plan [041](041-Phase-7-Part-AB-Request-Scope-And-0-4-1-Security-Hardening.md) Task 1 (the request-scope decision places these items in 0.5.0). Followed by plans [044](044-Phase-7-Part-AE-Intent-Boundary.md) (intent boundary), [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md) (host session and store), [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md) (validation, streaming, hydration), [047](047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md) (carriers and navigation), [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md) (layout, recipes, overlays) and [049](049-Phase-7-Part-AJ-Release-0-5-0.md) (the 0.5.0 release). Source: [`requests/synapta-0.4.0-requests.md`](requests/synapta-0.4.0-requests.md), items LF-63, LF-19, LF-20 and the 0.5.0 half of LF-26.

## Objectives

- Record the 0.5.0 scope decision and gate every 0.5.0 change against the 0.4.1 surface with a register that allows documented breaks.
- Give an app that stores documents a rule it can plan on, a replay that proves the rule, and a command that checks its own documents before an upgrade (LF-63).
- Let a placement pin the content of the package it names, and let the app admit or refuse a package before any code runs (LF-19).
- Let a URL rule name hosts, per catalog and per deployment, and stop preview capture fetching anything else (LF-20).
- Make running agent-written drafts with the process's own permissions an explicit choice (LF-26).

## Expected Outcome

- `decision-logs/<date>-release-0-5-0-scope.md` is approved. It holds the 0.5.0 item table, the breaks allowed, and the stability rule's starting release.
- `src/__tests__/api-stability.test.ts` compares the checkout against `scripts/release/api/0.4.1*.json` through `register-0.5.0*.json`. `docs/migration-0.5.md` and `docs/adopters-0.5.md` exist and are covered by the migration-guide test.
- `docs/compatibility.md` and spec §13 state the stored-document rule and the 1.0 criteria. A CI step replays every released corpus from 0.2.3 against the checkout.
- `liveframe check <dir>` validates an adopter's stored documents and prints each failure with its migration heading. `liveframe migrate <dir>` rewrites records when a registered break needs it. The getting-started guide runs `liveframe check`.
- A placement with `widget.hash` loads only the package with that hash. A different package under the same `id@version` is `hash-mismatch` before verification and before any runner.
- `HostWiring.admit` is called for the package and each library before the runner. Anything but `true` fails the load.
- `url: { schemes, relative?, hosts? }` rejects an off-list host with `invalid-prop`. `compileValidator({ urlHosts })` narrows a catalog's URL rules for one deployment.
- The Playwright capture backend makes no request outside its allowlist. `docs/security.md` has an `img-src` and `connect-src` section.
- `liveframe mcp` exits with a typed error when its config names neither `runner` nor `trustDrafts: true`.

This plan opens the 0.5.0 work of roadmap Phase 7. It implements spec §5 (the `url` keyword), §7.3 (packages), §7.4 (the placement record), §7.5 (capture and authoring), §7.7 (the host pipeline) and §13 (the CLI and compatibility), and edits each section in the task that changes it. No §14 non-goal is lifted: `admit` is a hook the app implements, so signatures, allowlists, revocation and approval stay the app's (§7.4 rule 3). No version is bumped and nothing is published here; plan 049 releases. Not in this plan: the placement's `revision` and history (LF-55, plan [053](053-Phase-7-Part-AN-Layouts-As-Widgets-And-Customization-Records.md)), `navigate` targets that reuse the URL rule (LF-48, plan 047), and the draft size bounds of LF-26 (plan 041).

### Findings from the survey

The executor settles each finding in the task named before building it.

| # | Finding | Settled in |
|---|---|---|
| S1 | LF-63's rule ("a `/1` document valid in one release is valid in every later release") does not hold for history. 0.3.0 broke stored documents on purpose: `fr` on dimension props, `semantics` enums and recipe states that follow the vocabulary, and `catalog-mismatch` (`docs/compatibility.md`, "0.3.0 — What breaks"). The rule can only bind from a named release forward, and the replay from 0.2.3 needs an exception list. | Task 1 (starting release), Task 2 (exceptions) |
| S2 | 0.5.0 itself may break stored documents (Task 1 allows breaks). The rule and those breaks agree only if the rule starts at 0.5.0, or every 0.5.0 break to a stored format ships with a `liveframe migrate` step. | Task 1 |
| S3 | LF-26 says `createAuthoring()` defaults to `workerRunner()`. It does not: `AuthoringOptions.runner` is required (`src/authoring/index.ts:39`; `docs/mcp.md:45`). Only `liveframe mcp` defaults (`src/cli/mcp.ts:542-543`, `AuthoringConfig.runner?` at `src/preview/authoring.ts:45`). | Task 10 |
| S4 | LF-20 asks for the starter's `image.src` to become relative-only. That narrows a prop of an installed catalog (`starter.ui@1`), which the starter's own rule says needs a catalog major ("Removing a kind or changing a prop type requires a catalog major such as `starter.ui@2`", `docs/compatibility.md`). It also makes stored trees and packages with `https` images invalid, which S1's rule forbids without a registered break. | Task 1 (the choice), Task 9 |
| S5 | `checkUrl` is one linear pass with no `URL` global (`src/url.ts:10-33`), and `urlPattern` must give the same verdicts for generated JSON Schema (`src/url.ts:44-55`). A host check has to keep both properties, in three evaluators: `src/schema.ts:288`, `src/validate/schema.ts:133` and the generated pattern. | Task 7 |
| S6 | Catalog-level validator work is cached by the text of `(catalog, capabilities)` (`src/validate/compile.ts:263-275`). A deployment's `urlHosts` must be part of that key, or two deployments share one rule. Plan 041 changes the cache bound (LF-34); Task 8 builds on what it leaves. | Task 8 |
| S7 | The capture backend interface is `open(url)` (`src/preview/capture/index.ts:69-72`). Blocking requests needs an allowlist to reach the backend, so custom backends see a new optional argument. | Task 9 |

## Rules for every task

1. **The register.** Every declaration or schema change has an entry in `scripts/release/api/register-0.5.0.json` (or the companion register), created in Task 1. `added` and `widened` need a reason. `removed` and `changed` also need a `migration` naming an exact heading of `docs/migration-0.5.md`, a CHANGELOG line and an adopter checklist, all in the same task. A behaviour-only break keeps the declaration unchanged, so it is recorded with regression evidence and a migration heading, not a fake `changed` entry (plan 026 Task 1 notes).
2. **Format chores.** A format addition changes its TS type and JSON Schema together, adds corpus cases under `conformance/corpus/`, adds its rejections to the validator with a test each, and updates the generators in `src/sdk/gen.ts` where the form is authorable there.
3. **Stored documents.** No task changes the meaning of a document that is valid today unless Task 1's decision lists that break. Existing corpus expectations and hash vectors change only with a break entry that names the file.
4. **Fail closed.** Each new check refuses when it cannot decide. A value the host check cannot parse is rejected, a hook that throws refuses the load, and a missing allowlist blocks.
5. **Problem class first.** Synapta's request is the evidence for each item. No shape here is chosen to ease its migration.

## Handoffs from sibling plans

The sixteen plans of this family were drafted in parallel from one request document. These are the points the other plans' surveys raised that bear on this one. Settle each before the task it names starts. Where a sibling plan has changed since, its file wins and this list is amended.

- **One decision on the starter catalog.** Three 0.5.0 items each narrow `starter.ui@1`: `image.src` relative-only (Task 9), parent kinds on `radio`, `tableRow` and `tableCell` (plan [047](047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md)) and a declared icon set (plan [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md), LF-51). Task 1 decides once whether 0.5.0 publishes `starter.ui@2`, and plan [049](049-Phase-7-Part-AJ-Release-0-5-0.md) writes one migration heading for it.
- **Task 1 lists the stored documents each 0.5.0 plan changes**, so the stability rule's start (finding S2) is decided on facts. Known so far: plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md) adds a stored format (`liveframe-served/1`), which `liveframe check` must cover; plans [044](044-Phase-7-Part-AE-Intent-Boundary.md), [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md), [047](047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md) and [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md) add optional fields to catalogs, manifests and design systems; plan 045's paged `listPlacements`, plan 046's `push()` result and `portal` prop, and plan 048's overlay responsive values are API or behaviour breaks, not stored-document breaks.
- **Plan [056](056-Phase-7-Part-AQ-Release-0-6-0.md) reads the rule strictly**: a replay exception for `v0.5.0` or later is allowed only if its register entry names a tested `liveframe migrate` step. Write the rule so that reading is the stated one.
- **Invert plan [042](042-Phase-7-Part-AC-Release-0-4-1.md)'s test in Task 5.** `hash_mismatch_detects_a_stale_hash_and_not_a_recomputed_one` pins today's limit; with a pin, a recomputed hash under the same `id@version` is refused.
- **Generate the `0.4.1*.json` baselines in Task 1.** Plan 042 does not create them.
- **Task 8 builds on plan [041](041-Phase-7-Part-AB-Request-Scope-And-0-4-1-Security-Hardening.md)'s cache** (LF-34): a keyed lookup bounded at 64 with no public option. `urlHosts` joins that key.
- **The pin and `admit` run on every load path.** Plan [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md) adds an optional `Store.load` and an optional `deletePackage`; after a delete a different hash can be stored under the same version, so the pin is the only protection. Both plans' guides say so in the same words.
- **One home for per-deployment URL narrowing.** Plan [047](047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md) (LF-48) proposes the navigation rule in `capabilities.navigation` and reuses Task 7's host grammar. Decide here whether narrowing lives only on `compileValidator({ urlHosts })`. **Decided in Task 1:** it does; plan 047 reuses the host grammar without a per-deployment list.
- **A package is named by `{ id, version, hash }`** in plans [045](045-Phase-7-Part-AF-Host-Session-Store-And-Transport.md), [053](053-Phase-7-Part-AN-Layouts-As-Widgets-And-Customization-Records.md) and [055](055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md). Keep that shape in Tasks 5 and 6.
- **Plans [049](049-Phase-7-Part-AJ-Release-0-5-0.md) and [056](056-Phase-7-Part-AQ-Release-0-6-0.md) run `scripts/release/corpus-replay.ts` as a release gate** and read `corpus-replay.exceptions.json`. Keep both names.

## Tasks

- [x] Task 1: Record the 0.5.0 scope decision and gate the 0.4.1 surface with a breaking-aware register
  - Acceptance Criteria:
    - Functional:
      - Write `decision-logs/<date>-release-0-5-0-scope.md` with `create-decision-log`, created only after the owner approves. It records:
        1. **The item table.** Every LF item and backlog item that plan 041 Task 1 placed in 0.5.0, with its plan (043–049) and `include`, `defer to 0.6.0` or `decline`. A declined item names who owns the problem.
        2. **The breaks allowed.** One row per known break with the documents or code an adopter must change. Known at drafting: `liveframe mcp` without `runner` or `trustDrafts` (Task 10); the starter's `image.src` rule (finding S4); the intent origin, the `Served` shape and the `Store` interface (plans 044 and 045).
        3. **The stability rule's start** (findings S1, S2). Proposal: the rule binds from 0.5.0. A `/1` document valid under 0.5.0 is valid under every later release of that format version; documents from 0.2.3 to 0.4.1 are covered by the replay with a recorded exception list.
        4. **The starter choice** (finding S4): a `starter.ui@2` catalog major, or a registered minor break in `starter.ui@1`, or no change to the catalog and a deployment default through `urlHosts`.
      - Confirm `scripts/release/api/0.4.1.json`, `0.4.1-starter.json`, `0.4.1-runner-quickjs.json` and `0.4.1-a2ui.json` exist with `generatedFrom` naming `v0.4.1`. If plan 042 did not write them, generate each from a temporary worktree at the tag, as plan 033 Task 1 did for 0.3.0.
      - Create `register-0.5.0.json`, `register-0.5.0-starter.json`, `register-0.5.0-runner-quickjs.json` and `register-0.5.0-a2ui.json` as `[]`. The comparator accepts `added`, `widened`, `removed` and `changed`, with the migration-heading check pointed at `docs/migration-0.5.md`.
      - `api-stability.test.ts` compares the checkout against the 0.4.1 baselines through the 0.5.0 registers. The 0.4.1 registers stay as history. Test names that earlier acceptance maps cite are kept (`src/__tests__/api-stability.test.ts:67`).
      - Create `docs/migration-0.5.md` (introduction, an empty "Breaking changes" section) and `docs/adopters-0.5.md` (a table of LF item, API and limit, empty rows filled by each task). `migration-guide.test.ts` covers the new guide.
      - `roadmap.md` §2 Phase 7 names the approved 0.5.0 scope and links the log.
    - Performance: n/a — documents, data files and a test baseline.
    - Code Quality: one comparator, reused; no second script. The decision log holds the table once, and the plans link to it.
    - Security: n/a for runtime paths. The gate makes every contract change visible, which protects each law's public contract from an unreviewed change.
  - Approach:
    - Skills to Use:
      - `create-decision-log` — the scope, the breaks and the rule's start are release decisions that need explicit approval.
      - `liveframe-execution` — authority order and the API gate (`references/formats.md`).
    - Library Documentation to Check Before Implementation:
      - none; read `scripts/release/api-surface.ts` (the `change` union and the migration-heading check) and `src/__tests__/api-stability.test.ts:1-100`.
    - Documentation Reviewed:
      - `docs/compatibility.md` ("The 0.3.0 gate", "Versions", "The 0.4.x promise"); plan 026 Task 1 (breaking-aware register, the notes on behaviour-only breaks); plan 033 Task 1 (baseline from a tag, the acceptance-map test names it broke).
      - `plans/requests/synapta-0.4.0-requests.md` "Why the targets are grouped this way": 0.5.0 holds what an adopter writes into stored documents or its backend.
    - Options Considered:
      - Keep the `0.4.0*.json` baselines layered under the 0.4.1 registers — rejected: an `added` entry only has to be absent from the baseline, so a later change to a 0.4.1 declaration would pass unreviewed (the reason plan 033 gave for a 0.3.0 baseline).
      - An additive-only register — rejected: the request's 0.5.0 items change the intent origin, `Served` and `Store`, which a minor may break with a migration (`docs/compatibility.md`, "Versions").
      - State the stability rule from 0.2.3 — rejected as the proposal: it is already false (finding S1).
    - Chosen Approach:
      - One scope decision before any 0.5.0 code, mirroring plan 026 Task 1: baseline from the last published tag, a register tied to migration headings by the comparator.
    - API Notes and Examples:
      ```bash
      git worktree add /tmp/lf-0.4.1 v0.4.1
      (cd /tmp/lf-0.4.1 && bun install --frozen-lockfile && bun run build)
      bun scripts/release/api-surface.ts /tmp/lf-0.4.1 --out scripts/release/api/0.4.1.json
      ```
    - Files to Create/Edit:
      - `decision-logs/<date>-release-0-5-0-scope.md`: the decision.
      - `scripts/release/api/0.4.1*.json` (only if missing), `scripts/release/api/register-0.5.0*.json`: baselines and registers.
      - `scripts/release/api-surface.ts`: the migration guide path for this release (tentative — only if the path is fixed to `migration-0.4.md`).
      - `src/__tests__/api-stability.test.ts`, `src/__tests__/migration-guide.test.ts`: new baseline, registers and guide.
      - `docs/migration-0.5.md`, `docs/adopters-0.5.md`: scaffolds. `docs/compatibility.md`: name the 0.5.0 gate.
      - `roadmap.md`: §2 Phase 7 bullet.
      - Plans 043–049: amend any task whose shape the decision changed.
  - Test Cases to Write:
    - `baseline_0_4_1_matches_the_checkout_through_the_0_5_0_register`: fails on any unregistered declaration or schema change.
    - `register_0_5_0_break_needs_a_migration_0_5_heading`: a fixture `removed` entry with an unknown heading fails the comparator.
    - `migration_0_5_guide_is_structured`: fails when the guide loses its "Breaking changes" section or a sample that does not parse.
  - Notes (executed 2026-11-24):
    - The owner approved every recommended option: [decision](../decision-logs/2026-11-24-2209-release-0-5-0-scope.md).
      - Every 0.5.0 item is `include`.
      - Four break groups are allowed: the authoring runner, the host contracts of 044/045, the renderer of 046/048 and emit ordering. No stored document breaks.
      - The stored-document rule binds from 0.5.0 (findings S1 and S2 closed).
      - `starter.ui@2` goes beside an unchanged `starter.ui@1` (finding S4 closed for the choice; Task 9 builds it).
      - `liveframe migrate` ships now, with `RecordMigration` and `recordMigrations` on `/store`.
      - `admit` refusals use `not-admitted`.
      - URL narrowing lives only on `compileValidator({ urlHosts })`.
      - The 1.0 criteria are approved as proposed.
    - The `0.4.1*.json` baselines did not exist. All four were generated from a scratch worktree at `v0.4.1` (`1079399`) with `generatedFrom: "v0.4.1 tag worktree"`.
    - `api-surface.ts` needed no change: `compareApiSurface` already takes the migration guide text as an argument, and the test passes `docs/migration-0.5.md`.
    - `api-stability.test.ts` checks the checkout and the three companions against the 0.4.1 baselines through the four 0.5.0 registers. It also checks that 0.5.0 host actions appear in `docs/adopters-0.5.md`. The cited test names are kept: `baseline_0_4_0_matches_the_checkout_through_the_0_4_1_register` and the two 0.4.0 companion tests now verify the 0.4.0→0.4.1 transition between baselines, like the 0.3.0 history test.
    - `migration-guide.test.ts` pulls the break-to-heading check into `checkBreaks`, and `migration_0_5_guide_is_structured` reuses it with `checkSamples`. Both new tests were mutation-checked: renaming "Breaking changes" fails one, and a stale register entry fails the other.
    - `docs/compatibility.md` gains "The 0.5.0 gate". `roadmap.md` §2 Phase 7 has the scope bullet.
    - Plans 047, 048 and 049 have their starter and URL-narrowing handoffs amended. In this plan, Tasks 4, 6 and 9 now state the approved shapes.
    - Wording constraint for later tasks: `docs-wording.test.ts` `no_doc_presents_a_later_release_item_as_shipped` rejects "in 0.5.0" or "from 0.5.0" in docs. The new guides avoid both phrases until plan 049 relaxes the test.

- [x] Task 2: State the stored-document stability rule and replay every released corpus in CI (LF-63)
  - Acceptance Criteria:
    - Functional:
      - `docs/compatibility.md` gains "Stored documents": the rule as Task 1 approved it, the list of stored formats it covers (catalog, capabilities, theme, design system, manifest, package, template, placement, style record, state, UI tree and tree patch), and what it does not cover (an older validator reading newer documents, which fails closed). Spec §13 states the same rule in its Rules list.
      - `scripts/release/corpus-replay.ts` reads `conformance/corpus/` from each release tag from `v0.2.3` onward (`git archive <tag> conformance/corpus`), and runs every case that release expected valid through the checkout's validators. A case that is now invalid fails the script unless `scripts/release/corpus-replay.exceptions.json` lists its tag, file and the register break entry that allowed it.
      - The exception list starts from the break entries of `register-0.3.0.json` and `register-0.4.0.json` that name corpus files, plus this release's. An exception with no matching register entry fails the script.
      - CI runs the script after `bun run check`, with tags fetched. It is a release gate in plan 049.
    - Performance: the replay is outside `bun run check`. It finishes in under 60 s for the ten tags from `v0.2.3` to `v0.4.1` on CI.
    - Code Quality: the replay reuses the corpus runner's case reader (`src/__tests__/corpus.test.ts:101-130`), moved to one shared module, with an adapter per older case shape only where a tag needs one.
    - Security: law 2. A release cannot silently start rejecting, or change the meaning of, a document a host already stored and validated.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md` for the corpus and its case format.
      - `migration` — the rule is a compatibility promise with preservation proof.
    - Library Documentation to Check Before Implementation:
      - none; read `src/__tests__/corpus.test.ts` and `conformance/corpus/*/docs`.
    - Documentation Reviewed:
      - LF-63; `docs/compatibility.md:17-21` and "0.3.0 — What breaks"; the corpus sizes per tag (`v0.2.3` 123 files, `v0.3.0` 282, `v0.4.0` 370, by `git ls-tree`); `.github/workflows/ci.yml:33-59`.
    - Options Considered:
      - Commit a snapshot of each release's corpus under `conformance/history/` — rejected: it ships hundreds of duplicate files in the archive, and the tags already hold them.
      - Install each published version from npm and run its validators against today's corpus — rejected: that tests the opposite direction (old code, new documents), which the rule does not promise.
      - Run the replay inside `bun run check` — rejected: a shallow clone has no tags, and the check must not depend on network or history.
    - Chosen Approach:
      - Read old corpora from tags, replay only cases that were valid, and tie every exception to a register entry so the list cannot grow unreviewed.
    - API Notes and Examples:
      ```bash
      bun --conditions liveframe:source scripts/release/corpus-replay.ts --from v0.2.3
      # corpus-replay.exceptions.json
      # [{ "tag": "v0.2.3", "file": "ui-tree/valid-fr-width.json", "register": "register-0.3.0.json", "migration": "Dimension props reject fr" }]
      ```
    - Files to Create/Edit:
      - `scripts/release/corpus-replay.ts`, `scripts/release/corpus-replay.exceptions.json`: new.
      - `src/__tests__/corpus-cases.ts` (shared reader, tentative name) and `src/__tests__/corpus.test.ts`: use it.
      - `src/__tests__/corpus-replay.test.ts`: the script on fixture corpora, no git.
      - `.github/workflows/ci.yml`: `fetch-tags: true` and the replay step.
      - `docs/compatibility.md`, `docs/spec.md` §13, `docs/adopters-0.5.md`, `CHANGELOG.md`.
  - Test Cases to Write:
    - `replay_fails_when_a_once_valid_case_is_now_invalid`: a fixture corpus with a valid case the checkout rejects fails the script.
    - `replay_exception_needs_a_register_break_entry`: an exception naming no register entry fails.
    - `replay_ignores_cases_that_were_invalid`: a once-invalid case that is now valid passes (additions are allowed).
    - CI evidence: the replay over `v0.2.3`…`v0.4.1` passes with the recorded exceptions, logged in the task notes.
  - Notes (executed 2026-11-24):
    - `docs/compatibility.md` gains "Stored documents". It holds the rule as Task 1 approved it, the twelve stored formats, the fail-closed reverse direction, the `liveframe migrate` condition for later breaks (plan 056's strict reading) and the replay. Spec §13 gains Rules item 5. Both texts avoid "in/from 0.5.0", per the wording constraint from Task 1.
    - `src/__tests__/corpus-cases.ts` now holds the case reader, `runCase`, `checkResult` and `checkCase`, with the corpus root as a parameter. `corpus.test.ts` keeps its three tests and its kind tables. `runCase` returns `{ result, render? }`, so a template's render is checked by the caller and is no longer checked inside the runner. Older tags needed no adapter: the v0.2.3–v0.4.1 case files all parse with today's reader.
    - `scripts/release/corpus-replay.ts` exports `replayCorpora` (no git), `releaseTags` and `releaseVersion`. Its `main` archives each tag into a temporary directory. Beyond the plan, it also fails on a stale exception (the case is valid now) and on an exception that names no once-valid case in a replayed tag. Without those checks the list could grow unreviewed.
    - Release candidates are skipped: the rule covers published releases. A one-off run over `v0.2.3-rc.1`, `v0.3.0-rc.1`, `v0.4.0-rc.1`, `v0.4.1-rc.1` and `v0.4.1-rc.2` was also clean. The four release tags are `v0.2.3`, `v0.3.0`, `v0.4.0` and `v0.4.1`. The plan's "ten tags" counted candidates.
    - **Finding: the exception list is empty.** Local evidence: `v0.2.3` replayed 12 once-valid cases, `v0.3.0` 32, `v0.4.0` 44 and `v0.4.1` 46, with 0 exceptions and 0 failures in 0.2 s, far below the 60 s budget. The 0.3.0 corpus breaks named in `register-0.3.0.json` changed an already-invalid case (`design-system/unknown-state.json`) or added new rejection cases. No once-valid case touched `fr` widths, `semantics` enums or recipe states. The replay therefore proves only what the released corpora hold, and `docs/compatibility.md` says so. The thin valid coverage (12 cases at `v0.2.3`) goes to Task 11 as a backlog candidate: add valid corpus cases for each stored format.
    - CI: `actions/checkout` takes `fetch-depth: 0` and `fetch-tags: true`. The replay step runs after `bun run check` under `timeout 300`. The script exits 2 when the `--from` tag is missing, so a shallow clone cannot pass silently. Plan 049 adds the step to the release gate.
    - Tests: `src/__tests__/corpus-replay.test.ts` adds the three planned tests, `replay_rejects_a_stale_or_dangling_exception`, `replay_reads_release_tags_only_from_the_floor` and `replay_exceptions_file_names_register_break_entries`. The last one checks the committed list inside `bun run check` with no git.
    - `docs/adopters-0.5.md` fills the LF-63 row for this half, and `CHANGELOG.md` opens an "Unreleased" section. Tasks 3 and 4 extend both.

- [x] Task 3: Add `liveframe check <dir>` and run it in the getting-started gate (LF-63)
  - Acceptance Criteria:
    - Functional:
      - `liveframe check <dir> [--catalog <file> --capabilities <file>]` walks a directory of JSON documents. It reads each file's `format` field (`liveframe-catalog/1`, `-capabilities/1`, `-theme/1`, `-design-system/1`, `-manifest/1`, `-package/1`, `-template/1`) and validates it with that format's install-time validator. In a `fileStore` layout it also validates placements and style records, and verifies packages against the given catalog and capabilities.
      - It prints one JSON report: `{ file, format, ok, errors, migration? }` per document. `migration` is the heading in `docs/migration-0.5.md` (or a later guide) for an error whose kind and pointer match a registered break. Exit 0 when all pass, 1 when any fails, 2 on a usage error.
      - A file with no known `format` and no store position is reported as skipped, not as valid.
      - It never runs widget code and never writes. `liveframe check-packages` is unchanged.
      - `docs/getting-started.md` runs `liveframe check` on the guide's own documents in an `sh expect=` block, so `bun run guide:test` executes it.
    - Performance: n/a for request paths. The command validates the starter's documents in under 1 s (recorded, not asserted in `bun run check`).
    - Code Quality: the command lives in `src/cli/` beside `checkPackagesCommand` (`src/cli/liveframe.ts:126-166`) and shares its flag parsing. The break-to-heading table is data read from the registers, not a second list.
    - Security: law 2 and law 1. The command validates and verifies only; a code package is never executed (spec §7.3, `checkPackages` without a runner). Errors name relative paths only.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — CLI placement and the host-API rule (the CLI may use `Bun`).
      - `lean-build` — one command over existing validators.
    - Library Documentation to Check Before Implementation:
      - none; read `src/cli/liveframe.ts:126-166`, `:294-300` and `scripts/getting-started-test.ts:1-40` (the `sh expect="<text>"` block form).
    - Documentation Reviewed:
      - LF-63; spec §7.3 (`checkPackages`, `liveframe check-packages`) at `docs/spec.md:871`; `docs/packages.md:191-208`; the format ids in `src/formats/`.
    - Options Considered:
      - Extend `check-packages` with more record types — rejected: it answers "what does a new catalog break", takes a store directory only, and renders templates. Mixing the two makes neither clear.
      - Guess a document's format from its shape — rejected: every installable format carries `format`; a guess could validate a document as the wrong thing.
    - Chosen Approach:
      - Dispatch on `format`, reuse the install validators, and attach the migration heading from the register so an adopter goes from a failure to its fix in one step.
    - API Notes and Examples:
      ```bash
      liveframe check ./liveframe-docs --catalog catalog.json --capabilities capabilities.json
      # [{ "file": "themes/dark.json", "format": "liveframe-theme/1", "ok": false,
      #    "errors": [{ "kind": "unknown-name", "pointer": "/roles/accent" }], "migration": "…" }]
      ```
    - Files to Create/Edit:
      - `src/cli/check.ts`: new. `src/cli/liveframe.ts`: route `check` and its usage line.
      - `src/__tests__/cli-check.test.ts`: new.
      - `docs/getting-started.md`, `docs/compatibility.md`, `docs/packages.md`, `docs/spec.md` §13 (the CLI list), `docs/adopters-0.5.md`, `CHANGELOG.md`.
      - `README.md`: one line under the CLI commands (tentative — only if the README lists them).
  - Test Cases to Write:
    - `check_reports_each_invalid_document_with_its_pointer`: a directory with one bad theme exits 1 and names the file and pointer.
    - `check_names_the_migration_heading_for_a_registered_break`: a fixture register entry maps a failure to its heading.
    - `check_skips_unknown_documents_and_never_calls_them_valid`: a JSON file with no `format` is `skipped`.
    - `check_never_executes_package_code`: a code package whose module throws at load is verified, not run.
    - `getting_started_guide_runs_liveframe_check`: the guide's blocks include the command (the existing extract test at `src/__tests__/docs-links.test.ts:46-60`).
  - Notes (executed 2026-11-24):
    - `src/cli/check.ts` exports `checkDirectory(dir, { install?, breaks? })` and `readBreaks(registerDir)`. `liveframe.ts` routes `check` and shares one `installFlags` parser with `check-packages`: both flags or neither for `check`, both required for `check-packages`. A usage error exits 2 through the existing catch. `check-packages` output and exit codes are unchanged.
    - Dispatch: the `fileStore` position wins (`placements/<id>.json`, `styles/<kind>/<id>/<version>.json`, `states/**`, `packages/<id>/<version>.json`), then the declared `format`. Style records also validate their body as a theme or design system when the install is given, with errors under `/body`. Design systems resolve `extends` against the other design systems in the directory.
    - Decisions the plan left open, stated in spec §13 and `docs/packages.md`:
      - A format that needs the install (theme, design system, manifest, package, template), checked without `--catalog`/`--capabilities`, fails with `invalid-document`. It is not skipped: the command cannot decide, so it fails closed.
      - A template is checked against the one manifest in its own directory. With none or several, it fails.
      - A skipped file is `{ file, format: null, skipped: true }` with no `ok`, and does not affect the exit code. A summary line (`N files, F failed, S skipped`) goes to stderr, so stdout stays one JSON report.
      - `migration` is `"docs/migration-<minor>.md: <heading>"`.
    - **The break table.** Register entries gain an optional `documents: [{ format, kind, pointer }]` (`RegisterEntry` in `scripts/release/api-surface.ts`). An error matches when the format and kind are equal and its pointer is the entry's pointer or below it. The comparator rejects `documents` on an entry that is not `removed` or `changed`. No current register carries `documents`, because Task 1 allows no stored-document break. The migration test uses a fixture register.
    - **Shipping the registers (prerequisite).** The installed CLI reads the registers at `../../scripts/release/api/` from `dist/cli/`, so the root package's `files` gains `scripts/release/api/register-*[0-9].json`. That is the core registers only: companion registers would trip the core archive's `quickjs|starter|a2ui` rule, and the core CLI reads the core registers. `stagePackage` (`scripts/release/publish-manifest.ts`) now expands a `files` glob as npm does; before this it copied each entry literally. `archive.test.ts` allows the new path and expects the new `files` list. Spec §13 "What the package ships" names the registers.
    - The guide's capabilities moved from inline TS in `app.ts` to a `capabilities.json` file block that `app.ts` imports, so the CLI can read them. After `bun install.ts` the guide runs `bunx liveframe check .data --catalog node_modules/@arnilo/liveframe-starter/dist/catalog.json --capabilities capabilities.json` in an `sh expect="0 failed"` block. `bun run guide:test` passed with the packed archives (7.7 s for the whole guide). Plan 049: the `--registry` run of the guide needs a published release that has `liveframe check`, so it can pass only after 0.5.0 is published.
    - Tests: `src/__tests__/cli-check.test.ts` holds the five planned tests, plus `check_usage_errors_exit_2`, `check_validates_a_file_store_layout` and `check_validates_a_template_against_the_manifest_beside_it`. The guide test is there instead of in `docs-links.test.ts`: it checks for the `liveframe check .data` block with `expect="0 failed"` and the `capabilities.json` block.
    - README lists no CLI commands, so it is unchanged (the plan marked this as tentative).
    - Performance: `liveframe check` over a starter `fileStore` (one template package, one placement, one state) took 0.1 s wall time from source, including Bun start-up, against the 1 s budget. Recorded here, not asserted.
    - Verification: the new and touched tests pass (`cli-check`, `archive`, `workspace`, `api-stability`, `pack-check`, `docs-*`, `migration-guide`), as do build, `gen:check`, typecheck, lint and format. In three full `bun run check` runs only Playwright browser tests failed (proof host and renderer browser cases such as `open_dialog_locks_scroll_and_makes_background_inert`), and a different set each run. Both files pass alone (`proof/tests/host.test.ts` 11/11, `proof/tests/renderer-browser.test.tsx` 15/15), so this is load flakiness in a suite that takes about 14 minutes, not this change. It goes to Task 11 as a backlog candidate.

- [x] Task 4: Add `liveframe migrate` for stored records and state the criteria for 1.0 (LF-63)
  - Acceptance Criteria:
    - Functional:
      - `liveframe migrate <dir> --to <version> [--write]` applies the registered record migrations between the directory's documents and `<version>`. Without `--write` it prints the planned changes and exits 1 if any exist. With `--write` it rewrites the files and then runs the checks of Task 3 on the result.
      - A migration is a pure function from one JSON document to another, registered under the migration heading that describes it. 0.5.0 registers one only for a break Task 1 listed as needing it. With none registered, the command prints "nothing to migrate" and exits 0.
      - A package is never rewritten: packages are immutable and their hash covers their content. A break that reaches packages is reported with its heading for the author to repack.
      - `docs/compatibility.md` gains "Criteria for 1.0": the conditions under which the 0.x break rule ends, as Task 1 approved them: two consecutive minors with no break to a stored format, the corpus replay green across them, both reference adopters rendering a production surface, and a clean quiet-host benchmark pass.
    - Performance: n/a — an offline command.
    - Code Quality: the migration registry is one array in `src/cli/migrate.ts`. No migration framework and no plugin interface.
    - Security: law 2. Every rewritten document is validated before it is written, and the write is to a temporary file renamed into place, so a failed run leaves the directory as it was.
  - Approach:
    - Skills to Use:
      - `migration` — reversible, compatibility-safe record rewrites with preservation proof.
      - `liveframe-execution` — storage reference for the `fileStore` layout.
    - Library Documentation to Check Before Implementation:
      - none; read `src/store/fs/` for the layout and the atomic-write helper it already uses.
    - Documentation Reviewed:
      - LF-63 ("`liveframe migrate` for stored records, whenever a break needs one"); `docs/compatibility.md` ("0.2.0 reads a 0.1.0 `fileStore` directory without export/import"); spec §7.3 (packages are immutable).
    - Options Considered:
      - Migrate on read inside `fileStore` — rejected: a store that rewrites meaning on read hides the break from other stores and from the adopter's database.
      - Ship the command only when the first migration exists — rejected by the request's gate: the adopter needs the path to exist before it stores its first documents. If Task 1 lists no stored-record break, the owner may still choose this; record it.
    - Chosen Approach:
      - A dry-run-first command over pure functions, so an adopter with a database store can import the same functions.
    - API Notes and Examples:
      ```ts
      // @arnilo/liveframe/store (export approved in Task 1)
      export type RecordMigration = { readonly heading: string; readonly format: string; migrate(doc: Json): Json | undefined };
      export const recordMigrations: readonly RecordMigration[];
      ```
    - Files to Create/Edit:
      - `src/cli/migrate.ts`: new. `src/cli/liveframe.ts`: route `migrate`.
      - `src/store/migrations.ts` (host-API-free; the export is approved in Task 1) and `package.json` `exports` unchanged (it rides `/store`).
      - `src/__tests__/cli-migrate.test.ts`: new.
      - `docs/compatibility.md`, `docs/migration-0.5.md` (how to run it), `docs/spec.md` §13, `docs/adopters-0.5.md`, `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `added` entries.
  - Test Cases to Write:
    - `migrate_dry_run_changes_nothing_and_exits_1_when_work_exists`: file bytes are identical after a dry run.
    - `migrate_write_validates_before_it_writes`: a fixture migration that produces an invalid document writes nothing.
    - `migrate_never_rewrites_a_package`: a package under a registered break is reported with its heading and left byte-identical.
    - `migrate_with_no_registered_migration_exits_0`.
  - Notes (executed 2026-11-25):
    - `src/store/migrations.ts` (host-API-free) holds `RecordMigration` and the empty `recordMigrations` array, exported from `/store` as Task 1 approved. The plan's Code Quality line put the array in `src/cli/migrate.ts`, but the approved `/store` export wins, so the one array lives in `/store` and the CLI imports it.
    - **Shape change: `RecordMigration` gains `release`.** Documents do not record which release wrote them, so `--to <version>` can only select migrations by the release that registered them. A migration applies when its `release` is at or before `--to`. `migrate` must return `undefined` (or an equal document) when there is nothing to change, so a rerun is a no-op. `format` uses the ids `liveframe check` dispatches on: a format id, or `placement`, `style` or `state` for `fileStore` records.
    - `src/cli/migrate.ts` exports `migrateDirectory(dir, { to, write?, install?, migrations? })`. `liveframe.ts` routes `migrate <dir> --to <X.Y.Z> [--catalog <file> --capabilities <file>] [--write]` and reuses `installFlags`/`readInstall` from Task 3. `--catalog` and `--capabilities` were added beyond the plan: without them a rewritten theme, manifest or template cannot be validated, so it fails closed and nothing is written.
    - Behaviour:
      - Nothing to apply prints `nothing to migrate` and exits 0, with or without `--write`.
      - A dry run prints `{ changes, packages }` and exits 1.
      - `--write` validates the whole directory as rewritten before writing. Any rewritten document that fails is listed under `invalid` and nothing is written. Otherwise every temporary file is written first, then each is renamed into place, temporaries are removed in `finally`, and the Task 3 check runs over the directory (`check`).
      - It exits 1 if a package needs repacking or the check fails.
      - Rewritten files are written as two-space-indented JSON. `fileStore` reads either form.
    - To share code, `check.ts` now exports `readDocuments` and `checkDocuments`, and `checkDirectory` is built from them. Task 3's behaviour is unchanged (`cli-check` 8/8).
    - Atomicity: each file is replaced atomically, and a validation failure writes nothing. A crash part-way through the renames can still leave some files migrated and some not. Because migrations are idempotent, rerunning `--write` finishes the job. This is stated in the plan, not in the docs.
    - The criteria for 1.0 are now in `docs/compatibility.md` "Criteria for 1.0", worded as the decision approved them. `docs/compatibility.md` also documents running `liveframe migrate`.
    - Other docs: `docs/migration-0.5.md` gains "Checking and migrating stored documents", whose `ts` sample is parsed by the guide test. Spec §13 has a `migrate` bullet, and the `/store` row names the exports, as does the README subpath table. `docs/adopters-0.5.md` has the LF-63 row, and `CHANGELOG.md` is updated.
    - `register-0.5.0.json` has two `added` entries (`./store` `RecordMigration`, `recordMigrations`). The API gate reads `dist/`, so `bun run build` must run before `api-stability` sees new exports.
    - Tests: `src/__tests__/cli-migrate.test.ts` holds the four planned tests, plus `migrate_write_rewrites_then_checks_and_is_idempotent` and `migrate_usage_errors_exit_2`. The dry-run test also covers the `--to` filter (a migration from 0.6.0 does not apply with `--to 0.5.9`). The validation test breaks one of two placements and shows that neither is written. The package test uses `--write` and shows the package is byte-identical and reported.
    - `src/__tests__/exports.test.ts` `subpath_export_surfaces` lists `recordMigrations` under `/store`. A full `bun run check` passed: 2221 pass, 0 fail. An earlier full run had one `cli-mcp` timeout (`set_state_tool_validates_and_applies_offered_events`), which passed 3/3 when run alone with `--conditions liveframe:source`. That is the same load flakiness noted in Task 3. Note: without that condition, `cli-mcp` fails `render_outcomes_over_mcp_matches_library` with `invalid-children`, because the source validator and the built SDK are separate module copies. Run single test files the way `bun run test` does.

- [x] Task 5: Let a placement pin its package's content (LF-19)
  - Acceptance Criteria:
    - Functional:
      - A placement's `widget` accepts an optional `hash` (`^sha256-[0-9a-f]{64}$`, the package hash form at `src/formats/package.ts:29`). TS type and JSON Schema change together.
      - `loadPlacement` compares the stored package document's `hash` with `placement.widget.hash` right after `store.getPackage` and before `verifyStoredPackage` (`src/store/load.ts:145-158`). A difference is `hash-mismatch` at `/widget/hash`. Verification then proves the content matches the hash the document claims, as today (`src/pack/verify.ts:164-165`).
      - The comparison runs before the `verifiedPackages()` cache lookup, so a warm cache cannot serve a swapped package (`src/store/verified.ts:69-93`).
      - The swap test: a store returns different code under the same `id@version` with its hash recomputed. With a pinned placement the load is refused and a runner spy shows no code ran. Without `hash`, the placement loads as today.
      - `storeSuite` and the corpus cover the pinned case.
      - `docs/security.md:8` says what `hash-mismatch` covers: corruption always, substitution only with a pin or `admit`.
    - Performance: one string comparison per load. `bench/host.bench.ts` overhead stays within its budget.
    - Code Quality: the check is one branch in `loadPlacement`. No second load path.
    - Security: law 1 and law 4. Code an approval did not name never reaches a runner. Fails closed: a pinned placement whose package record has no string `hash` is `hash-mismatch`, not a pass.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md` for records and `loadPlacement`.
      - `surgical-patch` — one field, one branch, the regression test first.
    - Library Documentation to Check Before Implementation:
      - none; read `src/formats/records.ts:7-10`, `src/store/load.ts:126-171`, `src/store/verified.ts:60-93`.
    - Documentation Reviewed:
      - LF-19; spec §7.4 (the placement record at `docs/spec.md:893`, rule 1 "A store is not trusted") and §7.3; `docs/security.md:8`, `:70` (library pins are already `{ id, version, hash }` covered by the package hash).
    - Options Considered:
      - Make `hash` required — rejected: every stored placement would break, and a host that trusts its store by other means needs no pin.
      - Key packages by hash in `Store` — rejected: it changes the `Store` interface for every adopter to solve what one optional field solves.
      - Compare after verification — rejected: the request's acceptance is refusal before verification, and the earlier check also skips the verification cost.
    - Chosen Approach:
      - An optional pin on the record the approval already names, checked at the one place every load passes.
    - API Notes and Examples:
      ```json
      { "id": "home.queue", "slot": "main",
        "widget": { "id": "acme.queue", "version": "1.2.0", "hash": "sha256-…" }, "params": {} }
      ```
    - Files to Create/Edit:
      - `src/formats/records.ts`: `widget.hash`. `schemas/` placement schema (generated from the same source).
      - `src/store/load.ts`: the comparison.
      - `conformance/corpus/placement/`: `valid-pinned.json`, `invalid-hash.json`. `src/conformance/store.ts`: the pinned round trip and the swap refusal.
      - `src/__tests__/store-load.test.ts`: the swap test with a runner spy.
      - `docs/spec.md` §7.4, `docs/packages.md`, `docs/security.md`, `docs/host.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `widened` for `Placement` and the placement schema.
  - Test Cases to Write:
    - `pinned_placement_refuses_a_swapped_package_before_any_runner`: fails if the comparison is removed or moved after the runner.
    - `pinned_placement_refuses_on_a_warm_verified_cache`: fails if the cache is consulted first.
    - `unpinned_placement_loads_as_before`: byte-identical result to the 0.4.1 behaviour.
    - `placement_hash_must_be_a_package_hash`: `invalid-document` at `/widget/hash` for a malformed value (corpus).
    - `store_suite_round_trips_a_pinned_placement`: a store that drops unknown fields fails.
  - Notes (executed 2026-11-25):
    - `Placement.widget` takes an optional `hash` in `src/formats/records.ts`, with the same `^sha256-[0-9a-f]{64}$` / `maxLength: 71` form as `package.ts` and `manifest.ts`. `schemas/placement.json` was regenerated (`bun scripts/schemas.ts`).
    - `loadPlacement` (`src/store/load.ts`) has one branch right after `getPackage`. When a pin is present and the stored record's `hash` differs, it returns `hash-mismatch` at `/widget/hash`. That covers a record with no `hash`, a non-string `hash` and a `null` record, so the check fails closed. The branch runs before `verifyStoredPackage`, so neither verification nor the `verified` cache is reached. `renderPlacement` and `handleIntent` load through it, so no runner call happens.
    - Tests:
      - `store-load.test.ts` has the four planned tests. The swap test spies on `validateWidgetPackageShape` and goes through `renderPlacement` with a mock runner whose `render` is never called. The warm-cache test spies on `verified.get`, which is never called. Mutation check: moving the comparison after verification fails both tests.
      - `placement_hash_must_be_a_package_hash` covers uppercase hex, a short value, a long value and a number.
      - `storeSuite` gains `store_round_trips_a_pinned_placement`. `conformance-store.test.ts` `store_suite_round_trips_a_pinned_placement` shows that a store which drops `widget.hash` fails it. The suite case counts went from 21 to 22 (and 22 to 23 with `reopen`) in `conformance-store.test.ts` and `exports.test.ts`.
      - Corpus: `conformance/corpus/placement/valid-pinned.json` and `invalid-hash.json`, which expects `invalid-document` at `/widget/hash`.
    - Plan 042's `hash_mismatch_detects_a_stale_hash_and_not_a_recomputed_one` keeps its name, since acceptance maps cite it. An unpinned placement still accepts a recomputed hash, and the test now also shows that a placement pinned to the original hash refuses it.
    - Docs:
      - `docs/security.md`: `:8` now says what `hash-mismatch` covers (corruption always, substitution only with a pin). Its "What is not protected" bullet is now "**`hash-mismatch` is a content pin only when you pin.**"
      - `plans/evidence/042-acceptance-map.json` row `042.T2.F2` cited the old heading text, so its needle now points at the new heading.
      - `docs/security-checklist.md` row: now cites the pinned-placement test, not LF-19 as unchecked.
      - Spec §7.4: the record table and a "Content pins" bullet.
      - `docs/packages.md`: store table and "Loading and state resets".
      - `docs/host.md`: "What stays yours".
      - `docs/conformance.md`: `storeSuite` row.
      - `docs/adopters-0.5.md`: LF-19 row.
      - `CHANGELOG.md`.
    - `register-0.5.0.json` has `widened` entries for `./store` `Placement` and `./schemas/*` `placement.json`. The `Placement` host action is quoted in the adopters row, as `register_host_actions_appear_in_adopter_notes` requires.
    - Prerequisite fix: `schemas.test.ts` `published_schemas_byte_identical_to_0_2_3_unless_registered` only read `register-0.3.0.json`. `placement.json` is the first schema to change after that, so the test now reads every core register from 0.3.0 to 0.5.0.
    - Task 6 can rely on this order: the pin is refused inside `loadPlacement`, before `admit` would ever be called.
    - Verification: a full `bun run check` passed (2229 pass, 6 skip, 0 fail). On a loaded machine (load average 12–20), `bench/host.bench.ts` missed the 5 ms wall-clock budget for `agent-home memoryStore verified loadPlacement` once (5.6 ms). An A/B run, two runs each, showed the base code without the branch missing it too (6.8 and 6.1 ms) and the code with the branch passing both. The miss is noise; the branch adds one comparison only for a pinned placement. Rerun the bench on a quiet host for the release record.

- [x] Task 6: Give the host wiring an `admit` hook (LF-19)
  - Acceptance Criteria:
    - Functional:
      - `HostWiring.admit?(pkg: { id, version, hash }, viewer)` is called once for the package and once for each library, after verification and before any runner call or action dispatch, in both `renderPlacement` and `handleIntent` (`src/host/render.ts:200-211`, `src/host/intent.ts:209`).
      - Anything but `true`, a rejection or a throw refuses the load: the result is a failure and a `load-failed` event carries the errors. Task 1 approved a new error kind `not-admitted`, at `/widget` for the package and `/manifest/dependencies/<i>` for a library.
      - With no `admit`, behaviour is as today.
      - The host guide shows a hash allowlist and a revocation list in `admit`, and says signatures and approval remain the app's.
    - Performance: no added work without the hook. With it, one call per package and library per load; a host that needs caching keys it by hash.
    - Code Quality: one helper shared by the two load sites. The hook receives ids and the hash only, never the manifest or code.
    - Security: law 1 and law 4. Authority to run a package stays with the app. Fails closed on every non-`true` answer, and the event carries no hook-thrown text (plan 041, LF-21).
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/storage.md` for the host pipeline.
    - Library Documentation to Check Before Implementation:
      - none; read `src/host/types.ts:32-42`, `:79-102`, `src/host/render.ts:181-232`, `src/host/intent.ts:200-255`.
    - Documentation Reviewed:
      - LF-19; spec §7.7 (R1–R2), §7.4 rule 3 ("Approval is the app's"), §14; `docs/host.md`.
    - Options Considered:
      - Put `admit` on `loadPlacement` — rejected: `loadPlacement` is store-level and has no viewer; the pipeline is where the app's policy already plugs in (`resolve`, `authorize`).
      - Ship signature verification — rejected: spec §14 excludes authorisation and approval flows; the hook is where the app's own check goes.
      - Call the hook before verification — rejected: an unverified record's claimed hash proves nothing about its content.
    - Chosen Approach:
      - An optional async predicate on the wiring, called with verified identities at the single point both pipeline entries share.
    - API Notes and Examples:
      ```ts
      const wiring: HostWiring<Viewer> = {
        store, runner, installs, resolve,
        admit: async ({ id, version, hash }) => approved.has(hash) && !revoked.has(hash),
      };
      ```
    - Files to Create/Edit:
      - `src/host/types.ts`: `admit`. `src/host/render.ts`, `src/host/intent.ts`: the shared helper and its two calls.
      - `src/errors.ts` (the kind list) and the published error schema: `not-admitted`.
      - `src/__tests__/host-render.test.ts`, `src/__tests__/host-intent.test.ts`.
      - `docs/spec.md` §7.7, `docs/host.md`, `docs/security.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `widened` for `HostWiring`, `added` for the kind.
  - Test Cases to Write:
    - `admit_false_refuses_the_load_and_no_runner_runs`: runner spy shows zero calls; the event is `load-failed`.
    - `admit_is_called_for_each_library`: a refused library refuses the placement, with the dependency pointer.
    - `admit_throw_or_non_true_fails_closed`: `undefined`, `1`, a rejection and a throw all refuse, and the event holds no thrown text.
    - `admit_refuses_an_intent_before_dispatch`: `handleIntent` on a revoked package dispatches nothing.
    - `no_admit_hook_changes_nothing`.
  - Notes (executed 2026-11-25):
    - `HostWiring.admit?(pkg: { id, version, hash }, viewer)` (`src/host/types.ts`). The identity type is inline, so no new export. `LiveframeError.kind` gains `not-admitted` (`src/errors.ts`). There is no published error JSON Schema; the kind table in the spec gained the row.
    - One helper, `loadAdmitted` in `src/host/render.ts`, is `loadPlacement` and then the admission check (`refusedAdmission`), and raises `load-failed` for either failure. Three call sites use it: `renderPlacement` at R2, `applyState` (the `setState` load, before the write) and `runAction`.
    - Finding: an action did not load anything before `dispatch` (spec §7.7 rule 5, "reads no store before an action"), so `served` gave no library identities to admit. With `admit` set, `runAction` now loads and admits the stored placement after the pending-slot check and before `authorize` and `dispatch`. The re-render admits again, so an action costs two admissions. Without `admit` the path is unchanged. Rule 5 now says "without `admit`", and a new rule 7 states the hook.
    - Order and pointers: the package first, then each library once, depth-first from the root's pins. A refused library is `not-admitted` at `/manifest/dependencies/<i>`, where `i` is the root pin it is reached through (a transitive library has no pin of its own on the root). Messages are fixed ("Package not admitted", "Library not admitted"). A throw or rejection is caught, so no hook text reaches errors or events.
    - Tests: `admit_false_refuses_the_load_and_no_runner_runs`, `admit_throw_or_non_true_fails_closed` (`undefined`, `1`, `"true"`, a rejection, a throw) and `no_admit_hook_changes_nothing` in `host-render.test.ts`. `admit_refuses_an_intent_before_dispatch` (an action and a `setState`; nothing authorised, written, rendered or dispatched) is in `host-intent.test.ts`. `admit_is_called_for_each_library` is in `runner-dependencies.test.ts`, not `host-render.test.ts`, because that file already has the TSX library fixtures.
    - Docs: spec §7.7 (rules 5 and 7) and the error-kind table; `docs/host.md` "Admit packages" (hash allowlist and revocation list; signatures and approval stay the app's) and "What stays yours"; `docs/security.md` load step and "What is not protected"; `docs/adopters-0.5.md` LF-19 row; `CHANGELOG.md`.
    - Test chores: `host-guide.test.ts` now expects six `ts` blocks in `docs/host.md` (the new admit example is skipped). `corpus.test.ts` lists `not-admitted` in `NON_FORMAT_KINDS`: the host pipeline raises it, not a format validator.
    - Verification: a full `bun run check` ran 2232 pass, 6 skip and 2 fail. The two failures were the test chores above; after them, a full test run passed (2234 pass, 6 skip, 0 fail), and typecheck, lint and format pass.
    - `register-0.5.0.json`: `widened` for `./host` `HostWiring` and for `.` `LiveframeError`. The plan asked for `added` for the kind, but the comparator accepts only `widened` or `changed` for an existing export (`scripts/release/api-surface.ts:304`), as 041 T6 did for `debug`. The `LiveframeError` host action is quoted in the adopters row.

- [x] Task 7: Let a URL rule name hosts (LF-20)
  - Acceptance Criteria:
    - Functional:
      - `UrlRule` gains `hosts?: readonly string[]`: one to 64 entries, each an exact lowercase ASCII host (`cdn.example.com`) or a leading-wildcard form (`*.example.com`, which matches one or more labels below it and not the apex). The rule's JSON Schema and TS type change together (`src/formats/language.ts:11-25`, `src/url.ts:2`). A malformed entry is `invalid-document` at install.
      - With `hosts`, a value that has a scheme passes only in the strict form `scheme://host[:port]` followed by `/`, `?`, `#` or the end, where `host` matches an entry. Everything else with a scheme is rejected: userinfo (`https://ok.example@evil.example/`), a backslash anywhere before the path, a missing `//`, a percent-encoded or non-ASCII host, an IP literal not listed, and an empty host. Comparison is ASCII case-insensitive and ignores one trailing dot. An internationalised host is written in its `xn--` form in both the rule and the value.
      - A relative reference is still governed by `relative` alone.
      - `checkUrl` stays one linear pass with no `URL` global. `urlPattern` gives the same verdicts, proved by a differential test (finding S5).
      - A tree with an off-list image or link fails with `invalid-prop` at the prop. `checkUrl` cases cover userinfo, ports, trailing dots, internationalised hosts and mixed case.
      - `catalogSuite` is unchanged: `hosts` is optional.
    - Performance: the host scan adds at most one pass over the authority. `bench/validator.bench.ts` stays within 2% on the agent-home tree, which has no `hosts` rule, and a new row records a 2,048-character URL with `hosts`.
    - Code Quality: the host grammar is one function in `src/url.ts`, used by both evaluators. No regular expression in the checker.
    - Security: law 2 and law 4. A tree cannot name a host the app did not list, which closes the fetch-on-draw channel for data. Fails closed: whatever the strict grammar does not recognise is rejected, so parser differences with a browser cannot widen the rule.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md` for the schema language and its three evaluators.
      - `typescript-advanced-types` — only if the generated prop types change (they should not: the type stays `string`).
    - Library Documentation to Check Before Implementation:
      - none for the code. Read the WHATWG URL Standard's host parsing and "special scheme" sections for the cases a browser normalises (backslash, missing slashes, tab and newline stripping), and record each as a rejection test.
    - Documentation Reviewed:
      - LF-20; `src/url.ts:1-55`; `src/schema.ts:14`, `:235-236`, `:288`; `src/validate/schema.ts:124-133`; spec §5 "URL strings" (`docs/spec.md:200-212`); `docs/security.md:79`; `src/__tests__/url.test.ts`; decision `decision-logs/2026-11-05-0238-release-0-3-0-scope.md` (the `url` keyword's origin).
    - Options Considered:
      - Parse with the `URL` global and compare `hostname` — rejected: the core is host-API-free by rule, and a runtime's parser may differ from the browser that fetches.
      - Accept everything a browser accepts and normalise — rejected: normalising is where host-confusion bugs live; a strict grammar that rejects the rest is smaller and safe.
      - Wildcards anywhere in an entry — rejected: only the leading-label form is needed, and it keeps matching a suffix comparison.
    - Chosen Approach:
      - Extend the one-pass checker with a strict authority grammar, and derive the pattern from the same entry list.
    - API Notes and Examples:
      ```ts
      str({ maxLength: 2048, url: { schemes: ["https"], relative: true, hosts: ["assets.example.com", "*.cdn.example.com"] } })
      checkUrl("https://assets.example.com@evil.example/x.png", rule); // false
      checkUrl("HTTPS://Assets.Example.com:443/x.png", rule);          // true
      ```
    - Files to Create/Edit:
      - `src/url.ts`: `hosts`, the authority scan, `urlExpected`, `urlPattern`.
      - `src/formats/language.ts`, `src/schema.ts`: the keyword's schema and install check. `schemas/`: regenerated.
      - `src/__tests__/url.test.ts`: the case table and the checker-versus-pattern differential.
      - `conformance/corpus/catalog/`, `conformance/corpus/ui-tree/`: valid and invalid host cases.
      - `bench/validator.bench.ts`: one row.
      - `docs/spec.md` §5, `docs/formats.md`, `docs/security.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `widened` for `UrlRule` and the language schema.
  - Test Cases to Write:
    - `url_hosts_case_table`: userinfo, port, trailing dot, `xn--` host, mixed case, backslash, missing slashes, percent-encoded host, IPv4 and IPv6 literals, empty host. Each row names the bypass it blocks.
    - `url_pattern_agrees_with_check_url_on_hosts`: a generated set of values gets the same verdict from both; fails if either drifts.
    - `tree_with_off_list_image_is_invalid_prop_at_the_prop`.
    - `url_rule_rejects_a_malformed_host_entry_at_install`: uppercase, a scheme, a path or an inner wildcard.
    - `relative_reference_is_unaffected_by_hosts`.
  - Notes (executed 2026-11-25):
    - `UrlRule.hosts?: readonly string[]` (`src/url.ts`). The entry grammar is one exported constant, `HOST_ENTRY` (`^(?:\*\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*$`), which the language schema uses for each item (1–64 unique entries, at most 253 characters, `src/formats/language.ts`). It is not on the root export. A malformed entry is `invalid-document` at the prop schema (`/definitions/<i>/props`), the same pointer the scheme grammar already reports at.
    - `checkUrl` keeps its one scheme pass. With `hosts`, `checkAuthority` makes one pass over `//host[:port]` and then compares the lowercased host with each entry: exact, or a suffix `.rest` with at least one label before it. Labels are nonempty runs of ASCII letters, digits and hyphens, with one optional trailing dot. The port is 1–5 digits. The authority must end at `/`, `?`, `#` or the end. Userinfo, backslashes, percent encoding, non-ASCII, `[` (IPv6) and empty hosts all fail on the character class. An IPv4 literal passes only in the exact spelling listed (`0x7f.0.0.1` and `2130706433` do not match `127.0.0.1`). The checker uses no regular expression.
    - `urlPattern` adds `//(?![A-Za-z0-9.-]*\.\.)(?:<hosts>)\.?(?::[0-9]{1,5})?(?![^/?#])` after the schemes. A wildcard entry becomes `[A-Za-z0-9-][A-Za-z0-9.-]*` followed by the caseless suffix. The only quantified group is the optional port. `url_pattern_agrees_with_check_url_on_hosts` crosses 9 schemes × 23 authorities × 12 tails through the checker, the `RegExp` and Ajv. Removing the trailing-dot `\.?` from the pattern fails the test, so it is mutation-checked.
    - `urlExpected` adds `on host …`. `classifyCatalogChange` treats adding `hosts` or removing a host as major, and the reverse as minor (`url_hosts_changes_classify_catalog_changes`). The `liveframe gen` digest prints `; hosts …`. Element and template schemas pick up the pattern through `urlPattern` unchanged.
    - Corpus: `catalog/url-hosts.json` (valid), `catalog/url-hosts-malformed.json` (uppercase and inner-wildcard entries), `ui-tree/url-hosts-valid.json` and `ui-tree/url-hosts-off-list.json` (six `invalid-prop` at `href`), over the new `common/url-hosts-catalog.json`. `catalogSuite` is unchanged.
    - Schemas regenerated: `schema-language`, `catalog`, `capabilities`, `manifest` and `template` each gain `hosts`. Register: `widened` for `UrlRule` and those five schemas.
    - Bench: new row `url-hosts.longUrlUs`, 8.05 µs for one 2,048-character URL with `hosts` on this host. The A/B against `HEAD` (`bench/ab.ts`, 10 rounds) was inconclusive on a host at load average 50 to 9. `agent-home.compiledCpuMs` head/base was 1.028 [0.861, 1.397] and the control was 1.076 [0.865, 1.233]. The head median (1.950 ms) was below base (2.013 ms). The agent-home tree has no `hosts` rule. Its only new work is one `rule.hosts === undefined` test per URL value with a scheme. Re-run `timeout 3600 bun bench/ab.ts <base> bench/validator.bench.ts --gate agent-home.compiledCpuMs` on a quiet host before plan 049's release gate. The absolute `≤ 1.5 µs/node` agent-home gate also fails on this host at `HEAD`. It is not caused by this task.
    - Docs: spec §5 "URL strings", `docs/formats.md` (usage and classification), `docs/security.md` (URL-valued props), `docs/adopters-0.5.md` (LF-20 row), `CHANGELOG.md`.
    - For Task 8: `urlHosts` should reuse `HOST_ENTRY` for its install check. It can narrow by intersecting at the point where `src/validate/schema.ts` compiles the `url` check, using `checkUrl` with `hosts` set to the deployment list. For a rule that already has `hosts`, the value must pass both lists, which is an intersection by construction. `urlHosts: []` cannot use the `UrlRule` shape, since `hosts` needs at least one entry. Task 8 needs its own "no absolute URL" branch.

- [x] Task 8: Let one deployment narrow a catalog's URL hosts (LF-20)
  - Acceptance Criteria:
    - Functional:
      - `compileValidator({ catalog, capabilities, manifest, urlHosts })` takes `urlHosts?: readonly string[]` in the entry form of Task 7. Every `url` rule the validator compiles, in catalog props and in the manifest's schemas, then also requires a listed host for a value with a scheme. A rule that already names `hosts` is intersected, never widened.
      - `urlHosts: []` allows no absolute URL at all.
      - The catalog-work cache key includes `urlHosts` (finding S6), so two deployments in one process never share a rule.
      - The same option reaches every place a validator is compiled for a host: `Installs` entries in `/host`, `createPreview`, `createAuthoring`, the runner kit and `<Surface>`'s validator. The host guide says the browser must compile with the same list, and that the host's check is the authority either way.
      - Generated JSON Schemas do not carry a deployment's list; `docs/formats.md` says so.
    - Performance: a compile with `urlHosts` costs one extra key part. A cache hit stays a hit (`bench/validator.bench.ts` catalog rows unchanged within noise).
    - Code Quality: the narrowing is applied where the string check is compiled (`src/validate/schema.ts:124-133`), not by rewriting the catalog document.
    - Security: law 2 and law 4. The allowlist is deployment data the app supplies; a widget or a catalog author cannot widen it. An absent option changes nothing; an empty one blocks.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the validator reference and the fail-closed validator-facts table (plan 036).
    - Library Documentation to Check Before Implementation:
      - none; read `src/validate/compile.ts:19-23`, `:236-312` and `graft callers compileValidator --depth all` before editing.
    - Documentation Reviewed:
      - LF-20; plan [041](041-Phase-7-Part-AB-Request-Scope-And-0-4-1-Security-Hardening.md) (LF-34, the catalog cache bound); spec §10; `docs/host.md` (`Installs`).
    - Options Considered:
      - Have the app rewrite its catalog per deployment — rejected: the catalog id and hash would differ per deployment, and stored packages verify against a catalog.
      - A global setter — rejected: one process serves several deployments and tenants.
    - Chosen Approach:
      - An option on the compile call, carried in the cache key, threaded through the existing compile sites.
    - API Notes and Examples:
      ```ts
      const validator = compileValidator({ catalog, capabilities, manifest, urlHosts: ["assets.tenant-a.example"] });
      const installs = { "app.ui@1": { catalog, capabilities, urlHosts: ["assets.tenant-a.example"] } };
      ```
    - Files to Create/Edit:
      - `src/validate/compile.ts`, `src/validate/schema.ts`: the option, the key, the narrowed check.
      - `src/host/types.ts` (`Installs`), `src/runner-kit/cache.ts`, `src/preview/session.ts`, `src/authoring/index.ts`, `src/surface/core.ts`: pass it through (final list from `graft callers`).
      - `src/__tests__/validator-rules.test.ts`, `src/__tests__/host-render.test.ts`.
      - `docs/spec.md` §10 and §7.7, `docs/host.md`, `docs/formats.md`, `docs/security.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `widened` entries.
  - Test Cases to Write:
    - `url_hosts_option_rejects_an_off_list_host_the_catalog_allows`.
    - `url_hosts_option_never_widens_a_catalog_rule`: the intersection case.
    - `two_url_hosts_lists_do_not_share_a_cached_validator`: fails if the key omits the option.
    - `empty_url_hosts_blocks_every_absolute_url`.
    - `host_pipeline_rejects_a_runner_tree_with_an_off_list_image`: `tree-rejected` from `renderPlacement`.
  - Notes (executed 2026-11-25):
    - `CompileValidatorOptions.urlHosts?: readonly string[]`. `checkUrlHosts` (internal, `src/validate/compile.ts`) checks it as data with `HOST_ENTRY`, at most 64 entries of at most 253 characters, and copies and freezes it; a malformed list is `invalid-document` at `/urlHosts` or `/urlHosts/<i>`. Unlike a rule's `hosts`, `[]` is allowed.
    - The narrowing sits where the string check is compiled: `compileSchema(schema, urlHosts?)` threads the list through `compileForm`. A string with `url` must pass `checkUrl(value, rule)` and then `checkUrl(value, narrowUrl(rule, urlHosts))` (`src/url.ts`). `narrowUrl` keeps the rule's schemes and `relative` and sets `hosts` to the deployment's list, so a rule with its own `hosts` is intersected by construction. For `[]` it sets `schemes: []`, so no value with a scheme passes. The failure is one `invalid-prop` whose `expected` names the deployment's hosts (`deploymentExpected`). Catalog props and the manifest's `params`, `state`, `context` and `data` checks are narrowed. Local schemas cannot carry `url` (manifest rule), and intent args are not URL-valued props, so neither is narrowed.
    - Cache: the catalog-work key is `catalog \n capabilities \n JSON(urlHosts ?? null)` and `CatalogWork` carries the frozen list. Dropping the list from the key fails `two_url_hosts_lists_do_not_share_a_cached_validator` (mutation-checked). The runner kit's `compiledValidator` and `runner-quickjs`'s `validatorFor` append the list to their manifest or hash key too (`runner_kit_keeps_one_validator_per_url_hosts_list`).
    - Pass-through: `Installs` entries take `urlHosts`. `renderLoaded` spreads the install into `RunnerOptions`, which gains `urlHosts`, and the host validator already compiles from `{ ...install, manifest }`. `createPreview` checks the list at creation and uses it for both of its compiles and the runner. `createAuthoring` passes it to its preview session, its scenario validator and the runner. `RenderModuleOptions` gains it, so the worker runner (render options are spread through the protocol) and `quickjsRunner` (request options and `accept`) check in the sandbox and on the host with the same list. `<Surface>` takes a compiled validator, so the browser half is the app's `compileValidator({ urlHosts })` call, which the host guide states.
    - Spec: §5 "URL strings" points to the option. §10 gains a bullet (a row in the failing-case matrix and the structure baseline `fixtures/validator-baseline.json`). §7.7 gains rule 6 (install `urlHosts`, the runner, the browser, the host is the authority), and the later rules are renumbered 7 and 8 (no doc cites them by number). The R9 step names the install's `urlHosts`.
    - Docs: `docs/host.md` "Narrow URL hosts per deployment" (`host-guide.test.ts` now expects seven `ts` blocks), `docs/formats.md` (generated JSON Schemas never carry the list), `docs/security.md`, `docs/adopters-0.5.md` (LF-20 row), `CHANGELOG.md`. Register: six `widened` entries (`CompileValidatorOptions`, `Installs`, `RunnerOptions`, `createPreview`, `AuthoringOptions`, `RenderModuleOptions`) with one shared host action.
    - `compiled-schema.test.ts` called `schemas.map(compileSchema)`, which now passes the index as `urlHosts`; it uses an arrow.
    - Performance: a compile without `urlHosts` adds `"\nnull"` to the key; a hit stays a hit. Not benchmarked: the host ran at load average 20–30 during this task, as in Task 7. Plan 049's quiet-host bench run covers `bench/validator.bench.ts` catalog rows.
    - `bun run check` on a loaded host showed failures in browser and timing tests (`conformance-renderer-browser`, starter `browser.test.ts`, `render_module_caches_validator_bounded`). Each file passes on its own, so they are load flakes, not caused by this task. A second full `bun run check` passed: 2,247 tests, 0 failures.
    - `docs/security-checklist.md` still says hosts are not checked; Task 9 documents the browser policy and updates that row.

- [x] Task 9: Block off-list requests in capture, set the starter's default and document the browser policy (LF-20)
  - Acceptance Criteria:
    - Functional:
      - `capture(url, { backend, allowHosts? })` passes an allowlist to `backend.open(url, { allowHosts })`. The preview page's own origin is always allowed. `playwrightBackend` aborts every other request, including WebSocket connections, and blocks service workers. The default with no `allowHosts` is the page's origin only (finding S7).
      - A capture of a tree with an off-list image makes no network request to that host, proved against a local server that counts requests.
      - `liveframe preview capture` takes `--allow-host <a,b>`, and `AuthoringConfig` and `createAuthoring` take `captureAllowHosts`.
      - Per Task 1's decision (finding S4), the starter adds a `starter.ui@2` catalog whose `image.src` is relative-only, and keeps `starter.ui@1` exported and unchanged. This is additive, so this task writes no migration heading; plan 049 writes the one `starter.ui@2` heading.
      - `docs/security.md` gains "Image, link and connection policy": a CSP `img-src` and `connect-src` example matched to `urlHosts`, why the validator rule and the CSP are both needed, and the capture default.
    - Performance: n/a for request paths. Capture time for the starter's cells is recorded before and after.
    - Code Quality: the allowlist matcher is Task 7's host function, imported by the capture module. `/preview/capture` stays host-API-free; only the Playwright adapter touches Playwright.
    - Security: law 4. The authoring host does not fetch attacker-chosen URLs, so a draft or an agent cannot use capture to reach internal addresses or carry data out. Fails closed: a request the matcher cannot classify is aborted. Capture errors name no host text beyond the URL the caller passed (plan 041, LF-27 item 6).
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/preview.md` for capture and the backend contract.
      - `find-docs` — Playwright routing at the peer floor.
    - Library Documentation to Check Before Implementation:
      - Playwright `/microsoft/playwright/v1.49.1` (the `^1.49.0` peer floor; checked 2026-11-22 with ctx7): `browserContext.route(url, handler)` with `route.abort()` and `route.continue()`; `browserContext.routeWebSocket(url, handler)` routes only sockets created after the call, so register it before `newPage()`. Executor's first step: confirm at 1.49 that `newContext({ serviceWorkers: "block" })` exists and that routed requests include those of subframes, and record the answer here.
    - Documentation Reviewed:
      - LF-20; `src/preview/capture/playwright.ts:5-28` (no routing today; request confirmed by reading); `src/preview/capture/index.ts:69-85`; spec §7.5 (`docs/spec.md:1036-1049`); `docs/security.md:79`; `packages/starter/src/catalog.json:884`, `:955` and `packages/starter/src/ui.definitions.gen.ts:693-699`.
    - Options Considered:
      - Launch Chromium with `--host-resolver-rules` — rejected: backend-specific flags do nothing for a custom `CaptureBackend`, and the route API is the supported one.
      - Leave blocking to the app's network policy — rejected: the default must be safe for an adopter who runs capture beside its data.
    - Chosen Approach:
      - An optional allowlist on the capture call that every backend receives, enforced in the reference backend with context-level routing set before the page opens.
    - API Notes and Examples:
      ```ts
      const context = await browser.newContext({ serviceWorkers: "block" });
      await context.route("**/*", (route) => (allowed(route.request().url()) ? route.continue() : route.abort()));
      await context.routeWebSocket(/.*/, (ws) => ws.close());
      ```
    - Files to Create/Edit:
      - `src/preview/capture/index.ts`, `src/preview/capture/playwright.ts`: the option and the routing.
      - `src/cli/capture.ts`, `src/cli/liveframe.ts`, `src/preview/authoring.ts`, `src/authoring/index.ts`, `src/cli/mcp.ts`: the flag and config field.
      - `packages/starter/src/`: the `starter.ui@2` catalog beside `catalog.json`, its generated files and digest, and the export (exact layout settled here, shared with plans 047 Task 8 and 048 Task 9). `scripts/release/api/register-0.5.0-starter.json`.
      - `src/__tests__/preview-capture.test.ts`, and a `proof/tests/` capture test with a counting server.
      - `docs/spec.md` §7.5, `docs/preview.md`, `docs/mcp.md`, `docs/security.md`, `docs/migration-0.5.md` (if a break), `docs/adopters-0.5.md`, `CHANGELOG.md`.
      - `docs/security-checklist.md`: the "Image and link hosts" row still says hosts are not checked; cite the `hosts` and `urlHosts` tests (added after Task 8).
  - Test Cases to Write:
    - `capture_makes_no_request_to_an_off_list_host`: a counting server on a second port sees zero requests; fails if routing is removed.
    - `capture_allows_the_preview_page_origin_by_default`: the page and its assets still load.
    - `capture_backend_receives_the_allowlist`: a fake backend sees `allowHosts`.
    - `starter_image_src_follows_the_decision`: `starter.ui@2` rejects an `https` image and `starter.ui@1` still accepts it, with the conformance suites still passing.
    - `security_guide_csp_example_matches_url_hosts`: the documented example is parsed and its hosts equal the sample `urlHosts`.
  - Notes (executed 2026-11-25):
    - Playwright at the 1.49 floor (ctx7 `/microsoft/playwright/v1.49.1`): `newContext({ serviceWorkers: "block" })` exists, and the docs recommend it with routing because `context.route` does not see requests a service worker intercepts. `context.route` covers every page and frame of the context: the test page's off-list `<iframe>` makes no connection. `routeWebSocket` (1.48+) covers sockets created after the call, so both routes are set on a fresh context before the first page; `WebSocketRoute.connectToServer()` passes an allowed socket through.
    - `/preview/capture`: `CaptureOptions.allowHosts` (at most 64 entries in the `hosts` grammar, default `[]`; a malformed list is `CaptureError("unknown-name")` at `/allowHosts` before any page opens). `capture()` always calls `backend.open(url, { allowHosts })`; the argument is optional in `CaptureBackend` only so 0.4 backends still type-check. The exported `captureRequestAllowed(pageUrl, requestUrl, allowHosts)` is the rule: the page's origin (`ws:`/`wss:` compared as `http:`/`https:`, so a dev server's socket works), `data:` and `blob:`, and `http`/`https`/`ws`/`wss` URLs whose host passes `checkUrl` with `hosts` (Task 7's matcher, any port). Anything else, including an unparsable URL, is refused.
    - `playwrightBackend` now owns one context per backend (it used `browser.contexts()[0]`), created with service workers blocked and both routes installed; the routes read the current page's matcher, set by each `open`. A refused request is `route.abort("blockedbyclient")`, a refused socket is closed unconnected. Cookies still persist across a call's scenarios (`capture_preserves_page_cookies_across_scenarios`).
    - Wiring: `liveframe preview capture --allow-host <a,b>`; `AuthoringConfig.captureAllowHosts` and `AuthoringOptions.captureAllowHosts` (checked at `createAuthoring`, `invalid-document` at `/captureAllowHosts[/<i>]`, so `liveframe mcp` exits 2). `src/cli/mcp.ts` needed no change: it spreads the config into `createAuthoring`.
    - Shared check: `hostListProblem` and `MAX_HOST_LIST` moved into `src/url.ts`; `checkUrlHosts` (Task 8) and the two new checks use it, with Task 8's messages unchanged.
    - **Finding: the format could not express relative-only.** `url.schemes` had `minItems: 1`. The schema language now accepts `schemes: []` only beside `relative: true` (`invalid-document` at `url/schemes` otherwise, in `checkSchemaKeywords`). This is a widening: the five Task 7 schema entries' reasons now say so. Corpus: `catalog/url-relative-only.json` (valid) and `catalog/url-schemes-empty.json`. `urlPattern` drops the scheme alternative for an empty list (the old output would have been `(?:):`), `urlExpected` says "a relative reference", and the digest writes `url≤2048(relative)`; `url_json_schema_agrees_with_checker` covers the rule.
    - **Starter layout** (shared with plans 047 Task 8 and 048 Task 9, both amended): `packages/starter/src/catalog.v2.json` is `starter.ui@2`'s source of truth, with `ui.v2.gen.ts`, `ui.v2.definitions.gen.ts` and `catalog.v2.digest.md` in `gen:check`. Exports: `catalogV2`, `implementationsV2`, `./v2/ui`, `./v2/definitions`, `./catalog.v2.json`, `./catalog.v2.digest.md`. The registry check needs each implementation's definition to equal the catalog's, so `implementationsV2` rebinds only the narrowed kinds through a `narrowed` map (`image` today); themes, design system and styles serve both catalogs unchanged. `starter_v2_differs_from_v1_only_by_its_listed_narrowings` holds the list later plans extend. `link.href` stays `https` or relative in `@2`: the decision named only `image.src`, and a link is navigation, not a fetch on draw. The archive smoke script loads the `@2` documents and modules.
    - **Behaviour break registered.** The capture default changes what an existing call does: a preview page that loaded from a CDN captures broken images. Per rule 1 it is a `changed` entry on the unchanged `capture` declaration with `behavior` evidence (`capture_makes_no_request_to_an_off_list_host`) and the heading "Capture blocks requests off the preview page's origin" in `docs/migration-0.5.md`. The decision log's break list did not name it; it is a dev-tool default that the plan's acceptance requires. Plan 049 should list it with the authoring-runner break group.
    - Register: core `widened` `CaptureOptions`, `CaptureBackend`, `AuthoringConfig`, `AuthoringOptions` (merged with Task 8's entry); `added` `CaptureOpenOptions`, `captureRequestAllowed`; `changed` `capture`. Starter: `added` `catalogV2`, `implementationsV2` and the 70 `./v2/*` exports.
    - Tests: `capture_makes_no_request_to_an_off_list_host` (a raw TCP counter, so TLS attempts count too; the page reaches it by image, stylesheet, iframe, fetch and WebSocket, and a control run with `allowHosts: ["127.0.0.1"]` must reach it), `capture_allows_the_preview_page_origin_by_default`, `capture_backend_receives_the_allowlist`, `capture_refuses_a_malformed_allowlist_before_opening`, `capture_request_matcher_allows_the_origin_and_listed_hosts_only`, `capture_allow_hosts_reach_the_backend_and_default_to_none`, `starter_image_src_follows_the_decision`, `starter_v2_passes_catalog_suite`, `starter_v2_passes_renderer_server_suite`, `starter_v2_differs_from_v1_only_by_its_listed_narrowings`, `relative_only_rule_refuses_every_scheme_and_says_so`, `security_guide_csp_example_matches_url_hosts`, and in `proof/tests/preview-capture.test.ts` `capture_of_a_tree_with_an_off_list_image_makes_no_request` (a real draft's `Image` with an `https` off-list `src`, then the CLI with `--allow-host` as the control). Mutation-checked: letting every request through fails both counter tests and the origin test; connecting every socket fails the counter test.
    - Performance: proof host preview, scenario `ready`, 12 cells, median of 3 after a warm-up. First pair: 6.4 s before, 7.8 s after. Reversed order: 7.2 s after, 7.4 s before. The difference is within noise on this host (load average 3–7).
    - Docs: spec §5 (relative-only rule) and §7.5 (the allowlist, the matcher, the backend contract); `docs/security.md` "Image, link and connection policy" (both layers, a CSP example matched to `urlHosts`, the capture default); `docs/security-checklist.md` "Image and link hosts" row now cites the `hosts`, `urlHosts` and capture tests; `docs/preview.md`, `docs/mcp.md`, `docs/formats.md`, `docs/adopters-0.5.md` (LF-20 row), `docs/migration-0.5.md`, `CHANGELOG.md`, the starter README and the skill's preview reference.
    - `bun run check`: the first full run hit load-average 30–44 and timed out in `conformance-renderer-browser` and `cli-mcp` (both pass alone, as in Task 8). It also caught `exports_list_preview_capture`, which pins the `/preview/capture` export list and now includes `captureRequestAllowed`. Final run: build, gen:check, typecheck, lint and format clean; 2,270 tests pass, 0 fail.

- [x] Task 10: Refuse to start authoring without an explicit runner or `trustDrafts` (LF-26, 0.5.0 half)
  - Acceptance Criteria:
    - Functional:
      - `liveframe mcp <config>` exits 2 with a typed error when the config has neither `runner` nor `trustDrafts: true`. The error names both options. With `trustDrafts: true` and no `runner`, the server uses `workerRunner()` as today and prints the existing warning once.
      - `createAuthoring()` is unchanged: `runner` is already required there (finding S3). Its docs say that a host passing `workerRunner()` or `inProcessRunner()` has chosen to run drafts with its own permissions.
      - `AuthoringConfig` gains `trustDrafts?: boolean`. Its `runner` comment no longer says "Defaults to `workerRunner()`".
      - `docs/migration-0.5.md` has the heading for this break, with a before and after config.
    - Performance: n/a — start-up only.
    - Code Quality: one check in `mcp()` before the runner is chosen (`src/cli/mcp.ts:540-543`). The QuickJS advice string is reused in the error.
    - Security: law 1's spirit at authoring time: draft code written by a model runs with host permissions only when the operator said so. Fails closed: `trustDrafts` must be exactly `true`.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/preview.md` for the MCP server.
      - `surgical-patch` — one start-up branch.
    - Library Documentation to Check Before Implementation:
      - none; the MCP SDK is not touched. Read `src/cli/mcp.ts:520-565` and `src/preview/authoring.ts:37-60`.
    - Documentation Reviewed:
      - LF-26; `docs/mcp.md:75-145`; `docs/security.md` (reference runners are not isolation boundaries); spec §13 (the authoring MCP server); roadmap Phase 8 ("Rendering uses `workerRunner()` unless the host's configuration names its own runner"); `decision-logs/2026-10-24-2330-authoring-mcp-server-contract.md`.
    - Options Considered:
      - Keep the default and the warning — rejected by the request: a warning on stderr is not a decision, and the operator may never read it.
      - Default to `quickjsRunner()` when installed — rejected: the core must not load an optional companion by guess, and the production runner should be the one the app names.
    - Chosen Approach:
      - Require one explicit line in the config. This changes roadmap Phase 8's stated default, so Task 1's decision log records it and spec §13 is edited here.
    - API Notes and Examples:
      ```ts
      export default { catalog, capabilities, runner: await quickjsRunner() } satisfies AuthoringConfig;
      // or, for an author the operator trusts:
      export default { catalog, capabilities, trustDrafts: true } satisfies AuthoringConfig;
      ```
    - Files to Create/Edit:
      - `src/cli/mcp.ts`, `src/preview/authoring.ts`: the check and the field.
      - `src/__tests__/cli-mcp.test.ts`, `proof/` and `examples/demo-host` configs that omit `runner`: add the explicit line.
      - `docs/mcp.md`, `docs/security.md`, `docs/spec.md` §13, `docs/migration-0.5.md`, `docs/adopters-0.5.md`, `docs/getting-started.md` (if its config omits `runner`), `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: `widened` for `AuthoringConfig`; the behaviour break recorded per rule 1.
  - Test Cases to Write:
    - `mcp_refuses_to_start_without_runner_or_trust_drafts`: exit 2, an error that names both options, and no worker started.
    - `mcp_starts_with_trust_drafts_true`: uses `workerRunner()` and prints the warning.
    - `mcp_trust_drafts_must_be_exactly_true`: `"true"` and `1` are refused.
    - `mcp_starts_with_an_explicit_runner_and_no_flag`.
  - Notes (executed 2026-11-25):
    - `mcp()` checks `config.runner === undefined && config.trustDrafts !== true` right after the config loads and before the runner is chosen, printing one `invalid-document` at `/runner` that names both options and ends with `quickjsAdvice(path)`, then returns 2. The stderr notice now reads "trustDrafts is true and no runner is configured, …" and still prints once.
    - `AuthoringConfig.trustDrafts?: boolean` is added; the `runner` comment says the CLI exits 2 without it. `AuthoringOptions.runner` (`createAuthoring()`) is unchanged and its comment says passing `workerRunner()` or `inProcessRunner()` is a choice to run drafts with the process's permissions.
    - Two configs omitted `runner`: `src/__tests__/fixtures/mcp-worker.config.ts` and `proof/host/mcp.config.ts` now set `trustDrafts: true`. `examples/demo-host` already named a runner. A new `mcp-trust.config.ts` takes `trustDrafts` as JSON from `LF_TRUST_DRAFTS` for the four new tests; `"true"`, `1` and `false` are refused.
    - Register: the comparator matches the first entry per `(subpath, name)`, so the existing `AuthoringConfig` entry (T9's `captureAllowHosts`) became `changed`, with both reasons, the migration heading "liveframe mcp needs a runner or trustDrafts" and behaviour evidence `mcp_refuses_to_start_without_runner_or_trust_drafts`. Its `hostAction` is in the LF-26 adopter row.
    - Spec §13 (`liveframe mcp`), `docs/mcp.md`, `docs/security.md`, `roadmap.md` Phase 8 goal, the `liveframe-execution` preview reference, `docs/migration-0.5.md`, `docs/adopters-0.5.md` and `CHANGELOG.md` (a new "Changed" section) are updated. `docs/getting-started.md` has no `liveframe mcp` config, so it is unchanged. Task 1's decision already lists this break ("Authoring runner (043 T10)").
    - Finding S3 is closed.

- [x] Task 11a: Fix the docs and the MCP config gaps the impact analysis found (F1–F5)
  - Acceptance Criteria:
    - Functional:
      - F1: the `docs/security-checklist.md` row "Agent drafts under `liveframe mcp`" states Task 10's refusal and `trustDrafts`, and cites its tests. The "Package authorship and content pinning" row names `admit` and cites its tests.
      - F2: the capture-default break is a `Changed:` entry in `CHANGELOG.md`.
      - F3: no register `hostAction` begins with "None. ", none repeats another's, and the LF-20 row of `docs/adopters-0.5.md` states each action once.
      - F4: `AuthoringConfig.urlHosts?: readonly string[]` is passed to `createAuthoring`, so a malformed list exits 2 at `/urlHosts/<i>`. Spec §13's config list names every field.
      - F5: `docs/compatibility.md` says that a crash part-way through `migrate --write` can leave a mix, and that rerunning finishes the job.
    - Performance: n/a — docs and one optional config field.
    - Code Quality: one optional field. `mcp()` already spreads the config into `createAuthoring`, so the runtime path is unchanged.
    - Security: law 2 at authoring time. Drafts are checked against the same host list as production. A malformed list fails closed (exit 2).
  - Approach:
    - Skills to Use:
      - `surgical-patch` — one field and doc corrections.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - [`plans/evidence/043-impact-analysis.md`](evidence/043-impact-analysis.md) F1–F5.
    - Options Considered:
      - Backlog F4 — rejected: a typed `liveframe mcp` config is the authoring path the docs recommend, and the fix is one field.
    - Chosen Approach:
      - Fix each finding at its source.
    - API Notes and Examples:
      ```ts
      export default { catalog, capabilities, runner: await quickjsRunner(), urlHosts: ["assets.example.com"] } satisfies AuthoringConfig;
      ```
    - Files to Create/Edit:
      - `src/preview/authoring.ts`, `src/__tests__/fixtures/mcp-trust.config.ts`, `src/__tests__/cli-mcp.test.ts`.
      - `docs/spec.md` §13, `docs/mcp.md`, `docs/security-checklist.md`, `docs/adopters-0.5.md`, `docs/compatibility.md`, `CHANGELOG.md`.
      - `scripts/release/api/register-0.5.0.json`: the `AuthoringConfig` reason and the `hostAction` strings.
  - Test Cases to Write:
    - `mcp_config_url_hosts_reach_authoring`: a well-formed list starts the server, and a malformed one exits 2 at `/urlHosts/0`. Fails if the config stops reaching `createAuthoring`.
  - Notes (executed 2026-11-25):
    - All five findings were fixed as specified. Register: the `AuthoringConfig` entry gains the `urlHosts` reason and task `043 T11a`. The six `urlHosts` entries and `UrlRule` lose the "None. " prefix. `CaptureOptions` becomes "None.", because `capture` holds that action. `api-stability`, the docs, security and migration-guide tests and the MCP tests pass.
    - The new test proves the runtime path, which the spread already carried. The type field is the fix: a config written with `satisfies AuthoringConfig` could not name `urlHosts` before.

- [x] Task 11: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional: `plans/evidence/043-impact-analysis.md` records each of the twelve impact areas, or `None — <reason>`. Findings go to the owner in one table with a recommended disposition; `execute` findings become tasks above this one, `backlog` findings go to `plans/backlog.md` and Further Actions.
    - Performance: the sweep lists the `bench/host.bench.ts` and `bench/validator.bench.ts` rows before and after Tasks 5 to 8.
    - Code Quality: the sweep checks that every `register-0.5.0*.json` entry has its changelog line, that each break has its migration heading and adopter checklist, and that findings S1 to S7 are each closed in a task's notes.
    - Security: the sweep states, per addition, the law it touches and the rejection test that holds it, and re-reads `docs/security.md` against the shipped behaviour of the pin, `admit`, `hosts`, capture blocking and `trustDrafts`.
  - Approach:
    - Skills to Use:
      - `create-plan` — "Final task: impact analysis".
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `references/liveframe.md` §5; Task 1's decision.
    - Options Considered:
      - none beyond the standard sweep.
    - Chosen Approach:
      - One sweep after Task 10. It also lists what plans 045 and 053 must carry: `widget.hash` on any new placement shape, `Store.load` and the served record (LF-28, LF-30), and the placement revision and rebase (LF-55, LF-56).
    - API Notes and Examples:
      ```bash
      bun run check && bun run bench && bun run demo:test && bun run guide:test
      ```
    - Files to Create/Edit:
      - `plans/evidence/043-impact-analysis.md`; `plans/backlog.md`; `roadmap.md` §3; this plan's Compromises Made and Further Actions.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-11-25):
    - The sweep is in [`plans/evidence/043-impact-analysis.md`](evidence/043-impact-analysis.md). It covers the twelve impact areas, the law and rejection test for each addition, `docs/security.md` re-read against the pin, `admit`, `hosts`, capture blocking and `trustDrafts`, the CHANGELOG, migration heading and adopter checks, and S1–S7, all closed.
    - Benches: `bench/host.bench.ts` and `bench/validator.bench.ts` ran once at `c80afa3` (before Task 5) and at `3b14a49`, at load 7–10. No row moved beyond the noise of its stage. The quiet-host pass stays with plan 049 Task 10.
    - The owner approved every recommended disposition ("Approve all (Recommended)"):
      - F1–F5 were executed in Task 11a.
      - F6 (plan 045's `admit` handoff) was amended in plan 045 during the sweep.
      - F7 and F8 are P3 backlog entries, and F9 is P4.
    - Whole-plan verification:
      - The corpus replay from `v0.2.3` passed (0 exceptions, 0.4 s).
      - `liveframe check packages/starter/src` and `liveframe migrate packages/starter/src --to 0.5.0` exited 0.
      - `bun run check` before Task 11a failed one test, a Playwright `goto` timeout at load 8–10 (F8); the file passed alone, 23 of 23. After Task 11a: build, gen:check, typecheck, lint and format clean. Tests: 2,265 pass, 6 skip, 10 fail at load 12–17, all browser or timing cases ("Target page, context or browser has been closed", timeouts) in `conformance-renderer-browser`, `proof/tests/conformance-browser`, `proof/tests/mcp-capture` and `validator-bundle`. Each file passed alone (30, 3, 10 and 6 of each), so this is F8, not Task 11a, which changed docs and one optional type field.
      - Not run here: `bun run bench` in full, the WebKit and Firefox suites, `demo:test` and `release:gate`. They belong to plan 049's release run on a quiet host and are listed in Further Actions.

## Verification (whole plan)

- `bun run check`
- `bun test --conditions liveframe:source ./src/__tests__/api-stability.test.ts ./src/__tests__/migration-guide.test.ts ./src/__tests__/corpus.test.ts ./src/__tests__/url.test.ts ./src/__tests__/store-load.test.ts ./src/__tests__/host-render.test.ts ./src/__tests__/host-intent.test.ts ./src/__tests__/conformance-store.test.ts`
- `bun --conditions liveframe:source scripts/release/corpus-replay.ts --from v0.2.3`
- `bun src/cli/liveframe.ts check packages/starter/src` (exit 0) and `bun src/cli/liveframe.ts migrate <fixture-dir> --to 0.5.0` (dry run)
- `bun run bench` (the validator and host rows of Tasks 5 to 8)
- `LIVEFRAME_BROWSER=webkit bun run test` and `LIVEFRAME_BROWSER=firefox bun run test`
- `bun run demo:test` and `bun run guide:test`
- `bun run release:gate`

## Compromises Made

- **No stored-document break, so `liveframe migrate` ships with an empty registry.** The command, the `RecordMigration` shape and `recordMigrations` exist so that an adopter has the path before it stores documents (Task 4). Nothing exercises a real migration until a later release registers one.
- **`migrate --write` is atomic per file, not per directory.** A crash during the renames can leave a mix. Rerunning finishes the job, because migrations are idempotent (Task 4; documented in Task 11a).
- **An unpinned placement still accepts a recomputed hash.** Making `widget.hash` required would break every stored placement. A host that does not pin relies on `admit` or on controlling who writes its store (Task 5).
- **With `admit`, an action loads the stored placement.** The two admissions per action trade an extra load for coverage of libraries, which an action could not name otherwise (Task 6).
- **`link.href` in `starter.ui@2` still allows `https`.** The decision narrowed only `image.src`, the fetch-on-draw channel (Task 9).
- **Benchmarks ran on a loaded host.** Tasks 5, 7 and 8 and this sweep record noisy single runs and an inconclusive A/B. The quiet-host pass is plan 049's.

## Further Actions

- **P3 — Add valid corpus cases for every stored format** (backlog). The replay is the stored-document rule's only automated proof, and it holds 12–46 valid cases per release.
- **P3 — Stop browser and timing tests timing out under load in `bun run check`** (backlog). Each full run failed a different browser test, and every file passed alone.
- **P4 — Give custom capture backends a conformance check for `allowHosts`** (backlog). Only `playwrightBackend` is proved to block.
- **Plan 049 (no new backlog entry).** It runs the rest of the whole-plan verification: the full `bun run bench` under its quiet rule, `LIVEFRAME_BROWSER=webkit` and `firefox` suites, `demo:test`, `guide:test --registry` and `release:gate`.
