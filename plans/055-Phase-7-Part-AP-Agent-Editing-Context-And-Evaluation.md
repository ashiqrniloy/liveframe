# Phase 7 Part AP: Agent Editing, Context and Evaluation

Depends on: plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) Task 1 (the 0.5.0 scope-extension decision; `register-0.5.0*.json`, `docs/migration-0.5.md` and `docs/adopters-0.5.md` exist from plan 043), plan [053](053-Phase-7-Part-AN-Layouts-As-Widgets-And-Customization-Records.md) (LF-56: `classifyPackageChange`, which `diff` reports), plan [054](054-Phase-7-Part-AO-Template-Language-Data-Bound-Surfaces-And-Stream-Repair.md) (LF-53, LF-54 and LF-58: the digest, the schemas and `check_elements` describe the forms that plan adds) and plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md) (LF-19: a package is named by id, version and hash; LF-26: `liveframe mcp` starts only with an explicit runner or `trustDrafts`). Followed by plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md) (the 0.5.0 release). Source: [`requests/synapta-0.4.0-requests.md`](requests/synapta-0.4.0-requests.md) LF-57, LF-59, LF-60 and LF-61, and the backlog items "Make the template structured-output schema usable in strict modes" and "Capture overlays that are open inside a preview cell".

## Objectives

- Approve one design for agent editing, agent context and live preview before any of it is built, with spec §14 rule 2 kept.
- Let an authoring session open an installed package, change it with a small validated patch, and compare two versions.
- Give the app two hooks, `proposeInstall` and `proposePlacement`, so an agent's draft can become the app's proposal. The library installs, places and approves nothing.
- Let an agent read a catalog as a short index and then per-kind detail, and constrain its output with a schema a strict structured-output mode accepts.
- Let an agent check element JSON without rendering a draft.
- Let a draft be previewed against the data it will show, read-only, and let a capture include an open overlay.
- Measure how often agents succeed on each authoring path, on more than one model family, and publish the numbers with each release.

## Expected Outcome

- `plans/evidence/055-agent-authoring-design.md` and an approved decision log fix every shape below, or record a decline that names who owns the problem.
- `createAuthoring()` and the MCP server offer `open`, `patch_template`, `diff`, `propose_install`, `propose_placement` and `check_elements`. Each hook-backed operation reports that the host does not offer it when its hook is absent.
- An agent changes one prop of an installed template through `open`, one patch and `diff`. It never sends the whole template.
- `generateDigest(catalog, { kinds })` and an index digest exist, each with a `--check` drift test.
- `generateElementsSchema` and `generateTemplateSchema` have a strict form, and a recorded run shows one named provider accepting it.
- A preview session with `resolvePreviewSource` renders a draft against the hook's data. No action can dispatch from it.
- `capture_preview` shows an overlay that is open in a cell.
- `scripts/agent-eval/` runs a task set at three sizes across element JSON, templates and TSX, and `plans/evidence/055-agent-eval.md` records a run on at least two model families.

This plan implements the agent-authoring part of the work added to 0.5.0 in roadmap Phase 7. Spec sections touched: §7.2 (digest and schemas), §7.5 (preview and capture), §13 (`/authoring` and the MCP server) and §14 (rule 2 is restated, not lifted). Every change is additive: optional config fields, new operations, new tools and new generator options, each with an `added` or `widened` entry in `scripts/release/api/register-0.5.0.json`. Nothing here installs, places or approves a widget, stores a draft, or dispatches an action. The evaluation harness is repository tooling under `scripts/` and is not published. No version is bumped and nothing is published.

## Rules for every task

1. **Law 4 bounds every design.** The library holds no store, no dispatcher and no credentials. Every read of installed packages or live data goes through a function the app supplies, and the app decides inside it what this agent may see. A value a hook returns is untrusted until the library has validated it.
2. **Spec §14 rule 2 stands.** No operation and no tool installs, places or approves. A `propose` operation calls the app's function and returns the app's proposal id.
3. **One surface, two faces.** Every operation lands in `createAuthoring()` first (`src/authoring/index.ts:569`) and the MCP server wraps it (`src/cli/mcp.ts:110`, `:401`). The two return the same values and the same `LiveframeError`s.
4. **Shapes are proposals.** The shapes in Tasks 2–12 are what Task 1 puts to the owner. If the decision changes a shape, the affected task's criteria, files and tests are amended before it starts.
5. **Register and docs.** Each declaration change has an entry in `register-0.5.0.json`, a CHANGELOG line and a row in `docs/adopters-0.5.md` in the same task.

## Handoffs from sibling plans

The sixteen plans of this family were drafted in parallel from one request document. These are the points the other plans' surveys raised that bear on this one. Settle each before the task it names starts. Where a sibling plan has changed since, its file wins and this list is amended.

- **Call plan [053](053-Phase-7-Part-AN-Layouts-As-Widgets-And-Customization-Records.md)'s functions as they stand**: `classifyPackageChange` for the manifest delta in `diff`; `diffPlacement` and `rebasePlacement` operate on stored `Placement` records, which authoring does not hold (law 4), so the app's proposal hooks call them against its store (design `D.6`).
- **Describe what plans [051](051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md) and [054](054-Phase-7-Part-AO-Template-Language-Data-Bound-Surfaces-And-Stream-Repair.md) added.** The digest by kind lists resources and each kind's `viewState`; `check_elements`, the digest and the schemas cover the LF-53 operators and the LF-54 bound form (with `unknown-name` for undeclared sources, per plan 054's decision).
- **Task 10 builds on plan [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md)'s overlay helpers** (LF-50) and plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md)'s `portal` declaration.
- **Name a package by `{ id, version, hash }`** (plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md)), and note that from 0.5.0 the MCP server refuses to start without an explicit runner or `trustDrafts`.
- **One error kind for "the host does not offer this".** Approved in Task 1 (`not-offered`, recorded in `decision-logs/2026-12-14-0908-agent-editing-context-and-live-preview-for-0-5-0.md`, design `A.3`).
- **Plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md)'s readiness review reads `scripts/agent-eval/compare.ts`** and `plans/evidence/055-agent-eval.md`. Keep both names.
- **Registers and guides come from plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) Task 1**, including the test `baseline_0_4_1_matches_the_checkout_through_the_0_5_0_register`.

## Tasks

