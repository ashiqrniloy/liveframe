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
3. **One surface, two faces.** Every operation lands in `createAuthoring()` first (`src/authoring/index.ts:468`) and the MCP server wraps it (`src/cli/mcp.ts:110`, `:395`). The two return the same values and the same `LiveframeError`s.
4. **Shapes are proposals.** The shapes in Tasks 2–12 are what Task 1 puts to the owner. If the decision changes a shape, the affected task's criteria, files and tests are amended before it starts.
5. **Register and docs.** Each declaration change has an entry in `register-0.5.0.json`, a CHANGELOG line and a row in `docs/adopters-0.5.md` in the same task.

## Handoffs from sibling plans

The sixteen plans of this family were drafted in parallel from one request document. These are the points the other plans' surveys raised that bear on this one. Settle each before the task it names starts. Where a sibling plan has changed since, its file wins and this list is amended.

- **Call plan [053](053-Phase-7-Part-AN-Layouts-As-Widgets-And-Customization-Records.md)'s functions as they stand**: `classifyPackageChange` for the manifest delta, `diffPlacement` for placements, and `rebasePlacement` for what `proposePlacement` hands the app.
- **Describe what plans [051](051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md) and [054](054-Phase-7-Part-AO-Template-Language-Data-Bound-Surfaces-And-Stream-Repair.md) added.** The digest by kind lists resources and each kind's `viewState`; `check_elements`, the digest and the schemas cover the LF-53 operators and the LF-54 bound form.
- **Task 10 builds on plan [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md)'s overlay helpers** (LF-50) and plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md)'s `portal` declaration.
- **Name a package by `{ id, version, hash }`** (plan [043](043-Phase-7-Part-AD-Release-0-5-0-Scope-Stored-Documents-And-Content-Integrity.md)), and note that from 0.5.0 the MCP server refuses to start without an explicit runner or `trustDrafts`.
- **One error kind for "the host does not offer this".** If Task 1 approves `not-offered`, record it in the decision so no other plan adds a second kind for the same thing.
- **Plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md)'s readiness review reads `scripts/agent-eval/compare.ts`** and `plans/evidence/055-agent-eval.md`. Keep both names.
- **Registers and guides come from plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) Task 1**, including the test `baseline_0_4_1_matches_the_checkout_through_the_0_5_0_register`.

## Tasks