- [x] Task 1: Design agent editing, context and live preview, record the decision and re-check this plan against the tree
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/055-agent-authoring-design.md` fixes, for LF-57, LF-59, LF-60, LF-61 and both backlog items: the operation and tool names, the argument and result shapes, the limits, the error kinds, the spec text and what is declined.
      - The design settles the findings this plan records:
        1. A code package holds only its linked module (`src/formats/package.ts:44`), not its source files. `open` cannot return TSX sources from the package alone. The proposal is that the app's hook may also return the draft files, which the library accepts only if packing them gives the package's hash.
        2. Spec §13 says the server "has no store, dispatcher or data resolver" and that no tool "resolves real data" (`docs/spec.md:2196`), and roadmap Phase 8 says the same. `open` and `resolvePreviewSource` each add a read the app implements. The decision restates that sentence or declines the item.
        3. Whether a missing hook is a typed error from a registered tool (the proposal: a new `not-offered` error kind) or an unregistered tool.
        4. Whether the evaluation harness may take a development dependency for a provider SDK, and which two model families the owner will run.
      - A decision log is written with `create-decision-log` only after the owner approves. It states that spec §14 rule 2 is kept and how each operation keeps it. A declined item names who owns the problem instead.
      - Every `file:line` in this plan is re-checked against the tree after plans 049–054, and each task is amended where the code moved or an earlier plan changed a shape (`AuthoringOptions`, `PreviewSession`, the package reference, the element JSON forms of LF-54).
    - Performance: n/a — design. The design names the bounds each later task enforces: patch operations and bytes, digest budgets, schema depth and size, capture cells for a pair.
    - Code Quality: one design note and one decision log. No code beyond the register check below.
    - Security: the design states, per operation, which law it touches and what fails closed: an unverified package from a hook, source data that fails its schema, an action in a live preview, a hook that is absent.
  - Approach:
    - Skills to Use:
      - `create-decision-log` — the §13 and §14 wording and the new error kind are project decisions.
      - `liveframe-execution` — the four laws and the authoring reference.
    - Library Documentation to Check Before Implementation:
      - none for the design itself. Tasks 5, 7 and 11 name their lookups.
    - Documentation Reviewed:
      - Spec §13 (`docs/spec.md:2096-2196`), §14 rule 2 (`:2240`), §7.5 (`:1118-1215`); `decision-logs/2026-10-22-0902-authoring-mcp-server-for-coding-agents.md`; `decision-logs/2026-10-24-2330-authoring-mcp-server-contract.md`; `decision-logs/2026-11-19-2034-agent-ui-additions-for-0-4-0.md`.
      - `src/authoring/index.ts:39-65` (`AuthoringOptions`), `:569-730` (`createAuthoring`); `src/preview/authoring.ts:10-76` (`PreviewSession`, `AuthoringConfig`); `src/preview/session.ts:92-115`, `:141-160`.
      - `plans/liveframe-evaluation.md` Tier D item 11; `plans/evidence/039-agent-acceptance.md:70-73`; `plans/evidence/040-agent-acceptance.md`.
    - Options Considered:
      - Decide each item in its own task — rejected: `open`, `diff` and the hooks share one package reference and one error for a missing hook, and four separate approvals would let them drift.
      - Give authoring a `Store` — rejected: a store read has no viewer and no policy, and spec §13 keeps the server storeless on purpose.
    - Chosen Approach:
      - One design note and one decision before Task 2, as plans 037–039 did.
    - API Notes and Examples:
      ```ts
      type PackageRef = { id: string; version: string; hash: string };
      type AuthoringHooks = {
        loadPackage?(ref: PackageRef): Promise<{ package: unknown; files?: Record<string, string>; entry?: string } | undefined>;
        proposeInstall?(pkg: WidgetPackage): Promise<{ proposalId: string }>;
        proposePlacement?(input: { package: PackageRef; slot: string; params: Json }): Promise<{ proposalId: string }>;
        resolvePreviewSource?(call: { source: string; params: Json }): Promise<unknown>;
      };
      ```
    - Files to Create/Edit:
      - `plans/evidence/055-agent-authoring-design.md`: new.
      - `decision-logs/<date>-agent-editing-context-and-live-preview-for-0-5-0.md`: new, after approval.
      - This plan: amended tasks after the re-check.
  - Test Cases to Write:
    - n/a — design task. The existing `baseline_0_4_1_matches_the_checkout_through_the_0_5_0_register` (plan 050) must pass.
  - Notes (executed 2026-12-14):
    - Design: [`plans/evidence/055-agent-authoring-design.md`](evidence/055-agent-authoring-design.md). Decision: [`decision-logs/2026-12-14-0908-agent-editing-context-and-live-preview-for-0-5-0.md`](../decision-logs/2026-12-14-0908-agent-editing-context-and-live-preview-for-0-5-0.md). The owner approved the full design (nothing declined) and all four open points:
      1. Optional hash-verified `files`/`entry` in `loadPackage` (`sourcesAvailable: true` only when re-packing matches `hash`, else omitted with `sourcesAvailable: false`).
      2. Restate spec §13 (`docs/spec.md:2196`) and roadmap Phase 8 to permit optional host-supplied read and proposal hooks (`loadPackage`, `proposeInstall`, `proposePlacement`, `resolvePreviewSource`) while keeping spec §14 rule 2 intact.
      3. Register all six new MCP tools unconditionally and add one additive error kind `not-offered` (`src/errors.ts`, spec §10).
      4. Use Bun's built-in `fetch` with zero new `devDependencies` for `scripts/agent-eval/`, targeting **Anthropic Claude** and **OpenAI**.
    - Citations re-checked at `e93eb0e` (after plans 049–054) and corrected throughout this plan (design §16). Tasks 2–13 amended in place, including aligning Task 8's undeclared-source error kind to `unknown-name` (plan 054 decision `2026-12-12-1425`), replacing the unavailable `claude-api` skill with `find-docs` in Tasks 7, 11 and 12, clarifying `diffPlacement`/`rebasePlacement` stay in the app's proposal hooks (`D.6`), and recording capture-time `local` + per-cell CSS containment for Task 10 (`V.1–V.3`).
    - No source change.
    - Verification: `bun run build`, `bun run gen:check`, `bun run typecheck`, `bun run lint`, `bun run format:check`, and `docs-links` / `docs-spec-structure` / `docs-wording` / `security-guide` / `acceptance-script` / `api-stability` (52/52 pass, including `baseline_0_4_1_matches_the_checkout_through_the_0_5_0_register`) all pass. Full `bun run check` passed 3,308 tests (6 skip) before `timeout 600s` killed Chromium mid-way through `src/__tests__/conformance-dom-browser.test.ts`; rerunning those 6 cases passed 6/6 (3,314/3,314 total, 0 fail).

- [x] Task 2: Open an installed package in the draft session (LF-57)
  - Amended by Task 1 (2026-12-14): follows design `A.1–A.5` and `O.1–O.3` (`plans/evidence/055-agent-authoring-design.md`, decision `2026-12-14-0908`). Adds the additive `not-offered` error kind (`src/errors.ts`, `docs/spec.md` §10), `PackageRef` / `LoadedPackage`, and `PreviewSession.adopt(pkg)`. Unproved code `files` are dropped (`sourcesAvailable: false`, never returned); `manifest.meta` is omitted from the returned object unless `exposeMeta: true` while `state.packed` keeps the full verified package.
  - Acceptance Criteria:
    - Functional:
      - `authoring.open({ id, version, hash })` calls the app's `loadPackage` hook, verifies the result with `verifyPackage`, checks `id` (`/id`), `version` (`/version`), and refuses a package whose hash differs from the reference with `hash-mismatch` at `/hash`. On success the package becomes the session's current package via `session.adopt(verified)`, as a pack does.
      - A template package returns its template, manifest and scenarios. A code package returns its manifest and scenarios, and its files (`sourcesAvailable: true`) only when the hook supplied `files` and `entry` and packing them gives the same hash. Otherwise unproved files are dropped and the result says `sourcesAvailable: false`.
      - Without the hook, `open` reports `not-offered`. A hook that throws returns a fixed `render-failed` message; a hook that returns `undefined` is `not-found`.
      - The MCP tool `open_package` is registered unconditionally, returns the same result, and is marked read-only.
    - Performance: one verification per `open`. No added cost on `pack_draft` or `render_scenarios`.
    - Code Quality: `PreviewSession` gains `adopt(pkg)` (`src/preview/session.ts:163-183` packs a draft today). `open` shares the exclusive queue at `src/authoring/index.ts:589`.
    - Security: law 4 and law 2. The hook's package is untrusted until `verifyPackage` passes. No runner sees it before that. A test proves no code ran for a refused package.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — packages and preview references.
      - `lean-build` — reuse `verifyPackage` and the session, add no store.
    - Library Documentation to Check Before Implementation:
      - none; read `src/pack/verify.ts:240-249` and `src/pack/pack.ts:112-146`.
    - Documentation Reviewed:
      - Spec §7.3, §7.5, §10, §13; plan 043's LF-19 (the `widget.hash` pin and the `admit` hook); `src/formats/package.ts:33-44`; `src/store/index.ts:17-30`.
    - Options Considered:
      - Read the app's `Store` directly — rejected by Rule 1.
      - Add source files to the package format — rejected: it changes what a package hash covers and enlarges every stored package for a need only authoring has.
      - Return the linked module as "the source" — rejected: an agent would edit bundled output that no draft can be packed from.
    - Chosen Approach:
      - A host hook, a verified package, and sources accepted only when re-packing proves them.
    - API Notes and Examples:
      ```ts
      const opened = await authoring.open({ id: "queue.table", version: "1.2.0", hash });
      // { ok: true, value: { id, version, hash, kind: "template", template, manifest, scenarios } }
      ```
    - Files to Create/Edit:
      - `src/errors.ts`: add `"not-offered"` to `LiveframeError["kind"]`.
      - `src/authoring/index.ts`: `PackageRef`, `LoadedPackage`, `loadPackage` on `AuthoringOptions`, `open`.
      - `src/preview/authoring.ts`, `src/preview/session.ts`: `PackageRef`, `LoadedPackage` and `loadPackage` on `AuthoringConfig`; `PreviewSession.adopt`.
      - `src/cli/mcp.ts`: `open_package` and its output schema.
      - `src/__tests__/authoring.test.ts`, `src/__tests__/cli-mcp.test.ts`, `src/__tests__/preview-session.test.ts`: tests below.
      - `docs/mcp.md`, `docs/spec.md` §10 and §13, `docs/adopters-0.5.md`, `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `open_returns_the_template_of_an_installed_package`: fails if the session's current package is not the opened one.
    - `open_refuses_a_package_whose_hash_differs_from_the_reference`: a hook that returns other content under the same id and version; a runner spy shows no render. Fails if the reference's hash is ignored.
    - `open_accepts_sources_only_when_they_pack_to_the_same_hash`: fails if unproved files are returned.
    - `open_without_the_hook_reports_not_offered`, in `/authoring` and through MCP.
  - Notes (executed 2026-12-14):
    - Implemented `authoring.open(ref)`, the read-only MCP tool `open_package`, and `PreviewSession.adopt(pkg)`. The optional host hook `loadPackage` controls access. The session verifies once and checks the requested id, version and hash before replacing the draft. A refusal preserves the selection and intent log. Opening runs no widget code.
    - The response hides manifest metadata by default. The session retains the full verified package for Task 3. Code sources are returned only when repacking reproduces the hash. The host must authorize every file because the hash covers linked output.
    - Updated spec §§7.5, 10 and 13, roadmap Phase 8, MCP and adopter guides, changelog, API register, the plan 049 acceptance map and the tool lists in the guide, proof and demo tests. The API baseline comparison and packed demo MCP test passed.
    - **Owner-approved verification exception (2026-12-14).** Accepted split verification for this task. A full `bun run check` passed build, generation, typecheck, lint and formatting. Tests reported 3,318 passed, 6 skipped, 2 failed and one connection-close error after a timeout. Both failures passed separately with unchanged limits under `bun test --conditions liveframe:source src/__tests__/cli-mcp.test.ts -t 'mcp_capture_bound_defaults_and_configured_description|mcp_pack_draft_template_inline'` (2 passed, 32 assertions). Further full retries hit timeouts across unrelated suites under heavy host load. No single full run passed.

- [x] Task 3: Change a template draft with a structural patch (LF-57)
  - Amended by Task 1 (2026-12-14): follows design `P.1–P.4`. Bounds are `TEMPLATE_PATCH_LIMITS = { operations: 64, bytes: 262_144 }` checked before cloning or walking; `pointer` must be non-empty RFC 6901 starting with `/`; `set` sets/replaces an object member or existing array element, `insert` splices into an array (`0..len` or `"-"`), `remove` deletes an existing object member or array element.
  - Acceptance Criteria:
    - Functional:
      - `authoring.patchTemplate({ operations })` applies a bounded list of operations to the current template draft, each addressed by a JSON pointer, then packs the result through the same path as `pack_draft`. The patched template is validated like an install.
      - A patch that fails leaves the previous draft current and returns the install errors with pointers into the patched template. A pointer that does not resolve is `not-found` at the operation's index.
      - With no current template draft, the operation is `not-found`. A code draft is refused by name.
      - The MCP tool `patch_template` returns what `pack_draft` returns.
    - Performance: applying a patch is linear in the template size. The bound on operations (1–64) and bytes (256 KiB) is checked before any work.
    - Code Quality: one pure function in `src/template/patch.ts` applies operations to a JSON value. It is host-API-free and has no knowledge of authoring.
    - Security: law 2. The patch is data. The only way a patched template becomes current is `pack()`, so every install check runs. `__proto__`, `constructor` and `prototype` are refused as pointer segments.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the template reference.
      - `lean-build` — the smallest operation set that edits a prop, a child and a component.
    - Library Documentation to Check Before Implementation:
      - none; read `src/template/document.ts:1012-1044` and RFC 6901 for pointer escaping.
    - Documentation Reviewed:
      - Spec §7.6; `docs/templates.md`; `src/authoring/index.ts:688-706` (`packDraft`); `src/validate/patch.ts:147-155`, `:509-555` (the tree patch, for contrast).
    - Options Considered:
      - Reuse `TreePatch` — rejected: it addresses nodes by id, and a template's nodes have no ids before it renders.
      - Full RFC 6902 with `move`, `copy` and `test` — rejected: three operations cover the acceptance, and each further one is another shape an agent can get wrong.
      - Let the agent resend the whole template — rejected: that is today's behaviour and the problem LF-57 names.
    - Chosen Approach:
      - `set`, `insert` and `remove` by JSON pointer, the same pointers install errors already report.
    - API Notes and Examples:
      ```ts
      await authoring.patchTemplate({
        operations: [{ op: "set", pointer: "/root/children/0/props/label", value: "Claimed" }],
      });
      ```
    - Files to Create/Edit:
      - `src/template/patch.ts`: new, the pure apply function and its bounds.
      - `src/template/index.ts`: export.
      - `src/authoring/index.ts`, `src/cli/mcp.ts`: `patchTemplate`, `patch_template`.
      - `src/__tests__/template-patch.test.ts`: new. `src/__tests__/template-authoring.test.ts`, `src/__tests__/cli-mcp.test.ts`: cases below.
      - `docs/templates.md`, `docs/mcp.md`, `docs/spec.md` §13, `docs/adopters-0.5.md`, `CHANGELOG.md`, the register.
  - Test Cases to Write:
    - `patch_sets_one_prop_and_packs_the_result`: fails if the hash does not change or the prop is not set.
    - `patch_that_breaks_the_template_keeps_the_previous_draft`: fails if a failed patch becomes current.
    - `patch_refuses_prototype_segments_and_unresolved_pointers`.
    - `patch_over_the_operation_or_byte_bound_is_limit_exceeded_before_any_work`.
    - `patch_template_matches_pack_draft_output` (MCP).
  - Notes (executed 2026-12-14):
    - Added `patchTemplate`, `TemplatePatchOp` and `TEMPLATE_PATCH_LIMITS` to `/template`. The helper applies ordered JSON pointer edits to a detached copy. It checks the 64-operation and 256 KiB limits before reading the template.
    - `authoring.patchTemplate` and MCP `patch_template` share the draft queue and the packer's update and summary path. Repacking retains the manifest and scenarios, including hidden metadata. A failed edit preserves the draft and selected render. Task 4 can compare the new hash with the opened package.
    - Updated spec §13, template, MCP and adopter guides, changelog, API register, export assertions and tool lists. The API baseline comparison, six patch tests and packed demo MCP capture passed.
    - **Owner-approved split verification (2026-12-14).** `bun run check` passed build, generation, typecheck, lint and formatting. Tests reported 3,246 passed, 6 skipped and 80 failed. Updated the pinned template export list. Reran all 80 cases with unchanged test limits using `bun test --conditions liveframe:source` filtered by name. All passed, matched by file and test name (49 React browser, 25 renderer conformance, one each in starter browser, catalog conformance, preview libraries, SDK stream, QuickJS and exports). Browser timeouts closed shared Chromium sessions in the full run. No single full run passed.