- [ ] Task 1: Design agent editing, context and live preview, record the decision and re-check this plan against the tree
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/055-agent-authoring-design.md` fixes, for LF-57, LF-59, LF-60, LF-61 and both backlog items: the operation and tool names, the argument and result shapes, the limits, the error kinds, the spec text and what is declined.
      - The design settles the findings this plan records:
        1. A code package holds only its linked module (`src/formats/package.ts:44`), not its source files. `open` cannot return TSX sources from the package alone. The proposal is that the app's hook may also return the draft files, which the library accepts only if packing them gives the package's hash.
        2. Spec §13 says the server "has no store, dispatcher or data resolver" and that no tool "resolves real data" (`docs/spec.md:1826`), and roadmap Phase 8 says the same. `open` and `resolvePreviewSource` each add a read the app implements. The decision restates that sentence or declines the item.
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
      - Spec §13 (`docs/spec.md:1746-1826`), §14 rule 2 (`:1855`), §7.5 (`:1085`); `decision-logs/2026-10-22-0902-authoring-mcp-server-for-coding-agents.md`; `decision-logs/2026-10-24-2330-authoring-mcp-server-contract.md`; `decision-logs/2026-11-19-2034-agent-ui-additions-for-0-4-0.md`.
      - `src/authoring/index.ts:36-51` (`AuthoringOptions`), `:468-615` (`createAuthoring`); `src/preview/authoring.ts:10-61` (`PreviewSession`, `AuthoringConfig`); `src/preview/session.ts:88-109`, `:135-154`.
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

- [ ] Task 2: Open an installed package in the draft session (LF-57)
  - Acceptance Criteria:
    - Functional:
      - `authoring.open({ id, version, hash })` calls the app's `loadPackage` hook, verifies the result with `verifyPackage`, and refuses a package whose hash differs from the reference with `hash-mismatch`. On success the package becomes the session's current package, as a pack does.
      - A template package returns its template, manifest and scenarios. A code package returns its manifest and scenarios, and its files only when the hook supplied them and packing them gives the same hash. Otherwise the result says the sources are not available.
      - Without the hook, `open` reports that the host does not offer it. A hook that returns `undefined` is `not-found`.
      - The MCP tool `open_package` returns the same result and is marked read-only.
    - Performance: one verification per `open`. No added cost on `pack_draft` or `render_scenarios`.
    - Code Quality: `PreviewSession` gains one method that sets a verified package as current (`src/preview/session.ts:157-177` packs a draft today). `open` shares the exclusive queue at `src/authoring/index.ts:480`.
    - Security: law 4 and law 2. The hook's package is untrusted until `verifyPackage` passes. No runner sees it before that. A test proves no code ran for a refused package.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — packages and preview references.
      - `lean-build` — reuse `verifyPackage` and the session, add no store.
    - Library Documentation to Check Before Implementation:
      - none; read `src/pack/verify.ts:185-194` and `src/pack/pack.ts:76-110`.
    - Documentation Reviewed:
      - Spec §7.3, §7.5, §13; plan 043's LF-19 (the `widget.hash` pin and the `admit` hook); `src/formats/package.ts:33-44`; `src/store/index.ts:14-30`.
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
      - `src/authoring/index.ts`: `loadPackage` on `AuthoringOptions`, `open`.
      - `src/preview/authoring.ts`, `src/preview/session.ts`: the hook on `AuthoringConfig`; a session method that adopts a verified package.
      - `src/cli/mcp.ts`: `open_package` and its output schema.
      - `src/__tests__/authoring.test.ts`, `src/__tests__/cli-mcp.test.ts`, `src/__tests__/preview-session.test.ts`: tests below.
      - `docs/mcp.md`, `docs/spec.md` §13, `docs/adopters-0.5.md`, `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `open_returns_the_template_of_an_installed_package`: fails if the session's current package is not the opened one.
    - `open_refuses_a_package_whose_hash_differs_from_the_reference`: a hook that returns other content under the same id and version; a runner spy shows no render. Fails if the reference's hash is ignored.
    - `open_accepts_sources_only_when_they_pack_to_the_same_hash`: fails if unproved files are returned.
    - `open_without_the_hook_reports_not_offered`, in `/authoring` and through MCP.

- [ ] Task 3: Change a template draft with a structural patch (LF-57)
  - Acceptance Criteria:
    - Functional:
      - `authoring.patchTemplate({ operations })` applies a bounded list of operations to the current template draft, each addressed by a JSON pointer, then packs the result through the same path as `pack_draft`. The patched template is validated like an install.
      - A patch that fails leaves the previous draft current and returns the install errors with pointers into the patched template. A pointer that does not resolve is `not-found` at the operation's index.
      - With no current template draft, the operation is `not-found`. A code draft is refused by name.
      - The MCP tool `patch_template` returns what `pack_draft` returns.
    - Performance: applying a patch is linear in the template size. The bound on operations and bytes is checked before any work.
    - Code Quality: one pure function in `src/template/` applies operations to a JSON value. It is host-API-free and has no knowledge of authoring.
    - Security: law 2. The patch is data. The only way a patched template becomes current is `pack()`, so every install check runs. `__proto__`, `constructor` and `prototype` are refused as pointer segments.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the template reference.
      - `lean-build` — the smallest operation set that edits a prop, a child and a component.
    - Library Documentation to Check Before Implementation:
      - none; read `src/template/document.ts:832-859` and RFC 6901 for pointer escaping.
    - Documentation Reviewed:
      - Spec §7.6; `docs/templates.md`; `src/authoring/index.ts:573-591` (`packDraft`); `src/validate/patch.ts:185-235` (the tree patch, for contrast).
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

- [ ] Task 4: Compare two versions with `diff` (LF-57)
  - Acceptance Criteria:
    - Functional:
      - `authoring.diff({ a, b })` takes two sides, each the current draft or a package reference. It returns the manifest delta from `classifyPackageChange` (plan 053, LF-56), a tree delta per scenario, and, when `capture` is asked for, a capture pair.
      - A scenario both sides name is rendered on each side through the session's runner and compared with `diffTrees`. A scenario only one side has is listed as added or removed. A side that fails to render reports its errors for that scenario and the others still compare.
      - The capture pair counts both sides against `maxCaptureCells` and is refused before any cell is captured when it would exceed it.
      - The session's current draft is the same before and after a `diff`.
    - Performance: two renders per shared scenario. No capture unless asked.
    - Code Quality: no second diff algorithm. The manifest delta is plan 053's function called as it stands.
    - Security: law 4. A package reference side goes through Task 2's verified `open` path. Every rendered tree is validated by the session before it is compared (`src/preview/session.ts:106`).
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — preview and patch references.
    - Library Documentation to Check Before Implementation:
      - none; read `src/validate/patch.ts:185-235` and `src/authoring/index.ts:427-465` (`capturePreview`).
    - Documentation Reviewed:
      - Plan 053's LF-56 tasks for the delta's shape; spec §7.5, §9 (patches); `src/authoring/checks.ts:10-35` (`checkAll`).
    - Options Considered:
      - A textual diff of the template or the code — rejected: it shows what changed in the source, not what changes for a viewer or in privilege.
      - Return both whole trees — rejected: `render_scenarios` already does, under a 256 KiB bound, and a reviewer needs the difference.
    - Chosen Approach:
      - Three deltas from three existing parts: the classifier, `diffTrees` and capture.
    - API Notes and Examples:
      ```ts
      const delta = await authoring.diff({ a: { id, version: "1.2.0", hash }, b: "draft", capture: { widths: [360] } });
      // { manifest, scenarios: [{ scenario, patch } | { scenario, only: "a" | "b" } | { scenario, errors }], captures? }
      ```
    - Files to Create/Edit:
      - `src/authoring/diff.ts`: new. `src/authoring/index.ts`: `diff`.
      - `src/cli/mcp.ts`: `diff_packages`, with capture cells as image content like `capture_preview` (`:467-503`).
      - `src/__tests__/authoring-diff.test.ts`: new. `proof/tests/mcp-capture.test.ts`: a pair case.
      - `docs/mcp.md`, `docs/preview.md`, `docs/spec.md` §13, `docs/adopters-0.5.md`, `CHANGELOG.md`, the register.
  - Test Cases to Write:
    - `diff_reports_the_manifest_delta_the_classifier_returns`: fails if a new action is missing from the delta.
    - `diff_reports_one_patch_per_shared_scenario_and_lists_the_rest`.
    - `diff_keeps_the_current_draft`: fails if the session's package changed.
    - `diff_capture_pair_counts_both_sides_against_the_cell_bound`.