- [x] Task 4: Compare two versions with `diff` (LF-57)
  - Amended by Task 1 (2026-12-14): follows design `D.1–D.6`. Renders shared scenarios with the same `surfaceId` and advancing revisions (`rB > rA`, required by `diffTrees`), bounds each returned patch at `MAX_TREE_BYTES` (256 KiB), checks `2 × cellsPerSide <= maxCaptureCells` before any capture, and isolates `boundSession` via a temporary session during pair capture so `state.packed`, `state.current` and `session.intents()` stay untouched. `diffPlacement` and `rebasePlacement` stay in the app's proposal hooks (`D.6`).
  - Acceptance Criteria:
    - Functional:
      - `authoring.diff({ a, b })` takes two sides, each the current draft or a package reference. It returns the manifest delta from `classifyPackageChange` (plan 053, LF-56), a tree delta per scenario, and, when `capture` is asked for, a capture pair.
      - A scenario both sides name is rendered on each side through the session's runner and compared with `diffTrees`. A scenario only one side has is listed as added or removed. A side that fails to render reports its errors for that scenario and the others still compare.
      - The capture pair counts both sides against `maxCaptureCells` and is refused before any cell is captured when it would exceed it.
      - The session's current draft is the same before and after a `diff`.
    - Performance: two renders per shared scenario. No capture unless asked.
    - Code Quality: no second diff algorithm. The manifest delta is plan 053's function called as it stands.
    - Security: law 4. A package reference side goes through Task 2's verified `open` path. Every rendered tree is validated by the session before it is compared (`src/preview/session.ts:112`).
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — preview and patch references.
    - Library Documentation to Check Before Implementation:
      - none; read `src/validate/patch.ts:509-555` and `src/authoring/index.ts:527-566` (`capturePreview`).
    - Documentation Reviewed:
      - Plan 053's LF-56 tasks for the delta's shape (`src/pack/change.ts:173-197`); spec §7.5, §9 (patches); `src/authoring/checks.ts:10-34` (`checkAll`).
    - Options Considered:
      - A textual diff of the template or the code — rejected: it shows what changed in the source, not what changes for a viewer or in privilege.
      - Return both whole trees — rejected: `render_scenarios` already does, under a 256 KiB bound, and a reviewer needs the difference.
    - Chosen Approach:
      - Three deltas from three existing parts: the classifier, `diffTrees` and capture.
    - API Notes and Examples:
      ```ts
      const delta = await authoring.diff({ a: { id, version: "1.2.0", hash }, b: "draft", capture: { widths: [360] } });
      // { a, b, manifest, scenarios: [{ scenario, patch } | { scenario, only: "a" | "b" } | { scenario, errors }], captures? }
      ```
    - Files to Create/Edit:
      - `src/authoring/diff.ts`: new. `src/authoring/index.ts`: `diff`.
      - `src/cli/mcp.ts`: `diff_packages`, with capture cells as image content like `capture_preview` (`:473-509`).
      - `src/__tests__/authoring-diff.test.ts`: new. `proof/tests/mcp-capture.test.ts`: a pair case.
      - `docs/mcp.md`, `docs/preview.md`, `docs/spec.md` §13, `docs/adopters-0.5.md`, `CHANGELOG.md`, the register.
  - Test Cases to Write:
    - `diff_reports_the_manifest_delta_the_classifier_returns`: fails if a new action is missing from the delta.
    - `diff_reports_one_patch_per_shared_scenario_and_lists_the_rest`.
    - `diff_keeps_the_current_draft`: fails if the session's package changed.
    - `diff_capture_pair_counts_both_sides_against_the_cell_bound`.
  - Notes (executed 2026-12-14):
    - Added `src/authoring/diff.ts` (`diffPackages`, `DiffSide`, `DiffInput`, `ScenarioDiff`, `PackageDiff`), re-exported types and wired `authoring.diff` into `src/authoring/index.ts`, and extracted internal `verifyPinned` in `src/preview/session.ts` so `open` and `diff` share the exact same verification and `(id, version, hash)` pin checks without touching `state.session`, `state.packed` or `state.current`.
    - `diff` classifies manifest deltas with `classifyPackageChange` before running widget code, compares shared scenarios via `diffTrees` with advancing revisions on the session's `surfaceId` (256 KiB patch bound per scenario; per-scenario `only: "a" | "b"` or `errors: { a?, b? }` so other scenarios still compare), and isolates `boundSession` and `binding.package()` via `state.override` during optional capture pairs while enforcing `2 × cellsPerSide <= maxCaptureCells` before any screenshot.
    - Registered read-only MCP tool `diff_packages` in `src/cli/mcp.ts` with a self-contained `outputSchema` (built from `schemas/tree-patch.json`), queue wiring, and side-labelled capture blocks (`a: <scenario> @<width>px` then `b: <scenario> @<width>px`).
    - Updated `docs/spec.md` §13, `docs/mcp.md`, `docs/preview.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json`, and the pinned 12-tool lists in `cli-mcp`, `mcp-guide`, `mcp-agent-loop` and `examples/demo-host/tests/preview.test.ts`.
    - Verification (split due to full-suite host timeout at 600s): `bun run build`, `bun run gen:check`, `bun run typecheck`, `bun run lint`, `bun run format:check` all passed with 0 errors and 0 warnings. All new and touched suites passed cleanly (`authoring-diff.test.ts` 6/6, `authoring.test.ts` 30/30, `cli-mcp.test.ts` 98/98 across rerun, `mcp-guide.test.ts` 1/1, `exports.test.ts` 24/24, `api-stability.test.ts` 21/21 including `baseline_0_4_1_matches_the_checkout_through_the_0_5_0_register`, `portability.test.ts` 20/20, `docs-links`/`docs-spec-structure`/`docs-wording`, `proof/tests/mcp-agent-loop.test.ts` 1/1, `proof/tests/mcp-capture.test.ts` 11/11 including `diff_packages_captures_both_sides_with_a_and_b_labels`, `bun run demo:test` 158/158). Full `src/`+`packages/` run reported 3,166 pass, 2 skip, 14 load-timeout failures (all 14 passed on rerun with unchanged limits); full `proof/` run passed all remaining files including `conformance-browser.test.ts` 3/3, `renderer.test.tsx` 5/5 and `styles.test.ts` 8/8. No single unsplit `bun run check` completed within 600s.

- [x] Task 5: Hand a draft to the app as a proposal (LF-57)
  - Amended by Task 1 (2026-12-14): follows design `R.1–R.3` and §15. `proposeInstall` returns `{ proposalId, package: { id, version, hash } }`; `proposePlacement` validates `params` against `state.packed.manifest.params` when `package` matches the current draft; `proposalId` must be 1..256 chars; missing hooks return `not-offered`; restates `docs/spec.md:2196` (§13) and `roadmap.md:111` (Phase 8) and adds the clarifying sentence to §14 rule 2.
  - Acceptance Criteria:
    - Functional:
      - `authoring.proposeInstall()` passes the current packed draft to the app's `proposeInstall` hook and returns `{ proposalId, package }`. `authoring.proposePlacement({ package, slot, params })` passes its input to `proposePlacement` (checking `params` against `manifest.params` when `package` is the current draft). The library writes nothing and calls no store.
      - Without a hook, each operation reports `not-offered`, in `/authoring` and through MCP.
      - A hook that throws or returns no valid `proposalId` (1..256 chars) is a typed `render-failed` failure with a fixed message. The hook's own text is not returned.
      - An agent run changes one prop of an installed template through `open_package`, `patch_template` and `diff_packages`, then proposes it. The transcript shows no `pack_draft` that carries the whole template.
      - Spec §14 rule 2, §13 (`docs/spec.md:2196`) and roadmap Phase 8 say in words what a proposal and host hooks are and that the library installs, places and approves nothing.
    - Performance: n/a — one call to the app's function.
    - Code Quality: the two operations are thin. Proposal state, `rebasePlacement`/`diffPlacement` against stored placements, approval and audit are the app's and have no type here beyond the id.
    - Security: law 4. Only a draft that packed and is current can be proposed, so the proposed hash is the previewed hash. A test with spy hooks proves no install or placement happens without them.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the authoring reference.
      - `find-docs` — the MCP SDK's tool registration and annotations.
    - Library Documentation to Check Before Implementation:
      - `@modelcontextprotocol/server` 2.4.0 (`/modelcontextprotocol/typescript-sdk/v2.4.0`, `docs/servers/tools.md`, checked 2026-11-22): `registerTool(name, config, handler)`; `outputSchema` with `structuredContent` is validated before the result leaves the server; arguments that fail `inputSchema` return `isError: true` and the handler never runs; `annotations` describe a tool and never change execution. The propose tools set `readOnlyHint: false` and `openWorldHint: true`. Re-check against the version in `package.json` when the task starts.
    - Documentation Reviewed:
      - Spec §14 (`docs/spec.md:2235-2256`), §13 (`:2196`); `decision-logs/2026-10-22-0902-authoring-mcp-server-for-coding-agents.md`; `scripts/agent-acceptance/mcp-session.ts`; `proof/tests/mcp-agent-loop.test.ts`.
    - Options Considered:
      - An `install_widget` tool that writes to a store — rejected: spec §14 rule 2.
      - Leave the step to each app's own MCP server — rejected: the agent then has no way to hand over exactly the draft it previewed.
    - Chosen Approach:
      - Two hooks on the config and two operations that return the app's id.
    - API Notes and Examples:
      ```ts
      export default { catalog, capabilities, runner, proposeInstall: (pkg) => proposals.create(pkg) } satisfies AuthoringConfig;
      ```
    - Files to Create/Edit:
      - `src/authoring/index.ts`, `src/preview/authoring.ts`, `src/cli/mcp.ts`: the hooks, `propose_install`, `propose_placement`.
      - `src/__tests__/authoring.test.ts`, `src/__tests__/cli-mcp.test.ts`: tests below. `proof/tests/mcp-agent-loop.test.ts`: the scripted edit loop.
      - `scripts/agent-acceptance/`: an edit fixture. `plans/evidence/055-agent-edit-run.md`: the recorded agent run.
      - `docs/spec.md` §13 and §14, `roadmap.md` Phase 8, `docs/mcp.md`, `docs/security.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, the register.
  - Test Cases to Write:
    - `propose_install_passes_the_current_package_and_returns_the_apps_id`: fails if a stale or unpacked draft is proposed.
    - `propose_without_a_hook_reports_not_offered`, for both operations and both faces.
    - `propose_hook_failure_returns_a_fixed_message`: fails if thrown text reaches the result.
    - `scripted_agent_edits_one_prop_through_open_patch_and_diff`: fails if any call carries the whole template.
  - Notes (executed 2026-12-14):
    - Added optional `proposeInstall` and `proposePlacement` hooks to `AuthoringHooks` (`src/preview/authoring.ts`, inherited by `AuthoringConfig` and `AuthoringOptions`) and implemented `authoring.proposeInstall()` and `authoring.proposePlacement(input)` in `src/authoring/index.ts` inside the `exclusive` queue. Kept `/authoring` host-API-free by cloning packages/params with `JSON.parse(JSON.stringify(...))` rather than `structuredClone` (forbidden in host-API-free subpaths by `portability.test.ts`).
    - `proposeInstall` passes a detached copy of `state.packed` (preserving hidden `manifest.meta`) and returns `{ proposalId, package: { id, version, hash } }`, failing closed with `not-offered` when unconfigured, `not-found` when no draft is current, and a fixed `render-failed` message ("proposeInstall hook failed") on hook throw or invalid `proposalId` (1–256 chars, no lone surrogates). `proposePlacement` validates `{ package, slot, params }` (`slot` 1–64 chars of `[A-Za-z0-9._-]+`, `params` JSON, and against `state.packed.manifest.params` via `compileSchema(..., options.urlHosts)` when `package` matches the current draft) before calling the hook, returning `{ proposalId }` or fixed `render-failed` ("proposePlacement hook failed").
    - Registered MCP tools `propose_install` (no `inputSchema`, matching `@modelcontextprotocol/server@2.4.0` docs re-checked via `ctx7`) and `propose_placement` in `src/cli/mcp.ts` with self-contained `outputSchema`s, `{ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }` annotations, and arrival-order queue wrapping.
    - Added unit tests in `src/__tests__/authoring.test.ts`, MCP tests and `src/__tests__/fixtures/mcp-propose.config.ts` in `src/__tests__/cli-mcp.test.ts`, the scripted edit-and-propose loop (`scripted_agent_edits_one_prop_through_open_patch_and_diff`) + `proof/tests/fixtures/mcp-edit.config.ts` in `proof/tests/mcp-agent-loop.test.ts`, and the acceptance edit fixture (`scripts/agent-acceptance/fixtures/edit-template/`, `scripts/agent-acceptance/edit-run.ts`). A fresh agent ran the fixture end-to-end (`open_package` → `patch_template` → `diff_packages` → `propose_install` → `propose_placement`), recorded in `plans/evidence/055-agent-edit-run.md` (`ok: true`, `usedPackDraft: false`, `sentWholeTemplate: false`).
    - Updated `docs/spec.md` §13 (14 authoring operations and 14 MCP tools, `openWorldHint: true` for proposal tools) and §14 rule 2 (clarifying sentence per design §15; §13's authoring-only paragraph and `roadmap.md` Phase 8 were already restated in Task 2), `docs/mcp.md`, `docs/security.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json`, `plans/evidence/049-acceptance-map.json` (updated `AuthoringConfig` spec quote — Task 9 will update the same line when adding `resolvePreviewSource?`), and the pinned 14-tool lists in `cli-mcp`, `mcp-guide`, `mcp-agent-loop` and `examples/demo-host/tests/preview.test.ts`.
    - Verification: `bun run build`, `bun run gen:check`, `bun run typecheck`, `bun run lint`, `bun run format:check`, `bun run demo:test` (158/158 pass), `api-stability` (21/21 including `baseline_0_4_1_matches_the_checkout_through_the_0_5_0_register`), `exports` (24/24), `portability` (20/20), `docs-links`/`docs-spec-structure`/`docs-wording`/`security-guide`, and `acceptance-script` (9/9) all passed. Full `bun run check` passed 3,325 tests (6 skipped) with 15 failures: 1 real (`acceptance_map_covers_every_bullet_of_plans_043_to_049`, fixed in `049-acceptance-map.json` and re-verified 9/9) and 14 Chromium browser cases under load (12 in `src/__tests__/conformance-dom-browser.test.ts` and 2 in `packages/starter/src/__tests__/browser.test.ts`), all 14 of which passed on rerun with unchanged limits (3,340/3,340 passing, 6 skipped, 0 failing). No single unsplit `bun run check` completed without load timeouts.

- [x] Task 6: Give agents a digest by kind and a short index (LF-59)
  - Amended by Task 1 (2026-12-14): follows design `G.1–G.4`. `index` and `kinds` are mutually exclusive (`invalid-document` at `/index`), empty `kinds` is `invalid-document` at `/kinds`, `kinds` emits header + `## Kinds` (+ referenced `## Resources` when `capabilities` is passed) reusing `digestKind` untouched. Starter publishes `./catalog.index.md` and `./catalog.v2.index.md`. `gen:check` budgets: 10,000 (proof index), 12,000 (starter & starter v2 index), 4,000 (3-kind slice).
  - Acceptance Criteria:
    - Functional:
      - `generateDigest(catalog, { kinds })` describes only the named kinds, with the same per-kind text as the whole digest (including `viewState` and referenced resources). An unknown kind throws `LiveframeFailure` with `unknown-component` at `/kinds/<index>`.
      - An index digest (`{ index: true }`) lists every kind in one line each (name, purpose, child rule) with the writing rules, and no per-kind detail. It says how to ask for detail.
      - `liveframe gen --digest` takes `--kinds` and `--index`. The MCP `generated_types` tool and `authoring.generatedTypes` take the same.
      - `gen:check` holds a `--check` drift test for the index (proof, starter and starter v2) and for one by-kind digest, for the proof catalog and the starter.
      - The whole digest is byte-identical to today's when neither option is given.
    - Performance: generation stays linear in the catalog. The budget applies to each form.
    - Code Quality: `digestKind` (`src/sdk/gen.ts:1710-1735`) is reused as it stands. No second description of a kind exists.
    - Security: n/a — generated text from an installed catalog. The digest still describes capabilities only when the caller passes them (`:1337-1348`).
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the SDK and codegen reference.
    - Library Documentation to Check Before Implementation:
      - none; read `src/sdk/gen.ts:1337-1828` and `src/cli/liveframe.ts:231-405`.
    - Documentation Reviewed:
      - Spec §7.2, §14 (the agent-tooling bullet); `plans/evidence/039-agent-ui-design.md`; backlog "Gate a catalog digest built with capabilities and `local` keys" (starter digest measured 23,801 / 24,000 chars and v2 23,992 / 24,000 at `e93eb0e`); `src/__tests__/sdk-digest.test.ts`.
    - Options Considered:
      - Raise the budget — rejected: the request's point is that a product catalog outgrows any one prompt.
      - Truncate over budget — rejected: the 0.4.0 design forbids a cut digest, because an agent cannot tell what is missing.
    - Chosen Approach:
      - An index first and detail on demand, both generated from the same per-kind function.
    - API Notes and Examples:
      ```bash
      liveframe gen catalog.json --digest --index --out catalog.index.md --check
      liveframe gen catalog.json --digest --kinds table,tableRow,tableCell --out table.digest.md
      ```
    - Files to Create/Edit:
      - `src/sdk/gen.ts`: `DigestOptions.kinds`, `DigestOptions.index`.
      - `src/cli/liveframe.ts`, `src/authoring/index.ts`, `src/cli/mcp.ts`: the flags and arguments.
      - `package.json` `gen:check`; `packages/starter/package.json` (`./catalog.index.md`, `./catalog.v2.index.md`); `src/__tests__/fixtures/widgets/catalog.index.md`, `packages/starter/src/catalog.index.md`, `packages/starter/src/catalog.v2.index.md`: generated fixtures.
      - `src/__tests__/sdk-digest.test.ts`, `src/__tests__/sdk-gen.test.ts`: tests below.
      - `docs/sdk.md`, `docs/mcp.md`, `docs/spec.md` §7.2, `docs/adopters-0.5.md`, `CHANGELOG.md`, the registers (core and starter).
  - Test Cases to Write:
    - `digest_by_kind_equals_the_matching_sections_of_the_whole_digest`: fails if the two descriptions drift.
    - `digest_with_an_unknown_kind_fails_at_its_index`.
    - `index_digest_lists_every_kind_once_and_no_props`.
    - `whole_digest_is_byte_identical_without_the_new_options`.
    - `gen:check` rows for both index files.
  - Notes (executed 2026-12-15):
    - Added optional `kinds?: readonly string[]` and `index?: boolean` to `DigestOptions` and `generateDigest` (`src/sdk/gen.ts`), keeping `digestKind` untouched and extracting `digestResources` so `digestCapabilities` is byte-identical while by-kind digests include `## Resources` only for resource kinds (`collection` / `file`) referenced by the selected kinds' `handleForms(props)` or event `carries`. Combining `index` and `kinds` throws `LiveframeFailure` (`invalid-document` at `/index`), empty `kinds` throws `invalid-document` at `/kinds`, and unknown (or slot) kinds throw `unknown-component` at `/kinds/<index>` naming the declared kinds.
    - Wired `--index` and `--kinds <a,b,...>` into `liveframe gen --digest` (`src/cli/liveframe.ts`), and `index` and `kinds` into `authoring.generatedTypes` (`src/authoring/index.ts`) and MCP `generated_types` (`src/cli/mcp.ts`), accepting them only with `module: "digest"`.
    - Added `./catalog.index.md` and `./catalog.v2.index.md` exports to `packages/starter/package.json`, copied them in `packages/starter/build.ts`, and checked both in `packages/starter/archive-smoke.ts`. (`scripts/release/api-surface.ts` tracks only typed exports, so non-typed `.md` subpaths take no entry in `register-0.5.0-starter.json`, matching `./catalog.digest.md`.)
    - Generated fixtures and added `gen:check` drift gates: proof index (`src/__tests__/fixtures/widgets/catalog.index.md`, 7,841 / 10,000 chars), proof 3-kind slice (`src/__tests__/fixtures/widgets/catalog.kinds.md`, 1,494 / 4,000 chars), starter index (`packages/starter/src/catalog.index.md`, 8,066 / 12,000 chars), starter v2 index (`packages/starter/src/catalog.v2.index.md`, 8,261 / 12,000 chars), and starter 3-kind slice (`src/__tests__/fixtures/widgets/starter-table.digest.md`, 1,382 / 4,000 chars).
    - Updated `docs/spec.md` (§7.2 and §13), `docs/sdk.md`, `docs/mcp.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, and `scripts/release/api/register-0.5.0.json` (`DigestOptions` and `createAuthoring`).
    - Verification (split due to heavy host load, load average ~34–53): `bun run build`, `bun run gen:check`, `bun run typecheck`, `bun run lint`, and `bun run format:check` all passed with 0 errors and 0 warnings. All new and touched suites passed (`sdk-digest`, `sdk-gen`, `authoring`, `cli-mcp`, `api-stability` 21/21 including `baseline_0_4_1_matches_the_checkout_through_the_0_5_0_register` and companion packages, `exports` 24/24, `portability` 20/20, `docs-links`, `docs-spec-structure`, `docs-wording`, `mcp-guide`, `migration-guide`). Full `src/`+`packages/` run completed 3,174 pass, 2 skip, 17 host-load timeouts across 224 files; all 17 timed-out cases passed on rerun with unchanged test limits (3,191/3,191 pass, 2 skip, 0 fail). All `proof/` tests (including `conformance-browser.test.ts` 3/3, `mcp-capture.test.ts` 11/11, `preview-attach.test.ts` 2/2, `conformance.test.ts` 19/19, `renderer.test.tsx` 5/5, `styles.test.ts` 8/8, and `live_filter_50_rows_no_round_trip`) passed across the initial run and reruns with 0 real failures. No single unsplit `bun run check` completed within 600s under host load.

- [x] Task 7: Emit a schema form strict structured-output modes accept (LF-59; backlog "Make the template structured-output schema usable in strict modes")
  - Amended by Task 1 (2026-12-14): follows design `S.1–S.3`. Providers are **Anthropic Claude** and **OpenAI** (owner's approval 2026-12-14). No `claude-api` skill is installed; use `find-docs` (`bunx ctx7@latest`) and official provider docs instead. Options are `{ strict?: boolean, depth?: number }` (`1..12`, default `6` elements / `4` templates); non-nullable optional fields encode absence as `null`, optional nullable catalog props encode absence as `{ $absent: true }`, and open maps encode as `{ $entries: [{ key, value }] }`. Normaliser exports are `normalizeStrictElements` and `normalizeStrictTemplate` in `src/sdk/strict.ts`.
  - Amended on execution (2026-12-15, owner-approved in decision `2026-12-14-0908` item 7): live probing of Anthropic Claude Haiku 5.5 (`claude-haiku-5-5`) showed that per-kind discriminated-union unrolling triggers `HTTP 400: "The compiled grammar is too large"` even at `depth=1` (and exceeds Claude's 16 union-typed parameter limit). Switched the strict schema to a cross-provider **flat `nodes` table + uniform `{ $op, args }` expression** form (default `depth: 2` for elements, `depth: 3` for templates; range `1..12`) accepted by both Anthropic Claude and OpenAI Structured Outputs, keeping the same public generator options and normaliser API (`normalizeStrictElements`, `normalizeStrictTemplate`).
  - Acceptance Criteria:
    - Functional:
      - Before any code, the executor looks up the current structured-output rules of Anthropic Claude and OpenAI via `find-docs` and official provider docs (supported keywords, recursion, optional members, union forms, size and depth limits). The rules, their source and the date go into `plans/evidence/055-strict-schema-run.md`. No limit is written from memory.
      - `generateElementsSchema` and `generateTemplateSchema` take `{ strict?: boolean, depth?: number }`. The strict form has no recursive reference, every object member is required, an absent optional member has one explicit encoding (`null` for non-nullable, `{ $absent: true }` for optional nullable props), open maps use `{ $entries }`, and unions use the form the looked-up rules allow.
      - `normalizeStrictElements` and `normalizeStrictTemplate` turn a strict-form document into the ordinary form, and `renderElements` or `validateTemplate` then gives the same result as for the equivalent ordinary document. The install validator stays the authority.
      - A recorded run shows at least one of the two named providers (Anthropic Claude or OpenAI) accepting the strict form for elements and for templates, with the model id, the request and the response status. The generated schema's description names that provider.
      - Each generated strict form has a `--check` drift test in `gen:check`.
      - The existing `--structured-subset` output is unchanged.
    - Performance: schema size grows with depth times kinds. The task records the size at each depth `1..12` for the starter and refuses a depth whose output exceeds the looked-up provider limit (`limit-exceeded` at `/depth`).
    - Code Quality: the strict form is derived from the same per-kind schema functions (`src/sdk/gen.ts:662-740`, `:1191-1334`). `structuredSubset` (`:1148-1183`) is reused for keyword removal.
    - Security: law 2. A schema guides generation and proves nothing. A test feeds a strict-valid but catalog-invalid document through the normaliser and shows the validator still rejects it.
  - Approach:
    - Skills to Use:
      - `find-docs` — current Anthropic Claude and OpenAI structured-output rules and model ids; required before coding.
      - `typescript-advanced-types` — only if the normaliser's types need it.
    - Library Documentation to Check Before Implementation:
      - Anthropic Claude and OpenAI structured-output documentation, looked up via `find-docs` when the task starts. `src/sdk/gen.ts:1147` says the dropped keywords were "checked against the OpenAI and Claude docs" at 0.3.0; treat that as stale.
    - Documentation Reviewed:
      - Backlog "Make the template structured-output schema usable in strict modes" (recursive schema, optional fields, `oneOf` unions; Gemini's subset never checked); `src/sdk/gen.ts:676-685`, `:721` (the elements schema is recursive, uses `oneOf` and requires only `kind`, which confirms the request's inferred claim); `docs/templates.md`; `docs/sdk.md`.
    - Options Considered:
      - Keep telling hosts to use the full schema as a non-strict tool schema — rejected as the only answer: an unconstrained agent can still emit a wrong operator, and Task 12 can now measure the difference.
      - One strict form per provider — rejected unless the looked-up rules conflict: one form checked against one named provider is what the request asks for.
    - Chosen Approach:
      - Unroll recursion to a stated depth, require every member, and normalise before validation.
    - API Notes and Examples:
      ```bash
      liveframe gen catalog.json --elements-schema --strict --depth 6 --out elements.strict.schema.json --check
      ```
    - Files to Create/Edit:
      - `src/sdk/gen.ts`: the strict option on both generators. `src/sdk/strict.ts`: new, the normaliser. `src/sdk/index.ts`: export.
      - `src/cli/liveframe.ts`, `src/authoring/index.ts`, `src/cli/mcp.ts`: `--strict`, `--depth` and the module arguments.
      - `package.json` `gen:check`; strict schema fixtures beside the existing ones under `src/__tests__/fixtures/widgets/`.
      - `src/__tests__/sdk-gen.test.ts`, `src/__tests__/sdk-elements.test.ts`, `src/__tests__/template-document.test.ts`: tests below.
      - `plans/evidence/055-strict-schema-run.md`: the rules and the recorded run. `scripts/agent-eval/strict-check.ts`: the script that regenerates it.
      - `docs/sdk.md`, `docs/templates.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, the register; `plans/backlog.md`: close the entry.
  - Test Cases to Write:
    - `strict_schema_has_no_recursive_reference_and_every_member_required`: fails if a `$ref` cycle or an optional member remains.
    - `strict_document_normalises_to_the_same_tree`: fails if the normaliser changes meaning, including for a nullable prop.
    - `strict_valid_but_catalog_invalid_document_is_still_rejected`.
    - `structured_subset_output_is_unchanged`.
    - `gen:check` rows for the strict elements and template schemas.
  - Notes (executed 2026-12-15):
    - Looked up current OpenAI (`/websites/developers_openai_api`) and Anthropic Claude (`/websites/platform_claude_en`) structured-output rules and model IDs via Context7 before coding, and recorded all rules, limits, failure evidence, starter depth `1..12` measurements, and live verification runs in `plans/evidence/055-strict-schema-run.md` (regenerable via `scripts/agent-eval/strict-check.ts`).
    - Implemented the host-API-free cross-provider strict emitter in `src/sdk/strict-schema.ts` and wired `{ strict?: boolean, depth?: number }` into `generateElementsSchema` and `generateTemplateSchema` (`src/sdk/gen.ts`), reusing `structuredSubset` for keyword stripping and leaving `--structured-subset` output unchanged. The emitted schemas are non-recursive, closed (`additionalProperties: false`), all-required, encode arbitrarily deep trees as a flat `nodes` table (`parent: ""` for root, `parent: "@ComponentName"` for component roots), open maps as `{ $entries: [{ key, value }] }`, and all 45 template operators as uniform `{ $op, args }` calls bounded by `depth` (defaults `2` elements / `3` templates, range `1..12`). Enforces both OpenAI's (5,000 properties, 1,000 enum values, 15,000 single-enum chars, 120,000 total string chars, 10 static nesting levels) and Anthropic Claude's (24 optional params, 16 union-typed params) published limits, throwing `limit-exceeded` at `/depth` (e.g., starter elements at `depth=12`: 17 unions > 16). Schema descriptions name both Anthropic Claude and OpenAI Structured Outputs.
    - Implemented and exported `normalizeStrictElements(input, catalog)` and `normalizeStrictTemplate(input, catalog, { bound? })` in `src/sdk/strict.ts` and `src/sdk/index.ts`, reconstructing nested trees/templates, preserving nullable `null` vs omitted prop distinctions (`hasValue` on intents), refusing malformed parent graphs (missing/duplicate roots, unknown parents, cycles) and `__proto__`/`constructor`/`prototype` keys, and leaving catalog validation to `renderElements` / `renderBound` / `validateTemplate` (law 2).
    - Wired `--strict` and `--depth <n>` into `liveframe gen` (`src/cli/liveframe.ts`), `authoring.generatedTypes` (`src/authoring/index.ts`), and MCP `generated_types` (`src/cli/mcp.ts`). Generated and added `gen:check` drift rows in `package.json` for `elements.strict.schema.json` (8.6 KB), `template.strict.schema.json` (11 KB), and `bound.strict.schema.json` (8.6 KB) under `src/__tests__/fixtures/widgets/`.
    - Live provider verification against Anthropic Claude Haiku 5.5 (`claude-haiku-5-5`) passed 4/4 with HTTP 200 and full Liveframe validation (`renderElements` / `validateTemplate`): `proof.ui@1` elements (`depth=2`, 8,744 B, `req_011Ci36mgfovwnHctfCSBQMK`), `proof.ui@1` template (`depth=3`, 11,586 B, `req_011Ci36mpcnrjgXRgcy4XsQx`), `starter.ui@1` elements (`depth=2`, 9,909 B, `req_011Ci36jdjPcp9oypBJxop12`), and `starter.ui@1` template (`depth=3`, 12,751 B, `req_011Ci36k3cadcdJS6Nyt9Qef`).
    - Updated `decision-logs/2026-12-14-0908-agent-editing-context-and-live-preview-for-0-5-0.md` (item 7 amendment), `plans/backlog.md` (closed the strict structured-output entry), `scripts/release/api/register-0.5.0.json`, `docs/spec.md` (§7.2 and CLI), `docs/sdk.md`, `docs/templates.md`, `docs/mcp.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, `src/__tests__/exports.test.ts`, and added `src/__tests__/sdk-strict.test.ts` (5 tests, 742 assertions).
    - Test names (recorded by Task 13, F6): `structured_subset_output_is_unchanged` was written as `structured_subset_output_is_unchanged_and_strict_options_and_limits_enforced`. Plan 056's acceptance map cites that name.
    - Verification: `bun run build`, `bun run gen:check`, `bun run typecheck`, `bun run lint`, and `bun run format:check` all passed (0 errors, 0 warnings). Targeted suites (`portability` 20/20, `api-stability` 21/21 including `baseline_0_4_1_matches_the_checkout_through_the_0_5_0_register`, `mcp-guide` 1/1, `sdk-strict` 5/5) passed 47/47 (7,029 assertions). Full `bun run check` passed 3,340/3,351 tests across 250 files (6 skip, 482,113 assertions) before the outer `timeout 600s` wrapper sent SIGTERM during `src/__tests__/conformance-dom-browser.test.ts` (closing Playwright's Chromium mid-file for the 11 remaining cases); rerunning `src/__tests__/conformance-dom-browser.test.ts` passed all 43/43 cases (37/43 in the initial 180s window + 6/6 remaining cases in 50s), yielding 3,351/3,351 pass, 6 skip, 0 fail with unchanged test limits.

- [x] Task 8: Check element JSON without rendering a draft (LF-59)
  - Amended by Task 1 (2026-12-14): follows design `C.1–C.3`. An undeclared source is `unknown-name` (aligned with plan 054's decision `2026-12-12-1425`, no `undeclared-source` kind). When `sources` is provided, checks the LF-54 data-bound form via `checkBound` + `validateTemplate` (and `renderBound` when `data` is also provided).
  - Acceptance Criteria:
    - Functional:
      - `authoring.checkElements({ elements, actions?, state?, local?, initialLocal?, navigate?, sources?, data?, strict? })` builds an ephemeral manifest and runs `renderElements` (or, with `sources`, `checkBound` + `validateTemplate` / `renderBound`) under the session's limits. It returns `{ nodes }`, or the errors with pointers into the input.
      - With plan 054's LF-54, it takes declared `sources`, and a source the manifest does not declare is `unknown-name` (matching plan 054).
      - It never changes the current draft, the current render or the intent log. The MCP tool `check_elements` is marked read-only and idempotent.
      - A strict-form document is accepted when `strict: true`, through Task 7's normaliser.
    - Performance: one `renderElements` (or `validateTemplate` / `renderBound`) call. The result never carries the tree, so it is bounded by the error limit.
    - Code Quality: no second validator. The operation is `ephemeralManifest` plus `renderElements` (`src/sdk/elements.ts:239-244`, `:385-423`) or `checkBound` / `renderBound` (`:254-260`, `:321-331`).
    - Security: law 2 and law 4. Actions and sources named by the caller are checked against the session's capabilities. Nothing is resolved or dispatched.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the SDK reference.
    - Library Documentation to Check Before Implementation:
      - none; read `src/sdk/elements.ts:231-438`.
    - Documentation Reviewed:
      - Spec §7.2 (element JSON), §13; `src/authoring/index.ts:268-324` (how `local` is checked for the schema modules); `src/__tests__/elements-bindings.test.ts`.
    - Options Considered:
      - Tell agents to pack a one-node template — rejected: element JSON and templates differ, and the errors would point into the wrong document.
      - Return the tree — rejected: an agent that wants the tree has a host that draws it, and the 256 KiB bound would need a second copy here.
    - Chosen Approach:
      - A status-only check on the existing path.
    - API Notes and Examples:
      ```ts
      await authoring.checkElements({ elements, actions: ["tasks.claim"], local: { type: "object", properties: { q: { type: "string", maxLength: 80 } }, required: [], additionalProperties: false }, initialLocal: {} });
      // { ok: true, value: { nodes: 12 } }
      ```
    - Files to Create/Edit:
      - `src/authoring/index.ts`: `checkElements`. `src/cli/mcp.ts`: `check_elements`.
      - `src/__tests__/authoring.test.ts`, `src/__tests__/cli-mcp.test.ts`: tests below.
      - `docs/mcp.md`, `docs/sdk.md`, `docs/spec.md` §13, `docs/adopters-0.5.md`, `CHANGELOG.md`, the register.
  - Test Cases to Write:
    - `check_elements_returns_errors_with_input_pointers`: fails if a pointer names the tree, not the input.
    - `check_elements_refuses_an_undeclared_action`.
    - `check_elements_leaves_the_draft_and_the_intent_log_untouched`.
    - `check_elements_accepts_a_strict_form_document`.
  - Notes (executed 2026-12-15)
    - Added `CheckElementsInput`, `CheckedElements`, `authoring.checkElements` and the read-only, idempotent MCP tool `check_elements`. Both paths use the session catalog, capabilities, URL rules and limits without running a draft or changing its selection or intent log. Strict input goes through the Task 7 normalizers.
    - Ordinary elements use `renderElements`. Bound checks use `checkBound` and the same validation walk as `validateTemplate`, retaining its guaranteed node count without a second traversal. Sample data enables `renderBound` and the expanded count. Bound errors omit the template wrapper. Corrected the example to pair `local` with `initialLocal`.
    - Updated spec §13, SDK and MCP guides, adopter notes, changelog, release register and the pinned fifteen-tool lists. All five Task 8 cases passed. After earlier browser and worker timeouts, the final `bun run check` passed with unchanged test limits (3,356 pass, 6 skip, 0 fail, 482,186 assertions across 250 files).

- [x] Task 9: Preview a draft against live data, read-only (LF-61)
  - Amended by Task 1 (2026-12-14): follows design `L.1–L.5` and decision `2026-12-14-0908` (spec §13 restated; no second decision log needed). `resolvePreviewSource` returns `Promise<unknown>` validated via `validateJson`, lone-surrogate check and `compileSchema(capability.result)` at `/data/<alias>`; invalid data fails closed with typed errors and never reaches the widget; a throw returns a fixed `render-failed` at `/data/<alias>`. Combining `live: true` with `outcomes: true` is `invalid-document` at `/outcomes`. Absent hook returns `not-offered` at `/live`. `capturePreview({ live: true })` forwards through `boundSession` so existing `<Preview>` pages work unchanged.
  - Acceptance Criteria:
    - Functional:
      - `AuthoringOptions`, `AuthoringConfig` and `createPreview` take an optional `resolvePreviewSource`. A render with `live: true` computes the draft's source calls with `bindSources` from the scenario's params, state and context, calls the hook once per call, and renders with the results in place of the scenario's `data`.
      - Each result is validated against the capability's result schema before the widget sees it. A result that fails validation returns typed errors at `/data/<alias>` and never reaches the widget; a hook throw returns a fixed `render-failed` at `/data/<alias>`.
      - No action can dispatch from a preview session, live or not. An action intent is checked and logged as today (`src/preview/session.ts:141-160`) and the hook is never called for it.
      - Without the hook, a live render or live capture reports `not-offered` at `/live`. Fixture renders are unchanged.
      - `docs/security.md` says that live data reaches the agent through the tree and the capture, so the hook is where the app decides what this agent may read.
    - Performance: one hook call per bound source per render. No call on a fixture render.
    - Code Quality: the session's `run` (`src/preview/session.ts:92-115`) gains live source resolution when `selected.live` is true. Source binding and result validation reuse `bindSources` (`src/formats/manifest.ts:427-470`) and the host pipeline's schema/surrogate checks; nothing is copied.
    - Security: law 4. The hook has no dispatch counterpart, and the config type cannot express one. The library passes no credentials: "as the viewer" is the app's choice inside the hook. A test proves a live session with an action intent calls no dispatcher and the hook only for sources.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — preview and host-pipeline references.
    - Library Documentation to Check Before Implementation:
      - none; read `src/host/render.ts` source resolution as it stands after plan 045.
    - Documentation Reviewed:
      - Spec §7.5 and §13 (`docs/spec.md:2196`, restated per Task 1); roadmap Phase 8 Scope; `plans/liveframe-evaluation.md` Tier D item 11; `docs/preview.md`.
    - Options Considered:
      - Let the agent paste live rows into a scenario — rejected: the data passes through the model and goes stale, which is the problem.
      - Reuse the host's `resolve` wiring — rejected: that wiring also dispatches, and a preview must not be able to.
    - Chosen Approach:
      - One read-only hook, validated results, actions still logged only.
    - API Notes and Examples:
      ```ts
      createAuthoring({ catalog, capabilities, runner, resolvePreviewSource: ({ source, params }) => readOnly.resolve(source, params, reviewer) });
      await authoring.renderScenarios({ scenario: "default", live: true });
      ```
    - Files to Create/Edit:
      - `src/preview/session.ts`, `src/preview/authoring.ts`, `src/authoring/index.ts`: the hook and the `live` option.
      - `src/cli/mcp.ts`: `live` on `render_scenarios` and `capture_preview`.
      - `src/__tests__/preview-session.test.ts`, `src/__tests__/authoring.test.ts`, `src/__tests__/cli-mcp.test.ts`: tests below.
      - `docs/spec.md` §7.5 and §13, `docs/preview.md`, `docs/mcp.md`, `docs/security.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, the register.
  - Test Cases to Write:
    - `live_render_draws_the_hooks_data_not_the_fixture`: fails if the scenario's `data` is used.
    - `live_result_that_fails_its_schema_is_a_failed_outcome`: fails if unvalidated data reaches the widget.
    - `no_action_dispatches_from_a_live_preview_session`: a spy dispatcher and the hook's call log; fails if either sees the action.
    - `live_render_without_the_hook_reports_not_offered`.
  - Notes (executed 2026-12-16)
    - Preview sessions, in-process authoring, and MCP accept `live: true` through the optional host `resolvePreviewSource` hook. The session binds calls from effective inputs and checks JSON, Unicode, and the capability result schema before invoking the runner. State changes rebind live sources. Actions validate and log without dispatch or source reads.
    - Live capture forwards the mode through the existing preview binding and clears it on success or failure. The MCP tools that can resolve live sources advertise `openWorldHint: true`. Updated spec §7.5 and §13, the preview, MCP and security guides, adopter notes, changelog, and API register.
    - Test names (recorded by Task 13, F6): `live_render_draws_the_hooks_data_not_the_fixture` and `no_action_dispatches_from_a_live_preview_session` were written as one test, `live_render_draws_the_hooks_data_and_rebinds_only_for_state_changes` (it holds a dispatch spy and the hook's call log). `live_result_that_fails_its_schema_is_a_failed_outcome` was written as `live_results_fail_closed_before_the_runner`. The MCP case is `mcp_live_preview_accepts_the_flag_and_reports_typed_errors`. Plan 056's acceptance map cites these names.
    - The five LF-61 regression tests passed. The final `bun run check` passed with unchanged per-test limits after earlier host timeouts (3,361 pass, 6 skip, 0 fail, 482,247 assertions across 250 files).

- [x] Task 10: Capture an overlay that is open inside a preview cell (backlog "Capture overlays that are open inside a preview cell")
  - Amended by Task 1 (2026-12-14): follows design `V.1–V.3`. `local` lives on capture options (`capturePreview`, `capture`, `<Preview local>`, URL param ≤ 16 KiB), not on stored `Scenario` records. `<Surface>`, `/dom` and `SurfaceCore` gain an optional validated `initialLocal` override. Each cell `<section data-lf-cell>` already wraps its own `<Surface>` with its own `[data-lf-portal]`; adding `position: relative; transform: translate(0); isolation: isolate` on the cell stage keeps `position: fixed` overlays inside their cell.
  - Acceptance Criteria:
    - Functional:
      - A cell's overlays stay contained inside that cell's own containing block and `[data-lf-portal]` container, and the capture's screenshot, accessibility snapshot and layout include an open overlay even if it extends past the cell box.
      - A capture may name initial `local` state for its cells, validated against the draft manifest's `local` schema (`invalid-prop` at `/local` or `/local/<key>` before any cell is captured; `limit-exceeded` over 16 KiB), so an overlay whose visibility is bound to local state is open when the cell is ready. Overlays driven by widget state already open through a scenario's `state`.
      - A draft gains no authority: the value is browser-local state and reaches no host.
      - An overlay that only a primitive's own component state opens stays out of scope, and `docs/preview.md` says so.
    - Performance: no added work for a capture that names no local state. Capture stays within its cell bound.
    - Code Quality: each cell reuses `<Surface>`'s own `[data-lf-portal]` (`src/react/renderer.tsx:599-603`) and adds optional validated `initialLocal` on `SurfaceCore` / `<Surface>` / `/dom`. `CaptureSession` (`src/preview/capture/index.ts:55-69`) changes only if the union of cell and portal boxes cannot be captured through the existing handle.
    - Security: law 4 and law 1. The local value is validated like any local write and cannot name an action or run code. A value that fails the schema is `invalid-prop` before any cell is captured.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — renderer and preview references.
      - `find-docs` — Playwright's locator screenshot and clipping behaviour for content outside an element's box.
    - Library Documentation to Check Before Implementation:
      - Playwright at the peer floor `^1.49.0` and the installed `^1.64.1`: `locator.screenshot`, `page.screenshot({ clip })` and `locator.ariaSnapshot`. Look it up with `bunx ctx7@latest` when the task starts and record the version and calls here.
    - Documentation Reviewed:
      - On 2026-12-16 ran `bunx ctx7@latest library Playwright`, then `bunx ctx7@latest docs /microsoft/playwright/v1.49.1` (closest indexed version to peer floor 1.49.0) and `bunx ctx7@latest docs /microsoft/playwright/v1.64.1` (installed). Looked up `locator.screenshot()`, `page.screenshot({ fullPage: true, clip })` and `locator.ariaSnapshot()`. The locator screenshot clips to its element. The accessibility snapshot includes descendants. Verified the page clip in Chromium on 1.64.1.
      - Spec §7.5 (`docs/spec.md:1215`), §11 (scoped overlay container); `src/preview/react/preview.tsx:133-176` (`data-lf-ready`, `data-lf-cell`); `src/preview/capture/playwright.ts:42-130`; `src/react/renderer.tsx:571-603`; `docs/renderer.md` (overlays); plan 048's LF-50 overlay helpers (`src/dom/overlay.ts:106`).
    - Options Considered:
      - A scripted click before capture — rejected: it makes capture depend on each primitive's pointer behaviour and gives a draft a step that runs.
      - A scenario field for local state — rejected by Task 1 decision (`2026-12-14-0908`): avoids changing `liveframe-package/1` for a capture-only need.
    - Chosen Approach:
      - Contain overlays inside each cell, capture the union box if needed, and open `local`-bound overlays via validated capture-time `local`.
    - API Notes and Examples:
      ```ts
      await authoring.capturePreview({ scenarios: ["default"], widths: [360], local: { menuOpen: true } });
      ```
    - Files to Create/Edit:
      - `src/surface/core.ts`, `src/react/renderer.tsx`, `src/dom/index.ts`: optional validated `initialLocal` override.
      - `src/preview/react/preview.tsx`: per-cell containing block (`position: relative; transform: translate(0); isolation: isolate`) and `local` prop / URL param.
      - `src/preview/capture/index.ts`, `src/preview/capture/playwright.ts`: pass `local`, capture open portal union box (tentative — depends on the Playwright lookup).
      - `src/authoring/index.ts`, `src/cli/mcp.ts`, `src/cli/capture.ts`: the `local` argument.
      - `proof/tests/preview-capture.test.ts`, `src/__tests__/preview-capture.test.ts`, `src/__tests__/preview-react.test.tsx`: tests below.
      - `docs/preview.md`, `docs/mcp.md`, `docs/spec.md` §7.5, `docs/adopters-0.5.md`, `CHANGELOG.md`, the register; `plans/backlog.md`: close the entry.
  - Test Cases to Write:
    - `capture_includes_an_overlay_opened_by_local_state`: the accessibility snapshot names the dialog; fails if the portal sits outside the captured box.
    - `capture_local_value_off_the_schema_is_refused_before_any_cell`.
    - `capture_without_local_is_byte_identical_in_its_index`.
    - `two_cells_never_share_an_overlay_container`.
  - Notes (executed 2026-12-16)
    - Added validated `initialLocal` to the surface core, React and DOM. Preview, capture, authoring, MCP and CLI accept `local`. Authoring rejects invalid or oversized input before binding a page. Capture uses a URL fragment to keep local values out of HTTP requests. Uncontrolled previews also accept a query parameter. Stored scenarios and `CaptureSession` are unchanged.
    - Each cell contains its fixed overlays. Playwright hides neighboring cells while capturing the union of the cell and its visible portal content. Chromium verified a 500 px PNG for a 360 px cell, a named dialog in the accessibility snapshot and an overflowing text node in layout. Primitive-private state remains outside capture scope.
    - Updated spec §7.5, preview and MCP guides, adopter notes, changelog and API register. Closed the backlog entry. All four task regressions passed. Final `bun run check` passed with 3,367 tests, 6 skips, 0 failures and 482,341 assertions across 250 files.

- [x] Task 11: Build the agent evaluation harness (LF-60)
  - Amended by Task 1 (2026-12-14): follows design `E.1`. Zero new `devDependencies`: `adapters/anthropic.ts` and `adapters/openai.ts` use Bun's built-in `fetch` (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY` from `process.env`). No `claude-api` skill is installed; look up current Anthropic Claude and OpenAI API references and model ids via `find-docs` before writing adapters. Turn limit default 4, max response 256 KiB; TSX tasks require isolated `quickjsRunner()`.
  - Acceptance Criteria:
    - Functional:
      - `scripts/agent-eval/tasks/` holds a task set: surfaces at three sizes for each of the three authoring paths (element JSON, template, TSX), nine tasks at least. Each task has a brief, the context the agent is given (digest or index, schema, generated types), and structural assertions on the result, so a valid but empty answer fails.
      - `scripts/agent-eval/run.ts` drives one task through a model adapter: send the brief, check the answer with the library (`checkElements`, or `packDraft` and `renderScenarios`), return the errors as the next turn, and stop at success or a turn limit (default 4, 256 KiB max response).
      - The report gives, per path and size: first-pass validity, repair turns, input and output tokens, and errors by kind. It is written as JSON (`version: 1`) and as Markdown.
      - TSX drafts run only under an isolated runner (`quickjsRunner()`), because the author is a model.
      - `bun run check` runs the harness with a scripted adapter and no network. A real run needs keys from the environment and is never started by `bun run check` or CI.
      - Before writing an adapter, the executor looks up Anthropic Claude and OpenAI current APIs, model ids and structured-output rules via `find-docs` and official docs. No model id or limit is written from memory.
    - Performance: n/a for the library. The scripted run adds under two seconds to `bun run check`, with no wall-clock assertion.
    - Code Quality: one `ModelAdapter` interface with two readonly fields (`id`, `family`) and one method (`complete`). The harness lives in `scripts/`, is not published and is not imported by `src/`. Adapters use Bun's built-in `fetch` with zero new `devDependencies`.
    - Security: keys are read from the environment and never written to a report, a transcript or a log. Transcripts are local-only under `/evidence/agent-eval/`. Model output is untrusted input: it reaches the library only through the validating operations.
  - Approach:
    - Skills to Use:
      - `find-docs` — required before any adapter code: current Anthropic Claude Messages API and OpenAI API model ids, structured outputs and token usage fields.
      - `liveframe-execution` — the authoring reference.
    - Library Documentation to Check Before Implementation:
      - Anthropic Claude and OpenAI API references, looked up via `find-docs` when the task starts and recorded in `scripts/agent-eval/README.md` with the date.
    - Documentation Reviewed:
      - `plans/evidence/039-agent-acceptance.md:70-73` (one model family, a subagent of the authoring session); `plans/evidence/040-agent-acceptance.md` (one run per path); `scripts/agent-acceptance/digest-run.ts`, `mcp-session.ts`; plan 043's LF-26 (explicit runner).
    - Options Considered:
      - Extend the manual acceptance run — rejected: one hand-run transcript gives no rate and cannot be repeated per release.
      - Ship the harness in the package — rejected: spec §14 excludes agent tooling beyond the listed surfaces, and a model adapter would bring provider dependencies.
      - Judge answers with a second model — rejected: structural assertions are deterministic and cost nothing.
    - Chosen Approach:
      - A small repository tool: tasks as data, one loop, one adapter interface, deterministic checks, `fetch`-based adapters.
    - API Notes and Examples:
      ```ts
      type ModelAdapter = {
        readonly id: string; readonly family: string;
        complete(turns: readonly Turn[], options: { schema?: Json }): Promise<{ text: string; usage: { input: number; output: number } }>;
      };
      ```
    - Files to Create/Edit:
      - `scripts/agent-eval/run.ts`, `report.ts`, `adapters/scripted.ts`, `adapters/anthropic.ts`, `adapters/openai.ts`, `tasks/*.json`, `README.md`: new.
      - `src/__tests__/agent-eval.test.ts`: the scripted run.
      - `package.json`: an `eval:agents` script (no new `devDependencies`).
      - `.gitignore`: confirm `/evidence/` covers the transcripts (confirmed in Task 1: line 6).
  - Test Cases to Write:
    - `scripted_adapter_run_reports_first_pass_validity_and_repair_turns`: fails if a repaired answer counts as first-pass.
    - `valid_but_empty_answer_fails_its_structural_assertions`.
    - `report_never_contains_an_environment_key`.
    - `tsx_task_refuses_a_runner_that_is_not_isolated`.
  - Notes (executed 2026-12-16)
    - Added `scripts/agent-eval/`: `run.ts`, `report.ts`, `adapters/{scripted,anthropic,openai}.ts`, nine `tasks/*.json` and `README.md`. The nine tasks cover `elements`, `template` and `tsx` at `small`, `medium` and `large`, against the starter catalog and the demo host's capabilities. Each task's context is built with `generatedTypes`: the index, the full digest, a per-kind digest, the schemas or `ui.gen.ts`. Assertions use exact `kinds` counts, `minNodes`, texts and actions, so a valid but empty answer fails.
    - One addition beyond the listed files: `references/<task>.txt` holds a reference answer per task. Only the offline `scripted` adapter reads these files. They prove every task can be solved, and `bun run eval:agents -- --adapters scripted` runs them through the whole loop.
    - The loop checks element JSON with `checkElements`, then draws it once more with `renderElements` to read the tree. It checks templates and TSX with `packDraft` and `renderScenarios`. It returns at most 20 errors as the next turn, and it stops at success or 4 turns. An answer over 256 KiB counts as a failed turn. An adapter failure counts as `adapter-failed` and its message is not recorded. `--mode strict|both` sends Task 7's strict schema as the structured-output format and normalizes the answer. TSX runs only in ordinary mode.
    - Isolation: TSX tasks accept only a runner created by `isolatedRunner()` (`quickjsRunner()`, tracked in a `WeakSet`). They throw before the model is asked. Element JSON and template tasks run no author code and accept any runner.
    - Report: JSON `version: 1` with `date`, `commit`, `command`, `models`, rows by `(family, model, path, size, mode)` and per-task results, plus a Markdown table. Defaults: `evidence/agent-eval/report.json`, with transcripts beside it under the git-ignored `/evidence/`.
    - Docs looked up 2026-12-16 with `bunx ctx7@latest` (`/websites/platform_claude_en_api`, `/websites/developers_openai_api`) and recorded in the README. Anthropic: `/v1/messages` with `output_config.format` json_schema. OpenAI: `/v1/responses` with `text.format` json_schema and `strict: true`. Both report usage as `usage.input_tokens` and `usage.output_tokens`. The adapters use Bun's `fetch`, and no `devDependencies` were added. No model id is hard-coded: every real run must name one with `--anthropic-model` / `--openai-model` (or `ANTHROPIC_MODEL` / `OPENAI_MODEL`). Task 12 confirms the current ids.
    - For Task 12: `compare.ts` reads `report.ts`'s `Report`. Rows are keyed by `(family, path, size, mode)`, and a row also carries `model`. The scripted reference run takes about 0.5 s, and the test file takes about 1.2 s warm.
    - `package.json` has the new `eval:agents` script. This is repository tooling, not a published declaration, so it needs no register, CHANGELOG or adopter-notes entry.
    - Verification: the four task tests pass (`src/__tests__/agent-eval.test.ts`). `bun run eval:agents -- --adapters scripted` gives 9/9 first-pass valid. In `bun run check`, build, gen:check, typecheck, lint and format passed. The test run had 3,365 pass, 6 skip and 6 fail, all six in `conformance-dom-browser.test.ts` with Chromium's "Target page, context or browser has been closed" (the host flake from Task 1). Rerun alone, that file passed 42/43 and then 43/43.

- [x] Task 12: Record a run on two model families and wire the report into release evidence (LF-60)
  - Amended by Task 1 (2026-12-14): follows design `E.2`. Model families are **Anthropic Claude** and **OpenAI** (owner's approval 2026-12-14). Uses `find-docs` (no `claude-api` skill installed).
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/055-agent-eval.md` and `plans/evidence/055-agent-eval.json` record one full run on Anthropic Claude and OpenAI, with each model id, the date, the commit and the command that regenerates it.
      - The run compares, for element JSON and templates, the ordinary schema against Task 7's strict form where the provider accepts it.
      - `scripts/agent-eval/compare.ts` compares a report with the previous release's and lists every path and size whose first-pass validity fell. The release readiness review of plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md) includes that list.
      - `docs/adopters-0.5.md` publishes the rates and says what they do and do not show: the task set, the models and the date.
    - Performance: n/a — an operator run.
    - Code Quality: the JSON report has a `version: 1` field, so a later release can read an earlier one.
    - Security: the evidence holds no key and no transcript. Briefs and fixtures hold no adopter data.
  - Approach:
    - Skills to Use:
      - `find-docs` — confirm current Anthropic Claude and OpenAI model ids and usage accounting for the run.
      - `verify-and-stop` — record what ran; do not tune tasks to raise a rate.
    - Library Documentation to Check Before Implementation:
      - none beyond Task 11's lookups.
    - Documentation Reviewed:
      - `scripts/release/acceptance.ts`; `plans/evidence/040-release-readiness-review.md`; plan 056's readiness task.
    - Options Considered:
      - Gate the release on a threshold — rejected for the first run: there is no baseline, so the first report is the baseline and a fall is reported to the owner.
      - Run in CI on every push — rejected: cost, keys in CI and model drift would make `bun run check` fail for reasons outside the tree.
    - Chosen Approach:
      - One recorded operator run per release, compared with the last.
    - API Notes and Examples:
      ```bash
      bun --conditions liveframe:source scripts/agent-eval/run.ts --adapters anthropic,openai --out plans/evidence/055-agent-eval.json
      bun scripts/agent-eval/compare.ts plans/evidence/055-agent-eval.json <next-release-report>.json
      ```
    - Files to Create/Edit:
      - `plans/evidence/055-agent-eval.md`, `plans/evidence/055-agent-eval.json`: new.
      - `scripts/agent-eval/compare.ts`: new. `src/__tests__/agent-eval.test.ts`: the comparison case.
      - `docs/adopters-0.5.md`, `docs/demo-agent.md`: the published rates and how to rerun.
  - Test Cases to Write:
    - `compare_lists_a_fall_in_first_pass_validity`: two fixture reports; fails if a fall is missed or a rise is listed.
    - `report_version_field_is_required`.
  - Notes (executed 2026-12-16)
    - Added `scripts/agent-eval/compare.ts`. It matches rows by `(family, path, size, mode)` without the model id, so a newer model of the same family is still compared. It lists every row whose first-pass validity rate fell, lists rows found in only one report separately so a dropped row cannot hide a fall, and refuses a report without `version: 1` (`readReport`). Plan 056 Task 7 already names `compare.ts` and `055-agent-eval.md`, so it needs no amendment.
    - Owner's direction (2026-12-16): run through the installed Claude Code and Codex CLIs rather than API keys. Added `scripts/agent-eval/adapters/cli.ts` (`claude-cli`, `codex-cli`), beyond the listed files. `claude -p` runs with its system prompt replaced, no tools, no settings, no MCP servers and no session persistence, and a schema goes to `--json-schema`. `codex exec` runs read-only and ephemeral with `--output-schema`, and a call that runs a command fails the turn. Both run in an empty temporary directory, so the reference answers in the repository are out of reach, and both are stateless: the turns so far are written into one prompt. No key passes through the harness. The fetch adapters of Task 11 are unchanged.
    - Models chosen by the owner: `claude-haiku-5-5` and `gpt-6-luna` (id from Codex's model list). A first attempt with `claude-opus-5-5` and `gpt-6.3-astra` was stopped at the owner's request before it wrote anything.
    - A finding fixed in the harness: the first Haiku and Luna run crashed, because `normalizeStrictTemplate` throws `LiveframeFailure` on a malformed strict template and `checkAnswer` did not catch it, so every result was lost. A malformed strict answer is now the model's rejected turn. The regression test is `malformed_strict_template_is_a_rejected_turn_not_a_crash`. It fails without the fix.
    - Recorded `plans/evidence/055-agent-eval.json` and `.md` with `bun run eval:agents -- --adapters claude-cli,codex-cli --anthropic-model claude-haiku-5-5 --openai-model gpt-6-luna --mode both --out plans/evidence/055-agent-eval.json`. First pass and final valid: Haiku 5/9 and 8/9 ordinary, 3/6 and 6/6 strict; Luna 4/9 and 6/9 ordinary, 3/6 and 4/6 strict. Both providers accepted the strict schemas on every call. The evidence holds no key, prompt, answer or transcript, and a scan for key patterns found none. The `.md` adds a "What this run shows and does not show" section.
    - Findings for Task 13: (1) a TSX widget that throws reaches the model only as `render-failed` "Widget threw TypeError". Luna imported names the SDK does not export and could not repair from that message. (2) Template `large` never passed first time on either family. (3) Codex's token counts include about 16k input tokens of its own prompt per call.
    - Published the rates and their limits in `docs/adopters-0.5.md` (an LF-60 row, and the "LF-57 and LF-60 scheduled" row under Not delivered removed now that both have rows) and in `docs/demo-agent.md` § Measure agent authoring. Updated `scripts/agent-eval/README.md`.
    - Verification: `src/__tests__/agent-eval.test.ts` passes 7/7. In `bun run check` on a heavily loaded host (other jobs were running), build, gen:check, typecheck, lint and format passed. Tests: 3,370 pass, 6 skip, 4 fail, in `conformance-dom-browser`, `conformance-renderer-browser`, `cli-mcp` and `proof/tests/mcp-capture`. Rerun alone: `conformance-dom-browser` 43/43, `cli-mcp` 102/102, `mcp-capture` 11/11 (after one loaded rerun failed 4). `conformance-renderer-browser` failed 5 of 55 tests across reruns, a different set each time, all with Chromium's "Target page, context or browser has been closed" (the host flake Task 11 recorded). This task changes none of the code those files exercise.

- [x] Task 12a: Execute impact findings F1, F2, F4, F6 and F8 (owner's approval 2026-12-17; F8 found by Task 13's verification)
  - Acceptance Criteria:
    - Functional:
      - F1: spec §13's `createAuthoring` and MCP `AuthoringConfig` lists name `resolvePreviewSource?`, `renderScenarios` names `live?`, and `capturePreview` names `local?` and `live?`. The README and the skill references count fifteen operations and tools and name the new modules. `docs/renderer.md` documents `initialLocal` and the `invalid-local` event. The 0.5.0 security audit and the security checklist cover `open`, patches and element checks, strict schemas, live preview, capture-time local state and proposals. The CHANGELOG summary names LF-60.
      - F2: the evaluation harness feeds each error's `expected` and `debug` back to the model with `kind`, `pointer` and `message`, and the report still counts errors by kind only.
      - F4: `open_package` and `diff_packages` advertise `openWorldHint: true`, and spec §13 and `docs/mcp.md` say why.
      - F6: Task 7's and Task 9's notes name the tests as written, and `surface-core.test.ts`'s one non-`snake_case` test is renamed.
      - F8: `bun run release:gate` passes: the archive gate's MCP step expects the fifteen tools.
    - Performance: n/a — docs, a hint and repository tooling.
    - Code Quality: no library behaviour changes beyond two annotation values.
    - Security: F2's `debug` text is the model's own widget's exception; it goes only to the next turn and the local transcript, never to the report (`feedback_carries_expected_and_debug_but_the_report_does_not`).
  - Approach:
    - Skills to Use:
      - `liveframe-execution`; `karpathy-guidelines` — surgical edits.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `plans/evidence/055-impact-analysis.md`.
    - Options Considered:
      - Re-record the evaluation after F2 — declined by the owner: plan 056's run is the next recorded one.
    - Chosen Approach:
      - The edits the findings name, and nothing else.
    - API Notes and Examples:
      - none.
    - Files to Create/Edit:
      - `docs/spec.md`, `README.md`, `.agents/skills/liveframe-execution/references/architecture.md` and `preview.md`, `docs/renderer.md`, `docs/security.md`, `docs/security-checklist.md`, `docs/mcp.md`, `CHANGELOG.md`, `plans/evidence/049-acceptance-map.json` (its quote of the `AuthoringConfig` list).
      - `scripts/agent-eval/run.ts`, `scripts/agent-eval/README.md`, `plans/evidence/055-agent-eval.md`, `src/__tests__/agent-eval.test.ts`.
      - `src/cli/mcp.ts`, `src/__tests__/cli-mcp.test.ts`; `src/__tests__/surface-core.test.ts`; this plan's Task 7 and Task 9 notes.
      - `scripts/release/fixtures/step4-mcp.ts` (F8).
  - Test Cases to Write:
    - `feedback_carries_expected_and_debug_but_the_report_does_not`: fails on the old harness (checked).
  - Notes (executed 2026-12-17):
    - F1: as listed. The 049 acceptance map quoted the MCP `AuthoringConfig` list and was updated to the new wording.
    - F2: `Problem` gains optional `expected` and `debug`, copied from each `LiveframeError` when present. `055-agent-eval.md` now says its run fed back neither, so its repair rates are a lower bound, and the README says what the next turn carries.
    - F4: `tools_carry_approved_annotations` pins the two new values. The CHANGELOG's LF-57 open line names them.
    - F6: `initial_local_overrides_valid_keys_and_drops_invalid_values_without_an_intent`.
    - F8: found when Task 13 ran the plan's verification. `bun run check` does not run the archive gate, so Tasks 2–8 each added MCP tools without `scripts/release/fixtures/step4-mcp.ts` failing. It now lists all fifteen.
    - Verification: `agent-eval` 8/8, `tools_carry_approved_annotations`, the renamed surface-core test, and `security-guide`, `docs-wording`, `docs-links`, `docs-spec-structure`, `acceptance-script`, `api-stability` and `migration-guide` (59/59) pass. Biome is clean on the changed files. The full `bun run check`, `demo:test`, `guide:test`, the scripted evaluation and `release:gate` are recorded under Task 13.

- [x] Task 13: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional: `plans/evidence/055-impact-analysis.md` records each of the twelve impact areas, or `None — <reason>`. Findings go to the owner in one table with a recommended disposition. `execute` findings become tasks above this one; `backlog` findings go to `plans/backlog.md` and Further Actions.
    - Performance: the sweep lists the `bench/template.bench.ts`, `bench/stream-elements.bench.ts` and `bench/host.bench.ts` rows before and after, and the digest and strict-schema sizes for the starter.
    - Code Quality: the sweep checks that every register entry has a CHANGELOG line and an adopter-notes row, that each LF acceptance bullet maps to a passing test or a recorded run, and that both closed backlog entries are closed.
    - Security: the sweep states, per new operation and hook, the law it touches and the test that holds it. It confirms spec §13 and §14 describe what shipped, and that no tool installs, places, approves or dispatches.
  - Approach:
    - Skills to Use:
      - `create-plan` — "Final task: impact analysis".
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `.agents/skills/create-plan/references/liveframe.md` §5; Task 1's design and decision.
    - Options Considered:
      - none beyond the standard sweep.
    - Chosen Approach:
      - One sweep after Task 12, including the MCP guide test, the demo host and the skill reference for authoring.
    - API Notes and Examples:
      ```bash
      bun run check && bun run bench && bun run demo:test && bun run guide:test
      ```
    - Files to Create/Edit:
      - `plans/evidence/055-impact-analysis.md`; `plans/backlog.md`; `roadmap.md` §3; this plan's Compromises Made and Further Actions.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-12-16 to 2026-12-17):
    - Sweep: [`plans/evidence/055-impact-analysis.md`](evidence/055-impact-analysis.md), from `e93eb0e` (plan 054 end) to `6bdadec` (Task 12). It covers the twelve areas, the laws per addition, the code-quality checks and the before and after rows. The checks: each of the 36 register entries has a CHANGELOG line and an adopter-notes row, each LF-57, LF-59, LF-60 and LF-61 acceptance bullet maps to a test or a recorded run, and both closed backlog entries carry their closing line. Spec §13 and §14 describe what shipped, apart from F1's signature gaps. No tool installs, places, approves or dispatches.
    - Findings F1–F8. The owner's dispositions (2026-12-17): F1, F2, F4 and F6 executed in Task 12a; F3 and F5 to the backlog at P3. F7 (host rows 1.4–2.1× in interleaved runs) is closed: `bench/ab.ts` reads 0.99–1.05 with every interval including 1, so it is a checkout difference. F8 (the archive gate's stale MCP tool list) was found by this task's verification and executed in Task 12a as a prerequisite.
    - Sizes: the starter index is 7,984 characters (v2 8,179) against the 23,801 / 23,992 whole digest. The strict elements schema is 11,219 bytes at the default depth 2, refused at depth 12. The strict template schema is 14,122 bytes at the default depth 3.
    - Verification: recorded in the analysis's Verification section. `bun run check` had one load failure, which plan 053 also saw under load, and it passes alone (47/47). `demo:test` and `guide:test` pass. The scripted evaluation gives 9/9 on rerun. `release:gate` passes after F8.

## Verification (whole plan)

- `bun run check`
- `bun run gen:check`
- `bun test --conditions liveframe:source ./src/__tests__/authoring.test.ts ./src/__tests__/authoring-diff.test.ts ./src/__tests__/cli-mcp.test.ts ./src/__tests__/template-patch.test.ts ./src/__tests__/sdk-digest.test.ts ./src/__tests__/sdk-gen.test.ts ./src/__tests__/preview-session.test.ts ./src/__tests__/preview-capture.test.ts ./src/__tests__/agent-eval.test.ts`
- `bun test --conditions liveframe:source ./proof/tests/mcp-agent-loop.test.ts ./proof/tests/mcp-capture.test.ts ./proof/tests/preview-capture.test.ts`
- `bun run eval:agents -- --adapters scripted`
- `bun run bench`
- `bun run demo:test` and `bun run guide:test`
- `bun run release:gate`

## Compromises Made

- **The strict schema is a flat node table, not a per-kind union.** Task 7 found that per-kind unions exceed Claude's grammar size and its 16 union-typed parameters even at depth 1, so the owner approved a cross-provider form whose `kind`, prop names, variants and operators are enums but whose props share one shape. A node can omit a prop its kind requires, and the install validator catches it. In Task 12's run `missing-key` was the main strict error for element JSON (backlog "Constrain each kind's required props in the strict structured-output schema", P3).
- **The first recorded evaluation is a lower bound on repair.** Task 12's harness fed back no `expected` and no `debug` text (impact F2, fixed in Task 12a). The owner chose not to re-record now, so plan 056's run is the first with the fuller feedback, and a rise against this baseline is partly the harness.
- **The evaluation ran through the Claude Code and Codex CLIs, not the provider APIs** (owner's direction, Task 12). Input tokens include each CLI's own prompt (about 16k per Codex call), so tokens compare only between runs of the same adapter. The `fetch` adapters of Task 11 are built but have no recorded run.
- **Verification ran on a loaded host.** Tasks 2–9 and 12 split `bun run check` under owner-approved exceptions, rerunning the browser and timeout failures alone with unchanged limits. Task 13's full run had one load failure (`select_all_over_a_handle_sends_one_small_selection`, recorded under load by plan 053 too), which passes alone. Task 13's benches ran at load 3–16, and the host stage's A/B is inconclusive at the 2% threshold, with every interval including 1 (impact F7).
- **The demo host shows none of the hooks** (impact F5, backlog P3), so `docs/demo-agent.md` cannot walk the edit loop on a running host. `plans/evidence/055-agent-edit-run.md` and `proof/tests/fixtures/mcp-edit.config.ts` are the worked examples.

## Further Actions

- **P3: Constrain each kind's required props in the strict structured-output schema.** `missing-key` is the main strict error for element JSON at `medium` and `large` on both families. Backlog entry of that name.
- **P3: Wire the authoring hooks in the demo host.** An adopter has no running example of `loadPackage`, a proposal list or a reviewer-scoped `resolvePreviewSource`. Backlog entry of that name.
- **Plan 056:** cite the test names Task 7's and Task 9's notes record in the 050–055 acceptance map. Recheck the template operator margin and the host stage on its quiet hosted bench. Record the next agent evaluation with `compare.ts` against `plans/evidence/055-agent-eval.json`, noting that its feedback now includes `expected` and `debug`.