- [ ] Task 5: Hand a draft to the app as a proposal (LF-57)
  - Acceptance Criteria:
    - Functional:
      - `authoring.proposeInstall()` passes the current packed draft to the app's `proposeInstall` hook and returns its proposal id. `authoring.proposePlacement({ package, slot, params })` passes its input to `proposePlacement`. The library writes nothing and calls no store.
      - Without a hook, each operation reports that the host does not offer it, in `/authoring` and through MCP.
      - A hook that throws or returns no id is a typed failure with a fixed message. The hook's own text is not returned.
      - An agent run changes one prop of an installed template through `open_package`, `patch_template` and `diff_packages`, then proposes it. The transcript shows no `pack_draft` that carries the whole template.
      - Spec §14 rule 2 and §13 say in words what a proposal is and that the library installs, places and approves nothing.
    - Performance: n/a — one call to the app's function.
    - Code Quality: the two operations are thin. Proposal state, approval and audit are the app's and have no type here beyond the id.
    - Security: law 4. Only a draft that packed and is current can be proposed, so the proposed hash is the previewed hash. A test with spy hooks proves no install or placement happens without them.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the authoring reference.
      - `find-docs` — the MCP SDK's tool registration and annotations.
    - Library Documentation to Check Before Implementation:
      - `@modelcontextprotocol/server` 2.4.0 (`/modelcontextprotocol/typescript-sdk/v2.4.0`, `docs/servers/tools.md`, checked 2026-11-22): `registerTool(name, config, handler)`; `outputSchema` with `structuredContent` is validated before the result leaves the server; arguments that fail `inputSchema` return `isError: true` and the handler never runs; `annotations` describe a tool and never change execution. The propose tools set `readOnlyHint: false` and `openWorldHint: true`. Re-check against the version in `package.json` when the task starts.
    - Documentation Reviewed:
      - Spec §14 (`docs/spec.md:1850-1866`), §13 (`:1826`); `decision-logs/2026-10-22-0902-authoring-mcp-server-for-coding-agents.md`; `scripts/agent-acceptance/mcp-session.ts`; `proof/tests/mcp-agent-loop.test.ts`.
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
      - `docs/spec.md` §13 and §14, `docs/mcp.md`, `docs/security.md`, `docs/adopters-0.5.md`, `CHANGELOG.md`, the register.
  - Test Cases to Write:
    - `propose_install_passes_the_current_package_and_returns_the_apps_id`: fails if a stale or unpacked draft is proposed.
    - `propose_without_a_hook_reports_not_offered`, for both operations and both faces.
    - `propose_hook_failure_returns_a_fixed_message`: fails if thrown text reaches the result.
    - `scripted_agent_edits_one_prop_through_open_patch_and_diff`: fails if any call carries the whole template.

- [ ] Task 6: Give agents a digest by kind and a short index (LF-59)
  - Acceptance Criteria:
    - Functional:
      - `generateDigest(catalog, { kinds })` describes only the named kinds, with the same per-kind text as the whole digest. An unknown kind throws `LiveframeFailure` with `unknown-component` at `/kinds/<index>`.
      - An index digest lists every kind in one line each (name, purpose, child rule) with the writing rules, and no per-kind detail. It says how to ask for detail.
      - `liveframe gen --digest` takes `--kinds` and `--index`. The MCP `generated_types` tool and `authoring.generatedTypes` take the same.
      - `gen:check` holds a `--check` drift test for the index and for one by-kind digest, for the proof catalog and the starter.
      - The whole digest is byte-identical to today's when neither option is given.
    - Performance: generation stays linear in the catalog. The budget applies to each form.
    - Code Quality: `digestKind` (`src/sdk/gen.ts:1416-1435`) is reused as it stands. No second description of a kind exists.
    - Security: n/a — generated text from an installed catalog. The digest still describes capabilities only when the caller passes them (`:1133-1140`).
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the SDK and codegen reference.
    - Library Documentation to Check Before Implementation:
      - none; read `src/sdk/gen.ts:1133-1489` and `src/cli/liveframe.ts:170-280`.
    - Documentation Reviewed:
      - Spec §7.2, §14 (the agent-tooling bullet); `plans/evidence/039-agent-ui-design.md`; backlog "Gate a catalog digest built with capabilities and `local` keys" (a host's digest is at 97% of its budget); `src/__tests__/sdk-digest.test.ts`.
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
      - `src/sdk/gen.ts`: `DigestOptions.kinds`, the index form.
      - `src/cli/liveframe.ts`, `src/authoring/index.ts`, `src/cli/mcp.ts`: the flags and arguments.
      - `package.json` `gen:check`; `src/__tests__/fixtures/widgets/catalog.index.md`, `packages/starter/src/catalog.index.md`: generated fixtures.
      - `src/__tests__/sdk-digest.test.ts`, `src/__tests__/sdk-gen.test.ts`: tests below.
      - `docs/sdk.md`, `docs/mcp.md`, `docs/spec.md` §7.2, `docs/adopters-0.5.md`, `CHANGELOG.md`, the registers (core and starter).
  - Test Cases to Write:
    - `digest_by_kind_equals_the_matching_sections_of_the_whole_digest`: fails if the two descriptions drift.
    - `digest_with_an_unknown_kind_fails_at_its_index`.
    - `index_digest_lists_every_kind_once_and_no_props`.
    - `whole_digest_is_byte_identical_without_the_new_options`.
    - `gen:check` rows for both index files.

- [ ] Task 7: Emit a schema form strict structured-output modes accept (LF-59; backlog "Make the template structured-output schema usable in strict modes")
  - Acceptance Criteria:
    - Functional:
      - Before any code, the executor loads the `claude-api` skill and looks up the current structured-output rules of every provider the task names (supported keywords, recursion, optional members, union forms, size and depth limits). The rules, their source and the date go into `plans/evidence/055-strict-schema-run.md`. No limit is written from memory.
      - `generateElementsSchema` and `generateTemplateSchema` take a strict option with a depth. The strict form has no recursive reference, every object member is required, an absent optional member has one explicit encoding, and unions use the form the looked-up rules allow.
      - A normaliser turns a strict-form document into the ordinary form, and `renderElements` or `validateTemplate` then gives the same result as for the equivalent ordinary document. The install validator stays the authority.
      - A recorded run shows at least one named provider accepting the strict form for elements and for templates, with the model id, the request and the response status. The generated schema's description names that provider.
      - Each generated strict form has a `--check` drift test in `gen:check`.
      - The existing `--structured-subset` output is unchanged.
    - Performance: schema size grows with depth times kinds. The task records the size at each depth for the starter and refuses a depth whose output exceeds the looked-up provider limit.
    - Code Quality: the strict form is derived from the same per-kind schema functions (`src/sdk/gen.ts:539-614`, `:1010-1130`). `structuredSubset` (`:966-1002`) is reused for keyword removal.
    - Security: law 2. A schema guides generation and proves nothing. A test feeds a strict-valid but catalog-invalid document through the normaliser and shows the validator still rejects it.
  - Approach:
    - Skills to Use:
      - `claude-api` — current structured-output rules and model ids; required before coding.
      - `find-docs` — each other named provider's structured-output documentation.
      - `typescript-advanced-types` — only if the normaliser's types need it.
    - Library Documentation to Check Before Implementation:
      - Each named provider's structured-output documentation, looked up when the task starts. `src/sdk/gen.ts:966` says the dropped keywords were "checked against the OpenAI and Claude docs" at 0.3.0; treat that as stale.
    - Documentation Reviewed:
      - Backlog "Make the template structured-output schema usable in strict modes" (recursive schema, optional fields, `oneOf` unions; Gemini's subset never checked); `src/sdk/gen.ts:549-557`, `:594` (the elements schema is recursive, uses `oneOf` and requires only `kind`, which confirms the request's inferred claim); `docs/templates.md`; `docs/sdk.md`.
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

- [ ] Task 8: Check element JSON without rendering a draft (LF-59)
  - Acceptance Criteria:
    - Functional:
      - `authoring.checkElements({ elements, actions?, state?, local?, initialLocal? })` builds an ephemeral manifest and runs `renderElements` under the session's limits. It returns the node count, or the errors with pointers into the input.
      - With plan 054's LF-54, it also takes declared `sources`, and a source the manifest does not declare is `undeclared-source`.
      - It never changes the current draft, the current render or the intent log. The MCP tool `check_elements` is marked read-only and idempotent.
      - A strict-form document is accepted when the caller says so, through Task 7's normaliser.
    - Performance: one `renderElements` call. The result never carries the tree, so it is bounded by the error limit.
    - Code Quality: no second validator. The operation is `ephemeralManifest` plus `renderElements` (`src/sdk/elements.ts:227-231`, `:267-298`).
    - Security: law 2 and law 4. Actions named by the caller are checked against the session's capabilities. Nothing is resolved or dispatched.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — the SDK reference.
    - Library Documentation to Check Before Implementation:
      - none; read `src/sdk/elements.ts:215-313`.
    - Documentation Reviewed:
      - Spec §7.2 (element JSON), §13; `src/authoring/index.ts:212-233` (how `local` is checked for the schema modules); `src/__tests__/elements-bindings.test.ts`.
    - Options Considered:
      - Tell agents to pack a one-node template — rejected: element JSON and templates differ, and the errors would point into the wrong document.
      - Return the tree — rejected: an agent that wants the tree has a host that draws it, and the 256 KiB bound would need a second copy here.
    - Chosen Approach:
      - A status-only check on the existing path.
    - API Notes and Examples:
      ```ts
      await authoring.checkElements({ elements, actions: ["tasks.claim"], local: { type: "object", properties: { q: { type: "string", maxLength: 80 } }, required: [], additionalProperties: false } });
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

- [ ] Task 9: Preview a draft against live data, read-only (LF-61)
  - Acceptance Criteria:
    - Functional:
      - `AuthoringOptions`, `AuthoringConfig` and `createPreview` take an optional `resolvePreviewSource`. A render that asks for live data computes the draft's source calls with `bindSources` from the scenario's params, state and context, calls the hook once per call, and renders with the results in place of the scenario's `data`.
      - Each result is validated against the capability's result schema before the widget sees it. A result that fails is that source's `failed` outcome, with a typed error.
      - No action can dispatch from a preview session, live or not. An action intent is checked and logged as today (`src/preview/session.ts:135-154`) and the hook is never called for it.
      - Without the hook, a live render reports that the host does not offer it. Fixture renders are unchanged.
      - `docs/security.md` says that live data reaches the agent through the tree and the capture, so the hook is where the app decides what this agent may read.
    - Performance: one hook call per bound source per render. No call on a fixture render.
    - Code Quality: the session's `run` (`src/preview/session.ts:88-109`) gains one data argument. Source binding and result validation reuse `bindSources` (`src/formats/manifest.ts:394-428`) and the host pipeline's outcome check; nothing is copied.
    - Security: law 4. The hook has no dispatch counterpart, and the config type cannot express one. The library passes no credentials: "as the viewer" is the app's choice inside the hook. A test proves a live session with an action intent calls no dispatcher and the hook only for sources.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — preview and host-pipeline references.
      - `create-decision-log` — only if Task 1 left the §13 sentence open.
    - Library Documentation to Check Before Implementation:
      - none; read `src/host/render.ts` source resolution as it stands after plan 045.
    - Documentation Reviewed:
      - Spec §7.5 and §13 (`docs/spec.md:1826`: "no store, dispatcher or data resolver … or resolves real data", restated in this task per Task 1); roadmap Phase 8 Scope; `plans/liveframe-evaluation.md` Tier D item 11; `docs/preview.md`.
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

- [ ] Task 10: Capture an overlay that is open inside a preview cell (backlog "Capture overlays that are open inside a preview cell")
  - Acceptance Criteria:
    - Functional:
      - A cell's overlays are drawn into a container that belongs to that cell, and the capture's screenshot, accessibility snapshot and layout include it.
      - A capture may name initial local state for its cells, validated against the draft manifest's `local` schema, so an overlay whose visibility is bound to local state is open when the cell is ready. Overlays driven by widget state already open through a scenario's `state`.
      - A draft gains no authority: the value is browser-local state and reaches no host.
      - An overlay that only a primitive's own component state opens stays out of scope, and `docs/preview.md` says so.
    - Performance: no added work for a capture that names no local state. Capture stays within its cell bound.
    - Code Quality: the cell container reuses the surface's scoped portal option. `CaptureSession` (`src/preview/capture/index.ts:54-68`) changes only if the union of two boxes cannot be captured through the existing handle.
    - Security: law 4 and law 1. The local value is validated like any local write and cannot name an action or run code. A value that fails the schema is `invalid-prop` before any cell is captured.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — renderer and preview references.
      - `find-docs` — Playwright's locator screenshot and clipping behaviour for content outside an element's box.
    - Library Documentation to Check Before Implementation:
      - Playwright at the peer floor `^1.49.0` and the installed `^1.64.1`: `locator.screenshot`, `page.screenshot({ clip })` and `locator.ariaSnapshot`. Look it up with `bunx ctx7@latest` when the task starts and record the version and calls here.
    - Documentation Reviewed:
      - Spec §7.5 (`docs/spec.md:1085`), §11 (scoped overlay container); `src/preview/react/preview.tsx:120-157` (`data-lf-ready`, `data-lf-cell`); `src/preview/capture/playwright.ts:28-80`; `docs/renderer.md` (overlays); plan 048's LF-50 overlay helpers.
    - Options Considered:
      - A scripted click before capture — rejected: it makes capture depend on each primitive's pointer behaviour and gives a draft a step that runs.
      - A scenario field for local state — rejected for now: it changes the package format and every stored package's scenarios for a need capture alone has. Task 1 may choose it if the owner wants open overlays in stored scenarios.
    - Chosen Approach:
      - Put the overlay inside what is captured, and open it with data.
    - API Notes and Examples:
      ```ts
      await authoring.capturePreview({ scenarios: ["default"], widths: [360], local: { menuOpen: true } });
      ```
    - Files to Create/Edit:
      - `src/preview/react/preview.tsx`: a per-cell overlay container and the initial local value.
      - `src/preview/capture/index.ts`, `src/preview/capture/playwright.ts`: include the container; pass the value (tentative — depends on the Playwright lookup).
      - `src/authoring/index.ts`, `src/cli/mcp.ts`, `src/cli/capture.ts`: the `local` argument.
      - `proof/tests/preview-capture.test.ts`, `src/__tests__/preview-capture.test.ts`, `src/__tests__/preview-react.test.tsx`: tests below.
      - `docs/preview.md`, `docs/mcp.md`, `docs/spec.md` §7.5, `docs/adopters-0.5.md`, `CHANGELOG.md`, the register; `plans/backlog.md`: close the entry.
  - Test Cases to Write:
    - `capture_includes_an_overlay_opened_by_local_state`: the accessibility snapshot names the dialog; fails if the portal sits outside the captured box.
    - `capture_local_value_off_the_schema_is_refused_before_any_cell`.
    - `capture_without_local_is_byte_identical_in_its_index`.
    - `two_cells_never_share_an_overlay_container`.

- [ ] Task 11: Build the agent evaluation harness (LF-60)
  - Acceptance Criteria:
    - Functional:
      - `scripts/agent-eval/tasks/` holds a task set: surfaces at three sizes for each of the three authoring paths (element JSON, template, TSX), nine tasks at least. Each task has a brief, the context the agent is given (digest or index, schema, generated types), and structural assertions on the result, so a valid but empty answer fails.
      - `scripts/agent-eval/run.ts` drives one task through a model adapter: send the brief, check the answer with the library (`checkElements`, or `packDraft` and `renderScenarios`), return the errors as the next turn, and stop at success or a turn limit.
      - The report gives, per path and size: first-pass validity, repair turns, input and output tokens, and errors by kind. It is written as JSON and as Markdown.
      - TSX drafts run only under an isolated runner, because the author is a model.
      - `bun run check` runs the harness with a scripted adapter and no network. A real run needs keys from the environment and is never started by `bun run check` or CI.
      - Before writing an adapter, the executor loads the `claude-api` skill and looks up each provider's current API, model ids and structured-output rules. No model id or limit is written from memory.
    - Performance: n/a for the library. The scripted run adds under two seconds to `bun run check`, with no wall-clock assertion.
    - Code Quality: one `ModelAdapter` interface with two methods at most. The harness lives in `scripts/`, is not published and is not imported by `src/`. Any provider SDK is a development dependency justified in this task, or the adapter uses `fetch`.
    - Security: keys are read from the environment and never written to a report, a transcript or a log. Transcripts are local-only under `/evidence/`. Model output is untrusted input: it reaches the library only through the validating operations.
  - Approach:
    - Skills to Use:
      - `claude-api` — required before any adapter code: current model ids, the Messages API, structured outputs and token usage fields.
      - `find-docs` — the second provider's API.
      - `liveframe-execution` — the authoring reference.
    - Library Documentation to Check Before Implementation:
      - Each provider's API reference, looked up when the task starts and recorded in `scripts/agent-eval/README.md` with the date.
    - Documentation Reviewed:
      - `plans/evidence/039-agent-acceptance.md:70-73` (one model family, a subagent of the authoring session); `plans/evidence/040-agent-acceptance.md` (one run per path); `scripts/agent-acceptance/digest-run.ts`, `mcp-session.ts`; plan 043's LF-26 (explicit runner).
    - Options Considered:
      - Extend the manual acceptance run — rejected: one hand-run transcript gives no rate and cannot be repeated per release.
      - Ship the harness in the package — rejected: spec §14 excludes agent tooling beyond the listed surfaces, and a model adapter would bring provider dependencies.
      - Judge answers with a second model — rejected: structural assertions are deterministic and cost nothing.
    - Chosen Approach:
      - A small repository tool: tasks as data, one loop, one adapter interface, deterministic checks.
    - API Notes and Examples:
      ```ts
      type ModelAdapter = {
        readonly id: string; readonly family: string;
        complete(turns: readonly Turn[], options: { schema?: Json }): Promise<{ text: string; usage: { input: number; output: number } }>;
      };
      ```
    - Files to Create/Edit:
      - `scripts/agent-eval/run.ts`, `report.ts`, `adapters/scripted.ts`, `adapters/<provider>.ts`, `tasks/*.json`, `README.md`: new.
      - `src/__tests__/agent-eval.test.ts`: the scripted run.
      - `package.json`: an `eval:agents` script; a development dependency only if Task 1 allowed one.
      - `.gitignore`: confirm `/evidence/` covers the transcripts.
  - Test Cases to Write:
    - `scripted_adapter_run_reports_first_pass_validity_and_repair_turns`: fails if a repaired answer counts as first-pass.
    - `valid_but_empty_answer_fails_its_structural_assertions`.
    - `report_never_contains_an_environment_key`.
    - `tsx_task_refuses_a_runner_that_is_not_isolated`.

- [ ] Task 12: Record a run on two model families and wire the report into release evidence (LF-60)
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/055-agent-eval.md` and `plans/evidence/055-agent-eval.json` record one full run on at least two model families, with each model id, the date, the commit and the command that regenerates it.
      - The run compares, for element JSON and templates, the ordinary schema against Task 7's strict form where the provider accepts it.
      - `scripts/agent-eval/compare.ts` compares a report with the previous release's and lists every path and size whose first-pass validity fell. The release readiness review of plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md) includes that list.
      - `docs/adopters-0.5.md` publishes the rates and says what they do and do not show: the task set, the models and the date.
    - Performance: n/a — an operator run.
    - Code Quality: the JSON report has a version field, so a later release can read an earlier one.
    - Security: the evidence holds no key and no transcript. Briefs and fixtures hold no adopter data.
  - Approach:
    - Skills to Use:
      - `claude-api` — model ids and usage accounting for the run.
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
      bun --conditions liveframe:source scripts/agent-eval/run.ts --adapters <family-a>,<family-b> --out plans/evidence/055-agent-eval.json
      bun scripts/agent-eval/compare.ts plans/evidence/055-agent-eval.json <next-release-report>.json
      ```
    - Files to Create/Edit:
      - `plans/evidence/055-agent-eval.md`, `plans/evidence/055-agent-eval.json`: new.
      - `scripts/agent-eval/compare.ts`: new. `src/__tests__/agent-eval.test.ts`: the comparison case.
      - `docs/adopters-0.5.md`, `docs/demo-agent.md`: the published rates and how to rerun.
  - Test Cases to Write:
    - `compare_lists_a_fall_in_first_pass_validity`: two fixture reports; fails if a fall is missed or a rise is listed.
    - `report_version_field_is_required`.

- [ ] Task 13: Analyze architectural impact and dispose of every finding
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
      - `references/liveframe.md` §5; Task 1's design and decision.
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

- To be filled after tasks are completed and tests pass.

## Further Actions

- To be filled after task completion with improvements, rationale, and priority.
